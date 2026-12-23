import { DatabaseSync } from "node:sqlite";
import { createHash, randomUUID } from "node:crypto";
import { createWriteStream, lstatSync, chmodSync } from "node:fs";
import { open, rename, unlink, statfs } from "node:fs/promises";
import { join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

const MIN_BYTES = 50 * 1024 * 1024;
const MAX_BYTES = 2_000_000_000;
const RESERVE_BYTES = 3 * 1024 ** 3;

const ID = /^[a-f0-9]{64}$/;
const HASH = /^[a-f0-9]{64}$/;

class JobError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export function createJobStore(spool, options = {}) {
  const minimum = options.minimum ?? MIN_BYTES;
  const maximum = options.maximum ?? MAX_BYTES;
  const reserve = options.reserve ?? RESERVE_BYTES;

  const info = lstatSync(spool);

  if (
    !info.isDirectory() ||
    info.isSymbolicLink() ||
    (info.mode & 0o077) !== 0 ||
    info.uid !== process.getuid()
  ) {
    throw new Error("SPOOL_INVALID");
  }

  const dbPath = join(spool, "jobs.sqlite");
  const db = new DatabaseSync(dbPath);

  chmodSync(dbPath, 0o600);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      bytes INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      state TEXT NOT NULL CHECK (
        state IN (
          'receiving',
          'ready',
          'sending',
          'sent',
          'failed',
          'uncertain'
        )
      ),
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  const get = db.prepare(`
    SELECT id, bytes, sha256, state,
           created_at, updated_at
    FROM jobs WHERE id = ?
  `);

  const insert = db.prepare(`
    INSERT INTO jobs (
      id, bytes, sha256, state,
      created_at, updated_at
    )
    VALUES (?, ?, ?, 'receiving', ?, ?)
  `);

  const ready = db.prepare(`
    UPDATE jobs
    SET state = 'ready', updated_at = ?
    WHERE id = ? AND state = 'receiving'
  `);

  const discard = db.prepare(`
    DELETE FROM jobs
    WHERE id = ? AND state = 'receiving'
  `);

  let busy = false;

  function status(id) {
    if (!ID.test(id)) {
      throw new JobError(400, "INVALID_ID");
    }

    const job = get.get(id);

    if (!job) {
      throw new JobError(404, "JOB_NOT_FOUND");
    }

    return job;
  }

  async function ingest(id, request) {
    if (!ID.test(id)) {
      throw new JobError(400, "INVALID_ID");
    }

    const rawSize = request.headers["content-length"];
    const sha = request.headers["x-media-sha256"];

    if (
      typeof rawSize !== "string" ||
      !/^\d{1,10}$/.test(rawSize) ||
      request.headers["transfer-encoding"]
    ) {
      throw new JobError(411, "LENGTH_REQUIRED");
    }

    const bytes = Number(rawSize);

    if (bytes <= minimum || bytes > maximum) {
      throw new JobError(413, "SIZE_NOT_ALLOWED");
    }

    if (typeof sha !== "string" || !HASH.test(sha)) {
      throw new JobError(400, "INVALID_SHA256");
    }

    if (request.headers["content-type"] !== "application/octet-stream") {
      throw new JobError(415, "INVALID_CONTENT_TYPE");
    }

    if (busy) {
      throw new JobError(429, "UPLOAD_BUSY");
    }

    busy = true;

    const target = join(spool, `${id}.media`);
    const temporary = join(spool, `${id}.${randomUUID()}.partial`);

    let owned = false;
    let committed = false;

    try {
      const existing = get.get(id);

      if (existing) {
        if (existing.bytes !== bytes || existing.sha256 !== sha) {
          throw new JobError(409, "IDENTITY_CONFLICT");
        }

        if (existing.state === "receiving") {
          throw new JobError(409, "RECOVERY_REQUIRED");
        }

        return {
          created: false,
          job: existing,
        };
      }

      const fs = await statfs(spool, { bigint: true });
      const available = fs.bavail * fs.bsize;

      if (available < BigInt(bytes + reserve)) {
        throw new JobError(507, "INSUFFICIENT_STORAGE");
      }

      const now = Date.now();

      insert.run(id, bytes, sha, now, now);
      owned = true;

      let received = 0;
      const hash = createHash("sha256");

      const validate = new Transform({
        transform(chunk, encoding, callback) {
          received += chunk.length;

          if (received > bytes) {
            callback(new JobError(413, "SIZE_MISMATCH"));
            return;
          }

          hash.update(chunk);
          callback(null, chunk);
        },
      });

      await pipeline(
        request,
        validate,
        createWriteStream(temporary, {
          flags: "wx",
          mode: 0o600,
        }),
        {
          signal: AbortSignal.timeout(300_000),
        },
      );

      if (received !== bytes || hash.digest("hex") !== sha) {
        throw new JobError(422, "INTEGRITY_MISMATCH");
      }

      const file = await open(temporary, "r");

      try {
        await file.sync();
      } finally {
        await file.close();
      }

      await rename(temporary, target);

      const directory = await open(spool, "r");

      try {
        await directory.sync();
      } finally {
        await directory.close();
      }

      const result = ready.run(Date.now(), id);

      if (result.changes !== 1) {
        throw new Error("COMMIT_FAILED");
      }

      committed = true;

      return {
        created: true,
        job: get.get(id),
      };
    } finally {
      try {
        if (owned && !committed) {
          for (const path of [temporary, target]) {
            try {
              await unlink(path);
            } catch (error) {
              if (error.code !== "ENOENT") throw error;
            }
          }

          discard.run(id);
        }
      } finally {
        busy = false;
      }
    }
  }

  return {
    status,
    ingest,
    close() {
      db.close();
    },
  };
}

export function createJobHandler(store) {
  return async function handle(request, response, json) {
    const match = /^\/v1\/jobs\/([a-f0-9]{64})(\/media)?$/.exec(
      request.url || "",
    );

    if (!match) return false;

    try {
      const [, id, media] = match;

      if (request.method === "GET" && !media) {
        json(response, 200, {
          ok: true,
          job: store.status(id),
        });

        return true;
      }

      if (request.method === "PUT" && media) {
        const result = await store.ingest(id, request);

        json(response, result.created ? 201 : 200, {
          ok: true,
          ...result,
        });

        return true;
      }

      json(response, 405, {
        ok: false,
        error: "METHOD_NOT_ALLOWED",
      });
    } catch (error) {
      if (!response.destroyed) {
        json(response, error instanceof JobError ? error.status : 503, {
          ok: false,
          error: error instanceof JobError ? error.code : "JOB_UNAVAILABLE",
        });
      }
    }

    return true;
  };
}
