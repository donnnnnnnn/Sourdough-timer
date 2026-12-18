/**
 * perfFlags — runtime switches for animation-performance experiments, plus
 * the frame-pacing stats the dev perf HUD displays.
 *
 * Why this exists: every optimization so far was reasoned from first
 * principles because we can't profile a Pixel 9 from the cloud. This module
 * lets the OWNER run the experiments: each non-pixel-identical change ships
 * behind a flag here, togglable live from the hidden perf HUD (long-press
 * the faint "· perf ·" label at the bottom of the timer screen), so an A/B
 * comparison costs seconds instead of a 35-minute build cycle.
 *
 * The flags:
 *   renderer     'direct' = the scene records its SkPicture and hands it to
 *                the native Skia view imperatively (2 JSI calls/frame, zero
 *                React). 'react' = build #22's path (setState 60×/s → React
 *                render → declarative <Canvas>). Pixel-identical output; the
 *                toggle exists as a safety fallback, and the scene auto-flips
 *                to 'react' if the direct path throws (see noteDirectFallback).
 *   glow         'mask' = MaskFilter blur halos (build #22 look, exact).
 *                'grad' = cached radial-gradient discs approximating the same
 *                blur — cheaper for the GPU, NOT pixel-identical. Owner A/Bs.
 *   resScale     1 = full-resolution scene canvas. 0.75 = the scene renders
 *                at 75% size and is scaled back up by the compositor (~44%
 *                less GPU fill for the 60fps fullscreen pass). Soft additive
 *                glow tolerates upscaling well, but it is NOT pixel-identical
 *                — sharp specks/rim highlights are the tell. Owner A/Bs.
 *   cull         true = skip draws whose alpha lands below ~1.2% (additive,
 *                over black: at most ~3/255 on any pixel — sub-visible, but
 *                by the letter of the law not pixel-identical, so togglable).
 *   strand       'mask' = gluten strands are stroked paths with a MaskFilter
 *                blur (build #22 look, exact). 'stack' = the same path stroked
 *                three times at widening widths / falling alphas, no mask.
 *                Why it matters: Skia's GPU backend only has an analytic fast
 *                path for blurring FILLED rects / round-rects / circles. A
 *                blurred stroked PATH goes the slow way — rasterize a coverage
 *                mask into an offscreen target, Gaussian-blur it in one or
 *                two more passes, then composite — i.e. several render-target
 *                switches per strand, ~35 strands, 60×/s, plus once more in
 *                every glass-pane replay. Not pixel-identical. Owner A/Bs.
 *   ring         'mask' = blurred stroked circles (yeast membranes, bud scars,
 *                amylase toroids, bubble films) via MaskFilter — exact.
 *                'grad' = a cached radial-gradient annulus sampled from the
 *                exact blurred-ring profile (13 stops), one quad draw, no
 *                offscreen mask. Same GPU reason as `strand` (Skia's own
 *                source carries the note "TODO: we could handle blurred
 *                stroked circles" — today they take the slow mask path).
 *                Not pixel-identical. Owner A/Bs.
 *   pane         'react' = glass panes redraw through the declarative
 *                <Canvas> (build #22-25 path: React render → scene-graph
 *                visit → reanimated worklet replay on the main thread →
 *                picture). 'direct' = the pane records its own tiny picture
 *                (band clip → blur layer → scene replay → tint) on the JS
 *                thread and hands it to a bare SkiaPictureView, exactly like
 *                the scene's direct renderer. Pixel-identical if it renders:
 *                the declarative layer blur is `paint.setImageFilter(blur)`
 *                + `canvas.saveLayer(paint)` recorded into a picture on the
 *                UI thread (sksg/Recorder/Player.js), and this does the same
 *                two calls on the JS thread. Default 'react' (proven on
 *                device); the pane flips itself back if the direct path
 *                throws (notePaneFallback).
 *   paneRes      1 = pane canvases at full device resolution. 0.5 = each pane
 *                surface is laid out at half size and scaled ×2 by the
 *                compositor. A pane only ever shows BLURRED content (σ ≥ 8
 *                device px) plus flat fills, so a bilinear ×2 upscale has
 *                nothing sharp to soften — but 4× fewer pixels to clear,
 *                fill, blur and present per pane redraw. Not bit-identical,
 *                so owner A/Bs.
 *   glass        'on' = normal frosted panes. 'plain' = panes skip the blur
 *                layer and scene replay entirely (base + tint only). PURELY
 *                DIAGNOSTIC: if fps jumps to 60 with 'plain', the panes are
 *                the bottleneck; if it doesn't move, the scene is.
 *   film         Combine bubble fill and rim in one gradient, move the glint.
 *   bend         Align violet rods and split details to the chain curve.
 *   grain        Give existing amber specks depth as the cell rocks.
 *   scope        Replace both organism layers with a magnified darkfield view.
 *   real         Enable all four realism options within scope.
 *   bran         Show the layered coat in whole-grain scope layouts.
 *   bake         Within scope: draw the gluten fibres, the background
 *                bacteria and the wide wall strokes from coverage masks
 *                cached per layout (components/scopeBake.ts) instead of
 *                re-rasterising ~45 large paths on the CPU every frame.
 *                About 5× less Skia CPU per frame in the CanvasKit probe.
 *                Not pixel-identical (thin fibres soften by up to half a
 *                device pixel; mean change ~1/255), and the cached-image
 *                path is not yet verified on a device, so it defaults off.
 *                The chip shows the cache state: waiting → baking → on, or
 *                failed (it then draws vectors as before).
 *   demoProgress null = live timer drives the scene. A number (0..1) forces
 *                the scene to that bulk progress so late-bulk performance can
 *                be tested in seconds without running a real 5-hour bulk.
 *                HUD-only; never persisted.
 *   hud          Show the frame-pacing HUD overlay.
 *
 * Plain module store (same pattern as glassStage): no React state, so the
 * 60fps writer paths never trigger renders. The HUD and the scene subscribe
 * for the rare toggle events.
 */

