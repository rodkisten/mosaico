from pathlib import Path
import hashlib
import json
import re
import sqlite3

root = Path(__file__).resolve().parent.parent
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")

for migration in sorted(
    (root / "migrations").glob("*.sql")
):
    db.executescript(migration.read_text())

db.executemany(
    """INSERT INTO security_principals
       (id, provider, subject, created_at)
       VALUES (?, 'credential', ?, 1)""",
    [("a", "operator-a"), ("b", "operator-b")],
)

db.executemany(
    """INSERT INTO security_account_grants
       (principal_id, account_id, permission, created_at)
       VALUES (?, ?, 'write', 1)""",
    [("a", "100"), ("b", "200")],
)

db.execute(
    """INSERT INTO lists
       (id, name, owner_id, updated_at)
       VALUES ('10', 'External', '999', 1)"""
)

db.executemany(
    """INSERT INTO security_account_lists
       (account_id, list_id, created_at)
       VALUES (?, '10', 1)""",
    [("100",), ("200",)],
)

def queries(filename):
    source = (
        root / "src/security" / filename
    ).read_text()

    return re.findall(
        r"\.prepare\(\s*`([^`]*)`",
        source,
        re.S,
    )

create_sql, = queries(
    "staging-session-repository.ts"
)

append_sql, replay_sql = queries(
    "staging-page-repository.ts"
)

def create(
    session="session-a",
    account="100",
    actor="a",
    revision=0,
):
    return db.execute(
        create_sql,
        (
            session, revision, 10, 100,
            account, "10", actor, revision,
        ),
    ).rowcount

def append(
    sequence,
    cursor,
    next_cursor,
    actor="a",
    account="100",
    now=20,
    session="session-a",
    members=None,
):
    payload = json.dumps(members or [])
    digest = hashlib.sha256(
        json.dumps(
            [sequence, cursor, next_cursor, payload]
        ).encode()
    ).hexdigest()

    changed = db.execute(
        append_sql,
        (
            sequence, cursor, next_cursor,
            digest, payload, now,
            session, account, actor, now,
            sequence, sequence, cursor, next_cursor,
        ),
    ).rowcount

    if changed == 1:
        return "accepted"

    existing = db.execute(
        replay_sql,
        (session, account, actor, sequence, now),
    ).fetchone()

    if existing == (digest,):
        return "duplicate"

    return "rejected"

assert create() == 1
assert create("wrong", "200", "a") == 0
assert create("stale", revision=1) == 0
print("PASS: session creation authorization and revision")

assert append(1, "next", None) == "rejected"
assert append(0, None, "next") == "accepted"
assert append(0, None, "next") == "duplicate"
assert append(0, None, "different") == "rejected"
print("PASS: sequential and idempotent pages")

assert append(
    1, "next", "end",
    actor="b",
    account="200",
) == "rejected"

assert append(
    1, "next", "end",
    actor="b",
) == "rejected"

print("PASS: session principal and account isolation")

assert append(1, "wrong", None) == "rejected"
assert append(1, "next", "end") == "accepted"
assert append(2, "end", "next") == "rejected"
assert append(2, "end", None) == "accepted"
assert append(3, "extra", None) == "rejected"

print("PASS: cursor continuity and terminal boundary")

assert append(
    0, None, "next", now=100
) == "rejected"

print("PASS: session expiry")

db.execute(
    """UPDATE security_account_grants
       SET revoked_at = 30
       WHERE principal_id = 'a'"""
)

assert append(
    0, None, "next"
) == "rejected"

print("PASS: revoked grant denies replay")

db.execute(
    """UPDATE security_account_grants
       SET revoked_at = NULL, permission = 'read'
       WHERE principal_id = 'a'"""
)

assert append(
    0, None, "next"
) == "rejected"

print("PASS: read-only principal denied")

assert db.execute(
    "SELECT COUNT(*) FROM security_list_snapshots"
).fetchone() == (0,)

assert db.execute(
    "SELECT COUNT(*) FROM security_list_members"
).fetchone() == (0,)

assert db.execute(
    "SELECT COUNT(*) FROM security_snapshot_pages"
).fetchone() == (3,)

print("PASS: staging never modifies published snapshots")
print("SNAPSHOT STAGING REGRESSION: PASS")
