# Once Research

## Reliable Execution of Consequential AI Agent Actions Under Retries and Ambiguous Outcomes

**Jamie Oswald — Once Research**  
Published: **26 September 2026**  
Version: **1.0**  
DOI: **10.5281/zenodo.22969881**

[Read the DOI record](https://doi.org/10.5281/zenodo.22969881) · [Once research page](https://onceexec.com/research/) · [Once website](https://onceexec.com/)

### Abstract

AI agents increasingly invoke tools that create externally visible side effects, including payments, refunds, bookings, messages, account changes, deployments, orders, and other mutations. When a tool invocation crosses a network boundary, a timeout or lost acknowledgement can leave the caller unable to determine whether the external effect occurred. A naive retry may therefore transform a recoverable communications failure into a duplicate real-world action.

The paper frames that condition as an ambiguous-outcome execution problem and presents a practical execution-safety model based on stable logical operation identity, effect binding, durable outcome state, conservative handling of `UNKNOWN` outcomes, and authoritative reconciliation where available.

It also describes selective protection: read-only and generation-only tools can remain direct, while consequential mutations are routed through a protection boundary and semantically uncertain tools fail closed.

Once is presented as a reference implementation of this model, including same-machine durable protection, MCP/tool discovery, framework integrations, and hostile-retry evidence across multiple agent frameworks.

The paper does **not** claim universal exactly-once execution. It specifies the assumptions under which a one-effect invariant can be demonstrated and the cases that remain dependent on downstream provider guarantees and authoritative reconciliation.

### Cite this paper

```text
Oswald, Jamie. (2026). Reliable Execution of Consequential AI Agent Actions Under Retries and Ambiguous Outcomes (Version 1.0). Zenodo. https://doi.org/10.5281/zenodo.22969881
```

### Reproducibility and implementation

The public implementation and evidence labs are maintained in this repository. Relevant areas include:

- automatic tool classification and Connect protection wiring;
- logical operation identity and effect binding;
- durable same-machine protection;
- reconciliation for ambiguous outcomes;
- LangGraph, CrewAI, and Agno hostile-retry evidence;
- selective Gateway `DIRECT / PROTECT / BLOCK` routing.

See the main [README](./README.md) and [automatic Connect guide](./docs/CONNECT_AUTO.md) for current implementation boundaries.

## ONCE II | Reproduction and reporting

- [Methods manuscript, 3 December 2026](https://doi.org/10.5281/zenodo.24779184)
- [Public OSF registration](https://osf.io/w6kq2/) and [registered attachment](https://osf.io/download/8da52/)
- [Local retry pilot](./examples/retry-safety-test/README.md)
- [Independent evaluation thread](https://github.com/stringsofthemind-oss/once/issues/267)

### Methods update for the next manuscript revision

The Open Science Framework registered the ONCE II protocol on 3 December
2026 at 10:33 UTC. The registration is public. The attached file
`ONCE-II-OSF-protocol-for-review.md` has SHA-256
`50f5f34092691626e67004afb5da8e10879f5f27539a91043d1ec4b6b6846aff`.
The public registration establishes the protocol date. It does not establish
when every implementation component was frozen. The designated public
randomness round was scheduled for 15 December 2026, which has passed.
No confirmatory results are reported here.

### What to replicate

Use an isolated provider with a journal under its own control. Give A and B
different authorized IDs but identical payloads. Lose A's acknowledgement
after commit. Separately terminate the worker after commit. Compare a blind
retry, a durable stop on ambiguity and ONCE under declared capabilities.
Keep an additional native-key control separate. Record key retention, lookup
authority, state lifetime and which process can write each journal.
A receipt for A must never confirm B. Check commits after the response
deadline through the end of the observation window.

The four-request ticket example exercises a different sequence, including
a changed title. It demonstrates failure modes. It cannot estimate either
registered effect size. A replicated fixture, a custom integration and a
deployment are three distinct kinds of evidence.

### Reporting checklist

1. Locate dated evidence for the pre-registration versions of the runner,
   scorer, generator, exclusions, environment and analysis before treating
   any schedule as held out. Never substitute today's hashes for historical
   evidence. Document deviations. If the original freeze cannot be supported,
   keep those analyses exploratory and register a new prospective design
   with a future randomness source before collecting fresh observations.
2. Report every paired block by stratum. Retain valid timeouts and unresolved
   outcomes. Keep missing records distinct from observed failures. Account
   for any reserve use with the original record and instrumentation evidence.
3. For duplicate commits report both discordant cell counts for ONCE and
   blind retry. For safe, timely completion of both intents do the same for
   ONCE and durable stop. Report paired differences, uncertainty and the four
   adjusted tests specified in the study plan. Include null and adverse results.
4. Archive redacted event traces, receipt ownership, manifest, analysis code
   and exact reproduction commands. Verify the archived files from a clean
   environment before adding an availability statement.
5. Confirm human authorship, project interests, funding and AI assistance
   with the author before submission. Keep the December draft and this
   reporting note distinct from peer review or acceptance.

### Volunteer replication brief

Can you reproduce a duplicate or a wrong receipt after a lost response?
Run the [local pilot](./examples/retry-safety-test/README.md) with fake
tickets only. Please share the revision, runtime, first point of friction,
calls, provider commits and returned receipt IDs in the existing evaluation
thread. Disagreements and inconclusive results are useful. No credentials,
production logs or personal data are required.
