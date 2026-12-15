// node tools/scope-check.cjs [--write] [--sweep]
// Record the app's actual slow and fast pictures in CanvasKit, then replay on
// black at 2x. Counts are primitive draws for both passes, excluding cards.
// No emulator, Metro, app launch, or alternate copy of the drawing code.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const init = require('canvaskit-wasm');

const W = 390, H = 844;
const budget = 292;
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

const maskWidth = W * 4, maskHeight = H * 4;
function coveragePixels(C, canvas) {
  const pixels = canvas.readPixels(0, 0, {
    width: maskWidth, height: maskHeight, colorType: C.ColorType.RGBA_8888,
    alphaType: C.AlphaType.Premul, colorSpace: C.ColorSpace.SRGB,
  });
  assert.equal(pixels.length, maskWidth * maskHeight * 4);
  return pixels;
}

// Combine every sampled pose. Force each patch to both extremes
// independently of the specimen clock, including axis sway.
function checkExtremes(C, scope, specimen, progress, bodies) {
  const { groups, amplitude, rate } = specimen.foam;
  assert(amplitude >= 0.04 && amplitude <= 0.06);
  assert(2 * Math.PI / rate >= 4 && 2 * Math.PI / rate <= 7);
  const surface = C.MakeSurface(maskWidth, maskHeight), canvas = surface.getCanvas();
  const paint = new C.Paint();
  paint.setAntiAlias(true);
  const distance = new Uint8Array(maskWidth * maskHeight).fill(255);
  canvas.scale(4, 4);

  for (const g of groups) {
    canvas.clear(C.TRANSPARENT);
    for (const pulse of [-1, 0, 1]) {
      for (const tilt of [-1, -0.5, 0, 0.5, 1]) {
        scope.breathe(g, amplitude, pulse, tilt);
        scope.stretch(canvas, g);
        canvas.drawPath(g.cells, paint);
        canvas.restore();
      }
    }
    const gas = coveragePixels(C, canvas);
    for (let i = 0; i < distance.length; i++) {
      if (!gas[4 * i + 3]) continue;
      if (!distance[i]) assert.fail('wall lost between patches at ' + progress);
      distance[i] = 0;
    }
  }

  // Two passes give the Chebyshev distance to the nearest gas pixel.
  // This underestimates diagonal gaps. Deduct a pixel for the two edges.
  let nearest = 255;
  for (const step of [1, -1]) {
    const row = step * maskWidth;
    for (let j = step > 0 ? 0 : distance.length - 1; j >= 0 && j < distance.length; j += step) {
      const col = j % maskWidth, prev = j - row;
      let d = distance[j];
      if (col !== (step > 0 ? 0 : maskWidth - 1)) d = Math.min(d, 1 + distance[j - step]);
      if (prev >= 0 && prev < distance.length) {
        d = Math.min(d, 1 + distance[prev]);
        if (col > 0) d = Math.min(d, 1 + distance[prev - 1]);
        if (col < maskWidth - 1) d = Math.min(d, 1 + distance[prev + 1]);
      }
      distance[j] = d;
      if (bodies[4 * j + 3]) nearest = Math.min(nearest, d);
    }
  }
  const margin = (nearest - 1) / 4;
  console.log(progress, 'peak', (100 * amplitude).toFixed(2) + '%', 'period',
    (2 * Math.PI / rate).toFixed(2), 's, clearance >=', margin, 'pt');
  assert(nearest < 255 && margin > 0, 'invalid specimen clearance at ' + progress);
  paint.delete();
  surface.dispose();
}

