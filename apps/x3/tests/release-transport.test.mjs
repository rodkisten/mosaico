import assert from "node:assert/strict";
import { test } from "node:test";

import {
  releaseEnvironment,
  validateRemote,
} from "../release/git-transport.mjs";

test("preserves inherited Git configuration", () => {
  const env = releaseEnvironment({
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "protocol.file.allow",
    GIT_CONFIG_VALUE_0: "always",
    GH_TOKEN: "test-token",
  });

  assert.equal(env.GIT_CONFIG_COUNT, "2");
  assert.equal(env.GIT_CONFIG_KEY_0, "protocol.file.allow");

  assert.equal(env.GIT_CONFIG_KEY_1, "http.https://github.com/.extraheader");

  assert.equal(
    env.GIT_CONFIG_VALUE_1,
    "AUTHORIZATION: basic " +
      Buffer.from("x-access-token:test-token").toString("base64"),
  );
});

test("does not require CI credentials locally", () => {
  const env = releaseEnvironment({});

  assert.equal(env.GIT_TERMINAL_PROMPT, "0");
  assert.equal(env.GIT_CONFIG_COUNT, undefined);
});

test("does not mutate the input environment", () => {
  const original = {
    GH_TOKEN: "test-token",
  };

  releaseEnvironment(original);

  assert.deepEqual(original, {
    GH_TOKEN: "test-token",
  });
});

test("rejects unexpected release remotes", () => {
  assert.throws(
    () => validateRemote("https://example.org/repo.git"),
    /Unexpected release repository/,
  );
});

test("accepts the canonical repository", () => {
  const remote = "https://github.com/rodkisten/mosaico.git";

  assert.equal(validateRemote(remote), remote);
});
