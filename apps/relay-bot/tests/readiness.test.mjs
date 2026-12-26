import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const secret = "fixture-secret-".repeat(4);
const token = "123456:fixture_token";

test("authenticated gateway readiness", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "relay-health-"));
  const dataDir = join(root, "jobs");
  let upstreamReady = true;
  let upstreamId = 123456;
  let calls = 0;

  const upstream = createServer((req, res) => {
    calls++;

    assert.equal(req.url, "/bot" + token + "/getMe");
    assert.equal(req.method, "POST");

    res.writeHead(upstreamReady ? 200 : 503, {
      "content-type": "application/json",
    });

    res.end(
      JSON.stringify({
        ok: upstreamReady,
        result: {
          id: upstreamId,
          is_bot: true,
        },
      }),
    );
  });

  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");

  const child = spawn(
    process.execPath,
    ["--experimental-strip-types", "src/gateway.ts"],
    {
      env: {
        ...process.env,
        RELAY_BOT_GATEWAY_PORT: "0",
        RELAY_BOT_GATEWAY_DATA_DIR: dataDir,
        RELAY_BOT_GATEWAY_TOKEN: secret,
        RELAY_BOT_TEST_TOKEN: token,
        TELEGRAM_BOT_API_URL: "http://127.0.0.1:" + upstream.address().port,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, "exit");
      child.kill("SIGKILL");
      await exited;
    }

    upstream.closeAllConnections();

    await new Promise((resolve) => upstream.close(resolve));
    await rm(root, { recursive: true, force: true });
  });

  let output = "";

  const port = await new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("Gateway startup timeout")),
      10000,
    );

    child.once("exit", (code) => {
      clearTimeout(timeout);
      reject(new Error("Gateway exited: " + code));
    });

    child.stdout.on("data", (chunk) => {
      output += chunk.toString();

      const match = output.match(/RELAY_BOT_GATEWAY_READY=(\d+)/);

      if (match) {
        clearTimeout(timeout);
        resolve(Number(match[1]));
      }
    });

    child.stderr.on("data", () => {});
  });

  const origin = "http://127.0.0.1:" + port;

  const health = () =>
    fetch(origin + "/v1/health", {
      headers: {
        authorization: "Bearer " + secret,
      },
    });

  await t.test("liveness does not contact Telegram", async () => {
    const response = await fetch(origin + "/health");

    assert.equal(response.status, 200);
    assert.equal(calls, 0);
  });

  await t.test("unauthorized health is rejected", async () => {
    const response = await fetch(origin + "/v1/health");

    assert.equal(response.status, 401);
    assert.equal(calls, 0);
  });

  await t.test("Telegram and storage ready", async () => {
    const response = await health();

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      ok: true,
      protocol: 1,
      telegramReady: true,
      storageReady: true,
    });
  });

  await t.test("Telegram outage fails closed", async () => {
    upstreamReady = false;

    try {
      const response = await health();

      assert.equal(response.status, 503);
      assert.equal((await response.json()).telegramReady, false);
    } finally {
      upstreamReady = true;
    }
  });

  await t.test("unexpected bot identity fails closed", async () => {
    upstreamId = 999999;

    try {
      const response = await health();

      assert.equal(response.status, 503);
      assert.equal((await response.json()).telegramReady, false);
    } finally {
      upstreamId = 123456;
    }
  });

  await t.test("storage failure fails closed", async () => {
    const backup = dataDir + ".backup";

    await rename(dataDir, backup);

    try {
      await writeFile(dataDir, "not a directory");

      const response = await health();

      assert.equal(response.status, 503);
      assert.equal((await response.json()).storageReady, false);
    } finally {
      await rm(dataDir, { force: true });
      await rename(backup, dataDir);
    }
  });
});
