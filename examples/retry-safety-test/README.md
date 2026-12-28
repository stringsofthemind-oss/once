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

## Compare three retry strategies

Run `npm test --prefix examples/retry-safety-test` after installation.
The comparison uses four fresh processes per strategy. A ticket is committed
but its reply is lost. The caller repeats the request, changes the title under
the same ID, then requests a separate ticket with the original title and a new ID.

| Strategy | Provider calls | Tickets created | Replay | Changed title |
| --- | ---: | ---: | --- | --- |
| Blind retry (negative control) | 4 | 4 | Duplicate | Additional write |
| Simulated native key | 4 | 2 | Original receipt | Conflict |
| ONCE with no provider key | 2 | 2 | UNKNOWN | Conflict |

A green test means the observed behaviour matches the table, including the
deliberate failure of the negative control. All three must create the distinct
second ticket. Prefer durable native keys when they cover the operation.
ONCE blocks replay here but cannot recover the first receipt without
authoritative provider evidence. This sequential fixture does not test
concurrent calls, key expiry, real providers or independent adoption.

## Reproduce or challenge a result

The [interactive replay](../../docs/challenge/index.html) needs an HTTP server.
From the checkout run `python -m http.server 8080 --bind 127.0.0.1 --directory docs`
and open http://127.0.0.1:8080/challenge/. The comparison test checks the
published outcomes against its expectations and real SDK calls.

Three additional SDK tests exercise separate fault boundaries. On a simulated
pre-commit outage the provider has zero effects, but the caller cannot prove
absence. UNKNOWN blocks the retry. A second process sees IN_FLIGHT immediately
after the writer is killed following commit, and while the writer is paused.
Only the paused writer resumes and supplies a receipt. These tests do not
establish lease expiry behaviour or eventual recovery after a crash.

Independent replication is welcome even if the result disagrees. In the
[evaluation thread](https://github.com/stringsofthemind-oss/once/issues/267)
include the commit, OS, Node version, strategy, observed calls and tickets,
elapsed setup time, and first confusing step. State whether you tested the
fixture, supplied your own adapter, or integrated a real workflow. Remove
secrets, paths, identifiers and personal data. No production access is needed.
