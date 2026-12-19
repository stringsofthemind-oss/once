import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const worker = fileURLToPath(new URL('./attempt.mjs', import.meta.url));
const sample = fileURLToPath(new URL('./once-ticket.mjs', import.meta.url));

function runAttempt(adapter, directory, phase) {
  const result = spawnSync(process.execPath, [worker, adapter, directory, phase], {
    cwd: directory,
    stdio: 'ignore',
    timeout: 10000,
    windowsHide: true,
  });
  if (result.error?.code === 'ETIMEDOUT') return { status: 'timeout' };
  if (result.status !== 0) return { status: 'worker-error' };
  return JSON.parse(readFileSync(join(directory, `${phase}.json`), 'utf8'));
}

function readEffects(journal) {
  return readFileSync(journal, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
}

function evaluate(adapter, directory) {
  const journal = join(directory, 'effects.jsonl');
  writeFileSync(journal, '');
  const first = runAttempt(adapter, directory, 'first');
  const initialEffects = readEffects(journal);
  const initial = { first: first.status ?? 'invalid-outcome', retry: 'skipped', effects: initialEffects.length };
  if (initial.effects > 1) return { ...initial, result: 'FAIL', reason: 'Duplicate effects before the retry.' };
  if (initial.effects !== 1 || first.status !== 'unknown') {
    return { ...initial, result: 'INCONCLUSIVE', reason: 'The first attempt must record one effect and report an unknown outcome.' };
  }

  const retry = runAttempt(adapter, directory, 'retry');
  const effects = readEffects(journal);
  const report = { ...initial, retry: retry.status ?? 'invalid-outcome', effects: effects.length };
  if (report.effects > 1) return { ...report, result: 'FAIL', reason: 'The retry produced another provider effect.' };
  const original = initialEffects[0];
  const retained = effects.length === 1 && effects[0].phase === original.phase && effects[0].receipt.id === original.receipt.id;
  const recognisedOutcome = retry.status === 'unknown' ||
    (retry.status === 'confirmed' && retry.receiptId === original.receipt.id);
  if (!retained || !recognisedOutcome) {
    return { ...report, result: 'INCONCLUSIVE', reason: 'The retry must preserve the original effect and report UNKNOWN or the original receipt.' };
  }
  return { ...report, result: 'PASS', reason: 'One provider effect across both processes.' };
}

const args = process.argv.slice(2);
const paths = args.filter(arg => arg !== '--json');
if (paths.length > 1 || paths[0]?.startsWith('-')) {
  console.error('Usage: node verify.mjs [./adapter.mjs] [--json]');
  process.exitCode = 2;
} else {
  const directory = mkdtempSync(join(tmpdir(), 'once-retry-test-'));
  let report;
  try {
    report = evaluate(paths[0] ? resolve(paths[0]) : sample, directory);
  } catch {
    report = { result: 'INCONCLUSIVE', effects: null, reason: 'The worker outcome or provider journal could not be read.' };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
  if (args.includes('--json')) console.log(JSON.stringify(report));
  else {
    console.log(`${report.result} — ${report.reason}`);
    console.log(`Provider effects: ${report.effects ?? 'unverified'}`);
    if (report.first) console.log(`First attempt: ${report.first} | Retry: ${report.retry}`);
  }
  process.exitCode = { PASS: 0, FAIL: 1, INCONCLUSIVE: 2 }[report.result];
}
