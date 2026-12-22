import { execSync } from "node:child_process";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
import { build } from "esbuild";
import { transformTailwindPrefixes } from "./prefix-tailwind-ast.mjs";
import { resolveBuildIdentity } from "./release/build-context.mjs";
import { channelIdentity } from "./release/identity.mjs";
import { compareVersions, parseVersion } from "./release/version.mjs";

const UI_DIR = "components/ui";
const TW_SOURCE_DIR = ".x3-tw-source";

async function prepareTailwindSource() {
  await mkdir(TW_SOURCE_DIR, { recursive: true });
  const entries = await readdir(UI_DIR, { withFileTypes: true }).catch(
    () => [],
  );
  for (const entry of entries) {
    if (!entry.isFile() || !/\.(tsx?|jsx?)$/.test(entry.name)) continue;
    const srcPath = path.join(UI_DIR, entry.name);
    const code = await readFile(srcPath, "utf8");
    const transformed = transformTailwindPrefixes(code, srcPath);
    await writeFile(path.join(TW_SOURCE_DIR, entry.name), transformed, "utf8");
  }
  for (const dir of ["src"]) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (
        !entry.isFile() ||
        !/^(query-.*|token-style|HashtagDock|DockComposer)\.(tsx?|jsx?)$/.test(
          entry.name,
        )
      )
        continue;
      const srcPath = path.join(dir, entry.name);
      await writeFile(
        path.join(TW_SOURCE_DIR, "shared-" + entry.name),
        transformTailwindPrefixes(await readFile(srcPath, "utf8"), srcPath),
      );
    }
  }
}

const tailwindPrefixPlugin = {
  name: "tailwind-prefix-ast",
  setup(esbuild) {
    esbuild.onLoad(
      { filter: /(?:components[\\/]ui[\\/].*|(?:HashtagDock))\.(tsx?|jsx?)$/ },
      async (args) => {
        const code = await readFile(args.path, "utf8");
        const loader = args.path.endsWith(".tsx")
          ? "tsx"
          : args.path.endsWith(".ts")
            ? "ts"
            : args.path.endsWith(".jsx")
              ? "jsx"
              : "js";
        return {
          contents: transformTailwindPrefixes(code, args.path),
          loader,
          resolveDir: path.dirname(args.path),
        };
      },
    );
  },
};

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

await prepareTailwindSource();

execSync(
  "npx tailwindcss -i src/shared-query.css -o .x3-tw-source/shared-query.css --minify",
  { stdio: "inherit" },
);

execSync("npx tailwindcss -i src/tailwind.css -o src/generated.css --minify", {
  stdio: "inherit",
});

const sharedCss = await readFile(".x3-tw-source/shared-query.css", "utf8");
await writeFile(
  "src/generated.css",
  (await readFile("src/generated.css", "utf8")) + "\n" + sharedCss,
);

const result = await build({
  entryPoints: ["src/bootstrap.ts"],
  bundle: true,
  jsx: "automatic",
  jsxImportSource: "react",
  alias: {
    react: path.dirname(require.resolve("react/package.json")),
    "react-dom": path.dirname(require.resolve("react-dom/package.json")),
  },
  loader: { ".css": "text" },
  plugins: [tailwindPrefixPlugin],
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