import { Platform } from 'react-native';

export interface PerfFlags {
  renderer: 'direct' | 'react';
  glow: 'mask' | 'grad';
  resScale: 1 | 0.75;
  cull: boolean;
  strand: 'mask' | 'stack';
  ring: 'mask' | 'grad';
  pane: 'react' | 'direct';
  paneRes: 1 | 0.5;
  glass: 'on' | 'plain';
  film: boolean;
  bend: boolean;
  grain: boolean;
  scope: boolean;
  real: boolean;
  bran: boolean;
  bake: boolean;
  demoProgress: number | null;
  hud: boolean;
}

const DEFAULTS: PerfFlags = {
  // The direct path talks to the native Skia view API; on web that global
  // may not exist, so web keeps the declarative React path from the start.
  renderer: Platform.OS === 'web' ? 'react' : 'direct',
  // Build #24 A/B evidence (Pixel 9, sim:bulk 85%):
  //   cull ON: fps 35, worst 58.6ms, js-work 3.68ms avg
  //   cull OFF: fps 31, worst 76.2ms, js-work 5.25ms avg
  //   glow mask > grad (owner: "looks better", no fps gain from grad)
  //   res 100% >= 75% (75% showed no improvement, possibly compositor cost)
  glow: 'mask',
  resScale: 1,
  cull: true,
  // Build #26 experiments — every one defaults to the pixel-identical /
  // device-proven setting per the owner's standing rule. The recommended
  // order to try them is in docs/ANIMATION-SESSION-GUIDE.md ("Build #26").
  strand: 'mask',
  ring: 'mask',
  pane: 'react',
  paneRes: 1,
  glass: 'on',
  film: false,
  bend: false,
  grain: false,
  scope: false,
  real: false,
  // Both on since Dec 2026: Donn accepted bake's slight fibre softening
  // (docs/animation-ideas/scope/perf-pass-fable.md) and asked for the bran
  // coat. They only act inside scope, which stays off by default. If bake
  // fails on a device it switches itself off and the HUD chip says so.
  bran: true,
  bake: true,
  demoProgress: null,
  hud: false,
};

let flags: PerfFlags = { ...DEFAULTS };
let version = 0;
const listeners = new Set<() => void>();

export function getPerfFlags(): PerfFlags {
  return flags;
}

/** Monotonic counter bumped on every change — cheap useSyncExternalStore key. */
export function getPerfFlagsVersion(): number {
  return version;
}

export function setPerfFlags(patch: Partial<PerfFlags>): void {
  flags = { ...flags, ...patch };
  version += 1;
  for (const l of listeners) l();
}

