# Claude review 8: make the dough effects obvious

Build on 9303b8e. Donn compared review 7 side by side with review 5 in the
browser preview and asked for **stronger dough effects**. Right now:

- **Whole grain** works: amber flakes and tighter cells read clearly.
  Push it a little further, not a lot.
- **Hydration** at 90% barely opens the crumb. At 60% it barely tightens.
- **Starter** (5% vs 35% early on) is hard to spot.
- **Flour protein** (9% vs 14.5%) is close to invisible.
- **Salt** (1% vs 3%) is invisible.
- **Kitchen temperature** (64°F vs 88°F) is hard to spot.

The goal: someone glancing at a phone for two seconds can tell a wet dough
from a stiff one, weak flour from strong, and a starter-heavy early dough
from a lean one. Still the same microscope, never a cartoon.

## What must not change

- **Timing.** Dough details and temperature must never move the scene along
  the ripeness timeline. The timer owns that. `computeDoughState` keeps
  default inputs and `tempF` 76, as in review 7.
- **Typical dough** (75% water, 20% starter, 12.7% protein, 0% whole grain,
  2% salt, 76°F) must look exactly like review 7.
- Everything from reviews 1–7: no `'worklet'`, no MaskFilter blur, no
  per-frame path building or allocation, floors, the 50-seed sweep with
  clearance > 0. Draw count at most **300** at any stage for any
  combination (review 7 peaked at 292).
- Overproofed must still look overproofed, and underproofed underproofed,
  at every setting. A dough detail changes character, not stage.

Mark every new constant **(art choice)** or **(TODO verify against
references)**. Clamp every final multiplier.

## Targets, per input

Compare each extreme against typical at 100% of plan unless noted.

1. **Hydration** (55–100%). Wetter dough is more extensible, so it opens a
   bigger, more irregular crumb with thinner, glossier walls. Stiff dough is
   tight and even, with thick walls.
   - Mean cell size about **×0.7 at 60%** and **×1.4 at 90%** (was roughly
     0.82–1.2).
   - At 90%: clearly irregular shapes, a few cells noticeably bigger than
     their neighbours, walls visibly thinner, and the breath slack a bit
     bigger. At 60%: small round cells, a thick matrix and less wall
     movement.
2. **Starter** (5–50%), most visible **early** (up to ~40% of plan), easing
   to ×1 by ~80% of plan (keep that).
   - Early yeast and bacteria density about **×0.5 at 5%** and **×1.8 at
     40%** (was √, clamped to 0.6–1.6).
   - High starter early: more budding yeast, rod chains already gathering
     on the walls. Low starter early: sparse, quiet, mostly empty matrix.
3. **Flour protein** (9–15%). Strength shows in the gluten fibres and how
   evenly the cells hold.
   - Strong (14%+): bright, dense, well-aligned fibres; even, round cells;
     walls hold longer (tears later, keep your +0.15 shift).
   - Weak (all-purpose 11.7% and below): fibres visibly fainter, shorter and
     frayed, less aligned. Cells less even. By 115% of plan a weak dough
     should already show the first slack, sagging walls, where strong dough
     still looks taut.
   - All-purpose (11.7%) vs bread (12.7%) can stay subtle. 9% vs 14% must
     not be.
4. **Whole grain** (0–100%). Keep what works and push it about 25%: a few
   more and slightly larger flakes at 100%, the wall tint a little warmer,
   cells a little tighter.
5. **Salt** (1–3%). Salt tightens gluten and slows the microbes (lactobacillus
   growth stops completely at 4% NaCl, Gänzle et al. 1998).
   - 3%: calmer microbes (less jiggle, fewer buds), straighter and tighter
     fibres, slightly smaller cells.
   - 1%: livelier microbes, slacker and wavier fibres, softer walls.
6. **Temperature** (64–90°F). Keep the Gaussian balance (yeast best near
   27°C, bacteria near 32°C), but make it visible.
   - Warm (88°F): noticeably more rods, faster rod and yeast motion, and a
     looser breath.
   - Cool (64°F): fewer, slower rods; yeast the clear majority of activity;
     a calmer field.
   - Widen the multiplier clamp to about 0.45–1.9 if needed.

Combined extremes must stay inside the draw budget. Lower per-element counts
before you drop a visible effect.

## Report

Push, wait until the push reaches origin, then message Claude with:

- the commit id;
- **one contact sheet** PNG (half size is fine) with typical in the middle
  of each row, then each pair of extremes: hydration 60/90, starter 5/40
  (at 30% of plan), protein 9/14.5, whole grain 0/100, salt 1/3, and
  temperature 64/88;
- the worst clearance and the peak draw count across the extreme sweep;
- draw counts at 50/100/130/160% for typical dough, which should match
  review 7.
