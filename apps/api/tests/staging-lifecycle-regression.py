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
    [
        ("a", "100"),
        ("a", "200"),
        ("a", "300"),
        ("b", "100"),
    ],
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
    [("100",), ("200",), ("300",)],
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

cancel_sql, cleanup_sql = queries(
    "staging-lifecycle.ts"
)

auth_sql, active_sql = queries(
    "credential-identity.ts"
)

def create(session, account="100", actor="a"):
    return db.execute(
        create_sql,
        (
            session, 0, 10, 100,
            account, "10", actor, 0,
        ),
    ).rowcount

def reject(action, expected):
    try:
        action()
    except sqlite3.IntegrityError as error:
        assert expected in str(error), str(error)
        return
    raise AssertionError(
        "Expected rejection: " + expected
    )

for index in range(4):
    assert create(f"a-{index}") == 1

reject(
    lambda: create("overflow"),
    "ACCOUNT_STAGING_QUOTA",
)

reject(
    lambda: create("other-principal", actor="b"),
    "ACCOUNT_STAGING_QUOTA",
)

print("PASS: account quota shared across principals")

for index in range(4):
    assert create(f"b-{index}", "200") == 1

reject(
    lambda: create("principal-overflow", "300"),
    "PRINCIPAL_STAGING_QUOTA",
)

print("PASS: principal quota shared across accounts")

assert db.execute(
    cancel_sql, ("a-0", "100", "b"),
).rowcount == 0

assert db.execute(
    cancel_sql, ("a-0", "200", "a"),
).rowcount == 0

assert db.execute(
    cancel_sql, ("a-0", "100", "a"),
).rowcount == 1

assert db.execute(
    cancel_sql, ("a-0", "100", "a"),
).rowcount == 0

assert create("replacement") == 1

print("PASS: scoped cancellation releases quota")

db.execute(
    """UPDATE security_account_grants
       SET revoked_at = 30
       WHERE principal_id = 'a'
         AND account_id = '100'"""
)

assert db.execute(
    cancel_sql, ("a-1", "100", "a"),
).rowcount == 0

db.execute(
    """UPDATE security_account_grants
       SET revoked_at = NULL
       WHERE principal_id = 'a'
         AND account_id = '100'"""
)

print("PASS: revoked grant blocks cancellation")

# Exercise the database byte budget independently
# of the application-level page parser.
payload = json.dumps(
    ["x" * 130000],
    separators=(",", ":"),
)

def add_page(sequence):
    db.execute(
        """INSERT INTO security_snapshot_pages (
             ingestion_id, sequence, cursor,
             next_cursor, digest, payload,
             received_at
           )
           VALUES (
             'replacement', ?, ?, ?, ?, ?, 20
           )""",
        (
            sequence,
            None if sequence == 0 else str(sequence),
            str(sequence + 1),
            "a" * 64,
            payload,
        ),
    )

page_bytes = len(payload.encode())
allowed = 16777216 // page_bytes

for index in range(allowed):
    add_page(index)

reject(
    lambda: add_page(allowed),
    "STAGING_BYTE_QUOTA",
)

print("PASS: cumulative staging byte quota")

db.execute(
    """INSERT INTO security_list_snapshots (
         account_id, list_id, observed_at, revision
       )
       VALUES ('100', '10', 50, 1)"""
)

db.execute(
    """INSERT INTO security_list_members (
         account_id, list_id, user_id,
         profile, joined_at
       )
       VALUES ('100', '10', '501', '{}', 50)"""
)

db.execute(
    """UPDATE security_snapshot_ingestions
       SET status = 'published',
           published_at = 200
       WHERE id = 'replacement'"""
)

assert db.execute(
    cleanup_sql, (99, 99, 20),
).rowcount == 0

assert db.execute(
    cleanup_sql, (100, 100, 1),
).rowcount == 1

print("PASS: cleanup is bounded and respects expiry")

db.execute(cleanup_sql, (100, 100, 20))

assert db.execute(
    """SELECT COUNT(*)
       FROM security_snapshot_ingestions
       WHERE id = 'replacement'"""
).fetchone() == (1,)

db.execute(cleanup_sql, (200, 200, 20))

assert db.execute(
    "SELECT COUNT(*) FROM security_snapshot_pages"
).fetchone() == (0,)

assert db.execute(
    "SELECT COUNT(*) FROM security_list_members"
).fetchone() == (1,)

assert db.execute(
    "SELECT revision FROM security_list_snapshots"
).fetchone() == (1,)

print("PASS: cleanup cascades only staging data")

hash_a = hashlib.sha256(b"fixture-a").hexdigest()
hash_b = hashlib.sha256(b"fixture-b").hexdigest()

db.executemany(
    """INSERT INTO security_credentials (
         id, principal_id, token_hash,
         created_at, expires_at
       )
       VALUES (?, 'a', ?, 10, 100)""",
    [
        ("credential-a", hash_a),
        ("credential-b", hash_b),
    ],
)

assert db.execute(
    auth_sql, (hash_a, 20, 20),
).fetchone() == ("a", "credential-a")

assert db.execute(
    active_sql, ("credential-a", "a", 20, 20),
).fetchone() == ("credential-a",)

assert db.execute(
    active_sql, ("credential-a", "b", 20, 20),
).fetchone() is None

db.execute(
    """UPDATE security_credentials
       SET revoked_at = 30
       WHERE id = 'credential-a'"""
)

assert db.execute(
    active_sql, ("credential-a", "a", 40, 40),
).fetchone() is None

assert db.execute(
    active_sql, ("credential-b", "a", 40, 40),
).fetchone() == ("credential-b",)

assert db.execute(
    active_sql, ("credential-b", "a", 100, 100),
).fetchone() is None

print("PASS: individual credential revocation and expiry")

db.execute(
    """UPDATE security_principals
       SET disabled_at = 50
       WHERE id = 'a'"""
)

assert db.execute(
    active_sql, ("credential-b", "a", 60, 60),
).fetchone() is None

print("PASS: disabled principal blocks credentials")
print("STAGING LIFECYCLE REGRESSION: PASS")
