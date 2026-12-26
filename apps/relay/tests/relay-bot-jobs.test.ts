import assert from "node:assert/strict";
import test from "node:test";
import {
  gatewayJobId,
  readGatewayJob,
  submitGatewayJob,
} from "../src/services/relay-bot-gateway";

const env = {
  RELAY_BOT_ENABLED: "true",
  RELAY_BOT_ORIGIN: "https://relay-bot.migos.club",
  RELAY_BOT_TOKEN: "fixture-gateway-token",
  RELAY_BOT_ACCESS_CLIENT_ID: "fixture-access-client",
  RELAY_BOT_ACCESS_CLIENT_SECRET: "fixture-access-secret",
};

const input = {
  chatId: "-100123",
  fileId: "fixture-file-id",
  idempotencyKey: "fixture-delivery-001",
};

const id = await gatewayJobId(input.idempotencyKey);

const job = {
  id,
  chatId: input.chatId,
  fileId: input.fileId,
  state: "delivered",
  messageId: 42,
};

const neverFetch: typeof fetch = async () => {
  assert.fail("Unexpected network request");
};

test("disabled client performs no requests", async () => {
  assert.deepEqual(await submitGatewayJob({}, input, neverFetch), {
    status: "disabled",
  });

  assert.deepEqual(await readGatewayJob({}, id, neverFetch), {
    status: "disabled",
  });
});

test("invalid config and payload fail closed", async () => {
  assert.deepEqual(
    await submitGatewayJob({ ...env, RELAY_BOT_TOKEN: "" }, input, neverFetch),
    { status: "invalid" },
  );

  assert.deepEqual(
    await submitGatewayJob(env, { ...input, chatId: "invalid" }, neverFetch),
    { status: "invalid" },
  );

  assert.deepEqual(await readGatewayJob(env, "../health", neverFetch), {
    status: "invalid",
  });
});

test("submit uses authenticated pinned origin", async () => {
  let calls = 0;

  const result = await submitGatewayJob(env, input, async (url, init) => {
    calls++;

    assert.equal(String(url), "https://relay-bot.migos.club/v1/jobs");
    assert.equal(init?.method, "POST");
    assert.equal(init?.redirect, "manual");
    assert.ok(init?.signal);

    const headers = new Headers(init?.headers);

    assert.equal(headers.get("authorization"), "Bearer " + env.RELAY_BOT_TOKEN);
    assert.equal(
      headers.get("cf-access-client-id"),
      env.RELAY_BOT_ACCESS_CLIENT_ID,
    );
    assert.equal(
      headers.get("cf-access-client-secret"),
      env.RELAY_BOT_ACCESS_CLIENT_SECRET,
    );
    assert.deepEqual(JSON.parse(String(init?.body)), input);

    return Response.json({ ok: true, job }, { status: 201 });
  });

  assert.equal(calls, 1);
  assert.deepEqual(result, { status: "accepted", job });
});

test("duplicate job preserves the same identity", async () => {
  const result = await submitGatewayJob(env, input, async () =>
    Response.json({
      ok: true,
      duplicate: true,
      job,
    }),
  );

  assert.deepEqual(result, { status: "accepted", job });
});

test("conflict is explicit", async () => {
  assert.deepEqual(
    await submitGatewayJob(
      env,
      input,
      async () => new Response(null, { status: 409 }),
    ),
    { status: "conflict" },
  );
});

test("network failure is uncertain without retry", async () => {
  let calls = 0;

  const result = await submitGatewayJob(env, input, async () => {
    calls++;
    throw new Error("private diagnostic");
  });

  assert.equal(calls, 1);
  assert.deepEqual(result, { status: "uncertain" });
});

test("redirects and upstream failures never resend", async () => {
  for (const status of [302, 401, 403, 429, 500, 503]) {
    let calls = 0;

    const result = await submitGatewayJob(env, input, async () => {
      calls++;
      return new Response(null, { status });
    });

    assert.equal(calls, 1);
    assert.deepEqual(result, { status: "uncertain" });
  }
});

test("malformed and mismatched jobs are uncertain", async () => {
  for (const invalid of [
    {},
    { ...job, id: "0".repeat(64) },
    { ...job, chatId: "-100999" },
    { ...job, fileId: "other-file" },
    { ...job, state: "unknown" },
    { ...job, messageId: undefined },
  ]) {
    assert.deepEqual(
      await submitGatewayJob(env, input, async () =>
        Response.json({ ok: true, job: invalid }),
      ),
      { status: "uncertain" },
    );
  }
});

test("reconciliation reads without submitting", async () => {
  const result = await readGatewayJob(env, id, async (url, init) => {
    assert.equal(String(url), "https://relay-bot.migos.club/v1/jobs/" + id);
    assert.equal(init?.method, "GET");
    assert.equal(init?.body, undefined);

    return Response.json({ ok: true, job });
  });

  assert.deepEqual(result, { status: "accepted", job });
});

test("missing job is not permission to resend", async () => {
  assert.deepEqual(
    await readGatewayJob(
      env,
      id,
      async () => new Response(null, { status: 404 }),
    ),
    { status: "not_found" },
  );
});

test("uncertain upstream job remains uncertain", async () => {
  const uncertain = {
    ...job,
    state: "uncertain",
    messageId: undefined,
  };

  const result = await readGatewayJob(env, id, async () =>
    Response.json({ ok: true, job: uncertain }),
  );

  assert.equal(result.status, "accepted");

  if (result.status === "accepted") {
    assert.equal(result.job.state, "uncertain");
  }
});
