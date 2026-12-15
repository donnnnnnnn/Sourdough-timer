# Supervisor brief: richer animation with no added jank

**Who this is for:** an outside reviewer (a Codex "supervisor" session) asked to
**suggest ideas, not write code**. A Claude Code session will check your ideas
against the constraints below and build the ones the owner picks.

**The owner is non-technical.** Describe what each idea *looks like* in plain
words before getting into how it works.

---

## 1. The goal

The timer screen draws a live "fermentation under a microscope" scene: glowing
yeast, bacteria chains, gluten strands, CO₂ bubbles and so on, drawn with
Skia on the owner's **Pixel 9 (120 Hz screen)**. We want it **more detailed and
lifelike**, but **with no added jank** (stutter, hitches, dropped frames).
Smoothness is already the bottleneck, so every idea has to pay for itself.

## 2. Where to read the code

- **Read the branch `claude/skia-animations-jank-3quad5`, not `main`.** It
  holds about 3,300 lines of smoothness work (the perf HUD, a direct renderer,
  owner A/B toggles, builds #19–#26) that are not merged yet. `main` is out of
  date for this question.
- Read these first, on that branch:
  - `docs/ANIMATION-SESSION-GUIDE.md`: architecture and hard constraints
  - `docs/ANIMATION-OPTIMIZATION-HANDOFF.md`: build history, A/B numbers, what failed
  - `docs/SKIA-HANDOFF.md`: crash history
  - `docs/fermentation-art-spec.md`: the visual design source of truth
- Code: `components/SkiaFermentationScene.tsx`, `components/GlassBackdrop.tsx`,
  `components/glassStage.ts`, `components/perfFlags.ts`, `components/PerfHud.tsx`.

## 3. What we know about performance (measured, not guessed)

- At 85% of bulk fermentation (the busiest moment), the scene runs at
  **29–35 fps** against a 60 fps target. The worst frame takes about 59 ms.
- **JavaScript work is small:** 3–5 ms on average per frame. The time goes to
  **rendering**. On this Skia version every Skia view renders on the Android
  **main thread**, and that thread also delivers the JS animation clock. A
  slow render therefore starves the clock, and the result looks like jank.
- **Blurred stroked paths and circles** (gluten strands, amylase rings) send
  Skia down a slow offscreen-mask path. That happens 60 times a second, and
  again for each glass pane that replays the scene.
- About 9 or 10 frosted **glass panes** each replay the organisms through a
  blur, staggered at about 10 refreshes per second each.
- Already tried and **did not help**: rendering at 75% resolution, and
  gradient-disc glows in place of blur masks (the owner also liked the look
  less).
- Already tried and **broke things**: an opaque scene surface (the native
  surface got corrupted), SharedValue-driven panes (crash on tap), UI-thread
  worklet rendering (crash), and backdrop-filter blur (the canvas drew over
  the app's buttons).

## 4. Hard constraints (each cost days to learn; ideas that break one are out)

1. No `'worklet'` directives in the scene. They break function hoisting and
   crashed every build for a day.
2. The animation clock stays on the JS thread (`requestAnimationFrame`).
   Don't use `useClock` or `useDerivedValue` with the current versions.
3. Skia stays pinned at 2.6.2. Don't suggest upgrades as the fix.
4. Don't put blur inside a recorded SkPicture. Don't use backdrop filters.
5. The per-frame path must not allocate: no new Paint, Path, Color or
   MaskFilter objects each frame. Reuse scratch objects and caches.
6. **The science is fixed.** The scene only reads `st` from
   `model/doughState.ts` (fermentation, gasVolume, glutenStrength, acidity,
   microbeActivity, and so on). Ideas can *visualize* those signals in new
   ways but must not invent new fermentation behaviour. If an idea claims real
   biology (budding rates, bubble nucleation, LAB chain lengths), say so, and
   it will be checked against the reference books in `docs/references/`.
7. The owner's product rules: don't shrink the scene, don't drop visual
   quality, don't pause the animation while scrolling.

## 5. What we're asking for

Give **8–12 ideas**, ranked by *lifelike gain per unit of render cost*. Use
this format for each one:

```
### <n>. <short name>
- What the owner would see: <1–2 plain sentences>
- What drives it: <which st signal(s), or "ambient">
- How it works: <technique, 2–4 sentences>
- Render cost: <extra draw calls / blur use / overdraw / per-frame vs
  occasional>. Say if it's on the main-thread render path.
- Jank risk: low / medium / high, and why
- How we'd test it: <toggle name for perfFlags.ts, and which perf HUD
  numbers (fps, worst, late, hitch, js-work) should not get worse>
- Constraint check: <name any constraint above it gets close to>
```

Also welcome:

- **Cost-neutral or cost-negative detail:** ways to *add* lifelike texture
  while *removing* render work elsewhere. For example, replacing an expensive
  effect with a cheaper one that looks richer. These count most.
- **Ideas we should not try**, with your reasons.
- Anything in the current code that you think is costing frames and that we
  haven't listed in section 3.

Please **don't change the scene code**. If you want to show a technique, use a
short snippet in your answer or a new file under `docs/animation-ideas/`.

## 6. How to send your answer back

Pick one:

- **Simplest:** the owner copies your answer and pastes it into the Claude
  Code session.
- **Through the repo:** write it to
  `docs/animation-ideas/codex-round-1.md` and push it to a new branch named
  `codex/animation-ideas-round-1`. Don't push to `main` or to any `claude/...`
  branch.
