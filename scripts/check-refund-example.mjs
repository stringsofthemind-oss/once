// Run from the repo root. Optional argument is a clean consumer with the SDK installed.
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

function snippet(path) {
  const doc = readFileSync(path, 'utf8').replaceAll('\r', '');
  return doc.split('```js\n').map(s => s.split('```')[0])
    .find(s => s.includes('const safeRefund = wrapTool('));
}
const code = snippet('README.md');
assert.ok(code);
assert.equal(snippet('examples/first10/README.md'), code);
const html = readFileSync('docs/first10/index.html','utf8').replaceAll('\r','');
assert.ok(html.includes('<code>' + code.trim().replaceAll('>', '&gt;').replaceAll('<', '&lt;') + '</code>'));
const dir = mkdtempSync(resolve(process.argv[2] ?? 'sdk/typescript', '.refund-'));
function run(mode) {
  const child = spawnSync(process.execPath, ['--input-type=module', '-', mode], {
    cwd: dir, encoding: 'utf8', timeout: 15000,
    input: `
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync } from 'node:fs';
const mode = process.argv[2];
const input = { tenantId:'t', refundIntentId:'r', chargeId:'c', amountMinor:5000, currency:'GBP' };
const [strategy, step] = mode.split('-');
const control = strategy === 'plain' || strategy === 'native';
const file = control ? strategy : 'once';
const journal = () => readFileSync(file,'utf8').trim().split('\\n').map(s => JSON.parse(s));
let release, started;
const gate = new Promise(r => release = r);
const ready = new Promise(r => started = r);
async function refundCustomer(args) {
  // Native control assumes serialized requests and a retained exact receipt.
  if (strategy === 'native' && step === 'retry') {
    assert.deepEqual(journal(), [args]);
    return {id:1};
  }
  appendFileSync(file, JSON.stringify(args)+'\\n');
  if (control && step === 'retry') return {id:2};
  started();
  await gate;
  throw Error('ack lost');
}
function lookupAuthoritativeRefund({operationId,effect}) {
  if (mode !== 'recover') throw Error('offline');
  assert.equal(operationId, 't:refund:r');
  assert.equal(effect.tool,'payments:reviewed-account:refund');
  assert.deepEqual(journal(), [effect.args]);
  return {status:'CONFIRMED',result:{id:1}};
}
${code}
if (control) {
  release();
  if (step === 'lose') await assert.rejects(refundCustomer(input), /ack lost/);
  else assert.deepEqual(await refundCustomer(input), {id:strategy === 'native' ? 1 : 2});
} else if (mode === 'lose') {
  const pending = safeRefund({...input, traceId:'first'});
  await ready;
  try {
    await assert.rejects(safeRefund(input), {code:'IN_FLIGHT'});
  } finally { release(); }
  await assert.rejects(pending, {code:'UNKNOWN'});
} else if (mode === 'offline') {
  await assert.rejects(safeRefund(input), {code:'UNKNOWN'});
} else {
  assert.deepEqual(await safeRefund({...input, traceId:mode}), {id:1});
  for (const change of [{amountMinor:8000},{chargeId:'other'},{currency:'EUR'}])
    await assert.rejects(safeRefund({...input,...change}), {code:'CONFLICT'});
  for (const key of ['tenantId','refundIntentId','chargeId','currency','amountMinor']) {
    const incomplete = {...input};
    delete incomplete[key];
    await assert.rejects(safeRefund(incomplete), TypeError);
  }
}
assert.deepEqual(journal(), mode === 'plain-retry' ? [input,input] : [input]);
console.log(mode, 'PASS, effects:', journal().length);
` });
  assert.equal(child.status, 0, child.stderr || String(child.error));
  process.stdout.write(child.stdout);
}
try {
  for (const mode of ['plain-lose','plain-retry','native-lose','native-retry','lose','offline','recover','replay']) run(mode);
} finally { rmSync(dir, { recursive:true, force:true }); }
