# Scope scene: performance pass (December 2026)

Branch `claude/scope-perf-fable`. Baseline is `82ded3e`.

## Short version

- The scope scene is slow because of **drawing, not JavaScript**. Recording a
  frame takes under 1 ms. Turning it into pixels takes 40–50 ms of Skia's own
  CPU work, before the GPU fills anything.
- Three layers cause 85% of that: the gluten fibres, the background bacteria
  and the stacked wall strokes. Skia cannot draw big, complex, anti-aliased
  shapes on the GPU. It redraws each one on the CPU as a greyscale stencil
  ("coverage mask") and uploads it, about 55 times per frame.
- New, **off by default**: a perf flag called `bake`. It keeps those stencils
  between frames and only redoes them when the dough layout changes. Skia's
  CPU work per frame drops about **4–5×** (46 ms → 10 ms at 100% of plan in
  the test browser).
- With `bake` off the scene is **pixel-identical** to before (diff 0 on all
  eight stills). With it on, the average pixel changes by about 1 colour
  step in 255; thin fibres soften very slightly. That is a look change,
  however small, so it needs Donn's sign-off and a Pixel 9 check.
- I found **no pixel-identical change that pays**. Details under "Tried and
  dropped".
- The browser preview page now skips anything scrolled out of view, and has
  switches for the cache and for pausing the Before phone.

## How it was measured

`tools/scope-preview/probe.cjs` (new) drives `probe.html` in headless
Chromium. It runs the app's real drawing code on CanvasKit, the same Skia
the phone uses, compiled for the browser.

Three numbers per frame, all at 390 × 844 points and 2× pixels:

| Column | What it is | Why it matters |
|---|---|---|
| Software | Whole frame on a CPU-only canvas | Asked for in the brief. Only describes browsers with no WebGL. |
| WebGL | Draw, then wait for the GPU to finish | Here the "GPU" is SwiftShader, a software stand-in, so pixel filling is far slower than on any real GPU. |
| Skia CPU | The part of WebGL spent inside Skia before the GPU starts | Same work on a real GPU. On Android it runs on the main thread, which also drives the animation clock. **This is the number to watch.** |

This container has no GPU and no phone. Nothing here is a Pixel 9 number.
The browser build of Skia is also slower than the native one, so compare
rows with each other, not with the 16.7 ms a 60 fps frame allows.

## Results

### Whole frame, per stage

| % of plan | Software, before | WebGL, before | WebGL, `bake` | Skia CPU, before | Skia CPU, `bake` |
|---|---|---|---|---|---|
| 10% | 267 ms | 229 ms | 180 ms | 42.8 ms | 8.2 ms |
| 50% | 310 ms | 258 ms | 212 ms | 42.5 ms | 7.8 ms |
| 100% | 362 ms | 280 ms | 260 ms | 45.7 ms | 9.8 ms |
| 130% | 344 ms | 306 ms | 255 ms | 49.8 ms | 10.9 ms |
| 160% | 290 ms | 284 ms | 250 ms | 47.4 ms | 10.4 ms |

Recording the frame in JavaScript: 0.5–0.9 ms at every stage, before and after.

Numbers vary by about ±1.5 ms between runs.

On a CPU-only canvas the cached masks are much **slower** (1.8–2.5 s per
frame), because that renderer evaluates the mask-times-gradient shader per
pixel in software. The preview page therefore refuses to turn the cache on
when it has no WebGL. This does not apply to the phone, which always has a GPU.

### Real frame pacing in the test browser

One phone, 2×, real `requestAnimationFrame` intervals over 4 s:

| % of plan | fps, before | fps, `bake` | Main-thread work per frame, before | with `bake` |
|---|---|---|---|---|
| 10% | 3.3 | 3.9 | 62.6 ms | 27.4 ms (includes building the cache) |
| 50% | 3.5 | 4.3 | 44.4 ms | 13.3 ms |
| 100% | 3.1 | 3.7 | 40.0 ms | 11.6 ms |
| 130% | 3.1 | 3.6 | 43.9 ms | 11.2 ms |
| 160% | 3.3 | 4.1 | 40.4 ms | 9.3 ms |

The frame rate barely moves here because this browser fills pixels in
software (about 17 ms per screenful, and the scene shades 14–17 screenfuls
of layered boxes). A real GPU does that part quickly; the main-thread
column is what a real GPU leaves behind.

The preview page itself (`measure.cjs`, 1× pixels, headless):

