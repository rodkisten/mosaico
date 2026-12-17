import json
import sqlite3
from pathlib import Path

root = Path(__file__).resolve().parents[1]
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")

for name in ("0001_lists.sql", "0002_operations.sql"):
    db.executescript((root / "migrations" / name).read_text())

db.execute(
    """
    INSERT INTO lists
        (id, name, owner_id, description, updated_at)
    VALUES (?, ?, ?, ?, ?)
    """,
    ("100", "Regression list", "200", "Preserve me", 1000),
)

db.execute(
    """
    INSERT INTO members
        (list_id, user_id, profile, joined_at)
    VALUES (?, ?, ?, ?)
    """,
    (
        "100",
        "300",
        json.dumps({
            "id": "300",
            "username": "regression",
            "name": "Regression User",
        }),
        1000,
    ),
)

db.execute(
    """
    INSERT INTO list_operations
        (id, payload, status, created_at)
    VALUES (?, ?, ?, ?)
    """,
    (
        "operation-regression",
        json.dumps({
            "sourceListId": "100",
            "userIds": ["300"],
        }),
        "pending",
        1000,
    ),
)

db.commit()

tables = [
    row[0]
    for row in db.execute(
        """
        SELECT name FROM sqlite_master
        WHERE type = 'table'
        AND name NOT LIKE 'sqlite_%'
        """
    )
]

def snapshot(table):
    columns = [
        row[1]
        for row in db.execute(
            f'PRAGMA table_info("{table}")'
        )
    ]
    projection = ", ".join(
        f'"{column}"' for column in columns
    )
    rows = db.execute(
        f'SELECT {projection} FROM "{table}"'
    ).fetchall()
    return columns, rows

before = {
    table: snapshot(table)
    for table in tables
}

db.executescript(
    (root / "migrations" / "0003_x3_resilience.sql").read_text()
)

for table, (columns, rows) in before.items():
    projection = ", ".join(
        f'"{column}"' for column in columns
    )
    actual = db.execute(
        f'SELECT {projection} FROM "{table}"'
    ).fetchall()

    assert actual == rows, f"Data changed: {table}"
    print("PASS preserved", table, len(rows), "rows")

assert db.execute(
    """
    SELECT attempts, lease_token, lease_until
    FROM list_operations
    WHERE id = ?
    """,
    ("operation-regression",),
).fetchone() == (0, None, None)

print("PASS existing operation lease defaults")

db.execute(
    """
    INSERT INTO operation_members
        (operation_id, user_id, status, updated_at)
    VALUES (?, ?, ?, ?)
    """,
    ("operation-regression", "300", "pending", 1000),
)

try:
    db.execute(
        """
        INSERT INTO operation_members
            (operation_id, user_id, status, updated_at)
        VALUES (?, ?, ?, ?)
        """,
        ("operation-regression", "300", "pending", 1000),
    )
except sqlite3.IntegrityError:
    print("PASS duplicate operation member rejected")
else:
    raise AssertionError("Duplicate operation member accepted")

try:
    db.execute(
        """
        UPDATE operation_members
        SET status = 'invalid'
        """
    )
except sqlite3.IntegrityError:
    print("PASS invalid member status rejected")
else:
    raise AssertionError("Invalid member status accepted")

assert not db.execute(
    "PRAGMA foreign_key_check"
).fetchall()

assert db.execute(
    "PRAGMA integrity_check"
).fetchone()[0] == "ok"

print("PASS database integrity after migration")
print("PASS migration regression suite")
