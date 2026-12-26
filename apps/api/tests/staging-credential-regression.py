from pathlib import Path
import hashlib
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
       VALUES (?, '100', 'write', 1)""",
    [("a",), ("b",)],
)

db.execute(
    """INSERT INTO lists
       (id, name, owner_id, updated_at)
       VALUES ('10', 'External', '999', 1)"""
)

db.execute(
    """INSERT INTO security_account_lists
       (account_id, list_id, created_at)
       VALUES ('100', '10', 1)"""
)

for credential, principal in [
    ("ca", "a"),
    ("ca2", "a"),
    ("cb", "b"),
]:
    db.execute(
        """INSERT INTO security_credentials (
             id, principal_id, token_hash,
             created_at, expires_at
           )
           VALUES (?, ?, ?, 1, 1000)""",
        (
            credential,
            principal,
            hashlib.sha256(
                credential.encode()
            ).hexdigest(),
        ),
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
    "credential-staging-session.ts"
)

access_sql, = queries(
    "credential-staging-access.ts"
)

advance, remove, insert, complete = queries(
    "staging-finalizer.ts"
)

def create(
    session,
    actor="a",
    credential="ca",
    now=10,
):
    return db.execute(
        create_sql,
        (
            session, 0, now, 900,
            "100", "10", actor, credential,
            now, now, 0,
        ),
    ).rowcount

def access(
    session,
    actor="a",
    credential="ca",
    now=20,
):
    return db.execute(
        access_sql,
        (
            session, "100", actor,
            credential, now, now,
        ),
    ).fetchone()

def reject(action, expected):
    try:
        action()
    except sqlite3.IntegrityError as error:
        assert expected in str(error), str(error)
        return

    raise AssertionError(
        "Expected rejection: " + expected
    )

assert create("wrong-principal", "a", "cb") == 0
assert create("missing", "a", "missing") == 0
assert create("bound") == 1

assert access("bound") == ("bound",)
assert access("bound", "a", "ca2") is None
assert access("bound", "b", "cb") is None

print("PASS: session credential identity isolation")

reject(
    lambda: db.execute(
        """UPDATE security_snapshot_ingestions
           SET credential_id = 'ca2'
           WHERE id = 'bound'"""
    ),
    "IMMUTABLE_STAGING_IDENTITY",
)

reject(
    lambda: db.execute(
        """UPDATE security_snapshot_ingestions
           SET expected_revision = 1
           WHERE id = 'bound'"""
    ),
    "IMMUTABLE_STAGING_IDENTITY",
)

print("PASS: immutable session identity and revision")

def page(session, sequence=0, now=20):
    return db.execute(
        """INSERT INTO security_snapshot_pages (
             ingestion_id, sequence, cursor,
             next_cursor, digest, payload,
             received_at
           )
           VALUES (?, ?, NULL, NULL, ?, '[]', ?)""",
        (
            session,
            sequence,
            "a" * 64,
            now,
        ),
    ).rowcount

assert page("bound") == 1
assert create("revoked-page") == 1

db.execute(
    """UPDATE security_credentials
       SET revoked_at = 30
       WHERE id = 'ca'"""
)

assert access("bound", now=40) is None
assert create("revoked-create", now=40) == 0

reject(
    lambda: page("revoked-page", now=40),
    "STAGING_CREDENTIAL_INACTIVE",
)

print("PASS: revoked credential blocks page insertion")

assert create("other", "a", "ca2", 40) == 1
assert access("other", "a", "ca2", 40) == ("other",)

print("PASS: unrelated credential remains valid")

db.commit()

def finalize_revoked():
    token = "revoked-publication"

    with db:
        assert db.execute(
            advance,
            (40, token, "bound", "100", "a", 40),
        ).rowcount == 1

        db.execute(
            remove,
            ("100", "bound", token, "bound"),
        )

        db.execute(
            insert,
            ("bound", 40, "bound", "100", token),
        )

        db.execute(
            complete,
            (40, token, "bound", "100", "a", token),
        )

reject(
    finalize_revoked,
    "STAGING_CREDENTIAL_INACTIVE",
)

assert db.execute(
    "SELECT COUNT(*) FROM security_list_snapshots"
).fetchone() == (0,)

assert db.execute(
    """SELECT status
       FROM security_snapshot_ingestions
       WHERE id = 'bound'"""
).fetchone() == ("open",)

print("PASS: revoked credential rolls back publication")

assert access(
    "other", "a", "ca2", 1000,
) is None

reject(
    lambda: page("other", now=1000),
    "STAGING_CREDENTIAL_INACTIVE",
)

print("PASS: credential expiry blocks writes")

db.execute(
    """UPDATE security_principals
       SET disabled_at = 50
       WHERE id = 'a'"""
)

assert access(
    "other", "a", "ca2", 60,
) is None

reject(
    lambda: page("other", now=60),
    "STAGING_CREDENTIAL_INACTIVE",
)

print("PASS: disabled principal blocks bound session")
print("STAGING CREDENTIAL REGRESSION: PASS")
