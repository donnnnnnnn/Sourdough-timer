/**
 * SkiaFermentationScene — animated "confocal microscopy" fermentation visual.
 *
 * Drop-in replacement for the DOM-based <FermentationScene mode fraction />.
 * Renders the full cast of organisms — yeast (amber), LAB rod-chains (violet),
 * amylase rings (teal), protease lobes (red), acetic flecks (yellow-green),
 * CO₂ bubbles, an acid haze, and the gluten lattice — as luminous, semi-
 * translucent specimens glowing from within on pure black, composited with
 * ADDITIVE blending (BlendMode.Plus). That additive glow is what produces the
 * fluorescence-microscopy look (see docs/fermentation-art-spec.md).
 *
 * ── How it's driven ─────────────────────────────────────────────────────────
 * Every organism's count / size / brightness / emergence is a pure mapping of
 * the fields returned by model/doughState.ts (microbeActivity, gasVolume,
 * glutenStrength, glutenDamage, acidity, sugarAvail, fermentation). This
 * component only CONSUMES that engine via computeDoughState — it never
 * re-derives any fermentation science. Mapping already-computed state → pixels
 * is the only thing happening here.
 *
 * ── How it's structured (performance) ───────────────────────────────────────
 * A `buildLayout(st, W, H)` pass (memoised on st+size) computes every
 * per-organism CONSTANT once — positions, seeds, radii, poses, budding/fission
 * assignments, gluten node grid + strand connectivity, protease→node attack
 * targets. Those constants only change when the dough STATE or canvas size
 * changes (rarely), NOT every frame. The per-frame draw code layers cheap
 * time-based MOTION (drift, breathing, budding phase, rising bubbles, shimmer,
 * a shared slow flow current) on top of that static layout. So the expensive
 * work (RNG, array building, node/strand topology) is amortised and the hot
 * path is mostly trig + draw calls.
 *
 * ── How it animates ─────────────────────────────────────────────────────────
 * Motion comes from a JS-thread animation clock (requestAnimationFrame,
 * ~30fps) fed into a plain SkPicture (useMemo). The imperative draw code below
 * mirrors scratchpad-spike/web/scene.js (the CanvasKit reference that was
 * screenshot-validated) as closely as the RN Skia API allows.
 *
 * NOTE: this used to animate via Skia's useClock + reanimated useDerivedValue
 * (UI-thread worklet). That crashed the app on launch on this Skia 2.6.2 +
 * reanimated 4.3 / worklets 0.8 combo — createPicture() inside the worklet threw
 * "undefined is not a function" (see docs/SKIA-HANDOFF.md). Driving the clock
 * from JS keeps every drawing call and Skia GPU primitive identical; only the
 * per-frame trigger moved off the UI thread.
 *
 * ⚠️ DO NOT add `'worklet'` directives to any function in this file. The
 * worklets Babel plugin rewrites a `'worklet'`-marked `function foo(){}` into a
 * var-assigned factory that captures its deps at the declaration site, which
 * breaks JS function hoisting and crashed the app for a full day. Every draw
 * function here MUST stay a plain hoisted `function`. See docs/SKIA-HANDOFF.md.
 *
 * ── Glass panels: real blur without backdrop filters ────────────────────────
 * The frosted-glass panels behind the UI cards are NOT drawn with a backdrop
 * filter (`saveLayer` + backdrop image filter sampling the destination, or
 * the declarative `<BackdropBlur>`). Both were tried and confirmed broken on
 * a Pixel 9: the in-picture version was a no-op (no blur), and the
 * declarative version made Skia's native surface render ABOVE the rest of
 * the app's UI (buttons were hidden underneath it). A third attempt —
 * rendering organisms into a separate offscreen SkSurface, snapshotting to
 * an SkImage, and drawImage-ing that through a blur filter — ALSO produced
 * no visible blur on-device (an SkImage from a second GPU surface, replayed
 * inside a recorded SkPicture, is a rare code path).
 *
 * The saveLayer-image-filter variant (redrawing organisms into a blurred
 * layer inside this recorded picture) ALSO showed no blur on-device — blur
 * inside a recorded SkPicture is a dead end on this Skia build, full stop.
 * What actually works: this scene only records/publishes the organisms;
 * each GlassCard hosts its own small declarative Canvas (GlassBackdrop.tsx)
 * that replays the published picture through a `<Group layer>` blur — the
 * mainstream RN Skia path. Full history in docs/SKIA-HANDOFF.md.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { PixelRatio, View, type ViewStyle } from 'react-native';
import React from 'react';
import {
  Canvas,
  Picture,
  Skia,
  SkiaPictureView,
  createPicture,
  vec,
  BlendMode,
  PaintStyle,
  StrokeCap,
  BlurStyle,
  TileMode,
  type SkPicture,
} from '@shopify/react-native-skia';
import {
  computeDoughState,
  DEFAULT_INPUTS,
  type BakerInputs,
  type FoldEvent,
  type DoughState,
} from '../model/doughState';
import { publishScenePicture, setSceneSize, setSceneProgress } from './glassStage';
import {
  getPerfFlags,
  getPerfFlagsVersion,
  noteDirectFallback,
  noteFrame,
  subscribePerfFlags,
} from './perfFlags';
import { useReducedMotion } from './ui/useReducedMotion';
import {
  buildScope, layoutScope, drawScopeFast, drawScopeSlow, scopeProgress, scopePlan, setScopeBake,
  scopeDough, DEFAULT_BAKE, type ScopeBake, type Scope,
} from './scopeScene';

/** Clock position the scene freezes at when Reduce Motion is on (seconds). */
const STILL_FRAME_SEC = 7.5;

// ── Palette (0..255 rgb) — matches fermentation-art-spec.md & scene.js ───────
const P = {
  amber: [232, 163, 61],
  amberCore: [246, 208, 138],
  whiteHot: [255, 251, 240],
  gluten: [232, 163, 61],
  glutenHot: [255, 214, 150],
  lab: [201, 168, 214],
  labHot: [236, 214, 255],
  amylase: [111, 184, 168],
  amylaseHot: [20, 224, 200],
  protease: [229, 140, 118],
  proteaseHot: [255, 70, 60],
  acetic: [170, 200, 110],
  aceticHot: [210, 255, 120],
} as const;

type RGB = readonly [number, number, number];

const TAU = Math.PI * 2;
const FALLBACK_W = 340;
const FALLBACK_H = 400;

