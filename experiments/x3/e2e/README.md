# X3 bundle smoke test

Run from experiments/x3 with Playwright and its Chromium browser installed. Execute `node e2e/smoke.mjs` after building the userscript. The test uses an isolated synthetic X origin, blocks external requests, and opens only the X3 shadow root for inspection. It exercises mobile and desktop viewports without accessing a real account. This is a smoke test, not live X compatibility certification or userscript-manager sandbox emulation.
