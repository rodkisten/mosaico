from pathlib import Path
import sqlite3

root = Path(__file__).resolve().parent.parent

db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")

for migration in sorted(
    (root / "migrations").glob("*.sql")
):
    db.executescript(migration.read_text())

db.executemany(
    """INSERT INTO lists
       (id, name, owner_id, updated_at, following, pinned)
       VALUES (?, ?, ?, 1, 1, 1)""",
    [
        ("10", "External", "999"),
        ("20", "Private B", "200"),
        ("30", "Unassigned", "100"),
    ],
)

db.executemany(
    """INSERT INTO members
       (list_id, user_id, profile, joined_at)
       VALUES (?, ?, '{}', 1)""",
    [
        ("10", "501"),
        ("20", "502"),
        ("30", "503"),
    ],
)

db.executemany(
    """INSERT INTO security_account_lists
       (account_id, list_id, created_at, following, pinned)
       VALUES (?, ?, 1, ?, ?)""",
    [
        ("100", "10", 1, 0),
        ("200", "10", 0, 1),
        ("200", "20", 1, 1),
    ],
)

def queries(name):
    source = (
        root / "src/security" / name
    ).read_text()

    return [
        part.split("`", 1)[0]
        for part in source.split(".prepare(`")[1:]
    ]

list_sql, members_sql = queries(
    "account-list-repository.ts"
)

association_sql, operation_sql, refresh_sql = queries(
    "resource-repository.ts"
)

def lists(account):
    return db.execute(
        list_sql, (account, "")
    ).fetchall()

def members(account, list_id):
    return db.execute(
        members_sql, (account, list_id, "")
    ).fetchall()

def association(account, list_id):
    return db.execute(
        association_sql, (account, list_id)
    ).fetchone()

assert [r[0] for r in lists("100")] == ["10"]
assert [r[0] for r in lists("200")] == ["10", "20"]
assert lists("999") == []
assert association("100", "10") == (1,)
assert association("100", "20") is None
assert association("100", "30") is None
print("PASS: explicit association, not owner inference")

assert lists("100")[0][8:10] == (1, 0)
assert lists("200")[0][8:10] == (0, 1)
print("PASS: account-specific following and pinned")

assert members("100", "10")[0][0] == "501"
assert members("100", "20") == []
assert members("100", "30") == []
assert members("200", "20")[0][0] == "502"
print("PASS: member queries scoped by association")

db.execute(
    """INSERT INTO list_operations
       (id, payload, status, created_at)
       VALUES ('op-a', '{}', 'pending', 1)"""
)

db.execute(
    """INSERT INTO security_operation_accounts
       VALUES ('op-a', '100', 1)"""
)

assert db.execute(
    operation_sql, ("100", "op-a")
).fetchone() == (1,)

assert db.execute(
    operation_sql, ("200", "op-a")
).fetchone() is None

print("PASS: operation ownership")

db.execute(
    """INSERT INTO refreshes
       (id, list_id, status, created_at, updated_at)
       VALUES ('refresh-a', '10', 'pending', 1, 1)"""
)

db.execute(
    """INSERT INTO security_refresh_accounts
       VALUES ('refresh-a', '100', 1)"""
)

assert db.execute(
    refresh_sql, ("100", "refresh-a")
).fetchone() == (1,)

assert db.execute(
    refresh_sql, ("200", "refresh-a")
).fetchone() is None

print("PASS: refresh ownership independent of list sharing")

db.execute(
    """UPDATE security_account_lists
       SET revoked_at = 2
       WHERE account_id = '100' AND list_id = '10'"""
)

assert lists("100") == []
assert members("100", "10") == []
assert association("100", "10") is None

assert db.execute(
    refresh_sql, ("100", "refresh-a")
).fetchone() is None

assert association("200", "10") == (1,)

print("PASS: association revocation")
print("ACCOUNT RESOURCE REGRESSION: PASS")