// ── math helpers (pure, no closures over host objects) ───────────────────────
function mulberry32(a: number) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (x: number, a: number, b: number) => {
  return x < a ? a : x > b ? b : x;
};
const lerp = (a: number, b: number, t: number) => {
  return a + (b - a) * t;
};
const smooth = (a: number, b: number, t: number) => {
  const x = clamp((t - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
};

// deterministic per-index drift so motion is smooth + stable (no RNG per frame)
// drift/flow return MODULE-LEVEL SCRATCH objects (one per helper), not fresh
// ones: they are called once per organism per frame — hundreds of times per
// recorded frame late in bulk — and per-call object literals were one of the
// remaining GC-pressure sources (Hermes minor-GC pauses read as hitches even
// on a static screen). Contract: read the result into locals BEFORE the next
// call to the SAME helper — every current call site does (drift and flow use
// separate scratches, so interleaving the two is fine).
const DRIFT_OUT = { dx: 0, dy: 0 };
function drift(t: number, seed: number, ampX: number, ampY: number, period: number) {
  const ph = seed * 1.7;
  DRIFT_OUT.dx = Math.sin((t * TAU) / period + ph) * ampX;
  DRIFT_OUT.dy = Math.cos((t * TAU) / (period * 0.85) + ph * 1.3) * ampY;
  return DRIFT_OUT;
}
function breathe(t: number, seed: number, amp: number, period: number) {
  return 1 + Math.sin((t * TAU) / period + seed * 2.1) * amp;
}
// gentle per-organism opacity shimmer — specimens "twinkle" under the scope
function twinkle(t: number, seed: number, amp: number, period: number) {
  return 1 + Math.sin((t * TAU) / period + seed * 6.28) * amp;
}
// A very slow, smooth shared current so the whole population drifts cohesively
// instead of every dot doing its own thing. Small amplitude — a collective sway,
// not a wind. Pure function of position + time.
const FLOW_OUT = { fx: 0, fy: 0 };
function flow(x: number, y: number, t: number) {
  FLOW_OUT.fx = Math.sin(y * 0.011 + t * 0.24) * 3.0 + Math.cos(x * 0.009 - t * 0.17) * 1.5;
  FLOW_OUT.fy = Math.cos(x * 0.012 - t * 0.2) * 2.4 + Math.sin(y * 0.008 + t * 0.13) * 1.2;
  return FLOW_OUT;
}

// ── low-level additive primitives (RN Skia canvas API mirrors CanvasKit) ─────
// These run hundreds of times per recorded frame, so they must not allocate.
// Skia draw calls SNAPSHOT paint/path state into the recording at call time,
// so one scratch paint (reset per call), one scratch path, and a small
// rotating pool of color arrays are safe to mutate between calls. The
// previous versions allocated fresh Paint + parsed-string Color (+ often a
// MaskFilter) objects per call — tens of thousands of short-lived objects a
// second, and the resulting GC pauses visibly hitched the JS-driven clock.
const SCRATCH_PAINT = Skia.Paint();
function additivePaint() {
  const p = SCRATCH_PAINT;
  p.setShader(null);
  p.setMaskFilter(null);
  p.setStyle(PaintStyle.Fill);
  p.setStrokeCap(StrokeCap.Butt);
  p.setAntiAlias(true);
  p.setBlendMode(BlendMode.Plus);
  return p;
}

// Rotating color pool: a single gradient uses at most 3 colors at once, so 8
// slots is ample headroom before a slot gets overwritten.
const COLOR_POOL = Array.from({ length: 8 }, () => new Float32Array(4));
let colorSlot = 0;
function col(rgb: RGB, a: number) {
  const aa = a < 0 ? 0 : a > 1 ? 1 : a;
  const c = COLOR_POOL[(colorSlot = (colorSlot + 1) & 7)];
  c[0] = rgb[0] / 255;
  c[1] = rgb[1] / 255;
  c[2] = rgb[2] / 255;
  c[3] = aa;
  return c;
}

// Blur mask filters are immutable and position-independent — cache by sigma,
// quantized to 0.25px steps so animated sigmas keep the cache small (the
// quantization is invisible; sigmas here are 1–20px soft glows).
const MASK_CACHE = new Map<number, ReturnType<typeof Skia.MaskFilter.MakeBlur>>();
function blurMask(sigma: number) {
  const key = Math.max(0.25, Math.round(sigma * 4) / 4);
  let f = MASK_CACHE.get(key);
  if (!f) {
    f = Skia.MaskFilter.MakeBlur(BlurStyle.Normal, key, false);
    MASK_CACHE.set(key, f);
  }
  return f;
}

const SCRATCH_PATH = Skia.Path.Make();

// ── Perf-experiment mirrors (see components/perfFlags.ts) ────────────────────
// The flags are read ONCE per recorded frame (syncPerfMirrors, called from
// recordScenePicture) into plain module lets, so the per-draw hot path never
// touches the store. Defaults reproduce build #22 exactly.
let GLOW_GRAD = false; // halo(): gradient-disc substitution instead of MaskFilter
let RING_GRAD = false; // ring(): gradient-annulus substitution instead of MaskFilter
let STRAND_STACK = false; // drawStrand(): 3 stacked strokes instead of MaskFilter
let BUBBLE_FILM = false;
let LAB_BEND = false;
let GRAIN_DEPTH = false;
let A_FLOOR = 0.002; // dot/halo/ring skip threshold (cull flag raises it)
let ORB_FLOOR = 0; // glowOrb both-channels skip threshold
function syncPerfMirrors() {
  const f = getPerfFlags();
  GLOW_GRAD = f.glow === 'grad';
  RING_GRAD = f.ring === 'grad';
  STRAND_STACK = f.strand === 'stack';
  BUBBLE_FILM = f.film;
  LAB_BEND = f.bend;
  GRAIN_DEPTH = f.grain;
  A_FLOOR = f.cull ? 0.012 : 0.002;
  ORB_FLOOR = f.cull ? 0.008 : 0;
  // Mask resolution follows the view's backing pixels. Zero frees the masks.
  setScopeBake(f.scope && f.bake ? PixelRatio.get() * f.resScale : 0);
}

// ── Why blurred STROKES are the expensive draws (build #26) ─────────────────
// Skia's GPU backend has an analytic fast path for a MaskFilter blur only on
// FILLED rects, round-rects and circles (a filled `halo()` is one quad with a
// small profile texture). Everything else — a blurred stroked circle, a
// blurred stroked path — takes the generic mask route: rasterize a coverage
// mask into an offscreen target, Gaussian-blur it in one or two more passes
// (downscaling first for large sigmas), then composite the result. That is
// three to six render-target switches PER DRAW; on a tile-based mobile GPU
// each switch flushes and reloads tile memory. The scene draws ~35 strands
// and ~25 rings every 60fps frame, and every glass pane replays them again
// on its own refresh. Both substitutes below collapse a draw back into ONE
// quad or ONE simple stroke, at the cost of not being pixel-identical, so
// they ship behind the `strand` / `ring` chips.

// Gradient-annulus ring. The exact radial profile of a stroke of width w
// blurred by σ is ½[erf((ρ−(r−w/2))/(σ√2)) − erf((ρ−(r+w/2))/(σ√2))]; we
// sample it at RING_STOPS points across [r−w/2−2.5σ, r+w/2+2.5σ] (98.8% of
// the Gaussian) into a cached UNIT radial gradient keyed by color, alpha
// (1/64 steps) and the two shape ratios w/r (1/128 steps — the yeast
// membrane is only 0.048r wide, so a coarser step visibly changes its peak)
// and σ/r (1/64 steps). Every call site holds those ratios constant, so
// buckets never flip mid-animation. Placed with a canvas transform like
// glowOrb. Spot-checked numerically against the exact profile: max error
// 1.5–8.5% of peak across every ring call site in the scene.
const RING_STOPS = 17;
interface RingShader {
  sh: CachedShader;
  /** Outer radius of the ramp, in units of the ring radius r. */
  R: number;
}
const RING_GRAD_CACHE = new Map<number, RingShader>();
let ringGradCount = 0;
const RING_QW = 128; // w/r quantization
const RING_QS = 64; // σ/r quantization
const RING_MAX = 4; // ratios above 4 (never seen in the scene) share a bucket
// Cache-build-time only (never per frame): a fresh, owned color array.
function ownedCol(rgb: RGB, a: number) {
  const c = new Float32Array(4);
  c[0] = rgb[0] / 255;
  c[1] = rgb[1] / 255;
  c[2] = rgb[2] / 255;
  c[3] = clamp(a, 0, 1);
  return c;
}
// Abramowitz–Stegun 7.1.26 — max error 1.5e-7, plenty for an 8-bit ramp.
function erf(x: number) {
  const s = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-ax * ax);
  return s * y;
}
function ringGradShader(rgb: RGB, a: number, wOverR: number, sOverR: number): RingShader {
  const qA = Math.round(clamp(a, 0, 1) * 64);
  const qW = Math.min(RING_QW * RING_MAX, Math.round(wOverR * RING_QW));
  const qS = Math.min(RING_QS * RING_MAX, Math.max(1, Math.round(sOverR * RING_QS)));
  const key =
    ((packRGB(rgb) * 65 + qA) * (RING_QW * RING_MAX + 1) + qW) * (RING_QS * RING_MAX + 1) + qS;
  let entry = RING_GRAD_CACHE.get(key);
  if (!entry) {
    if (ringGradCount > 4096) {
      RING_GRAD_CACHE.clear();
      ringGradCount = 0;
    }
    const aa = qA / 64;
    const w = qW / RING_QW; // in units of r
    const s = qS / RING_QS;
    const inner = Math.max(0, 1 - w / 2 - 2.5 * s);
    const outer = 1 + w / 2 + 2.5 * s;
    const R = outer; // ramp radius; stop positions below are ρ/R
    // Owned arrays on purpose: `col()` rotates through an 8-slot pool and an
    // 18-stop ramp would overwrite its own early stops. This runs once per
    // cache entry, never per frame. A heavily blurred ring lights its own
    // interior, so the transparent centre stop is only added when the ramp
    // starts strictly inside the disc.
    const colors: Float32Array[] = [];
    const positions: number[] = [];
    if (inner > 0) {
      colors.push(ownedCol(rgb, 0));
      positions.push(0);
    }
    const k = 1 / (s * Math.SQRT2);
    for (let i = 0; i < RING_STOPS; i++) {
      const rho = inner + ((outer - inner) * i) / (RING_STOPS - 1);
      const v = 0.5 * (erf((rho - (1 - w / 2)) * k) - erf((rho - (1 + w / 2)) * k));
      colors.push(ownedCol(rgb, aa * v));
      positions.push(clamp(rho / R, 0, 1));
    }
    entry = {
      sh: Skia.Shader.MakeRadialGradient(GRAD_CENTER, 1, colors, positions, TileMode.Clamp),
      R,
    };
    RING_GRAD_CACHE.set(key, entry);
    ringGradCount += 1;
  }
  return entry;
}

// Stacked-stroke strand (the `strand: 'stack'` experiment). A Gaussian is
// approximated by a sum of boxes: the SAME path is stroked three times at
// widths w+0.33σ, w+1.14σ, w+2.83σ carrying 7% / 32% / 62% of the original
// stroke's integrated brightness (alpha × width is what a blur preserves).
// Additive blending sums them into a soft filament — no mask, no offscreen
// pass, just three ordinary strokes. The widths/fractions were fitted
// numerically against the exact blurred-stroke profile over the scene's
// w=1..4, σ=0.6..2.2 range (worst-case error 27% of peak, vs 198% for a
// naive 0/2σ/5σ stack); the stack reads a touch softer than the mask on the
// widest strands.
const STRAND_STACK_FRACS = [0.07, 0.32, 0.62];
const STRAND_STACK_WIDEN = [0.33, 1.14, 2.83];

// Gradient-disc halo (the `glow: 'grad'` experiment). A MaskFilter-blurred
// disc costs the GPU a Gaussian evaluation on every draw; hundreds of halos
// per frame late in bulk make that the biggest single GPU line item in the
// scene. A blurred disc's radial profile is erf-shaped and depends only on
// σ/r, so we approximate it with a 5-stop radial gradient (flat core →
// 0.93a at r−1.5σ → 0.5a at r → 0.16a at r+σ → 0 at r+2.5σ, the erf values
// at those points) and cache UNIT shaders keyed by color + σ/r bucket +
// quantized alpha — same pattern as unitGlowShader. NOT pixel-identical
// (linear interpolation between erf samples), hence the owner-facing A/B
// toggle. Rings/strands keep MaskFilter: a blurred annulus has no such
// cheap closed form.
const HALO_GRAD_CACHE = new Map<number, CachedShader>();
let haloGradCount = 0;
const K_BUCKETS = 24; // σ/(r+σ) quantization — call sites hold σ/r constant,
// so a bucket flip only ever happens on slowly-pulsing halos (sub-visible).
function haloGradShader(rgb: RGB, a: number, qK: number) {
  const qA = Math.round(clamp(a, 0, 1) * 64);
  const key = (packRGB(rgb) * (K_BUCKETS + 1) + qK) * 65 + qA;
  let sh = HALO_GRAD_CACHE.get(key);
  if (!sh) {
    if (haloGradCount > 4096) {
      HALO_GRAD_CACHE.clear();
      haloGradCount = 0;
    }
    const k = qK / K_BUCKETS; // σ/(r+σ)
    const rRel = (1 - k) / (1 + 1.5 * k); // r / (r + 2.5σ)
    const sRel = k / (1 + 1.5 * k); // σ / (r + 2.5σ)
    const aa = qA / 64;
    sh = Skia.Shader.MakeRadialGradient(
      GRAD_CENTER,
      1,
      [
        col(rgb, aa),
        col(rgb, aa * 0.93),
        col(rgb, aa * 0.5),
        col(rgb, aa * 0.16),
        col(rgb, 0),
      ],
      [0, Math.max(0, rRel - 1.5 * sRel), rRel, Math.min(1, rRel + sRel), 1],
      TileMode.Clamp,
    );
    HALO_GRAD_CACHE.set(key, sh);
    haloGradCount += 1;
  }
  return sh;
}

// Radial-gradient shaders were the last remaining per-call Skia allocation in
// the hot path: glowOrb built a fresh MakeRadialGradient (plus its vec())
// for EVERY glow — hundreds per frame late in bulk, tens of thousands of
// JSI objects a second, whose GC pauses read as intermittent hitches even on
// a static screen. Gradients are immutable and radial gradients are
// scale-invariant, so cache UNIT gradients (center origin, radius 1) keyed
// by the color pair + both stop alphas quantized to 1/64 (a 1.6% alpha step
// — below the luminance discrimination threshold for these dim additive
// glows), and place/size each draw with a canvas transform instead. Paint
// color/alpha is deliberately left untouched, exactly as before.
const GRAD_CENTER = vec(0, 0);
const GRAD_STOPS = [0.0, 0.45, 1.0];
type CachedShader = ReturnType<typeof Skia.Shader.MakeRadialGradient>;
const GRAD_CACHE = new Map<number, Map<number, CachedShader>>();
let gradCacheCount = 0;
// Palette entries are 0..255 ints, so a color pair packs exactly into 2^48
// (safe integer range) — numeric keys avoid per-call string building.
function packRGB(c: RGB) {
  return (c[0] << 16) | (c[1] << 8) | c[2];
}
function unitGlowShader(coreRgb: RGB, hueRgb: RGB, coreA: number, hueA: number) {
  const pairKey = packRGB(coreRgb) * 0x1000000 + packRGB(hueRgb);
  let byAlpha = GRAD_CACHE.get(pairKey);
  if (!byAlpha) {
    byAlpha = new Map();
    GRAD_CACHE.set(pairKey, byAlpha);
  }
  const qCore = Math.round(clamp(coreA, 0, 1) * 64);
  const qHue = Math.round(clamp(hueA, 0, 1) * 64);
  const aKey = qCore * 65 + qHue;
  let sh = byAlpha.get(aKey);
  if (!sh) {
    // Alphas animate through bounded pulse ranges with per-call-site fixed
    // ratios, so realistic cache size is a few hundred; the cap is a
    // safety valve, not an expected path.
    if (gradCacheCount > 4096) {
      GRAD_CACHE.clear();
      gradCacheCount = 0;
      byAlpha = new Map();
      GRAD_CACHE.set(pairKey, byAlpha);
    }
    sh = Skia.Shader.MakeRadialGradient(
      GRAD_CENTER,
      1,
      [col(coreRgb, qCore / 64), col(hueRgb, qHue / 64), col(hueRgb, 0)],
      GRAD_STOPS,
      TileMode.Clamp,
    );
    byAlpha.set(aKey, sh);
    gradCacheCount += 1;
  }
  return sh;
}

function glowOrb(
  canvas: any,
  x: number,
  y: number,
  r: number,
  coreRgb: RGB,
  hueRgb: RGB,
  coreA: number,
  hueA: number,
) {
  if (r <= 0.2 || (coreA <= ORB_FLOOR && hueA <= ORB_FLOOR)) return;
  const p = additivePaint();
  p.setShader(unitGlowShader(coreRgb, hueRgb, coreA, hueA));
  canvas.save();
  canvas.translate(x, y);
  canvas.scale(r, r);
  canvas.drawCircle(0, 0, 1, p);
  canvas.restore();
}
function halo(canvas: any, x: number, y: number, r: number, rgb: RGB, a: number, sigma: number) {
  if (a <= A_FLOOR) return;
  const p = additivePaint();
  if (GLOW_GRAD && sigma > 0) {
    // Gradient-disc substitution: same footprint (r + 2.5σ covers 98.7% of
    // the Gaussian), erf-sampled stops, no per-draw blur on the GPU.
    const R = r + 2.5 * sigma;
    const qK = Math.round((sigma / (r + sigma)) * K_BUCKETS);
    p.setShader(haloGradShader(rgb, a, qK));
    canvas.save();
    canvas.translate(x, y);
    canvas.scale(R, R);
    canvas.drawCircle(0, 0, 1, p);
    canvas.restore();
    return;
  }
  p.setColor(col(rgb, a));
  p.setMaskFilter(blurMask(sigma));
  canvas.drawCircle(x, y, r, p);
}
function dot(canvas: any, x: number, y: number, r: number, rgb: RGB, a: number) {
  if (a <= A_FLOOR || r <= 0.2) return;
  const p = additivePaint();
  p.setColor(col(rgb, a));
  canvas.drawCircle(x, y, r, p);
}
function ring(
  canvas: any,
  x: number,
  y: number,
  r: number,
  w: number,
  rgb: RGB,
  a: number,
  sigma: number,
) {
  if (a <= A_FLOOR) return;
  const p = additivePaint();
  if (RING_GRAD && sigma > 0 && r > 0.2) {
    // Gradient-annulus substitution: one filled quad with a cached radial
    // ramp sampled from the exact blurred-stroke profile — see ringGradShader.
    const e = ringGradShader(rgb, a, w / r, sigma / r);
    p.setShader(e.sh);
    canvas.save();
    canvas.translate(x, y);
    canvas.scale(e.R * r, e.R * r);
    canvas.drawCircle(0, 0, 1, p);
    canvas.restore();
    return;
  }
  p.setStyle(PaintStyle.Stroke);
  p.setStrokeWidth(w);
  p.setColor(col(rgb, a));
  if (sigma > 0) p.setMaskFilter(blurMask(sigma));
  canvas.drawCircle(x, y, r, p);
}

// ── Precomputed layout types ─────────────────────────────────────────────────
// Everything here is a CONSTANT for a given (st, W, H). Built once in
// buildLayout() and reused across frames; the draw pass only adds motion.

type YeastPose = 'quiescent' | 'budding' | 'starved';
interface YeastCell {
  x: number;
  y: number;
  seed: number;
  idx: number;
  r0: number;
  bright: number;
  pose: YeastPose;
  budAngle: number;
  budPeriod: number;
  driftP: number;
  breatheP: number;
  twkP: number;
  rotSpeed: number;
  scars: { a: number; d: number }[];
  siblings: { a: number; d: number; r: number }[];
  /** Cytoplasm grain constants (direction, dist as fraction of r, radius, alpha
   * roll) — precomputed so the draw loop doesn't allocate a seeded RNG
   * closure per cell per frame. Keep the original seeded samples. */
  grains: { ux: number; uy: number; gdFrac: number; gr: number; gaMul: number }[];
  grainXYZ: Float32Array; // alternative positions in cell space, one triple per grain
}
interface LabChain {
  x: number;
  y: number;
  seed: number;
  idx: number;
  ang: number;
  beads: number;
  br: number;
  bright: number;
  curve: number;
  tangent: Float32Array; // radians relative to chain axis, indexed by rod
  swayP: number;
  driftP: number;
  rotSpeed: number;
  fissionBead: number; // index of a bead mid-division, or -1
  twkP: number;
}
interface AmylaseMol {
  x: number;
  y: number;
  seed: number;
  idx: number;
  rr: number;
  driftP: number;
  spinDir: number;
}
interface ProteaseMol {
  x: number;
  y: number;
  seed: number;
  idx: number;
  rr: number;
  driftP: number;
  biteP: number;
  targetNode: number; // gluten node index it's clamped onto, or -1 (free)
  approach: number; // 0..1 how far it has closed on the node
}
interface AceticCluster {
  x: number;
  y: number;
  seed: number;
  idx: number;
  driftP: number;
  members: { a: number; d: number; r: number }[];
}
interface Bubble {
  x0: number;
  life: number;
  phase: number;
  seed: number;
  sizeMul: number;
  wobAmp: number;
  wobFreq: number;
  pairDX: number; // horizontal convergence toward a partner (coalescence), 0 = none
}
interface GlutenNode {
  x: number; // static jittered x
  baseY: number; // static jittered y
  v: number; // node-size variety
  shPhase: number;
  attacked: boolean; // a protease is docked here → junction dims
}
interface GlutenStrand {
  ai: number;
  bi: number;
  wMul: number;
  aMul: number;
  thickMul: number;
  bowSign: number;
  bowMag: number;
  snap: number;
  idx: number;
}
interface GlutenLayout {
  nodes: GlutenNode[];
  strands: GlutenStrand[];
  cols: number;
  rows: number;
  organize: number;
  fray: number;
  alive: number;
}
interface SceneLayout {
  yeast: YeastCell[];
  lab: LabChain[];
  amylase: AmylaseMol[];
  amylaseEmerge: number;
  protease: ProteaseMol[];
  proteaseEmerge: number;
  acetic: AceticCluster[];
  aceticEmerge: number;
  bubbles: Bubble[];
  gluten: GlutenLayout;
  haze: number;
}

// ── Layout builder — all per-organism constants, computed ONCE per st/size ────
function buildLayout(st: DoughState, W: number, H: number): SceneLayout {
  const gluten = buildGluten(st, W, H);
  return {
    yeast: buildYeast(st, W, H),
    lab: buildLAB(st, W, H),
    amylase: buildAmylase(st, W, H),
    amylaseEmerge:
      clamp(1 - smooth(0.04, 0.3, st.fermentation), 0, 1) * 0.9 + 0.1 * st.sugarAvail,
    protease: buildProtease(st, W, H, gluten),
    proteaseEmerge: Math.max(
      smooth(0.12, 0.7, st.glutenDamage),
      smooth(0.55, 1.0, st.acidity),
    ),
    acetic: buildAcetic(st, W, H),
    aceticEmerge: smooth(0.35, 0.85, st.acidity),
    bubbles: buildBubbles(st, W, H),
    gluten,
    haze: smooth(0.45, 1.0, st.acidity),
  };
}

function buildYeast(st: DoughState, W: number, H: number): YeastCell[] {
  const m = st.microbeActivity;
  const vigor = m;
  const rng = mulberry32(99);
  const count = Math.round(lerp(2, 7, m));
  // Blue-noise-ish spread via the plastic-number (R2) low-discrepancy sequence.
  const R2A = 0.7548776662466927;
  const R2B = 0.5698402909980532;
  const cells: YeastCell[] = [];
  for (let i = 0; i < count; i++) {
    const fx = (0.5 + R2A * (i + 1)) % 1;
    const fy = (0.5 + R2B * (i + 1)) % 1;
    const jx = (rng() * 2 - 1) * 24;
    const jy = (rng() * 2 - 1) * 24;
    const x = clamp(lerp(52, W - 52, fx) + jx, 46, W - 46);
    const y = clamp(lerp(66, H - 72, fy) + jy, 58, H - 64);
    const poseRoll = rng();
    // ~1 in 5 cells read as "past its prime" (dimmer, no division); the rest
    // bud when the colony is vigorous, else sit quiescent.
    let pose: YeastPose;
    if (poseRoll < 0.2) pose = 'starved';
    else if (vigor > 0.28) pose = 'budding';
    else pose = 'quiescent';
    const dim = pose === 'starved' ? 0.55 : 1.0;
    const r0 = lerp(14, 22, rng()) * lerp(0.75, 1.05, vigor) * (pose === 'starved' ? 0.86 : 1);
    const bright = lerp(0.55, 1.0, vigor) * dim;
    // 0–2 ring-shaped bud scars (evidence of past divisions) on the mother.
    const scarN = pose === 'starved' ? 2 : Math.floor(rng() * 2) + (vigor > 0.5 ? 1 : 0);
    const scars: { a: number; d: number }[] = [];
    for (let s = 0; s < scarN; s++) scars.push({ a: rng() * TAU, d: lerp(0.6, 0.85, rng()) });
    // A thriving colony forms grape-like clumps: a few cells get sibling minis.
    const siblings: { a: number; d: number; r: number }[] = [];
    if (pose === 'budding' && vigor > 0.6 && rng() < 0.45) {
      const sn = 1 + Math.floor(rng() * 2);
      for (let s = 0; s < sn; s++)
        siblings.push({ a: rng() * TAU, d: lerp(1.15, 1.5, rng()), r: lerp(0.4, 0.62, rng()) });
    }
    // Grain constants, consumed from the SAME seeded stream and in the SAME
    // order as the old per-frame code (ga, gd, size, alpha per grain), so the
    // default grains are pixel-identical. 8 = the max the live count
    // formula (5 + floor(bright·twinkle·3)) can ever request.
    const grng = mulberry32(i * 17 + 131);
    const grains: YeastCell['grains'] = [];
    const grainXYZ = new Float32Array(8 * 3);
    for (let gi = 0; gi < 8; gi++) {
      const angle = grng() * TAU;
      const distanceRoll = grng();
      const sizeRoll = grng();
      grains.push({
        ux: Math.cos(angle),
        uy: Math.sin(angle),
        gdFrac: distanceRoll * 0.68,
        gr: lerp(0.5, 1.3, sizeRoll),
        gaMul: grng(),
      });
      // Spread the depth variant around the bright center. Golden-angle
      // spacing with seeded jitter keeps even a five-grain subset scattered.
      const azimuth = (gi + i) * 2.39996323 + angle * 0.18;
      const radius = lerp(0.32, 0.68, distanceRoll);
      grainXYZ[3 * gi] = Math.cos(azimuth) * radius;
      grainXYZ[3 * gi + 1] = Math.sin(azimuth) * radius;
      grainXYZ[3 * gi + 2] = 2 * sizeRoll - 1; // far (-1) to near (+1)
    }
    cells.push({
      x,
      y,
      seed: (i + 1) / (count + 1),
      idx: i,
      r0,
      bright,
      pose,
      budAngle: rng() * TAU,
      budPeriod: lerp(5.5, 9.5, rng()),
      driftP: lerp(5.4, 7.4, rng()),
      breatheP: lerp(3.2, 4.8, rng()),
      twkP: lerp(2.4, 4.2, rng()),
      rotSpeed: (rng() * 2 - 1) * 0.12,
      scars,
      siblings,
      grains,
      grainXYZ,
    });
  }
  return cells;
}

function buildLAB(st: DoughState, W: number, H: number): LabChain[] {
  const m = st.microbeActivity;
  const rng = mulberry32(211);
  const chains = Math.round(lerp(1, 10, m));
  const bright = lerp(0.5, 0.95, m);
  const out: LabChain[] = [];
  for (let i = 0; i < chains; i++) {
    const beads = 2 + Math.floor(rng() * 4); // 2..5 (doublet → long chain)
    // one chain in ~three is caught mid-division (a bead with a septum)
    const fissionBead = rng() < 0.34 ? Math.floor(rng() * beads) : -1;
    const chain: LabChain = {
      x: lerp(38, W - 38, rng()),
      y: lerp(50, H - 50, rng()),
      seed: (i + 1) / (chains + 1),
      idx: i,
      ang: rng() * TAU,
      beads,
      br: lerp(4.5, 6.5, rng()),
      bright,
      curve: (rng() * 2 - 1) * 0.06, // gentle chain curvature
      tangent: new Float32Array(beads),
      swayP: lerp(4.0, 5.4, rng()),
      driftP: lerp(4.8, 6.2, rng()),
      rotSpeed: (rng() * 2 - 1) * 0.09,
      fissionBead,
      twkP: lerp(2.6, 4.0, rng()),
    };
    // Centerline y = curve * x². Its slope is fixed in chain space.
    const step = chain.br * 1.5;
    for (let b = 0; b < beads; b++) {
      const along = (b - (beads - 1) / 2) * step;
      chain.tangent[b] = Math.atan(2 * chain.curve * along);
    }
    out.push(chain);
  }
  return out;
}

function buildAmylase(st: DoughState, W: number, H: number): AmylaseMol[] {
  const rng = mulberry32(53);
  const out: AmylaseMol[] = [];
  for (let i = 0; i < 3; i++) {
    out.push({
      x: lerp(50, W - 50, rng()),
      y: lerp(60, H - 70, rng()),
      seed: (i + 1) / 4,
      idx: i,
      rr: lerp(11, 15, rng()),
      driftP: lerp(6.4, 7.8, rng()),
      spinDir: rng() < 0.5 ? -1 : 1,
    });
  }
  return out;
}

function buildProtease(st: DoughState, W: number, H: number, gluten: GlutenLayout): ProteaseMol[] {
  const emerge = Math.max(smooth(0.12, 0.7, st.glutenDamage), smooth(0.55, 1.0, st.acidity));
  if (emerge < 0.04) return [];
  const rng = mulberry32(131);
  const count = Math.round(lerp(1, 4, emerge));
  // As damage rises, more protease dock onto gluten junctions (the antagonist
  // beat, art-spec B4/C3). We pick distinct nodes so they don't stack.
  const nodeN = gluten.nodes.length;
  const takenNodes: number[] = [];
  const out: ProteaseMol[] = [];
  for (let i = 0; i < count; i++) {
    // fraction of protease that are actively attacking scales with damage
    const attacks = smooth(0.25, 0.75, st.glutenDamage);
    const doAttack = nodeN > 0 && rng() < attacks;
    let targetNode = -1;
    if (doAttack) {
      for (let tries = 0; tries < 6; tries++) {
        const cand = Math.floor(rng() * nodeN);
        if (!takenNodes.includes(cand)) {
          targetNode = cand;
          takenNodes.push(cand);
          break;
        }
      }
    }
    out.push({
      x: lerp(48, W - 48, rng()),
      y: lerp(70, H - 60, rng()),
      seed: (i + 1) / (count + 1),
      idx: i,
      rr: lerp(7, 10, rng()),
      driftP: lerp(6.0, 7.2, rng()),
      biteP: lerp(1.6, 2.6, rng()),
      targetNode,
      approach: targetNode >= 0 ? smooth(0.2, 0.8, st.glutenDamage) : 0,
    });
    if (targetNode >= 0) gluten.nodes[targetNode].attacked = true;
  }
  return out;
}

function buildAcetic(st: DoughState, W: number, H: number): AceticCluster[] {
  const emerge = smooth(0.35, 0.85, st.acidity);
  if (emerge < 0.04) return [];
  const rng = mulberry32(177);
  const clusters = Math.round(lerp(1, 4, st.acidity));
  const out: AceticCluster[] = [];
  for (let i = 0; i < clusters; i++) {
    // "acid burst": more molecules share a glow where acidity concentrates.
    const memberN = 1 + Math.round(lerp(0, 3, st.acidity) * rng() + st.acidity * 1.2);
    const members: { a: number; d: number; r: number }[] = [];
    for (let mi = 0; mi < Math.max(1, memberN); mi++) {
      members.push({
        a: rng() * TAU,
        d: mi === 0 ? 0 : lerp(4, 9, rng()),
        r: lerp(3.5, 5.5, rng()),
      });
    }
    out.push({
      x: lerp(44, W - 44, rng()),
      y: lerp(56, H - 56, rng()),
      seed: (i + 1) / (clusters + 1),
      idx: i,
      driftP: lerp(4.6, 5.6, rng()),
      members,
    });
  }
  return out;
}

function buildBubbles(st: DoughState, W: number, H: number): Bubble[] {
  const gas = st.gasVolume;
  if (gas < 0.03) return [];
  const rng = mulberry32(311);
  const count = Math.round(lerp(0, 14, gas));
  const out: Bubble[] = [];
  for (let i = 0; i < count; i++) {
    // ~1 in 4 bubbles drifts toward its neighbour's column as it rises, so the
    // two overlap near the top — an occasional coalescence read (additive glow
    // makes the overlap look like one merged gas cell).
    const pairDX = rng() < 0.25 ? (rng() * 2 - 1) * lerp(14, 34, gas) : 0;
    out.push({
      x0: lerp(20, W - 20, rng()),
      life: lerp(4.5, 7.5, rng()),
      phase: rng(),
      seed: rng(),
      sizeMul: 0.5 + 0.5 * rng(),
      wobAmp: lerp(4, 11, rng()),
      wobFreq: lerp(1.1, 1.9, rng()),
      pairDX,
    });
  }
  return out;
}

function buildGluten(st: DoughState, W: number, H: number): GlutenLayout {
  const organize = st.glutenStrength;
  const fray = st.glutenDamage;
  const rng = mulberry32(7);
  const COLS = 5;
  const ROWS = 4;
  const x0 = 36;
  const x1 = W - 36;
  const y0 = 50;
  const y1 = H - 42;
  const slack = 1 - organize;
  const jBase = 11;
  const nodes: GlutenNode[] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const gx = lerp(x0, x1, c / (COLS - 1));
      const gy = lerp(y0, y1, r / (ROWS - 1));
      const jx = (rng() * 2 - 1) * (jBase + 26 * slack);
      const jy = (rng() * 2 - 1) * (jBase * 0.85 + 22 * slack);
      const nvar = lerp(0.8, 1.2, rng());
      nodes.push({
        x: gx + jx,
        baseY: gy + jy,
        v: nvar,
        shPhase: c * 0.7 + r * 0.9,
        attacked: false,
      });
    }
  }
  // Strand connectivity + per-strand random params, precomputed once (was
  // re-seeded RNG every frame before). Draw applies live wobble/fray on top.
  const srng = mulberry32(7013);
  const strands: GlutenStrand[] = [];
  let idx = 0;
  const pushStrand = (ai: number, bi: number, wMul: number, aMul: number) => {
    strands.push({
      ai,
      bi,
      wMul,
      aMul,
      thickMul: lerp(0.6, 1.45, srng()),
      bowSign: srng() < 0.5 ? -1 : 1,
      bowMag: lerp(5, 14, srng()),
      snap: srng(),
      idx: idx++,
    });
  };
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const ni = r * COLS + c;
      if (c < COLS - 1) pushStrand(ni, r * COLS + (c + 1), 1, 1);
      if (r < ROWS - 1) pushStrand(ni, (r + 1) * COLS + c, 1, 1);
    }
  }
  // A few diagonal cross-links so the web reads tangled, not like graph paper.
  const drng = mulberry32(9161);
  for (let r = 0; r < ROWS - 1; r++) {
    for (let c = 0; c < COLS - 1; c++) {
      const pick = drng();
      if (pick < 0.22) pushStrand(r * COLS + c, (r + 1) * COLS + (c + 1), 0.72, 0.62);
      else if (pick < 0.4) pushStrand(r * COLS + (c + 1), (r + 1) * COLS + c, 0.72, 0.62);
    }
  }
  return {
    nodes,
    strands,
    cols: COLS,
    rows: ROWS,
    organize,
    fray,
    alive: clamp(organize * (1 - fray), 0, 1),
  };
}

