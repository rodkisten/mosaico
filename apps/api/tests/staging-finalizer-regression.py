from pathlib import Path
import json
import re
import sqlite3
import uuid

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

append_sql, _ = queries(
    "staging-page-repository.ts"
)

advance, remove, insert, complete = queries(
    "staging-finalizer.ts"
)

progress_sql, = queries("staging-progress.ts")

def create(session, revision=0, account="100", actor="a"):
    return db.execute(
        create_sql,
        (
            session, revision, 10, 1000,
            account, "10", actor, revision,
        ),
    ).rowcount

def member(user_id, username="fixture"):
    return {
        "id": user_id,
        "username": username,
    }

def page(
    session, sequence, cursor, next_cursor,
    members, account="100", actor="a",
):
    payload = json.dumps(members)
    return db.execute(
        append_sql,
        (
            sequence, cursor, next_cursor,
            "a" * 64, payload, 20,
            session, account, actor, 20,
            sequence, sequence, cursor, next_cursor,
        ),
    ).rowcount

def finalize(
    session, account="100", actor="a", now=30,
):
    token = str(uuid.uuid4())

    with db:
        changed = db.execute(
            advance,
            (
                now, token, session,
                account, actor, now,
            ),
        ).rowcount

        db.execute(
            remove,
            (account, session, token, session),
        )

        db.execute(
            insert,
            (
                session, now, session,
                account, token,
            ),
        )

        completed = db.execute(
            complete,
            (
                now, token, session,
                account, actor, token,
            ),
        ).rowcount

        assert changed == completed

    return changed

def progress(session, account="100", actor="a"):
    return db.execute(
        progress_sql,
        (session, account, actor),
    ).fetchone()

def members(account="100"):
    return db.execute(
        """SELECT
             user_id,
             json_extract(profile, '$.username'),
             joined_at
           FROM security_list_members
           WHERE account_id = ?
           ORDER BY user_id""",
        (account,),
    ).fetchall()

def revision(account="100"):
    return db.execute(
        """SELECT revision
           FROM security_list_snapshots
           WHERE account_id = ?
             AND list_id = '10'""",
        (account,),
    ).fetchone()

assert create("first") == 1
assert create("competing") == 1

assert progress("first")[4:] == (0, None, 0)
assert progress("first", "200", "b") is None

assert finalize("first") == 0
assert revision() is None

assert page(
    "first", 0, None, "next",
    [member("501", "old"), member("502")],
) == 1

assert progress("first")[4:] == (1, "next", 0)
assert finalize("first") == 0
assert revision() is None

print("PASS: incomplete capture cannot publish")

assert page(
    "first", 1, "next", None,
    [member("501", "new"), member("501", "latest")],
) == 1

assert progress("first")[4:] == (2, None, 1)
assert finalize("first", "200", "b") == 0
assert finalize("first", "100", "b") == 0
assert finalize("first") == 1

assert revision() == (1,)
assert members() == [
    ("501", "latest", 30),
    ("502", "fixture", 30),
]

assert progress("first")[0] == "published"
assert progress("first")[2] == 1

print("PASS: direct SQL deduplication and publication")

assert finalize("first") == 0
assert revision() == (1,)

assert page(
    "competing", 0, None, None, [],
) == 1

assert finalize("competing") == 0
assert revision() == (1,)
assert len(members()) == 2

print("PASS: replay and concurrent revision fencing")

assert create(
    "other", account="200", actor="b",
) == 1

assert page(
    "other", 0, None, None,
    [member("601")],
    account="200", actor="b",
) == 1

assert finalize(
    "other", account="200", actor="b",
) == 1

assert members("200") == [
    ("601", "fixture", 30),
]

assert create("second", revision=1) == 1

assert page(
    "second", 0, None, None,
    [member("501", "updated"), member("503")],
) == 1

assert finalize("second", now=40) == 1

assert revision() == (2,)
assert members() == [
    ("501", "updated", 30),
    ("503", "fixture", 40),
]

assert members("200") == [
    ("601", "fixture", 30),
]

print("PASS: reconciliation and account isolation")

assert create("broken", revision=2) == 1

assert page(
    "broken", 0, None, None,
    [member("invalid")],
) == 1

db.commit()

try:
    finalize("broken", now=50)
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("Expected constraint failure")

assert revision() == (2,)
assert members() == [
    ("501", "updated", 30),
    ("503", "fixture", 40),
]

assert progress("broken")[0] == "open"

print("PASS: atomic rollback on invalid staged member")

assert create("empty", revision=2) == 1
assert page("empty", 0, None, None, []) == 1

db.execute(
    """UPDATE security_account_grants
       SET revoked_at = 50
       WHERE principal_id = 'a'"""
)

assert finalize("empty", now=60) == 0
assert progress("empty") is None
assert revision() == (2,)

print("PASS: revoked grant blocks finalization")

db.execute(
    """UPDATE security_account_grants
       SET revoked_at = NULL
       WHERE principal_id = 'a'"""
)

assert finalize("empty", now=1000) == 0
assert revision() == (2,)

print("PASS: expired session cannot publish")

assert finalize("empty", now=60) == 1
assert revision() == (3,)
assert members() == []
assert len(members("200")) == 1

print("PASS: explicit empty terminal snapshot")
print("STAGING FINALIZER REGRESSION: PASS")
