import re
import sqlite3
from pathlib import Path

root = Path(__file__).resolve().parents[1]
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")

for migration in ("0010_smart_capture.sql", "0011_capture_fence.sql"):
    db.executescript((root / "migrations" / migration).read_text())

source = (root / "src/smart-capture-repository.ts").read_text()
# Exercise the actual guarded UPDATE embedded in the TypeScript repository.
match = re.search(
    r"UPDATE capture_sources\s+SET cursor = \?, next_run_at = \?, "
    r"updated_at = \?, lease_token = \?\s+WHERE account_id = \? "
    r"AND source_id = \?",
    source,
)
assert match, "Capture fence query changed without updating regression tests"
update_cursor = match.group(0)

db.executemany(
    """
    INSERT INTO capture_sources (
      account_id, source_id, kind, enabled, interval_seconds,
      lease_token, lease_until, updated_at
    ) VALUES ('1', ?, ?, 1, 900, 'lease-A', 2000, 100)
    """,
    (("likes", "likes"), ("bookmarks", "bookmarks")),
)
db.commit()


def ingest(source_id, lease, tweet_id, channel, at):
    with db:
        db.execute(
            update_cursor,
            ("cursor-next", 3000, at, lease, "1", source_id),
        )
        db.execute(
            """
            INSERT INTO captured_tweets (
              account_id, tweet_id, first_seen_at, last_seen_at
            ) VALUES ('1', ?, ?, ?)
            ON CONFLICT(account_id, tweet_id) DO UPDATE
              SET last_seen_at = excluded.last_seen_at
            """,
            (tweet_id, at, at),
        )
        db.execute(
            """
            INSERT INTO captured_tweet_origins (
              account_id, tweet_id, source_id, first_seen_at, last_seen_at
            ) VALUES ('1', ?, ?, ?, ?)
            ON CONFLICT(account_id, tweet_id, source_id) DO UPDATE
              SET last_seen_at = excluded.last_seen_at
            """,
            (tweet_id, source_id, at, at),
        )
        db.execute(
            """
            INSERT INTO capture_delivery_outbox (
              account_id, tweet_id, destination_id, state,
              attempts, next_attempt_at, updated_at
            ) VALUES ('1', ?, ?, 'pending', 0, ?, ?)
            ON CONFLICT(account_id, tweet_id, destination_id) DO NOTHING
            """,
            (tweet_id, channel, at, at),
        )


ingest("likes", "lease-A", "101", "default", 1000)
db.execute(
    "UPDATE capture_delivery_outbox SET state = 'sent' "
    "WHERE account_id = '1' AND tweet_id = '101'"
)
db.commit()
ingest("likes", "lease-A", "101", "default", 1001)
ingest("bookmarks", "lease-A", "101", "default", 1002)
assert db.execute("SELECT COUNT(*) FROM captured_tweets").fetchone()[0] == 1
assert db.execute("SELECT COUNT(*) FROM captured_tweet_origins").fetchone()[0] == 2
assert db.execute("SELECT COUNT(*) FROM capture_delivery_outbox").fetchone()[0] == 1
assert db.execute(
    "SELECT state FROM capture_delivery_outbox WHERE tweet_id = '101'"
).fetchone()[0] == "sent"
print("PASS duplicate likes/bookmarks preserve a single sent delivery")

ingest("likes", "lease-A", "101", "secondary", 1003)
assert db.execute("SELECT COUNT(*) FROM capture_delivery_outbox").fetchone()[0] == 2
print("PASS distinct canonical Relay channels produce distinct deliveries")

# Simulate lease ownership changing after the optimistic read and before batch.
db.execute(
    "UPDATE capture_sources SET lease_token = 'lease-B' "
    "WHERE account_id = '1' AND source_id = 'likes'"
)
db.commit()
try:
    ingest("likes", "lease-A", "102", "default", 1004)
except sqlite3.IntegrityError as error:
    assert "CAPTURE_LEASE_LOST" in str(error)
else:
    raise AssertionError("Stale lease was accepted")

assert db.execute(
    "SELECT COUNT(*) FROM captured_tweets WHERE tweet_id = '102'"
).fetchone()[0] == 0
assert db.execute(
    "SELECT COUNT(*) FROM capture_delivery_outbox WHERE tweet_id = '102'"
).fetchone()[0] == 0
print("PASS stale lease aborts the entire atomic page")

try:
    ingest("bookmarks", "lease-A", "103", "default", 2000)
except sqlite3.IntegrityError as error:
    assert "CAPTURE_LEASE_LOST" in str(error)
else:
    raise AssertionError("Expired lease was accepted")
assert db.execute(
    "SELECT COUNT(*) FROM captured_tweets WHERE tweet_id = '103'"
).fetchone()[0] == 0
print("PASS expired lease does not write captures")
