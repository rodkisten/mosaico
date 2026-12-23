import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { mkdtemp, chmod, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  authenticate,
  createGateway,
  readConfig,
  storageReady,
  telegramReady,
} from "./server.mjs";

const token = "fixture-gateway-token-32-characters";
const botToken = "123456789:fixture_telegram_token_value";

const config = {
  token,
  botToken,
  spool: "/tmp/fixture-spool",
  telegramOrigin: "http://127.0.0.1:18082",
};

const env = {
  RELAY_BOT_GATEWAY_TOKEN: token,
  RELAY_BOT_TELEGRAM_TOKEN: botToken,
  RELAY_BOT_SPOOL: "/tmp/fixture-spool",
};

async function withGateway(dependencies, execute) {
  const server = createGateway(config, dependencies);

  server.listen(0, "127.0.0.1");

  await once(server, "listening");

  try {
    const address = server.address();

    await execute(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  }
}

function request(origin, path = "/v1/health", init = {}) {
  return fetch(`${origin}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      ...init.headers,
    },
  });
}

test("configuration pins both services to loopback", () => {
  const result = readConfig(env);

  assert.equal(result.host, "127.0.0.1");
  assert.equal(result.port, 18083);
  assert.equal(result.telegramOrigin, "http://127.0.0.1:18082");
});

test("invalid configuration fails closed", () => {
  for (const patch of [
    { RELAY_BOT_GATEWAY_TOKEN: "" },
    { RELAY_BOT_TELEGRAM_TOKEN: "" },
    { RELAY_BOT_SPOOL: "relative/path" },
    { RELAY_BOT_GATEWAY_PORT: "18082" },
    { RELAY_BOT_GATEWAY_PORT: "NaN" },
  ]) {
    assert.throws(() => readConfig({ ...env, ...patch }));
  }
});

test("authentication requires the exact bearer", () => {
  assert.equal(authenticate(`Bearer ${token}`, token), true);

  for (const value of [
    undefined,
    "",
    token,
    "Bearer invalid",
    `Bearer ${token} `,
  ]) {
    assert.equal(authenticate(value, token), false);
  }
});

test("unauthenticated requests never check dependencies", async () => {
  let calls = 0;

  const check = async () => {
    calls++;
    return true;
  };

  await withGateway(
    {
      storageReady: check,
      telegramReady: check,
    },
    async (origin) => {
      const response = await fetch(`${origin}/v1/health`);

      assert.equal(response.status, 401);
      assert.equal(calls, 0);
    },
  );
});

test("health confirms both dependencies", async () => {
  await withGateway(
    {
      storageReady: async () => true,
      telegramReady: async () => true,
    },
    async (origin) => {
      const response = await request(origin);

      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "no-store");

      assert.deepEqual(await response.json(), {
        ok: true,
        protocol: 1,
        storageReady: true,
        telegramReady: true,
      });
    },
  );
});

test("unavailable storage prevents readiness", async () => {
  await withGateway(
    {
      storageReady: async () => false,
      telegramReady: async () => true,
    },
    async (origin) => {
      const response = await request(origin);

      assert.equal(response.status, 503);
      assert.equal((await response.json()).ok, false);
    },
  );
});

test("unavailable Telegram prevents readiness", async () => {
  await withGateway(
    {
      storageReady: async () => true,
      telegramReady: async () => false,
    },
    async (origin) => {
      const response = await request(origin);

      assert.equal(response.status, 503);
      assert.equal((await response.json()).ok, false);
    },
  );
});

test("concurrent readiness checks are coalesced", async () => {
  let calls = 0;

  await withGateway(
    {
      storageReady: async () => {
        calls++;
        await new Promise((resolve) => {
          setTimeout(resolve, 30);
        });
        return true;
      },
      telegramReady: async () => true,
    },
    async (origin) => {
      const responses = await Promise.all(
        Array.from({ length: 5 }, () => request(origin)),
      );

      assert.ok(responses.every((response) => response.status === 200));

      assert.equal(calls, 1);

      await Promise.all(responses.map((response) => response.json()));
    },
  );
});

test("delivery endpoints remain unavailable", async () => {
  await withGateway({}, async (origin) => {
    for (const path of ["/v1/jobs", "/v1/send", "/bot123/sendVideo"]) {
      const response = await request(origin, path, {
        method: "POST",
      });

      assert.equal(response.status, 404);
    }

    const response = await request(origin, "/v1/health", {
      method: "POST",
    });

    assert.equal(response.status, 405);
  });
});

test("spool requires private permissions", async () => {
  const spool = await mkdtemp(join(tmpdir(), "relay-spool-"));

  try {
    await chmod(spool, 0o700);
    assert.equal(await storageReady(spool, 1), true);

    await chmod(spool, 0o755);
    assert.equal(await storageReady(spool, 1), false);

    await chmod(spool, 0o700);
    assert.equal(await storageReady(spool, Number.MAX_SAFE_INTEGER), false);
  } finally {
    await rm(spool, { recursive: true, force: true });
  }
});

test("Telegram readiness verifies the configured bot identity", async () => {
  let calls = 0;

  const ready = await telegramReady(config, async (url, init) => {
    calls++;

    assert.equal(url, `${config.telegramOrigin}/bot${botToken}/getMe`);

    assert.equal(init.method, "POST");
    assert.equal(init.redirect, "manual");

    return Response.json({
      ok: true,
      result: {
        id: 123456789,
        is_bot: true,
      },
    });
  });

  assert.equal(ready, true);
  assert.equal(calls, 1);
});

test("Telegram readiness rejects another bot", async () => {
  assert.equal(
    await telegramReady(config, async () =>
      Response.json({
        ok: true,
        result: {
          id: 987654321,
          is_bot: true,
        },
      }),
    ),
    false,
  );
});

test("Telegram readiness sanitizes transport failures", async () => {
  assert.equal(
    await telegramReady(config, async () => {
      throw new Error("private transport information");
    }),
    false,
  );
});

test("Telegram readiness rejects redirects and large responses", async () => {
  assert.equal(
    await telegramReady(
      config,
      async () => new Response(null, { status: 302 }),
    ),
    false,
  );

  assert.equal(
    await telegramReady(config, async () =>
      Response.json({ data: "x".repeat(17000) }),
    ),
    false,
  );
});
