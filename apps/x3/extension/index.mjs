#!/usr/bin/env node

import { pathToFileURL } from "node:url";
import { describeCommands, resolveCommand } from "./commands.mjs";

export function help() {
  return [
    "X3 Extension",
    "",
    "Usage: x3 <command> [arguments] [--json]",
    "",
    ...describeCommands().map((command) => {
      const usage = `${command.name} ${command.arguments}`.trim();

      return `  ${usage.padEnd(25)} ${command.description}`;
    }),
    "",
    "Options:",
    "  --help                    Show available commands",
    "  --json                    Emit machine-readable output",
    "  --describe                Describe available commands",
  ].join("\n");
}

import { readCompletion } from "./completion-protocol.mjs";

export async function run(argv, io = console) {
  if (argv[0] === "__orb" && argv[1] === "complete") {
    io.log(JSON.stringify(await readCompletion()));
    return 0;
  }

  const json = argv.includes("--json");

  const args = argv.filter((arg) => arg !== "--json");

  if (args.includes("--describe")) {
    io.log(
      JSON.stringify(
        {
          name: "x3",
          description: "X3 multichannel distribution",
          commands: describeCommands(),
        },
        null,
        2,
      ),
    );

    return 0;
  }

  if (!args.length || args.includes("--help")) {
    io.log(help());
    return 0;
  }

  try {
    const resolved = resolveCommand(args);

    const result = await resolved.command.execute(resolved.args);

    io.log(
      typeof result === "string" && !json
        ? result
        : JSON.stringify(result, null, 2),
    );

    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    io.error(
      json ? JSON.stringify({ status: "error", message }) : `X3: ${message}`,
    );

    return 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  process.exitCode = await run(process.argv.slice(2));
}
