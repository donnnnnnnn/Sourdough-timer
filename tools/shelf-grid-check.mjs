/**
 * shelf-grid-check.mjs — evidence for the responsive loaf grid (R8).
 *
 * Seeds the persisted store with a shelf full of bakes, then screenshots it at
 * a phone width and a couple of tablet widths (app.json sets supportsTablet,
 * so someone will see these) and reports how many cards land on the first row.
 *
 * Usage:
 *   npx expo export --platform web && npx serve dist -l 8787 &
 *   CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome \
 *     OUT_DIR=./web-shots node tools/shelf-grid-check.mjs
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const BASE = process.env.BASE_URL ?? 'http://localhost:8787';
const OUT = process.env.OUT_DIR ?? './web-shots';
mkdirSync(OUT, { recursive: true });

const DIAGNOSES = ['properly_fermented', 'under_fermented', 'over_fermented'];

/** Mirrors store/useBakeStore.ts — persist name 'bake-store', version 2. */
function seed(count) {
  const now = Date.now();
  const bakeLogs = Array.from({ length: count }, (_, i) => ({
    id: `seed-${i}`,
    timestamp: now - (i + 1) * 86400000,
    bulkDurationMinutes: 210 + (i % 5) * 20,
    foldCount: 2 + (i % 3),
    doughTempF: 74 + (i % 5),
    risePercent: 50 + (i % 4) * 8,
    foldTimestamps: [],
    diagnosis: DIAGNOSES[i % DIAGNOSES.length],
  }));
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
      bakeLogs,
    },
  });
}

const sizes = [
  { name: 'shelf-grid-phone', width: 390, height: 844 },
  { name: 'shelf-grid-tablet', width: 820, height: 1180 },
  { name: 'shelf-grid-tablet-wide', width: 1024, height: 800 },
];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

for (const s of sizes) {
  const ctx = await browser.newContext({
    viewport: { width: s.width, height: s.height },
    deviceScaleFactor: 1,
    colorScheme: 'dark',
  });
  await ctx.addInitScript(
    ([key, value]) => window.localStorage.setItem(key, value),
    ['bake-store', seed(9)],
  );
  const page = await ctx.newPage();
  await page.goto(BASE + '/log', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2200);

  // Count cards sharing the topmost row -> the effective column count.
  const cards = page.getByLabel(/^Bake from /);
  const boxes = await cards.evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { top: Math.round(r.top), width: Math.round(r.width) };
    }),
  );
  const firstTop = Math.min(...boxes.map((b) => b.top));
  const cols = boxes.filter((b) => Math.abs(b.top - firstTop) < 4).length;
  const w = boxes.length ? boxes[0].width : 0;
  console.log(`${s.name.padEnd(24)} ${String(s.width).padStart(4)}pt window → ${cols} columns, ${w}px cards`);

  await page.screenshot({ path: `${OUT}/${s.name}.png` });
  await ctx.close();
}

await browser.close();
