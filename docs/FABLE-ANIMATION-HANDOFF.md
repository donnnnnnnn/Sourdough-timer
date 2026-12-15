# Animation Smoothness — Fable 5.1 Handoff

**Date:** September 1, 2026
**For:** A Fable 5.1 session picking up the animation smoothness optimization.
**Branch:** `claude/skia-animation-smoothness-opt-tzsvpe` (PR #15)

> **Status (September 1, 2026, later the same day):** picked up on
> `claude/skia-animations-jank-3quad5`, which merges this branch with
> `main`. The situation described below was re-analysed from the RN Skia
> source and the bottleneck is now understood — read
> `docs/ANIMATION-SESSION-GUIDE.md` § "Build #26" first. In short: the
> "GPU-bound" render thread is the Android MAIN thread, which also delivers
> the JS animation clock, so main-thread Skia time is what starves the rAF
> loop; the expensive draws are the MaskFilter-blurred strokes and paths
> (strands, rings), which Skia's GPU backend cannot blur analytically; and
> the offscreen-snapshot failure that led to constraint 3 was a cross-thread
> GPU image, not a picture limitation. Build #26 ships the fixes behind
> chips; the device A/B steps are in the guide. Direction 1a below (pane
> direct renderer) is implemented as the `pane: direct` chip; 1c/1d are
> superseded by attacking the replay cost itself (`strand`, `ring`).

---

## Read these first

1. `CLAUDE.md` — project rules, hard constraints, validation checklist
2. `docs/ANIMATION-SESSION-GUIDE.md` — architecture, glass system, every
   constraint that cost a build cycle to learn
3. `docs/ANIMATION-OPTIMIZATION-HANDOFF.md` — build-by-build history, A/B
   evidence tables, what was tried and failed
4. `docs/SKIA-HANDOFF.md` — the full glass-blur failure history

This document exists because the above are dense — it distills the situation
into what a fresh session needs to act.

---

## The problem

The sourdough timer app has a fullscreen animated Skia fermentation scene
(glowing organisms on black, fluorescence-microscopy look). ~9 frosted-glass
cards float over it. The animation runs but isn't smooth enough on the
owner's **Pixel 9 (120Hz)** — especially later in bulk fermentation when the
organism count grows.

**Current measured performance** (build #24, Pixel 9, sim:bulk 85%):

| Metric | Value |
|--------|-------|
| fps (JS thread) | 33–35 |
| worst tick | 58.6ms |
| late ticks/s (>20ms) | 3–5 |
| hitches/s (>34ms) | 1–2 |
| JS work avg | 3.68ms |
| JS work max | 15.3ms |

The JS work is well within the 16.7ms frame budget. **The bottleneck is
GPU-bound** — the render thread is spending too long compositing the scene +
9–10 glass panes with MaskFilter blur.

---

## Tech stack (animation-relevant)

| Dep | Version |
|-----|---------|
| `@shopify/react-native-skia` | ^2.6.2 |
| `react-native-reanimated` | 4.3.1 |
| `react-native-worklets` | 0.8.3 |
| `react-native` | 0.85.3 |
| Expo SDK | 56 |

---

## Architecture in 60 seconds

```
SkiaFermentationScene.tsx
  └─ JS-thread rAF loop (60fps)
     └─ Records SkPicture (slow/fast organism split)
     └─ Direct path: SkiaViewApi.setJsiProperty(view, 'picture', pic)
                      SkiaViewApi.requestRedraw(view)
        (bypasses React render + Skia declarative scene-graph entirely)
     └─ Publishes pic to glassStage.ts (module-level pub/sub)

GlassBackdrop.tsx (×9, inside each GlassCard)
  └─ Subscribes to glassStage, staggered + throttled refresh
  └─ Declarative <Canvas>: Fill black → <Group clip><Group layer=blur>
       <Picture picture={pic} /> → tint fill → sheen gradient
  └─ Native counter-scroll (Animated.add) for world-anchoring
```

### Key files

| File | Lines | Role |
|------|-------|------|
| `components/SkiaFermentationScene.tsx` | 1689 | Scene: rAF clock, organism recording, direct renderer |
| `components/GlassBackdrop.tsx` | 252 | Per-card frosted pane: blur, scroll, stagger |
| `components/glassStage.ts` | 159 | Module pub/sub bridge: picture, scroll, slots |
| `components/perfFlags.ts` | 179 | A/B toggle store + frame-pacing stats |
| `components/PerfHud.tsx` | 190 | Dev overlay: fps/worst/late/hitch + A/B chips |
| `app/(tabs)/index.tsx` | — | Scroll wiring, GlassCard mounting |

---

## What has already been optimized (JS side — exhausted)

Every JS-thread optimization that matters has been done:

1. **Direct renderer** — scene bypasses React, scene-graph, runOnUI worklet
   dispatch entirely. Two JSI calls per frame. (2x fps vs React path.)
2. **Slow/fast organism split** — sub-pixel-drift organisms re-record every
   2nd-3rd tick; only bubbles record every frame.
3. **Zero per-frame allocation** — scratch Paint, rotating color pool, cached
   MaskFilters by quantized sigma, cached unit radial-gradient shaders,
   precomputed grain constants, pooled gluten live-nodes, module-level
   drift/flow scratch objects.
4. **Staggered pane refreshes** — each pane owns a slot, redraws on its own
   turn (not all at once). Period widens through bulk. Doubles during scroll.
5. **Blur clipped to visible slice** — each pane blurs a card-height band,
   not the full scene.
6. **Sub-visible alpha culling** — draws below ~1.2% alpha skipped.
7. **Off-screen pane skip** — panes beyond 120px margin don't update.
8. **Progress quantization** — layout rebuilds every ~36s, not every second.

**Result:** JS work is 3–5ms avg within a 16.7ms budget. The remaining
wall-clock is almost entirely GPU render thread time.

---

## What has been tried and FAILED (do NOT re-attempt)

| Attempt | Why it failed |
|---------|---------------|
| `'worklet'` directives on draw functions | Babel plugin breaks function hoisting → crash |
| `useClock` / `useDerivedValue` (UI-thread) | createPicture() inside worklet throws on Skia 2.6.2 + reanimated 4.3 |
| Blur inside recorded SkPicture | No blur renders on Pixel 9 (dead end on this Skia build) |
| Declarative `<BackdropBlur>` | Skia surface renders above native UI |
| Offscreen SkSurface → snapshot → drawImage through blur | No visible blur |
| `saveLayer` with backdrop image filter | Same surface-above-UI problem |
| 30fps clock gate | Double-judder on 120Hz display |
| Synchronized pane refresh | All panes burst on same frame → GPU spike |
| JS-driven pane positioning | 1–2 frame lag behind native scroll |
| Frozen pane offsets | Sprites drag with card, snap on settle |
| Per-pane organism redraw | Multiplied JS work ×9 |
| `SkiaPictureView opaque={true}` (build #25) | **Surface corruption on toggle** — sprites disappear permanently, unrecoverable without restart |
| SharedValue `picture`/`clip` props on declarative Canvas (build #25) | **Runtime crash** — Skia 2.6.2 doesn't support AnimatedProp for SkPicture/SkRect clip despite type signature |
| `glow: 'grad'` (gradient-disc halo substitution) | Same or worse fps than MaskFilter; owner prefers mask look |
| `resScale: 0.75` (75% backing resolution) | No improvement — compositor upscale cost may offset GPU fill savings |

---

## Remaining viable directions

### 1. Reduce pane GPU cost (the main bottleneck)

The 9–10 glass panes are the dominant GPU cost. Each pane is a scene-sized
`<Canvas>` with a MaskFilter Gaussian blur, refreshing at 8–15fps each
(staggered). Ideas:

**a) Pane-side direct renderer (SkiaPictureView + JSI per pane)**
The scene already bypasses React via `SkiaPictureView` + direct JSI. The
panes still use the full declarative `<Canvas>` pipeline — each refresh
rebuilds a ReanimatedRecorder, visits the scene graph, dispatches runOnUI.
Applying the same direct-renderer pattern to each pane would eliminate that
overhead. This is NOT the SharedValue approach that crashed (build #25) — it
would use `SkiaPictureView` per pane, same as the scene. Challenge: the
pane needs a blur layer (constraint 3 says blur only works via declarative
`<Group layer>`) — you'd need to record the blur INTO a picture before
handing it to the view, which is exactly what doesn't work on this Skia.
**This direction may be blocked by constraint 3.** Worth investigating
whether a pane's recorded-picture-with-blur works when the picture being
blurred is itself already an SkPicture replay (the scene picture) — the
constraint was established for the main scene's own recorded picture, not
for a secondary recording.

**b) Fewer / merged panes**
Some adjacent cards could share a single wider pane, halving the blur pass
count. Needs owner buy-in (visual change to card edges).

**c) Lower pane blur sigma or simpler blur kernel**
Reduce GPU work per blur pass. The blur is currently `sigma = blur_prop ×
0.5` (TUNER_BLUR_SCALE). Lower sigma = less kernel work, but owner tuned
these values per-card. Needs A/B behind a chip.

**d) Snapshot the blurred scene once, replay in all panes**
Instead of each pane independently blurring the scene picture, blur the
entire scene picture ONCE into a "blurred scene" SkPicture, then have each
pane just clip and replay the pre-blurred version (no per-pane blur pass).
Challenge: different cards have different blur sigmas (6–16 tuner units).
Could use a single compromise sigma, or 2–3 tiers. Would need owner A/B.

### 2. SkPicture disposal (only if GC pressure visible)

Pictures churn at ~1-2/frame and are GC-reclaimed. If the HUD's gc counter
correlates with hitches: `.dispose()` the previous published picture once
no pane can still replay it. Needs a small ref-count/generation in
glassStage. Don't do this speculatively.

### 3. Dependency upgrade (riskiest, highest potential payoff)

Newer `@shopify/react-native-skia` may fix the UI-thread path outright —
the parked `claude/skia-ui-thread` branch would then eliminate JS-thread
contention entirely. This combo (Skia 2.6.2 + reanimated 4.3 + worklets
0.8) has been uniquely fragile. A newer Skia might also:
- Support `opaque` prop toggling correctly
- Support AnimatedProp for SkPicture (enabling SharedValue pane bypass)
- Fix blur inside recorded pictures (eliminating constraint 3)

**Approach:** isolate in a throwaway branch, do a separate build, test on
device. Do NOT mix with other optimization work.

---

## Before you start

1. **Merge main** — this branch is 13 commits behind `origin/main` (shelf
   features, design cleanup). Run:
   ```
   git fetch origin main
   git merge origin/main --no-edit
   ```

2. **Type-check** — `npx tsc --noEmit` before every commit.

3. **Build workflow** — trigger via GitHub Actions `local-android-build.yml`
   on this branch. Takes ~30-35 min. Post the artifact download link for the
   owner to sideload.

4. **Perf HUD** — long-press "· perf ·" at the bottom of the timer screen.
   Use `sim` chip to jump to `bulk 85%` or `bulk 97%` instantly. A
   screenshot of the HUD is a profiling report.

5. **Every non-pixel-identical change goes behind a perfFlags toggle** with
   a chip in PerfHud. Owner must A/B it live. Never ship a look change as a
   fait accompli.

6. **adb evidence** (if the owner can connect USB debugging):
   ```
   adb shell dumpsys gfxinfo com.anonymous.sourdoughtimer reset
   # ...look at timer screen 30s with sim:bulk 97%...
   adb shell dumpsys gfxinfo com.anonymous.sourdoughtimer
   ```
   The 90th/95th/99th percentile frame times confirm GPU-bound vs JS-bound.

---

## Hard constraints (violating any costs days)

1. **No `'worklet'` directives** anywhere in the scene file
2. **JS-thread clock only** — no `useClock`/`useDerivedValue` on current deps
3. **No blur inside a recorded SkPicture** — declarative `<Group layer>` only
4. **No JS-driven pane positioning** — native counter-scroll is settled
5. **Owner product rules:** don't shrink the scene, don't sacrifice visuals,
   don't pause animation during scroll (slowing frost-content refresh during
   scroll was accepted; pausing the main scene was rejected)
6. **Tuner parity:** `TUNER_BLUR_SCALE` and panel inventory must stay in sync
7. **Update docs** when you learn something or change a perf mechanism

---

## Summary

JS-side work is done (3–5ms/frame). The bottleneck is GPU: compositing
9–10 glass panes with Gaussian blur at full resolution. The winning strategy
is to reduce GPU work per pane — either by recording pre-blurred scene
snapshots so each pane replays instead of re-blurring, by applying the
direct-renderer pattern to panes, or by upgrading Skia to unlock the
UI-thread path entirely. Every idea needs a chip + owner A/B.
