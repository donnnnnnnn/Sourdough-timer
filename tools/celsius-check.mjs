/**
 * celsius-check.mjs — evidence for the °C dial granularity (R6).
 *
 * Switches the kitchen-temp dial to °C, then drags it one detent at a time
 * across the arc and records the displayed value at each step. Every detent
 * should change the reading; with whole-°C rounding, 14 of 32 did not.
 *
 * Usage:
 *   npx expo export --platform web && npx serve dist -l 8787 &
 *   CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome \
 *     OUT_DIR=./web-shots node tools/celsius-check.mjs
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const BASE = process.env.BASE_URL ?? 'http://localhost:8787';
const OUT = process.env.OUT_DIR ?? './web-shots';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  colorScheme: 'dark',
});
const page = await ctx.newPage();
await page.goto(BASE + '/', { waitUntil: 'networkidle' });
await page.waitForTimeout(2200);

await page.getByText('°C', { exact: true }).first().click();
await page.waitForTimeout(600);

// The dial is a 232×136 half-arc (see components/ui/Dial.tsx: CY=120, R=92);
// sweep the pointer around it in small angular steps, reading the big number
// after each move. Find it by its accessibility label, not by tag order.
const dial = await page.getByLabel('Kitchen temperature').first().boundingBox();
if (!dial) throw new Error('dial not found');
const scale = dial.height / 136;
const CX = dial.x + dial.width / 2;
const CY = dial.y + 120 * scale;
const R = 92 * scale;

const seen = [];
await page.mouse.move(CX - R, CY);
await page.mouse.down();
for (let i = 0; i <= 60; i++) {
  const a = Math.PI - (i / 60) * Math.PI;
  await page.mouse.move(CX + R * Math.cos(a), CY - R * Math.sin(a));
  const text = await page.locator('text=/^\\d+(\\.\\d)?°$/').first().innerText();
  if (seen[seen.length - 1] !== text) seen.push(text);
}
await page.mouse.up();

console.log(`distinct readings across the arc: ${seen.length}`);
console.log(seen.join('  '));
const halves = seen.filter((s) => s.includes('.')).length;
console.log(`of which half-degrees: ${halves}`);

// Park it mid-arc for a screenshot showing a half-degree reading.
await page.mouse.move(CX + R * Math.cos(Math.PI * 0.62), CY - R * Math.sin(Math.PI * 0.62));
await page.mouse.down();
await page.mouse.up();
await page.waitForTimeout(500);
await page.screenshot({ path: `${OUT}/dial-celsius.png`, clip: { x: 0, y: 200, width: 390, height: 300 } });
console.log('shot dial-celsius');

await browser.close();
