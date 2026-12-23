import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { DatabaseSync } from "node:sqlite";
import { createJobStore } from "./jobs.mjs";
import { recoverUploads } from "./recover.mjs";

const id = "a".repeat(64);
const data = Buffer.from("media fixture");

const sha = createHash("sha256").update(data).digest("hex");

function request(body = data, headers = {}) {
  return Object.assign(Readable.from([body]), {
    headers: {
      "content-length": String(body.length),
      "content-type": "application/octet-stream",
      "x-media-sha256": sha,
      ...headers,
    },
  });
}

async function fixture(execute) {
  const spool = await mkdtemp(join(tmpdir(), "relay-job-"));

  const store = createJobStore(spool, {
    minimum: 0,
    reserve: 0,
  });

  try {
    await execute(store, spool);
  } finally {
    store.close();
    await rm(spool, { recursive: true, force: true });
  }
}

test("persists verified media and durable job", async () => {
  await fixture(async (store, spool) => {
    const result = await store.ingest(id, request());

    assert.equal(result.created, true);
    assert.equal(result.job.state, "ready");
    assert.equal(result.job.sha256, sha);

    assert.deepEqual(await readFile(join(spool, `${id}.media`)), data);

    assert.equal(store.status(id).bytes, data.length);
  });
});

test("repeated identity never creates another job", async () => {
  await fixture(async (store) => {
    await store.ingest(id, request());

    const result = await store.ingest(id, request());

    assert.equal(result.created, false);
    assert.equal(result.job.state, "ready");
  });
});

test("rejects conflicting identity", async () => {
  await fixture(async (store) => {
    await store.ingest(id, request());

    await assert.rejects(
      store.ingest(
        id,
        request(data, {
          "x-media-sha256": "b".repeat(64),
        }),
      ),
      { code: "IDENTITY_CONFLICT" },
    );
  });
});

test("rejects corrupt media and allows clean retry", async () => {
  await fixture(async (store) => {
    await assert.rejects(store.ingest(id, request(Buffer.from("wrong"))), {
      code: "INTEGRITY_MISMATCH",
    });

    assert.throws(() => store.status(id), { code: "JOB_NOT_FOUND" });

    assert.equal((await store.ingest(id, request())).created, true);
  });
});

test("rejects incorrect declared size", async () => {
  await fixture(async (store) => {
    await assert.rejects(
      store.ingest(
        id,
        request(data, {
          "content-length": String(data.length + 1),
        }),
      ),
      { code: "INTEGRITY_MISMATCH" },
    );
  });
});

test("rejects traversal identifiers", async () => {
  await fixture(async (store) => {
    await assert.rejects(store.ingest("../invalid", request()), {
      code: "INVALID_ID",
    });
  });
});

test("serializes concurrent uploads", async () => {
  await fixture(async (store) => {
    const first = store.ingest(id, request());

    await assert.rejects(store.ingest("b".repeat(64), request()), {
      code: "UPLOAD_BUSY",
    });

    await first;
  });
});

test("recovers interrupted and ambiguous jobs", async () => {
  await fixture(async (store, spool) => {
    await store.ingest(id, request());

    const db = new DatabaseSync(join(spool, "jobs.sqlite"));

    try {
      db.prepare(`
        UPDATE jobs SET state = 'receiving'
        WHERE id = ?
      `).run(id);

      const second = "b".repeat(64);

      db.prepare(`
        INSERT INTO jobs VALUES (
          ?, 100, ?, 'sending', 1, 1
        )
      `).run(second, sha);

      const result = await recoverUploads(spool);

      assert.equal(result.recovered, 1);
      assert.equal(result.uncertain, 1);
      assert.equal(store.status(second).state, "uncertain");

      assert.throws(() => store.status(id), { code: "JOB_NOT_FOUND" });

      assert.equal((await store.ingest(id, request())).created, true);
    } finally {
      db.close();
    }
  });
});

test("production threshold rejects smaller media", async () => {
  const spool = await mkdtemp(join(tmpdir(), "relay-limit-"));
  const store = createJobStore(spool);

  try {
    await assert.rejects(store.ingest(id, request()), {
      code: "SIZE_NOT_ALLOWED",
    });
  } finally {
    store.close();
    await rm(spool, { recursive: true, force: true });
  }
});
