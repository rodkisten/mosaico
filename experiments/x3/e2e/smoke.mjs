import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const bundle = await readFile(new URL('../x3.user.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ headless: true });
try {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    const context = await browser.newContext({ viewport, serviceWorkers: 'block', reducedMotion: 'reduce' });
    try {
      // All requests are intercepted. No real account or external mutations.
      await context.route('**/*', async (route) => {
        if (route.request().isNavigationRequest() && route.request().url() === 'https://x.com/home') {
          await route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head></head><body><main></main></body></html>' });
        } else {
          await route.abort();
        }
      });
      await context.addInitScript(() => {
        const original = Element.prototype.attachShadow;
        Element.prototype.attachShadow = function (options) {
          return original.call(this, this.id === 'x3-root' ? { ...options, mode: 'open' } : options);
        };
      });
      await context.addInitScript({ content: bundle });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', () => errors.push('pageerror'));
      await page.goto('https://x.com/home');
      const launch = page.getByRole('button', { name: 'X3 settings' });
      await launch.waitFor({ timeout: 15000 });
      await launch.click();
      await page.getByRole('dialog').waitFor();
      await page.getByRole('tab', { name: 'Debug' }).click();
      assert.equal(
        await page.getByRole('dialog').isVisible(),
        true,
        'Debug tab must not dismiss dialog',
      );
      await page.getByRole('tab', { name: 'Ajustes' }).click();
      const toggle = page.getByRole('switch', { name: /Remove Grok/ });
      const initial = await toggle.isChecked();
      await toggle.click();
      assert.equal(await toggle.isChecked(), !initial);
      await page.getByRole('button', { name: 'Close', exact: true }).click();
      assert.equal(await page.getByRole('dialog').isVisible(), false);
      assert.deepEqual(errors, []);
      console.log(JSON.stringify({ viewport, status: 'passed', checks: ['mount', 'dialog', 'tabs', 'toggle', 'close', 'page-errors'] }));
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
