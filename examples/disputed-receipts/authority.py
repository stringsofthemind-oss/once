"""Reference only. One reservation permits one local allocation, never an RPC."""
import sqlite3
from contextlib import closing, contextmanager
from dataclasses import dataclass


@dataclass(frozen=True)
class Ticket:
    operation: str
    fingerprint: str
    revision: int


class Authority:
    def __init__(self, path):
        self.path = path
        with closing(sqlite3.connect(path)) as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS observations(
                    operation TEXT NOT NULL, fingerprint TEXT NOT NULL,
                    revision INTEGER NOT NULL, state TEXT NOT NULL
                    CHECK(state IN ('CONFIRMED','UNKNOWN','DISPUTED','RECONCILED')),
                    evidence TEXT NOT NULL, PRIMARY KEY(operation, revision));
                CREATE TABLE IF NOT EXISTS allocations(
                    operation TEXT PRIMARY KEY NOT NULL, revision INTEGER NOT NULL);
            """)

    @contextmanager
    def _transaction(self):
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("BEGIN IMMEDIATE")
            yield db

    @staticmethod
    def _last(db, operation):
        return db.execute("""
            SELECT fingerprint, revision, state FROM observations
            WHERE operation=? ORDER BY revision DESC LIMIT 1
        """, (operation,)).fetchone()

    def record(self, operation, fingerprint, expected, state, evidence):
        """Trusted writer only. Late negative evidence always blocks the matching operation."""
        if not all(isinstance(v, str) and v.strip()
                   for v in (operation, fingerprint, evidence)):
            raise ValueError("missing identity or evidence reference")
        with self._transaction() as db:
            row = self._last(db, operation)
            if (not row or row[0] == fingerprint) and state in ("UNKNOWN", "DISPUTED"):
                expected = row[1] if row else 0
                if row and row[2] == "DISPUTED":
                    state = "DISPUTED"
            if (row and row[:2] != (fingerprint, expected)) or (not row and expected != 0):
                raise ValueError("stale revision or changed operation")
            if state == "CONFIRMED" and row:
                raise ValueError("a replay cannot clear uncertainty")
            if state == "RECONCILED" and (not row or row[2] not in ("DISPUTED", "UNKNOWN")):
                raise ValueError("nothing to reconcile")
            db.execute("INSERT INTO observations VALUES (?,?,?,?,?)",
                       (operation, fingerprint, expected + 1, state, evidence))

    def current(self, operation, fingerprint):
        with closing(sqlite3.connect(self.path)) as db:
            row = self._last(db, operation)
            if row and row[0] == fingerprint and row[2] in ("CONFIRMED", "RECONCILED"):
                return Ticket(operation, fingerprint, row[1])
            return None

    def allocate(self, ticket):
        """Recheck under the same write lock as the entire local effect."""
        with self._transaction() as db:
            row = self._last(db, ticket.operation)
            if not row or row[:2] != (ticket.fingerprint, ticket.revision):
                return False
            if row[2] not in ("CONFIRMED", "RECONCILED"):
                return False
            return db.execute("""
                INSERT INTO allocations VALUES (?,?) ON CONFLICT(operation) DO NOTHING
            """, (ticket.operation, ticket.revision)).rowcount == 1
