import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
const file = 'x3.user.js';
const old = await readFile(file, 'utf8').catch(() => '');
const result = await build({
  entryPoints: ['src/main.tsx'],
  bundle: true,
  loader: { '.css': 'text' },
  write: false,
  minify: true,
  format: 'iife',
  target: 'es2022',
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'inline',
});
const body = result.outputFiles[0].text;
const branch = process.env.GITHUB_REF_NAME || 'feat/x3';
const updateUrl = `https://raw.githubusercontent.com/rodkisten/userscripts-cf/${branch}/experiments/x3/x3.user.js`;
const end = '// ==/UserScript==\n';
if (
  old.slice(old.indexOf(end) + end.length) === body &&
  old.includes(end) &&
  old.includes(`@updateURL ${updateUrl}`)
)
  process.exit(0);
const previous = old.match(/@version\s+(\d+)\.(\d+)\.(\d+)/);
const version = previous
  ? previous[1] + '.' + previous[2] + '.' + (Number(previous[3]) + 1)
  : '0.1.0';
await writeFile(
  file,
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
// @run-at document-start
// @updateURL ${updateUrl}
// @downloadURL ${updateUrl}
` +
    end +
    body,
);
