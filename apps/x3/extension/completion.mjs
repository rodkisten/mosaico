import { describeCommands } from "./commands.mjs";
import { localChannels } from "./commands/channels.mjs";

const branchCommands = new Set([
  "install",
  "update",
  "play",
  "info",
  "url",
  "open",
]);

function candidates(values, prefix) {
  return [...new Set(values)]
    .filter((value) => value.startsWith(prefix))
    .sort()
    .map((value) => ({ value }));
}

export function complete(words = [], prefix = "", channels = localChannels) {
  if (
    !Array.isArray(words) ||
    words.some((word) => typeof word !== "string") ||
    typeof prefix !== "string"
  ) {
    return { items: [] };
  }

  const args = [...words];

  if (args[0] === "orb") {
    args.shift();
  }

  if (args[0] === "x3") {
    args.shift();
  }

  if (prefix.startsWith("-")) {
    return {
      items: candidates(["--help", "--json", "--describe"], prefix),
    };
  }

  if (!args.length) {
    return {
      items: candidates(
        describeCommands().map((command) => command.name.split(" ")[0]),
        prefix,
      ),
    };
  }

  if (args[0] === "channels" && args.length === 1) {
    return {
      items: candidates(["local", "verify"], prefix),
    };
  }

  if (args.length === 1 && branchCommands.has(args[0])) {
    let branches = ["main"];

    try {
      branches = branches.concat(channels().map((channel) => channel.branch));
    } catch {
      // Completion remains available offline.
    }

    return {
      items: candidates(branches, prefix),
    };
  }

  return { items: [] };
}

export function completeRequest(request) {
  const words = request.words ?? request.args ?? [];
  const prefix = request.prefix ?? request.current ?? "";

  return complete(words, prefix);
}
