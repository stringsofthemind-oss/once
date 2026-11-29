# ONCE Execution Safety — external conformance draft v0.1

**Proposed, framework-neutral test contract; not an industry standard or certification.** No ONCE runtime dependency is required. This initial slice is deliberately limited to serial retries across direct process replacement and a controlled non-idempotent HTTP provider. It complements rather than replaces existing ONCE evidence: [first10](../examples/first10/) and [LangGraph replay](../examples/langgraph-once-replay/).

## Quick start

Python 3.10+; standard library only. From the repository root:

```sh
python conformance/hostile_ack.py -- python conformance/reference_adapter.py
```

The minimal reference adapter is a fixture, not production code. The runner first rejects its built-in unsafe negative control in **both** modes, then runs acknowledgement loss and forced process termination against the candidate. A failed candidate returns nonzero. Adapter startup, timeout and execution errors produce failed reports, never PASS. The printed evidence directory contains provider.jsonl, observations.json, report.json and a top-level summary.json, including partial observations when candidate execution fails. Filesystem failures may prevent evidence from being saved and still exit nonzero.

Choose a new evidence location with `--output-dir path` before `--`; an existing directory is rejected so earlier evidence cannot be overwritten.

## Run the actual Once SDK boundary

The neutral runner remains Python-only. This optional adapter exercises `wrapTool` and its durable SQLite authority, rather than implementing protection in adapter code. Build the checkout SDK first (Node 24.15+):

```sh
npm ci --prefix sdk/typescript --ignore-scripts --no-audit --no-fund
npm run build --prefix sdk/typescript
python conformance/hostile_ack.py --output-dir evidence/once-sdk -- node conformance/once_adapter.mjs
python -m unittest discover -s conformance -p 'test_*.py' -v
```

The adapter binds the complete effect and loopback provider origin, reconciles only a unique exact provider match, and never branches on the runner's attempt label. It uses a one-second fixture lease and waits briefly on native IN_FLIGHT before returning native UNKNOWN or CONFIRMED. This exercises abandoned-claim recovery; it does not test competing live workers or recommend production lease tuning. Each invocation uses the same SDK SQLite path. The retained `adapter-state` directory contains the canonical SDK records for inspection.

For a packed or published consumer, copy `once_adapter.mjs` into a fresh directory, install the exact package there, and pass `@once-agent/sdk` as its final argument. Module resolution then uses that consumer's installation; it cannot silently fall back to the source build. Record package version and integrity separately alongside the runner's command/runtime metadata.

`external-conformance.yml` runs the harness regressions, serial reference and source SDK adapter on Windows and Linux, retaining provider evidence. Existing general SDK CI success alone does not establish that this benchmark ran. Source, packed and published SDK results remain maintainer-run fixture evidence, not independent adoption or an external-framework result.

## Integrate a real execution path

Replace the reference command with a trusted executable invoking the candidate's **actual** execution and durable operation services (not a test-only bypass or an adapter implementing the safety invariant itself). Each invocation must run to completion as a single directly killable process, without detached children or outstanding background requests. Use a disposable environment without production credentials or sensitive data; the runner inherits its environment and retains stdout/stderr. This runner is not a security sandbox.

Environment contract:

- ONCE_TEST_URL: loopback provider origin. POST /effect with JSON {"intent": "<ONCE_TEST_INTENT>", "amount": 50}. Every accepted POST creates a distinct receipt; the first commit deliberately loses its acknowledgement. GET /truth returns HTTP 503 until the runner makes truth available, then a JSON array of {"receipt": "...", "effect": {...}} records.
- ONCE_TEST_INTENT: fixed logical intent across all attempts in a scenario; fresh for a new scenario. Map this to the candidate's canonical logical operation identity.
- ONCE_TEST_STATE: persistent disposable directory unique to a scenario. Use the same underlying authority on every invocation; do not reset it.
- ONCE_TEST_ATTEMPT: initial, replacement-1, replacement-2, reconcile or replay. Attempt identity is not logical-effect identity. This value is for labeling, not hardcoding decisions.
- Return zero and emit exactly one JSON object on stdout: {"state":"UNKNOWN"} when unresolved, or {"state":"CONFIRMED","receipt":"<original receipt>"} when confirmed. Route native states to these labels without inventing state. Diagnostics go to stderr. The initial process in the crash case is forcibly killed by the runner instead.

## Normative draft invariants and evidence

| ID | Requirement | Evidence / status |
| --- | --- | --- |
| ES-001 | A lost response is not permission to repeat a consequential write. | Provider counter remains 1 through replacements. Executable. |
| ES-002 | Replacement attempt must preserve logical intent across process failure. | Same input and persistent directory, process killed after durable provider append, subsequent calls remain UNKNOWN. Executable behavioral proxy; canonical identity must additionally be independently audited. |
| ES-003 | Unavailable truth must not convert uncertainty into permission. | Provider truth returns 503 until recovery phase; replacements must remain UNKNOWN. Executable. |
| ES-004 | Confirmation must be based on authoritative evidence; subsequent replay must not create a new effect. | Provider observes successful truth read, original unpredictable receipt returned at reconciliation and replay, counter stays 1. Executable. |
| ES-005 | Conflicting effect or authority binding must be rejected. | Future independent scenario; existing ONCE examples cover parts. |
| ES-006 | Concurrent ownership, expiry and fencing must not authorize a duplicate dispatch. | Future independent scenario; see LangGraph lab for existing local evidence. |
| ES-007 | Missing, rolled back or replaced expected ledger history must not silently reauthorize a write. | Future scenario; requires an independently anchored continuity model. |

The unsafe control deliberately repeats writes and must be detected before the candidate is evaluated. The positive control shows only that the fixture can be satisfied. Provider records are measured outside the adapter's process and persisted to a journal; the adapter's reported state is not a substitute for auditing the actual ledger.

## Summa42 pilot proposal

Target [DTU issue #11](https://github.com/SofiaFlux/summa42/issues/11), specifically the reopened requirement for a real execution and operation-service path. Ask the maintainer to agree on a disposable command/Box integration and canonical state evidence. Run this harness without modifying Summa42's authority model or requiring ONCE as a dependency. Record exact candidate commit, adapter source, runtime, command, provider journal, canonical operation IDs and state transitions, and any divergences. Do not publish sensitive evidence or imply endorsement. An external maintainer should reproduce the result independently.

## Scope and exclusions

This is not distributed exactly-once, provider certification, power-loss validation, a security adversary sandbox, or proof of arbitrary replanning, hidden retry suppression, full authority enforcement, real-kernel routing or production adoption. A cooperative adapter can bypass the intended framework or fake state: independent review of adapter routing and canonical records is mandatory for any external claim. The runner does not isolate or kill process trees, enforce network egress, inspect canonical identity, or test concurrent workers. Keep those cases out of any pass claim. Do not run untrusted code or real refunds.

Publish factual per-scenario results, including failures and untested cases. No paid certification or broad commercial launch is proposed before independent usage and demand are established.