// live y of a gluten node (static x + a gentle breathing shimmer)
function glutenNodeY(n: GlutenNode, time: number, organize: number) {
  return n.baseY + Math.sin((time * TAU) / 7 + n.shPhase) * 1.4 * (0.4 + organize * 0.6);
}

// ── the scene ────────────────────────────────────────────────────────────────
// Just the organisms — drawn identically whether the target is the visible
// canvas or the offscreen surface used to source the glass-panel blur.
// The cast is recorded in TWO layers split by how fast things move (see the
// orgPicture memo in the component). Everything except bubbles drifts
// sub-pixel per frame (drift/flow: 5-8px amplitudes over 4-7s periods ≈
// 0.2px/frame), so the SLOW layer re-records at half/third rate with no
// visible change; bubbles rise ~2.3px/frame and would visibly step below
// 60fps, so the FAST layer records every frame. The slow cast is also the
// part that GROWS through bulk — exactly the "jerky even when not
// scrolling, especially later in bulk" JS-thread cost.
const DIM_PAINT = Skia.Paint(); // module scratch — was allocated per record

function drawSlowOrganisms(
  canvas: any,
  st: DoughState,
  layout: SceneLayout,
  W: number,
  H: number,
  time: number,
  dim: number,
) {
  const dimmed = dim < 0.999;
  if (dimmed) {
    DIM_PAINT.setAlphaf(clamp(dim, 0, 1));
    canvas.saveLayer(DIM_PAINT, null);
  }
  drawAcidHaze(canvas, layout, W, H);
  drawGluten(canvas, layout.gluten, time);
  drawAmylase(canvas, layout, st, time);
  drawProtease(canvas, layout, st, time);
  drawLAB(canvas, layout, st, time);
  drawYeast(canvas, layout, st, time);
  drawAcetic(canvas, layout, time);
  if (dimmed) canvas.restore();
}

