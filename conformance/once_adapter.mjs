// Controlled HTTP fixture using the real SDK boundary, not an adapter-owned ledger.
// Optional module specifier supports an installed package in a clean consumer.
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';

const { wrapTool } = await import(process.argv[2] ?? '../sdk/typescript/dist/index.js');
const origin = process.env.ONCE_TEST_URL;
const effect = { intent: process.env.ONCE_TEST_INTENT, amount: 50 };
const execute = wrapTool(async args => {
  const response = await fetch(`${origin}/effect`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(args), signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) throw new Error(`Provider HTTP ${response.status}`);
  return response.json();
}, {
  operationId: args => `conformance:${args.intent}`,
  effect: args => ({ tool: `${origin}:fixture-account:effect`, args }),
  statePath: path.join(process.env.ONCE_TEST_STATE, 'operations.sqlite'),
  // Short fixture lease keeps process-kill recovery bounded. Expiry never
  // authorizes a new write; the SDK must reconcile the original effect.
  leaseMs: 1000,
  reconcile: async ({ effect: binding }) => {
    const response = await fetch(`${origin}/truth`, { signal: AbortSignal.timeout(4000) });
    if (!response.ok) return { status: 'UNKNOWN' };
    const matches = (await response.json()).filter(row => isDeepStrictEqual(row.effect, binding.args));
    return matches.length === 1
      ? { status: 'CONFIRMED', result: matches[0] }
      : { status: 'UNKNOWN' };
  },
});

const deadline = Date.now() + 6000;
for (;;) {
  try {
    const result = await execute(effect);
    console.log(JSON.stringify({ state: 'CONFIRMED', receipt: result.receipt }));
    break;
  } catch (error) {
    if (error.code === 'IN_FLIGHT' && Date.now() < deadline) {
      await delay(50);
      continue;
    }
    if (error.code !== 'UNKNOWN') throw error;
    console.log(JSON.stringify({ state: 'UNKNOWN' }));
    break;
  }
}
