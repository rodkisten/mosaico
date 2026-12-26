import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const secret = "integration-test-secret-000000000000";
const gateway = fileURLToPath(new URL("../src/gateway.ts", import.meta.url));

const input = (key, fileId = "mock-file-id") => ({
  chatId: "-100123456789",
  fileId,
  idempotencyKey: key,
});

async function stop(child, signal = "SIGTERM") {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  child.kill(signal);
  await exited;
}

async function start(directory, upstream) {
  const child = spawn(
    process.execPath,
    ["--experimental-strip-types", gateway],
    {
      env: {
        ...process.env,
        RELAY_BOT_GATEWAY_PORT: "0",
        RELAY_BOT_GATEWAY_DATA_DIR: directory,
        RELAY_BOT_GATEWAY_TOKEN: secret,
        RELAY_BOT_TEST_TOKEN: "123456:integration_test",
        TELEGRAM_BOT_API_URL: upstream,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  let output = "";

  try {
    const port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Gateway startup timeout: ${output}`));
      }, 10000);

      const finish = (error, value) => {
        clearTimeout(timer);
        if (error) reject(error);
        else resolve(value);
      };

      child.once("error", (error) => finish(error));
      child.once("exit", (code) => {
        finish(new Error(`Gateway exited: ${code}\n${output}`));
      });

      child.stderr.on("data", (chunk) => {
        output += chunk.toString();
      });

      child.stdout.on("data", (chunk) => {
        output += chunk.toString();
        const match = /RELAY_BOT_GATEWAY_READY=(\d+)/.exec(output);
        if (match) finish(null, Number(match[1]));
      });
    });

    return { child, url: `http://127.0.0.1:${port}` };
  } catch (error) {
    await stop(child);
    throw error;
  }
}

async function request(
  instance,
  path,
  { method = "GET", body, auth = secret } = {},
) {
  const headers = { "content-type": "application/json" };
  if (auth) headers.authorization = `Bearer ${auth}`;

  const response = await fetch(instance.url + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });

  return {
    status: response.status,
    body: await response.json(),
  };
}

function submit(instance, payload) {
  return request(instance, "/v1/jobs", {
    method: "POST",
    body: payload,
  });
}

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), "relay-gateway-"));
  const state = {
    calls: 0,
    mode: "success",
    instance: null,
    pending: null,
    payloads: [],
  };

  const upstream = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk.toString();

    state.calls += 1;
    state.payloads.push({
      path: req.url,
      params: Object.fromEntries(new URLSearchParams(body)),
    });

    if (state.mode === "hold") {
      state.pending?.();
      return;
    }

    res.setHeader("content-type", "application/json");

    if (state.mode === "failure") {
      res.statusCode = 503;
      res.end(JSON.stringify({ ok: false }));
      return;
    }

    res.end(
      JSON.stringify({
        ok: true,
        result: {
          message_id: state.calls,
          document: {
            file_id: "telegram-file",
            file_unique_id: "telegram-unique",
          },
        },
      }),
    );
  });

  t.after(async () => {
    await stop(state.instance?.child);
    upstream.closeAllConnections();
    if (upstream.listening) {
      await new Promise((resolve) => upstream.close(resolve));
    }
    await rm(directory, { recursive: true, force: true });
  });

  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");

  const address = upstream.address();
  const url = `http://127.0.0.1:${address.port}`;

  state.instance = await start(directory, url);

  return {
    state,
    directory,
    async restart(signal) {
      await stop(state.instance.child, signal);
      upstream.closeAllConnections();
      state.instance = await start(directory, url);
    },
  };
}

test("health and authenticated capabilities", async (t) => {
  const { state } = await fixture(t);
  const health = await request(state.instance, "/health", {
    auth: null,
  });
  assert.equal(health.status, 200);

  const denied = await request(state.instance, "/v1/capabilities", {
    auth: null,
  });
  assert.equal(denied.status, 401);

  const allowed = await request(state.instance, "/v1/capabilities");
  assert.equal(allowed.status, 200);
  assert.equal(allowed.body.staging, true);
  assert.equal(state.calls, 0);
});

test("reject invalid payloads and credentials", async (t) => {
  const { state } = await fixture(t);

  const denied = await request(state.instance, "/v1/jobs", {
    method: "POST",
    body: input("invalid-auth"),
    auth: "wrong",
  });

  assert.equal(denied.status, 401);

  const invalid = await submit(state.instance, {
    chatId: "invalid",
    fileId: "",
    idempotencyKey: "short",
  });

  assert.equal(invalid.status, 400);
  assert.equal(state.calls, 0);
});

test("concurrent duplicate requests deliver exactly once", async (t) => {
  const { state, directory } = await fixture(t);
  const payload = input("concurrency-001");

  const results = await Promise.all(
    Array.from({ length: 32 }, () => submit(state.instance, payload)),
  );

  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.equal(results.filter((r) => r.status === 200).length, 31);
  assert.equal(state.calls, 1);

  const files = await readdir(directory);
  assert.equal(files.length, 1);
  assert.match(files[0], /^[a-f0-9]{64}\.json$/);

  const first = results.find((r) => r.status === 201);
  assert.equal(first.body.job.state, "delivered");

  const lookup = await request(state.instance, `/v1/jobs/${first.body.job.id}`);

  assert.equal(lookup.body.job.state, "delivered");
  assert.equal(state.payloads[0].params.chat_id, payload.chatId);
  assert.equal(state.payloads[0].params.document, payload.fileId);
});

test("idempotency conflicts reject changed payloads", async (t) => {
  const { state } = await fixture(t);

  await submit(state.instance, input("conflict-001"));

  const conflict = await submit(
    state.instance,
    input("conflict-001", "another-file"),
  );

  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.error, "idempotency_conflict");
  assert.equal(state.calls, 1);
});

test("delivered jobs survive process restart", async (t) => {
  const { state, restart } = await fixture(t);
  const payload = input("restart-delivered");

  const first = await submit(state.instance, payload);
  assert.equal(first.body.job.state, "delivered");

  await restart();

  const duplicate = await submit(state.instance, payload);
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.job.state, "delivered");
  assert.equal(state.calls, 1);
});

test("upstream failure stays uncertain after restart", async (t) => {
  const { state, restart } = await fixture(t);
  const payload = input("restart-uncertain");

  state.mode = "failure";

  const first = await submit(state.instance, payload);
  assert.equal(first.body.job.state, "uncertain");

  await restart();
  state.mode = "success";

  const duplicate = await submit(state.instance, payload);
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.job.state, "uncertain");
  assert.equal(state.calls, 1);
});

test("SIGKILL during delivery never triggers resend", async (t) => {
  const { state, restart } = await fixture(t);
  const payload = input("crash-during-delivery");

  state.mode = "hold";

  let timer;
  const entered = new Promise((resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error("Mock upstream was not reached"));
    }, 5000);
    state.pending = resolve;
  });

  const interrupted = submit(state.instance, payload).catch(() => null);

  try {
    await entered;
  } finally {
    clearTimeout(timer);
  }

  await restart("SIGKILL");
  await interrupted;

  state.mode = "success";

  const duplicate = await submit(state.instance, payload);
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.job.state, "sending");
  assert.equal(state.calls, 1);
});