function drawFastOrganisms(
  canvas: any,
  st: DoughState,
  layout: SceneLayout,
  W: number,
  H: number,
  time: number,
  dim: number,
) {
  // Mirror drawBubbles' own early-out so an empty fast layer costs nothing
  // (idle/pre-bulk: gasVolume ~0, no bubbles, no saveLayer).
  if (st.gasVolume < 0.03 || layout.bubbles.length === 0) return;
  const dimmed = dim < 0.999;
  if (dimmed) {
    DIM_PAINT.setAlphaf(clamp(dim, 0, 1));
    canvas.saveLayer(DIM_PAINT, null);
  }
  drawBubbles(canvas, layout, st, W, H, time);
  if (dimmed) canvas.restore();
}

// NOTE: glass panels are no longer drawn in this canvas. Every in-canvas
// approach (backdrop filters, offscreen-surface snapshots, saveLayer image
// filters — even with the panel blacked out first) showed no blur on a
// Pixel 9; blur inside a *recorded SkPicture* appears to be a dead end on
// this Skia build (full history in docs/SKIA-HANDOFF.md). Instead each
// GlassCard hosts its own small Canvas (components/GlassBackdrop.tsx) that
// replays the organism picture published via glassStage through a
// DECLARATIVE layer blur — the mainstream, well-tested RN Skia path — and,
// because that canvas is a child of the card, it scrolls natively with the
// card: slab/card alignment is perfect by construction.

