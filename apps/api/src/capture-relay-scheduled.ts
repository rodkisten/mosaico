import {
  runCaptureRelayTick,
  type CaptureRelayEnvironment,
} from "./capture-relay-runtime";

export async function handleCaptureRelaySchedule(
  cron: string,
  env: CaptureRelayEnvironment,
  execute = runCaptureRelayTick,
) {
  if (cron !== "* * * * *") {
    return {
      code: "SKIPPED",
      reason: "CRON_UNRECOGNIZED",
    } as const;
  }

  return execute(env);
}
