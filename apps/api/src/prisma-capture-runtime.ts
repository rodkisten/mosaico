import {
  createCaptureScheduler,
  type CaptureSource,
  type CaptureOutcome,
} from "./prisma-capture-scheduler.ts";

import { createPersistentCaptureGuard } from "./prisma-capture-guard.ts";

type Dependencies = {
  directory: string;

  discover: (signal?: AbortSignal) => Promise<CaptureSource[]>;

  execute: (
    source: CaptureSource,
    signal?: AbortSignal,
  ) => Promise<CaptureOutcome>;

  now?: () => number;
};

export async function createCaptureRuntime(dependencies: Dependencies) {
  const guard = await createPersistentCaptureGuard({
    directory: dependencies.directory,
    execute: dependencies.execute,
    now: dependencies.now,
  });

  const scheduler = createCaptureScheduler({
    now: dependencies.now,

    async discover(signal) {
      const sources = await dependencies.discover(signal);

      return guard.filter(sources);
    },

    execute: guard.execute,
  });

  function status() {
    return {
      scheduler: scheduler.status(),
      guard: guard.status(),
    };
  }

  async function tick(signal?: AbortSignal) {
    if (guard.status().quarantined) {
      return {
        code: "SESSION_CLEANUP_UNCERTAIN",
        executed: 0,
      };
    }

    const result = await scheduler.tick(signal);

    if (guard.status().quarantined) {
      return {
        code: "SESSION_CLEANUP_UNCERTAIN",
        executed: result.executed,
      };
    }

    return result;
  }

  return {
    tick,
    status,
  };
}
