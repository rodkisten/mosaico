import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(
  new URL("../scripts/atlas-discover.mjs", import.meta.url),
  "utf8",
);

function setup() {
  const sandbox = {
    process: {
      env: { ATLAS_ACCOUNT: "test_account" },
    },
    console: { log() {} },
    setTimeout,
    clearTimeout,
    URL,
    Buffer,
  };

  vm.createContext(sandbox);

  const core = source
    .replace(/^import .*;$/gm, "")
    .split("const browser = await chromium.connectOverCDP")[0];

  vm.runInContext(
    core +
      `
    globalThis.atlas = {
      shape,
      variables,
      collectEnums,
      capture,
      parseRetryAfter,
      drain,
      halt,
      shouldStop,
      operations,
      pending,
      get halted() { return halted; },
      get haltReason() { return haltReason; }
    };
  `,
    sandbox,
  );

  return sandbox.atlas;
}

const plain = (value) => JSON.parse(JSON.stringify(value));

function response({
  status = 200,
  body = { data: { result: { id: "123" } } },
  origin = "https://api.x.com",
  headers = {},
} = {}) {
  return {
    request: () => ({
      url: () => origin + "/graphql/testId/listMembersQuery",
      method: () => "GET",
      postData: () => null,
    }),
    status: () => status,
    headerValue: async (name) => headers[name] ?? null,
    body: async () => Buffer.from(JSON.stringify(body)),
  };
}

test("scalar values are replaced with types", () => {
  const a = setup();
  assert.deepEqual(
    plain(
      a.shape({
        id: "123456",
        name: "private name",
        count: 42,
        enabled: true,
        empty: null,
      }),
    ),
    {
      id: "string",
      name: "string",
      count: "number",
      enabled: "boolean",
      empty: "null",
    },
  );
});

test("equivalent array shapes are deduplicated", () => {
  const a = setup();
  assert.equal(a.shape([{ id: "1" }, { id: "2" }, { id: "3" }]).length, 1);
});

test("object key order does not change contract signature", () => {
  const a = setup();
  assert.equal(
    JSON.stringify(a.shape({ a: 1, b: true })),
    JSON.stringify(a.shape({ b: false, a: 2 })),
  );
});

test("Relay boolean variables preserve their values", () => {
  const a = setup();
  assert.deepEqual(
    plain(
      a.variables({
        relayFlag: true,
        cursor: "private cursor",
        count: 20,
      }),
    ),
    {
      relayFlag: true,
      cursor: "string",
      count: "number",
    },
  );
});

test("only supported enum fields are collected", () => {
  const a = setup();
  const enums = {};

  a.collectEnums(
    {
      __typename: "User",
      cursor_type: "Bottom",
      name: "PrivateName",
    },
    enums,
  );

  assert.deepEqual(plain(enums), {
    __typename: ["User"],
    cursor_type: ["Bottom"],
  });
});

test("valid response produces a contract", async () => {
  const a = setup();
  await a.capture(response());

  const op = [...a.operations.values()][0];

  assert.equal(op.requests, 1);
  assert.equal(op.contracts.length, 1);
  assert.equal(op.statuses[200], 1);
});

test("HTTP 429 halts collection", async () => {
  const a = setup();

  await a.capture(
    response({
      status: 429,
      headers: { "retry-after": "120" },
    }),
  );

  assert.equal(a.halted, true);
  assert.equal(a.shouldStop(), true);

  const op = [...a.operations.values()][0];

  assert.equal(op.retryAfterSeconds, 120);
  assert.equal(op.contracts.length, 0);
});

test("HTTP errors do not become contracts", async () => {
  const a = setup();
  await a.capture(response({ status: 403 }));

  const op = [...a.operations.values()][0];

  assert.equal(op.httpErrors, 1);
  assert.equal(op.contracts.length, 0);
});

test("GraphQL errors do not become contracts", async () => {
  const a = setup();

  await a.capture(
    response({
      body: { errors: [{ message: "private" }] },
    }),
  );

  const op = [...a.operations.values()][0];

  assert.equal(op.graphqlErrors, 1);
  assert.equal(op.contracts.length, 0);
});

test("oversized responses are skipped", async () => {
  const a = setup();

  await a.capture(
    response({
      headers: { "content-length": "9999999" },
    }),
  );

  const op = [...a.operations.values()][0];

  assert.equal(op.oversized, 1);
  assert.equal(op.contracts.length, 0);
});

test("unrelated origins are ignored", async () => {
  const a = setup();

  await a.capture(
    response({
      origin: "https://example.com",
    }),
  );

  assert.equal(a.operations.size, 0);
});

test("drain timeout halts instead of hanging", async () => {
  const a = setup();

  a.pending.add(new Promise(() => {}));

  await a.drain(20);

  assert.equal(a.halted, true);
  assert.equal(a.haltReason, "collector drain timeout");
});

test("Retry-After supports numeric delays", () => {
  const a = setup();
  assert.equal(a.parseRetryAfter("120"), 120);
  assert.equal(a.parseRetryAfter("0"), 0);
  assert.equal(a.parseRetryAfter(" 60 "), 60);
});

test("Retry-After supports HTTP dates", () => {
  const a = setup();
  const now = Date.UTC(2026, 11, 15, 12, 0, 0);
  const future = new Date(now + 120000).toUTCString();
  const past = new Date(now - 120000).toUTCString();

  assert.equal(a.parseRetryAfter(future, now), 120);
  assert.equal(a.parseRetryAfter(past, now), 0);
});

test("Retry-After rejects invalid values", () => {
  const a = setup();

  for (const value of [
    null,
    undefined,
    "",
    "invalid",
    "-1",
    "1.5",
    "Infinity",
    "1e5",
    "999999999999999999999",
  ]) {
    assert.equal(a.parseRetryAfter(value), null);
  }
});
