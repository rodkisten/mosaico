import re
import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

SOURCE = (
    ROOT / "src/capture-relay-circuit.ts"
).read_text()

MIGRATION = (
    ROOT / "migrations/0013_capture_relay_circuit.sql"
).read_text()

def query(name):
    pattern = (
        r"export async function "
        + name
        + r"\([\s\S]*?\.prepare\(`([\s\S]*?)`\)"
    )

    match = re.search(pattern, SOURCE)

    if not match:
        raise RuntimeError(f"Missing SQL: {name}")

    return match.group(1)

ACQUIRE = query("acquireRelayCircuit")
CHECK = query("checkRelayCircuit")
FAIL = query("recordCircuitFailure")
SUCCESS = query("recordCircuitSuccess")
RELEASE = query("releaseRelayCircuit")

class CircuitTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.db.executescript(MIGRATION)

    def tearDown(self):
        self.db.close()

    def row(self):
        return self.db.execute(
            "SELECT * FROM capture_relay_circuit"
        ).fetchone()

    def acquire(self, token="a", now=1000):
        return self.db.execute(
            ACQUIRE, (token, now + 120000, now)
        ).fetchone()

    def fail(self, token="a", now=2000, delay=60000):
        return self.db.execute(
            FAIL,
            (1, delay, now, "RELAY_RATE_LIMITED", token),
        ).rowcount

    def release(self, token="a", now=3000):
        return self.db.execute(
            RELEASE, (now, token)
        ).rowcount

    def test_migration_idempotent(self):
        self.db.executescript(MIGRATION)
        count = self.db.execute(
            "SELECT COUNT(*) FROM capture_relay_circuit"
        ).fetchone()[0]
        self.assertEqual(count, 1)

    def test_exclusive_lease(self):
        self.assertIsNotNone(self.acquire())
        self.assertIsNone(self.acquire("b"))

    def test_expired_lease_reclaim(self):
        self.acquire()
        self.assertIsNotNone(
            self.acquire("b", 121000)
        )

    def test_stale_release_rejected(self):
        self.acquire()
        self.acquire("b", 121000)
        self.assertEqual(
            self.release("a", 121001), 0
        )
        self.assertEqual(
            self.row()["lease_token"], "b"
        )

    def test_open_blocks_other_ticks(self):
        self.acquire()
        self.assertEqual(self.fail(), 1)
        self.release()
        self.assertIsNone(
            self.acquire("b", 4000)
        )

    def test_open_state_persists_after_release(self):
        self.acquire()
        self.fail()
        self.release()
        self.assertEqual(
            self.row()["state"], "open"
        )
        self.assertEqual(
            self.row()["open_until"], 62000
        )

    def test_half_open_single_probe(self):
        self.acquire()
        self.fail()
        self.release()

        lease = self.acquire("b", 62000)

        self.assertEqual(
            lease["state"], "half-open"
        )
        self.assertIsNone(
            self.acquire("c", 62001)
        )

    def test_probe_success_closes_circuit(self):
        self.acquire()
        self.fail()
        self.release()
        self.acquire("b", 62000)

        self.db.execute(
            SUCCESS, (62001, "b")
        )

        row = self.row()

        self.assertEqual(row["state"], "closed")
        self.assertEqual(row["open_until"], 0)
        self.assertEqual(
            row["consecutive_failures"], 0
        )
        self.assertIsNone(row["last_error"])

    def test_failed_probe_reopens(self):
        self.acquire()
        self.fail()
        self.release()
        self.acquire("b", 62000)

        self.fail("b", 62001, 300000)

        self.assertEqual(
            self.row()["state"], "open"
        )
        self.assertEqual(
            self.row()["open_until"], 362001
        )

    def test_stale_success_cannot_close(self):
        self.acquire()
        self.acquire("b", 121000)
        self.fail("b", 121001)

        result = self.db.execute(
            SUCCESS, (121002, "a")
        )

        self.assertEqual(result.rowcount, 0)
        self.assertEqual(
            self.row()["state"], "open"
        )

    def test_expired_failure_rejected(self):
        self.acquire()

        self.assertEqual(
            self.fail("a", 121000), 0
        )

    def test_guard_rejects_open_circuit(self):
        self.acquire()
        self.fail()

        self.assertIsNone(
            self.db.execute(
                CHECK, ("a", 2001)
            ).fetchone()
        )

    def test_guard_rejects_expired_lease(self):
        self.acquire()

        self.assertIsNone(
            self.db.execute(
                CHECK, ("a", 121000)
            ).fetchone()
        )

    def test_failure_count_persists(self):
        self.acquire()
        self.fail(delay=0)
        self.release()

        lease = self.acquire("b", 4000)

        self.assertEqual(
            lease["consecutive_failures"], 1
        )

    def test_database_integrity(self):
        self.assertEqual(
            self.db.execute(
                "PRAGMA integrity_check"
            ).fetchone()[0],
            "ok",
        )

if __name__ == "__main__":
    unittest.main(verbosity=2)
