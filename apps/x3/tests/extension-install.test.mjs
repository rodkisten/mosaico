import assert from "node:assert/strict";
import { test } from "node:test";
import { channelIdentity } from "../release/identity.mjs";
import {
  installationArguments,
  openInstallation,
} from "../extension/runtime/install.mjs";

const branch = "feat/x3-dual-channel";
const identity = channelIdentity(branch);

function prepared() {
  return {
    status: "awaiting-confirmation",
    branch,
    version: "0.1.100",
    url: identity.downloadUrl,
    integrity: {
      status: "verified",
    },
  };
}

test("opens canonical experimental distribution", () => {
  assert.deepEqual(installationArguments(branch, identity.downloadUrl), [
    "open",
    identity.downloadUrl,
  ]);
});

test("preserves Stable distribution", () => {
  const stable = channelIdentity("main");

  assert.deepEqual(installationArguments("main", stable.downloadUrl), [
    "open",
    stable.downloadUrl,
  ]);
});

test("rejects cross-channel installation", () => {
  assert.throws(
    () => installationArguments(branch, channelIdentity("main").downloadUrl),
    /Unexpected installation URL/,
  );
});

test("rejects arbitrary installation URLs", () => {
  assert.throws(
    () => installationArguments(branch, "https://example.com/script.user.js"),
    /Unexpected installation URL/,
  );
});

test("opens Prisma only after preparation", async () => {
  let verified = false;

  const result = await openInstallation(branch, {
    install: async () => {
      verified = true;
      return prepared();
    },
    spawn: (command, args) => {
      assert.equal(verified, true);
      assert.match(command, /prisma-desktop$/);

      assert.deepEqual(args, ["open", identity.downloadUrl]);

      return { status: 0 };
    },
  });

  assert.equal(result.navigationRequested, true);
  assert.equal(result.installed, null);
  assert.equal(result.transport, "prisma-desktop");
});

test("integrity failure prevents navigation", async () => {
  await assert.rejects(
    openInstallation(branch, {
      install: async () => {
        throw new Error("Checksum mismatch");
      },
      spawn: () => {
        assert.fail("Browser must not open");
      },
    }),
    /Checksum mismatch/,
  );
});

test("unprepared installation prevents navigation", async () => {
  await assert.rejects(
    openInstallation(branch, {
      install: async () => ({
        ...prepared(),
        status: "unpublished",
      }),
      spawn: () => {
        assert.fail("Browser must not open");
      },
    }),
    /Installation was not prepared/,
  );
});

test("propagates desktop exit failure", async () => {
  await assert.rejects(
    openInstallation(branch, {
      install: async () => prepared(),
      spawn: () => ({ status: 1 }),
    }),
    /Prisma Desktop failed/,
  );
});

test("propagates unavailable desktop transport", async () => {
  await assert.rejects(
    openInstallation(branch, {
      install: async () => prepared(),
      spawn: () => ({
        error: new Error("Desktop unavailable"),
      }),
    }),
    /Desktop unavailable/,
  );
});
