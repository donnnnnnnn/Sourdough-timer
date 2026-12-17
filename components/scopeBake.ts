// Coverage masks for the scope's heaviest static shapes (perf flag `bake`).
//
// Why: Skia's GPU backend cannot fill or stroke a large, complex,
// anti-aliased path on the GPU. It rasterises a coverage mask on the CPU
// and uploads it as a texture, for every such draw, every frame, on the
// thread that presents the view. The gluten fibres, the background
// bacteria and the stacked wall strokes are ~55 such draws per frame, yet
// their geometry only changes when the dough layout does. Here the same
// coverage is rasterised once per layout into an 8-bit mask. Each frame
// then draws the mask as one textured quad under the same transform, with
// the same shader, alpha and blend as the vector draw it replaces.
//
// Not pixel-identical: the mask is resampled (bilinear) as the patch
// breathes, which softens edges by up to half a device pixel. Hence a flag,
// off by default. Measurements: docs/animation-ideas/scope/perf-pass-fable.md
//
// Baking runs on the JS thread, a few milliseconds per frame, after a
// layout has been on screen for a third of a second, so scrubbing never
// bakes and a live bake never stalls a frame for long. Masks are CPU (raster) images: a GPU
// surface made on the JS thread cannot be sampled by the view's context
// (docs/ANIMATION-SESSION-GUIDE.md, Build #26 §4).
import {
  AlphaType, BlendMode, ColorType, FilterMode, MipmapMode, PaintStyle, Skia, StrokeCap, TileMode,
  type SkCanvas, type SkImage, type SkPath, type SkPaint, type SkRect, type SkShader, type SkSurface,
} from '@shopify/react-native-skia';

const { min, max, floor, ceil } = Math;
const clock = (globalThis as { performance?: { now?: () => number } }).performance;
const now = () => (clock?.now ? clock.now() : Date.now());

// `shader` is the layer's own gradient multiplied by the mask's coverage.
// The gradient keeps the canvas coordinates it has on the vector path.
export type Mask = { image: SkImage; shader: SkShader; dst: SkRect; bytes: number };
export type FoamMasks = { fibres: (Mask | null)[]; wall: (Mask | null)[]; glow: (Mask | null)[]; rim: (Mask | null)[] };

// Shares of the 6 pt and 2.7 pt fringe strokes in one mask. Draw it with
// alpha GLOW × shimmer to get 0.10 and 0.32 × shimmer, as the two strokes had.
export const GLOW = 0.42;
const GLOW_PASSES = [6, 0.10 / GLOW, 2.7, 0.32 / GLOW];
// Wide and core strokes of the two nearer bacteria planes, as [wide, core]
// alpha factors. drawCrowd multiplies their sum by the population alpha.
export const CROWD = [[0.115, 0.29], [0.16, 0.60]];

type Foam = { groups: { cells: SkPath; fibres: SkPath }[]; wallWidth: number; rimWidth: number };
type Crowd = { path: SkPath; width: number }[];
type Field = { w: number; h: number; spacing: number; foam: Foam; crowd: Crowd;
  optics: { fibre: SkShader; fringe: SkShader; rim: SkShader; colony: SkShader } };

// Draw-ready sets. `owner` is the foam object of one layout, or the crowd
// array of one field; identity says whether a set still matches.
type Live<T> = { owner: object; k: number; masks: T; all: Mask[] };
let liveFoam: Live<FoamMasks> | null = null;
let liveCrowd: Live<(Mask | null)[]> | null = null;

type Job = { path: SkPath; passes: number[]; round: boolean; tint: SkShader; fine?: boolean; layer?: number };
type Task = { kind: 'foam' | 'crowd'; owner: object; k: number; spacing: number; jobs: Job[]; out: (Mask | null)[];
  surface: SkSurface; canvas: SkCanvas; width: number; height: number };
let task: Task | null = null;

let pixelScale = 0;
let failed = false;
let watching: object | null = null;
let streak = 0;
let pen: SkPaint | undefined;
// Frames a layout must stay on screen before baking starts: a third of a
// second at 60 fps, long enough to skip every step of a scrub.
const HOLD = 20;
// Keep rasterising masks within a frame until this many milliseconds have
// gone. Always at least one mask, so a slow device still finishes.
const BUDGET = 4;
// Reach of drift, breath and patch stretch beyond the viewport, in points.
const MARGIN = 48;

/** Device pixels per layout point, or 0 to draw every shape as a vector path. */
// Which layers to cache, and the extra resolution of the thin ones. The
// rim line is the crispest thing on screen and cheap to stroke, so it stays
// a vector path. Measured per layer in perf-pass-fable.md; the probe
// (tools/scope-preview/probe.cjs --tuning) overrides these to compare.
export const tuning = { fine: 1.5, fibres: true, wall: true, glow: true, rim: false, crowd: true };
export function setScopeBake(scale: number) {
  if (scale === pixelScale) return;
  pixelScale = scale;
  failed = false;
  release();
}

