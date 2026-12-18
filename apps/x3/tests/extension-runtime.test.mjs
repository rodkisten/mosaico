import assert from "node:assert/strict";
import { test } from "node:test";
import { runtime, runtimeArguments } from "../extension/runtime/transport.mjs";

const expected = [
  "exec",
  "-i",
  "-w",
  "/opt/prisma",
  "orbrowser-prisma",
  "node",
  "--input-type=module",
  "-",
  "verify",
];

test("Docker options precede container name", () => {
  assert.deepEqual(runtimeArguments("verify"), expected);
});

test("container command starts with Node", () => {
  const args = runtimeArguments("verify");
  const index = args.indexOf("orbrowser-prisma");

  assert.equal(args[index + 1], "node");
  assert.equal(args.indexOf("-w") < index, true);
});

test("runtime executes ESM inspector directly", () => {
  const result = runtime("verify", (command, args, options) => {
    assert.equal(command, "docker");
    assert.deepEqual(args, expected);
    assert.match(options.input, /connectOverCDP/);
    assert.match(options.input, /data-x3-channel/);
    assert.equal(options.timeout, 180000);

    return { status: 0 };
  });

  assert.equal(result.transport, "docker-cdp");
  assert.equal(result.status, "completed");
});

test("runtime preserves reload operation", () => {
  runtime("reload", (_, args) => {
    assert.equal(args.at(-1), "reload");
    return { status: 0 };
  });
});

test("runtime rejects arbitrary operations", () => {
  assert.throws(() => runtimeArguments("publish"), /Invalid runtime action/);
});

test("runtime propagates inspection failures", () => {
  assert.throws(
    () => runtime("verify", () => ({ status: 1 })),
    /Runtime inspection failed/,
  );
});

test("runtime propagates transport failures", () => {
  assert.throws(
    () =>
      runtime("verify", () => ({
        error: new Error("Docker unavailable"),
      })),
    /Docker unavailable/,
  );
});
