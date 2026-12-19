import assert from "node:assert/strict";
import { test } from "node:test";
import {
  tweetIdentity,
  parseRemoteJobs,
  matchAcceptance,
  remoteTerminal,
} from "../src/relay-remote.ts";
const job = {
  id: "12345678-1234-1234-1234-123456789abc",
  url: "https://x.com/i/status/123",
  destination: "-100:42",
  status: "queued",
  attempts: 0,
};
const row = {
  id: "local",
  url: "https://x.com/rod/status/123",
  channel: "-100:42",
};
const response = { accepted: true, destination: job.destination, jobs: [job] };
test("canonical identity", () =>
  assert.equal(tweetIdentity(job.url), tweetIdentity(row.url)));
test("rejects foreign origins", () =>
  assert.equal(tweetIdentity("https://evil.example/i/status/123"), undefined));
test("matches accepted job", () =>
  assert.equal(matchAcceptance([row], response).get(row.id).id, job.id));
test("rejects wrong topic", () =>
  assert.throws(() =>
    matchAcceptance([{ ...row, channel: "-100:43" }], response),
  ));
test("rejects duplicate IDs", () =>
  assert.throws(() => parseRemoteJobs({ jobs: [job, job] })));
test("rejects missing jobs", () =>
  assert.throws(() => matchAcceptance([row], { ...response, jobs: [] })));
test("acceptance is not terminal", () =>
  assert.equal(remoteTerminal("queued"), false));
test("uncertainty is not terminal", () =>
  assert.equal(remoteTerminal("uncertain"), false));
