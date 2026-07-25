/**
 * bake-again-check.mjs — evidence for "Bake it again" (R7).
 *
 * Seeds a shelf whose most recent bake used a plan different from the stored
 * default, opens that bake, presses "Bake it again", and reads the plan fields
 * on the Bake screen. They should show the past bake's numbers — which is the
 * part that could silently fail, since those fields are local state seeded
 * from the store only when the screen mounts.
 *
 * Usage:
 *   npx expo export --platform web && npx serve dist -l 8787 &
 *   CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome \
 *     OUT_DIR=./web-shots node tools/bake-again-check.mjs
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const BASE = process.env.BASE_URL ?? 'http://localhost:8787';
const OUT = process.env.OUT_DIR ?? './web-shots';
mkdirSync(OUT, { recursive: true });

// Stored default is a 4h / 3-fold plan; the logged bake was 5h30m / 6 folds.
const PAST = { bulkDurationMinutes: 330, foldCount: 6 };

function seed() {
  const now = Date.now();
  return JSON.stringify({
    version: 2,
    state: {
      bulkStartTimestamp: null,
      autolyseStartTimestamp: null,
      autolyseDurationMinutes: 30,
      foldIntervalMinutes: 30,
      completedFolds: 0,
      foldTimestamps: [],
      nextFoldDueTimestamp: null,
      defaultFoldCount: 3,
      targetDurationMinutes: 240,
      doughTempF: 76,
      tempUnit: 'F',
      riseMarks: [],
      risePercent: 0,
      bakeLogs: [
        {
          id: 'seed-0',
          timestamp: now - 86400000,
          ...PAST,
          doughTempF: 72,
          risePercent: 60,
          foldTimestamps: [],
          diagnosis: 'properly_fermented',
        },
      ],
    },
  });
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  colorScheme: 'dark',
});
await ctx.addInitScript(([k, v]) => window.localStorage.setItem(k, v), ['bake-store', seed()]);
const page = await ctx.newPage();

// Land on the Bake tab first, so the plan screen has already mounted with the
// stored defaults — this is exactly the staleness the focus re-seed fixes.
await page.goto(BASE + '/', { waitUntil: 'networkidle' });
await page.waitForTimeout(2200);
const readPlan = async () => ({
  bulk: await page.locator('text=/^\\d+h( \\d+m)?$/').first().innerText(),
  folds: await page.getByText('Planned folds').locator('..').innerText(),
});
console.log('before — expected bulk:', (await readPlan()).bulk, '(stored default 4h)');

await page.getByText('Shelf', { exact: true }).first().click();
await page.waitForTimeout(1500);
await page.getByLabel(/^Bake from /).first().click();
await page.waitForTimeout(900);
await page.screenshot({ path: `${OUT}/bake-again-sheet.png` });

await page.getByText('Bake it again', { exact: true }).first().click();
await page.waitForTimeout(2000);
await page.screenshot({ path: `${OUT}/bake-again-plan.png` });

const after = await readPlan();
const wantBulk = `${Math.floor(PAST.bulkDurationMinutes / 60)}h ${PAST.bulkDurationMinutes % 60}m`;
console.log(`after  — expected bulk: ${after.bulk} (want ${wantBulk})`);
console.log(`after  — planned folds row: ${after.folds.replace(/\n/g, ' ')} (want ${PAST.foldCount})`);

await browser.close();
