import sqlite3
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from threading import Barrier

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "examples/disputed-receipts"))
from authority import Authority, Ticket
sys.path.pop(0)

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from once_agent.core import (OnceCore, OperationRequest, ProviderCapabilities,
                             ProviderObservation, ProviderTruth, fingerprint_action)
from once_agent.storage.sqlite import SQLiteOperationStore


class Regression(unittest.TestCase):
    capabilities = ProviderCapabilities(lookup_by_operation_id=True)

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.path = self.root / "authority.db"
        self.guard = Authority(self.path)
        self.ledger = self.root / "provider.log"
        self.reads = 0
        self.first = self.submit()
        self.fp = self.first.action_fingerprint

    def submit(self):
        action = {"tenant": "demo", "order": "A", "units": 1}
        req = OperationRequest("demo:A", fingerprint_action("reserve", action), action)
        return OnceCore(SQLiteOperationStore(self.root / "once.db")).execute(req, provider=self)

    def execute(self, *, operation_id, **kwargs):
        with self.ledger.open("a") as log:
            print(operation_id, file=log)
        return {"reservation": operation_id}

    def lookup(self, **kwargs):
        self.reads += 1
        return ProviderObservation(ProviderTruth.UNKNOWN)

    def record(self, expected, state):
        self.guard.record("demo:A", self.fp, expected, state, "fixture-%d" % expected)

    def ticket(self):
        return self.guard.current("demo:A", self.fp)

    def tearDown(self):
        self.assertEqual(self.ledger.read_text().splitlines(), ["demo:A"])

    def count(self):
        with closing(sqlite3.connect(self.path)) as db:
            return db.execute("SELECT count(*) FROM allocations").fetchone()[0]

    def test_historical_replay_does_not_restore_authority(self):
        self.record(0, "CONFIRMED")
        self.record(1, "DISPUTED")
        replay = self.submit()
        self.assertEqual(replay.source.value, "REPLAYED")
        self.assertEqual(replay.receipt, self.first.receipt)
        self.assertEqual(self.reads, 0)
        with self.assertRaises(ValueError):
            self.record(2, "CONFIRMED")
        self.assertIsNone(self.ticket())
        self.assertEqual(self.count(), 0)

    def test_dispute_first(self):
        self.record(5, "DISPUTED")
        with self.assertRaises(ValueError):
            self.record(1, "CONFIRMED")
        self.assertIsNone(self.ticket())

    def test_stale_after_reopen_and_reconciliation(self):
        self.record(0, "CONFIRMED")
        old = self.ticket()
        self.record(1, "DISPUTED")
        self.guard = Authority(self.path)
        self.assertFalse(self.guard.allocate(old))
        self.record(2, "RECONCILED")
        self.assertFalse(self.guard.allocate(old))
        self.assertTrue(self.guard.allocate(self.ticket()))
        self.assertEqual(self.count(), 1)

    def test_dispute_between_check_and_commit(self):
        self.record(0, "CONFIRMED")
        checked = self.ticket()
        with ThreadPoolExecutor(1) as pool:
            pool.submit(self.record, 1, "DISPUTED").result()
        self.assertFalse(self.guard.allocate(checked))
        self.assertEqual(self.count(), 0)

    def test_missing_and_unknown(self):
        self.assertIsNone(self.ticket())
        self.assertFalse(self.guard.allocate(Ticket("demo:A", self.fp, 1)))
        self.record(0, "UNKNOWN")
        self.assertIsNone(self.ticket())
        self.assertFalse(self.guard.allocate(Ticket("demo:A", self.fp, 1)))

    def test_changed_identity_and_stale_writer(self):
        self.record(0, "CONFIRMED")
        with self.assertRaises(ValueError):
            self.guard.record("demo:A", "other", 1, "UNKNOWN", "x")
        with self.assertRaises(ValueError):
            self.record(0, "RECONCILED")
        self.assertFalse(self.guard.allocate(Ticket("demo:A", "other", 1)))
        self.assertFalse(self.guard.allocate(Ticket("other:A", self.fp, 1)))

    def test_parallel_consumers_and_late_dispute(self):
        self.record(0, "CONFIRMED")
        ticket = self.ticket()
        ready = Barrier(8, timeout=10)

        def consume(_):
            ready.wait()
            return self.guard.allocate(ticket)

        with ThreadPoolExecutor(8) as pool:
            self.assertEqual(sum(pool.map(consume, range(8))), 1)
        self.record(1, "DISPUTED")
        self.assertIsNone(self.ticket())
        self.record(2, "RECONCILED")
        self.assertFalse(self.guard.allocate(self.ticket()))
        self.assertEqual(self.count(), 1)

    def test_late_dispute_blocks_fresh_ticket(self):
        self.record(0, "CONFIRMED")
        self.record(1, "UNKNOWN")
        self.record(2, "RECONCILED")
        ticket = self.ticket()
        self.assertIsNotNone(ticket)
        self.record(1, "DISPUTED")
        self.assertFalse(self.guard.allocate(ticket))
        with self.assertRaises(ValueError):
            self.record(2, "RECONCILED")
        self.assertIsNone(self.ticket())
        self.assertEqual(self.count(), 0)
