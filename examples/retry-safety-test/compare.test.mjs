// Run after npm ci with node --test compare.test.mjs in this directory.
// Synthetic sequential retries only. A new process handles each request.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { attempt } from './once-ticket.mjs';

const requests = [
  { intentId: 'A', title: 'Investigate timeout' },
  { intentId: 'A', title: 'Investigate timeout' },
  { intentId: 'A', title: 'Changed title' },
  { intentId: 'B', title: 'Investigate timeout' },
];
const read = path => readFileSync(path, 'utf8').split('\n').filter(Boolean).map(JSON.parse);

async function worker(directory, mode, step) {
  const input = requests[step];
  const journal = join(directory, 'effects');
  async function writeTicket() {
    appendFileSync(join(directory, 'calls'), JSON.stringify(input) + '\n');
    const effects = read(journal);
    if (mode === 'native') {
      // Model an atomic provider key with persistent results and payload matching.
      // Sequential simulation only, never use this file check as a real lock.
      const prior = effects.find(row => row.intentId === input.intentId);
      if (prior) {
        if (prior.title !== input.title) throw Object.assign(new Error(), { code: 'CONFLICT' });
        return prior.receipt;
      }
    }
    const receipt = { id: 'ticket-' + (effects.length + 1) };
    appendFileSync(journal, JSON.stringify({ ...input, receipt }) + '\n');
    if (step === 0) throw Object.assign(new Error(), { code: 'ACK_LOST' });
    return receipt;
  }
  try {
    if (mode === 'once') return await attempt({ input, writeTicket, statePath: join(directory, 'state.sqlite') });
    return { status: 'confirmed', receipt: await writeTicket() };
  } catch (error) {
    if (error.code === 'CONFLICT') return { status: 'conflict' };
    if (mode !== 'once' && error.code === 'ACK_LOST') return { status: 'unknown' };
    throw error;
  }
}

if (process.argv[2] === '--worker') {
  console.log(JSON.stringify(await worker(process.argv[3], process.argv[4], Number(process.argv[5]))));
} else {
  const expected = {
    blind: ['unknown', 'ticket-2', 'ticket-3', 'ticket-4'],
    native: ['unknown', 'ticket-1', 'conflict', 'ticket-2'],
    once: ['unknown', 'unknown', 'conflict', 'ticket-2'],
  };
  const published = JSON.parse(readFileSync(new URL('../../docs/challenge/outcomes.json', import.meta.url), 'utf8'));
  assert.deepEqual(published, expected);
  for (const [mode, outcomes] of Object.entries(expected)) {
    test(mode + ': lost reply, replay, changed payload, distinct intent', t => {
      const dir = mkdtempSync(join(tmpdir(), 'once-compare-'));
      t.after(() => rmSync(dir, { recursive: true, force: true }));
      const calls = join(dir, 'calls');
      const effects = join(dir, 'effects');
      for (const path of [calls, effects]) writeFileSync(path, '');
      const observed = requests.map((_, step) => {
        const run = spawnSync(process.execPath, [
          fileURLToPath(import.meta.url), '--worker', dir, mode, String(step),
        ], { encoding: 'utf8', timeout: 15000, windowsHide: true });
        if (run.error) throw run.error;
        assert.equal(run.status, 0, run.stderr);
        const result = JSON.parse(run.stdout);
        const issued = requests.slice(0, step + 1);
        const unique = issued.filter((_, i) => i === 0 || i === 3);
        assert.deepEqual(read(calls), mode === 'once' ? unique : issued);
        assert.deepEqual(read(effects), (mode === 'blind' ? issued : unique).map((input, i) =>
          ({ ...input, receipt: { id: 'ticket-' + (i + 1) } })));
        return result.status === 'confirmed' ? result.receipt.id : result.status;
      });
      t.diagnostic(JSON.stringify({ mode, observed, calls: read(calls).length, effects: read(effects).length }));
      assert.deepEqual(observed, outcomes);
    });
  }
}
