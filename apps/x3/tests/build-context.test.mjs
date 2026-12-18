import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveBuildIdentity } from "../release/build-context.mjs";

test("local build defaults to Stable", () => {
  assert.equal(resolveBuildIdentity({}).branch, "main");
});

test("pull request resolves its actual source branch", () => {
  const identity = resolveBuildIdentity({
    GITHUB_REF_NAME: "2/merge",
    GITHUB_HEAD_REF: "feat/x3-dual-channel",
  });

  assert.equal(identity.branch, "feat/x3-dual-channel");
  assert.equal(identity.stable, false);
});

test("ordinary pull requests compile with Stable identity", () => {
  const identity = resolveBuildIdentity({
    GITHUB_REF_NAME: "12/merge",
    GITHUB_HEAD_REF: "feat/search",
  });

  assert.equal(identity.branch, "main");
});

test("synthetic merge refs do not become channels", () => {
  assert.equal(
    resolveBuildIdentity({
      GITHUB_REF_NAME: "2/merge",
    }).branch,
    "main",
  );
});

test("ordinary push builds remain supported", () => {
  assert.equal(
    resolveBuildIdentity({
      GITHUB_REF_NAME: "feat/search",
    }).branch,
    "main",
  );
});

test("X3 push preserves channel identity", () => {
  assert.equal(
    resolveBuildIdentity({
      GITHUB_REF_NAME: "feat/x3-smart-lists",
    }).branch,
    "feat/x3-smart-lists",
  );
});

test("explicit release branch takes precedence", () => {
  assert.equal(
    resolveBuildIdentity({
      X3_RELEASE_BRANCH: "main",
      GITHUB_HEAD_REF: "feat/x3-dual-channel",
    }).branch,
    "main",
  );
});

test("explicit invalid release identity fails closed", () => {
  assert.throws(() =>
    resolveBuildIdentity({
      X3_RELEASE_BRANCH: "feat/search",
    }),
  );
});

test("registry cannot be an explicit release channel", () => {
  assert.throws(() =>
    resolveBuildIdentity({
      X3_RELEASE_BRANCH: "x3-releases",
    }),
  );
});

test("release version requires explicit identity", () => {
  assert.throws(() =>
    resolveBuildIdentity({
      X3_RELEASE_VERSION: "0.1.95",
      GITHUB_REF_NAME: "2/merge",
    }),
  );
});

test("release reservation requires explicit identity", () => {
  assert.throws(() =>
    resolveBuildIdentity({
      X3_RELEASE_ID: "candidate",
    }),
  );
});
