// node tools/scope-check.cjs [--write] [--sweep] | --seeds | --wet-seeds | --inputs | --bran | --details [--write] [--sheet]
// Record the app's actual slow and fast pictures in CanvasKit, then replay on
// black at 1x. Counts are primitive draws for both passes, excluding cards.
// No emulator, Metro, app launch, or alternate copy of the drawing code.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const init = require('canvaskit-wasm');

const W = 390, H = 844;
const budget = 300;
const dir = 'docs/animation-ideas/scope/review-6';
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

function layout(scope, field, st) {
  return scope.layoutScope(field, st, scope.scopeDough(scope.scopePlan(st.fermentation), scope.DEFAULT_BAKE).mood);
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
  assert(amplitude > 0 && amplitude <= 0.054);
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
  return margin;
}

// Check the actual draw transforms, including jitter, buds and swimming.
// Undo the common stage transform to sample in the gas path's coordinates.
function checkPlacement(C, scope, field, dough, seeded = false, bake = scope.DEFAULT_BAKE, steps) {
  let worst = Infinity;
  const surface = C.MakeSurface(W, H), c = surface.getCanvas(), M = C.Matrix;
  const coverage = C.MakeSurface(maskWidth, maskHeight), mask = coverage.getCanvas();
  const paint = new C.Paint();
  paint.setAntiAlias(true);
  mask.scale(4, 4);
  let inverse, groups, checks = 0;
  const transforms = new Map();
  const probe = {
    clipPath: (path, op, aa) => c.clipPath(path, op, aa),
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
      if (seeded) { checks++; return; }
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
  for (const progress of steps ?? (seeded ? [0.56, 1] : [0.14, 0.28, 0.39, 0.475, 0.56, 0.63, 0.70, 0.74, 0.85, 0.87, 0.97, 1])) {
    mask.clear(C.TRANSPARENT);
    const { st, mood } = scope.scopeDough(scope.scopePlan(progress), bake);
    const specimen = scope.layoutScope(field, st, mood);
    groups = specimen.foam.groups;
    transforms.clear();
    let initial;
    for (let frame = 0; frame < (seeded ? 24 : 480); frame++) {
      const time = seeded ? frame * 3.97 : frame / 5;
      scope.drawScopeSlow(probe, specimen, st, time);
      scope.drawScopeFast(probe, specimen, st, time, 1);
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
    // Include even the dormant colonies. Expand each body stroke
    // by the maximum diagonal drift, regardless of actual light or phase.
    paint.setStyle(C.PaintStyle.Stroke);
    paint.setStrokeCap(C.StrokeCap.Round);
    for (const { path, width } of specimen.crowd) {
      paint.setStrokeWidth(width + 2 * Math.SQRT2 * (field.settings.rodMotion ? 0.13 : 0.72));
      mask.drawPath(path, paint);
    }
    paint.setStyle(C.PaintStyle.Fill);
    const bodies = coveragePixels(C, mask);
    if (specimen.bran) {
      mask.clear(C.TRANSPARENT);
      mask.save();
      mask.translate(specimen.bran.dx, specimen.bran.dy);
      mask.drawPath(specimen.bran.body, paint);
      mask.restore();
      const coat = coveragePixels(C, mask);
      for (let i = 3; i < bodies.length; i += 4) {
        if (coat[i] && bodies[i]) assert.fail('specimen inside bran at ' + i / 4);
      }
    }
    worst = Math.min(worst, checkExtremes(C, scope, specimen, progress, bodies));
    for (const g of groups) {
      g.cells.delete(); g.fibres.delete(); g.light.delete();
    }
  }
  paint.delete();
  coverage.dispose();
  surface.dispose();
  assert(checks > 0);
  console.log('Checked specimen placement on', checks, 'draws');
  return worst;
}

// Difference the actual fibre + opaque gas passes against gas alone.
// Include the offscreen collar and every moving patch. No test-only clip
// or replacement fill: translucent gas or a later fibre draw must fail.
function strandProbe(C, scope) {
  const width = 1200, height = 1800;
  const surface = C.MakeSurface(width, height), canvas = surface.getCanvas();
  const mask = C.MakeSurface(width, height), m = mask.getCanvas();
  const pen = new C.Paint();
  const format = { colorType: C.ColorType.RGBA_8888, alphaType: C.AlphaType.Premul, colorSpace: C.ColorSpace.SRGB };
  let worst = -1, where, tested = 0;
  function sample(s, time, label) {
    const cells = new Map(), fibres = new Set(s.foam.groups.map(g => g.fibres));
    if (s.bran) fibres.add(s.bran.wrap);
    let stageMatrix;
    function pass(include) {
      canvas.clear(C.BLACK);
      canvas.save();
      canvas.translate((width - W) / 2, (height - H) / 2);
      scope.stage(canvas, s, time);
      stageMatrix = canvas.getTotalMatrix();
      cells.clear();
      scope.drawFoam({
        clipPath: (path, op, aa) => canvas.clipPath(path, op, aa),
        save: () => canvas.save(), restore: () => canvas.restore(),
        translate: (x, y) => canvas.translate(x, y), scale: (x, y) => canvas.scale(x, y),
        rotate: a => canvas.rotate(a, 0, 0),
        drawPath(path, paint) {
          if (fibres.has(path) && include) canvas.drawPath(path, paint);
          if (!cells.has(path) && s.foam.groups.some(g => g.cells === path)) {
            cells.set(path, canvas.getTotalMatrix());
            canvas.drawPath(path, paint);
          }
        },
      }, s, time);
      canvas.restore();
      canvas.restore();
      return canvas.readPixels(0, 0, { ...format, width, height });
    }
    const gas = pass(false), lit = pass(true);
    assert(!Buffer.from(gas.buffer, gas.byteOffset, gas.length).equals(lit), 'empty strand pass');
    if (s.bran) {
      m.clear(C.BLACK);
      m.save();
      m.concat(stageMatrix);
      m.translate(s.bran.dx, s.bran.dy);
      pen.setStyle(C.PaintStyle.Fill);
      pen.setColor(C.WHITE);
      m.drawPath(s.bran.body, pen);
      m.restore();
      const body = m.readPixels(0, 0, { ...format, width, height });
      for (let j = 0; j < body.length; j += 4) {
        if (body[j] && (lit[j] > gas[j] || lit[j+1] > gas[j+1] || lit[j+2] > gas[j+2])) {
          assert.fail('strand over bran at ' + j / 4 + JSON.stringify(label));
        }
      }
    }
    let index = 0;
    for (const [path, matrix] of cells) {
      // Split at close verbs, keeping a merged pair as one gas cell.
      const cmds = path.toCmds();
      let start = 0;
      for (let i = 0; i < cmds.length;) {
        const verb = cmds[i++];
        if (verb === C.MOVE_VERB) { i += 2; continue; }
        if (verb === C.QUAD_VERB) { i += 4; continue; }
        assert.equal(verb, C.CLOSE_VERB);
        const cell = C.Path.MakeFromCmds(cmds.slice(start, i));
        start = i;
        const builder = new C.PathBuilder();
        builder.addPath(cell);
        builder.transform(matrix);
        const screen = builder.detach();
        const [l, t, r, b] = screen.getBounds();
        const x = Math.floor(l), y = Math.floor(t), w = Math.ceil(r) - x, h = Math.ceil(b) - y;
        assert(x >= 0 && y >= 0 && x + w <= width && y + h <= height);
        m.clear(C.BLACK);
        pen.setStyle(C.PaintStyle.Fill);
        pen.setColor(C.WHITE);
        m.drawPath(screen, pen);
        pen.setStyle(C.PaintStyle.Stroke);
        pen.setStrokeWidth(3); // centred stroke removes 1.5 pt inside
        pen.setColor(C.BLACK);
        m.drawPath(screen, pen);
        const pixels = m.readPixels(x, y, { ...format, width: w, height: h });
        let area = 0, hits = 0;
        for (let row = 0; row < h; row++) {
          for (let col = 0; col < w; col++) {
            if (!pixels[4 * (row * w + col)]) continue;
            area++;
            const j = 4 * ((y + row) * width + x + col);
            if (lit[j] > gas[j] || lit[j + 1] > gas[j + 1] || lit[j + 2] > gas[j + 2]) hits++;
          }
        }
        assert(area > 0);
        if (hits / area > worst) {
          worst = hits / area;
          where = { label, time, index, hits, area };
        }
        index++;
        tested++;
        screen.delete(); builder.delete(); cell.delete();
      }
    }
    assert(index >= 22 && index <= 28);
  }
  function finish() {
    console.log('Strand overlap across', tested, 'cells, worst', worst * 100, '%', where);
    assert(worst >= 0 && worst <= 0.001);
    surface.dispose(); mask.dispose(); pen.delete();
  }
  return { sample, finish };
}

async function run() {
  const C = await init();
  let draws = 0;
  const createPicture = draw => {
    const recorder = new C.PictureRecorder();
    const c = recorder.beginRecording(C.LTRBRect(0, 0, W, H));
    draw({
      clipPath: (path, op, aa) => c.clipPath(path, op, aa),
      save: () => c.save(),
      restore: () => c.restore(),
      translate: (x, y) => c.translate(x, y),
      scale: (x, y) => c.scale(x, y),
      rotate: a => c.rotate(a, 0, 0),
      drawPicture: pic => c.drawPicture(pic),
      drawRect: (...args) => { draws++; c.drawRect(...args); },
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
  // The app owns its native builders through JSI. CanvasKit needs explicit
  // release for the ~850k one-use builders in a bidirectional seed sweep.
  const builder = { Make: () => new C.PathBuilder() };
  const oneShot = { Make() {
    const path = builder.Make();
    const detach = path.detach.bind(path);
    path.detach = () => {
      const result = detach();
      path.delete();
      return result;
    };
    return path;
  } };
  const deps = {
    'react-native': { Platform: { OS: 'android' }, PixelRatio: { get: () => 1 } },
    '@shopify/react-native-skia': {
      ...C, ClipOp: { Difference: C.ClipOp.Difference }, createPicture, vec: (x, y) => [x, y],
      Skia: {
        Paint: () => new C.Paint(), MaskFilter: C.MaskFilter, Shader: C.Shader,
        Path: builder, PathBuilder: oneShot,
      },
    },
  };
  const flags = load('components/perfFlags.ts', deps);
  const dough = load('model/doughState.ts', deps);
  deps['./scopeFoam'] = load('components/scopeFoam.ts', deps);
  deps['./scopeBake'] = load('components/scopeBake.ts', deps);
  deps['./scopeBran'] = load('components/scopeBran.ts', deps);
  deps['../model/doughState'] = dough;
  deps['../lib/bulkCoach'] = load('lib/bulkCoach.ts', deps);
  const scope = load('components/scopeScene.ts', deps, '\nexport { breathe, stretch, drawFoam, stage };');
  Object.assign(deps, { './perfFlags': flags, '../model/doughState': dough, './scopeScene': scope });
  const scene = load('components/SkiaFermentationScene.tsx', deps,
    '\nexport { buildLayout, makeSlowPicCache, recordScenePicture, drawSlowOrganisms, drawFastOrganisms, sceneProgress };');
  assert.equal(flags.getPerfFlags().scope, false);
  assert.equal(flags.getPerfFlags().real, false);
  assert.equal(flags.getPerfFlags().bran, false);
  assert.equal(flags.getPerfFlags().bake, false);
  const beautiful = { sizeSpread: false, bacteria: false, rodMotion: false, walls: false };
  const realistic = { sizeSpread: true, bacteria: true, rodMotion: true, walls: true };
  const mixed = { ...beautiful, sizeSpread: true, bacteria: true };
  assert.deepEqual(scope.getScopeRealism(), mixed);
  const appField = scope.buildScope(W, H);
  scope.setScopeRealism(beautiful);
  const field = scope.buildScope(W, H);
  scope.setScopeRealism(realistic);
  const realField = scope.buildScope(W, H);
  scope.setScopeRealism(beautiful);
  assert.deepEqual(realField.settings, realistic);
  assert.deepEqual(field.settings, beautiful);

  function render(progress, time, selected, bake = scope.DEFAULT_BAKE) {
    flags.setPerfFlags({ scope: !!selected, real: selected === realField });
    const { st, mood } = scope.scopeDough(scope.scopePlan(progress), bake);
    const layout = { scope: scope.layoutScope(selected, Object.freeze(st), mood) };
    const cache = scene.makeSlowPicCache();
    draws = 0;
    const pic = scene.recordScenePicture({ st, layout, W, H, progress, dim: 1 }, time, cache);
    const surface = C.MakeSurface(W, H);
    const c = surface.getCanvas();
    c.clear(C.BLACK);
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

  const live = f => scene.sceneProgress('bulk', f, true, null);
  if (process.argv.includes('--bran')) {
    // Render the phone's single cached draw here. The strand and recipe
    // sweeps below exercise the costlier vector fallback and isolate its fan.
    Object.assign(deps['@shopify/react-native-skia'].Skia, {
      Surface: { Make: (w, h) => C.MakeSurface(w, h) },
      Matrix: values => values, XYWHRect: C.XYWHRect, Color: C.parseColorString,
    });
    const base = 'docs/animation-ideas/scope/review-10';
    const sheet = C.MakeSurface(4 * 195, 3 * 454);
    const sc = sheet.getCanvas();
    sc.clear(C.parseColorString('#100e10'));
    const pen = new C.Paint();
    pen.setColor(C.parseColorString('#ffcf94'));
    const font = new C.Font(C.Typeface.MakeFreeTypeFaceFromData(fs.readFileSync(process.env.SCOPE_FONT || '/System/Library/Fonts/Supplemental/Arial Bold.ttf')), 13);
    const save = (surface, name) => fs.writeFileSync(base + name + '.png', surface.makeImageSnapshot().encodeToBytes());
    const cases = [
      [0, 100], [10, 100], [20, 100], [30, 100],
      [40, 100], [50, 100], [75, 100], [100, 100],
      [100, 50], [100, 130], [100, 100, 1], [100, 100, 2],
    ];
    cases.forEach(([grain, plan, seed = 0], i) => {
      const field = seed ? scope.buildScope(W,H,mixed,seed) : appField;
      const {st,mood} = scope.scopeDough(plan / 100, {...scope.DEFAULT_BAKE, wholeGrain: grain / 100, seed});
      const layout = {scope: scope.layoutScope(field,st,mood)};
      draws = 0;
      const pic = scene.recordScenePicture({st, layout, W,H,progress:st.fermentation,dim:1},0,scene.makeSlowPicCache());
      assert.equal(!!layout.scope.bran?.mask, grain > 0);
      assert(draws <= budget);
      console.log(grain, plan, seed, draws);
      const x = i%4*195, y = Math.floor(i/4)*454;
      sc.drawText(grain+'% grain   '+plan+'% plan'+(seed?'   #'+seed:''),x+9,y+21,pen,font);
      const full = C.MakeSurface(W, H);
      full.getCanvas().clear(C.BLACK);
      full.getCanvas().drawPicture(pic);
      const frame = full.makeImageSnapshot();
      sc.save();
      sc.translate(x, y + 32);
      sc.scale(0.5, 0.5);
      sc.drawImageOptions(frame, 0, 0, C.FilterMode.Linear, C.MipmapMode.None);
      sc.restore();
      frame.delete();
      full.dispose();
      if (i === 7) {
        const crop = C.MakeSurface(460,640);
        const ctx = crop.getCanvas(); ctx.clear(C.BLACK); ctx.scale(2,2); ctx.translate(-60, -520); ctx.drawPicture(pic);
        save(crop,'-edge');
      }
    });
    save(sheet,'');
    return;
  }
  const state = p => dough.computeDoughState(p, dough.DEFAULT_INPUTS, []);
  assert.equal(scope.scopeProgress(-1), 0);
  assert.equal(scope.scopeProgress(2), 1);
  assert.equal(state(live(1)).stageName, 'Peak Bulk');
  assert.notEqual(state(live(1.15)).stageName, 'Over-fermented');
  assert.equal(state(live(1.2)).stageName, 'Over-fermented');
  assert.equal(scene.sceneProgress('autolyse', 1, true, null), 0.06);
  assert.equal(scene.sceneProgress('idle', 1, true, null), 0);
  for (let i = 0; i <= 320; i++) {
    const f = i / 200;
    assert(live(f) >= live(f - 0.005));
    assert.equal(scene.sceneProgress('bulk', f, false, null), Math.min(1, f));
    assert.equal(scene.sceneProgress('bulk', f, true, 0.85), 0.85);
  }

  // Plan time is already temperature corrected. Exercise both sides
  // of the rise correction, a future observation and a real fold event.
  const bakeAt = (f, change = {}) => scope.scopeDough(f, { ...scope.DEFAULT_BAKE, ...change });
  const cool = bakeAt(1, { tempF: 68 }), warm = bakeAt(1, { tempF: 88 });
  assert.deepEqual(cool.st, warm.st);
  assert.equal(cool.mood.bacteria, 0.45);
  assert.equal(warm.mood.bacteria, 1.9);
  assert(cool.mood.slack < warm.mood.slack);
  const near = (a, b) => assert(Math.abs(a - b) < 1e-8, a + ' != ' + b);
  near(bakeAt(0).mood.phi, 0.10);
  near(bakeAt(1).mood.inflation, 1);
  const observed = { riseMarks: [{ at: 0.5, pct: 100 }, { at: 0.8, pct: 0 }] };
  assert.deepEqual(bakeAt(0.4, observed), bakeAt(0.4));
  near(bakeAt(0.5, observed).mood.phi, 0.55);
  near(bakeAt(0.5, observed).st.fermentation, scope.scopeProgress(0.65));
  near(bakeAt(0.8, observed).st.fermentation, scope.scopeProgress(0.65));
  const expected = deps['../lib/bulkCoach'].estimatedRise;
  near(bakeAt(0.6, observed).mood.phi, 1 - 0.9 / (2 + (expected(0.6, 1) - expected(0.5, 1)) / 100));
  const folded = { foldsAt: [0.1, 0.2, 0.3, 0.4, 0.7] };
  near(bakeAt(0.5, folded).mood.tunnelShrink, 0.7 ** 4);
  near(bakeAt(0.8, folded).mood.tunnelShrink, 0.7 ** 4);
  assert(bakeAt(0.405, folded).mood.settle > 0.9);
  near(bakeAt(0.43, folded).mood.settle, 0);
  assert.deepEqual(bakeAt(0.5, folded).st, dough.computeDoughState(scope.scopeProgress(0.5),
    dough.DEFAULT_INPUTS, folded.foldsAt.slice(0, 4).map(f => ({ atProgress: scope.scopeProgress(f) }))));
  const noop = () => {};
  const count = () => { draws++; };
  const counter = {
    clipPath: noop, save: noop, restore: noop, rotate: noop, translate: noop, scale: noop,
    drawCircle: count, drawLine: count, drawPath: count, drawColor: count,
  };
  function countScope(specimen, st, t) {
    draws = 0;
    scope.drawScopeSlow(counter, specimen, st, t);
    scope.drawScopeFast(counter, specimen, st, t, 1);
    return draws;
  }
  // Time-zero counts from 545fbb1 at the same plan percentages.
  const points = [[50, 238], [100, 249], [115, 253], [130, 257], [145, 261], [160, 272]];
  if (process.argv.includes('--details')) {
    const typical = { hydration: 0.75, proteinPct: 12.7, wholeGrain: 0, inoculation: 0.2, salt: 0.02 };
    const folder = 'docs/animation-ideas/scope';
    const ordinary = render(live(1), 0, appField, { ...scope.DEFAULT_BAKE, ...typical });
    assert(ordinary.bytes.equals(fs.readFileSync(folder + '/review-7/plan-100-typical.png')));
    // Measure the smoothed paths in screen points, including site spacing.
    function meanRadius(hydration) {
      const { st, mood } = bakeAt(1, { hydration });
      const { groups } = scope.layoutScope(appField, st, mood).foam;
      let sum = 0;
      for (const { x, y } of appField.lattice.cells) {
        const path = groups.find(g => g.cells.contains(x, y)).cells;
        for (let k = 0; k < 24; k++) {
          const dx = Math.cos(k * Math.PI / 12), dy = Math.sin(k * Math.PI / 12);
          let r = 0;
          while (r < 140 && path.contains(x + r * dx, y + r * dy)) r++;
          sum += r;
        }
      }
      for (const g of groups) {
        g.cells.delete(); g.fibres.delete(); g.light.delete();
      }
      return sum * mood.spacing / (24 * appField.lattice.cells.length);
    }
    const reference = meanRadius(0.75);
    const stiff = meanRadius(0.6) / reference, wet = meanRadius(0.9) / reference;
    console.log('Mean radius vs typical', stiff, wet);
    assert(Math.abs(stiff - 0.7) < 0.05 && Math.abs(wet - 1.4) < 0.05);
    const rows = [
      [50, 100, 130].map(plan => ['Protein 14.5%', plan, { proteinPct: 14.5 }]),
      [50, 100, 130].map(plan => ['Salt 3%', plan, { salt: 0.03 }]),
      [['Protein 9%', 100, { proteinPct: 9 }], ['Typical · review 8', 100, null], ['Typical · review 9', 100, {}]],
    ];
    const old = C.MakeImageFromEncoded(fs.readFileSync(folder + '/review-8.png'));
    const file = folder + '/review-9.png';
    const saved = write ? null : C.MakeImageFromEncoded(fs.readFileSync(file));
    const sheet = write ? C.MakeSurface(3 * W / 2, rows.length * (H + 60) / 2) : null;
    const c = sheet?.getCanvas();
    const face = write ? C.Typeface.MakeFreeTypeFaceFromData(fs.readFileSync(process.env.SCOPE_FONT ||
      '/System/Library/Fonts/Supplemental/Arial Bold.ttf')) : null;
    const font = write ? new C.Font(face, 12) : null, pen = new C.Paint();
    const format = { width: W, height: H, colorType: C.ColorType.RGBA_8888,
      alphaType: C.AlphaType.Premul, colorSpace: C.ColorSpace.SRGB };
    c?.clear(C.Color(17, 20, 27));
    pen.setAntiAlias(true);
    const panel = C.MakeSurface(W / 2, H / 2);
    const half = { ...format, width: W / 2, height: H / 2 };
    // The two high-tension panels are the only review 8 exceptions.
    const previous = [
      ['hydration', 0.6, 0.9], ['inoculation', 0.05, 0.4], ['proteinPct', 9],
      ['wholeGrain', 0, 1], ['salt', 0.01], ['tempF', 64, 88],
    ];
    previous.forEach(([key, low, high], row) => {
      [low, typical[key] ?? 76, high].forEach((value, col) => {
        // Review 10 replaces the whole-grain flakes.
        if (value === undefined || (key === 'wholeGrain' && value > 0)) return;
        const image = C.MakeImageFromEncoded(render(live(row === 1 ? 0.3 : 1), 0, appField,
          { ...scope.DEFAULT_BAKE, [key]: value }).bytes);
        assert.deepEqual(old.readPixels(col * W, row * (H + 60) + 60, format), image.readPixels(0, 0, format),
          'unexpected change from review 8 for ' + key + ' ' + value);
        image.delete();
      });
    });
    rows.forEach((row, r) => {
      row.forEach(([name, plan, change], col) => {
        const image = change ? C.MakeImageFromEncoded(render(live(plan / 100), 0, appField,
          { ...scope.DEFAULT_BAKE, ...change }).bytes) : old;
        const x = col * W / 2, y = r * (H + 60) / 2;
        const src = change ? C.XYWHRect(0, 0, W, H) : C.XYWHRect(W, 60, W, H);
        panel.getCanvas().drawImageRectOptions(image, src, C.XYWHRect(0, 0, W / 2, H / 2),
          C.FilterMode.Linear, C.MipmapMode.None, pen);
        const tile = panel.makeImageSnapshot();
        if (write) {
          pen.setColor(C.Color(246, 205, 145));
          c.drawText(name + '   /   ' + plan + '%', x + 8, y + 20, pen, font);
          c.drawImage(tile, x, y + 30);
        } else {
          assert.deepEqual(saved.readPixels(x, y + 30, half), tile.readPixels(0, 0, half), 'stale ' + name);
        }
        tile.delete();
        if (change) image.delete();
      });
    });
    panel.dispose();
    old.delete();
    if (write) {
      const png = sheet.makeImageSnapshot();
      fs.writeFileSync(file, png.encodeToBytes());
      png.delete(); sheet.dispose(); font.delete(); face.delete();
    }
    saved?.delete();
    pen.delete();
    if (process.argv.includes('--sheet')) return;
    for (const [percent, baseline] of points) {
      const sample = render(live(percent / 100), 0, appField);
      console.log('mixed', percent, sample.draws);
      assert.equal(sample.draws, baseline);
    }
    assert.deepEqual(bakeAt(0.8, { inoculation: 0.4 }), bakeAt(0.8));
    near(bakeAt(0.3, { inoculation: 0.05 }).mood.starter, 0.5);
    near(bakeAt(0.3, { inoculation: 0.4 }).mood.starter, 1.8);
    assert.equal(bakeAt(1, { proteinPct: 11.7 }).mood.merges, 5);
    assert.equal(bakeAt(1, { proteinPct: 9 }).mood.merges, 6);
    assert.equal(bakeAt(1, { proteinPct: 14.5 }).mood.merges, 4);
    assert(bakeAt(1, { hydration: 0.95 }).mood.size > 1);
    assert(bakeAt(1, { hydration: 0.60 }).mood.size < 1);
    const extremes = [
      { hydration: 0.55 }, { hydration: 0.6 }, { hydration: 0.9 }, { hydration: 1 },
      { tempF: 64 }, { tempF: 88 }, { tempF: 90 }, { proteinPct: 15 }, { inoculation: 0.5 },
      { hydration: 1, proteinPct: 9, wholeGrain: 1, inoculation: 0.5, salt: 0.01, tempF: 88 },
      { hydration: 0.55, proteinPct: 15, wholeGrain: 1, inoculation: 0.05, salt: 0.03, tempF: 64 },
      { proteinPct: 9 }, { proteinPct: 14.5 },
      { wholeGrain: 0.1 }, { wholeGrain: 0.5 }, { wholeGrain: 1 }, { inoculation: 0.05 }, { inoculation: 0.4 }, { salt: 0.01 }, { salt: 0.03 },
      { hydration: 0.95, proteinPct: 9, wholeGrain: 1, inoculation: 0.4, salt: 0.01 },
      { hydration: 0.6, proteinPct: 14.5, wholeGrain: 1, inoculation: 0.05, salt: 0.03 },
      { hydration: 0.95, proteinPct: 9, inoculation: 0.4, salt: 0.01 },
    ];
    const probe = strandProbe(C, scope);
    for (const change of [{}, ...extremes]) {
      for (const percent of [50, 100, 130, 160]) {
        const { st, mood } = bakeAt(percent / 100, change);
        for (const [mode, selected] of Object.entries({ mixed: appField, beautiful: field, realistic: realField })) {
          const specimen = scope.layoutScope(selected, st, mood);
          probe.sample(specimen, percent / 10, { change, percent, mode });
          for (const g of specimen.foam.groups) {
            g.cells.delete(); g.fibres.delete(); g.light.delete();
          }
        }
      }
    }
    // Exercise both tension inputs together across seeded layouts and
    // different wave phases, including tears. Keep the 50-seed placement
    // and reverse-scrub suite independent of this raster test.
    for (let seed = 1; seed <= 50; seed++) {
      const candidate = scope.buildScope(W, H, [mixed, beautiful, realistic][seed % 3], seed);
      for (const spacing of [1, 1.4]) {
        assert.equal(candidate.withBran(0.079, candidate.crowd, spacing), null);
        let previous;
        for (const amount of [0.1, 0.2, 0.3, 0.4, 0.5, 0.75, 1]) {
          const { coat } = candidate.withBran(amount, candidate.crowd, spacing);
          const bottom = 422 + 422 / spacing;
          assert(coat.edge(bottom) - coat.dx > 15, 'corner outside field');
          if (previous) {
            assert.equal(coat.body, previous.body);
            assert(coat.dy < previous.dy);
            assert(coat.edge(bottom) > previous.edge(bottom));
          }
          previous = coat;
        }
      }
      for (const wholeGrain of [0, 0.1, 0.5, 1]) {
        const change = { proteinPct: 14.5, salt: 0.03, seed, wholeGrain };
        for (const percent of [50, 100, 130, 160]) {
          const { st, mood } = bakeAt(percent / 100, change);
          const specimen = scope.layoutScope(candidate, st, mood);
          probe.sample(specimen, seed * 0.37, { change, percent });
          for (const g of specimen.foam.groups) {
            g.cells.delete(); g.fibres.delete(); g.light.delete();
          }
        }
      }
      releaseField(candidate);
    }
    console.log('Continuous bran entry in 50 seeds, normal and wet');
    probe.finish();
    let peak = 0, worst = Infinity;
    // Sweep the busiest combination every half-percent. Sample more
    // densely during the overlap of fading buds and late chains.
    for (const wholeGrain of [0.1, 1]) {
      for (let step = 0; step <= 320; step++) {
        const { st, mood } = bakeAt(step / 200, { wholeGrain, inoculation: 0.5, salt: 0.01, tempF: 81 });
        const specimen = scope.layoutScope(appField, st, mood);
        for (let frame = 0; frame < 600; frame += step < 290 ? 5 : 1) {
          peak = Math.max(peak, countScope(specimen, st, frame / 10));
        }
        assert(peak <= budget, 'peak ' + peak + ' at plan step ' + step);
        for (const g of specimen.foam.groups) {
          g.cells.delete(); g.fibres.delete(); g.light.delete();
        }
      }
    }
    for (const change of extremes) {
      console.log('details', JSON.stringify(change));
      const bake = { ...scope.DEFAULT_BAKE, ...change };
      for (const [percent] of [[30], ...points]) {
        const fraction = percent / 100;
        assert.deepEqual(bakeAt(fraction, typical), bakeAt(fraction));
        assert.deepEqual(bakeAt(fraction, { ...change, ...observed, ...folded }).st,
          bakeAt(fraction, { ...observed, ...folded }).st);
        const { st, mood } = scope.scopeDough(fraction, bake);
        assert.deepEqual(st, bakeAt(fraction).st);
        for (const selected of [appField, field, realField]) {
          const specimen = scope.layoutScope(selected, st, mood);
          assert(specimen.vigour >= 0.45 && specimen.vigour <= 1.9);
          assert.equal(!!specimen.bran, !!change.wholeGrain);
          const rods = specimen.crowd.reduce((sum, layer, i) =>
            sum + (specimen.population[i] > 0 ? layer.count : 0), 0);
          assert(rods >= 43 * (selected.settings.bacteria ? 15 : 5));
          for (let frame = 0; frame < 120; frame++) peak = Math.max(peak, countScope(specimen, st, frame / 2));
          assert(peak <= budget, 'peak ' + peak);
          for (const g of specimen.foam.groups) {
            g.cells.delete(); g.fibres.delete(); g.light.delete();
          }
        }
      }
      worst = Math.min(worst, checkPlacement(C, scope, appField, dough, true, bake));
      checkScrub(appField, bake);
    }
    console.log('Extreme worst clearance', worst, 'pt, peak draws', peak);
    return;
  }
  if (process.argv.includes('--wet-seeds')) {
    // The first wide-open step and the two extra weak-flour throats.
    let worst = Infinity;
    for (let seed = 1; seed <= 50; seed++) {
      const bake = { ...scope.DEFAULT_BAKE, seed, tempF: 81, hydration: 0.95,
        proteinPct: 9, inoculation: 0.4, salt: 0.01 };
      const candidate = scope.buildScope(W, H, mixed, seed);
      console.log('wet seed', seed);
      worst = Math.min(worst, checkPlacement(C, scope, candidate, dough, true, bake, [0.49, 1]));
      for (const layer of candidate.forStrength(6).crowd) layer.path.delete();
      releaseField(candidate);
    }
    console.log('Wet seed worst clearance', worst);
    return;
  }
  function releaseField(candidate) {
    candidate.lattice.film.delete();
    for (const item of candidate.crowd) item.path.delete();
    for (const cell of candidate.yeast) cell.fine.delete();
    for (const path of [candidate.dust, candidate.chip, candidate.highlights]) path.delete();
  }
  if (process.argv.includes('--seeds')) {
    let first = 0, worst = Infinity;
    const start = Number(process.env.SCOPE_FIRST ?? 1);
    const end = Number(process.env.SCOPE_LAST ?? 50);
    assert(Number.isInteger(start) && Number.isInteger(end) && end >= start);
    for (let seed = start; seed <= end; seed++) {
      for (const settings of [beautiful, realistic, mixed]) {
        const candidate = scope.buildScope(W, H, settings, seed);
        console.log('seed', seed, settings === mixed ? 'mixed' : settings.walls ? 'realistic' : 'beautiful', 'retries', candidate.attempt);
        if (settings === beautiful && !candidate.attempt) first++;
        assert(candidate.attempt < 8);
        worst = Math.min(worst, checkPlacement(C, scope, candidate, dough, true));
        for (const [percent, baseline] of points) {
          const { st, mood } = scope.scopeDough(percent / 100, scope.DEFAULT_BAKE);
          const specimen = scope.layoutScope(candidate, st, mood);
          assert(countScope(specimen, st, 0) <= baseline * (settings.walls ? 1.2 : 1.1));
          const rods = candidate.crowd.reduce((n, layer, i) => n + (specimen.population[i] > 0 ? layer.count : 0), 0);
          assert(rods >= 43 * (settings.bacteria ? 15 : 5));
          for (const g of specimen.foam.groups) {
            g.cells.delete(); g.fibres.delete(); g.light.delete();
          }
        }
        checkScrub(candidate);
        releaseField(candidate);
      }
    }
    console.log(end - start + 1, 'seeds, first pass', first, 'worst clearance', worst);
    return;
  }
  if (process.argv.includes('--inputs')) {
    for (const selected of [field, realField, appField]) {
      for (const tempF of [68, 81, 88]) {
        const recipe = { ...scope.DEFAULT_BAKE, tempF, ...folded };
        console.log('folded at', tempF, 'real', selected.settings.walls);
        checkPlacement(C, scope, selected, dough, true, recipe);
      }
    }
    return;
  }
  if (write) fs.mkdirSync(dir, { recursive: true });
  function checkStill(file, bytes) {
    if (write) fs.writeFileSync(file, bytes);
    else assert(bytes.equals(fs.readFileSync(file)), 'stale still ' + file);
  }
  for (const selected of [field, realField]) {
    const real = selected === realField;
    const name = real ? 'realistic' : 'beautiful';
    for (const [percent, baseline] of points) {
      const p = scope.scopeProgress(percent / 100);
      const sample = render(p, 0, selected);
      const specimen = layout(scope, selected, state(p));
      const rods = specimen.crowd.reduce((n, layer, i) => {
        assert.equal(layer.path.toCmds().length, layer.count * 6);
        return n + (specimen.population[i] > 0 ? layer.count : 0);
      }, 0);
      assert(rods >= (real ? 20 : 5) * 43, 'too few background rods');
      assert(sample.draws <= baseline * (real ? 1.2 : 1.1));
      console.log(name, percent + '% plan, model', p, 'draws', sample.draws, 'background rods', rods);
      if (real || ![50, 100, 115].includes(percent)) continue;
      const file = dir + '/plan-' + String(percent).padStart(3, '0') + '-' + name + '.png';
      checkStill(file, sample.bytes);
    }
    const still = render(0.85, 0, selected);
    assert(!still.bytes.equals(render(0.85, 0.5, selected).bytes), 'frozen scope');
    assert(still.draws <= 254 * 1.1 && render(0.97, 0, selected).draws <= 270 * 1.1);
  }
  for (const [name, fraction, change] of [
    ['050-four-folds', 0.5, { foldsAt: [0.1, 0.2, 0.3, 0.4] }],
    ['100-68F', 1, { tempF: 68 }], ['100-88F', 1, { tempF: 88 }],
    ...[1, 2, 3].map(seed => ['100-seed-' + seed, 1, { seed }]),
  ]) {
    const bake = { ...scope.DEFAULT_BAKE, ...change };
    const selected = bake.seed ? scope.buildScope(W, H, beautiful, bake.seed) : field;
    const sample = render(live(fraction), 0, selected, bake);
    if (change.tempF) assert(!sample.bytes.equals(render(live(fraction), 0, selected).bytes));
    else checkStill(dir + '/plan-' + name + '.png', sample.bytes);
  }
  if (!process.argv.includes('--sweep')) return;
  const reopen = seed => render(0.56, 0, scope.buildScope(W, H, beautiful, seed)).bytes;
  const start = 1797325200000;
  assert(reopen(start).equals(reopen(start)), 'different field on reopen');
  assert(!reopen(start).equals(reopen(start + 1)), 'same field for adjacent starts');
  assert(field.walk.length / 6.5 > 60, 'short jitter period');
  for (const key of Object.keys(beautiful)) {
    scope.setScopeRealism({ [key]: true });
    assert.deepEqual(scope.getScopeRealism(), { ...beautiful, [key]: true });
    const single = scope.buildScope(W, H);
    assert(!render(0.56, 0, single).bytes.equals(render(0.56, 0, field).bytes), 'inactive ' + key);
    scope.setScopeRealism({ [key]: false });
  }
  for (const selected of [field, realField]) {
    console.log(selected === field ? 'beautiful' : 'realistic');
    if (!process.argv.includes('--quick')) checkPlacement(C, scope, selected, dough);
    checkCrumb(selected);
    checkScrub(selected);
  }

  function checkCrumb(field) {
    const sites = field.lattice.cells;
    const mean = a => a.reduce((sum, n) => sum + n, 0) / a.length;
    const tunnels = [5, 12, 21];
    const patches = [8, 11, 16, 18, 19];
    let peak, previous;
    for (const percent of [25, 50, 70, 85, 100, 115, 130, 145, 160]) {
      const foam = layout(scope, field, state(scope.scopeProgress(percent / 100))).foam;
      // Measure 12 chords through each site in the actual smoothed gas
      // paths. Compare long axes to the mean width of nearby cells.
      function widths(i) {
        const { x, y } = sites[i];
        const path = foam.groups.find(g => g.cells.contains(x, y)).cells;
        const radii = Array.from({ length: 24 }, (_, k) => {
          const dx = Math.cos(k * Math.PI / 12), dy = Math.sin(k * Math.PI / 12);
          let r = 0;
          while (r < 140 && path.contains(x + r * dx, y + r * dy)) r++;
          return r;
        });
        return radii.slice(0, 12).map((r, k) => r + radii[k + 12]);
      }
      if (percent <= 85) {
        for (const i of tunnels) {
          const neighbours = sites.flatMap(({ x, y }, j) =>
            !tunnels.includes(j) && Math.hypot(x - sites[i].x, y - sites[i].y) < 155 ? widths(j) : []);
          const axes = widths(i), ratio = Math.max(...axes) / mean(neighbours);
          if (percent === 85) assert(ratio < 1.7);
          else {
            assert(ratio >= 2 && ratio <= 3, 'tunnel width at ' + percent);
            assert(Math.max(...axes) >= 2 * Math.min(...axes), 'round tunnel');
          }
        }
      }
      if (percent === 100) {
        peak = { widths: patches.map(i => mean(widths(i))), fibreAlpha: foam.fibreAlpha };
      }
      if (percent === 115) {
        assert(Math.abs(foam.gloss - 0.90) < 0.02);
        patches.forEach((i, j) => {
          const ratio = mean(widths(i)) / peak.widths[j];
          assert(ratio >= 0.85 && ratio <= 0.95, 'first dense patch at site ' + i);
        });
      }
      if (percent === 130) {
        assert(Math.abs(foam.gloss - 0.8) < 0.03);
        assert(Math.abs(foam.fibreAlpha / peak.fibreAlpha - 0.75) < 0.03);
        patches.forEach((i, j) => {
          const ratio = mean(widths(i)) / peak.widths[j];
          assert(ratio >= 0.7 && ratio <= 0.8, 'dense patch at site ' + i);
        });
      }
      if (percent > 100) {
        for (const key of ['gloss', 'fibreAlpha', 'rate', 'amplitude']) {
          assert(foam[key] < previous[key], key + ' failed to ease at ' + percent);
        }
        const count = foam.groups.reduce((n, g) => n + g.cells.toSVGString().split('M').length - 1, 0);
        assert.equal(sites.length - count, { 115: 0, 130: 1, 145: 3, 160: 4 }[percent]);
      }
      previous = foam;
    }
  }

  function checkScrub(field, bake = scope.DEFAULT_BAKE) {
    // Scrub every half-percent both ways. Each original site stays in gas,
    // and contours can disappear only in four reversible pairwise merges.
    const samples = [];
    let previousCount = field.lattice.cells.length;
    for (let i = 0; i <= 400; i++) {
      const step = Math.min(i, 400 - i);
      const st = dough.computeDoughState(step / 200, dough.DEFAULT_INPUTS, []);
      const { mood } = scope.scopeDough(scope.scopePlan(step / 200), bake);
      const { foam, bran } = scope.layoutScope(field, st, mood);
      const { groups, amplitude, gloss, filmAlpha } = foam;
      assert(filmAlpha >= 0.7 && filmAlpha <= 1);
      if (step === 112 && bake === scope.DEFAULT_BAKE) assert(amplitude > 0.05 && gloss === 1);
      if (step === 200) assert(amplitude < (bake === scope.DEFAULT_BAKE ? 0.04 : 0.05) && gloss < 0.8);
      const cmds = groups.flatMap(g => [g.cells, g.fibres, g.light].map(path => {
        const a = Float32Array.from(path.toCmds());
        assert(a.every(Number.isFinite));
        return Buffer.from(a.buffer);
      }));

      if (bran) {
        cmds.push(Buffer.from(Float32Array.from(bran.body.toCmds()).buffer));
      }
      for (const { x, y } of field.lattice.cells) {
        assert(groups.some(g => g.cells.contains(x, y)), 'lost site at ' + step);
      }
      if (i <= 200) {
        const count = groups.reduce((n, g) => n + g.cells.toSVGString().split('M').length - 1, 0);
        assert(count === previousCount || count === previousCount - 1);
        if (step <= 130 && bake === scope.DEFAULT_BAKE) assert.equal(count, 28, 'premature tear');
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
    const expectedMerges = scope.scopeDough(1, bake).mood.merges;
    assert.equal(previousCount, field.lattice.cells.length - expectedMerges);
    console.log('Reversible foam at 201 progress steps,', expectedMerges, 'merges');
  }

  for (const p of [0.85, 0.97]) {
    const st = Object.freeze(dough.computeDoughState(p, dough.DEFAULT_INPUTS, []));
    const original = scene.buildLayout(st, W, H);
    const before = [], after = [];
    let over = 0, maxExtra = 0;
    const specimen = layout(scope, field, st);
    const realisticSpecimen = layout(scope, realField, st);
    for (let frame = 0; frame < 1800; frame++) {
      const t = frame / 30;
      draws = 0;
      scene.drawSlowOrganisms(counter, st, original, W, H, t, 1);
      scene.drawFastOrganisms(counter, st, original, W, H, t, 1);
      before.push(draws);
      after.push(countScope(specimen, st, t));
      // Keep the 85% ceiling. Review 4 adds up to five crowd strokes
      // at 97%, still subject to the absolute 292-draw limit.
      const extra = after[frame] - before[frame];
      if (extra > 0) over++;
      maxExtra = Math.max(maxExtra, extra);
      assert(after[frame] <= budget && extra <= (p === 0.85 ? 0 : 5), 'over budget at ' + t);
      assert.equal(countScope(realisticSpecimen, st, t), after[frame]);
    }
    console.log(p, 'original', Math.min(...before), Math.max(...before),
      'scope', Math.min(...after), Math.max(...after), 'over original', over, 'max extra', maxExtra);
  }
  // Vary activity, damage and retained gas at the same progress.
  for (const recipe of [
    { tempF: 90, hydration: 0.87 },
    { wholeGrain: 1, hydration: 0.90, flourStrength: 1 },
    { tempF: 65, hydration: 0.87 },
  ]) {
    const st = Object.freeze(dough.computeDoughState(0.85, { ...dough.DEFAULT_INPUTS, ...recipe }, []));
    const specimen = layout(scope, field, st);
    let peak = 0;
    for (let frame = 0; frame < 1800; frame++) peak = Math.max(peak, countScope(specimen, st, frame / 30));
    console.log('85% peak', peak, recipe);
    assert(peak <= budget, 'over budget for ' + JSON.stringify(recipe));
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