// warm haze that deepens with acidity — a soft CENTERED bloom that fades fully
// to pure black well inside the frame (must never read as a glowing rectangle).
function drawAcidHaze(canvas: any, layout: SceneLayout, W: number, H: number) {
  const a = layout.haze;
  if (a < 0.02) return;
  glowOrb(canvas, W * 0.5, H * 0.58, W * 0.42, P.protease, P.protease, 0.045 * a, 0.05 * a);
}

function drawYeast(canvas: any, layout: SceneLayout, st: DoughState, time: number) {
  const vigor = st.microbeActivity;
  for (const cell of layout.yeast) {
    const d = drift(time, cell.idx + 1, 6, 5, cell.driftP);
    const fl = flow(cell.x, cell.y, time);
    const s = breathe(time, cell.idx + 1, 0.05, cell.breatheP);
    const twk = twinkle(time, cell.seed, 0.09, cell.twkP);
    const x = cell.x + d.dx + fl.fx;
    const y = cell.y + d.dy + fl.fy;
    const r = cell.r0 * s;
    const bright = cell.bright * twk;
    const rot = time * cell.rotSpeed;

    // Ovoid cell: each cell gets a per-seed tilt and aspect ratio so the
    // population reads as plump biological cells, not identical circles.
    const tilt = cell.seed * 180 + rot * 17; // degrees (Skia rotate)
    const aspect = lerp(0.72, 0.88, cell.seed);

    canvas.save();
    canvas.translate(x, y);
    canvas.rotate(tilt);
    canvas.scale(1.0, aspect);

    // Outer diffuse halo (the bloom around the cell)
    halo(canvas, 0, 0, r * 1.9, P.amber, 0.18 * bright, r * 0.9);
    // Main cytoplasm body
    glowOrb(canvas, 0, 0, r, P.whiteHot, P.amber, 0.85 * bright, 0.55 * bright);
    // Inner cytoplasm density gradient
    glowOrb(canvas, 0, 0, r * 0.62, P.amberCore, P.amber, 0.5 * bright, 0.35 * bright);
    // Cell wall membrane — thin luminous ring near the edge
    ring(canvas, 0, 0, r * 0.94, Math.max(0.7, r * 0.045), P.amberCore, 0.32 * bright, r * 0.12);

    // Nucleus — bright off-center organelle with its own micro-halo
    const nOff = r * 0.18;
    glowOrb(canvas, nOff, -nOff * 0.6, r * 0.26, P.whiteHot, P.amberCore, 0.55 * bright, 0.35 * bright);
    dot(canvas, nOff, -nOff * 0.6, r * 0.1, P.whiteHot, 0.7 * bright);

    // Vacuole(s) — dim fluid-filled pockets
    if (cell.pose === 'starved') {
      // large vacuole (starved cell: "past its prime")
      glowOrb(canvas, r * 0.2, -r * 0.15, r * 0.4, P.amber, P.amber, 0.16 * bright, 0.1 * bright);
      glowOrb(canvas, -r * 0.15, r * 0.22, r * 0.2, P.amber, P.amber, 0.1 * bright, 0.07 * bright);
    } else {
      glowOrb(canvas, -r * 0.24, r * 0.16, r * 0.16, P.amber, P.amber, 0.12 * bright, 0.08 * bright);
    }

    // Granular cytoplasm — scattered micro-dots for that "grainy" fluorescence
    // look. Constants precomputed in buildYeast (this loop used to allocate a
    // seeded-RNG closure per cell per frame).
    const grainN = Math.min(cell.grains.length, 5 + Math.floor(bright * 3));
    // Reuse the ±5% breathing wave for a small tilt. With depth enabled
    // the centers sit at .32–.68r before projection, at most .77r after.
    const tiltShift = (s - 1) * 1.8;
    const xyz = cell.grainXYZ;
    for (let gi = 0; gi < grainN; gi++) {
      const g = cell.grains[gi];
      const alpha = 0.16 * bright * g.gaMul;
      if (GRAIN_DEPTH) {
        const k = 3 * gi;
        const depth = xyz[k + 2];
        const gx = (xyz[k] + depth * tiltShift) * r;
        dot(canvas, gx, xyz[k + 1] * r, g.gr, depth > 0 ? P.whiteHot : P.amberCore, alpha);
      } else {
        const gd = g.gdFrac * r;
        dot(canvas, g.ux * gd, g.uy * gd, g.gr, P.amberCore, alpha);
      }
    }

    // Ring-shaped bud scars from past divisions
    for (const sc of cell.scars) {
      const sx = Math.cos(sc.a + rot) * r * sc.d;
      const sy = Math.sin(sc.a + rot) * r * sc.d;
      ring(canvas, sx, sy, r * 0.16, Math.max(0.8, r * 0.05), P.amberCore, 0.28 * bright, r * 0.1);
    }
    // Slowly-orbiting specular highlight (the cell reads as rotating under the scope)
    const spa = -0.9 + rot;
    dot(canvas, Math.cos(spa) * r * 0.4, Math.sin(spa) * r * 0.4, r * 0.13, P.whiteHot, 0.9 * bright);

    canvas.restore();

    // Sibling minis (grape-like clump at peak colony vigor) — each has its own oval
    for (const sib of cell.siblings) {
      const bx = x + Math.cos(sib.a + rot * 0.6) * r * sib.d;
      const by = y + Math.sin(sib.a + rot * 0.6) * r * sib.d;
      const sr = r * sib.r * s;
      canvas.save();
      canvas.translate(bx, by);
      canvas.rotate((sib.a * 37) % 360);
      canvas.scale(1.0, lerp(0.74, 0.9, cell.seed));
      halo(canvas, 0, 0, sr * 1.5, P.amber, 0.1 * bright, sr * 0.9);
      glowOrb(canvas, 0, 0, sr, P.whiteHot, P.amber, 0.6 * bright, 0.42 * bright);
      ring(canvas, 0, 0, sr * 0.92, Math.max(0.5, sr * 0.04), P.amberCore, 0.25 * bright, sr * 0.1);
      canvas.restore();
    }

    // Budding daughter cell
    if (cell.pose === 'budding' && vigor > 0.25) {
      const bp = (time / cell.budPeriod + cell.seed) % 1;
      const grow = smooth(0.05, 0.62, bp);
      const pinch = smooth(0.6, 0.85, bp);
      const release = smooth(0.8, 1.0, bp);
      const ba = cell.budAngle + rot;
      const bdist = r * (0.9 + release * 0.7);
      const bxp = x + Math.cos(ba) * bdist;
      const byp = y + Math.sin(ba) * bdist;
      const br = r * (0.18 + 0.42 * grow) * lerp(0.9, 1.15, vigor);
      const bAlpha = bright * (1 - release * 0.85);
      // cytoplasmic bridge (neck)
      const neckA = bright * (1 - pinch) * 0.5;
      if (neckA > 0.01) {
        const mx = x + Math.cos(ba) * r * 0.7;
        const my = y + Math.sin(ba) * r * 0.7;
        glowOrb(canvas, mx, my, r * 0.28 * (1 - pinch * 0.6), P.amberCore, P.amber, neckA, neckA * 0.7);
      }
      // daughter as its own oval
      canvas.save();
      canvas.translate(bxp, byp);
      canvas.rotate(ba * (180 / Math.PI));
      canvas.scale(1.0, lerp(0.76, 0.88, cell.seed));
      halo(canvas, 0, 0, br * 1.6, P.amber, 0.12 * bAlpha, br * 0.9);
      glowOrb(canvas, 0, 0, br, P.whiteHot, P.amber, 0.7 * bAlpha, 0.5 * bAlpha);
      ring(canvas, 0, 0, br * 0.9, Math.max(0.5, br * 0.04), P.amberCore, 0.22 * bAlpha, br * 0.1);
      canvas.restore();
    }
  }
}

// LAB: capsule-shaped violet rods in gently-curved, slowly-rotating chains.
// Each bead is elongated along the chain axis (scale transform) so it reads
// as a rod bacterium, not a sphere. Bright poles + a dimmer mid-section give
// the classic confocal "bean" look.
function drawLAB(canvas: any, layout: SceneLayout, st: DoughState, time: number) {
  const acidBud = smooth(0.4, 0.9, st.acidity);
  for (const ch of layout.lab) {
    const d = drift(time, ch.idx + 40, 7, 6, ch.driftP);
    const fl = flow(ch.x, ch.y, time);
    const twk = twinkle(time, ch.seed, 0.08, ch.twkP);
    const sway = Math.sin((time * TAU) / ch.swayP + ch.idx) * 0.22;
    const baseAng = ch.ang + sway + time * ch.rotSpeed;
    const bright = ch.bright * twk;
    const step = ch.br * 1.5;
    const cx = ch.x + d.dx + fl.fx;
    const cy = ch.y + d.dy + fl.fy;
    const ca = Math.cos(baseAng);
    const sa = Math.sin(baseAng);
    for (let b = 0; b < ch.beads; b++) {
      const along = (b - (ch.beads - 1) / 2) * step;
      const bend = along * along * ch.curve;
      const x = cx + ca * along - sa * bend;
      const y = cy + sa * along + ca * bend;
      const rodAngle = LAB_BEND ? baseAng + ch.tangent[b] : baseAng;
      const angDeg = rodAngle * (180 / Math.PI);
      const poleBoost = b === 0 || b === ch.beads - 1 ? 1.25 : 1.0;

      if (b === ch.fissionBead) {
        // mid-division: two sub-orbs with a pinched septum
        const sep = ch.br * 0.55;
        const ux = LAB_BEND ? Math.cos(rodAngle) : ca;
        const uy = LAB_BEND ? Math.sin(rodAngle) : sa;
        const ox = ux * sep * 0.5;
        const oy = uy * sep * 0.5;
        halo(canvas, x, y, ch.br * 1.7, P.lab, 0.12 * bright, ch.br);
        // each half is a capsule
        canvas.save();
        canvas.translate(x - ox, y - oy);
        canvas.rotate(angDeg);
        canvas.scale(1.35, 0.78);
        glowOrb(canvas, 0, 0, ch.br * 0.72, P.labHot, P.lab, 0.8 * bright, 0.5 * bright);
        canvas.restore();
        canvas.save();
        canvas.translate(x + ox, y + oy);
        canvas.rotate(angDeg);
        canvas.scale(1.35, 0.78);
        glowOrb(canvas, 0, 0, ch.br * 0.72, P.labHot, P.lab, 0.8 * bright, 0.5 * bright);
        canvas.restore();
        // faint septum constriction line
        const sx1 = x - uy * ch.br * 0.6;
        const sy1 = y + ux * ch.br * 0.6;
        const sx2 = x + uy * ch.br * 0.6;
        const sy2 = y - ux * ch.br * 0.6;
        const sp = additivePaint();
        sp.setColor(col(P.labHot, 0.2 * bright));
        sp.setStrokeWidth(0.8);
        sp.setStyle(PaintStyle.Stroke);
        canvas.drawLine(sx1, sy1, sx2, sy2, sp);
      } else {
        // capsule-shaped bead: elongated along the chain axis
        halo(canvas, x, y, ch.br * 1.7, P.lab, 0.12 * bright, ch.br);
        canvas.save();
        canvas.translate(x, y);
        canvas.rotate(angDeg);
        canvas.scale(1.4, 0.76);
        glowOrb(canvas, 0, 0, ch.br, P.labHot, P.lab, 0.8 * bright * poleBoost, 0.5 * bright);
        // bright polar caps
        dot(canvas, -ch.br * 0.55, 0, ch.br * 0.22, P.labHot, 0.5 * bright * poleBoost);
        dot(canvas, ch.br * 0.55, 0, ch.br * 0.22, P.labHot, 0.5 * bright * poleBoost);
        // faint internal line (nucleoid region)
        dot(canvas, 0, 0, ch.br * 0.18, P.whiteHot, 0.2 * bright);
        canvas.restore();
      }

      // acid molecules budding off the chain ends as pH drops (B3)
      if (acidBud > 0.05 && (b === 0 || b === ch.beads - 1)) {
        const aph = (time * 0.5 + b + ch.idx) % 1;
        const adist = ch.br * (1.4 + aph * 1.4);
        const aang = baseAng + (b === 0 ? -1.6 : 1.6);
        const axp = x + Math.cos(aang) * adist;
        const ayp = y + Math.sin(aang) * adist;
        glowOrb(canvas, axp, ayp, 2.6, P.aceticHot, P.acetic, 0.4 * acidBud * (1 - aph), 0.25 * acidBud * (1 - aph));
      }
    }
  }
}

