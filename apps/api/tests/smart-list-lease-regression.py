import sqlite3
from pathlib import Path

db = sqlite3.connect(":memory:")
root = Path(__file__).resolve().parents[1]
for migration in sorted((root / "migrations").glob("*.sql")):
    db.executescript(migration.read_text())

claim = """INSERT INTO smart_list_leases(owner_id,token,expires_at)
VALUES(?,?,?) ON CONFLICT(owner_id) DO UPDATE SET
token=excluded.token,expires_at=excluded.expires_at
WHERE smart_list_leases.expires_at<=? RETURNING token"""
renew = """UPDATE smart_list_leases SET expires_at=?
WHERE owner_id=? AND token=? AND expires_at>?"""
release = "DELETE FROM smart_list_leases WHERE owner_id=? AND token=?"

assert db.execute(claim, ("1", "a", 120, 0)).fetchone() == ("a",)
assert db.execute(claim, ("1", "b", 121, 1)).fetchone() is None
assert db.execute(claim, ("2", "b", 121, 1)).fetchone() == ("b",)
assert db.execute(renew, (150, "1", "b", 30)).rowcount == 0
assert db.execute(renew, (150, "1", "a", 30)).rowcount == 1
assert db.execute(claim, ("1", "b", 269, 149)).fetchone() is None
assert db.execute(renew, (270, "1", "a", 150)).rowcount == 0
assert db.execute(claim, ("1", "b", 270, 150)).fetchone() == ("b",)
assert db.execute(release, ("1", "a")).rowcount == 0
assert db.execute(release, ("1", "b")).rowcount == 1
assert db.execute(claim, ("1", "c", 271, 151)).fetchone() == ("c",)
print("PASS: smart list lease lifecycle")