// Check the actual draw transforms, including jitter, buds and swimming.
// Undo the common stage transform to sample in the gas path's coordinates.
function checkPlacement(C, scope, field, dough) {
  const surface = C.MakeSurface(W, H), c = surface.getCanvas(), M = C.Matrix;
  const coverage = C.MakeSurface(maskWidth, maskHeight), mask = coverage.getCanvas();
  const paint = new C.Paint();
  paint.setAntiAlias(true);
  mask.scale(4, 4);
  let inverse, groups, checks = 0;
  const transforms = new Map();
  const probe = {
    save: () => c.save(), restore: () => c.restore(),
    rotate: a => c.rotate(a, 0, 0), scale: (x, y) => c.scale(x, y),
    translate(x, y) {
      c.translate(x, y);
      if (c.getSaveCount() === 2) inverse = M.invert(c.getTotalMatrix());
    },
    drawPath(path) {
      // Capture each gas fill in stage space, including its local stretch.
      if (groups.some(g => g.cells === path)) {
        transforms.set(path, M.invert(M.multiply(inverse, c.getTotalMatrix())));
      }
    },
    drawCircle(x, y, radius) {
      // The 154, 180 and 220 discs include optical halos. Probe the body
      // at radius 100 for starch and yeast, or the capsule for a rod.
      if (radius !== 154 && radius !== 180 && radius !== 220) return;
      const points = [0, 0];
      for (let k = 0; k < 16; k++) {
        const dx = Math.cos(k * Math.PI / 8), dy = Math.sin(k * Math.PI / 8);
        if (radius === 220) points.push(30 * dx + 70 * Math.sign(dx), 89 * dy);
        else points.push(100 * dx, 100 * dy);
      }
      const body = M.multiply(inverse, c.getTotalMatrix());
      mask.save();
      mask.concat(body);
      if (radius === 220) mask.drawPath(field.optics.capsule, paint);
      else mask.drawCircle(0, 0, 100, paint);
      mask.restore();
      for (const { cells } of groups) {
        const matrix = M.multiply(transforms.get(cells), body);
        const mapped = M.mapPoints(matrix, points.slice());
        for (let j = 0; j < points.length; j += 2) {
          if (cells.contains(mapped[j], mapped[j + 1])) {
            assert.fail('gas overlaps body at ' + mapped.slice(0, 2));
          }
        }
      }
      checks++;
    },
  };
  for (const group of field.lattice.groups) {
    for (const i of group.indices) {
      const { mate } = field.lattice.cells[i];
      assert(mate < 0 || group.indices.includes(mate), 'tear spans patches');
    }
  }
  for (const progress of [0.4, 0.55, 0.7, 0.85, 0.97]) {
    mask.clear(C.TRANSPARENT);
    const st = dough.computeDoughState(progress, dough.DEFAULT_INPUTS, []);
    const specimen = scope.layoutScope(field, st);
    groups = specimen.foam.groups;
    transforms.clear();
    let initial;
    for (let frame = 0; frame < 480; frame++) {
      scope.drawScopeSlow(probe, specimen, st, frame / 5);
      scope.drawScopeFast(probe, specimen, st, frame / 5, 1);
      if (!frame) initial = [...transforms.values()];
      if (frame === 10) {
        const moved = [...transforms.values()];
        assert.equal(moved.length, groups.length);
        for (let i = 0; i < moved.length; i++) {
          assert.notDeepEqual(moved[i], initial[i], 'frozen wall');
          assert.notDeepEqual(moved[i], moved[(i + 1) % moved.length], 'lockstep walls');
        }
      }
    }
    checkExtremes(C, scope, specimen, progress, coveragePixels(C, mask));
  }
  paint.delete();
  coverage.dispose();
  surface.dispose();
  assert(checks > 0);
  console.log('Checked specimen placement on', checks, 'draws');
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
  deps['./scopeFoam'] = load('components/scopeFoam.ts', deps);
  const scope = load('components/scopeScene.ts', deps, '\nexport { breathe, stretch };');
  Object.assign(deps, { './perfFlags': flags, '../model/doughState': dough, './scopeScene': scope });
  const scene = load('components/SkiaFermentationScene.tsx', deps,
    '\nexport { buildLayout, makeSlowPicCache, recordScenePicture, drawSlowOrganisms, drawFastOrganisms };');
  assert.equal(flags.getPerfFlags().scope, false);
  const field = scope.buildScope(W, H);

  function render(progress, time, enabled) {
    flags.setPerfFlags({ scope: enabled });
    const st = Object.freeze(dough.computeDoughState(progress, dough.DEFAULT_INPUTS, []));
    const layout = enabled ? { scope: scope.layoutScope(field, st) } : scene.buildLayout(st, W, H);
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
      if (t === 0 && (p === 0.85 || p === 0.97)) {
        const baseline = p === 0.85 ? 254 : 270;
        assert(Math.abs(sample.draws - baseline) <= baseline * 0.1, 'review 3 draw budget');
      }
      if (p === 0.85) assert(sample.draws <= Math.min(original.draws, budget));
      if (previous) assert(!sample.bytes.equals(previous), 'motion sample is frozen');
      previous = sample.bytes;
      if (write) fs.writeFileSync(file, sample.bytes);
      else assert(sample.bytes.equals(fs.readFileSync(file)), 'stale still ' + file);
    }
  }

  // Count both complete passes across a minute of motion without rasterizing
  // thousands of PNGs. The scope chip leaves all original chip settings alone.
  if (!process.argv.includes('--sweep')) return;
  checkPlacement(C, scope, field, dough);

  // Scrub every half-percent both ways. Each original site stays in gas,
  // and contours can disappear only in four reversible pairwise merges.
  const samples = [];
  let previousCount = field.lattice.cells.length;
  for (let i = 0; i <= 400; i++) {
    const step = Math.min(i, 400 - i);
    const st = dough.computeDoughState(step / 200, dough.DEFAULT_INPUTS, []);
    const { groups } = scope.layoutScope(field, st).foam;
    const cmds = groups.map(g => g.cells.toCmds());
    assert(cmds.every(path => path.every(Number.isFinite)));
    for (const { x, y } of field.lattice.cells) {
      assert(groups.some(g => g.cells.contains(x, y)), 'lost site at ' + step);
    }
    if (i <= 200) {
      const count = groups.reduce((n, g) => n + g.cells.toSVGString().split('M').length - 1, 0);
      assert(count === previousCount || count === previousCount - 1);
      previousCount = count;
      samples.push(cmds);
    } else {
      assert.deepEqual(cmds, samples[step], 'path changed on reverse scrub at ' + step);
    }
    for (const { cells, fibres, light } of groups) {
      cells.delete();
      fibres.delete();
      light.delete();
    }
  }
  assert.equal(previousCount, field.lattice.cells.length - 4);
  console.log('Reversible foam at 201 progress steps, four merges');

  const noop = () => {};
  const count = () => { draws++; };
  const counter = {
    save: noop, restore: noop, rotate: noop, translate: noop, scale: noop,
    drawCircle: count, drawLine: count, drawPath: count, drawColor: count,
  };
  function countScope(specimen, st, t) {
    draws = 0;
    scope.drawScopeSlow(counter, specimen, st, t);
    scope.drawScopeFast(counter, specimen, st, t, 1);
    return draws;
  }
  for (const p of [0.85, 0.97]) {
    const st = Object.freeze(dough.computeDoughState(p, dough.DEFAULT_INPUTS, []));
    const original = scene.buildLayout(st, W, H);
    const before = [], after = [];
    const specimen = scope.layoutScope(field, st);
    for (let frame = 0; frame < 1800; frame++) {
      const t = frame / 30;
      draws = 0;
      scene.drawSlowOrganisms(counter, st, original, W, H, t, 1);
      scene.drawFastOrganisms(counter, st, original, W, H, t, 1);
      before.push(draws);
      after.push(countScope(specimen, st, t));
      assert(after[frame] <= Math.min(budget, before[frame]), 'over budget at ' + t);
    }
    console.log(p, 'original', Math.min(...before), Math.max(...before),
      'scope', Math.min(...after), Math.max(...after));
  }
  // Vary activity, damage and retained gas at the same progress.
  for (const recipe of [
    { tempF: 90, hydration: 0.87 },
    { wholeGrain: 1, hydration: 0.90, flourStrength: 1 },
    { tempF: 65, hydration: 0.87 },
  ]) {
    const st = Object.freeze(dough.computeDoughState(0.85, { ...dough.DEFAULT_INPUTS, ...recipe }, []));
    const specimen = scope.layoutScope(field, st);
    let peak = 0;
    for (let frame = 0; frame < 1800; frame++) peak = Math.max(peak, countScope(specimen, st, frame / 30));
    console.log('85% peak', peak, recipe);
    assert(peak <= budget, 'over budget for ' + JSON.stringify(recipe));
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
