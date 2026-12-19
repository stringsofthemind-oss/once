import { wrapTool } from '@once-agent/sdk';

export async function attempt({ input, writeTicket, statePath }) {
  const createTicket = wrapTool(writeTicket, {
    operationId: action => `local-pilot:create-ticket:${action.intentId}`,
    effect: ({ intentId, title }) => ({ tool: 'pilot.create-ticket', args: { intentId, title } }),
    statePath,
  });

  try {
    return { status: 'confirmed', receipt: await createTicket(input) };
  } catch (error) {
    if (error.code === 'UNKNOWN') return { status: 'unknown' };
    throw error;
  }
}
