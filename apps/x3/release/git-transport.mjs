import { execFileSync, spawnSync } from "node:child_process";

export function releaseEnvironment(environment = process.env) {
  const env = { ...environment };

  env.GIT_TERMINAL_PROMPT = "0";

  if (env.GH_TOKEN) {
    const count = Number(env.GIT_CONFIG_COUNT ?? 0);

    if (!Number.isSafeInteger(count) || count < 0) {
      throw new Error("Invalid Git configuration count");
    }

    const credential = Buffer.from(`x-access-token:${env.GH_TOKEN}`).toString(
      "base64",
    );

    env[`GIT_CONFIG_KEY_${count}`] = "http.https://github.com/.extraheader";

    env[`GIT_CONFIG_VALUE_${count}`] = `AUTHORIZATION: basic ${credential}`;

    env.GIT_CONFIG_COUNT = String(count + 1);
  }

  return env;
}

export function gitTransport(cwd, env = releaseEnvironment()) {
  return {
    run(args) {
      return execFileSync("git", args, {
        cwd,
        env,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }).trim();
    },

    attempt(args) {
      return spawnSync("git", args, {
        cwd,
        env,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
    },
  };
}

export function validateRemote(remote) {
  const allowed = [
    "https://github.com/rodkisten/mosaico.git",
    "https://github.com/rodkisten/mosaico",
    "git@github.com:rodkisten/mosaico.git",
  ];

  if (!allowed.includes(remote)) {
    throw new Error("Unexpected release repository");
  }

  return remote;
}
