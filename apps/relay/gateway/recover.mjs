import { DatabaseSync } from "node:sqlite";
import { readdir, unlink, lstat } from "node:fs/promises";
import { join } from "node:path";

export async function recoverUploads(spool) {
  const info = await lstat(spool);

  if (
    !info.isDirectory() ||
    info.isSymbolicLink() ||
    info.uid !== process.getuid() ||
    (info.mode & 0o077) !== 0
  ) {
    throw new Error("SPOOL_INVALID");
  }

  const db = new DatabaseSync(join(spool, "jobs.sqlite"));

  try {
    db.exec("PRAGMA synchronous = FULL");

    const interrupted = db
      .prepare(`
      SELECT id FROM jobs
      WHERE state = 'receiving'
    `)
      .all();

    const files = await readdir(spool);

    const discard = db.prepare(`
      DELETE FROM jobs
      WHERE id = ? AND state = 'receiving'
    `);

    let recovered = 0;

    for (const { id } of interrupted) {
      if (!/^[a-f0-9]{64}$/.test(id)) {
        throw new Error("INVALID_STORED_ID");
      }

      const paths = files.filter(
        (name) =>
          name === `${id}.media` ||
          (name.startsWith(`${id}.`) && name.endsWith(".partial")),
      );

      for (const name of paths) {
        await unlink(join(spool, name));
      }

      discard.run(id);
      recovered++;
    }

    const uncertain = db
      .prepare(`
      UPDATE jobs
      SET state = 'uncertain', updated_at = ?
      WHERE state = 'sending'
    `)
      .run(Date.now()).changes;

    return { recovered, uncertain };
  } finally {
    db.close();
  }
}
