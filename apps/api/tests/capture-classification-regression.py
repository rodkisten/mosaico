from pathlib import Path
import re
import sqlite3

root = Path(__file__).resolve().parent.parent
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")

migrations = sorted(
    (root / "migrations").glob("*.sql")
)

classification_migration = (
    root / "migrations/0024_capture_classification.sql"
)

assert classification_migration in migrations

for migration in migrations:
    if migration >= classification_migration:
        break
    db.executescript(migration.read_text())

def source(account, name):
    kind = "list" if name.startswith("list:") else name
    list_id = name[5:] if kind == "list" else None

    db.execute(
        """INSERT INTO capture_sources (
             account_id, source_id, kind, list_id,
             enabled, updated_at
           )
           VALUES (?, ?, ?, ?, 1, 1)""",
        (account, name, kind, list_id),
    )

source("100", "likes")
source("100", "bookmarks")
source("200", "likes")

db.execute(
    """INSERT INTO captured_tweets (
         account_id, tweet_id,
         first_seen_at, last_seen_at
       )
       VALUES ('100', '900', 1, 1)"""
)

db.execute(
    """INSERT INTO captured_tweet_origins (
         account_id, tweet_id, source_id,
         first_seen_at, last_seen_at
       )
       VALUES ('100', '900', 'likes', 1, 1)"""
)

db.executescript(
    classification_migration.read_text()
)

for migration in migrations:
    if migration > classification_migration:
        db.executescript(migration.read_text())


assert db.execute(
    """SELECT classification
       FROM captured_tweet_origins
       WHERE tweet_id = '900'"""
).fetchone() == ("eligible",)

print("PASS: legacy migration compatibility")

repository = (
    root / "src/smart-capture-repository.ts"
).read_text()

def query(prefix):
    matches = [
        sql for sql in re.findall(
            r"`([^`]*)`", repository, re.S
        )
        if sql.strip().startswith(prefix)
    ]

    assert len(matches) == 1, prefix
    return matches[0]

tweet_sql = query("INSERT INTO captured_tweets")
origin_sql = query("INSERT INTO captured_tweet_origins")
outbox_sql = query("INSERT INTO capture_delivery_outbox")
cursor_sql = query("UPDATE capture_sources")

release_sql = """
UPDATE capture_sources
SET lease_token = NULL, lease_until = NULL
WHERE account_id = ?
  AND source_id = ?
  AND lease_token = ?
  AND enabled = 1
  AND lease_until > ?
"""

def claim(account, name, token, until=1000):
    db.execute(
        """UPDATE capture_sources
           SET lease_token = ?, lease_until = ?
           WHERE account_id = ?
             AND source_id = ?""",
        (token, until, account, name),
    )
    db.commit()

def ingest(
    tweet,
    classification="eligible",
    account="100",
    name="likes",
    token="lease",
    destination="channel-a",
    author=None,
    now=20,
    cursor="next",
    fail=False,
):
    fence = (account, name, token, now)

    with db:
        advanced = db.execute(
            cursor_sql,
            (cursor, now + 900, now, *fence),
        ).rowcount

        db.execute(
            tweet_sql,
            (
                account, tweet, now, now,
                author, *fence,
            ),
        )

        db.execute(
            origin_sql,
            (
                account, tweet, name,
                now, now, classification,
                *fence,
            ),
        )

        deliveries = db.execute(
            outbox_sql,
            (
                account, tweet, destination,
                now, now, classification,
                *fence,
            ),
        ).rowcount

        if fail:
            raise RuntimeError("injected failure")

        released = db.execute(
            release_sql, fence,
        ).rowcount

        assert advanced == released

    return advanced, deliveries

def capture(
    tweet,
    classification="eligible",
    account="100",
    name="likes",
    **kwargs,
):
    claim(account, name, "lease")

    return ingest(
        tweet, classification,
        account, name, **kwargs,
    )