export function subscribePerfFlags(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

// If the direct renderer throws at runtime the scene flips itself back to
// the React path (build #22 behavior) instead of crashing, and records why
// here so the HUD can show it and the owner can report it.
let directFallbackReason: string | null = null;

export function noteDirectFallback(reason: string): void {
  directFallbackReason = reason;
  setPerfFlags({ renderer: 'react' });
}

export function getDirectFallbackReason(): string | null {
  return directFallbackReason;
}

// Same safety net for the pane-side direct renderer.
let paneFallbackReason: string | null = null;

export function notePaneFallback(reason: string): void {
  paneFallbackReason = reason;
  setPerfFlags({ pane: 'react' });
}

export function getPaneFallbackReason(): string | null {
  return paneFallbackReason;
}

// ── Frame-pacing stats ───────────────────────────────────────────────────────
// The scene's animation loop calls noteFrame() every accepted tick — plain
// field writes, zero allocation, so measuring never perturbs what's measured.
// Once per second the window rolls into `perfSnap`, which the HUD polls at
// 1Hz. Thresholds: at a 60fps target the budget is 16.7ms; >20ms means the
// JS tick missed at least one 120Hz vsync ("late"), >34ms is a visibly
// dropped frame ("hitch").

export const perfSnap = {
  fps: 0,
  worstMs: 0,
  late: 0, // ticks >20ms in the last window
  hitch: 0, // ticks >34ms in the last window
  workAvgMs: 0, // JS record+publish cost per frame, window average
  workMaxMs: 0,
  totalLate: 0, // session totals since mount
  totalHitch: 0,
  paneRedraws: 0, // glass-pane redraws in the last window (all panes)
  paneWorkAvgMs: 0, // JS cost per pane redraw (direct pane path only)
  updatedAt: 0,
};

const win = {
  startTs: 0,
  frames: 0,
  worstMs: 0,
  late: 0,
  hitch: 0,
  workSum: 0,
  workMax: 0,
  workN: 0,
  paneN: 0,
  paneWorkSum: 0,
  paneWorkN: 0,
};

/**
 * @param ts       rAF timestamp (ms) of this accepted tick
 * @param deltaMs  time since the previous accepted tick
 * @param workMs   JS time spent recording/publishing this frame (-1 = unknown)
 */
export function noteFrame(ts: number, deltaMs: number, workMs: number): void {
  if (win.startTs === 0) {
    win.startTs = ts;
    return; // first tick has no meaningful delta
  }
  win.frames += 1;
  if (deltaMs > win.worstMs) win.worstMs = deltaMs;
  if (deltaMs > 20) win.late += 1;
  if (deltaMs > 34) win.hitch += 1;
  if (workMs >= 0) {
    win.workSum += workMs;
    if (workMs > win.workMax) win.workMax = workMs;
    win.workN += 1;
  }
  const span = ts - win.startTs;
  if (span >= 1000) {
    perfSnap.fps = Math.round((win.frames * 1000) / span);
    perfSnap.worstMs = Math.round(win.worstMs * 10) / 10;
    perfSnap.late = win.late;
    perfSnap.hitch = win.hitch;
    perfSnap.workAvgMs = win.workN ? Math.round((win.workSum / win.workN) * 100) / 100 : 0;
    perfSnap.workMaxMs = Math.round(win.workMax * 100) / 100;
    perfSnap.totalLate += win.late;
    perfSnap.totalHitch += win.hitch;
    perfSnap.paneRedraws = Math.round((win.paneN * 1000) / span);
    perfSnap.paneWorkAvgMs = win.paneWorkN
      ? Math.round((win.paneWorkSum / win.paneWorkN) * 100) / 100
      : 0;
    perfSnap.updatedAt = Date.now();
    win.startTs = ts;
    win.frames = 0;
    win.worstMs = 0;
    win.late = 0;
    win.hitch = 0;
    win.workSum = 0;
    win.workMax = 0;
    win.workN = 0;
    win.paneN = 0;
    win.paneWorkSum = 0;
    win.paneWorkN = 0;
  }
}

/**
 * Called by a glass pane each time it actually redraws.
 * @param workMs  JS time spent recording the pane picture (-1 = react path,
 *                where the cost lands in React's own render pass)
 */
export function notePaneRedraw(workMs: number): void {
  win.paneN += 1;
  if (workMs >= 0) {
    win.paneWorkSum += workMs;
    win.paneWorkN += 1;
  }
}
