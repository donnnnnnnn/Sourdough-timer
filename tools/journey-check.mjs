/**
 * journey-check.mjs — evidence for the Journey card refinements (R5).
 *
 * Seeds a bulk with several folds already recorded and screenshots the
 * milestone timeline collapsed, then expanded. Also renders at 320pt (iPhone
 * SE) to check the header — phase label plus "lands ~" chip — for truncation.
 *
 * Usage:
 *   npx expo export --platform web && npx serve dist -l 8787 &
 *   CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome \
 *     OUT_DIR=./web-shots node tools/journey-check.mjs
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const BASE = process.env.BASE_URL ?? 'http://localhost:8787';
const OUT = process.env.OUT_DIR ?? './web-shots';
mkdirSync(OUT, { recursive: true });

/** Mirrors store/useBakeStore.ts — persist name 'bake-store', version 2. */
function seed({ folds, plannedFolds }) {
  const now = Date.now();
  const start = now - 150 * 60 * 1000;
  return JSON.stringify({
    version: 2,
    state: {
      bulkStartTimestamp: start,
      autolyseStartTimestamp: null,
      autolyseDurationMinutes: 30,
      foldIntervalMinutes: 30,
      completedFolds: folds,
      foldTimestamps: Array.from({ length: folds }, (_, i) => start + (i + 1) * 30 * 60 * 1000),
      nextFoldDueTimestamp: start + (folds + 1) * 30 * 60 * 1000,
      defaultFoldCount: plannedFolds,
      targetDurationMinutes: 300,
      doughTempF: 76,
      tempUnit: 'F',
      riseMarks: [],
      risePercent: 0,
      bakeLogs: [],
    },
  });
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

async function open(width, state) {
  const ctx = await browser.newContext({
    viewport: { width, height: 900 },
    deviceScaleFactor: 2,
    colorScheme: 'dark',
  });
  await ctx.addInitScript(([k, v]) => window.localStorage.setItem(k, v), ['bake-store', seed(state)]);
  const page = await ctx.newPage();
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2400);
  // The Journey card sits below the hero digits and the fold pad.
  await page.mouse.move(width / 2, 500);
  await page.mouse.wheel(0, 420);
  await page.waitForTimeout(900);
  return { ctx, page };
}

// 8 planned folds, 4 recorded — the case that used to be a wall of rows.
{
  const { ctx, page } = await open(390, { folds: 4, plannedFolds: 8 });
  await page.screenshot({ path: `${OUT}/journey-collapsed.png` });
  const summary = page.getByText(/^Folds 1–4$/).first();
  console.log('collapsed summary row present:', await summary.isVisible().catch(() => false));
  await summary.click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/journey-expanded.png` });
  console.log('expanded shows Fold 1 row:', await page.getByText(/^Fold 1$/).first().isVisible().catch(() => false));
  await ctx.close();
}

// The planned-bulk ruler should put itself away a few seconds after the last
// detent, instead of staying open for the rest of the bake.
{
  const { ctx, page } = await open(390, { folds: 1, plannedFolds: 3 });
  await page.getByText(/lands ~/).first().click();
  await page.waitForTimeout(500);
  const ruler = page.getByLabel('Planned bulk length').first();
  console.log('ruler opens on chip tap:', await ruler.isVisible().catch(() => false));

  // Nudge one detent, then watch it close on its own.
  const box = await ruler.boundingBox();
  await page.mouse.move(box.x + box.width * 0.45, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height / 2);
  await page.mouse.up();
  await page.waitForTimeout(1500);
  console.log('still open 1.5s after change:', await ruler.isVisible().catch(() => false));
  await page.waitForTimeout(2800);
  console.log('closed 4.3s after change:   ', !(await ruler.isVisible().catch(() => false)));
  await ctx.close();
}

// The header is the tightest row in the card. At 320pt (iPhone SE) the phase
// label used to truncate; assert it now renders whole at both widths. A
// single-line element is truncated exactly when its content overflows its box.
for (const width of [320, 390]) {
  const { ctx, page } = await open(width, { folds: 1, plannedFolds: 3 });
  await page.screenshot({ path: `${OUT}/journey-header-${width}.png` });
  // Phase titles from components/FermentationScene.tsx. Match their source
  // casing — the uppercase look is CSS text-transform, so getByText (which
  // reads textContent) still sees "The Bloom", while innerText reports the
  // rendered "THE BLOOM". The "N/5 · " prefix is optional: dropping it on
  // narrow screens is exactly what's under test.
  const label = page
    .getByText(/^(\d\/5 · )?(Levain In|First Rise|The Bloom|The Sweet Spot|The Knife's Edge)$/)
    .first();
  const m = await label.evaluate((e) => ({
    text: e.innerText,
    clipped: e.scrollWidth > e.clientWidth + 1,
  }));
  console.log(`${width}pt header: "${m.text}" — truncated: ${m.clipped}`);
  await ctx.close();
}

await browser.close();
