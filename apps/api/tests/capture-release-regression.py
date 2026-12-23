import json
import re
import sqlite3
import unittest

from pathlib import Path

API = Path(__file__).resolve().parents[1]
ROUTES = API / "src/smart-capture-routes.ts"

NOW = 1800000000000
TOKEN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"


def release_statement():
    source = ROUTES.read_text()

    start = source.index(
        '"/captures/:account/sources/:source/release"'
    )

    end = source.index(
        '"/captures/:account/sources/:source/pages"',
        start,
    )

    section = source[start:end]

    expression = re.search(
        r"\.prepare\(\s*((?:\"[^\"\\]*(?:\\.[^\"\\]*)*\""
        r"\s*\+?\s*)+),?\s*\)",
        section,
    )

    if not expression:
        raise AssertionError(
            "Release SQL contract not found"
        )

    return "".join(
        json.loads(value)
        for value in re.findall(
            r'"(?:[^"\\]|\\.)*"',
            expression.group(1),
        )
    )


SQL = release_statement()


class CaptureReleaseTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row

        migrations = sorted(
            (API / "migrations").glob("*.sql")
        )

        self.assertTrue(migrations)

        for migration in migrations:
            self.db.executescript(
                migration.read_text()
            )

        self.db.execute(
            """
            INSERT INTO capture_sources (
              account_id,
              source_id,
              kind,
              list_id,
              enabled,
              interval_seconds,
              filters_json,
              cursor,
              next_run_at,
              lease_token,
              lease_until,
              updated_at
            ) VALUES (
              ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?
            )
            """,
            (
                "100",
                "likes",
                "likes",
                1,
                60,
                "{}",
                "cursor-before-release",
                NOW - 1000,
                TOKEN,
                NOW + 120000,
                NOW - 1000,
            ),
        )

    def tearDown(self):
        self.db.close()

    def row(self):
        return dict(
            self.db.execute(
                """
                SELECT *
                FROM capture_sources
                WHERE account_id = ?
                  AND source_id = ?
                """,
                ("100", "likes"),
            ).fetchone()
        )

    def release(
        self,
        token=TOKEN,
        account="100",
        source="likes",
        now=NOW,
        delay=900000,
    ):
        return self.db.execute(
            SQL,
            (
                now + delay,
                now,
                account,
                source,
                token,
                now,
            ),
        ).fetchone()

    def assert_unchanged(self, **kwargs):
        before = self.row()
        self.assertIsNone(self.release(**kwargs))
        self.assertEqual(self.row(), before)

    def test_valid_release(self):
        result = self.release()

        self.assertEqual(
            result["next_run_at"],
            NOW + 900000,
        )

        row = self.row()

        self.assertIsNone(row["lease_token"])
        self.assertIsNone(row["lease_until"])
        self.assertEqual(
            row["next_run_at"],
            NOW + 900000,
        )

    def test_preserves_cursor(self):
        before = self.row()
        self.release()
        after = self.row()

        self.assertEqual(
            before["cursor"],
            after["cursor"],
        )

    def test_preserves_configuration(self):
        before = self.row()
        self.release()
        after = self.row()

        for key in (
            "enabled",
            "filters_json",
            "interval_seconds",
            "kind",
            "list_id",
        ):
            self.assertEqual(
                before[key],
                after[key],
            )

    def test_wrong_token(self):
        self.assert_unchanged(token=OTHER)

    def test_wrong_account(self):
        self.assert_unchanged(account="200")

    def test_wrong_source(self):
        self.assert_unchanged(source="bookmarks")

    def test_expired_lease(self):
        self.assert_unchanged(
            now=NOW + 120001,
        )

    def test_exact_expiration_boundary(self):
        self.assert_unchanged(
            now=NOW + 120000,
        )

    def test_repeated_release(self):
        self.assertIsNotNone(self.release())
        self.assert_unchanged()

    def test_disabled_source(self):
        self.db.execute(
            """
            UPDATE capture_sources
            SET enabled = 0
            """
        )

        self.assert_unchanged()

    def test_stale_worker_after_new_claim(self):
        self.db.execute(
            """
            UPDATE capture_sources
            SET lease_token = ?,
                lease_until = ?
            """,
            (OTHER, NOW + 240000),
        )

        self.assert_unchanged(token=TOKEN)

        self.assertIsNotNone(
            self.release(token=OTHER)
        )

    def test_cooldown_blocks_due_discovery(self):
        self.release()

        due = self.db.execute(
            """
            SELECT COUNT(*)
            FROM capture_sources
            WHERE enabled = 1
              AND (
                next_run_at IS NULL
                OR next_run_at <= ?
              )
              AND (
                lease_until IS NULL
                OR lease_until <= ?
              )
            """,
            (NOW, NOW),
        ).fetchone()[0]

        self.assertEqual(due, 0)

    def test_source_due_after_cooldown(self):
        self.release(delay=30000)

        due = self.db.execute(
            """
            SELECT COUNT(*)
            FROM capture_sources
            WHERE enabled = 1
              AND (
                next_run_at IS NULL
                OR next_run_at <= ?
              )
              AND (
                lease_until IS NULL
                OR lease_until <= ?
              )
            """,
            (NOW + 30000, NOW + 30000),
        ).fetchone()[0]

        self.assertEqual(due, 1)

    def test_release_does_not_create_deliveries(self):
        self.release()

        for table in (
            "captured_tweets",
            "captured_tweet_origins",
            "capture_delivery_outbox",
        ):
            count = self.db.execute(
                f"SELECT COUNT(*) FROM {table}"
            ).fetchone()[0]

            self.assertEqual(count, 0)


if __name__ == "__main__":
    print("SQL:", SQL, flush=True)
    unittest.main(verbosity=2)
