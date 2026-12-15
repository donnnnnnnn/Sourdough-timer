// node tools/scope-check.cjs [--write] [--sweep]
// Record the app's actual slow and fast pictures in CanvasKit, then replay on
// black at 2x. Counts are primitive draws for both passes, excluding cards.
// No emulator, Metro, app launch, or alternate copy of the drawing code.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const init = require('canvaskit-wasm');

const W = 390, H = 844;
const budget85 = 292;
const dir = 'docs/animation-ideas/scope';
const write = process.argv.includes('--write');

// Expose recording helpers to this local check without shipping
// test hooks in the scene. React and the native view are never mounted.
function load(file, deps = {}, extra = '') {
  const source = fs.readFileSync(file, 'utf8') + extra;
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: {
      jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021,
    },
  });
  const exports = {};
  Function('require', 'exports', outputText)(name => deps[name] ?? {}, exports);
  return exports;
}

async function run() {
  const C = await init();
  let draws = 0;
  const createPicture = draw => {
    const recorder = new C.PictureRecorder();
    const c = recorder.beginRecording(C.LTRBRect(0, 0, W, H));
    draw({
      save: () => c.save(),
      restore: () => c.restore(),
      translate: (x, y) => c.translate(x, y),
      scale: (x, y) => c.scale(x, y),
      rotate: a => c.rotate(a, 0, 0),
      drawPicture: pic => c.drawPicture(pic),
      drawCircle: (...args) => { draws++; c.drawCircle(...args); },
      drawLine: (...args) => { draws++; c.drawLine(...args); },
      drawColor: (...args) => { draws++; c.drawColor(...args); },
      drawPath: (path, paint) => {
        draws++;
        // Original scene uses mutable SkPath, scope uses detached paths.
        if (!path.snapshot) return c.drawPath(path, paint);
        const copy = path.snapshot();
        c.drawPath(copy, paint);
        copy.delete();
      },
    });
    assert.equal(c.getSaveCount(), 1);
    const pic = recorder.finishRecordingAsPicture();
    recorder.delete();
    return pic;
  };
  const builder = { Make: () => new C.PathBuilder() };
  const deps = {
    'react-native': { Platform: { OS: 'android' } },
    '@shopify/react-native-skia': {
      ...C, createPicture, vec: (x, y) => [x, y],
      Skia: {
        Paint: () => new C.Paint(), MaskFilter: C.MaskFilter, Shader: C.Shader,
        Path: builder, PathBuilder: builder,
      },
    },
  };
  const flags = load('components/perfFlags.ts', deps);
  const dough = load('model/doughState.ts', deps);
  const scope = load('components/scopeScene.ts', deps);
  Object.assign(deps, { './perfFlags': flags, '../model/doughState': dough, './scopeScene': scope });
  const scene = load('components/SkiaFermentationScene.tsx', deps,
    '\nexport { buildLayout, makeSlowPicCache, recordScenePicture, drawSlowOrganisms, drawFastOrganisms };');
  assert.equal(flags.getPerfFlags().scope, false);
  const specimen = { scope: scope.buildScope(W, H) };

  function render(progress, time, enabled) {
    flags.setPerfFlags({ scope: enabled });
    const st = Object.freeze(dough.computeDoughState(progress, dough.DEFAULT_INPUTS, []));
    const layout = enabled ? specimen : scene.buildLayout(st, W, H);
    const cache = scene.makeSlowPicCache();
    draws = 0;
    const pic = scene.recordScenePicture({ st, layout, W, H, progress, dim: 1 }, time, cache);
    const surface = C.MakeSurface(2 * W, 2 * H);
    const c = surface.getCanvas();
    c.clear(C.BLACK);
    c.scale(2, 2);
    c.drawPicture(pic);
    surface.flush();
    const image = surface.makeImageSnapshot();
    const bytes = Buffer.from(image.encodeToBytes());
    image.delete();
    surface.dispose();
    pic.delete();
    cache.pic.delete();
    return { draws, bytes };
  }

  if (write) fs.mkdirSync(dir, { recursive: true });
  for (const p of [0.06, 0.40, 0.85, 0.97]) {
    let previous;
    for (const t of p === 0.85 ? [0, 0.5, 1] : [0]) {
      const original = render(p, t, false);
      const sample = render(p, t, true);
      const id = String(Math.round(p * 100)).padStart(3, '0');
      const file = dir + '/p' + id + '-t' + t + '.png';
      console.log(file, 'original', original.draws, 'scope', sample.draws);
      if (p === 0.85) assert(sample.draws <= Math.min(original.draws, budget85));
      if (previous) assert(!sample.bytes.equals(previous), 'motion sample is frozen');
      previous = sample.bytes;
      if (write) fs.writeFileSync(file, sample.bytes);
      else assert(sample.bytes.equals(fs.readFileSync(file)), 'stale still ' + file);
    }
  }

  // Count both complete passes across a minute of motion without rasterizing
  // thousands of PNGs. The scope chip leaves all original chip settings alone.
  if (!process.argv.includes('--sweep')) return;
  const noop = () => {};
  const count = () => { draws++; };
  const counter = {
    save: noop, restore: noop, rotate: noop, translate: noop, scale: noop,
    drawCircle: count, drawLine: count, drawPath: count, drawColor: count,
  };
  function countScope(st, t) {
    draws = 0;
    scope.drawScopeSlow(counter, specimen.scope, st, t);
    scope.drawScopeFast(counter, specimen.scope, st, t, 1);
    return draws;
  }
  for (const p of [0.85, 0.97]) {
    const st = Object.freeze(dough.computeDoughState(p, dough.DEFAULT_INPUTS, []));
    const original = scene.buildLayout(st, W, H);
    const before = [], after = [];
    for (let frame = 0; frame < 1800; frame++) {
      const t = frame / 30;
      draws = 0;
      scene.drawSlowOrganisms(counter, st, original, W, H, t, 1);
      scene.drawFastOrganisms(counter, st, original, W, H, t, 1);
      before.push(draws);
      after.push(countScope(st, t));
      if (p === 0.85) assert(after[frame] <= Math.min(budget85, before[frame]), 'over budget at ' + t);
    }
    console.log(p, 'original', Math.min(...before), Math.max(...before),
      'scope', Math.min(...after), Math.max(...after));
  }
  // Warm and whole-grain recipes can expose more pockets at the same
  // progress. Also exercise a cooler bake with more intact sheets.
  for (const recipe of [
    { tempF: 90, hydration: 0.87 },
    { wholeGrain: 1, hydration: 0.90, flourStrength: 1 },
    { tempF: 65, hydration: 0.87 },
  ]) {
    const st = Object.freeze(dough.computeDoughState(0.85, { ...dough.DEFAULT_INPUTS, ...recipe }, []));
    let peak = 0;
    for (let frame = 0; frame < 1800; frame++) peak = Math.max(peak, countScope(st, frame / 30));
    console.log('85% peak', peak, recipe);
    assert(peak <= budget85, 'over budget for ' + JSON.stringify(recipe));
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
