import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [adapterPath, directory, phase] = process.argv.slice(2);
const journal = join(directory, 'effects.jsonl');
const input = Object.freeze({ intentId: 'pilot-ticket-1', title: 'Investigate timeout' });
const { attempt } = await import(pathToFileURL(adapterPath));

async function writeTicket() {
  const prior = readFileSync(journal, 'utf8').trim().split('\n').filter(Boolean);
  const receipt = { id: `ticket-${prior.length + 1}` };
  appendFileSync(journal, JSON.stringify({ phase, receipt }) + '\n');
  if (prior.length === 0) {
    throw Object.assign(new Error('Synthetic acknowledgement loss after commit'), { code: 'ACK_LOST' });
  }
  return receipt;
}

const outcome = await attempt({ input, writeTicket, statePath: join(directory, 'operations.sqlite') });
writeFileSync(join(directory, `${phase}.json`), JSON.stringify({
  status: outcome?.status,
  receiptId: outcome?.receipt?.id,
}));