// Amylase: teal toroid — the autolyse workhorse. Knobby surface subunits orbit
// the ring; active form flings cleaved-sugar specks off its rim.
function drawAmylase(canvas: any, layout: SceneLayout, st: DoughState, time: number) {
  const emerge = layout.amylaseEmerge;
  if (emerge < 0.04) return;
  const active = st.sugarAvail;
  for (const mol of layout.amylase) {
    const d = drift(time, mol.idx + 70, 8, 7, mol.driftP);
    const fl = flow(mol.x, mol.y, time);
    const x = mol.x + d.dx + fl.fx;
    const y = mol.y + d.dy + fl.fy;
    const rr = mol.rr;
    const pulse = 1 + Math.sin((time * TAU) / 3.4 + mol.idx) * 0.12 * active;
    // outer halo bloom
    halo(canvas, x, y, rr * 1.8 * pulse, P.amylase, 0.08 * emerge, rr * 0.7);
    // main ring structure
    ring(canvas, x, y, rr * pulse, rr * 0.32, P.amylase, 0.5 * emerge, rr * 0.25);
    ring(canvas, x, y, rr * pulse, rr * 0.12, P.amylaseHot, 0.6 * emerge, 0);
    // knobby surface subunits — bright dots orbiting the ring, giving texture
    const knobs = 6;
    const spinRate = time * 0.3 * mol.spinDir;
    for (let k = 0; k < knobs; k++) {
      const ka = (k / knobs) * TAU + spinRate;
      const kx = x + Math.cos(ka) * rr * pulse;
      const ky = y + Math.sin(ka) * rr * pulse;
      const kBright = 0.4 + 0.2 * Math.sin(ka * 2 + time);
      dot(canvas, kx, ky, rr * 0.14, P.amylaseHot, kBright * emerge);
      glowOrb(canvas, kx, ky, rr * 0.22, P.amylase, P.amylaseHot, 0.25 * emerge, 0.15 * emerge);
    }
    // cleaved-sugar specks flung off the rim
    const specks = 3 + Math.round(active * 2);
    for (let s2 = 0; s2 < specks; s2++) {
      const ph = (time * 0.4 + s2 / specks + mol.idx) % 1;
      const sa = (s2 / specks) * TAU + time * 0.6 * mol.spinDir;
      const sr = rr * (1.0 + ph * 0.9);
      const sx = x + Math.cos(sa) * sr;
      const sy = y + Math.sin(sa) * sr;
      glowOrb(canvas, sx, sy, 2.4, P.amberCore, P.amber, 0.5 * emerge * (1 - ph), 0.3 * emerge * (1 - ph));
    }
  }
}

// Protease: red lobes. Free-floating early; late, they DOCK onto gluten
// junctions and "bite" (art-spec B4/C3) — the docked-onto node dims in drawGluten.
function drawProtease(canvas: any, layout: SceneLayout, st: DoughState, time: number) {
  const emerge = layout.proteaseEmerge;
  if (emerge < 0.04) return;
  const nodes = layout.gluten.nodes;
  const organize = layout.gluten.organize;
  for (const pr of layout.protease) {
    const bite = 0.5 + 0.5 * Math.sin((time * TAU) / pr.biteP + pr.seed * 6);
    let x: number;
    let y: number;
    let open: number;
    if (pr.targetNode >= 0 && pr.approach > 0.05) {
      // clamp onto the junction with a small in/out "chewing" motion
      const n = nodes[pr.targetNode];
      const ny = glutenNodeY(n, time, organize);
      const homeD = drift(time, pr.idx + 90, 5, 4, pr.driftP);
      const freeX = pr.x + homeD.dx;
      const freeY = pr.y + homeD.dy;
      const gnaw = 1 - 0.14 * bite; // rock slightly toward the strand as it bites
      x = lerp(freeX, n.x, pr.approach * gnaw);
      y = lerp(freeY, ny, pr.approach * gnaw);
      open = 0.75 + 0.25 * bite; // hyperactive, splayed
    } else {
      const d = drift(time, pr.idx + 90, 5, 4, pr.driftP);
      const fl = flow(pr.x, pr.y, time);
      x = pr.x + d.dx + fl.fx;
      y = pr.y + d.dy + fl.fy;
      open = 0.5 + 0.5 * emerge;
    }
    const rr = pr.rr;
    halo(canvas, x, y, rr * 1.8, P.protease, 0.14 * emerge, rr * 1.0);
    glowOrb(canvas, x - rr * 0.35 * open, y, rr, P.proteaseHot, P.protease, 0.7 * emerge, 0.5 * emerge);
    glowOrb(canvas, x + rr * 0.35 * open, y + rr * 0.18, rr * 0.85, P.proteaseHot, P.protease, 0.6 * emerge, 0.45 * emerge);
    // a third splayed lobe on the hyperactive/docked form
    if (open > 0.7) {
      glowOrb(canvas, x, y - rr * 0.42 * open, rr * 0.7, P.proteaseHot, P.protease, 0.5 * emerge, 0.4 * emerge);
    }
  }
}

// Acetic acid: yellow-green molecule clusters ("acid bursts") — concentrate late.
function drawAcetic(canvas: any, layout: SceneLayout, time: number) {
  const emerge = layout.aceticEmerge;
  if (emerge < 0.04) return;
  for (const cl of layout.acetic) {
    const d = drift(time, cl.idx + 120, 9, 8, cl.driftP);
    const fl = flow(cl.x, cl.y, time);
    const cx = cl.x + d.dx + fl.fx;
    const cy = cl.y + d.dy + fl.fy;
    const twk = twinkle(time, cl.seed, 0.1, 3.6);
    // shared soft glow binds the burst together
    if (cl.members.length > 1) {
      glowOrb(canvas, cx, cy, 11, P.acetic, P.acetic, 0.1 * emerge * twk, 0.08 * emerge * twk);
    }
    for (const mb of cl.members) {
      const jitter = Math.sin((time * TAU) / 2.6 + mb.a * 3) * 1.4;
      const mx = cx + Math.cos(mb.a) * (mb.d + jitter);
      const my = cy + Math.sin(mb.a) * (mb.d + jitter);
      glowOrb(canvas, mx, my, mb.r, P.aceticHot, P.acetic, 0.6 * emerge * twk, 0.4 * emerge * twk);
    }
  }
}

// One fixed profile for the faint interior, narrow seam at 1r and bloom
// out to 1.6r. Positions are fractions of the outer disc (1 / 1.6 = .625).
// Keep the animated fade out of the shader so it never needs rebuilding.
const FILM_SHADER = Skia.Shader.MakeRadialGradient(
  GRAD_CENTER,
  1,
  [
    ownedCol(P.gluten, 0.045),
    ownedCol(P.gluten, 0.025),
    ownedCol(P.glutenHot, 0.11),
    ownedCol(P.glutenHot, 0.18),
    ownedCol(P.whiteHot, 0.48),
    ownedCol(P.glutenHot, 0.17),
    ownedCol(P.gluten, 0.05),
    ownedCol(P.gluten, 0),
  ],
  [0, 0.32, 0.5, 0.58, 0.625, 0.67, 0.81, 1],
  TileMode.Clamp,
);

// CO₂ bubbles: inflate + rise with gasVolume; some pairs converge & coalesce.
function drawBubbles(canvas: any, layout: SceneLayout, st: DoughState, W: number, H: number, time: number) {
  const gas = st.gasVolume;
  if (gas < 0.03 || layout.bubbles.length === 0) return;
  const rise = lerp(H * 0.25, H * 0.85, gas);
  const baseSize = lerp(3, 15, gas);
  for (let i = 0; i < layout.bubbles.length; i++) {
    const bub = layout.bubbles[i];
    const frac = (time / bub.life + bub.phase) % 1;
    const size = baseSize * bub.sizeMul * (0.6 + 0.4 * frac);
    // converge horizontally toward a partner column near the top (coalescence)
    const conv = bub.pairDX * smooth(0.4, 1.0, frac);
    const wobble = Math.sin(frac * TAU * bub.wobFreq + i);
    const x = bub.x0 + wobble * bub.wobAmp + conv;
    const y = H - 6 - frac * rise;
    const fade = Math.sin(clamp(frac, 0, 1) * Math.PI); // in then out
    if (fade < 0.03) continue;
    if (BUBBLE_FILM) {
      const p = additivePaint();
      p.setShader(FILM_SHADER);
      p.setAlphaf(fade);
      canvas.save();
      canvas.translate(x, y);
      canvas.scale(size * 1.6, size * 1.6);
      canvas.drawCircle(0, 0, 1, p);
      canvas.restore();
      // Slide along the tangent to the upper-left rim with the existing sway.
      const shift = wobble * 0.14;
      dot(canvas, x - size * (0.55 + shift), y - size * (0.55 - shift),
        Math.max(1.2, size * 0.18), P.whiteHot, 0.6 * fade);
      continue;
    }
    // faint interior fill so the bubble reads as a luminous gas cell, not a hoop
    glowOrb(canvas, x, y, size, P.gluten, P.gluten, 0.1 * fade, 0.05 * fade);
    ring(canvas, x, y, size, 1.5, P.glutenHot, 0.6 * fade, size * 0.28);
    // bright specular rim highlight on the film
    dot(canvas, x - size * 0.28, y - size * 0.28, Math.max(1.2, size * 0.18), P.whiteHot, 0.6 * fade);
  }
}

