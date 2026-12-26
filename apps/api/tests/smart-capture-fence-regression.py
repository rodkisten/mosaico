import re
import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

SOURCE = (
    ROOT / "src/smart-capture-repository.ts"
).read_text()

MIGRATION = (
    ROOT / "migrations/0010_smart_capture.sql"
).read_text()

NOW = 100_000
ACCOUNT = "100"
SOURCE_ID = "likes"
TOKEN = "lease-a"
DESTINATION = "channel-a"


def extract_sql(prefix):
    matches = [
        sql.strip()
        for sql in re.findall(r"`([^`]+)`", SOURCE)
        if sql.strip().startswith(prefix)
    ]

    if len(matches) != 1:
        raise AssertionError(
            f"Expected one SQL statement: {prefix}"
        )

    return matches[0]


UPDATE = extract_sql("UPDATE capture_sources")
TWEET = extract_sql("INSERT INTO captured_tweets\n")
ORIGIN = extract_sql("INSERT INTO captured_tweet_origins")
OUTBOX = extract_sql("INSERT INTO capture_delivery_outbox")

release_match = re.search(
    r'\.prepare\(\s*'
    r'("UPDATE capture_sources SET lease_token = NULL[^;]+?)'
    r',\s*\)',
    SOURCE,
)

if not release_match:
    raise AssertionError("Release statement not found")

RELEASE = "".join(
    re.findall(r'"([^"]*)"', release_match.group(1))
)


class CaptureFenceTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.executescript(MIGRATION)
        self.db.executescript(
            (ROOT / "migrations/0011_capture_fence.sql").read_text()
        )
        self.db.executescript(
            (
                __import__("pathlib").Path(__file__)
                .resolve()
                .parents[1]
                / "migrations"
                / "0015_capture_author_identity.sql"
            ).read_text()
        )

        self.db.executescript(
            (
                ROOT / "migrations"
                / "0024_capture_classification.sql"
            ).read_text()
        )

        self.add_source(SOURCE_ID)

    def tearDown(self):
        self.db.close()

    def add_source(self, source, token=TOKEN):
        self.db.execute(
            """
            INSERT INTO capture_sources (
              account_id, source_id, kind, enabled,
              interval_seconds, filters_json,
              cursor, next_run_at, updated_at,
              lease_token, lease_until
            )
            VALUES (?, ?, ?, 1, 60, '{}',
                    'old', 0, 0, ?, ?)
            """,
            (
                ACCOUNT,
                source,
                source,
                token,
                NOW + 120_000,
            ),
        )
        self.db.commit()

    def source(self, source=SOURCE_ID):
        return self.db.execute(
            """
            SELECT * FROM capture_sources
            WHERE account_id = ? AND source_id = ?
            """,
            (ACCOUNT, source),
        ).fetchone()

    def change(self, sql, params=()):
        self.db.execute(sql, params)
        self.db.commit()

    def count(self, table):
        return self.db.execute(
            f"SELECT COUNT(*) FROM {table}"
        ).fetchone()[0]

    def batch(
        self,
        source=SOURCE_ID,
        token=TOKEN,
        destination=DESTINATION,
        tweets=("200",),
        now=NOW,
    ):
        fence = (ACCOUNT, source, token, now)

        changes = []

        with self.db:
            changes.append(
                self.db.execute(
                    UPDATE,
                    ("new", now + 60_000, now, *fence),
                ).rowcount
            )

            for tweet in dict.fromkeys(tweets):
                changes.append(
                    self.db.execute(
                        TWEET,
                        (ACCOUNT, tweet, now, now, None, *fence),
                    ).rowcount
                )

                changes.append(
                    self.db.execute(
                        ORIGIN,
                        (
                            ACCOUNT,
                            tweet,
                            source,
                            now,
                            now,
                            "eligible",
                            *fence,
                        ),
                    ).rowcount
                )

                changes.append(
                    self.db.execute(
                        OUTBOX,
                        (
                            ACCOUNT,
                            tweet,
                            destination,
                            now,
                            now,
                            "eligible",
                            *fence,
                        ),
                    ).rowcount
                )

            changes.append(
                self.db.execute(
                    RELEASE,
                    fence,
                ).rowcount
            )

        return changes

    def assert_no_writes(self, changes):
        self.assertTrue(
            all(change == 0 for change in changes),
            changes,
        )

        self.assertEqual(self.count("captured_tweets"), 0)
        self.assertEqual(
            self.count("captured_tweet_origins"), 0
        )
        self.assertEqual(
            self.count("capture_delivery_outbox"), 0
        )
        self.assertEqual(self.source()["cursor"], "old")

    def test_valid_lease(self):
        changes = self.batch()

        self.assertEqual(changes, [1, 1, 1, 1, 1])
        self.assertEqual(self.source()["cursor"], "new")
        self.assertEqual(self.count("captured_tweets"), 1)
        self.assertEqual(
            self.count("capture_delivery_outbox"), 1
        )

    def test_stale_worker_after_new_claim(self):
        self.assertEqual(
            self.source()["lease_token"], TOKEN
        )

        self.change(
            """
            UPDATE capture_sources
            SET lease_token = 'lease-b',
                lease_until = ?
            """,
            (NOW + 120_000,),
        )

        self.assert_no_writes(self.batch())

        self.assertEqual(
            self.source()["lease_token"], "lease-b"
        )

    def test_expired_lease(self):
        self.change(
            "UPDATE capture_sources SET lease_until = ?",
            (NOW,),
        )

        self.assert_no_writes(self.batch())

    def test_disabled_source(self):
        self.change(
            "UPDATE capture_sources SET enabled = 0"
        )

        self.assert_no_writes(self.batch())

    def test_configuration_invalidates_lease(self):
        self.change(
            """
            UPDATE capture_sources
            SET filters_json = '{"changed":true}',
                lease_token = NULL,
                lease_until = NULL
            """
        )

        self.assert_no_writes(self.batch())

    def test_duplicate_tweets(self):
        self.batch(tweets=("200", "200", "200"))

        self.assertEqual(self.count("captured_tweets"), 1)
        self.assertEqual(
            self.count("capture_delivery_outbox"), 1
        )

    def test_deduplication_across_sources(self):
        self.batch()

        self.add_source("bookmarks", "lease-b")

        self.batch(
            source="bookmarks",
            token="lease-b",
        )

        self.assertEqual(self.count("captured_tweets"), 1)

        self.assertEqual(
            self.count("captured_tweet_origins"), 2
        )

        self.assertEqual(
            self.count("capture_delivery_outbox"), 1
        )

    def test_distinct_destinations(self):
        self.batch()

        self.add_source("bookmarks", "lease-b")

        self.batch(
            source="bookmarks",
            token="lease-b",
            destination="channel-b",
        )

        self.assertEqual(self.count("captured_tweets"), 1)

        self.assertEqual(
            self.count("capture_delivery_outbox"), 2
        )

    def test_sent_delivery_is_never_requeued(self):
        self.batch()

        self.change(
            """
            UPDATE capture_delivery_outbox
            SET state = 'sent'
            WHERE account_id = ? AND tweet_id = '200'
            """,
            (ACCOUNT,),
        )

        self.change(
            """
            UPDATE capture_sources
            SET lease_token = ?, lease_until = ?
            WHERE account_id = ? AND source_id = ?
            """,
            ("lease-b", NOW + 120_000, ACCOUNT, SOURCE_ID),
        )

        changes = self.batch(
            token="lease-b",
            now=NOW + 1,
        )

        self.assertEqual(changes, [1, 1, 1, 0, 1])

        self.add_source("bookmarks", "lease-c")

        self.batch(
            source="bookmarks",
            token="lease-c",
            now=NOW + 2,
        )

        self.assertEqual(
            self.count("capture_delivery_outbox"), 1
        )

        state = self.db.execute(
            """
            SELECT state FROM capture_delivery_outbox
            WHERE account_id = ? AND tweet_id = '200'
            """,
            (ACCOUNT,),
        ).fetchone()[0]

        self.assertEqual(state, "sent")

        self.assertEqual(
            self.count("captured_tweet_origins"), 2
        )

    def test_stale_worker_preserves_existing_delivery(self):
        self.batch()

        self.change(
            """
            UPDATE capture_delivery_outbox
            SET state = 'sent'
            """
        )

        self.change(
            """
            UPDATE capture_sources
            SET lease_token = 'lease-new',
                lease_until = ?
            """,
            (NOW + 120_000,),
        )

        changes = self.batch(
            token=TOKEN,
            tweets=("201",),
        )

        self.assertTrue(
            all(change == 0 for change in changes)
        )

        self.assertEqual(
            self.count("captured_tweets"), 1
        )

        self.assertEqual(
            self.count("capture_delivery_outbox"), 1
        )

        self.assertEqual(
            self.source()["lease_token"], "lease-new"
        )

    def test_release_after_success(self):
        self.batch()

        source = self.source()

        self.assertIsNone(source["lease_token"])
        self.assertIsNone(source["lease_until"])

    def test_repeated_commit_is_rejected(self):
        self.batch()

        changes = self.batch()

        self.assertTrue(
            all(change == 0 for change in changes)
        )

        self.assertEqual(
            self.count("capture_delivery_outbox"), 1
        )

    def test_empty_page_releases_lease(self):
        changes = self.batch(tweets=())

        self.assertEqual(changes, [1, 1])
        self.assertEqual(self.source()["cursor"], "new")
        self.assertIsNone(self.source()["lease_token"])

    def test_failed_batch_rolls_back_cursor(self):
        self.db.executescript(
            """
            CREATE TRIGGER reject_delivery
            BEFORE INSERT ON capture_delivery_outbox
            BEGIN
              SELECT RAISE(ABORT, 'delivery failure');
            END;
            """
        )

        with self.assertRaises(sqlite3.IntegrityError):
            self.batch()

        self.assertEqual(self.source()["cursor"], "old")
        self.assertEqual(
            self.source()["lease_token"], TOKEN
        )
        self.assertEqual(self.count("captured_tweets"), 0)
        self.assertEqual(
            self.count("captured_tweet_origins"), 0
        )
        self.assertEqual(
            self.count("capture_delivery_outbox"), 0
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