| Page | fps | After phone, ms per frame |
|---|---|---|
| Old page, both phones (drew all 8 cards even when scrolled away) | 3–4 | 16–24 |
| New page, both phones (cards skipped while off screen) | 3–5 | 15–21 |
| Before phone paused, cache off | 7 | 24.1 |
| Before phone paused, cache on | 10 | 6.7 |

### Where one frame goes, per layer (100% of plan)

| Layer | Software, before | Skia CPU, before | Skia CPU, `bake` |
|---|---|---|---|
| Foam (film, fibres, gas cells, wall strokes) | 161 ms | 28.8 ms | 6.6 ms |
| Background bacteria (`drawCrowd`) | 49 ms | 16.7 ms | 0.4 ms |
| Starch | 36 ms | 2.5 ms | 2.5 ms |
| Yeast cells | 52 ms | 1.3 ms | 1.3 ms |
| Slow rods | 3 ms | 0.5 ms | 0.5 ms |
| Fast pass (sharp rods, vignette) | 72 ms | 0.6 ms | 0.6 ms |

Finer still, before: fibre fills 20 ms, bacteria strokes 22 ms, the four
wall strokes 12 ms, gas fill 1.7 ms, rim reflections 1.7 ms.

The two biggest software items, the vignette (74 ms) and the film (71 ms),
are single full-screen gradients. They cost a GPU almost nothing
(0.1–0.3 ms of Skia CPU), so I left them alone.

Draw count at 100%: 236 → 227 with `bake` (unchanged with it off). The
limit is 300.

### Pixel differences

Before (`82ded3e`) against this branch, same instant, 780 × 1688 pixels.
Units are colour steps out of 255. "1×" averages each 2 × 2 block, which
is closer to what an eye resolves on a phone.

| Still | `bake` off: max / mean | `bake` on: max | mean | pixels off by more than 8 | max at 1× | mean at 1× |
|---|---|---|---|---|---|---|
| Typical, 50% | 0 / 0 | 47 | 1.03 | 2.9% | 22.8 | 0.68 |
| Typical, 100% | 0 / 0 | 55 | 1.14 | 3.2% | 28.3 | 0.74 |
| Typical, 130% | 0 / 0 | 47 | 1.05 | 2.6% | 20.5 | 0.68 |
| Typical, 160% | 0 / 0 | 41 | 1.01 | 2.4% | 17.8 | 0.65 |
| Protein 14.5% | 0 / 0 | 87 | 1.47 | 5.0% | 41.0 | 1.00 |
| Hydration 90% | 0 / 0 | 53 | 1.04 | 3.0% | 25.0 | 0.71 |
| Whole grain 100% | 0 / 0 | 62 | 1.26 | 3.8% | 32.8 | 0.79 |
| 88°F | 0 / 0 | 74 | 1.72 | 6.3% | 32.3 | 1.08 |

Per cached layer at 100% (foam only, the others drawn as before):

| Layer | max | mean | Verdict |
|---|---|---|---|
| Wide wall stroke | 4 | 0.02 | Indistinguishable |
| Soft glow (6 pt + 2.7 pt strokes) | 20 | 0.17 | Indistinguishable |
| Fibres, masks at 1.5× resolution | 56 | 0.65 | Thin strands very slightly softer |
| Rim line, if cached | 77 | 0.38 | Left as a vector stroke for this reason |
| Background bacteria | 40 | 0.53 | Edges very slightly softer |

Side by side at normal size I cannot tell the two apart. Zoomed 2×, the
fibres are a touch softer. The largest single-pixel differences sit on
hairline edges, where the two renderings anti-alias a sub-pixel sliver
differently.

To reproduce: `node tools/scope-preview/probe.cjs stills --bake --out DIR`
writes before, after and difference PNGs.

## What changed, and why

