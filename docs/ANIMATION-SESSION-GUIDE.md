# Animation Session Guide

Reference for any session working on the fullscreen Skia fermentation scene,
glass panels, or the frosted-glass tuner. Read this BEFORE touching animation
code — it records hard-won constraints that cost real build cycles to learn.

---

## Architecture overview (glass-in-card, July 12 2026)

```
app/(tabs)/index.tsx
├── SafeSkiaFermentationScene   ← error boundary + lazy require
│     └── SkiaFermentationScene ← organisms only; publishes its per-frame
│                                  SkPicture via glassStage
├── GlassStageProvider          ← context with contentNode + measureTick
│     └── GlassCard (×3)        ← hosts its OWN small canvas...
│           └── GlassBackdrop   ← ...that replays the published picture
│                                  through a declarative layer blur
└── ScrollView (onScroll → setScrollY)
```

The glass pane lives INSIDE each card, so native scrolling moves card and
glass together — alignment is structural, not synchronized. The fullscreen
scene knows nothing about panels anymore. The measured card position + live
scroll offset only choose WHICH slice of the scene shows through the blur
(stale values there are imperceptible in a blurred abstract field; they can
no longer misplace the pane).

### File map

| File | What it does |
|------|-------------|
| `components/SkiaFermentationScene.tsx` | Organisms/glow scene. Records one SkPicture per frame and publishes it via `glassStage.publishScenePicture`. Two renderer paths: `direct` (default — hands the picture to the native Skia view imperatively, zero React per frame) and `react` (build #22 declarative fallback). See "The direct renderer" below. |
| `components/GlassBackdrop.tsx` | The frosted pane inside a card: opaque black base → blurred replay of the scene picture (declarative `Group layer` blur) → tint → sheen. Staggered/widening refresh (~8-15fps per pane). |
| `components/GlassCard.tsx` | RN `<View>` wrapper; lazy-`require()`s GlassBackdrop (never a static Skia import — module-eval crash history) behind a silent error boundary, measures its scroll-content position for the slice offset. |
| `components/glassStage.ts` | Module-level bridge (not React state): `contentTop`/`scrollY` setters+getters and the scene-picture pub/sub channel. No re-render storm on scroll. |
| `components/perfFlags.ts` | Module-level store for the perf A/B toggles (renderer / glow / resScale / cull / sim) + the frame-pacing stats the scene loop writes. |
| `components/PerfHud.tsx` | Hidden dev overlay: fps/worst-tick/late/hitch/js-work/GC readout + live A/B chips. Toggled by long-pressing the faint "· perf ·" label at the very bottom of the timer screen. |
| `components/SkiaErrorBoundary.tsx` | Error boundary + lazy `require()` so a scene crash never kills the app. |
| `components/theme.ts` | Shared palette: `C.glassBorder`, `C.glassSheen`, etc. |
| `tools/frosted-glass-tuner.html` | Standalone design tool — open in browser, sliders for per-panel opacity + blur, phone mockup with a canvas scene. |
| `docs/SKIA-HANDOFF.md` | Full investigation history: worklet crash, every failed glass-blur approach. |
| `docs/ANIMATION-OPTIMIZATION-HANDOFF.md` | Optimization-pass state: what each build changed, owner verdicts, ranked next directions. |

---

## The direct renderer & perf HUD (July 18 2026, build #23)

### Why the declarative path was expensive (measured from library source)

On Skia 2.6.2 with reanimated installed, EVERY commit to a declarative
`<Canvas>` runs `sksg/Container.native.js → NativeReanimatedContainer.redraw()`:
it re-builds a `ReanimatedRecorder`, re-visits the whole scene-graph, and
dispatches a `runOnUI` worklet that replays the recorder into a second
picture before `setJsiProperty(nativeId, 'picture', …)` hands it to the
view. The scene was paying that machinery — plus a full React render +
commit + effect pass — 60×/s just to swap one picture prop on a tree whose
shape never changes.

### What the direct path does instead

`SkiaFermentationScene` now mounts a bare `<SkiaPictureView>` (exported by
RN Skia; it's the same native component `<Canvas>` uses) and its rAF loop
does, per frame:

```
record SkPicture (slow/fast split, unchanged)
SkiaViewApi.setJsiProperty(view.nativeId, 'picture', pic)   // JSI call
SkiaViewApi.requestRedraw(view.nativeId)                    // JSI call
glassStage.publishScenePicture(pic)
```

— the exact two calls `SkiaPictureView` itself makes internally, zero React,
zero scene-graph, zero runOnUI. The React/declarative pipeline is kept whole
behind `perfFlags.renderer = 'react'` (HUD chip "draw"), and the scene
auto-falls-back to it if the direct loop ever throws (the throw happens
outside React, where SkiaErrorBoundary can't see it, so the loop try/catches
everything and calls `noteDirectFallback`). Glass panes are untouched: their
blur NEEDS the declarative `Group layer` path (blur inside a recorded
picture doesn't render on this device — constraint 3).

### The perf HUD (owner-facing evidence tool)

Long-press the faint **"· perf ·"** label at the very bottom of the timer
screen (600ms) to toggle a small overlay showing, once per second:

- `fps` — accepted 60fps-gate ticks per second (JS thread health)
- `worst` — worst tick-to-tick gap in the last second
- `late/s`, `hitch/s` — ticks >20ms / >34ms (a hitch = visibly dropped frame)
- `js work` — ms spent recording+publishing per frame (avg / max)
- `gc +N/s` — Hermes GC collections per second, when the runtime exposes them
- session totals for late/hitch

How to read it: **numbers clean but the eye sees jank → GPU-bound** (flip
the `glow`/`res` chips); **worst-tick spikes with low js work → GC or other
JS-thread work** (check the gc counter); **js work itself high → recording
cost** (the slow/fast split needs another turn of the screw). A screenshot
of the HUD is a complete profiling report.

Chips (each flips a `perfFlags` value live, no rebuild):

| Chip | Values | What it tests |
|------|--------|---------------|
| `draw` | direct / react | React-bypass renderer vs build #22 pipeline. Pixel-identical output; direct should feel smoother or equal. |
| `glow` | mask / grad | MaskFilter halos vs cached radial-gradient discs (NOT pixel-identical — owner judges look + smoothness). |
| `res` | 100% / 75% | Scene canvas backing resolution (NOT pixel-identical — sharp specks are the tell; ~44% less GPU fill at 75%). |
| `cull` | on / off | Skip draws below ~1.2% alpha (≤ ~3/255 per pixel — sub-visible, confirmed by owner). **Default ON since build #24** (evidence: +4 fps, −18ms worst, no visual difference). |
| `strand` | mask / stack | (build #26) Gluten strands: MaskFilter-blurred stroke vs three stacked plain strokes fitted to the same profile. Removes ~35 offscreen mask passes per frame. NOT pixel-identical — owner judges. |
| `ring` | mask / grad | (build #26) Blurred stroked circles vs a cached radial-gradient annulus sampled from the exact profile (≤ 8.5% of peak error). Removes ~25 offscreen mask passes per frame. NOT pixel-identical — owner judges. |
| `pane` | react / direct | (build #26) Glass pane pipeline: declarative Canvas vs JS-recorded picture + SkiaPictureView (the scene's own trick). Pixel-identical IF the blur renders; auto-falls back on a throw. |
| `pane res` | 100% / 50% | (build #26) Pane surface backing resolution. Blurred content only, so visually identical; 4× fewer pixels per pane op. |
| `glass` | on / plain | (build #26) DIAGNOSTIC: `plain` = panes skip blur + replay. Splits the frame cost between panes and scene in one tap. |
| `scope` | off / on | Magnified darkfield scene. Off keeps the original scene and its film, bend and grain experiments. |
| `real` | off / on | With scope enabled, off uses Donn’s mix. On enables all four realism settings. |
| `sim` | live / bulk 85% / bulk 97% | Forces the scene to a late-bulk cast immediately — test the worst case without a 5-hour bake. Also un-dims the idle field while active. |

The `sim` chip only affects the SCENE (organism density/progress feeding
pane refresh periods); the real timer, captions and cards stay live.

---

## Astra’s microscope details (off by default)

Long-press **· perf ·**, choose **sim bulk 85%** and compare each chip
off → on → off with the other settings unchanged. Wait three seconds
after each tap, then compare several windows at rest and while scrolling.
Repeat at 97%. Watch for lower fps or higher worst ms, late/s, hitch/s
and JS work (avg/max) with similar panes/s. Check the first tap separately.
These are drawing costs. Pixel 9 frame times still need measuring.

### `film` — bubble rim

Look for a fine golden seam with a soft outer glow and a reflection
rocking near the upper left edge. The fast layer scales one fixed radial
gradient by bubble radius and fades it with the scratch paint. The existing
wobble moves the white dot. Size, position, timing and fade stay on the
original curves. Each visible bubble takes two draws instead of three,
including on pane replay. The gradient covers a disc of radius 1.6 times
the bubble radius. It replaces the fill and one masked stroke (or one
gradient ring with `ring:grad`). Other rings still follow the ring chip.

### `bend` — curved violet chains

Watch the ends of a long violet chain as it turns. Each rod follows the
local slope of the same curve that places its center. A split rod’s two
halves and dividing line turn together. Centers, counts, paths of the green
specks and division state stay unchanged. Layout stores one angle per rod.
Slow recordings share one sine/cosine pair per chain for center placement
and use an extra pair only for an angled split rod. The same rotations
are recorded with new angles. Draw and blur counts stay fixed on replay.

### `grain` — depth in amber cells

Watch the flecks just inside a large gold cell. Larger flecks catch a
paler light and slide slightly against smaller ones as the cell breathes.
Layout caches directions and eight signed depth values per cell using
the existing seeded samples. One shared tilt per cell moves each grain by
at most 9% of the cell radius. There is no per-grain trigonometry during
recording. The original dot count, sizes, alpha cutoff, blur passes and
replay draw counts are unchanged. The motion is an optical effect only.

### Local drawing check

CanvasKit, 411 × 760, default inputs without folds, 7.5 seconds into the
animation. Counts include one slow and one fast pass, excluding cards.

| Bulk | Original | film alone | bend alone | grain alone |
|------|---------:|-----------:|-----------:|------------:|
| 50% | 458 | 447 | 458 | 458 |
| 85% | 418 | 414 | 418 | 418 |
| 97% | 302 | 299 | 302 | 302 |

With all three off, warmed-up frames matched `47da490` at these points
and at 0% and 6%. All eight switch combinations also rendered at 85% and
97% with both the default settings and gradient rings/glows, stacked
strands and culling off. This check does not measure Android frame pacing.

---

## Astra round 2 — `scope` (off by default)

Long-press **· perf ·**, choose **sim bulk 85%**, then tap **scope**.
Look for a tall opening above the central gold cells. At 97% another
pair joins below them and the right edge opens up. The violet chains
flex along the walls. Check scope off → on → off at each stage, both
still and scrolling. Keep the other chips fixed. Check the first tap
separately, then compare fps, worst ms, late/s, hitch/s and JS work
at similar panes/s after three seconds.

With **scope** on, toggle **real** off → on → off. Look for much less
motion in the sharp chains and thicker walls. Both settings keep the
crowded lilac pairs and the wider range of air pocket sizes. Both chips default to off.

### [Review 4](animation-ideas/scope/claude-review-4.md) — the baker’s clock

Only live bulk with scope enabled uses `scopeProgress(elapsed / planned)`.
Linear segments join (0%, 0%), (100%, 56%), (120%, 65%) and (160%, 100%).
Review 6 rounds live plan time before the rise adjustment and clamps
the adjusted fraction to 0–160%. The default recipe reaches Peak Bulk at the planned
finish and the model labels it over-fermented around 118% of the plan.
These are visual choices. The timer, dough model, other scene and HUD
simulation keep their existing clocks. **Sim 85%** still means 85% on
the model curve.

- Early on, look for three big pockets among small ones. This borrows
  the look of a cut loaf, including holes normally associated with baking.
- At the planned finish, the walls glisten, the network is intact and
  the strongest axis swells about 5.3% every five seconds.
- Past the target, four pairs merge in stages. The other pockets
  shrink unevenly, fibres bow and fray and the breath eases to 3.4%
  every 6.6 seconds. The film opacity stays between 76% and 100%.

The [science audit](animation-ideas/scope/science-audit.md) records the
evidence and artistic choices. The reference books are still pending.
For the browser, call `setScopeRealism` with any subset of `sizeSpread`,
`bacteria`, `rodMotion` and `walls`. Read back with `getScopeRealism()`,
then rebuild the field and layout. Settings belong to the new field.
The phone uses the module defaults unless **real** is on.
On the 100% still, a sample along neighbouring site centres within
154 pt of each other gave mean wall gaps of about 32% of the mean
cell width in beautiful mode and 49% in realistic mode after review 5.

### [Review 5](animation-ideas/scope/claude-review-5.md) — reading the crumb

- From 25% to 70% of plan, three existing cells stretch along open
  diagonals. At 50% their long axes measure 2.6–2.9 times the mean
  diameter of nearby cells in beautiful mode. Their short axes fill
  out as the surrounding cells catch up by 85%.
- At 115% the fibres start to sag. At 130% one seam has opened, two
  patches have tightened and five cells there are 22–25% smaller than
  at peak in beautiful mode. Fibre opacity is down 25%, rim brightness
  down 20% and the breath takes 6.1 seconds. Three seams are open at
  145% and four at 160%. Opposing offsets on cubic curves give slack
  fibres an S bend. All contour and fibre changes happen at layout.
- With realistic walls, the film brightens and the fibre bundles widen.
  Site spacing limits the few pinched contacts. Realistic size spread
  makes smaller sites lag progressively. Both limits also guide placement
  of the [background chains](animation-ideas/scope/plan-100-beautiful-wall-2x.png).
  The crop replays a 200 × 190 pt area at twice the still magnification.

### Scope review 6A

Earlier fibre buckling and local shrinkage accompany a roughly 10% loss of
rim light at 115%. The first pair pulls toward its shared bisector before
opening. At 25–70% the three long axes span 2–3 neighbouring cell widths.
All changes reuse the existing layout paths and draw passes. Review 6 stills
use 390 × 844 in docs/animation-ideas/scope/review-6.

### Scope review 6B

The bake seed controls field reflections, site and specimen offsets, pockets,
slump locations, seam order and timing, starter vigour and wall colonies.
A layout-only clearance and bidirectional merge check rejects candidates
before path creation. After eight misses use the original anchors. Run
`node tools/scope-check.cjs --seeds` for the more expensive CanvasKit check
of 50 seeds in beautiful, realistic and mixed modes, with peak and fully torn masks and all 201 steps
forward and back. Crowd motion samples the same long noise table as the
other layers. At 6.5 samples/s its shortest repeat exceeds 157 seconds.
No additional draws or per-frame paths.

### [Scope review 6C](animation-ideas/scope/claude-review-6.md)

Use `buildScope(width, height, settings, bake.seed)` once per field.
Feed `scopeDough(elapsed / planned, bake)` into `layoutScope(field, st, mood)`.
The timer passes the start timestamp, dial temperature, fold fractions and
rise marks. Live layouts update on input changes and half-percent plan
steps. The simulation buttons keep their model clock and default bake.

- The latest observation offsets estimated rise. Half the gap divided by
  local slope nudges the visual timeline by at most 15% of plan. The gas
  fraction is relative to 65% rise and saturates at the space reserved
  for each pocket. All of these rules are visual approximations.
- The plan already accounts for temperature. The dial changes yeast
  vigour, violet rod visibility and wall slack. The 5.4% stretch ceiling
  protects clearance. A warm colony adds one cached path and up to one
  stroke per slow picture. The other layers keep their draw passes.
- Early folds reduce the excess tunnel width. Unfolded dough retains
  irregular pockets at peak. Each fold settles over 3% of plan, with
  a brief dip and brighter, straighter fibres. The fold events also
  reach the unmodified dough model.

[Review 6 stills](animation-ideas/scope/review-6) include the default field
at 50%, 100% and 115%, four folds at 10/20/30/40%, the 68 and 88 °F
comparison and seeds 1–3. Time-zero draws match 545fbb1 in both modes
at 50/100/130/160% (238/249/257/272). These are CanvasKit primitive counts.
Use `--inputs` to check folded fields at 68, 81 and 88 °F.

### [Scope review 7](animation-ideas/scope/claude-review-7.md)

With **scope** on and **real** off, the app uses realistic size spread and
bacteria count with beautiful rod motion and wall thickness. The preview
can set each switch independently. At 50/100/130/160% of plan the mixed
default costs **238/249/257/272** primitive draws at time zero. Extra rods
share the existing colony paths. Compare scrolling and stationary HUD
readings at equal pane rates, especially fps, worst ms, late/s, hitch/s
and JS work. CanvasKit cannot measure Pixel 9 frame pacing.

Pass the five optional numbers through `ScopeBake` to `scopeDough`. The
timer owns the plan. This branch leaves the store hookup to Claude.
The model still gets `DEFAULT_INPUTS` at 76 °F and the same folds.
Only the existing rise observation can nudge the plan fraction.
The [five stills](animation-ideas/scope/review-7) use seed zero at 390 × 844.

- At 75% water, 12.7% protein, 20% starter, 2% salt and no whole grain,
  the visual multipliers are neutral. The hydration ramp is divided by
  its 75% value (1.048). Wetter pockets expand within their reserved
  clearance, with thinner rims, more waviness and a looser breath.
- Weaker flour opens seams earlier and thins the fibre bundles. The
  field caches one alternate lattice and colony set for five or six
  merges. Only the extra pairs need new contour axes. Whole grain
  tightens pockets and advances tears. Amber flakes interrupt the
  bundles and cost one combined path and one slow draw when present.
- Starter changes early cell density, easing out between 40% and 80%
  of plan. Whole grain boosts violet colonies. Salt changes activity,
  strand alignment and pocket size. Combined visual multipliers are
  bounded at 0.5–1.8. These are art choices pending book verification.
- Between 90% and 99% model progress the last buds overlap the busiest
  rod chains. A cache of 33 additive gradient blends draws each partly
  focused small starch grain in one pass. It rounds focus to the nearest
  1/32 in that window. Other stages retain the original two passes.
  All geometry and shaders are built outside the frame loop.

At commit `9303b8e`, `--details` compared the five stills, checked timing
with marks and folds, and swept nine individual extremes plus three
combinations. Review 8 replaces those comparisons with the contact sheet.
The sweep checks mixed clearance at peak and full collapse, paths
forward and backward, all three draw modes and the late overlap at
half-percent intervals. Review 7 measured a 1 pt minimum gap and 290
peak draws against the 292 ceiling. The standard 50 seeds passed in
all three modes with a 1 pt minimum gap. Of those, 37 passed first
try, nine needed one retry and four needed two.

Use `--wet-seeds` for the tighter combination of 95% water, 9% protein,
40% starter and 1% salt at 81 °F. It checks all 50 mixed fields at
49% and 100% model progress, including the two extra weak-flour seams.
All 50 passed with a minimum measured gap of 0.25 pt.

### [Scope review 8](animation-ideas/scope/claude-review-8.md)

The [phone comparison](animation-ideas/scope/review-8.png) shows the
mixed **scope** setting with **real** off. Read across each row with
typical dough in the middle. Starter is shown at 30% of plan, all other
rows at 100%. The timer, rise correction, folds and model inputs are
unchanged. Claude connects the five optional fields to the store at merge.
These visual responses are art choices pending reference verification.

- At peak, the mean pocket radius across 28 sites is 0.697× typical
  at 60% water and 1.376× at 90%. Wet dough increases site spacing
  around the field centre. Inverse scaling keeps foreground yeast,
  starch and rods at their original size. Some peripheral sites move
  out of view. Each pocket stays inside its reserved space. Rounder
  contours, thicker rims and less movement distinguish stiff dough.
- Flour strength and salt control the number, length, alignment and
  brightness of fibres in each existing patch path. Weak walls sag at
  115%. Strong flour delays tears by up to 15% of plan, then catches
  up by collapse. Whole grain adds larger flakes and a warm film tint.
  The flakes and tint cost two slow draws total when present.
- Starter scales the early yeast and colony response from 0.5× to
  1.8×, limited to the nine available yeast sites. It fades out from
  40% to 80% of plan. Temperature biases the two Gaussian responses
  separately. Cool dough keeps gold yeast visible as violet rods dim.
  Salt and temperature change jitter speed without increasing travel.
  Motion and microbial multipliers are bounded at 0.45–1.9×.
- The same paths, gradients and split passes handle all settings.
  Wet layouts add a scale transform per pass. The frame loop uses
  scalar arithmetic for motion and density. At 50/100/130/160% the
  typical time-zero counts remain **238/249/257/272**. Compare fps,
  worst ms, late/s, hitch/s and JS work at equal pane rates, both
  stationary and scrolling. CanvasKit does not measure phone pacing.

At review 8, `node tools/scope-check.cjs --details` compared the 18 viewports
and review 7 peak, measured radii, and swept individual and combined
extremes. The busiest recipe is sampled every half-percent of plan.
See review 9 below for current sheet checks. Set `SCOPE_FONT` to a
bold TTF outside macOS. Use `--seeds` for all three modes and
`--wet-seeds` for the wet, weak-flour combination. The extreme sweep
measured **1 pt** minimum clearance and **291** peak draws against
a 300-draw ceiling. The 50-seed checks measured minima of **1 pt**
for typical dough and **1.25 pt** for wet, weak dough.

### [Scope review 9](animation-ideas/scope/claude-review-9.md)

The [half-size comparison](animation-ideas/scope/review-9.png) shows
14.5% protein and 3% salt at 50%, 100% and 130% of plan. The bottom row
compares weak flour with typical dough before and after the change.
All 16 unaffected review 8 panels match pixel for pixel, including
typical dough at peak.

Positive tension now puts tapered gold bundles along the final curved
walls. At layout time, `bindRim` offsets the quadratic controls along
the local outward normals. Each ribbon winds back on itself. The tips
stop on either side of a tear so a merged pocket stays open. Slack
and neutral dough retain the original bowed fibres. The existing
opaque gas fills cover all patches’ strands, including loose ends
during motion. The plan clock, tear timing and slow pass are unchanged.

Run `node tools/scope-check.cjs --details` for the recipe sweep and
50 seeded strong, salty layouts. The test isolates visible strand light
by comparing the real fibre and gas passes with gas alone. It measures
each transformed contour separately, including offscreen neighbours,
after removing 1.5 pt inside the rim. More than 0.1% in any cell fails.
Worst visible strand coverage was **0% across 12,405 cells** at
50%, 100%, 130% and 160% of plan. A temporary half-opacity gas fill
failed as expected at 0.191% for strong flour at peak.
Use `--details --sheet --write` to refresh just the review 9 sheet.

The fix adds no draws, clips or per-frame path construction. Typical
draws at 50/100/130/160% remain **238/249/257/272**, with **291**
at the busiest point of the recipe sweep. At 100% plan the median
CanvasKit CPU foam time was 62.0 → 60.1 ms for strong flour and
57.4 → 54.2 ms for high salt. Even the unchanged typical control
varied from 67.5 to 69.6 ms (ten alternating batches of 30 frames
at 390 × 844, after warmup, with other tests running). These noisy
desktop timings show no clear penalty. Check fps, worst ms, late/s,
hitch/s and JS work on the Pixel 9 at the same pane rate.

### [Scope review 10](animation-ideas/scope/claude-review-10.md)

Turn on **scope** and **bran** for a whole-grain recipe. Both chips and
**bake** default off. The browser preview enables the new coat for review.
The [half-size sheet](animation-ideas/scope/review-10.png) and
[2× crop](animation-ideas/scope/review-10-edge.png) come from
`node tools/scope-check.cjs --bran`. The coat stays out of view through
8% whole grain. At 10% every bake shows the corner. The intact grain
leads, then the torn strip enters around 50%. By 75% the flake spans
several gas cells. All 50 seeds keep the same geometry at each setting
in both normal and zoomed wet fields. The old tiny flakes are
gone even with the chip off. The recipe still affects tint, bacteria
and gas size. Zero-grain frames matched d787998 exactly in the 2× browser
probe at 50%, 100%, 130% and 160% of plan.

`scopeBran.ts` builds a translucent, striated outer coat and a torn strip
of granular chambers. Contrast falls towards the back of the coat.
The seed sets the entry corner, slope and contours. A layout translation
reveals more of the same cached image. A power curve compensates for
the roughly triangular visible area. The stage zoom is accounted for
at layout time. The colony paths reuse seeded chain positions and
replace covered chains from a reserve, keeping distant colonies still.
The same boundary excludes organisms and starch at layout time and
flattens the facing gas contours. A fan of strands narrows at one contact.
A difference clip keeps the moving foam off the coat. Gas fills occlude
the fan and other fibres. All shapes are illustrative, based on the review
and the bran consult's discussion of Noort et al. (2010) and Hemdane et al.
(2016). No dry zone, new rupture rule or clock change. The reference
directory contains a book index only. Book verification remains pending.

The initial 11 vector draws took 9.0/9.2 ms of Skia CPU with **bake**
off/on. The **bran** chip now owns one static RGBA mask in `scopeBake.ts`
independent of foam baking. It uses a CPU surface at field creation,
5.5 MiB at the probe's scale, capped at 14.1 MiB before GPU upload.
The slow picture reuses the mask for one draw. If the surface fails,
it falls back to the vectors. The isolated draw measured **0.1/0.1 ms**
in Chrome at 100% of plan, excluding initial rasterisation and the foam
clip. Run this after serving the preview, then repeat with `--bake`.

```
node tools/scope-preview/probe.cjs layers --plan 1 --cfg '{"dough":{"wholeGrain":1},"only":"foam.bran","n":40}'
```

Time-zero draws in sheet order were **249, 250, 239, 233**,
**226, 220, 211, 211**, then **204, 215, 198, 211**.
`--details` exercises the vector fallback, including the fan, and checks
the entire coat for visible strands. Zero crossings in 29,247 gas cells
or on the coat. The recipe sweep peaked at 295 draws. The 50-seed
`--seeds` and `--wet-seeds` runs retained 1 and 1.25 pt minimum clearance.
On Pixel 9 check the initial load and edges, then compare fps, worst ms,
late/s and hitch/s at rest and scrolling with **bran** off/on and **bake**
off/on at the same plan step. Browser measurements cannot establish
device frame pacing.

### How it draws

- [Claude’s second review](animation-ideas/scope/claude-review-2.md)
  replaces the separate bubbles and gluten sheets with a single foam.
  The scene compresses the gas cells to fit the eyepiece. Sizes and
  timing are illustrative. Only the README is in `docs/references/`,
  so the source marks the science for verification.
- In `components/scopeScene.ts`, `buildScope(width, height, settings, seed)` creates the
  field on enable, resize, new bake or a change to **real**. `components/scopeFoam.ts` relaxes 28
  jittered sites, including sites beyond the edges. Weighted Voronoi
  boundaries guide the slack fibres. Taut bundles follow the gas rims.
  The contour limits reserve room for starch, yeast, buds and moving chains. Typed arrays hold the radii,
  wall segments, poses, grain offsets and random walk.
- Call `layoutScope(field, st, mood)` when the dough state changes, normally
  every 0.5% of progress. It rebuilds three paths per patch.
  One contour path serves both dark interiors and luminous rims. The
  others hold the reflections and fibres. Inflation follows rise. Damage and lost integrity open the matrix.
  Four to six selected walls thin and pull apart over six percentage points
  each on the model curve. The opening
  follows progress in both directions. The timer and dough model
  are unchanged.
- [Review 3](animation-ideas/scope/claude-review-3.md) strengthens the
  diagonal wave. Each of seven patches expands most along an axis that
  swings by ±6°. The perpendicular stretch is 24% as large. The pivots
  keep crowded junctions clear. Long violet chains share their bend
  between both ends. Each tearing pair still moves as one patch.
- Pressure and gluten strength set the swell, with a 5.4% ceiling.
  Damage and lost integrity soften and slow it late. A clock shared
  across layouts advances the wave by elapsed time at the current rate
  to avoid a jump when progress changes. Seeded noise varies the timing.
  The fourth motion value brightens the rims on expansion and slides
  the existing reflections along them. This costs one extra translation
  per patch and a noise sample per visible long chain. The frame loop
  reuses the clock and four motion values per patch.
- The slow picture spends 50 draws on white-flour foam, up from eight in `d51c2ca`.
  One film spans the screen. Each patch draws its fibres, fills its dark
  cells, strokes the contours four times and adds reflections. The
  other slow draws cover silver starch, most rods and gold yeast. Up to
  nine mothers and four buds fit at peak. Sugar reveals chipped starch.
  Activity, fermentation and sugar affect fullness and budding. Acidity,
  activity and late damage affect the visible rod population.
- Four seeded paths hold the background rods. Supporting planes
  reserve the full gas contours, tear openings, peak stretch and drift.
  This lets the same chains stay in place as progress changes. Layout
  sets the visibility of each group from activity and acidity. The
  slow picture moves each group together. Four strokes give the soft
  background and brighter middle layer rounded caps and diffuse edges.
  A fifth stroke adds the later population and a sixth adds warm colonies. A cached mirrored gradient
  varies the light along the rods. The crowded setting shortens them
  slightly so individual pairs stay legible. No per-rod work for these
  paths during frame recording.
- The fast picture adds selected sharp rods, a source-over vignette and, when
  idle, a black wash. Both pictures use the same stage motion, with
  bounded parallax and jitter. The focus sweeps over roughly 11 seconds,
  mixing sharp and diffuse gradient profiles at up to two body draws
  per specimen. The scene reuses one scratch paint, cached shaders and
  paths without mask filters or recorded blur. Panes replay the same
  picture. Reduce Motion uses the existing 7.5 s still. With scope off,
  all original scene chips work as before.

### Scope performance and the `bake` chip (December 2026)

Measured in CanvasKit: recording a scope frame costs under 1 ms of JS, but
Skia then spends 40–50 ms of CPU turning the fibre fills, the background
rod strokes and the stacked wall strokes into coverage masks, on every
frame. No blur is involved; large anti-aliased paths take the same slow
route. The **bake** chip (off by default, `components/scopeBake.ts`) caches
those masks per layout and cuts that CPU work 4–5×. It is not
pixel-identical (mean change about 1/255) and not yet checked on the
Pixel 9. Numbers, pixel diffs and the phone checklist are in
[perf-pass-fable.md](animation-ideas/scope/perf-pass-fable.md).

### CanvasKit check

Run `node tools/scope-check.cjs --sweep` from the repository root.
It replays both recorded layers on black, compares seven 390 × 844 stills,
checks that temperature changes the field and counts primitive draws.
Use `--write` to regenerate those seven PNGs.
The table below records the previous review 5 stills at 2× with no folds.
Totals at time zero include both full passes and exclude the wrapper
and glass panes. The baseline is `60760cc` at identical model steps.
Rod counts include all background paths with positive opacity and
exclude the foreground chains (up to 43 more rods). The last group
continues to brighten past 100% as acidity rises.

| Plan | Model | Review 4 draws | Beautiful draws | Realistic draws | Background rods, beautiful / realistic |
|------|------:|---------------:|----------------:|----------------:|---------------------------------------:|
| [50%](animation-ideas/scope/plan-050-beautiful.png) | 28% | 236 | 238 | 238 | 228 / 881 |
| [100%](animation-ideas/scope/plan-100-beautiful.png) | 56% | 248 | 249 | [249](animation-ideas/scope/plan-100-realistic.png) | 344 / 1,117 |
| [115%](animation-ideas/scope/plan-115-beautiful.png) | 63% | 253 | 253 | 253 | 344 / 1,117 |
| [130%](animation-ideas/scope/plan-130-beautiful.png) | 74% | 257 | 257 | [257](animation-ideas/scope/plan-130-realistic.png) | 344 / 1,117 |
| [145%](animation-ideas/scope/plan-145-beautiful.png) | 87% | 261 | 261 | 261 | 344 / 1,117 |
| [160%](animation-ideas/scope/plan-160-beautiful.png) | 100% | 272 | 272 | 272 | 344 / 1,117 |

The older `p…` stills and [85% clip](animation-ideas/scope/wall-motion-85.mp4)
show review 3. Across 1,800 samples per stage (30/s), at 85% model
progress, draws ranged from 393–420 in the original scene and 234–278
in either scope mode. At 97% the ranges were 287–302 and 241–277.
Every sample stayed below the original.
At 85% with 87% hydration, beautiful mode peaked at 288 at 90°F and
266 at 65°F. A whole-grain bake with 90% hydration and flour strength
1 peaked at 290.

Both modes scrub all 201 model steps forward and back. The sweep checks
four reversible merges, site retention, the timeline and independent
switches. It measures 12 diameters through each sampled site, checks
the tunnels and dense patches and follows the drop in brightness and
breathing after peak. It samples 480 poses at 0.2 s intervals at each
of 12 model steps. The 4× coverage masks compare yeast, buds, starch and rod bodies
(excluding glow) to full swell, rest and full contraction at five axis
angles. They include the entire drift range of all background chains.
The review 6 default bake gave minimum sampled gaps of 1 pt in beautiful mode and 3.25 pt in
realistic mode. Separate patches kept a wall between gas interiors.

The combined paths have many segments. Draw counts alone cannot predict
Android frame pacing or glass readability. Those checks still need the
Pixel 9.

---

## Build #26 — where the frame time actually goes (September 2026)

Everything below was read straight out of the library source in
`node_modules/@shopify/react-native-skia` (v2.6.2), not guessed. It changes
how the earlier numbers should be read.

### 1. Every Skia view renders on the Android MAIN thread

`cpp/rnskia/RNSkView.h` → `requestRedraw()` posts the draw to
`_platformContext->runOnMainThread(...)`, where `RNSkPictureRenderer::performDraw`
clears the surface, replays the picture and calls `present()`
(`eglSwapBuffers`, which blocks when the GPU is behind). That is true for the
fullscreen scene AND for all ~9 glass panes: they are serialized on one
thread.

React Native's Android JS timers (`requestAnimationFrame` included) are fed
by a Choreographer frame callback on that same main thread. So when the main
thread spends 25ms inside Skia, the JS clock's next tick is simply delivered
late. **That is why the HUD shows `js work 3.7ms` next to `fps 33`:** the JS
thread is idle and starved, not slow. "GPU-bound" in the older notes really
means "main-thread render time", and the main thread's render time is the
sum of the scene draw plus every pane redraw that lands in the same frame.

### 2. Which draws are expensive (and why the `glow` chip didn't help)

Skia's GPU backend can blur analytically — one quad, no offscreen pass —
only a FILLED rect, round-rect or circle under a similarity transform. That
is what `halo()`, `dot()` and `glowOrb()` are, which is why swapping halos
for gradient discs (`glow: grad`) gained nothing: they were already cheap.

A MaskFilter blur on anything else takes the generic route: rasterize a
coverage mask into an offscreen target, Gaussian-blur it in one or two more
passes (downscaling first for large sigmas), then composite. Three to six
render-target switches per draw, and on a tile-based mobile GPU each switch
flushes and reloads tile memory. In this scene that is:

- every gluten strand — a blurred stroked PATH, ~35 per frame
  (`drawStrand`), and
- every ring — a blurred stroked CIRCLE (yeast membranes, bud scars, sibling
  and bud rings, amylase toroids, bubble films), ~25 per frame; Skia's own
  source carries the note "TODO: we could handle blurred stroked circles".

They are paid 60×/s in the scene and AGAIN inside every pane replay. The
`strand` and `ring` chips replace them with one plain stroke (×3) and one
gradient quad respectively — see "The chips" below.

### 3. The panes' own overhead

Each pane redraw (react path) is: a React render → sksg scene-graph visit →
a reanimated worklet replay on the main thread → then, on the main thread
again, `clear` + fill + band blur + fill + `present` of a **scene-sized**
surface. With ~9 panes at ~8–15 redraws/s each, the full-canvas black and
tint fills alone were ~230 full-screen fills a second. Build #26:

- **Fills clipped to the band (default, pixel-identical).** The card carries
  the same "tint over black" as a solid RN `backgroundColor`
  (`glassStage.paneBaseColor`), so the pane only paints its blur band.
  Anything outside the band looks exactly as before at zero Skia cost.
- **`pane: direct`** — the pane records its own picture on the JS thread
  (band clip → `saveLayer(paint with blur image filter)` → `drawPicture` →
  tint) and hands it to a bare `SkiaPictureView` with two JSI calls, like
  the scene's renderer. No React, no scene-graph visit, no worklet.
- **`pane res: 50%`** — the pane surface is laid out at half size and scaled
  ×2 by the compositor. Panes only ever show blurred content plus flat
  fills, so there is nothing sharp to lose, and every pane op touches 4×
  fewer pixels.
- **`glass: plain`** — diagnostic only: panes draw base + tint, no blur, no
  replay. If fps jumps toward 60 the panes are the bottleneck; if it barely
  moves, the scene draw is.

### 4. Constraint 3, corrected

"No blur inside a recorded SkPicture" was inferred from three on-device
failures. Two of them now have a mechanical explanation that has nothing to
do with pictures:

- **Offscreen `SkSurface` → snapshot → `drawImage`** (commit `2deee9a`): on
  Android `OpenGLContext::getInstance()` is `thread_local`
  (`android/cpp/rnskia-android/OpenGLContext.h`). A surface created on the
  JS thread lives in the JS thread's GPU context; its snapshot is a GPU
  texture the main thread's context cannot sample, so the draw is silently
  skipped. (RN Skia's own `makeImageSnapshot` on a view reads back to a
  raster image for exactly this reason — `RNSkOffscreenCanvasProvider`.)
  Any future "shared pre-blurred snapshot" idea must call
  `makeNonTextureImage()` or stay on one thread.
- **The declarative `<Group layer={<Paint><Blur/></Paint>}>` that DOES work**
  is, per `lib/module/sksg/Recorder/Player.js` and `DrawingContext.js`,
  `paint.setImageFilter(MakeBlur(σ, σ, Decal, null))` followed by
  `canvas.saveLayer(paint)` — recorded into an SkPicture by the reanimated
  recorder and drawn by the same `RNSkPictureView`. That is the same two
  calls commit `d38c62b` made from JS. So the failure of build #13 is
  unexplained rather than explained by "pictures can't blur".

Because it is unexplained, the direct pane path ships as a chip that
defaults to the proven declarative path, and flips itself back on any
throw. If `pane: direct` shows frosted glass on the Pixel 9, constraint 3
is retired for good; if it shows no blur, that is the first reproducible
evidence we have — report it with the HUD visible.

### 5. The chips, and the order to try them

Long-press "· perf ·", set `sim` to `bulk 85%`, wait for the numbers to
settle (~3s) and screenshot after each step:

| Step | Chip | Expect | Look |
|------|------|--------|------|
| 0 | all defaults | baseline (build #24 was fps 33–35, worst ~59ms) | identical to #24 |
| 1 | `glass: plain` | tells us the split: panes vs scene. Flip back to `on` after reading. | diagnostic, obviously different |
| 2 | `strand: stack` | fewer worst-tick spikes, higher fps | strands slightly softer/less crisp — judge |
| 3 | `ring: grad` | more of the same | rings within a few % of the exact profile — should be indistinguishable |
| 4 | `pane: direct` | fewer late ticks, `panes N/s` unchanged, `rec` ms appears | must look IDENTICAL; if the frost vanishes, flip back and report |
| 5 | `pane res: 50%` | lower worst-tick | identical (blurred content) — judge card edges on scroll |

The HUD's new `panes N/s` is the number of pane redraws per second across
all cards (expect ~40–80 depending on card count / bulk progress); `rec` is
the JS cost of recording one pane picture on the direct path.

Steps 2–5 that pass the look test should then be promoted to defaults in
`components/perfFlags.ts` (`DEFAULTS`) — one commit, no other changes — so
the next build ships them.

---

## Critical constraints (do NOT violate)

### 1. No `'worklet'` directives

The worklets Babel plugin rewrites `function foo(){}` into a var-assigned
factory, breaking JS function hoisting. Every draw helper in the scene is a
plain hoisted function that references helpers defined later in the file.
Adding `'worklet'` crashed the app for a full day. Full story in
`docs/SKIA-HANDOFF.md`.

### 2. JS-thread animation only

The scene clock is `requestAnimationFrame` on the JS thread; recording is
`createPicture` (in the direct loop by default, in a `useMemo` on the react
fallback path). Do NOT switch to Skia's `useClock` + reanimated
`useDerivedValue` (UI-thread worklet) — that crashed on this Skia 2.6.2 +
reanimated 4.3 / worklets 0.8 combo. A UI-thread variant is parked on branch
`claude/skia-ui-thread` if someone wants to revisit it later with a newer
Skia. (Calling `SkiaViewApi.setJsiProperty` from the JS thread is NOT a
violation of this rule — it's the first-class path `SkiaPictureView` itself
uses from its constructor, no worklets involved.)

### 2½. Every non-pixel-identical change goes behind a perfFlags toggle

Owner's standing rule. If a proposed optimization changes ANY pixel (glow
substitution, resolution scaling, culling thresholds, dropped passes), wire
it to `components/perfFlags.ts`, surface a chip in `PerfHud`, and default it
to the pixel-identical setting unless the owner has already accepted the
trade. Never ship a look change as a fait accompli inside a perf build.

**Already owner-accepted** (safe to default ON): `cull` (build #24 evidence).
**Owner-rejected** (keep default OFF/original): `glow: 'grad'` (no fps gain,
owner prefers mask look), `resScale: 0.75` (no improvement on Pixel 9).

### 3. No blur inside a recorded SkPicture — and no backdrop filters

**Status after build #26 analysis: partly explained, see "Build #26 §4".**
The offscreen-snapshot failure was a cross-thread GPU image, not a picture
problem, and the working declarative layer blur is itself a
`saveLayer(paint-with-image-filter)` inside a recorded picture. The one
unexplained data point is build #13 (saveLayer + image filter recorded from
JS, no blur on-device). Until `pane: direct` is tested on the Pixel 9, keep
the DEFAULT glass path declarative: a `<Group layer={<Paint><Blur
.../></Paint>}>` in a normal `<Canvas>` scene graph — that is what
`GlassBackdrop.tsx` does on `pane: react`. The pre-existing bans below still
hold regardless:

Three approaches were tried and confirmed broken on a Pixel 9:

1. **Declarative `<BackdropBlur>`** — made the Skia native surface render
   ABOVE the rest of the app's native UI (buttons vanished underneath).
2. **Offscreen `SkSurface` → snapshot → `drawImage` through blur** — no
   visible blur on-device (SkImage from a second GPU surface replayed inside
   a recorded SkPicture is a rare code path).
3. **`saveLayer` with backdrop image filter sampling the destination** —
   same native-surface-above-UI problem as #1.

**What works:** `canvas.saveLayer(paintWithImageFilter, null)` — a forward
image filter, NOT a backdrop read. Clip to the panel's rounded rect, open a
layer with `ImageFilter.MakeBlur`, redraw organisms into that layer (Skia
rasterizes just this clipped region and blurs during composite-back), restore.
See `drawGlassPanels()` at ~line 699.

### 4. Keep the per-frame path allocation-free (smoothness)

The scene re-records an SkPicture on the JS thread every frame, so anything
allocated inside a draw function happens hundreds of times per frame. The
owner reported visible choppiness on a Pixel 9; the causes and their fixes
(July 11 2026) — do not reintroduce them:

- **Primitives must not allocate.** `additivePaint()` returns one module-level
  scratch paint (reset per call), `col()` returns a slot from a rotating
  Float32Array pool, `blurMask()` caches MaskFilters by quantized sigma, and
  gluten strands reuse `SCRATCH_PATH`. This is safe because Skia draw calls
  snapshot paint/path state into the recording. Previously every call
  allocated Paint + parsed-string Color (+ MaskFilter) — tens of thousands of
  short-lived objects per second, and the GC pauses read as stutter.
  Two more allocation classes were flushed out July 13 2026 (build #21
  on-device: "still has some jerkiness, even when not scrolling"):
  `glowOrb` built a fresh `MakeRadialGradient` (+ `vec()`) per call — now it
  caches UNIT gradients keyed by color pair + alphas quantized to 1/64 and
  places them with a canvas transform (radial gradients are
  scale-invariant); and `drift()`/`flow()` returned fresh `{dx,dy}` objects
  per organism per frame — now module scratches (consume into locals before
  the next call to the same helper).
- **Recording is split by motion speed.** Everything except bubbles moves
  ~0.2px/frame (5-8px drift amplitudes over 4-7s periods), so the slow cast
  is recorded into a sub-picture every 2nd clock tick (every 3rd once
  progress ≥ 0.5, when the cast is biggest) and each frame's published
  picture replays it (native, cheap) then records bubbles (~2.3px/frame,
  visibly steps below 60fps) on top. The slow picture rebuilds immediately
  when st/layout/size/dim change — cadence alone would replay a stale cast
  after a progress step. This roughly halves-to-thirds per-frame JS
  recording cost, and the saving grows exactly where the jank did: late
  bulk, where the slow cast is the part that grows.
- **The published picture is recorded once per frame**, then replayed
  (`canvas.drawPicture`) for the full-canvas pass AND inside each glass
  pane's blur layer. Never re-draw organisms per pane — with ~9 panes that
  multiplies JS recording work.
- **`progress` is quantized to 0.5% steps** before feeding `computeDoughState`
  / `buildLayout`. The `fraction` prop ticks every second (the timer clock);
  unquantized it rebuilt the entire organism layout every second — a visible
  once-per-second hitch.
- **The clock runs at 60fps** with a `FRAME_MS - 1` epsilon. The old 30fps
  gate double-juddered on a 120Hz display (frames landed 33 or 42ms apart).
- **Pane updates are staggered and widen through bulk; off-screen panes
  update zero times** (July 13 2026, two rounds on-device — first "choppy
  later in bulk" persisted even after a flat 20fps/off-screen-skip cap).
  Root cause: every pane gated on the SAME `tick % period` condition, so
  all ~7-8 mounted panes redrew — each re-rasterizing + re-blurring a
  full-viewport layer — on the SAME published scene frame: a periodic
  multi-pane GPU burst, worse as the organism cast (hence each redraw's
  cost) grows through bulk. Fixed two ways, NEITHER of which shrinks a
  pane or changes what it draws:
  1. Each pane owns a stable slot (`glassStage.nextPaneSlot()`, assigned via
     a `useState` lazy initializer — NOT `useRef(nextPaneSlot())`, which
     would call the mutating counter every render) and only redraws on
     `tick % period === mySlot % period` — spreads the redraw cost evenly
     across frames instead of bursting it.
  2. The period itself widens with `glassStage.getSceneProgress()` (4
     scene-ticks ≈ 15fps early bulk → 7 ≈ 8.5fps late bulk), holding each
     pane's total GPU time roughly constant as its redraw cost grows.
  Off-screen panes (checked against the LIVE offset and `getSceneHeight()`,
  120px margin) still skip updates outright regardless of turn.
- **Each pane's blur layer is clipped to its visible scene slice, and pane
  refreshes halve while a scroll is in flight** (July 13 2026, build #20
  on-device: "scrolling is jerky even in the pre bulk screen"). The pane
  canvas is scene-sized, but only a card-height sliver shows through the
  card's overflow clip — yet an un-clipped `<Group layer={blur}>` made every
  redraw rasterize + Gaussian-blur the ENTIRE scene (~9 pre-bulk panes ×
  15-20fps ≈ 200 full-screen blur passes/sec, continuously; a static screen
  hid the dropped frames, scrolling exposed them). Two fixes, no visual
  change:
  1. The blur group is wrapped in `<Group clip={sliceRect}>` — the visible
     slice + `BLUR_CLIP_MARGIN` (160px) of scroll drift, recomputed from
     live values on each redraw. Skia limits the saveLayer to the clip, so
     blur cost drops from scene-sized to card-band-sized. The opaque base
     and tint fills stay UNCLIPPED on purpose: a fling that outruns the
     margin degrades to plain glass (organisms briefly missing at a card
     edge, behind frost, in motion), never to the sharp scene leaking
     through a transparent canvas region.
  2. `glassStage.isScrollActive()` (a scroll event arrived <150ms ago — no
     begin/end bookkeeping, momentum included) doubles every pane's update
     period while true. Pane POSITION is native-driven and unaffected; only
     the frost content's refresh drops, invisible while the screen is
     moving. This is NOT the rejected "pause the animation during scroll":
     the main scene never throttles and world-anchoring is untouched.
- **Glass panes are world-anchored via NATIVE counter-scroll** (July 2026,
  after two failed JS-driven designs, both confirmed on-device): live JS
  offsets lag native card motion by 1–2 frames → "very choppy when
  scrolling"; frozen offsets drag the sprites along with the card and snap
  on settle → "totally breaks the illusion of frosted glass". The working
  design: each pane hosts a SCENE-SIZED canvas counter-translated by an RN
  `Animated` transform bound (useNativeDriver) to the ScrollView's scroll
  value (`glassStage.getScrollAnim()`), so the world stays pixel-locked
  under the glass in the same UI-thread frame as the scroll. Do not move
  this back to JS in any form. The card-anchored sheen lives in a separate
  static card-sized canvas.
- **Tuner scene parity:** the tuner's Before-bulk screen previews the app's
  dim idle field (progress 0, brightness ×0.28) — tuning pre-bulk glass
  over a lively scene made values look far darker in the real app.

---

## Glass panel system — how it works

The pane is a Skia `<Canvas>` INSIDE each GlassCard (`GlassBackdrop.tsx`),
painted in four passes: opaque black base → blurred replay of the scene's
organism picture → espresso tint → top sheen. The RN View's `overflow:
'hidden'` + `borderRadius` clip it to the card shape; the RN border supplies
the hairline edge.

### Coordinate model (content slice only)

```
sceneY = contentTop + contentY - scrollY   // which slice shows through
```

- `contentTop` — content container's Y relative to the ROOT view the scene
  canvas fills (NOT the window — window coords include the status bar +
  header and misplace the slice). Computed in `index.tsx` by measuring both
  and differencing, plus the scroll offset at measure time.
- `contentY` — a card's Y within the scroll content (scroll-independent);
  measured via `measureLayout` against the content container ref (the ref
  itself — a `findNodeHandle` number fails silently on the New Architecture).
- `scrollY` — live scroll offset, written to `glassStage` from `onScroll`.

These values ONLY pick the scene slice shown through the blur. The pane
itself is a child of the card and cannot misalign.

### Per-card tint + blur props

`<GlassCard tint={n} blur={b}>` — `tint` is the final espresso-overlay
alpha (0..0.92), identical to the tuner readout (it was once a ×0.44
multiplier; that unit mismatch shipped panels ~56% lighter than tuned).
`blur` is in TUNER units: `GlassBackdrop` multiplies it by
`TUNER_BLUR_SCALE` (0.5) before handing Skia the sigma, because the tuner's
CSS-px blur rendered visibly ~2× stronger on the Pixel 9 (device pixel
density + different Gaussian). Re-tune in the tuner, paste readout values
straight into the props; re-calibrate globally only via `TUNER_BLUR_SCALE`.

### Panel inventory (owner-tuned July 13 2026 — everything glassed except the timer)

| Panel | tint/blur | Notes |
|-------|-----------|-------|
| Timer hero (big clock) | — | Intentionally bare |
| "Your last bake" banner | 0.09/7 | Keeps accent border via style override |
| Kitchen temp | 0.13/16 | |
| Autolyse picker box + pill | 0.08/11 | |
| Alert chips 30/45/60 | 0.00/6 | Active chip: accent border + accentSoft overlay inside |
| Expected bulk time | 0.16/12 | |
| Planned folds | 0.16/9 | |
| Start Bulk CTA | 0.46/14 | Glassed; accent border + accent text (was solid amber) |
| Phase caption | 0.00/13 | |
| Bulk progress | 0.12/11 | |
| Next-fold trio | 0.13/12 | |
| Folds-completed CTA | 0.00/7 | Glassed; accentBorder kept |
| Dough story | 0.26/9 | |
| Dough rise tracker | 0.08/11 | |
| End Bulk & Shape CTA | 0.00/9 | Glassed; red border + red text kept |
| Modals (autolyse sheet, late-fold confirm) | — | Overlay surfaces, not over the scene |

When re-tuning, keep the tuner's `PANELS` defaults and its "Current app
values" preset in sync with this table.

---

## The frosted-glass tuner (`tools/frosted-glass-tuner.html`)

A zero-dependency standalone HTML page. Open it directly in a browser — no dev
server needed. Rewritten July 2026 as a WYSIWYG mirror of the app:

- The mockup screen is exactly 411 CSS px wide (= the app's 411 dp), panes
  use the exact `GlassBackdrop` compositing recipe, and the preview applies
  the same `TUNER_BLUR_SCALE` (0.5) the app does — **the constant in the
  tuner's `<script>` must be kept equal to the one in `GlassBackdrop.tsx`**.
- Two screens matching `index.tsx` panel-for-panel: "Before bulk"
  (banner, kitchen temp, autolyse pill, alert chips, expected bulk, planned
  folds, Start CTA) and "During bulk" (bare timer, phase caption, progress,
  next fold, fold CTA, dough story, rise tracker, End CTA).
- Every panel has its own opacity + blur sliders; the three amber CTAs have
  a frosted-glass ⇄ solid toggle for deciding that look both ways.
- Presets: "Current app values" (keep in sync with the shipped props),
  "All windows open", "Uniform frost".
- A live readout of paste-ready values (raw tuner units).

### How to apply tuner values to the real app

1. Opacity → set `tint` prop on each `<GlassCard>` in `app/(tabs)/index.tsx`
   (used verbatim as the overlay alpha in `drawGlassPanels` — 1:1 with the
   tuner readout)
2. Blur → set the `blur` prop on each `<GlassCard>` (per-panel sigma), or
   change the shared animated base sigma in `drawGlassPanels` (~line 711)
3. Glass hue → change the `rgba(22,16,13,...)` in the tintPaint (~line 734)
4. Edge stroke → change the `rgba(255,238,212,0.22)` in the edgePaint (~line 752)

The tuner's canvas scene is a simplified port of the real organisms — it's for
judging GLASS legibility over a busy background, not a pixel-match.

---

## Open work / known gaps

- **Glass blur — device-tested July 11 2026 (run #12 APK).** Results and the
  two follow-up fixes, in order:
  1. **Registration fix confirmed** — slabs finally drew, with visible tint
     (before this, `measureLayout` was given a `findNodeHandle` number, which
     the New Architecture rejects via the previously-empty failure callback;
     no card ever registered, no slab was ever drawn).
  2. **Slabs were offset ~a header-height below their cards** — `contentTop`
     had been wired to the content container's WINDOW Y, but the Skia canvas
     starts below the status bar + tab header. Fixed: measure the content
     container AND the root view (which the canvas fills) and use the
     difference, plus the live scroll offset at measure time.
  3. ~~Compositing theory~~ — build #13 black-filled the panel before the
     blurred redraw and STILL showed no blur, and panels detached from cards
     during scroll. Conclusion: blur inside a recorded SkPicture simply does
     not render on this device, and fullscreen-canvas panels can never track
     natively-scrolled cards. Both fixed structurally July 12 2026 by the
     **glass-in-card architecture** (see Architecture overview):
     `GlassBackdrop` inside each card, declarative layer blur, scene
     publishes its picture via `glassStage`. Awaiting device test.
- ~~**`contentTop` is never wired up**~~ **Done.** `onContentRef` in
  `index.tsx` now calls `measureInWindow` and feeds the result to
  `setContentTop()`.
- ~~**No per-panel blur**~~ **Done.** `GlassRegistration` and
  `GlassScreenRect` now carry an optional `blur` field. `GlassCard` accepts a
  `blur` prop. `drawGlassPanels` uses `g.blur` when set, falling back to the
  shared animated sigma.
- ~~**Tint values not yet dialled**~~ **Done.** GlassCards in `index.tsx` now
  carry per-panel `tint` and `blur` values from the tuner's
  "Legibility-tuned" preset: Kitchen temp (0.36/14), Bulk progress (0.36/14),
  Dough story (0.54/16).
- **Tint unit mismatch fixed (July 11 2026):** those preset numbers were
  originally pasted into a prop that MULTIPLIED a 0.44 base opacity, so
  panels rendered ~56% lighter than tuned. `tint` is now the final overlay
  opacity itself (1:1 with the tuner readout); the pasted values became
  correct without changing them. Any device test of the glass should judge
  darkness against the tuner's "Legibility-tuned" preset.

---

## Branch history (for context, not action)

| Branch | Status | What |
|--------|--------|------|
| `claude/fullscreen-animation-skia-n05wo4` | **active** | Fullscreen scene + glass panels + tuner |
| `claude/microbial-animation-background-5p7qf7` | merged concepts | Original tuner + full-bleed experiment |
| `claude/animation-enrichment` | merged into active | Richer organism visuals |
| `claude/skia-fix` | merged into main | The worklet crash fix |
| `claude/skia-ui-thread` | parked | UI-thread worklet variant (crashes on current deps) |
