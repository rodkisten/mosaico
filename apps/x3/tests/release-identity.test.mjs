import assert from "node:assert/strict";
import test from "node:test";

import { channelIdentity } from "../release/identity.mjs";

test("stable preserves installed script identity", () => {
  const stable = channelIdentity("main");

  assert.equal(stable.name, "X3");
  assert.equal(stable.id, "stable");
  assert.equal(stable.namespace, "club.migos.x3");
  assert.equal(stable.file, "x3.user.js");

  assert.match(stable.updateUrl, /\/main\/apps\/x3\/x3\.meta\.js$/);
});

test("any X3 branch is an independent channel", () => {
  for (const branch of [
    "feat/x3-turbo",
    "fix/x3-relay",
    "experiment/X3-search",
    "x3",
    "dev/x3",
  ]) {
    const channel = channelIdentity(branch);

    assert.equal(channel.branch, branch);
    assert.equal(channel.stable, false);
    assert.notEqual(channel.namespace, "club.migos.x3");

    assert.ok(channel.name.includes(branch));
  }
});

test("identity remains deterministic", () => {
  assert.deepEqual(
    channelIdentity("feat/x3-turbo"),
    channelIdentity("feat/x3-turbo"),
  );
});

test("similar branch names do not collide", () => {
  assert.notEqual(
    channelIdentity("feat/x3-turbo").namespace,
    channelIdentity("feat-x3-turbo").namespace,
  );
});

test("channel tracks its persistent distribution", () => {
  const identity = channelIdentity("feat/x3-turbo");

  assert.ok(
    identity.downloadUrl.includes(`/x3-releases/channels/${identity.id}/`),
  );

  assert.ok(identity.updateUrl.endsWith("/x3.channel.meta.js"));
});

test("registry and unrelated branches are rejected", () => {
  for (const branch of ["", "x3-releases", "feat/studio"]) {
    assert.throws(() => channelIdentity(branch));
  }
});
