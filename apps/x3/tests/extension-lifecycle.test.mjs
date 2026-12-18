import assert from "node:assert/strict";
import { test } from "node:test";
import { channelIdentity } from "../release/identity.mjs";
import {
  install,
  publishedChannel,
  runtime,
  update,
} from "../extension/lifecycle.mjs";
import { describeCommands, resolveCommand } from "../extension/commands.mjs";

const branch = "feat/x3-dual-channel";

const channel = {
  ...channelIdentity(branch),
  version: "0.1.100",
};

const loadCatalog = async () => ({
  channels: [channel],
});

test("lifecycle commands are discoverable", () => {
  const names = describeCommands().map((command) => command.name);

  for (const name of ["install", "update", "play", "reload", "status"]) {
    assert.ok(names.includes(name));
  }
});

test("installation preserves branch", () => {
  assert.deepEqual(resolveCommand(["install", branch]).args, [branch]);
});

test("installation verifies artifact", async () => {
  let verified = false;

  const result = await install(branch, {
    loadCatalog,
    verifyChannel: async (candidate) => {
      assert.deepEqual(candidate, channel);
      verified = true;
      return { status: "verified" };
    },
  });

  assert.equal(verified, true);
  assert.equal(result.url, channel.downloadUrl);
  assert.equal(result.status, "awaiting-confirmation");
});

test("installation propagates integrity failures", async () => {
  await assert.rejects(
    install(branch, {
      loadCatalog,
      verifyChannel: async () => {
        throw new Error("Checksum mismatch");
      },
    }),
    /Checksum mismatch/,
  );
});

test("unpublished channels cannot be installed", async () => {
  await assert.rejects(
    publishedChannel("main", loadCatalog),
    /Unpublished channel/,
  );
});

test("update preserves published version", async () => {
  const result = await update(branch, {
    loadCatalog,
  });

  assert.equal(result.version, channel.version);
  assert.equal(result.installedVersion, null);
});

test("registry is not an executable channel", async () => {
  await assert.rejects(
    publishedChannel("x3-releases", loadCatalog),
    /Reserved registry branch/,
  );
});

test("runtime rejects unsupported actions", () => {
  assert.throws(() => runtime("publish"), /Invalid runtime action/);
});
