import { CaptureRelayError } from "./capture-relay-errors";
import {
  persistCaptureRelayFailure,
  resolveFailureTransition,
} from "./capture-relay-failures";
import type { RelayFailurePolicy } from "./capture-relay-errors";
import { classifyRelayFailure } from "./capture-relay-errors";
import {
  claimCaptureDelivery,
  finishCaptureDelivery,
  deferCaptureDelivery,
  type CaptureRelayJob,
  type RelayStatus,
} from "./capture-relay-repository";

import type { CaptureRelayClient, RelayResult } from "./capture-relay-client";

export interface CaptureRelayDispatchGuard {
  beforeClaim(): Promise<boolean>;
  onFailure(policy: RelayFailurePolicy): Promise<boolean>;
  onSuccess(): Promise<boolean>;
}

export interface CaptureRelayStore {
  claim(): Promise<CaptureRelayJob | null>;

  finish(
    job: CaptureRelayJob,
    id: string,
    status: RelayStatus,
  ): Promise<boolean>;

  defer(job: CaptureRelayJob): Promise<boolean>;
  persistFailure?(
    job: CaptureRelayJob,
    policy: RelayFailurePolicy,
  ): Promise<boolean>;
}

export interface CaptureRelayDispatchResult {
  claimed: number;
  submitted: number;
  reconciled: number;
  sent: number;
  failed: number;
  uncertain: number;
  deferred: number;
  leaseLost: number;
}

export function createCaptureRelayStore(db: D1Database): CaptureRelayStore {
  return {
    claim: () => claimCaptureDelivery(db),

    finish: (job, id, status) => finishCaptureDelivery(db, job, id, status),

    defer: (job) => deferCaptureDelivery(db, job),
    persistFailure: (job, policy) =>
      persistCaptureRelayFailure(db, job, policy),
  };
}

async function persistDispatchFailure(
  store: CaptureRelayStore,
  guard: CaptureRelayDispatchGuard | undefined,
  job: CaptureRelayJob,
  result: CaptureRelayDispatchResult,
  error: unknown,
) {
  const policy = classifyRelayFailure(error);

  const circuitAllowsMore = guard ? await guard.onFailure(policy) : true;

  if (!store.persistFailure) {
    // Legacy injected stores cannot persist
    // classified transitions.
    if (await store.defer(job)) {
      result.deferred++;
    } else {
      result.leaseLost++;
    }

    return policy.stopTick || !circuitAllowsMore;
  }

  const transition = resolveFailureTransition(job, policy);

  const saved = await store.persistFailure(job, policy);

  if (!saved) {
    result.leaseLost++;
  } else if (transition.state === "failed") {
    result.failed++;
  } else if (transition.state === "uncertain") {
    result.uncertain++;
  } else {
    result.deferred++;
  }

  return policy.stopTick || !circuitAllowsMore;
}

export function createCaptureRelayDispatcher(
  store: CaptureRelayStore,
  relay: CaptureRelayClient,
  guard?: CaptureRelayDispatchGuard,
) {
  let running = false;

  async function processJob(
    job: CaptureRelayJob,
    result: CaptureRelayDispatchResult,
  ) {
    const input = {
      tweetId: job.tweet_id,
      destination: job.destination_id,
    };

    let remote: RelayResult;

    try {
      if (job.relay_job_id) {
        remote = await relay.status(input, job.relay_job_id);

        if (remote.id !== job.relay_job_id) {
          throw new CaptureRelayError("RELAY_CONTRACT_INVALID");
        }

        result.reconciled++;
      } else {
        remote = await relay.submit(input);
        result.submitted++;
      }
    } catch (error) {
      return persistDispatchFailure(store, guard, job, result, error);
    }

    // A persistence failure is not a reason to
    // invoke the remote service again immediately.
    const saved = await store.finish(job, remote.id, remote.status);

    const circuitAllowsMore = guard ? await guard.onSuccess() : true;

    if (!saved) {
      result.leaseLost++;
      return true;
    }

    switch (remote.status) {
      case "sent":
        result.sent++;
        break;

      case "failed":
      case "cancelled":
        result.failed++;
        break;

      case "uncertain":
        result.uncertain++;
        break;
    }

    return !circuitAllowsMore;
  }

  return {
    async run(limit = 10): Promise<CaptureRelayDispatchResult> {
      if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
        throw Error("INVALID_DISPATCH_LIMIT");
      }

      if (running) {
        throw Error("DISPATCH_BUSY");
      }

      running = true;

      const result: CaptureRelayDispatchResult = {
        claimed: 0,
        submitted: 0,
        reconciled: 0,
        sent: 0,
        failed: 0,
        uncertain: 0,
        deferred: 0,
        leaseLost: 0,
      };

      try {
        for (let index = 0; index < limit; index++) {
          if (guard && !(await guard.beforeClaim())) {
            break;
          }

          const job = await store.claim();

          if (!job) break;

          result.claimed++;
          if (guard && !(await guard.beforeClaim())) {
            break;
          }

          const stop = await processJob(job, result);

          if (stop) break;
        }

        return result;
      } finally {
        running = false;
      }
    },
  };
}