def classification(
    tweet, account="100", name="likes",
):
    return db.execute(
        """SELECT classification
           FROM captured_tweet_origins
           WHERE account_id = ?
             AND tweet_id = ?
             AND source_id = ?""",
        (account, tweet, name),
    ).fetchone()

def deliveries(tweet, account="100"):
    return db.execute(
        """SELECT destination_id
           FROM capture_delivery_outbox
           WHERE account_id = ?
             AND tweet_id = ?
           ORDER BY destination_id""",
        (account, tweet),
    ).fetchall()

assert capture(
    "901", "pending", author="501",
) == (1, 0)

assert classification("901") == ("pending",)
assert deliveries("901") == []

assert db.execute(
    """SELECT author_id FROM captured_tweets
       WHERE account_id = '100'
         AND tweet_id = '901'"""
).fetchone() == ("501",)

print("PASS: pending persists origin and author without delivery")

assert capture("901", "pending") == (1, 0)
assert deliveries("901") == []

print("PASS: repeated pending observations never enqueue")

assert capture(
    "901", "eligible", now=30,
) == (1, 1)

assert classification("901") == ("eligible",)
assert deliveries("901") == [("channel-a",)]

assert capture(
    "901", "eligible", now=40,
) == (1, 0)

print("PASS: promotion and idempotent delivery")

assert capture(
    "901", "pending",
    destination="channel-b",
    now=50,
) == (1, 0)

assert classification("901") == ("eligible",)
assert deliveries("901") == [("channel-a",)]

print("PASS: pending cannot downgrade or enqueue another destination")

assert capture(
    "901", "pending",
    name="bookmarks",
) == (1, 0)

assert classification(
    "901", name="bookmarks",
) == ("pending",)

assert classification("901") == ("eligible",)

assert capture(
    "901", "eligible",
    name="bookmarks",
) == (1, 0)

assert classification(
    "901", name="bookmarks",
) == ("eligible",)

print("PASS: classification per source and destination deduplication")

assert capture(
    "901", "pending", account="200",
) == (1, 0)

assert classification(
    "901", account="200",
) == ("pending",)

assert deliveries("901", "200") == []

print("PASS: account isolation")

claim("100", "likes", "replacement")

assert ingest(
    "902", "eligible", token="stale",
) == (0, 0)

assert classification("902") is None
assert deliveries("902") == []

assert ingest(
    "902", "eligible", token="replacement",
) == (1, 1)

assert ingest(
    "903", "eligible", token="replacement",
) == (0, 0)

assert classification("903") is None

print("PASS: competing and replayed lease fencing")

claim("100", "likes", "expired", until=20)

assert ingest(
    "904", "eligible", token="expired", now=20,
) == (0, 0)

assert classification("904") is None

print("PASS: expired lease cannot persist or enqueue")

assert capture("905", "pending") == (1, 0)

claim("100", "likes", "lease")

before = db.execute(
    """SELECT cursor, lease_token, next_run_at
       FROM capture_sources
       WHERE account_id = '100'
         AND source_id = 'likes'"""
).fetchone()

try:
    ingest(
        "905", "eligible",
        cursor="must-rollback",
        fail=True,
    )
except RuntimeError:
    pass
else:
    raise AssertionError("Expected rollback")

assert classification("905") == ("pending",)
assert deliveries("905") == []

after = db.execute(
    """SELECT cursor, lease_token, next_run_at
       FROM capture_sources
       WHERE account_id = '100'
         AND source_id = 'likes'"""
).fetchone()

assert before == after

print("PASS: rollback preserves pending classification, cursor and lease")

assert ingest("905", "eligible") == (1, 1)
assert classification("905") == ("eligible",)

print("PASS: promotion retry after rollback")

assert capture("906") == (1, 1)
assert classification("906") == ("eligible",)

print("PASS: legacy eligible behavior")
print("CAPTURE CLASSIFICATION REGRESSION: PASS")
