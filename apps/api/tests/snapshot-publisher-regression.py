from pathlib import Path
import json
import sqlite3
import uuid

root = Path(__file__).resolve().parent.parent
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")

for migration in sorted(
    (root / "migrations").glob("*.sql")
):
    db.executescript(migration.read_text())

# Reuse the actual security fixture schema.
db.execute(
    """INSERT INTO security_principals
       (id, provider, subject, created_at)
       VALUES (
         'operator-a',
         'credential',
         'operator-a',
         1
       )"""
)

db.execute(
    """INSERT INTO security_account_grants
       (principal_id, account_id, permission, created_at)
       VALUES ('operator-a', '100', 'write', 1)"""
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

source = (
    root / "src/security/snapshot-publisher.ts"
).read_text()

advance, remove, insert = [
    part.split("`", 1)[0]
    for part in source.split(".prepare(`")[1:]
]

db.commit()

def publish(account, revision, members, now=10):
    token = str(uuid.uuid4())
    payload = json.dumps(members)

    with db:
        changed = db.execute(
            advance,
            (
                now, revision, token,
                account, "10",
                "operator-a", revision,
            ),
        ).rowcount

        db.execute(
            remove,
            (
                account, "10",
                account, "10",
                token, payload,
            ),
        )

        db.execute(
            insert,
            (
                now, payload,
                account, "10", token,
            ),
        )

    return changed

def member(user_id):
    return {
        "id": user_id,
        "username": "fixture",
    }

def members(account):
    return db.execute(
        """SELECT user_id, joined_at
           FROM security_list_members
           WHERE account_id = ?
           ORDER BY user_id""",
        (account,),
    ).fetchall()

def revision(account):
    return db.execute(
        """SELECT revision
           FROM security_list_snapshots
           WHERE account_id = ?
             AND list_id = '10'""",
        (account,),
    ).fetchone()

assert publish("100", 0, [member("501")]) == 1
assert revision("100") == (1,)
assert members("100") == [("501", 10)]

print("PASS: initial publication")

assert publish("200", 0, [member("601")]) == 0
assert revision("200") is None
assert members("200") == []

print("PASS: unauthorized account cannot publish")

assert publish("100", 0, []) == 0
assert revision("100") == (1,)
assert members("100") == [("501", 10)]

print("PASS: stale revision cannot delete members")

assert publish(
    "100", 1,
    [member("501"), member("502")],
    20,
) == 1

assert revision("100") == (2,)
assert members("100") == [
    ("501", 10),
    ("502", 20),
]

print("PASS: existing membership timestamps preserved")

try:
    publish(
        "100", 2,
        [{"id": "invalid"}],
        30,
    )
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("Expected constraint failure")

assert revision("100") == (2,)
assert members("100") == [
    ("501", 10),
    ("502", 20),
]

print("PASS: transaction rollback preserves snapshot")

assert publish("100", 2, [], 40) == 1
assert revision("100") == (3,)
assert members("100") == []

print("PASS: explicit empty snapshot publication")

db.execute(
    """UPDATE security_account_grants
       SET permission = 'read'
       WHERE principal_id = 'operator-a'"""
)
db.commit()

assert publish("100", 3, [member("503")]) == 0
assert revision("100") == (3,)

print("PASS: read-only principal cannot publish")

db.execute(
    """UPDATE security_account_grants
       SET permission = 'write', revoked_at = 50
       WHERE principal_id = 'operator-a'"""
)
db.commit()

assert publish("100", 3, [member("503")]) == 0

print("PASS: revoked grant blocks publication")
print("SNAPSHOT PUBLISHER REGRESSION: PASS")