1. **`components/scopeBake.ts` (new) and the `bake` perf flag, default off.**
   For each patch of foam it stores three masks (fibres, wide wall stroke,
   glow strokes); for the bacteria, one mask per depth plane. Each frame
   draws a rectangle whose shader is the layer's own gradient multiplied by
   the mask, under the same transform, alpha and blend mode as the path it
   replaces. Motion, colour and timing code are untouched.
   - Masks are built on the JS thread, at most 4 ms per frame (always at
     least one mask), starting once a layout has been on screen for 20
     frames. Scrubbing the HUD's sim steps or the preview slider never
     builds any. A new layout draws as vectors until its masks are ready.
   - The bacteria masks survive layout steps, since those paths do not change.
   - Masks are ordinary CPU images, not GPU surfaces. The guide's Build #26
     §4 explains why a GPU surface made on the JS thread fails on Android.
   - Any error switches the cache off for the session and the scene draws
     as before. The HUD chip shows `waiting`, `baking`, `on` or `failed`.
   - Memory in the probe at 2×: 14–15 MB for 25 masks. A Pixel 9 has
     about 1.7× the pixels, so expect roughly 25 MB, plus the same again
     as GPU textures. (Estimate. Not measured on a phone.)
   - Building all 25 masks takes about 0.4 s of JS time in the probe,
     spread over about 25 frames. The slowest single mask took 50–80 ms
     there; the browser build has to copy pixels in JavaScript, which the
     native build should not need. Unmeasured on a phone.
2. **`drawFoam` and `drawCrowd` in `scopeScene.ts`** take the mask where one
   exists and fall back to the path otherwise, layer by layer. Bran is not
   touched. With the flag off they run the same calls in the same order.
3. **Preview page.** Phones and glossary cards are only drawn while on
   screen. New switches: "Cached layers" (also `?bake=1`) and "Before
   phone: drawn / paused". The status line shows the cache state.
4. **Tools.** `probe.cjs` / `probe.html` (layers, draws, stills, run).
   `measure.cjs` takes any URL parameters. `scope-check.cjs` loads the new
   module and asserts the flag defaults to off.

## Tried and dropped

- **Pre-stroking the bacteria paths** into fill outlines at build time.
  Saved 8–22% of one 22 ms item, and is not guaranteed pixel-identical
  (I did not measure its diff). Not worth it.
- **Skia's own mask cache.** It only reuses a mask when the transform is
  unchanged apart from a whole-pixel shift. The stage drifts and every patch
  breathes each frame, so it never hits. Snapping motion to whole pixels to
  make it hit would visibly stutter.
- **Merging strokes into one path per colour and alpha.** Each patch has its
  own stretch transform, so merging needs a new path every frame, which the
  rules forbid. The cache does the equivalent merge inside a mask instead
  (two glow strokes → one mask, wide + core bacteria strokes → one mask).
- **Sharper mask sampling.** Bicubic filtering was worse than simply using
  1.5× resolution on the fibres. 2× resolution was no better than 1.5× for
  four-ninths more memory.
- **Caching the rim line.** Saves 2.7 ms, costs the largest visible
  difference. Left as a vector.
- **Feeding the mask to Skia as an 8-bit image with the gradient on the
  paint.** The gradient then follows the image's pixels instead of the
  canvas, which shifted the rim and bacteria colours. Replaced by the
  blended shader.
- **Culling off-screen elements.** Not pursued: the costly shapes are whole
  patches that straddle the screen edge, not separate off-screen items.
  The masks are clipped to the viewport plus 48 pt.
- **Lowering the update rate of slow layers.** The slow picture is already
  re-recorded every 2–3 frames, and recording was never the cost. Skia still
  has to rasterise the replayed picture on every frame.
- **Vignette and film gradients.** Expensive only on a CPU canvas.

## Still to check on the Pixel 9

Long-press **· perf ·**, set `sim` to `bulk 85%`, turn `scope` on, wait three
seconds, screenshot the HUD. Then tap **bake** and repeat.

1. Does the chip go `waiting` → `baking` → `on` within a couple of seconds?
   If it says `failed`, the scene is drawing the old way: report that.
2. Do the fibres, the purple background bacteria and the wall glow all
   still appear, in the right colours? A missing layer would mean cached
   images do not draw inside a recorded picture on this phone.
3. fps, worst ms, late/s and hitch/s with `bake` off and on.
4. Does it look the same? Flip `bake` off → on → off at rest and compare the
   thin amber fibres and the edges of the soft purple rods.
5. Leave a live bulk running for a few minutes. Every 0.5% of plan the
   layout changes; the scene draws vectors for about a second and then
   rebuilds its masks. Look for a hitch or a visible pop at that moment.
6. Scroll with the glass panes over the scene: do the panes still frost
   the cached layers?
7. Try `res 75%` together with `bake`.

If it passes and Donn accepts the look, `bake` can default to on in
`components/perfFlags.ts` (one line).

## Not done

- No Pixel 9 run and no real-GPU browser run.
- GPU fill (about 14 screenfuls of blended boxes per frame) is unchanged
  apart from three fewer layers. If the Pixel is still short of 60 fps with
  `bake` on, that is the next thing to measure.
