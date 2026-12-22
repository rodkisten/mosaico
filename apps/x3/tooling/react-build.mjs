import { createRequire } from "node:module";
import { dirname } from "node:path";
import { realpathSync } from "node:fs";

const require = createRequire(new URL("../package.json", import.meta.url));

function resolvePackage(name) {
  return dirname(realpathSync(require.resolve(`${name}/package.json`)));
}

export const reactBuildOptions = {
  jsx: "automatic",
  jsxImportSource: "react",
  alias: {
    react: resolvePackage("react"),
    "react-dom": resolvePackage("react-dom"),
  },
};

export function assertReactSingleton(metafile) {
  const instances = new Set();

  for (const input of Object.keys(metafile.inputs)) {
    const normalized = input.replaceAll("\\", "/");

    if (!/\/react\/(?:index\.js|cjs\/react[^/]*\.js)$/.test(normalized)) {
      continue;
    }

    const index = normalized.lastIndexOf("/react/");

    instances.add(realpathSync(normalized.slice(0, index + "/react".length)));
  }

  console.log(
    JSON.stringify({
      check: "react-singleton",
      instances: [...instances],
      count: instances.size,
    }),
  );

  if (instances.size !== 1) {
    throw new Error(`Expected one React instance, found ${instances.size}`);
  }
}
