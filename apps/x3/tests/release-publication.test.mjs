import assert from "node:assert/strict";
import { test } from "node:test";
import { channelIdentity } from "../release/identity.mjs";
import { reserveVersion } from "../release/version.mjs";
import {
  publishRelease,
  channelCatalog,
  validateArtifacts,
} from "../release/publication.mjs";

const initial = {
  schema: 1,
  version: "0.1.93",
  reservations: {},
};

function fixture(
  registry = initial,
  branch = "feat/x3-test",
  id = "release-a",
  commit = "a".repeat(40),
) {
  const reserved = reserveVersion(registry, {
    branch,
    id,
    commit,
  });

  const identity = channelIdentity(branch);
  const version = reserved.reservation.version;

  const metadata = [
    "// ==UserScript==",
    `// @name ${identity.name}`,
    `// @namespace ${identity.namespace}`,
    `// @version ${version}`,
    `// @updateURL ${identity.updateUrl}`,
    `// @downloadURL ${identity.downloadUrl}`,
    "// ==/UserScript==",
    "",
  ].join("\n");

  return {
    registry: reserved.registry,
    request: {
      branch,
      id,
      commit,
      version,
      metadata,
      bundle: metadata + "void 0;\n",
      publishedAt: "2026-12-18T00:00:00Z",
    },
  };
}

test("publishes a reserved release", () => {
  const { registry, request } = fixture();
  const result = publishRelease(registry, request);

  assert.equal(result.status, "published");
  assert.equal(result.channel.version, "0.1.94");
  assert.match(result.channel.sha256, /^[a-f0-9]{64}$/);
  assert.equal(Object.keys(result.registry.channels).length, 1);
});

test("publication is idempotent", () => {
  const { registry, request } = fixture();
  const first = publishRelease(registry, request);
  const second = publishRelease(first.registry, request);

  assert.equal(second.status, "reused");
  assert.equal(second.registry, first.registry);
});

test("rejects unreserved publication", () => {
  const { request } = fixture();

  assert.throws(() => publishRelease(initial, request), /reservation missing/);
});

test("rejects reservation identity mismatch", () => {
  const { registry, request } = fixture();

  assert.throws(
    () =>
      publishRelease(registry, {
        ...request,
        commit: "b".repeat(40),
      }),
    /reservation mismatch/,
  );
});

test("rejects artifact identity mismatch", () => {
  const { registry, request } = fixture();

  const metadata = request.metadata.replace(
    /@namespace [^\n]+/,
    "@namespace wrong-channel",
  );

  assert.throws(
    () =>
      publishRelease(registry, {
        ...request,
        metadata,
        bundle: metadata + "void 0;\n",
      }),
    /identity mismatch/,
  );
});

test("rejects bundle metadata mismatch", () => {
  const { registry, request } = fixture();

  assert.throws(
    () =>
      publishRelease(registry, {
        ...request,
        bundle: "void 0;",
      }),
    /metadata mismatch/,
  );
});

test("rejects mutation of a published version", () => {
  const { registry, request } = fixture();
  const first = publishRelease(registry, request);

  assert.throws(
    () =>
      publishRelease(first.registry, {
        ...request,
        bundle: request.bundle + "void 1;",
      }),
    /Immutable release conflict/,
  );
});

test("older publication cannot roll back a channel", () => {
  const old = fixture();

  const newer = fixture(
    old.registry,
    old.request.branch,
    "release-b",
    "b".repeat(40),
  );

  const published = publishRelease(newer.registry, newer.request);

  const late = publishRelease(published.registry, old.request);

  assert.equal(late.status, "superseded");
  assert.equal(late.channel.version, "0.1.95");
  assert.equal(late.registry, published.registry);
});

test("catalog includes independent channels", () => {
  const stable = fixture(initial, "main");
  const first = publishRelease(stable.registry, stable.request);

  const dev = fixture(
    first.registry,
    "feat/x3-turbo",
    "release-b",
    "b".repeat(40),
  );

  const second = publishRelease(dev.registry, dev.request);

  const catalog = channelCatalog(second.registry);

  assert.equal(catalog.channels.length, 2);
  assert.equal(catalog.channels[0].branch, "main");
  assert.equal(catalog.globalVersion, "0.1.95");
  assert.equal(catalog.channels[0].version, "0.1.94");
  assert.equal(catalog.channels[1].version, "0.1.95");
});

test("experimental URLs survive source branch deletion", () => {
  const identity = channelIdentity("feat/x3-turbo");

  assert.ok(
    identity.downloadUrl.includes(`/x3-releases/channels/${identity.id}/`),
  );

  assert.ok(
    identity.updateUrl.includes(`/x3-releases/channels/${identity.id}/`),
  );
});

test("Stable retains its original distribution", () => {
  const identity = channelIdentity("main");

  assert.equal(
    identity.downloadUrl,
    "https://raw.githubusercontent.com/rodkisten/mosaico/main/apps/x3/x3.user.js",
  );
});

test("artifact validation reports byte integrity", () => {
  const { request } = fixture();

  const result = validateArtifacts(
    channelIdentity(request.branch),
    request.version,
    request.bundle,
    request.metadata,
  );

  assert.equal(result.bytes, Buffer.byteLength(request.bundle));
});