/** Pass the current layout to ask about it, not about the last one baked. */
export function scopeBakeStatus(s?: Field): 'off' | 'failed' | 'waiting' | 'baking' | 'on' {
  if (!pixelScale) return 'off';
  if (failed) return 'failed';
  if (liveFoam && liveCrowd && !task && (!s || (liveFoam.owner === s.foam && liveCrowd.owner === s.crowd))) return 'on';
  return task ? 'baking' : 'waiting';
}

/** Masks held and their size in bytes (one byte per mask pixel). */
export function scopeBakeSize() {
  const all = [...(liveFoam?.all ?? []), ...(liveCrowd?.all ?? [])];
  return { masks: all.length, bytes: all.reduce((sum, m) => sum + m.bytes, 0) };
}

function drop(masks: (Mask | null)[]) {
  for (const m of masks) {
    m?.shader.dispose();
    m?.image.dispose();
  }
}

function endTask() {
  if (!task) return;
  task.surface.dispose();
  task = null;
}

function release() {
  if (task) drop(task.out);
  endTask();
  if (liveFoam) drop(liveFoam.all);
  if (liveCrowd) drop(liveCrowd.all);
  liveFoam = liveCrowd = null;
  watching = null;
  streak = 0;
}

export function foamMasks(foam: object): FoamMasks | null {
  return liveFoam && liveFoam.owner === foam ? liveFoam.masks : null;
}

export function crowdMasks(crowd: object): (Mask | null)[] | null {
  return liveCrowd && liveCrowd.owner === crowd ? liveCrowd.masks : null;
}

export function drawMask(c: SkCanvas, m: Mask, paint: SkPaint) {
  c.drawRect(m.dst, paint);
}

// Pixels per stage point for this field, as the stage transform scales it.
function resolution(s: Field) {
  return pixelScale * max(s.w / 390, s.h / 844) * s.spacing;
}

function start(kind: Task['kind'], owner: object, s: Field, jobs: Job[]): Task | null {
  const k = resolution(s);
  const top = k * max(1, tuning.fine);
  const width = ceil((390 / s.spacing + 2 * MARGIN) * top) + 2, height = ceil((844 / s.spacing + 2 * MARGIN) * top) + 2;
  const surface = Skia.Surface.Make(width, height);
  if (!surface) return null;
  return { kind, owner, k, spacing: s.spacing, jobs, out: [], surface, canvas: surface.getCanvas(), width, height };
}

// Rasterise the next mask of the task. `passes` holds width, weight pairs;
// width 0 fills. Weights add up to at most 1 where the passes overlap.
function step(t: Task) {
  const job = t.jobs[t.out.length], { path, passes, round, tint } = job, k = t.k * (job.fine ? tuning.fine : 1);
  let pad = 1;
  for (let i = 0; i < passes.length; i += 2) pad = max(pad, passes[i] + 1);
  const b = path.computeTightBounds();
  // The stage scales about the centre of the composition.
  const reachX = 195 / t.spacing + MARGIN, reachY = 422 / t.spacing + MARGIN;
  const left = max(b.x - pad, 195 - reachX), top = max(b.y - pad, 422 - reachY);
  const right = min(b.x + b.width + pad, 195 + reachX), bottom = min(b.y + b.height + pad, 422 + reachY);
  if (!(right > left && bottom > top)) {
    t.out.push(null);
    return;
  }
  const x = floor(left * k), y = floor(top * k);
  const w = min(t.width, ceil(right * k) - x), h = min(t.height, ceil(bottom * k) - y);
  pen ??= Skia.Paint();
  pen.setAntiAlias(true);
  pen.setColor(Skia.Color('white'));
  pen.setBlendMode(BlendMode.Plus);
  pen.setStrokeCap(round ? StrokeCap.Round : StrokeCap.Butt);
  const c = t.canvas;
  c.clear(Skia.Color('transparent'));
  c.save();
  c.translate(-x, -y);
  c.scale(k, k);
  for (let i = 0; i < passes.length; i += 2) {
    pen.setStyle(passes[i] > 0 ? PaintStyle.Stroke : PaintStyle.Fill);
    pen.setStrokeWidth(passes[i]);
    pen.setAlphaf(passes[i + 1]);
    c.drawPath(path, pen);
  }
  c.restore();
  const info = { width: w, height: h, colorType: ColorType.Alpha_8, alphaType: AlphaType.Premul };
  let pixels = c.readPixels(0, 0, info) as Uint8Array | null;
  if (!pixels) {
    // CanvasKit (the browser preview) only reads back 32-bit pixels.
    const rgba = c.readPixels(0, 0, { ...info, colorType: ColorType.RGBA_8888 }) as Uint8Array | null;
    if (!rgba) throw new Error('scope bake: readPixels returned null');
    pixels = new Uint8Array(w * h);
    for (let i = 0, j = 3; i < pixels.length; i++, j += 4) pixels[i] = rgba[j];
  }
  const data = Skia.Data.fromBytes(pixels);
  const image = Skia.Image.MakeImage(info, data, w);
  data.dispose();
  if (!image) throw new Error('scope bake: MakeImage returned null');
  // Mask pixels back to layout points. DstIn keeps the gradient's colour
  // and multiplies it by the mask's alpha.
  const local = Skia.Matrix([1 / k, 0, x / k, 0, 1 / k, y / k, 0, 0, 1]);
  const coverage = image.makeShaderOptions(TileMode.Clamp, TileMode.Clamp, FilterMode.Linear, MipmapMode.None, local);
  const shader = Skia.Shader.MakeBlend(BlendMode.DstIn, tint, coverage);
  coverage.dispose();
  t.out.push({ image, shader, dst: Skia.XYWHRect(x / k, y / k, w / k, h / k), bytes: w * h });
}

