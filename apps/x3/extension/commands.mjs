import { openInstallation } from "./runtime/install.mjs";
import { channelIdentity } from "../release/identity.mjs";
import { loadCatalog } from "./catalog.mjs";
import {
  channelUrl,
  localChannels,
  navigationUrl,
  verifyChannels,
} from "./commands/channels.mjs";

import { update, play, runtime, status } from "./lifecycle.mjs";

export const commands = [
  {
    name: "install",
    arguments: "[branch]",
    description: "Verify and open published script in Prisma",
    execute: ([branch = "main"]) => openInstallation(branch),
  },
  {
    name: "update",
    arguments: "[branch]",
    description: "Check published channel version",
    execute: ([branch = "main"]) => update(branch),
  },
  {
    name: "play",
    arguments: "[branch]",
    description: "Run isolated channel preview",
    execute: ([branch = "main"]) => play(branch),
  },
  {
    name: "reload",
    description: "Reload active browser runtime",
    execute: () => runtime("reload"),
  },
  {
    name: "status",
    description: "Inspect active browser runtime",
    execute: () => status(),
  },

  {
    name: "channels",
    description: "List published X3 channels",
    execute: () => loadCatalog(),
  },
  {
    name: "channels local",
    description: "List local and remote X3 branches",
    execute: () => localChannels(),
  },
  {
    name: "channels verify",
    description: "Verify published release integrity",
    execute: () => verifyChannels(),
  },
  {
    name: "info",
    arguments: "[branch]",
    description: "Resolve canonical channel identity",
    execute: ([branch = "main"]) => channelIdentity(branch),
  },
  {
    name: "url",
    arguments: "[branch]",
    description: "Print canonical installation URL",
    execute: ([branch = "main"]) => channelUrl(branch),
  },
  {
    name: "open",
    arguments: "[branch]",
    description: "Print X navigation URL for a channel",
    execute: ([branch = "main"]) => navigationUrl(branch),
  },
];

export function describeCommands() {
  return commands.map(({ name, description, arguments: args }) => ({
    name,
    description,
    arguments: args ?? "",
  }));
}

export function resolveCommand(args) {
  const ordered = [...commands].sort((a, b) => b.name.length - a.name.length);

  for (const command of ordered) {
    const parts = command.name.split(" ");

    if (parts.every((part, index) => args[index] === part)) {
      const remaining = args.slice(parts.length);
      const limit = command.arguments ? 1 : 0;

      if (remaining.length > limit) {
        throw new Error(`Unexpected arguments: ${remaining.join(" ")}`);
      }

      return {
        command,
        args: remaining,
      };
    }
  }

  throw new Error(`Unknown command: ${args.join(" ")}`);
}
