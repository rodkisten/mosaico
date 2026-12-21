import assert from "node:assert/strict";
import { test } from "node:test";
import {
  tweetIdentity,
  sameRelayTweet,
  parseRemoteJobs,
  matchAcceptance,
  remoteTerminal,
  matchRemoteStatus,
  applyRemoteStatus,
  markRemoteMissing,
  deliveryState,
  resumableDelivery,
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

const local = {
  ...row,
  origin: "https://telegram.migos.club",
  remoteId: job.id,
  remoteDestination: job.destination,
  attempts: 1,
  nextAt: 0,
};
const now = 1000000;

test("explicit missing remote job stays uncertain and retains identity", () => {
  const result = matchRemoteStatus([local], { jobs: [], missing: [job.id] });
  assert.ok(result.missingRows.has(local.id));
  const missing = markRemoteMissing(local, now);
  assert.equal(missing.remoteId, job.id);
  assert.equal(deliveryState(missing, local.origin), "uncertain");
  assert.equal(missing.nextAt, now + 60000);
  assert.equal(missing.sentAt, undefined);
});

test("incomplete or contradictory remote status is rejected", () => {
  assert.throws(() => matchRemoteStatus([local], { jobs: [], missing: [] }));
  assert.throws(() =>
    matchRemoteStatus([local], { jobs: [job], missing: [job.id] }),
  );
  assert.throws(() => matchRemoteStatus([local], { jobs: [job] }));
});

test("remote status must match tweet and destination", () => {
  for (const changed of [
    { destination: "-100:43" },
    { url: "https://x.com/rod/status/456" },
  ]) {
    assert.throws(() =>
      matchRemoteStatus([local], {
        jobs: [{ ...job, ...changed }],
        missing: [],
      }),
    );
  }
  assert.equal(
    matchRemoteStatus([local], { jobs: [job], missing: [] }).matched.get(
      local.id,
    ).id,
    job.id,
  );
});

test("server retry deadline and attempts drive local polling", () => {
  const next = applyRemoteStatus(
    local,
    { ...job, status: "retry", nextAt: 1200, attempts: 4 },
    now,
  );
  assert.equal(next.nextAt, 1200000);
  assert.equal(next.attempts, 4);
  assert.equal(deliveryState(next, local.origin), "retry");
});

test("confirmed delivery never regresses", () => {
  const delivered = applyRemoteStatus(
    local,
    { ...job, status: "sent", sentAt: 990 },
    now,
  );
  assert.equal(delivered.sentAt, 990000);
  assert.equal(applyRemoteStatus(delivered, job, now), delivered);
  assert.equal(markRemoteMissing(delivered, now), delivered);
  assert.equal(resumableDelivery(delivered, local.origin), false);
});

test("terminal failures and changed origins cannot be resumed", () => {
  for (const status of ["failed", "cancelled"]) {
    const failed = applyRemoteStatus(local, { ...job, status }, now);
    assert.equal(deliveryState(failed, local.origin), "failed");
    assert.equal(resumableDelivery(failed, local.origin), false);
  }
  assert.equal(deliveryState(local, "https://another.example"), "blocked");
  assert.equal(resumableDelivery(local, "https://another.example"), false);
});

test("acceptance and uncertainty do not imply delivery", () => {
  assert.equal(
    deliveryState(applyRemoteStatus(local, job, now), local.origin),
    "accepted",
  );
  const uncertain = applyRemoteStatus(
    local,
    { ...job, status: "uncertain" },
    now,
  );
  assert.equal(uncertain.sentAt, undefined);
  assert.equal(uncertain.remoteId, job.id);
  assert.equal(deliveryState(uncertain, local.origin), "uncertain");
});

test("reject acceptance with an unsolicited job or invalid server metadata", () => {
  assert.throws(() =>
    matchAcceptance([row], {
      ...response,
      jobs: [
        job,
        {
          ...job,
          id: "12345678-1234-1234-1234-123456789abd",
          url: "https://x.com/rod/status/456",
        },
      ],
    }),
  );
  assert.throws(() =>
    parseRemoteJobs({ jobs: [{ ...job, nextAt: "tomorrow" }] }),
  );
  assert.throws(() => parseRemoteJobs({ jobs: [{ ...job, error: {} }] }));
});

test("relay recovery accepts only the same tweet on trusted origins", () => {
  const original = "https://x.com/i/web/status/123";
  for (const url of [
    "https://x.com/author/status/123",
    "https://twitter.com/author/status/123?s=20",
    " https://x.com/author/status/123 ",
  ]) {
    assert.equal(sameRelayTweet(original, url), true);
  }
  for (const url of [
    "https://x.com/author/status/124",
    "https://evil.example/author/status/123",
    "https://x.com@evil.example/author/status/123",
    "http://x.com/author/status/123",
    "https://x.com:444/author/status/123",
    "",
  ]) {
    assert.equal(sameRelayTweet(original, url), false);
  }
  assert.equal(sameRelayTweet("invalid", "invalid"), false);
});