function finish(t: Task) {
  const all = t.out.filter((m): m is Mask => !!m);
  if (t.kind === 'crowd') {
    if (liveCrowd) drop(liveCrowd.all);
    liveCrowd = { owner: t.owner, k: t.k, masks: t.out, all };
  } else {
    if (liveFoam) drop(liveFoam.all);
    const of = (layer: number) => t.out.filter((_, i) => t.jobs[i].layer === layer);
    liveFoam = { owner: t.owner, k: t.k, all, masks: { fibres: of(0), wall: of(1), glow: of(2), rim: of(3) } };
  }
  endTask();
}

/** Call once per frame, before drawing. Spends at most BUDGET ms or one mask. */
export function tendScopeBake(s: Field) {
  if (!pixelScale || failed) return;
  try {
    const k = resolution(s);
    if (watching !== s.foam) {
      watching = s.foam;
      streak = 0;
    } else if (streak < HOLD) streak++;
    if (task && (task.k !== k || task.owner !== (task.kind === 'crowd' ? s.crowd : s.foam))) {
      drop(task.out);
      endTask();
    }
    if (streak < HOLD) return;
    if (!task) {
      if (!liveCrowd || liveCrowd.owner !== s.crowd || liveCrowd.k !== k) {
        task = start('crowd', s.crowd, s, (tuning.crowd ? s.crowd : []).map((layer, i) => ({ path: layer.path, round: true, tint: s.optics.colony,
          passes: i < 2 ? [i === 0 ? 7 : 6, CROWD[i][0] / (CROWD[i][0] + CROWD[i][1]), layer.width, CROWD[i][1] / (CROWD[i][0] + CROWD[i][1])]
            : [layer.width, 1] })));
      } else if (!liveFoam || liveFoam.owner !== s.foam || liveFoam.k !== k) {
        const f = s.foam, g = f.groups, o = s.optics;
        task = start('foam', f, s, [
          ...(tuning.fibres ? g : []).map(p => ({ path: p.fibres, passes: [0, 1], round: false, tint: o.fibre, fine: true, layer: 0 })),
          ...(tuning.wall ? g : []).map(p => ({ path: p.cells, passes: [f.wallWidth, 1], round: false, tint: o.fringe, layer: 1 })),
          ...(tuning.glow ? g : []).map(p => ({ path: p.cells, passes: GLOW_PASSES, round: false, tint: o.fringe, layer: 2 })),
          ...(tuning.rim ? g : []).map(p => ({ path: p.cells, passes: [f.rimWidth, 1], round: false, tint: o.rim, fine: true, layer: 3 })),
        ]);
      } else return;
      if (!task) throw new Error('scope bake: no surface');
    }
    const began = now();
    while (task.out.length < task.jobs.length) {
      step(task);
      if (now() - began >= BUDGET) break;
    }
    if (task.out.length === task.jobs.length) finish(task);
  } catch (e) {
    // Fall back to vector drawing for the rest of the session.
    failed = true;
    release();
    console.warn(String(e));
  }
}

// A stationary, multicolour stack can share one RGBA mask, unlike the
// moving foam. Owned by the bran field (and its separate HUD switch), so
// even with foam baking off we pay for the coat only once per bake.
export function bakeCoat(scale: number, paint: (canvas: SkCanvas) => void): Mask | null {
  const k = min(4, max(2, scale));
  const x = -48, y = 300, w = ceil(384 * k), h = ceil(600 * k);
  try {
    const surface = Skia.Surface?.Make(w, h);
    if (!surface) return null;
    try {
      const c = surface.getCanvas();
      c.clear(new Float32Array(4));
      c.scale(k, k);
      c.translate(-x, -y);
      paint(c);
      const image = surface.makeImageSnapshot();
      const local = Skia.Matrix([1 / k, 0, x, 0, 1 / k, y, 0, 0, 1]);
      const shader = image.makeShaderOptions(TileMode.Clamp, TileMode.Clamp, FilterMode.Linear, MipmapMode.None, local);
      return { image, shader, dst: Skia.XYWHRect(x, y, w / k, h / k), bytes: w * h * 4 };
    } finally {
      surface.dispose();
    }
  } catch (e) {
    console.warn(String(e));
    return null;
  }
}
