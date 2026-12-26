import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import {
  assertDestination,
  authorizedMediaUrl,
  isPublicIPv4,
  MAX_MEDIA_BYTES,
} from "../src/media/media-policy.ts";
import { MediaSpool } from "../src/media/media-spool.ts";
import { uploadLocalMedia } from "../src/media/media-upload.ts";

const MiB = 1024 * 1024;

const policy = {
  origins: new Set(["https://media.example.com"]),
  destinations: new Set(["-100123", "-100123:42"]),
  maximumBytes: MAX_MEDIA_BYTES,
};

const signal = () => AbortSignal.timeout(30000);

async function fixture(t, options = {}) {
  const directory = await mkdtemp(join(tmpdir(), "relay-media-plane-"));

  t.after(() => rm(directory, { recursive: true, force: true }));

  const spool = new MediaSpool({
    directory,
    quotaBytes: 128 * MiB,
    reserveBytes: 0,
    maximumConcurrent: 2,
    ...options,
  });

  return { spool, directory };
}

test("destination allowlist includes exact thread identity", () => {
  assert.doesNotThrow(() => assertDestination(policy, "-100123"));

  assert.doesNotThrow(() => assertDestination(policy, "-100123", 42));

  assert.throws(
    () => assertDestination(policy, "-100123", 43),
    /DESTINATION_DENIED/,
  );

  assert.throws(
    () => assertDestination(policy, "-100999"),
    /DESTINATION_DENIED/,
  );
});

test("source requires exact HTTPS origin", () => {
  assert.equal(
    authorizedMediaUrl(policy, "https://media.example.com/file").hostname,
    "media.example.com",
  );

  for (const url of [
    "http://media.example.com/file",
    "https://evil.example.com/file",
    "https://media.example.com.evil.example/file",
    "https://user@media.example.com/file",
    "https://media.example.com:8443/file",
    "https://127.0.0.1/file",
  ]) {
    assert.throws(() => authorizedMediaUrl(policy, url));
  }
});

test("DNS address policy rejects private and special networks", () => {
  for (const address of [
    "127.0.0.1",
    "10.0.0.1",
    "172.16.0.1",
    "192.168.0.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "198.18.0.1",
    "::1",
    "::ffff:127.0.0.1",
  ]) {
    assert.equal(isPublicIPv4(address), false, address);
  }

  assert.equal(isPublicIPv4("8.8.8.8"), true);
});

test("spool rejects oversize and removes partial file", async (t) => {
  const { spool, directory } = await fixture(t);

  await assert.rejects(
    spool.store(Readable.from([Buffer.alloc(10)]), {
      expectedBytes: 5,
      signal: signal(),
    }),
    /MEDIA_SIZE_EXCEEDED/,
  );

  assert.deepEqual(await readdir(directory), []);
});

test("spool rejects truncated files", async (t) => {
  const { spool, directory } = await fixture(t);

  await assert.rejects(
    spool.store(Readable.from([Buffer.alloc(5)]), {
      expectedBytes: 10,
      signal: signal(),
    }),
    /MEDIA_SIZE_MISMATCH/,
  );

  assert.deepEqual(await readdir(directory), []);
});

test("spool rejects incorrect SHA256", async (t) => {
  const { spool, directory } = await fixture(t);

  await assert.rejects(
    spool.store(Readable.from([Buffer.alloc(5)]), {
      expectedBytes: 5,
      expectedSha256: "0".repeat(64),
      signal: signal(),
    }),
    /MEDIA_HASH_MISMATCH/,
  );

  assert.deepEqual(await readdir(directory), []);
});

test("quota rejects admission before writing", async (t) => {
  const { spool, directory } = await fixture(t, {
    quotaBytes: 8,
  });

  await assert.rejects(
    spool.store(Readable.from([Buffer.alloc(10)]), {
      expectedBytes: 10,
      signal: signal(),
    }),
    /SPOOL_QUOTA_EXCEEDED/,
  );

  assert.deepEqual(await readdir(directory), []);
});

