/**
 * fold-label-check.mjs — evidence for the pad countdown's colour ramp (R4).
 *
 * The label should stop wearing honey while the next fold is still far off:
 * straw when distant, honey inside the last five minutes, ember once due.
 * Waiting out a real 30-minute fold interval isn't practical, so this seeds
 * the persisted store (localStorage on web) with a bulk already in progress
 * and its next fold at a chosen distance, then screenshots the pad.
 *
 * Usage:
 *   npx expo export --platform web && npx serve dist -l 8787 &
 *   CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome \
 *     OUT_DIR=./web-shots node tools/fold-label-check.mjs
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const BASE = process.env.BASE_URL ?? 'http://localhost:8787';
const OUT = process.env.OUT_DIR ?? './web-shots';
mkdirSync(OUT, { recursive: true });

/** Mirrors store/useBakeStore.ts — persist name 'bake-store', version 2. */
function seed(secondsUntilFold) {
  const now = Date.now();
  return JSON.stringify({
    version: 2,
    state: {
      bulkStartTimestamp: now - 40 * 60 * 1000, // 40 min into bulk
      autolyseStartTimestamp: null,
      autolyseDurationMinutes: 30,
      foldIntervalMinutes: 30,
      completedFolds: 1,
      foldTimestamps: [now - 10 * 60 * 1000],
      nextFoldDueTimestamp: now + secondsUntilFold * 1000,
      defaultFoldCount: 3,
      targetDurationMinutes: 240,
      doughTempF: 76,
      tempUnit: 'F',
      riseMarks: [],
      risePercent: 0,
      bakeLogs: [],
    },
  });
}

const stages = [
  { name: 'fold-label-1-distant', secs: 25 * 60, expect: 'straw — fold 25m out' },
  { name: 'fold-label-2-imminent', secs: 3 * 60, expect: 'honey — inside 5m' },
  { name: 'fold-label-3-due', secs: -20, expect: 'ember — due now' },
  { name: 'fold-label-4-late', secs: -7 * 60, expect: 'ember — 7m late' },
];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

for (const s of stages) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    colorScheme: 'dark',
  });
  // Seed before any app code runs, so the store hydrates straight into an
  // active bulk with the fold at the distance we want.
  await ctx.addInitScript(
    ([key, value]) => window.localStorage.setItem(key, value),
    ['bake-store', seed(s.secs)],
  );
  const page = await ctx.newPage();
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);

  const label = page.locator('text=/Next fold in|due now|due ·/').first();
  const text = await label.innerText().catch(() => '(not found)');
  // Crop to the pad so the label's colour is the obvious subject of the shot.
  const box = await label.boundingBox();
  const clip = box
    ? { x: 0, y: Math.max(0, box.y - 90), width: 390, height: 220 }
    : { x: 0, y: 240, width: 390, height: 260 };
  await page.screenshot({ path: `${OUT}/${s.name}.png`, clip });
  console.log(`${s.name.padEnd(24)} "${text}"  → expect ${s.expect}`);
  await ctx.close();
}

await browser.close();
