import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const scripts = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
).scripts as Record<string, string>;

const releaseWorkflow = readFileSync(
  new URL("../../../.github/workflows/relay-deploy.yml", import.meta.url),
  "utf8",
);

const ciWorkflow = readFileSync(
  new URL("../../../.github/workflows/rodx-ci.yml", import.meta.url),
  "utf8",
);

function assertOrdered(source: string, steps: string[]): void {
  let previous = -1;

  for (const step of steps) {
    const index = source.indexOf(step);

    assert.ok(index >= 0, `Missing release step: ${step}`);

    assert.ok(index > previous, `Incorrect release order: ${step}`);

    previous = index;
  }
}

describe("Relay migration ordering", () => {
  it("migrates remote D1 before building and publishing", () => {
    assert.equal(
      scripts["build:release"],
      "pnpm run db:migrate:remote && pnpm run build",
    );

    assert.equal(scripts.deploy, "pnpm run build:release && wrangler deploy");

    assert.match(
      scripts["db:migrate:remote"],
      /d1 migrations apply RELAY_DB --remote/,
    );
  });

  it("keeps CI free of remote D1 mutations", () => {
    assert.equal(scripts.build, "wrangler deploy --dry-run");

    assert.doesNotMatch(ciWorkflow, /db:migrate:remote|--remote/);

    assertOrdered(ciWorkflow, [
      "run: pnpm run typecheck",
      "run: pnpm run test",
      "run: pnpm run db:migrate:local",
      "run: pnpm run build",
    ]);
  });

  it("preserves remote release ordering", () => {
    assertOrdered(releaseWorkflow, [
      "run: pnpm run typecheck",
      "run: pnpm run test",
      "name: Verify Cloudflare credentials and secrets",
      "run: pnpm run db:migrate:remote",
      "run: pnpm run build",
      "run: pnpm exec wrangler deploy",
    ]);
  });

  it("requires explicit production activation", () => {
    assert.ok(releaseWorkflow.includes("github.ref == 'refs/heads/main'"));

    assert.ok(
      releaseWorkflow.includes("vars.RELAY_PRODUCTION_ENABLED == 'true'"),
    );

    assert.ok(releaseWorkflow.includes("vars.RELAY_AUTO_DEPLOY == 'true'"));

    assert.ok(releaseWorkflow.includes("environment: relay-production"));

    assert.doesNotMatch(releaseWorkflow, /^\s*pull_request:/m);
  });
});

describe("Relay shared CI bootstrap", () => {
  const sharedAction =
    "rodkisten/github/execute@27dc11875b89964b37aa5d3c5333eedd646d272d";

  for (const [name, workflow] of [
    ["validation", ciWorkflow],
    ["production", releaseWorkflow],
  ] as const) {
    it(`uses the shared authenticated bootstrap in ${name}`, () => {
      assert.match(workflow, /packages:\s*read/);
      assert.ok(workflow.includes(sharedAction));
      assert.ok(workflow.includes('install: "true"'));
      assert.ok(workflow.includes('node-version: "24"'));
      assert.ok(workflow.includes("package-manager: pnpm"));
      assert.ok(workflow.includes('package-manager-version: "12.0.0"'));
      assert.doesNotMatch(workflow, /pnpm\/action-setup@/);
    });
  }
});
