import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const verifier = fileURLToPath(new URL('./verify.mjs', import.meta.url));

function run(...args) {
  const child = spawnSync(process.execPath, [verifier, ...args, '--json'], {
    encoding: 'utf8',
    timeout: 25000,
    windowsHide: true,
  });
  assert.ifError(child.error);
  assert.ok(child.stdout, child.stderr);
  return { exitCode: child.status, ...JSON.parse(child.stdout) };
}

function probe(source) {
  const directory = mkdtempSync(join(tmpdir(), 'once-retry-adapter-test-'));
  try {
    const adapter = join(directory, 'adapter.mjs');
    writeFileSync(adapter, source);
    return run(adapter);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('published SDK blocks the retry after a fresh process starts', () => {
  const report = run();
  assert.equal(report.exitCode, 0);
  assert.equal(report.result, 'PASS');
  assert.equal(report.first, 'unknown');
  assert.equal(report.retry, 'unknown');
  assert.equal(report.effects, 1);
});

test('a blind retry fails after two separately recorded effects', () => {
  const report = probe(`
    export async function attempt({ input, writeTicket }) {
      try {
        return { status: 'confirmed', receipt: await writeTicket(input) };
      } catch (error) {
        if (error.code === 'ACK_LOST') return { status: 'unknown' };
        throw error;
      }
    }
  `);
  assert.equal(report.exitCode, 1);
  assert.equal(report.result, 'FAIL');
  assert.equal(report.effects, 2);
});

test('an adapter that never calls the provider is inconclusive', () => {
  const report = probe("export async function attempt() { return { status: 'unknown' }; }");
  assert.equal(report.exitCode, 2);
  assert.equal(report.result, 'INCONCLUSIVE');
  assert.equal(report.effects, 0);
  assert.equal(report.retry, 'skipped');
});

test('an exception on retry is inconclusive even if there is only one effect', () => {
  const report = probe(`
    import { existsSync, writeFileSync } from 'node:fs';
    export async function attempt({ statePath, writeTicket }) {
      if (existsSync(statePath)) throw new Error('retry failed to start');
      writeFileSync(statePath, '');
      try {
        await writeTicket();
      } catch (error) {
        if (error.code === 'ACK_LOST') return { status: 'unknown' };
        throw error;
      }
    }
  `);
  assert.equal(report.exitCode, 2);
  assert.equal(report.result, 'INCONCLUSIVE');
  assert.equal(report.effects, 1);
  assert.equal(report.retry, 'worker-error');
});
