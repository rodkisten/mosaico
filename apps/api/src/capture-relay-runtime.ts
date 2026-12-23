import { createCaptureRelayClient } from "./capture-relay-client";

import {
  createCaptureRelayDispatcher,
  createCaptureRelayStore,
  type CaptureRelayDispatchResult,
} from "./capture-relay-dispatcher";

export interface CaptureRelayEnvironment {
  ENVIRONMENT?: string;
  CAPTURE_RELAY_CONSUMER?: string;
  RELAY?: Fetcher;
  RELAY_TOKEN?: string;
  DB?: D1Database;
}

export type CaptureRelayFence =
  | { allowed: true }
  | {
      allowed: false;
      code:
        | "ENVIRONMENT_BLOCKED"
        | "CONSUMER_DISABLED"
        | "BINDING_UNAVAILABLE"
        | "AUTH_UNAVAILABLE"
        | "DATABASE_UNAVAILABLE";
    };

export function checkCaptureRelayFence(
  env: CaptureRelayEnvironment,
): CaptureRelayFence {
  if (env.ENVIRONMENT !== "production") {
    return {
      allowed: false,
      code: "ENVIRONMENT_BLOCKED",
    };
  }

  if (env.CAPTURE_RELAY_CONSUMER !== "enabled") {
    return {
      allowed: false,
      code: "CONSUMER_DISABLED",
    };
  }

  if (!env.RELAY || typeof env.RELAY.fetch !== "function") {
    return {
      allowed: false,
      code: "BINDING_UNAVAILABLE",
    };
  }

  if (
    typeof env.RELAY_TOKEN !== "string" ||
    !env.RELAY_TOKEN ||
    env.RELAY_TOKEN.length > 4096 ||
    /\s/.test(env.RELAY_TOKEN)
  ) {
    return {
      allowed: false,
      code: "AUTH_UNAVAILABLE",
    };
  }

  if (!env.DB || typeof env.DB.prepare !== "function") {
    return {
      allowed: false,
      code: "DATABASE_UNAVAILABLE",
    };
  }

  return { allowed: true };
}

export type CaptureRelayRuntimeResult =
  | {
      code: "SKIPPED";
      reason: Exclude<CaptureRelayFence, { allowed: true }>["code"];
    }
  | {
      code: "OK";
      dispatch: CaptureRelayDispatchResult;
    }
  | {
      code: "DISPATCH_FAILED";
    };

type Dispatch = (
  env: CaptureRelayEnvironment,
  limit: number,
) => Promise<CaptureRelayDispatchResult>;

const MAX_JOBS_PER_TICK = 5;

async function dispatch(
  env: CaptureRelayEnvironment,
  limit: number,
): Promise<CaptureRelayDispatchResult> {
  const store = createCaptureRelayStore(env.DB!);

  const client = createCaptureRelayClient(env.RELAY!, env.RELAY_TOKEN!);

  return createCaptureRelayDispatcher(store, client).run(limit);
}

export async function runCaptureRelayTick(
  env: CaptureRelayEnvironment,
  execute: Dispatch = dispatch,
): Promise<CaptureRelayRuntimeResult> {
  const fence = checkCaptureRelayFence(env);

  if (!fence.allowed) {
    return {
      code: "SKIPPED",
      reason: fence.code,
    };
  }

  try {
    const result = await execute(env, MAX_JOBS_PER_TICK);

    return {
      code: "OK",
      dispatch: result,
    };
  } catch {
    // Do not expose remote response bodies,
    // authorization headers or credentials.
    return {
      code: "DISPATCH_FAILED",
    };
  }
}
