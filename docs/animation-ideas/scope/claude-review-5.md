# Claude review 5: polish the crumb story and the realism switches (after 60760cc)

Donn saw 60760cc in the browser preview at 50 / 100 / 130 / 160% of plan,
plus realistic mode at 100%. The 100% honeycomb is lovely, and so is the
tired-but-intact network at 160%. Keep both. Four things fall short of
review 4. Fix only these.

## 1. Underproofed has no "fool's crumb" pockets

At 50% every cell is small and similar. Review 4 asked for a few oversized,
irregular pockets among tight areas. That is what bakers recognise in an
underproofed slice.

- From about 25% to 70% of plan, show **2–3 pockets, each 2–3× the width of
  their neighbours**. Make them irregular or elongated (tunnel-like), not
  round. The cells around them stay tight, with thick walls.
- They are existing cells that trapped more air at mixing or folding, not new
  bubbles. They grow with everything else and then settle: by about 85% they
  are only somewhat larger cells inside the even honeycomb. Shape and size
  change at layout time and must be smooth both ways: no popping.
- Mark this as licence in a comment (real fool's-crumb holes mostly open in
  the oven).

## 2. 130% barely differs from 100%

Overproof only reads at 160%. A baker at 130% of plan has clearly overproofed
dough, so it must look different at a glance. Build a ladder where each step
looks visibly more tired than the last: **100 → 115 → 130 → 145 → 160**.

- **115%:** ripe. Fibres just start to lose their alignment, and the rims are
  a touch less bright.
- **130%:** clearly over. Fibres are slack and wavy and about 25% dimmer, rims
  about 20% duller, and the breath is lazier. One or two merges are open, and
  at least **two regions are visibly denser**: cells there 20–30% smaller and
  duller, with thicker walls between them.
- **145–160%:** the most tired. More merges, up to the cap in review 4. The
  dense patches spread. The network still visibly remains.
- The review 4 floors still hold: the wall layer keeps at least ~70% of peak
  brightness, at least ~80% of walls stay intact, at most ~6 merges, and
  nothing goes black or empty.

## 3. The extra bacteria are too faint (beautiful mode)

The 5× crowd reads as a few lilac specks. Donn wants it to read as **"the walls
are alive with bacteria"** at phone viewing distance, with yeast still the
star.

- Make the background rods bigger and brighter: about 1.5–2× their current
  length and width, and enough alpha that you see many individual pairs and
  short chains, not a haze.
- Add a mid-depth layer that is half-sharp, between the soft crowd and the
  sharp front chains, so the population has depth.
- The count rises with acidity and activity as now. Keep the layout-time
  paths and group transforms. No per-rod draws, no per-frame paths.
- In the scope, they sit in the walls only.

## 4. Realistic mode is barely distinguishable

Toggling "All realistic" should **obviously** change the picture at a glance.
Today the walls are only slightly thicker and the bacteria haze is a little
denser.

- **Walls:** on average a third to half a cell wide, clearly thicker, and
  pinched thin only where cells nearly touch.
- **Bacteria:** clearly teeming, well beyond the new beautiful level.
- **Size spread:** the bigger cells visibly pull ahead through bulk.
- **Rod motion:** a still, damped jiggle (fine as is).
- Both modes must still look good.

## Must stay true

- Everything from the brief and reviews 1–4: no `'worklet'`, no MaskFilter
  blur, no per-frame path building or allocation, `scope` off by default,
  today's scene and `model/doughState.ts` untouched, and microbes and starch
  stay in the walls at peak breath in every act and mode.
- The `ScopeRealism` / `setScopeRealism` / `scopeProgress` API is unchanged.
  The browser preview depends on it.
- Draws: beautiful mode within ~10% of 60760cc; realistic mode within ~+20%.
- `npx tsc --noEmit` and the reverse sweeps pass.

## Report

Push to `codex/animation-detail`. Message Claude with:
- the commit id;
- draw counts at 50 / 100 / 130 / 160% in both modes;
- stills in beautiful mode at 50, 100, 115, 130, 145 and 160%, plus realistic
  mode at 100% and 130%;
- one 2× crop of a wall region at 100% in beautiful mode, showing the
  bacteria.
