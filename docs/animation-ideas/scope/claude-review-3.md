# Claude review 3: stronger breathing (scope foam, after 0866211)

Donn watched 0866211 in the browser preview and asked for **stronger breathing**.
The travelling wave is right in character but too faint to read: patches stretch
about 1–2%, so at a glance the foam looks still. Keep everything else.

## What to change

1. **Make the breath readable at arm's length.** Aim for each patch to swell and
   relax by roughly 4–6% in scale at its peak (today: `swell` 0.005, `pull`
   0.014 + 0.004). Tune by eye; it should be obvious when you look for it and
   calm when you don't. No jitter: smooth, slow, organic.
2. **Breath, not shiver.** One slow cycle of about 4–7 seconds per patch, with the
   wave still travelling across the field so neighbouring patches are out of
   phase. Avoid any visible loop length (keep the noise-modulated phase).
3. **Let the light breathe with it.** As a patch swells, its rims brighten a
   little and the travelling glint moves along the rim; as it relaxes, they
   dim back. Reuse `motion[3]` (shimmer); no new paths.
4. **Scale the breath with the dough.** Gentle early (little gas), strongest
   mid-to-late bulk while walls are thin and pressure is high, then a little
   slacker and lazier after the walls start tearing (over-proofed dough is
   weaker). Use `pressure`, `glutenStrength`, `glutenDamage`/`wallIntegrity`
   (already in `st`). Never `model/doughState.ts`.

## Must stay true

- Walls stay joined: no gaps between patches, and both sides of each tear stay
  in the same patch at full amplitude.
- Microbes and starch stay in the walls. At peak swell a gas cell must not slide
  over a yeast cell, rod chain or starch grain. Check this at 40%, 85% and 97%
  with the strongest phase, and say in your report how much margin is left.
- Brief rules as before: no `'worklet'`, no MaskFilter blur, no per-frame path
  building or allocation (transforms and existing paths only), switch stays off
  by default, draws at 85% and 97% stay within ~10% of 0866211 (254 / 270 at t0).
- Don't change cell sizes or their distribution yet: a science audit of the foam
  is running and may change that in the next round.

## Report

Push to `codex/animation-detail`, then message Claude the commit id, the new
amplitude and period, the margin at peak swell, and the draw counts. Include an
8-second clip at 85% like `wall-motion-85.mp4`.
