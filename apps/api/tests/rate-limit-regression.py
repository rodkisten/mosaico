import re
import sqlite3
from pathlib import Path

root = Path(__file__).resolve().parents[1]
db = sqlite3.connect(":memory:")
for migration in sorted((root / "migrations").glob("*.sql")):
    db.executescript(migration.read_text())

source = (root / "src/rate-limits/repository.ts").read_text()
insert = re.search(r"const insertObservation = `(.*?)`;", source, re.DOTALL)[1]
upsert = re.search(r"const upsertBucket = `(.*?)`;", source, re.DOTALL)[1]


def observe(id, at, remaining, reset, cooldown=None, account="1"):
    key = (account, "Likes", "unknown")
    with db:
        db.execute(insert, (id, *key, "x3", 200, 100, remaining, reset, None, at))
        db.execute(upsert, (*key, 100, remaining, reset, cooldown, at))


def bucket(account="1"):
    return db.execute(
        "SELECT remaining, reset_at, cooldown_until FROM rate_limit_buckets "
        "WHERE account_id = ?", (account,)
    ).fetchone()


observe("a", 10, 80, 100)
assert bucket() == (80, 100, None)
observe("b", 20, 40, 100)
assert bucket() == (40, 100, None)
observe("b", 30, 0, 100, 100)
assert bucket() == (40, 100, None)
observe("c", 15, 90, 100)
assert bucket() == (40, 100, None)
observe("d", 30, 60, 100)
assert bucket() == (40, 100, None)
observe("e", 40, 0, 100, 110)
observe("f", 50, None, 100)
assert bucket() == (0, 100, 110)
observe("g", 101, 99, 200)
assert bucket() == (99, 200, 110)
observe("h", 102, 2, 200, account="2")
assert bucket("2") == (2, 200, None)
assert bucket() == (99, 200, 110)
assert db.execute("SELECT COUNT(*) FROM rate_limit_observations").fetchone() == (8,)
print("PASS: rate limit repository SQL regression")

