import { gitTransport } from "./git-transport.mjs";
import { parseVersion } from "./version.mjs";

const git = gitTransport(process.cwd());

git.run(["fetch", "--no-tags", "origin", "refs/heads/main"]);

const metadata = git.run(["show", "FETCH_HEAD:apps/x3/x3.meta.js"]);

const version = metadata.match(/^\/\/\s*@version\s+(\d+\.\d+\.\d+)$/m)?.[1];

parseVersion(version);

console.log(version);
