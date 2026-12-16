# Claude review 7: the scene responds to the baker's dough details

Build after review 6. Donn asked for optional dough inputs with typical
defaults. Claude built the app side on `claude/eager-davinci-ziocx4`
(commit 77c85be): a collapsible "Dough details (optional)" section saved in
the bake store. **Do not merge that branch.** Claude wires the two together
when the branches merge. On your side, extend `ScopeBake` with plain optional
numbers:

```ts
hydration?: number;   // water ÷ flour, default 0.75
inoculation?: number; // starter ÷ flour, default 0.20
proteinPct?: number;  // flour protein %, default 12.7 (bread flour)
wholeGrain?: number;  // 0–1, default 0
salt?: number;        // salt ÷ flour, default 0.02
```

With every field at its default, the scene must look exactly like review 6.
Mark every constant **(art choice)** or **(TODO verify against references)**.

## Timing (changed: the timer now owns this)

Donn asked for these inputs to change the timer, so Claude made the app's
suggested bulk time account for starter, whole grain, salt and hydration
(commit 2f98c00 on `claude/eager-davinci-ziocx4`, `adjustForDough` in
`lib/doughDetails.ts`). The plan is now already scaled for this dough, just
as it was already scaled for temperature. So, for timing only, call
`computeDoughState` exactly as review 6 does: **every dough detail held at
its default**, and `tempF` at 76. Otherwise the dough would be counted
twice: a 30%-starter bake would get a shorter plan *and* ripen early
against it.

The dough details change only the **character** below, never where the
scene is on the ripeness timeline. Flour protein may still move tear onsets
a little (item 2), because strength changes gas retention, not speed.

## Realism defaults for the app (Donn's choice)

Donn picked the mix for the shipped app:

```ts
{ sizeSpread: true, bacteria: true, rodMotion: false, walls: false }
```

So the bubble sizes and bacteria count are realistic, and the bacteria
motion and wall thickness are beautiful. Make this the module default in
`scopeScene.ts` (the `let realism` initial value), so the app uses it
without wiring. Keep all four switches for the preview. Report draw
counts at 50/100/130/160% for this default mix, because more bacteria
costs draws.

## Character formulas

All at layout time, folded into `ScopeMood`. No per-frame cost.

1. **Hydration h.** Wetter dough is more extensible, so it opens a bigger,
   more irregular crumb with thinner walls (TODO verify).
   - Mean cell size × lerp(0.82, 1.2, (h − 0.60)/0.25), clamped. Same shape
     as the model's `bubbleScale`.
   - Irregularity and wall waviness rise with h; walls thin slightly.
   - Breath slack ×(1 + 0.6 × (h − 0.75)), clamped to 0.85–1.2.
2. **Flour strength s** (from protein). Stronger gluten holds gas longer
   and keeps cells even (TODO verify).
   - Tear onsets shift by +0.15 × (s − 0.84) of plan (later when strong).
   - Merge cap is ~4 at s ≥ 0.95 and ~6 at s ≤ 0.6.
   - Fibres are slightly brighter and denser with s, and cells a little more
     uniform.
3. **Whole grain w.** Bran particles physically cut gluten strands and
   puncture cell walls, giving a tighter crumb. Whole grain also brings
   more enzymes and minerals, which feed and buffer the microbes (TODO
   verify).
   - **New element: bran flakes.** Irregular, thin, warm-brown/amber
     flakes lying in the walls, count ∝ w (none at 0%), drawn as one or two
     layout-time paths. Next to a flake the fibres are interrupted.
   - Cells × (1 − 0.22 w); tear onsets −0.06 × w of plan.
   - Bacteria × (1 + 0.3 w), clamped with the other multipliers.
4. **Starter (inoculation) i.** More starter means more microbes from the
   start, and populations converge later.
   - Early density (up to ~40% of plan): yeast and bacteria ×
     clamp(√(i / 0.2), 0.6, 1.6), easing to ×1 by ~80% of plan.
5. **Salt c.** Salt tightens gluten and slows the microbes. Growth of the
   sourdough lactobacilli stops completely at 4% NaCl (Gänzle et al. 1998).
   - Microbe activity × clamp((0.04 − c) / 0.02, 0.4, 1.3): 1 at 2%, lower
     with more salt.
   - Fibres slightly more aligned, and cells × (1 − 3 × (c − 0.02)).

Multiply everything into the existing seed and temperature multipliers, then
clamp the final bacteria and yeast multipliers to 0.5–1.8, so extreme
combinations can't flood or empty the field.

## Preview API

Keep `scopeDough(fraction, bake)` as the single entry point. The new fields
flow through `ScopeBake`, and the preview will add sliders for them.

## Must stay true

Everything from reviews 1–6: draw budgets, floors, the seed sweep, and no
per-frame allocation. Bran flakes count toward the budget. Also sweep the
extremes: 60% and 95% hydration, 9% and 14.5% protein, 100% whole grain,
5% and 40% starter, 1% and 3% salt. Report the worst clearance and draw
count.

## Report

Push, wait for the push to finish, then message Claude with:
- the commit id;
- stills at 100% of plan for typical dough, 90% hydration, 100% whole
  grain, 11.7% protein, and 35% starter at 30% of plan;
- the extreme-sweep numbers;
- draw counts for the new realism default mix.
