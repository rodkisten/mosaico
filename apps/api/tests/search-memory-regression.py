import sqlite3
from pathlib import Path

db = sqlite3.connect(":memory:")
migration = Path(__file__).resolve().parents[1] / "migrations" / "0004_search_memory.sql"
db.executescript(migration.read_text())
db.executescript(migration.read_text())
db.execute("INSERT INTO search_queries(id,name,query) VALUES(?,?,?)", ("1", "Saved", "from:nasa"))
db.execute("UPDATE search_queries SET name=? WHERE id=?", ("Renamed", "1"))
assert db.execute("SELECT name FROM search_queries").fetchone()[0] == "Renamed"
for _ in range(2):
    db.execute("""INSERT INTO search_history(id,query,sort) VALUES('1','from:nasa','live')
      ON CONFLICT(query,sort) DO UPDATE SET use_count=use_count+1""")
assert db.execute("SELECT use_count FROM search_history").fetchone()[0] == 2
db.execute("INSERT INTO search_favorites(kind,value) VALUES('hashtag','space')")
db.execute("DELETE FROM search_favorites WHERE kind='hashtag' AND value='space'")
assert db.execute("SELECT count(*) FROM search_favorites").fetchone()[0] == 0
assert db.execute("PRAGMA quick_check").fetchone()[0] == "ok"
print("PASS search memory migration, rename, history deduplication, favorite deletion")