test("disk reserve rejects admission", async (t) => {
  const { spool } = await fixture(t, {
    reserveBytes: Number.MAX_SAFE_INTEGER,
  });

  await assert.rejects(
    spool.store(Readable.from([Buffer.alloc(10)]), {
      expectedBytes: 10,
      signal: signal(),
    }),
    /SPOOL_DISK_PRESSURE/,
  );
});

test("55 MiB spool and local upload preserve integrity", async (t) => {
  const { spool, directory } = await fixture(t);
  const block = Buffer.alloc(MiB, 0x61);
  const hash = createHash("sha256");

  for (let index = 0; index < 55; index++) {
    hash.update(block);
  }

  const expectedSha256 = hash.digest("hex");

  async function* source() {
    for (let index = 0; index < 55; index++) {
      yield block;
    }
  }

  const media = await spool.store(Readable.from(source()), {
    expectedBytes: 55 * MiB,
    expectedSha256,
    signal: signal(),
  });

  t.after(() => media.release());

  assert.equal(media.bytes, 55 * MiB);
  assert.equal(media.sha256, expectedSha256);

  let calls = 0;
  let received = 0;
  let prefix = "";
  let payloadBytes = 0;
  const payloadHash = createHash("sha256");

  const upstream = createServer(async (req, res) => {
    calls++;

    assert.equal(req.url, "/bot123456:fixture_token/sendDocument");

    let header = Buffer.alloc(0);
    let started = false;
    let remaining = media.bytes;

    for await (const raw of req) {
      let chunk = Buffer.from(raw);

      received += chunk.length;

      if (!started) {
        header = Buffer.concat([header, chunk]);

        const marker = Buffer.from(
          "Content-Type: application/octet-stream\r\n\r\n",
        );

        const offset = header.indexOf(marker);

        if (offset < 0) {
          assert.ok(header.length < 8192);
          continue;
        }

        const start = offset + marker.length;

        prefix = header.subarray(0, start).toString();
        chunk = header.subarray(start);
        started = true;
      }

      const take = Math.min(remaining, chunk.length);

      if (take > 0) {
        payloadHash.update(chunk.subarray(0, take));
        payloadBytes += take;
        remaining -= take;
      }
    }

    assert.equal(received, Number(req.headers["content-length"]));

    res.writeHead(200, {
      "content-type": "application/json",
    });

    res.end(
      JSON.stringify({
        ok: true,
        result: { message_id: 42 },
      }),
    );
  });

  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");

  t.after(async () => {
    upstream.closeAllConnections();
    await new Promise((resolve) => upstream.close(resolve));
  });

  const config = {
    apiOrigin: "http://127.0.0.1:" + upstream.address().port,
    botToken: "123456:fixture_token",
    expectedBotId: "123456",
    policy,
  };

  const input = {
    chatId: "-100123",
    threadId: 42,
    caption: "Fixture",
    filename: "fixture.bin",
    media,
  };

  await assert.rejects(
    uploadLocalMedia(config, { ...input, chatId: "-100999" }, signal()),
    /DESTINATION_DENIED/,
  );

  assert.equal(calls, 0);

  const result = await uploadLocalMedia(config, input, signal());

  assert.deepEqual(result, {
    state: "delivered",
    messageId: 42,
  });

  assert.equal(calls, 1);
  assert.equal(payloadBytes, media.bytes);
  assert.equal(payloadHash.digest("hex"), expectedSha256);
  assert.match(prefix, /message_thread_id/);
  assert.match(prefix, /fixture\.bin/);

  await media.release();

  assert.deepEqual(await readdir(directory), []);

  console.log("MEDIA_FIXTURE_BYTES=" + media.bytes);
  console.log("MEDIA_FIXTURE_SHA256=" + expectedSha256);
  console.log("MEDIA_FIXTURE_INTEGRITY=PASS");
});