// Gluten network: orange filaments + glowing junction nodes.
// organize (glutenStrength): slack/dim -> aligned/bright lattice
// fray (glutenDamage): thins, dims, snaps strands, extinguishes nodes
// nodes flagged `attacked` (a protease is docked) dim toward dark (B4/C3).
// Pooled live-node scratch for drawGluten — building a fresh array of ~20
// node objects per recorded frame was the last per-frame allocation in the
// gluten path. Objects are reused in place; only grown when the node count
// grows (it's fixed at COLS×ROWS in practice).
const GLUTEN_LIVE: { x: number; y: number; v: number; attacked: boolean }[] = [];

function drawGluten(canvas: any, g: GlutenLayout, time: number) {
  const organize = g.organize;
  const fray = g.fray;
  // live node positions (static x, breathing y)
  const live = GLUTEN_LIVE;
  while (live.length < g.nodes.length) live.push({ x: 0, y: 0, v: 1, attacked: false });
  for (let i = 0; i < g.nodes.length; i++) {
    const n = g.nodes[i];
    const slot = live[i];
    slot.x = n.x;
    slot.y = glutenNodeY(n, time, organize);
    slot.v = n.v;
    slot.attacked = n.attacked;
  }
  const strandA = lerp(0.14, 0.6, organize) * (1 - 0.8 * fray);
  const strandW = lerp(1.0, 4.0, organize) * (1 - 0.55 * fray);
  for (const s of g.strands) {
    const a = live[s.ai];
    const b = live[s.bi];
    // strands touching an attacked junction dim (the bond is being severed)
    const atk = a.attacked || b.attacked ? 0.5 : 1;
    drawStrand(canvas, a, b, strandW * s.wMul, strandA * s.aMul * atk, fray, organize, time, s);
  }
  const alive = g.alive;
  if (alive >= 0.04) {
    // Indexed loop on purpose: `live` is a pool and may hold more slots than
    // this layout has nodes.
    for (let i = 0; i < g.nodes.length; i++) {
      const n = live[i];
      const nr = lerp(2.0, 6.5, organize) * (1 - 0.6 * fray) * n.v;
      // a docked protease extinguishes the junction toward dark
      const na = n.attacked ? alive * 0.28 : alive;
      halo(canvas, n.x, n.y, nr * 2.0, P.gluten, 0.16 * na, nr * 1.1);
      glowOrb(canvas, n.x, n.y, nr, P.glutenHot, P.gluten, 0.9 * na, 0.6 * na);
    }
  }
}

// One strand a→b as a curved, sagging filament (not a straight lattice edge):
// a quadratic bow perpendicular to the run, deterministic thickness variation
// (from precomputed meta), and a live wobble. Frays into two recoiled curved
// stubs as damage rises.
function drawStrand(
  canvas: any,
  a: { x: number; y: number },
  b: { x: number; y: number },
  w: number,
  alpha: number,
  fray: number,
  organize: number,
  time: number,
  meta: GlutenStrand,
) {
  if (alpha < 0.01) return;
  const thick = w * meta.thickMul;
  const sigma = lerp(0.6, 2.2, alpha);
  const p = additivePaint();
  p.setStyle(PaintStyle.Stroke);
  p.setStrokeWidth(thick);
  p.setStrokeCap(StrokeCap.Round);
  p.setColor(col(P.gluten, alpha));
  if (!STRAND_STACK) p.setMaskFilter(blurMask(sigma));
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len; // unit perpendicular
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  // strands sag more when slack, tighten (but never fully straighten) when organized
  const wob = Math.sin((time * TAU) / 6 + meta.idx * 1.3) * 1.6 * (0.4 + organize * 0.6);
  const off = meta.bowSign * meta.bowMag * (0.55 + 0.45 * (1 - organize)) + wob;
  const cx = mx + nx * off;
  const cy = my + ny * off;
  if (fray > 0.35 && meta.snap < fray) {
    // snapped mid-strand: two curved stubs recoil apart along the normal
    const gap = lerp(0.12, 0.34, fray);
    const recoil = meta.bowSign * 9 * fray;
    p.setColor(col(P.gluten, alpha * 0.7));
    const path = SCRATCH_PATH;
    path.reset();
    path.moveTo(a.x, a.y);
    path.quadTo(lerp(a.x, cx, 0.5), lerp(a.y, cy, 0.5), lerp(a.x, cx, 1 - gap) + nx * recoil, lerp(a.y, cy, 1 - gap) + ny * recoil);
    path.moveTo(lerp(cx, b.x, gap) - nx * recoil, lerp(cy, b.y, gap) - ny * recoil);
    path.quadTo(lerp(cx, b.x, 0.5), lerp(cy, b.y, 0.5), b.x, b.y);
    strokeStrandPath(canvas, path, p, thick, alpha * 0.7, sigma);
  } else {
    const path = SCRATCH_PATH;
    path.reset();
    path.moveTo(a.x, a.y);
    path.quadTo(cx, cy, b.x, b.y);
    strokeStrandPath(canvas, path, p, thick, alpha, sigma);
  }
}

// One strand path → one masked stroke (exact) or three stacked plain strokes
// (`strand: 'stack'`). `p` already carries style/cap/color(/mask).
function strokeStrandPath(canvas: any, path: any, p: any, thick: number, alpha: number, sigma: number) {
  if (!STRAND_STACK) {
    canvas.drawPath(path, p);
    return;
  }
  for (let i = 0; i < 3; i++) {
    const wi = thick + STRAND_STACK_WIDEN[i] * sigma;
    // Energy-preserving alpha: fraction of (alpha × thick) spread over wi.
    const ai = (STRAND_STACK_FRACS[i] * alpha * thick) / wi;
    if (ai <= A_FLOOR) continue;
    p.setStrokeWidth(wi);
    p.setColor(col(P.gluten, ai));
    canvas.drawPath(path, p);
  }
}

// ── Per-frame recording, shared by both renderer paths ──────────────────────
// The slow/fast split (see drawSlowOrganisms) needs a tick counter and a
// cached slow sub-picture; both live in a SlowPicCache owned by the mounted
// component so the 'direct' loop and the 'react' memo drive the exact same
// logic. flagsV participates in the dep check so a glow/cull toggle rebuilds
// the slow picture immediately instead of after the next cadence tick.

function nowMs(): number {
  const p = (globalThis as { performance?: { now?: () => number } }).performance;
  return p && p.now ? p.now() : Date.now();
}

interface SceneDrawState {
  st: DoughState;
  layout: SceneLayout | { scope: Scope };
  W: number;
  H: number;
  dim: number;
  progress: number;
}

interface SlowPicCache {
  pic: SkPicture | null;
  st: DoughState | null;
  layout: SceneDrawState['layout'] | null;
  W: number;
  H: number;
  dim: number;
  flagsV: number;
  frame: number;
}

function makeSlowPicCache(): SlowPicCache {
  return { pic: null, st: null, layout: null, W: 0, H: 0, dim: 1, flagsV: -1, frame: 0 };
}

function recordScenePicture(sd: SceneDrawState, timeSec: number, cache: SlowPicCache): SkPicture {
  syncPerfMirrors();
  const flagsV = getPerfFlagsVersion();
  const slowEvery = sd.progress >= 0.5 ? 3 : 2;
  const frame = cache.frame++;
  const depsChanged =
    cache.st !== sd.st ||
    cache.layout !== sd.layout ||
    cache.W !== sd.W ||
    cache.H !== sd.H ||
    cache.dim !== sd.dim ||
    cache.flagsV !== flagsV;
  if (!cache.pic || depsChanged || frame % slowEvery === 0) {
    const { st, layout, W, H, dim } = sd;
    cache.pic = createPicture((canvas) => {
      if ('scope' in layout) drawScopeSlow(canvas, layout.scope, st, timeSec);
      else drawSlowOrganisms(canvas, st, layout, W, H, timeSec, dim);
    });
    cache.st = sd.st;
    cache.layout = sd.layout;
    cache.W = sd.W;
    cache.H = sd.H;
    cache.dim = sd.dim;
    cache.flagsV = flagsV;
  }
  const slowPic = cache.pic;
  const { st, layout, W, H, dim } = sd;
  return createPicture((canvas) => {
    canvas.drawPicture(slowPic);
    if ('scope' in layout) drawScopeFast(canvas, layout.scope, st, timeSec, dim);
    else drawFastOrganisms(canvas, st, layout, W, H, timeSec, dim);
  });
}

// Reduced-backing-resolution experiment: the on-screen view is resScale× the
// scene size, so the picture it displays must be pre-scaled to fill the
// smaller surface. The glass panes always receive the UNSCALED picture —
// SkPictures are resolution-independent and pane canvases are unaffected.
function wrapForView(pic: SkPicture, f: number): SkPicture {
  if (f === 1) return pic;
  return createPicture((canvas) => {
    canvas.scale(f, f);
    canvas.drawPicture(pic);
  });
}

// ── React component ──────────────────────────────────────────────────────────

interface Props {
  /** 'idle' (dim/near-empty) | 'autolyse' (fixed early, amylase-led) | 'bulk'. */
  mode: 'idle' | 'autolyse' | 'bulk';
  /** Bulk fermentation progress 0..1+ (elapsed / target bulk time). */
  fraction?: number;
  inputs?: BakerInputs;
  folds?: FoldEvent[];
  bake?: ScopeBake;
  /**
   * When true (default), the scene draws frosted-glass panels behind every UI
   * card registered via glassStage — used by the fullscreen timer background.
   * Set false to render the organisms only (e.g. a stand-alone decorative use).
   */
  glassEnabled?: boolean;
}

const NO_FOLDS: FoldEvent[] = [];

function sceneProgress(mode: Props['mode'], fraction: number, scope: boolean, demo: number | null) {
  const live = scope ? scopeProgress(fraction) : clamp(fraction, 0, 1);
  const raw = demo ?? (mode === 'bulk' ? live : mode === 'autolyse' ? 0.06 : 0);
  return Math.round(raw * 200) / 200;
}

