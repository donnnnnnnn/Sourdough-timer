// node tools/scope-preview/probe.cjs <layers|draws|stills|run> [--bundle before|after] [--dpr 2] [--out dir]
// Raster probe for the scope scene. Serve dist/ on :8792 first (see README).
//   layers  per-layer cost at 10/50/100/130/160% of plan: software raster ms
//           (CanvasKit CPU surface, synchronous) and WebGL flush+finish ms
//   draws   per-draw-call software raster ms at one stage (--plan 1.0), grouped
//   stills  pixel diff Before vs After for the standard set of doughs;
//           --out DIR also writes before/after/diff PNGs
//   run     real requestAnimationFrame intervals, one phone on WebGL
// Headless Chromium has no GPU: "gl" numbers are SwiftShader. Compare runs
// against each other, not against 16.7 ms.
const { chromium } = require('playwright');
const fs = require('node:fs');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const mode = process.argv[2] || 'layers';
const STAGES = [0.1, 0.5, 1.0, 1.3, 1.6];
const STILLS = [
  ['typical-050', { plan: 0.5 }], ['typical-100', { plan: 1.0 }], ['typical-130', { plan: 1.3 }], ['typical-160', { plan: 1.6 }],
  ['protein-14.5', { plan: 1.0, dough: { proteinPct: 14.5 } }], ['hydration-90', { plan: 1.0, dough: { hydration: 0.9 } }],
  ['wholegrain-100', { plan: 1.0, dough: { wholeGrain: 1 } }], ['temp-88F', { plan: 1.0, tempF: 88 }],
];
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 1 });
  p.on('pageerror', e => console.log('[pageerror]', e.message));
  p.on('console', m => { if (m.type() !== 'log' && !m.text().includes('404')) console.log('[console]', m.text()); });
  await p.goto('http://localhost:8792/probe.html');
  await p.evaluate(() => window.ready);
  const bundle = arg('bundle', 'after'), dpr = Number(arg('dpr', 2)), bake = process.argv.includes('--bake'), tuning = JSON.parse(arg('tuning', '{}'));
  if (mode === 'layers') {
    for (const plan of process.argv.includes('--plan') ? [Number(arg('plan', 1))] : STAGES) {
      const r = await p.evaluate(cfg => window.Probe.layers(cfg), { plan, bundle, dpr, bake, tuning, ...JSON.parse(arg('cfg', '{}')) });
      const base = r.empty;
      console.log(`\n${Math.round(plan * 100)}% of plan (${bundle}, ${dpr}x)   software ms   webgl ms   of which Skia CPU (flush)`);
      for (const [k, v] of Object.entries(r)) {
        if (k === 'empty') continue;
        if (k === 'bake') { console.log(`  mask cache: ${v.status} after ${v.ticks} frames, ${v.totalMs.toFixed(0)} ms in all, worst frame ${v.worstTickMs.toFixed(1)} ms; ${v.size.masks} masks, ${(v.size.bytes / 1048576).toFixed(1)} MB`); continue; }
        const sub = k === 'recordJs' ? { sw: 0, gl: 0 } : base;
        console.log(`  ${k.padEnd(14)} ${(v.sw - sub.sw).toFixed(1).padStart(8)} ${(v.gl - sub.gl).toFixed(1).padStart(10)} ${k === 'recordJs' ? '' : (v.glFlush - sub.glFlush).toFixed(1).padStart(10)}`);
      }
    }
  } else if (mode === 'draws') {
    const plan = Number(arg('plan', 1));
    const extra = JSON.parse(arg('cfg', '{}'));
    const r = await p.evaluate(cfg => window.Probe.draws(cfg), { plan, bundle, dpr, bake, tuning, ...extra });
    const sum = k => r.rows.reduce((s, x) => s + x[k], 0);
    console.log(`${Math.round(plan * 100)}% of plan (${bundle}, ${dpr}x): ${r.draws} draws. Totals: software ${sum('sw').toFixed(1)} ms, webgl ${sum('gl').toFixed(1)} ms (Skia CPU ${sum('glFlush').toFixed(1)} ms)`);
    console.log(`Shaded area (bounding boxes): ${sum('area').toFixed(1)} screens`);
    console.log('   webgl  SkiaCPU  software  screens  pathdata  count  draw');
    for (const x of r.rows.slice(0, Number(arg('top', 30)))) console.log(`  ${x.gl.toFixed(1).padStart(6)} ${x.glFlush.toFixed(1).padStart(7)} ${x.sw.toFixed(1).padStart(8)} ${x.area.toFixed(2).padStart(8)} ${String(x.cmds || '').padStart(9)}   ×${String(x.n).padStart(3)}  ${x.label}`);
  } else if (mode === 'stills') {
    const out = arg('out', '');
    if (out) fs.mkdirSync(out, { recursive: true });
    console.log('Colour steps out of 255, Before vs After. "1x" averages each layout point (dpr × dpr pixels).');
    console.log('still             max   mean   pixels >1   pixels >8   max 1x   mean 1x');
    for (const [name, cfg] of STILLS.filter(x => !arg('only', '') || arg('only', '').split(',').includes(x[0]))) {
      const r = await p.evaluate(cfg => window.Probe.still(cfg), { ...cfg, dpr, bake, tuning, part: arg('part', ''), gl: process.argv.includes('--gl'), png: !!out });
      console.log(`${name.padEnd(16)} ${String(r.max).padStart(4)} ${r.mean.toFixed(3).padStart(6)} ${(100 * r.over1).toFixed(2).padStart(10)}% ${(100 * r.over8).toFixed(2).padStart(10)}% ${r.viewMax.toFixed(1).padStart(8)} ${r.viewMean.toFixed(3).padStart(9)}`);
      if (out) for (const k of ['before', 'after', 'diff']) fs.writeFileSync(`${out}/${name}-${k}.png`, Buffer.from(r[k], 'base64'));
    }
  } else if (mode === 'run') {
    for (const plan of STAGES) {
      const r = await p.evaluate(cfg => window.Probe.run(cfg), { plan, bundle, dpr, bake, tuning });
      console.log(`${String(Math.round(plan * 100)).padStart(3)}% plan (${bundle})  ${r.fps.toFixed(1)} fps  median gap ${r.median.toFixed(0)} ms  p95 ${r.p95.toFixed(0)} ms  worst ${r.worst.toFixed(0)} ms  js+flush ${r.work.toFixed(1)} ms`);
    }
  }
  await b.close();
})();
