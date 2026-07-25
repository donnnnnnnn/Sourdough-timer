/**
 * motion-check.mjs — prove that Reduce Motion actually stops the motion.
 *
 * A screenshot can show what a screen looks like; it can't show that nothing
 * is moving. So this grabs two frames ~1.2s apart on the same screen and
 * reports how many pixels changed between them:
 *
 *   - with `prefers-reduced-motion: no-preference`, the ambient loops (bubbles,
 *     breathing dots, the drifting scene) should churn a visible share of the
 *     screen
 *   - with `reduce`, the only thing allowed to change is content that is
 *     genuinely information — the running clock's digits
 *
 * Usage:
 *   npx expo export --platform web
 *   npx serve dist -l 8787 &
 *   CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome \
 *     node tools/motion-check.mjs
 */
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

const BASE = process.env.BASE_URL ?? 'http://localhost:8787';
const GAP_MS = 1200;

/** Share of pixels differing by more than a trivial amount between two PNGs. */
function diffFraction(aBuf, bBuf) {
  const a = PNG.sync.read(aBuf);
  const b = PNG.sync.read(bBuf);
  if (a.width !== b.width || a.height !== b.height) throw new Error('size mismatch');
  let changed = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const d =
      Math.abs(a.data[i] - b.data[i]) +
      Math.abs(a.data[i + 1] - b.data[i + 1]) +
      Math.abs(a.data[i + 2] - b.data[i + 2]);
    if (d > 12) changed++;
  }
  return changed / (a.width * a.height);
}

const executablePath = process.env.CHROMIUM_PATH ?? undefined;
const browser = await chromium.launch(executablePath ? { executablePath } : {});

async function run(reducedMotion) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    colorScheme: 'dark',
    reducedMotion,
  });
  const page = await ctx.newPage();
  const out = {};

  // Idle screen: the Start halo breathes and the scene drifts.
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  const idleA = await page.screenshot();
  await page.waitForTimeout(GAP_MS);
  out.idle = diffFraction(idleA, await page.screenshot());

  // Active bulk: scene + breathing dots + the (informational) clock.
  try {
    await page.getByText('Start Bulk', { exact: true }).first().click({ timeout: 4000 });
    await page.waitForTimeout(3000);
    const activeA = await page.screenshot();
    await page.waitForTimeout(GAP_MS);
    out.active = diffFraction(activeA, await page.screenshot());
  } catch (e) {
    console.log('active check skipped:', e.message.slice(0, 120));
  }

  // Shelf empty state: the EmptyShelf bubble drifts.
  await page.goto(BASE + '/log', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  const shelfA = await page.screenshot();
  await page.waitForTimeout(GAP_MS);
  out.shelf = diffFraction(shelfA, await page.screenshot());

  await ctx.close();
  return out;
}

const normal = await run('no-preference');
const reduced = await run('reduce');
await browser.close();

const pct = (v) => (v === undefined ? '   n/a' : `${(v * 100).toFixed(2)}%`.padStart(7));
console.log('screen        normal   reduced');
for (const key of ['idle', 'active', 'shelf']) {
  console.log(`${key.padEnd(12)} ${pct(normal[key])}  ${pct(reduced[key])}`);
}
