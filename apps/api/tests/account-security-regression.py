from pathlib import Path
import hashlib
import sqlite3

db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")

migration = (
    Path(__file__).resolve().parent.parent
    / "migrations/0016_account_authorization.sql"
)

db.executescript(migration.read_text())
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
       VALUES (?, ?, ?, 1)""",
    [("a", "100", "read"), ("b", "200", "admin")],
)

source = (
    Path(__file__).resolve().parent.parent
    / "src/security/account-repository.ts"
).read_text()

# Execute the actual repository SQL rather than
# maintaining a separate copy of its authorization logic.
queries = [
    part.split("`", 1)[0]
    for part in source.split(".prepare(`")[1:]
]

assert len(queries) == 3
auth_sql, grant_sql, accounts_sql = queries

def grant(principal, account):
    return db.execute(
        grant_sql, (principal, account)
    ).fetchone()

def accounts(principal):
    return db.execute(
        accounts_sql, (principal,)
    ).fetchall()

assert grant("a", "100") == ("read",)
assert grant("a", "200") is None
assert grant("b", "100") is None
assert grant("b", "200") == ("admin",)
assert accounts("a") == [("100",)]
assert accounts("b") == [("200",)]
print("PASS: cross-account isolation")

token_hash = hashlib.sha256(b"fixture-only").hexdigest()

db.execute(
    """INSERT INTO security_credentials
       (id, principal_id, token_hash, created_at, expires_at)
       VALUES ('credential-a', 'a', ?, 10, 100)""",
    (token_hash,),
)

def authenticate(now):
    return db.execute(
        auth_sql, (token_hash, now, now)
    ).fetchone()

assert authenticate(9) is None
assert authenticate(10) == ("a",)
assert authenticate(99) == ("a",)
assert authenticate(100) is None
print("PASS: credential validity window")

db.execute(
    """UPDATE security_credentials
       SET revoked_at = 20
       WHERE id = 'credential-a'"""
)

assert authenticate(21) is None
print("PASS: credential revocation")

db.execute(
    """UPDATE security_account_grants
       SET revoked_at = 20
       WHERE principal_id = 'a'"""
)

assert grant("a", "100") is None
assert accounts("a") == []
print("PASS: account grant revocation")

db.execute(
    """UPDATE security_principals
       SET disabled_at = 20 WHERE id = 'b'"""
)

assert grant("b", "200") is None
assert accounts("b") == []
print("PASS: disabled principal")

for invalid in ["", "@rod", "12a", "1" * 31]:
    try:
        db.execute(
            """INSERT INTO security_account_grants
               VALUES ('a', ?, 'read', 1, NULL)""",
            (invalid,),
        )
    except sqlite3.IntegrityError:
        continue
    raise AssertionError("Invalid account accepted")

print("PASS: database identity constraints")

try:
    db.execute(
        """INSERT INTO security_account_grants
           VALUES ('missing', '300', 'admin', 1, NULL)"""
    )
except sqlite3.IntegrityError:
    print("PASS: principal foreign key")
else:
    raise AssertionError("Orphan grant accepted")

print("SECURITY DATABASE REGRESSION: PASS")
