import pathlib
import re
import sqlite3
import unittest
import uuid
from pathlib import Path

ROOT = pathlib.Path(__file__).resolve().parents[1]

SOURCE = (
    ROOT / "src/capture-relay-repository.ts"
).read_text()

NOW = 1_800_000_000_000
ACCOUNT = "100"
TWEET = "123456"
DESTINATION = "-100123:42"


def extract_sql(function):
    pattern = (
        r"export async function "
        + re.escape(function)
        + r"\("
    )

    match = re.search(pattern, SOURCE)

    if not match:
        raise RuntimeError(
            f"Function not found: {function}"
        )

    body = SOURCE[match.end():]

    sql = re.search(
        r"\.prepare\(\s*`([^`]+)`\s*\)",
        body,
        re.S,
    )

    if not sql:
        raise RuntimeError(
            f"SQL not found: {function}"
        )

    return sql.group(1)


CLAIM = extract_sql("claimCaptureDelivery")
FINISH = extract_sql("finishCaptureDelivery")
DEFER = extract_sql("deferCaptureDelivery")


class CaptureRelayTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row

        self.db.execute("PRAGMA foreign_keys = ON")

        for name in [
            "0010_smart_capture.sql",
            "0012_capture_relay_bridge.sql",
        ]:
            self.db.executescript(
                (ROOT / "migrations" / name).read_text()
            )

        self.relay_id = str(uuid.uuid4())

        self.insert()

        self.db.executescript(
            (
                Path(__file__).resolve().parents[1]
                / "migrations/0014_capture_relay_retry_budget.sql"
            ).read_text()
        )

    def tearDown(self):
        self.db.close()

    def insert(
        self,
        account=ACCOUNT,
        tweet=TWEET,
        destination=DESTINATION,
        due=NOW,
    ):
        self.db.execute(
            """
            INSERT OR IGNORE INTO captured_tweets
            VALUES (?, ?, ?, ?)
            """,
            (account, tweet, NOW, NOW),
        )

        self.db.execute(
            """
            INSERT INTO capture_delivery_outbox (
                account_id,
                tweet_id,
                destination_id,
                next_attempt_at,
                updated_at
            )
            VALUES (?, ?, ?, ?, ?)
            """,
            (account, tweet, destination, due, NOW),
        )

    def claim(self, now=NOW):
        return self.db.execute(
            CLAIM,
            (
                str(uuid.uuid4()),
                now + 60_000,
                now,
            ),
        ).fetchone()

    def finish(
        self,
        job,
        state="sent",
        status="sent",
        relay_id=None,
        now=NOW + 1,
    ):
        result = self.db.execute(
            FINISH,
            (
                state,
                relay_id or self.relay_id,
                status,
                now + 30_000,
                now,
                job["account_id"],
                job["tweet_id"],
                job["destination_id"],
                job["lease_token"],
            ),
        )

        return result.rowcount

    def defer(self, job, now=NOW + 1):
        delay = min(
            900_000,
            15_000 * 2 ** min(job["attempts"], 6),
        )

        result = self.db.execute(
            DEFER,
            (
                now + delay,
                now,
                job["account_id"],
                job["tweet_id"],
                job["destination_id"],
                job["lease_token"],
            ),
        )

        return result.rowcount

    def row(self):
        return self.db.execute(
            """
            SELECT *
            FROM capture_delivery_outbox
            WHERE account_id = ?
              AND tweet_id = ?
              AND destination_id = ?
            """,
            (ACCOUNT, TWEET, DESTINATION),
        ).fetchone()

    def test_claim_sets_lease(self):
        job = self.claim()

        self.assertEqual(job["state"], "sending")
        self.assertEqual(job["attempts"], 1)
        self.assertEqual(
            job["lease_until"],
            NOW + 60_000,
        )

        uuid.UUID(job["lease_token"])

    def test_active_lease_excludes_second_claim(self):
        self.assertIsNotNone(self.claim())
        self.assertIsNone(self.claim(NOW + 1))

    def test_future_job_is_not_claimed(self):
        self.db.execute(
            """
            UPDATE capture_delivery_outbox
            SET next_attempt_at = ?
            """,
            (NOW + 1000,),
        )

        self.assertIsNone(self.claim())

    def test_expired_lease_can_be_reclaimed(self):
        first = self.claim()
        second = self.claim(NOW + 60_000)

        self.assertNotEqual(
            first["lease_token"],
            second["lease_token"],
        )

        self.assertEqual(second["attempts"], 2)

    def test_expired_lease_cannot_finish(self):
        job = self.claim()

        self.assertEqual(
            self.finish(job, now=NOW + 60_000),
            0,
        )

    def test_stale_worker_cannot_finish(self):
        first = self.claim()
        second = self.claim(NOW + 60_000)

        self.assertEqual(
            self.finish(first, now=NOW + 60_001),
            0,
        )

        self.assertEqual(
            self.row()["lease_token"],
            second["lease_token"],
        )

    def test_stale_worker_cannot_defer(self):
        first = self.claim()
        second = self.claim(NOW + 60_000)

        self.assertEqual(
            self.defer(first, now=NOW + 60_001),
            0,
        )

        self.assertEqual(
            self.row()["lease_token"],
            second["lease_token"],
        )

    def test_queue_acceptance_is_not_delivery(self):
        job = self.claim()

        self.assertEqual(
            self.finish(
                job,
                state="sending",
                status="queued",
            ),
            1,
        )

        row = self.row()

        self.assertEqual(row["state"], "sending")
        self.assertEqual(row["relay_status"], "queued")
        self.assertEqual(row["relay_job_id"], self.relay_id)
        self.assertIsNone(row["lease_token"])
        self.assertIsNone(row["lease_until"])

    def test_polling_respects_next_attempt(self):
        self.finish(
            self.claim(),
            state="sending",
            status="processing",
        )

        self.assertIsNone(self.claim(NOW + 30_000))

        job = self.claim(NOW + 30_001)

        self.assertEqual(
            job["relay_job_id"],
            self.relay_id,
        )

    def test_existing_relay_identity_is_immutable(self):
        self.finish(
            self.claim(),
            state="sending",
            status="queued",
        )

        job = self.claim(NOW + 30_001)

        self.assertEqual(
            self.finish(
                job,
                relay_id=str(uuid.uuid4()),
                now=NOW + 30_002,
            ),
            0,
        )

        self.assertEqual(
            self.row()["relay_job_id"],
            self.relay_id,
        )

    def test_sent_confirmation_releases_lease(self):
        self.assertEqual(self.finish(self.claim()), 1)

        row = self.row()

        self.assertEqual(row["state"], "sent")
        self.assertIsNone(row["lease_token"])
        self.assertIsNone(row["lease_until"])
        self.assertIsNone(self.claim(NOW + 900_000))

    def test_terminal_states_are_not_reclaimed(self):
        for state in ["sent", "failed", "uncertain"]:
            with self.subTest(state=state):
                self.db.execute(
                    """
                    UPDATE capture_delivery_outbox
                    SET state = ?
                    """,
                    (state,),
                )

                self.assertIsNone(
                    self.claim(NOW + 900_000)
                )

    def test_defer_releases_lease_and_sets_backoff(self):
        job = self.claim()

        self.assertEqual(self.defer(job), 1)

        row = self.row()

        self.assertIsNone(row["lease_token"])
        self.assertIsNone(row["lease_until"])

        self.assertEqual(
            row["last_error"],
            "RELAY_UNAVAILABLE",
        )

        self.assertEqual(
            row["next_attempt_at"],
            NOW + 30_001,
        )

        self.assertIsNone(self.claim(NOW + 30_000))
        self.assertIsNotNone(self.claim(NOW + 30_001))

    def test_defer_preserves_remote_job(self):
        self.finish(
            self.claim(),
            state="sending",
            status="queued",
        )

        job = self.claim(NOW + 30_001)

        self.assertEqual(
            self.defer(job, NOW + 30_002),
            1,
        )

        self.assertEqual(
            self.row()["relay_job_id"],
            self.relay_id,
        )

    def test_success_clears_previous_error(self):
        self.defer(self.claim())

        job = self.claim(NOW + 30_001)

        self.assertEqual(
            self.finish(job, now=NOW + 30_002),
            1,
        )

        self.assertIsNone(self.row()["last_error"])

    def test_finish_is_not_repeatable(self):
        job = self.claim()

        self.assertEqual(self.finish(job), 1)
        self.assertEqual(self.finish(job), 0)

    def test_destinations_have_independent_leases(self):
        self.insert(destination="-100123:43")

        first = self.claim()
        second = self.claim()

        self.assertNotEqual(
            first["destination_id"],
            second["destination_id"],
        )

        self.assertEqual(self.finish(first), 1)
        self.assertEqual(self.finish(second), 1)

    def test_duplicate_outbox_identity_is_rejected(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert()

    def test_accounts_have_independent_leases(self):
        self.insert(account="200")

        first = self.claim()
        second = self.claim()

        self.assertNotEqual(
            first["account_id"],
            second["account_id"],
        )

    def test_oldest_due_job_has_priority(self):
        self.insert(
            tweet="999",
            due=NOW - 1000,
        )

        self.assertEqual(
            self.claim()["tweet_id"],
            "999",
        )

    def test_database_integrity(self):
        self.finish(self.claim())

        self.assertEqual(
            self.db.execute(
                "PRAGMA integrity_check"
            ).fetchone()[0],
            "ok",
        )

        self.assertEqual(
            self.db.execute(
                "PRAGMA foreign_key_check"
            ).fetchall(),
            [],
        )



class CaptureRelayFailureTests(CaptureRelayTests):
    def setUp(self):
        super().setUp()

        source = (
            ROOT / "src/capture-relay-failures.ts"
        ).read_text()

        self.failure_sql = re.search(
            r"\.prepare\(\s*`([^`]+)`\s*\)",
            source,
            re.S,
        ).group(1)

    def fail(
        self,
        job,
        state="uncertain",
        error="RELAY_JOB_MISSING",
        now=NOW + 1,
        delay=0,
    ):
        return self.db.execute(
            self.failure_sql,
            (
                state,
                now + delay,
                now,
                error,
                job["account_id"],
                job["tweet_id"],
                job["destination_id"],
                job["lease_token"],
                job["relay_job_id"],
            ),
        ).rowcount

    def test_failure_cooldown(self):
        self.assertEqual(
            self.fail(
                self.claim(),
                state="sending",
                error="RELAY_RATE_LIMITED",
                delay=120_000,
            ),
            1,
        )

        self.assertEqual(
            self.row()["last_error"],
            "RELAY_RATE_LIMITED",
        )

        self.assertIsNone(self.claim(NOW + 120_000))
        self.assertIsNotNone(self.claim(NOW + 120_001))

    def test_failure_quarantine_is_terminal(self):
        self.assertEqual(self.fail(self.claim()), 1)
        self.assertEqual(self.row()["state"], "uncertain")
        self.assertIsNone(self.claim(NOW + 900_000))

    def test_failure_preserves_remote_identity(self):
        self.finish(
            self.claim(),
            state="sending",
            status="queued",
        )

        job = self.claim(NOW + 30_001)

        self.assertEqual(
            self.fail(job, now=NOW + 30_002),
            1,
        )

        self.assertEqual(
            self.row()["relay_job_id"],
            self.relay_id,
        )

    def test_failure_rejects_expired_lease(self):
        self.assertEqual(
            self.fail(
                self.claim(),
                now=NOW + 60_000,
            ),
            0,
        )

    def test_failure_rejects_stale_worker(self):
        first = self.claim()
        second = self.claim(NOW + 60_000)

        self.assertEqual(
            self.fail(first, now=NOW + 60_001),
            0,
        )

        self.assertEqual(
            self.row()["lease_token"],
            second["lease_token"],
        )

    def test_failure_rejects_wrong_remote_identity(self):
        job = dict(self.claim())
        job["relay_job_id"] = str(uuid.uuid4())

        self.assertEqual(self.fail(job), 0)

    def test_failure_cannot_overwrite_sent(self):
        job = self.claim()

        self.assertEqual(self.finish(job), 1)
        self.assertEqual(self.fail(job), 0)
        self.assertEqual(self.row()["state"], "sent")


if __name__ == "__main__":
    unittest.main(verbosity=2)
