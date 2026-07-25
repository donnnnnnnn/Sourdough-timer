/**
 * Measure the tallest scrolling container on each screen of the exported web
 * build — the compaction metric tracked in docs/DESIGN-REFINEMENT-HANDOFF.md.
 *
 * Usage:
 *   npx expo export --platform web
 *   npx serve dist -l 8787 &
 *   CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome \
 *     node tools/measure-web.mjs
 *
 * Prints px and "screens" (px / viewport height) for idle, active, and Shelf.
 */
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:8787';
const VW = 390;
const VH = 844;

const measure = () =>
  [...document.querySelectorAll('div')]
    .filter((d) => d.scrollHeight > d.clientHeight + 40)
    .sort((a, b) => b.scrollHeight - a.scrollHeight)[0]?.scrollHeight ?? 0;

const executablePath = process.env.CHROMIUM_PATH ?? undefined;
const browser = await chromium.launch(executablePath ? { executablePath } : {});
const ctx = await browser.newContext({
  viewport: { width: VW, height: VH },
  deviceScaleFactor: 2,
  colorScheme: 'dark',
});
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log(`[pageerror] ${e.message.slice(0, 200)}`));

const report = (name, px) =>
  console.log(`${name.padEnd(14)} ${String(px).padStart(5)}px  ${(px / VH).toFixed(2)} screens`);

await page.goto(BASE + '/', { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);
report('timer-idle', await page.evaluate(measure));

try {
  await page.getByText('Start Bulk', { exact: true }).first().click({ timeout: 4000 });
  await page.waitForTimeout(2500);
  report('timer-active', await page.evaluate(measure));
} catch (e) {
  console.log('active measure skipped:', e.message.slice(0, 120));
}

await page.goto(BASE + '/log', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
report('shelf', await page.evaluate(measure));

await browser.close();
