import { resolveBuildIdentity } from "./release/build-context.mjs";
import { build } from "esbuild";

import { readFile, writeFile } from "node:fs/promises";

import { channelIdentity } from "./release/identity.mjs";

import { parseVersion, compareVersions } from "./release/version.mjs";

const branch = resolveBuildIdentity().branch;

const identity = channelIdentity(branch);

const release = process.env.X3_RELEASE_VERSION;

const preview = process.env.X3_LOCAL_PREVIEW === "1";

if (release && preview) {
  throw new Error("Release and preview modes are exclusive");
}

const file = identity.file;
const metaFile = identity.metaFile;

const old = await readFile(file, "utf8").catch(() => "");

const previous = old.match(/^\/\/\s*@version\s+(\d+\.\d+\.\d+)\s*$/m)?.[1];

const version = release ?? previous ?? "0.1.93";

parseVersion(version);

if (release && previous && compareVersions(release, previous) < 0) {
  throw new Error(`Release rollback: ${previous} -> ${release}`);
}

const metadata = `// ==UserScript==
// @name ${identity.name}
// @namespace ${identity.namespace}
// @version ${version}
// @description X3 channel: ${identity.branch}
// @match https://x.com/*
// @match https://twitter.com/*
// @grant unsafeWindow
// @grant GM_getValue
// @grant GM_setValue
// @grant GM_xmlhttpRequest
// @connect dev.mosaico.migos.club
// @connect *
// @connect raw.githubusercontent.com
// @run-at document-start
// @updateURL ${identity.updateUrl}
// @downloadURL ${identity.downloadUrl}
// ==/UserScript==
`;

const result = await build({
  entryPoints: ["src/bootstrap.ts"],
  bundle: true,
  loader: { ".css": "text" },
  write: false,
  minifySyntax: true,
  minifyIdentifiers: true,
  minifyWhitespace: false,
  keepNames: true,
  format: "iife",
  target: "es2022",
  define: {
    "process.env.NODE_ENV": '"production"',
    __X3_IDENTITY__: JSON.stringify(identity),
    __X3_DOWNLOAD_URL__: JSON.stringify(identity.downloadUrl),
    __X3_VERSION__: JSON.stringify(version),
  },
  legalComments: "inline",
});

const bundle = metadata + result.outputFiles[0].text;

if (release && previous === release && old !== bundle) {
  throw new Error("Refusing to replace an existing release version");
}

if (!release && !preview) {
  console.log("PASS compilation only; release files untouched");

  process.exit(0);
}

const outputFile = preview
  ? file.replace(".user.js", ".preview.user.js")
  : file;

const outputMeta = preview
  ? metaFile.replace(".meta.js", ".preview.meta.js")
  : metaFile;

await writeFile(outputFile, bundle);
await writeFile(outputMeta, metadata);

console.log(
  JSON.stringify(
    {
      branch,
      channel: identity.id,
      version,
      preview,
      file: outputFile,
      metaFile: outputMeta,
    },
    null,
    2,
  ),
);
