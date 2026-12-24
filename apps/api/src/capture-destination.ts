import { createCaptureRelayClient } from "./capture-relay-client";

export interface CaptureDestinationBindings {
  RELAY?: Fetcher;
  RELAY_TOKEN?: string;
}

export async function resolveCaptureDestination(
  env: CaptureDestinationBindings,
): Promise<string> {
  if (!env.RELAY || !env.RELAY_TOKEN) {
    throw new Error("RELAY_UNAVAILABLE");
  }

  const client = createCaptureRelayClient(env.RELAY, env.RELAY_TOKEN);

  if (!client.defaultDestination) {
    throw new Error("RELAY_CONTRACT_UNAVAILABLE");
  }

  return client.defaultDestination();
}
