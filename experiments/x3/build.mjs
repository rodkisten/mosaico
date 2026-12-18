import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
const file = 'x3.user.js';
const old = await readFile(file, 'utf8').catch(() => '');
const branch = process.env.GITHUB_REF_NAME || 'feat/x3-profile-search-intelligence';
const updateUrl = `https://raw.githubusercontent.com/rodkisten/userscripts-cf/${branch}/experiments/x3/x3.user.js`;
const metaUrl = updateUrl.replace(/\.user\.js$/, '.meta.js');
const previous = old.match(/@version\s+(\d+)\.(\d+)\.(\d+)/);
const currentVersion = previous?.[0].split(/\s+/)[1] ?? '0.1.0';
const compile = (version) =>
  build({
    entryPoints: ['src/main.tsx'],
    bundle: true,
    loader: { '.css': 'text' },
    write: false,
    minify: true,
    format: 'iife',
    target: 'es2022',
    define: {
      'process.env.NODE_ENV': '"production"',
      __X3_DOWNLOAD_URL__: JSON.stringify(updateUrl),
      __X3_VERSION__: JSON.stringify(version),
    },
    legalComments: 'inline',
  });
const body = (await compile(currentVersion)).outputFiles[0].text;
const end = '// ==/UserScript==\n';
if (
  old.slice(old.indexOf(end) + end.length) === body &&
  old.includes(end) &&
  old.includes(`@updateURL ${metaUrl}`)
) {
  await writeFile('x3.meta.js', old.slice(0, old.indexOf(end) + end.length));
  process.exit(0);
}
const version = previous
  ? previous[1] + '.' + previous[2] + '.' + (Number(previous[3]) + 1)
  : '0.1.0';
const metadata =
  `// ==UserScript==
// @name X3
// @namespace club.migos.x3
// @version ${version}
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
// @updateURL ${metaUrl}
// @downloadURL ${updateUrl}
` + end;
await writeFile(file, metadata + (await compile(version)).outputFiles[0].text);
await writeFile('x3.meta.js', metadata);
