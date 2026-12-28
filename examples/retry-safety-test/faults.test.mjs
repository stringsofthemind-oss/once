import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { attempt } from './once-ticket.mjs';

const input = { intentId: 'A', title: 'Investigate timeout' };
const [, , mode, dir] = process.argv;
const paths = root => ({ statePath: join(root, 'state.sqlite'), journal: join(root, 'provider.log') });

if (mode === '--owner') {
  const { statePath, journal } = paths(dir);
  const result = await attempt({ input, statePath, writeTicket: async () => {
    appendFileSync(journal, 'ticket-1\n', { flush: true });
    const release = once(process, 'message');
    process.send('committed');
    await release;
    return { id: 'ticket-1' };
  } });
  process.send(result);
  process.disconnect();
} else {
  for (const scenario of ['outage', 'crash', 'overlap']) {
    test(scenario + ': check provider effects independently', { timeout: 25000 }, async t => {
      const root = mkdtempSync(join(tmpdir(), 'once-fault-'));
      const { statePath, journal } = paths(root);
      t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
      let calls = 0;
      const retry = () => attempt({ input, statePath, writeTicket: async () => {
        calls++;
        if (scenario === 'outage') throw new Error('unreachable before commit');
        appendFileSync(journal, 'duplicate\n');
        return { id: 'duplicate' };
      } });
      if (scenario === 'outage') {
        assert.equal((await retry()).status, 'unknown');
        assert.equal((await retry()).status, 'unknown');
        assert.equal(calls, 1);
        assert.throws(() => readFileSync(journal), { code: 'ENOENT' });
        return;
      }
      const owner = fork(new URL(import.meta.url), ['--owner', root], { timeout: 15000 });
      const closed = once(owner, 'close');
      const message = () => Promise.race([once(owner, 'message').then(([data]) => [data]), closed.then(() => {
        throw new Error('Owner exited before expected message');
      })]);
      try {
        assert.deepEqual(await message(), ['committed']);
        if (scenario === 'crash') {
          assert.ok(owner.kill('SIGKILL'));
          await closed;
          await assert.rejects(retry(), { code: 'IN_FLIGHT' });
        } else {
          await assert.rejects(retry(), { code: 'IN_FLIGHT' });
          const reply = message();
          owner.send('release');
          assert.deepEqual(await reply, [{ status: 'confirmed', receipt: { id: 'ticket-1' } }]);
          assert.equal((await closed)[0], 0);
          assert.deepEqual(await retry(), { status: 'confirmed', receipt: { id: 'ticket-1' } });
        }
        assert.equal(calls, 0);
        assert.equal(readFileSync(journal, 'utf8'), 'ticket-1\n');
      } finally {
        if (owner.exitCode === null && owner.signalCode === null) owner.kill();
        await closed;
      }
    });
  }
}
