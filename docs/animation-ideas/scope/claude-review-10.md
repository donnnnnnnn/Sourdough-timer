# Claude review 10: bran at true scale, A and B combined

Donn picked **A and B combined**, after seeing `bran-consult/compare.png`.

## Starting point (important)

Build on **`d787998`** (`origin/claude/eager-davinci-ziocx4`). It contains
everything of yours through review 9, plus:
- Claude's app wiring;
- the browser preview tools in `tools/scope-preview/`;
- the Fable performance pass: `components/scopeBake.ts`, a `bake` perf flag
  (default **off**), `probe.cjs` / `probe.html`, and
  `docs/animation-ideas/scope/perf-pass-fable.md`. **Read that write-up
  first.**

`571eee1` is an ancestor of `d787998`, so on `codex/animation-detail` run
`git fetch origin claude/eager-davinci-ziocx4` and fast-forward to
`d787998`, then build there. Commit this brief too. Leave
`bran-consult/` and the two consult briefs uncommitted unless you want them
in the history.

## What to build

Real bran is layered: an outer skin of long, stretched cells (the
pericarp) over an inner layer of boxy aleurone cells. Show both in one
fragment.

1. **One large bran fragment per field** at 100% whole grain. It's seeded
   per bake, enters from a screen edge, and spans at least three gas cells
   so it's clearly far bigger than any microbe. Its main face is **B's long,
   flowing parallel grain**.
2. **One torn edge peels back** to reveal a strip of **A's aleurone
   chambers** underneath. Use your own improvement: vary chamber size and
   wall thickness so it doesn't read as a diagram. Give the chambers thick,
   warm-glowing walls and a fine granular fill (aleurone grains).
3. **Make it beautiful, not muddy.**
   - Layered, slightly translucent skins (darker where layers overlap).
   - Warm amber-to-honey colour.
   - A gentle out-of-focus softness on the far side, since a real flake is
     thicker than the focal plane. Fake it with a soft gradient or layered
     alpha, **never MaskFilter blur**.
   - Avoid it reading as wood or bark. The torn aleurone edge and the
     translucency should do that.
4. **Whole grain amount.**
   - 0%: no bran, and the scene stays **pixel-identical** to `d787998`.
   - 50%: a fragment in about half of seeds, or a smaller one (still at
     least two gas cells across).
   - 100%: one large fragment in every seed.
   - **Never shrink it toward microbe size.** Remove the old yeast-sized
     flakes entirely. Keep whole grain's other effects (tighter cells,
     warmer tint, more bacteria).
5. **Gluten and gas, per your science notes.**
   - Strands wrap along the coat's edge.
   - Where the coat meets one gas cell, the film is locally thinner and
     stretched.
   - Taper the fibre fan gradually into that stretched strand (your
     improvement).
   - No dry halo and no forced first rupture.
   - Strands never cross a gas cell and are never drawn over the bran body.
   - Gas cells next to the coat flatten a little against it.
   - Yeast, rods and starch are excluded from the bran body at layout time.
     They may touch its edge.

## Performance (new, after Fable's pass)

Big anti-aliased paths are exactly what Fable found expensive: Skia draws
them as coverage masks on the CPU every frame.
- The bran is static, so it belongs in the **slow picture**.
- Measure its Skia CPU cost with
  `node tools/scope-preview/probe.cjs layers`, with `bake` both off and on.
- Target **≤ 1 ms Skia CPU** for the bran at 100% of plan. If it costs more,
  add it to the `bake` mask cache the same way the fibres are done in
  `scopeBake.ts`, or simplify the paths.
- Keep `bake` default off.
- Everything else still holds: at most 300 draws, no per-frame path
  building or allocation, no `'worklet'`, no MaskFilter blur, the timing
  untouched, `scope` off by default, and the seed sweeps and inside-cell
  strand check passing. Extend that check so strands over the bran body
  count as failures too.

## Report

Push, verify the push reached origin, then message Claude with:
- the commit id;
- **one contact sheet** at half size:
  - 0%, 50% and 100% whole grain at 100% of plan;
  - 100% whole grain at 50% and 130% of plan;
  - two other seeds at 100% whole grain;
- a **2× close-up crop** of the torn edge;
- draw counts, the bran's probe numbers with `bake` off and on, and the
  seed sweep result.

## Addendum from Donn: bran shows from about 20% whole grain

This replaces item 4 ("Whole grain amount") above.

Bran should start showing at about **20% whole grain**, as **only a corner
or edge of a big flake** poking into the view. Scale never changes: whole
grain controls **how much of the same huge flake is in frame**, not how big
it is.

- **Below about 18%:** no bran. The scene stays pixel-identical to
  `d787998` at 0%.
- **About 20–40%:** a corner or edge of the flake intrudes from a screen
  edge or corner. Mostly off-screen; the grain is visible, but no torn
  edge yet. It shows in most seeds.
- **About 40–75%:** more of the flake reaches into the view. The torn
  aleurone strip comes into view from about 50%.
- **About 75–100%:** the full combined look, spanning at least three gas
  cells.

Make it continuous: the same seed keeps the same flake, entry edge and
angle, and raising whole grain slides more of it into frame (in-view area
roughly proportional to whole grain). Dragging the slider should feel like
the flake drifting into view. Changing whole grain is a layout change only,
never per-frame work.

In the contact sheet, also show 20%, 30% and 75% whole grain at 100% of
plan, all with the same seed.

## Addendum 2 from Donn: start at 10%

This replaces the thresholds in Addendum 1. Everything else there stands
(same scale, more of the same flake slides into frame, continuous, layout
only).

- **Below about 8%:** no bran. The scene stays pixel-identical to
  `d787998` at 0%.
- **From about 10%:** every bake shows at least a **small corner** of the
  flake poking in from a screen edge or corner. Small in frame, never small
  in scale.
- **About 10–40%:** the corner grows into an edge reaching further in. Grain
  is visible.
- **About 40–75%:** more of the flake is in view. The torn aleurone strip
  shows from about 50%.
- **About 75–100%:** the full combined look, spanning at least three gas
  cells.

Each bake (seed) picks its own entry edge, angle and shape. Within one
bake, the flake stays put while whole grain changes.

Contact sheet: show 10%, 20%, 30%, 50%, 75% and 100% whole grain at 100% of
plan with the same seed, plus two other seeds at 100%.
