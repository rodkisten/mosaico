import { z } from "zod";

import type { DomainRequest } from "./prisma-domain-transport.ts";

const environmentSchema = z.enum(["development", "production"]);

type Environment = z.infer<typeof environmentSchema>;

const healthSchema = z.object({
  state: z.literal("running"),
  draining: z.literal(0),
  mosaicoCaptureDomain: z.literal(true),

  mosaicoListEnvironment: environmentSchema,

  contractRegistry: z.object({
    state: z.literal("ready"),
  }),
});

export function createCaptureFence(
  request: DomainRequest,
  environment: Environment,
) {
  environmentSchema.parse(environment);

  async function check(signal?: AbortSignal) {
    signal?.throwIfAborted();

    const deadline = AbortSignal.timeout(5000);

    const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;

    let raw: unknown;

    try {
      raw = await request("health", {}, combined);
    } catch {
      signal?.throwIfAborted();

      throw new Error("DAEMON_UNAVAILABLE");
    }

    signal?.throwIfAborted();

    const parsed = healthSchema.safeParse(raw);

    if (!parsed.success) {
      throw new Error("DAEMON_NOT_READY");
    }

    if (parsed.data.mosaicoListEnvironment !== environment) {
      throw new Error("ENVIRONMENT_MISMATCH");
    }

    return {
      ready: true as const,
      environment,
    };
  }

  const guardedRequest: DomainRequest = async (operation, params, signal) => {
    if (operation === "session.create" || operation === "mosaico.capture.run") {
      await check(signal);
    }

    return request(operation, params, signal);
  };

  return {
    check,
    request: guardedRequest,
  };
}
