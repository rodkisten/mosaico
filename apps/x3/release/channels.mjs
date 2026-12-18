import { run } from "../extension/index.mjs";

const args = process.argv.slice(2);

const command = args.shift() ?? "list";

const aliases = {
  list: ["channels"],
  local: ["channels", "local"],
  verify: ["channels", "verify"],
};

const mapped = Object.hasOwn(aliases, command) ? aliases[command] : [command];

process.exitCode = await run([...mapped, ...args]);
