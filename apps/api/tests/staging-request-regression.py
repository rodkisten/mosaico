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

db.execute(
    """INSERT INTO security_principals
       (id, provider, subject, created_at)
       VALUES ('a', 'credential', 'operator-a', 1)"""
)

db.execute(
    """INSERT INTO security_account_grants
       (principal_id, account_id, permission, created_at)
       VALUES ('a', '100', 'write', 1)"""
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

for credential in ("ca", "ca2"):
    db.execute(
        """INSERT INTO security_credentials (
             id, principal_id, token_hash,
             created_at, expires_at
           )
           VALUES (?, 'a', ?, 1, 1000)""",
        (
            credential,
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

create, = queries(
    "credential-staging-session.ts"
)

append, replay = queries(
    "credential-staging-page.ts"
)

progress, = queries(
    "credential-staging-progress.ts"
)

cancel, = queries(
    "credential-staging-cancel.ts"
)

advance, remove, insert, complete = queries(
    "credential-staging-finalizer.ts"
)

def session(id):
    assert db.execute(
        create,
        (
            id, 0, 10, 900,
            "100", "10", "a", "ca",
            10, 10, 0,
        ),
    ).rowcount == 1

def page(id, credential, now=20):
    return db.execute(
        append,
        (
            0, None, None, "a" * 64, "[]", now,
            id, "100", "a", credential,
            now, now, now,
            0, 0, None, None,
        ),
    ).rowcount

def read(id, credential, now=20):
    return db.execute(
        progress,
        (id, "100", "a", credential, now, now),
    ).fetchone()

def duplicate(id, credential, now=20):
    return db.execute(
        replay,
        (
            id, "100", "a", credential,
            now, now, 0, now,
        ),
    ).fetchone()

def stop(id, credential, now=20):
    return db.execute(
        cancel,
        (id, "100", "a", credential, now, now),
    ).rowcount

def finalize(id, credential, now=20):
    token = "publication-" + id

    with db:
        result = db.execute(
            advance,
            (
                now, token, id, "100", "a",
                credential, now, now, now,
            ),
        ).rowcount

        db.execute(
            remove,
            ("100", id, token, id),
        )

        db.execute(
            insert,
            (id, now, id, "100", token),
        )

        completed = db.execute(
            complete,
            (
                now, token, id, "100", "a",
                credential, token,
            ),
        ).rowcount

        assert result == completed

    return result

session("bound")

assert page("bound", "ca2") == 0
assert page("bound", "ca") == 1
assert duplicate("bound", "ca2") is None
assert duplicate("bound", "ca") == ("a" * 64,)

print("PASS: sibling credential cannot append or replay")

assert read("bound", "ca2") is None
assert read("bound", "ca") is not None

print("PASS: sibling credential cannot read progress")

assert stop("bound", "ca2") == 0
assert finalize("bound", "ca2") == 0

assert db.execute(
    "SELECT COUNT(*) FROM security_list_snapshots"
).fetchone() == (0,)

print("PASS: sibling credential cannot cancel or publish")

session("cancel")

assert stop("cancel", "ca") == 1

print("PASS: owning credential can cancel")

session("revoked")

db.execute(
    """UPDATE security_credentials
       SET revoked_at = 30
       WHERE id = 'ca'"""
)

assert page("revoked", "ca", 40) == 0
assert read("bound", "ca", 40) is None
assert duplicate("bound", "ca", 40) is None
assert stop("bound", "ca", 40) == 0
assert finalize("bound", "ca", 40) == 0

print("PASS: revocation fences every request operation")

db.execute(
    """UPDATE security_credentials
       SET revoked_at = NULL
       WHERE id = 'ca'"""
)

assert finalize("bound", "ca", 50) == 1

assert db.execute(
    """SELECT revision
       FROM security_list_snapshots
       WHERE account_id = '100'
         AND list_id = '10'"""
).fetchone() == (1,)

print("PASS: owning active credential publishes atomically")

assert finalize("bound", "ca", 60) == 0

print("PASS: publication cannot be replayed")
print("STAGING REQUEST REGRESSION: PASS")
