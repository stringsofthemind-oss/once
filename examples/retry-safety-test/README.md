# Retry Safety Test pilot

Test whether a workflow writes twice when a provider commits the first action and its reply is lost. The runner injects a fake ticket provider, starts each attempt in a fresh Node process, and counts receipts in a separate provider journal.

## Run the example

From the ONCE checkout with Node.js 24.15 or later:

```sh
npm ci --prefix examples/retry-safety-test
npm run check --prefix examples/retry-safety-test -- --json
```

In PowerShell, use `npm.cmd` if your shell blocks `npm.ps1`. The sample uses published SDK 0.1.25 and needs no account or API key.

| Result | Exit code | Meaning |
| --- | ---: | --- |
| PASS | 0 | The first attempt recorded one effect and reported an unknown outcome. The retry preserved that effect and reported UNKNOWN or returned the original receipt. |
| FAIL | 1 | The fake provider recorded more than one effect. |
| INCONCLUSIVE | 2 | The fixture could not establish the expected first attempt or retry outcome. |

## Test your retry path

Create a local `.mjs` adapter and run it with:

```sh
node examples/retry-safety-test/verify.mjs ./my-adapter.mjs --json
```

Use [once-ticket.mjs](once-ticket.mjs) as the adapter reference. Export `attempt({ input, writeTicket, statePath })`. Call your normal retry boundary once per invocation with the supplied `input`, use `writeTicket` as the only provider callback, and retain the supplied state path between processes. Return `{ status: 'unknown' }` for an ambiguous or blocked outcome or `{ status: 'confirmed', receipt }` on success. Let unexpected errors reach the runner. Use a trusted adapter that calls only the injected provider.

The fake provider records each callback as a distinct effect and throws `ACK_LOST` after its first commit. A passing result covers this simulation with the original same-machine state. Production integration, native provider idempotency, reconciliation, and multi-host coordination each need their own tests.

## Put it in CI

After installing dependencies, run the same command in a PR job. Both a duplicate and an inconclusive run produce a nonzero exit code. Save the JSON output if you want a record for the next change to your workflow.

For the pilot, record minutes to the first result, any step that needed help, and whether you actually added the command to CI. Post a short redacted result in the [existing evaluation thread](https://github.com/stringsofthemind-oss/once/issues/267).
