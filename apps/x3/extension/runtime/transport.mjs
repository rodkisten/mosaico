import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const inspector = new URL("./inspect.mjs", import.meta.url);

export function runtimeArguments(action) {
  if (!["reload", "verify"].includes(action)) {
    throw new Error(`Invalid runtime action: ${action}`);
  }

  return [
    "exec",
    "-i",
    "-w",
    "/opt/prisma",
    "orbrowser-prisma",
    "node",
    "--input-type=module",
    "-",
    action,
  ];
}

export function runtime(action, spawn = spawnSync) {
  const result = spawn("docker", runtimeArguments(action), {
    input: readFileSync(inspector, "utf8"),
    encoding: "utf8",
    stdio: ["pipe", 2, 2],
    timeout: 180000,
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(
      `Runtime inspection failed: ${result.status ?? result.signal}`,
    );
  }

  return {
    status: "completed",
    action,
    transport: "docker-cdp",
  };
}
