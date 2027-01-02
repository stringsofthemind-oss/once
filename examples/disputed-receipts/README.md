# Disputed receipts (experimental Python example)

Run from repository root with Python 3.9+ and SQLite 3.24+.

    python -m unittest discover -s sdk/python/tests -p test_disputed_receipts.py -v

A confirmed ONCE replay describes the original reservation. It cannot grant
permission for a later allocation. This example keeps that policy outside the SDK.
The independent provider log counts reservations and SQLite counts allocations.
The original reservation and receipt remain intact when the authority changes.

A trusted observer calls record with tenant-scoped operation ID, complete action
fingerprint, expected revision (initially zero), state and evidence reference.
Only that observer may assert CONFIRMED from authoritative evidence or RECONCILED
after resolving all outstanding conflicts. Evidence strings are references only.
Late matching negative reports append a new blocking revision even if stale.
Duplicates can therefore require another review. A stale positive cannot reopen
the gate. Missing state or a None ticket means stop. On any storage or binding
error halt processing and investigate. Never bypass the guard.

Pass a fresh current() ticket to allocate(). False means no new allocation.
The transaction rereads state and revision under a SQLite writer lock. A dispute
committed first blocks the allocation. If allocation commits first, a later
dispute cannot undo it. One allocation per reservation is a fixture constraint.

Scope is one trusted, persistent local database with all consumers cooperating.
No tamper resistance, authenticated evidence ingestion, automatic provider
notifications or protection during reporting delay. Raw SQL can bypass policy.
Reopening connections tests persistence, not crash durability. No CrewAI runtime
or remote provider was exercised. For remote effects require provider-side
conditional execution or equivalent coordination. An HTTP call after a local
check reintroduces the race. Do not treat this as independent replication.