export function SkiaFermentationScene({
  mode,
  fraction = 0,
  inputs = DEFAULT_INPUTS,
  folds,
  bake = DEFAULT_BAKE,
  glassEnabled = true,
}: Props) {
  const [size, setSize] = useState({ w: FALLBACK_W, h: FALLBACK_H });

  // Perf-experiment flags participate in this render (renderer choice, res
  // scale, demo progress). They only change when toggled by hand in the dev
  // HUD, so this costs nothing in steady state.
  useSyncExternalStore(subscribePerfFlags, getPerfFlagsVersion, getPerfFlagsVersion);
  const flags = getPerfFlags();

  // Map the scene mode → a progress point on the doughState curve engine.
  //   bulk     → live fraction
  //   autolyse → a fixed early point; at this progress doughState naturally
  //              yields strong amylase, forming gluten, and ~no microbes.
  //   idle     → progress 0 (near-empty resting field), rendered extra-dim.
  // `fraction` ticks every second (it derives from the timer screen's clock),
  // and every distinct value would rebuild `st` AND the whole organism layout
  // below — a visible once-per-second hitch. Quantize to 0.5% steps: a 2-hour
  // bulk then refreshes the layout every ~36s, and all per-frame motion comes
  // from the animation clock anyway, not from progress.
  // The HUD's "sim" chip overrides progress (and un-dims idle) so late-bulk
  // performance can be exercised in seconds instead of hours into a bake.
  const demo = flags.demoProgress;
  // The HUD uses model steps. Quantize live scope in plan space instead,
  // so input changes and half-percent boundaries are the only triggers.
  const liveScope = flags.scope && mode === 'bulk' && demo === null;
  const modelStep = liveScope ? 0 : sceneProgress(mode, fraction, flags.scope, demo);
  // The sim chip and the idle screen use the baker's bake too, so dough
  // details and temperature show while planning or testing a stage.
  const recipe = flags.scope && bake ? bake : DEFAULT_BAKE;
  // Include a just-recorded observation even if rounding the clock down.
  const planStep = liveScope ? Math.max(Math.round(fraction * 200) / 200,
    recipe.foldsAt[recipe.foldsAt.length - 1] ?? 0,
    recipe.riseMarks[recipe.riseMarks.length - 1]?.at ?? 0) : scopePlan(modelStep);
  const dim = demo !== null ? 1.0 : mode === 'idle' ? 0.28 : 1.0;

  // State is computed once on the JS thread — it does NOT depend on the clock.
  // A fresh default array would invalidate the scope layout on every
  // timer render between half-percent steps. Preserve the old scene's cache.
  const events = folds ?? (flags.scope ? NO_FOLDS : []);
  const { st, mood } = useMemo(() => flags.scope ? scopeDough(planStep, recipe)
    : { st: computeDoughState(modelStep, inputs, events), mood: null },
    [flags.scope, planStep, recipe, modelStep, inputs, events]);
  const progress = mood ? st.fermentation : modelStep;

  const { w: W, h: H } = size;

  // Per-organism CONSTANTS (positions, seeds, poses, gluten topology, protease
  // attack targets) — computed ONCE per state/size, NOT per frame. This is the
  // main performance lever: the hot per-frame path only layers motion on top.
  // Keep the same seeds across progress steps. Only the combined foam
  // paths change with the dough state, outside both picture recorders.
  const real = flags.real;
  const field = useMemo(() => flags.scope ? buildScope(W, H, real ? {
    sizeSpread: true, bacteria: true, rodMotion: true, walls: true,
  } : undefined, recipe.seed) : null, [flags.scope, real, W, H, recipe.seed]);
  const layout = useMemo(() => field && mood ? { scope: layoutScope(field, st, mood, flags.bran) } : buildLayout(st, W, H),
    [field, st, mood, W, H, flags.bran]);

  // Both renderer paths share one animation clock design (JS thread,
  // requestAnimationFrame, 60fps gate with a FRAME_MS−1 epsilon — the old
  // 30fps gate double-juddered on the 120Hz panel) and one recording routine
  // (recordScenePicture above, which keeps the slow/fast split). We
  // deliberately do NOT use Skia's useClock + reanimated useDerivedValue: on
  // this Skia 2.6.2 + reanimated 4.3 / worklets 0.8 combo, createPicture()
  // inside a reanimated worklet throws and crashes the app (SKIA-HANDOFF.md).
  //
  // What differs is what happens AFTER a picture is recorded:
  //
  //  'direct' (default): the picture is handed straight to the native view —
  //    SkiaViewApi.setJsiProperty(id,'picture',pic) + requestRedraw(id), the
  //    exact two calls RN Skia's own SkiaPictureView makes internally. Zero
  //    React per frame. This also skips what the declarative <Canvas> does
  //    per commit on this Skia version: rebuild a ReanimatedRecorder, re-visit
  //    the scene graph, and dispatch a runOnUI worklet that replays the
  //    recorder into a second picture (sksg/Container.native.js) — machinery
  //    plus allocation churn we were paying 60×/s for a tree whose shape
  //    never changes.
  //
  //  'react' (fallback, build #22 behavior): setTimeSec() per tick → React
  //    render → useMemo records → declarative <Canvas><Picture/>. Kept whole
  //    behind the flag so the owner can flip back live if the direct path
  //    misbehaves on-device; the scene also flips itself back if the direct
  //    loop ever throws (noteDirectFallback).
  //
  // timeBaseRef carries the clock across renderer toggles so an A/B flip
  // doesn't visibly restart every drift/breathe phase.
  const direct = flags.renderer === 'direct';
  const resScale = flags.resScale;

  const drawStateRef = useRef<SceneDrawState>({ st, layout, W, H, dim, progress });
  drawStateRef.current = { st, layout, W, H, dim, progress };
  const cacheRef = useRef<SlowPicCache | null>(null);
  if (cacheRef.current === null) cacheRef.current = makeSlowPicCache();
  const timeBaseRef = useRef(0);
  const pvRef = useRef<SkiaPictureView>(null);

  // Reduce Motion holds the clock at STILL_FRAME_SEC instead of running it.
  // The scene keeps every organism, every colour and the whole composition —
  // it just becomes a photograph of the culture rather than a film of it. The
  // constant is non-zero because t=0 catches several organisms at the start of
  // their drift, all posed identically; a few seconds in they're scattered.
  // Both renderer paths honour it: the react path by setting timeSec once,
  // the direct path by recording a single still frame and then idling.
  const reducedMotion = useReducedMotion();
  // The direct still has no next tick to pick up a scope or sim change.
  // Keep these dependencies stable while the live clock is running.
  const stillLayout = reducedMotion ? layout : null;
  const stillState = reducedMotion ? st : null;

  // ── 'direct' path: record + hand to the native view, no React per frame ──
  useEffect(() => {
    if (!direct) return;
    if (reducedMotion) {
      timeBaseRef.current = STILL_FRAME_SEC;
      try {
        const view = pvRef.current;
        const api = (globalThis as { SkiaViewApi?: any }).SkiaViewApi;
        if (view && api?.setJsiProperty && api?.requestRedraw) {
          const pic = recordScenePicture(drawStateRef.current, STILL_FRAME_SEC, cacheRef.current!);
          api.setJsiProperty(view.nativeId, 'picture', wrapForView(pic, getPerfFlags().resScale));
          api.requestRedraw(view.nativeId);
          if (glassEnabled) publishScenePicture(pic);
        }
      } catch (e) {
        noteDirectFallback(e instanceof Error ? e.message : String(e));
      }
      return;
    }
    let raf = 0;
    let start: number | null = null;
    let last = -Infinity;
    let misses = 0;
    const FRAME_MS = 1000 / 60;
    const cache = cacheRef.current!;
    const loop = (ts: number) => {
      raf = requestAnimationFrame(loop);
      if (start === null) start = ts - timeBaseRef.current * 1000;
      if (ts - last < FRAME_MS - 1) return;
      const delta = last === -Infinity ? FRAME_MS : ts - last;
      last = ts;
      const t = (ts - start) / 1000; // seconds — matches scene.js clock units
      timeBaseRef.current = t;
      const t0 = nowMs();
      try {
        const view = pvRef.current;
        const api = (globalThis as { SkiaViewApi?: any }).SkiaViewApi;
        if (!view || !api?.setJsiProperty || !api?.requestRedraw) {
          // Tolerate a transient null ref (remount timing); only give up on
          // the direct path if the API stays missing for ~half a second.
          if (++misses > 30) noteDirectFallback('SkiaViewApi or view ref unavailable');
          return;
        }
        misses = 0;
        const pic = recordScenePicture(drawStateRef.current, t, cache);
        api.setJsiProperty(view.nativeId, 'picture', wrapForView(pic, getPerfFlags().resScale));
        api.requestRedraw(view.nativeId);
        if (glassEnabled) publishScenePicture(pic);
        noteFrame(ts, delta, nowMs() - t0);
      } catch (e) {
        // A throw here is OUTSIDE React, so the SkiaErrorBoundary can't see
        // it — never let it escape (an uncaught rAF error takes down the
        // app). Fall back to the React path, which the boundary does guard.
        console.warn('[SkiaFermentationScene] direct renderer failed, using React path:', e);
        noteDirectFallback(e instanceof Error ? e.message : String(e));
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [direct, glassEnabled, reducedMotion, stillLayout, stillState]);

  // ── 'react' path: the build #22 pipeline, verbatim ──
  const [timeSec, setTimeSec] = useState(0);
  const reactWorkMsRef = useRef(-1);
  useEffect(() => {
    if (direct) return;
    if (reducedMotion) {
      timeBaseRef.current = STILL_FRAME_SEC;
      setTimeSec(STILL_FRAME_SEC);
      return;
    }
    // Re-seed the state clock from the shared base so a direct→react toggle
    // resumes mid-motion instead of flashing one frame at t=0.
    setTimeSec(timeBaseRef.current);
    let raf = 0;
    let start: number | null = null;
    let last = -Infinity;
    const FRAME_MS = 1000 / 60;
    const loop = (ts: number) => {
      raf = requestAnimationFrame(loop);
      if (start === null) start = ts - timeBaseRef.current * 1000;
      if (ts - last >= FRAME_MS - 1) {
        const delta = last === -Infinity ? FRAME_MS : ts - last;
        last = ts;
        const t = (ts - start) / 1000;
        timeBaseRef.current = t;
        noteFrame(ts, delta, reactWorkMsRef.current);
        setTimeSec(t);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [direct, reducedMotion]);

  const orgPicture = useMemo(() => {
    if (direct) return null;
    const t0 = nowMs();
    const pic = recordScenePicture(drawStateRef.current, timeSec, cacheRef.current!);
    reactWorkMsRef.current = nowMs() - t0;
    return pic;
    // drawStateRef is refreshed during render, so listing its fields keeps
    // this memo exactly as reactive as the old inline version was.
  }, [st, layout, W, H, timeSec, dim, progress, direct]);
  const viewPicture = useMemo(
    () => (orgPicture ? wrapForView(orgPicture, resScale) : null),
    [orgPicture, resScale],
  );

  useEffect(() => {
    setSceneSize(W, H);
  }, [W, H]);
  useEffect(() => {
    setSceneProgress(progress);
  }, [progress]);
  // Publishing happens in an effect (React path) so subscriber re-renders
  // never fire during this component's own render; the direct loop publishes
  // straight from its tick instead.
  useEffect(() => {
    if (!direct && glassEnabled && orgPicture) publishScenePicture(orgPicture);
  }, [orgPicture, glassEnabled, direct]);

  // At resScale < 1 the Skia view's LAYOUT is shrunk (that is what shrinks
  // its native backing surface) and the compositor scales it back up around
  // its center; left/top place the scaled result exactly over the wrapper.
  // Soft additive glow upsamples gracefully — sharp specks are the tell, and
  // the owner judges that via the HUD's res chip.
  const canvasStyle: ViewStyle =
    resScale === 1
      ? { width: W, height: H, backgroundColor: 'black' }
      : {
          position: 'absolute',
          left: (W - W * resScale) / 2,
          top: (H - H * resScale) / 2,
          width: W * resScale,
          height: H * resScale,
          backgroundColor: 'black',
          transform: [{ scale: 1 / resScale }],
        };

  return (
    <View
      pointerEvents="none"
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 0 && height > 0 && (width !== W || height !== H)) {
          setSize({ w: Math.round(width), h: Math.round(height) });
        }
      }}
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        overflow: 'hidden',
        backgroundColor: 'black',
      }}
    >
      {/* backgroundColor black is required: additive glow over pure black.
          Glass panels are NOT drawn here — each GlassCard renders its own
          blurred window onto this same picture (see GlassBackdrop.tsx). */}
      {direct ? (
        <SkiaPictureView ref={pvRef} mode="default" style={canvasStyle} />
      ) : (
        <Canvas style={canvasStyle}>
          {viewPicture && <Picture picture={viewPicture} />}
        </Canvas>
      )}
    </View>
  );
}

export default SkiaFermentationScene;
