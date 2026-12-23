import { normalizePresentation } from "./presentation.mjs";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";

const ID = /^[a-f0-9]{64}$/;
const DESTINATION = /^-?\d{1,20}(?::\d{1,16})?$/;

export function createDeliveryStore(spool) {
  const db = new DatabaseSync(join(spool, "jobs.sqlite"));

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS deliveries (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL REFERENCES jobs(id),
      destination TEXT NOT NULL,
      state TEXT NOT NULL CHECK (
        state IN (
          'pending',
          'sending',
          'sent',
          'failed',
          'uncertain'
        )
      ),
      message_id TEXT,
      error TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      UNIQUE(job_id, destination)
    );
  `);

  if (
    !db
      .prepare("PRAGMA table_info(deliveries)")
      .all()
      .some((column) => column.name === "presentation_json")
  ) {
    db.exec("ALTER TABLE deliveries ADD COLUMN presentation_json TEXT");
  }

  const get = db.prepare(`
    SELECT * FROM deliveries WHERE id = ?
  `);

  const find = db.prepare(`
    SELECT * FROM deliveries
    WHERE job_id = ? AND destination = ?
  `);

  const insert = db.prepare(`
    INSERT INTO deliveries (
      id, job_id, destination,
      state, created_at, updated_at, presentation_json
    )
    SELECT ?, id, ?, 'pending', ?, ?, ?
    FROM jobs
    WHERE id = ? AND state = 'ready'
    ON CONFLICT(job_id, destination) DO NOTHING
  `);

  const claim = db.prepare(`
    UPDATE deliveries
    SET state = 'sending', updated_at = ?
    WHERE id = ? AND state = 'pending'
    RETURNING *
  `);

  const finish = db.prepare(`
    UPDATE deliveries
    SET state = ?, message_id = ?,
        error = ?, updated_at = ?
    WHERE id = ? AND state = 'sending'
    RETURNING *
  `);

  function enqueue({ id, jobId, destination, presentation = null }) {
    if (!ID.test(id) || !ID.test(jobId) || !DESTINATION.test(destination)) {
      throw new Error("DELIVERY_INVALID");
    }

    const now = Date.now();

    const encoded =
      presentation === null
        ? null
        : JSON.stringify(normalizePresentation(presentation));

    insert.run(id, destination, now, now, encoded, jobId);

    const result = find.get(jobId, destination);

    if (!result || result.id !== id || result.presentation_json !== encoded) {
      throw new Error("DELIVERY_CONFLICT");
    }

    return result;
  }

  function complete(id, outcome) {
    if (!ID.test(id)) {
      throw new Error("DELIVERY_INVALID");
    }

    const state = outcome.state;

    if (!["sent", "failed", "uncertain"].includes(state)) {
      throw new Error("OUTCOME_INVALID");
    }

    const messageId = state === "sent" ? String(outcome.messageId) : null;

    if (state === "sent" && !/^[1-9]\d{0,19}$/.test(messageId)) {
      throw new Error("MESSAGE_ID_INVALID");
    }

    const error =
      state === "sent"
        ? null
        : /^[A-Z_]{1,64}$/.test(outcome.error || "")
          ? outcome.error
          : "DELIVERY_UNCONFIRMED";

    return finish.get(state, messageId, error, Date.now(), id) || null;
  }

  function recover() {
    return db
      .prepare(`
      UPDATE deliveries
      SET state = 'uncertain',
          error = 'INTERRUPTED_DELIVERY',
          updated_at = ?
      WHERE state = 'sending'
    `)
      .run(Date.now()).changes;
  }

  return {
    nextPending() {
      return (
        db
          .prepare(`
        SELECT id FROM deliveries
        WHERE state = 'pending'
        ORDER BY created_at, id
        LIMIT 1
      `)
          .get()?.id || null
      );
    },
    enqueue,
    claim(id) {
      if (!ID.test(id)) {
        throw new Error("DELIVERY_INVALID");
      }

      return claim.get(Date.now(), id) || null;
    },
    complete,
    recover,
    status(id) {
      if (!ID.test(id)) {
        throw new Error("DELIVERY_INVALID");
      }

      return get.get(id) || null;
    },
    close() {
      db.close();
    },
  };
}
