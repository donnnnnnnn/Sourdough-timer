// node tools/scope-preview/measure.cjs [url-params] — headless frame-cost check.
// e.g. 'cards=0' (default), 'only=after&cards=0&bake=1', '' for the whole page.
// Serve dist/ on :8792 first. Prints the page's own per-frame cost (ms to
// record + draw each scene) at several bulk stages. Headless Chromium draws
// in software here, so compare numbers against each other, not against 16.7 ms.
const { chromium } = require('playwright');
(async () => {
  const q = process.argv[2] ?? 'cards=0';
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  p.on('pageerror', e => console.log('[pageerror]', e.message));
  await p.goto('http://localhost:8792/index.html?' + q);
  await p.waitForFunction(() => document.getElementById('sa').style.display === 'none', null, { timeout: 120000 });
  for (const v of [10, 50, 100, 130, 160]) {
    await p.$eval('#prog', (el, v) => { el.value = v; el.dispatchEvent(new Event('input')); }, String(v));
    await p.waitForTimeout(Number(process.env.SETTLE_MS || 3500));
    const r = await p.evaluate(() => window.__perf);
    console.log(`${String(v).padStart(3)}% plan  before ${r.before.toFixed(1)} ms  after ${r.after.toFixed(1)} ms  (${r.fps} fps, ${r.software ? 'software' : 'gpu'}${r.bake && r.bake !== 'off' ? ', cached layers ' + r.bake : ''})`);
  }
  await b.close();
})();
