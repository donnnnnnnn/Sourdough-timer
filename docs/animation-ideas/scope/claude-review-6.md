# Claude review 6: polish, a different dough every bake, and the baker's own inputs

Build after 545fbb1. Commit each part (A, B, C) separately so each can be
reviewed on its own. Donn approved all three.

## A. Two polish items from 545fbb1

1. **115% must differ from 100% at a glance.** Today you only see the change
   from 130% on. At 115% ("ripe, shape soon"):
   - fibres visibly start to lose their alignment;
   - rims are ~10% duller, with a slightly lazier breath;
   - one wall is visibly stretched thin and about to tear (a hairline
     opening is fine);
   - the first dense patch begins: a few cells ~10% smaller.
   It should read as "peak, tipping over", clearly between 100 and 130.
2. **Stronger fool's-crumb tunnels when underproofed (25–70%).** Today they
   are only a little bigger than their neighbours. Make 2–3 of them clearly
   2–3× wider than the cells around them, irregular and elongated, sitting
   in visibly tighter crumb. They settle into the honeycomb by ~85% as now.
   Part C changes how many there are, depending on folds.

## B. A different dough every bake (seeded variety)

Donn: "sourdough never works exactly the same twice", and users will notice
a scripted animation. Within one bake the scene must stay stable: reopening
the app mid-bulk shows the same dough. Every new bake looks different.

- **Seed:** one number per bake. The app passes `bulkStartTimestamp`. The
  same seed always gives the same scene. No `Math.random()` anywhere in the
  scope code: use the seeded generator you already have.
- **What the seed varies** (all at `buildScope`/layout time, no per-frame
  cost):
  - Field arrangement: mirror and/or rotate the whole lattice by 180°, plus
    jitter of every site within the bounds that keep your clearance checks
    passing.
  - Which cells become the fool's-crumb tunnels, and which seams tear, chosen
    from candidate lists you know are valid.
  - Tear onsets shifted by up to ±4% of plan, and dense-patch locations.
  - Placement of yeast, starch and rod chains, and crowd scatter.
  - A small "starter personality": bacteria count ×0.85–1.15 and yeast
    vigour (budding, plumpness) ×0.9–1.1.
- **The story never changes.** At 50 / 100 / 130 / 160% every seed must still
  read as under / proper / over / very over. Randomness lives in the layout
  and small timings, not in the arc.
- **Quality gate.** A procedural layout can produce an ugly or invalid field.
  Run your existing clearance and reverse-sweep checks on each candidate. If
  a seed fails, step deterministically to the next candidate. Extend
  `tools/scope-check.cjs` to sweep at least 50 seeds. Report how many pass
  first time, and the worst clearance.
- **Within a bake:** keep motion non-repeating (noise-driven, no visible loop
  period). Check that nothing has a period under ~60 s that a person could
  notice.

## C. The baker's real inputs drive the scene

The app collects: dough temperature (°F dial), the planned bulk time, fold
times, and rise marks (the baker's own "% risen" observations, shown in the
Corridor chart). The scene receives none of these today (it uses
`DEFAULT_INPUTS` and no folds). Wire them in with these formulas. Mark every
constant **(art choice)** or **(TODO verify against references)** in comments.

**Important: don't double-count time.** The planned time already scales with
temperature (`lib/bulkCoach.ts`: 2× per 15 °F). The scene's progress is
elapsed ÷ plan, so temperature must **not** speed up or slow down the arc
again. Inputs change the *character* of the dough, not its schedule.

### C1. Rise → gas fraction (geometry, the most direct link)

A dough that has risen by R (0.65 = 65%) holds a gas volume fraction of

  φ(R) = 1 − (1 − φ₀) / (1 + R),  with φ₀ ≈ 0.10 of gas after mixing
  (TODO verify φ₀ against references).

So 0% rise gives φ ≈ 0.10, 65% gives ≈ 0.45, and 100% gives ≈ 0.55. Use φ,
normalised to φ(0.65), as the foam's inflation in place of the model's
`gasVolume` alone.

- R comes from the baker's latest rise mark when there is one. Between and
  after marks, carry it forward along the expected curve
  (`estimatedRise(elapsed, plan)` in `lib/bulkCoach.ts`), offset by the last
  observed gap.
- **Ripeness nudge.** If the dough is ahead of or behind the expected rise,
  the scene should look correspondingly further along or behind. Shift the
  fraction used for the crumb story by half of the observed gap, converted
  through the slope of `estimatedRise`, and clamp the shift to ±15% of
  plan. "Half" reflects that rise marks are rough (art choice). This is how
  bakers judge readiness: by rise, not only the clock.
- With no rise marks, R = `estimatedRise`, which gives today's behaviour.

### C2. Temperature → which microbes thrive

Published sourdough growth optima: the yeast (*Candida milleri*, now
*Kazachstania humilis*) grows best near **27 °C** and the lactobacilli near
**32 °C** (Gänzle, Ehmann & Hammes 1998, AEM 64:2616; a later rye study
gives 28 / 32 °C). So:

- relative growth g(T) = exp(−((T − T_opt)/w)²), with w ≈ 7 °C (art choice);
- the bacteria multiplier is g_LAB(T) / g_LAB(24.4 °C), and the yeast
  vigour multiplier (budding, plumpness, brightness) is
  g_yeast(T) / g_yeast(24.4 °C). 24.4 °C is 76 °F, today's default;
- clamp both to 0.6–1.6.

The result: a warm 88 °F dough is visibly bacteria-rich and tangy-looking,
while a cool 68 °F dough is sparser and calmer, with the yeast relatively
favoured. This is consistent with bakers' "warm = more sour" experience
(TODO verify against references).

- **Warm dough is slacker** (TODO verify): breath amplitude ×(1 + 0.02 ×
  (T − 24.4 °C)), clamped to 0.85–1.2. Wall waviness rises slightly too.

### C3. Folds → stronger, more even network

Each recorded fold (stretch-and-fold or coil fold) develops the gluten and
redistributes gas: large irregular pockets are divided up, so the crumb
becomes more even (TODO verify against references; this is standard
practice in baking texts).

- Pass the real fold events to `computeDoughState`, which already models
  them. Convert fold times to model progress through `scopeProgress`.
- **Tunnels:** each fold before ~60% of plan shrinks the fool's-crumb pockets
  by ×0.7 toward their neighbours' size. A bake with **no folds** keeps
  irregular pockets visible into the "ready" stage: an under-developed,
  irregular crumb, which bakers will recognise.
- **Alignment:** each fold steps fibre alignment and brightness up a little,
  saturating after ~4 folds.
- **The fold moment:** a gentle settle at the fold time. Inflation dips
  ~5% and recovers over ~3% of plan, the fibres visibly re-comb, and
  nothing pops (layout-time, interpolated across 0.5% steps).

### API (the browser preview depends on these exact names)

```ts
export type ScopeBake = {
  seed: number;                     // bulkStartTimestamp
  tempF: number;                    // doughTempF
  foldsAt: number[];                // fold times as fractions of plan
  riseMarks: { at: number; pct: number }[]; // at = fraction of plan, pct = % risen
};
export const DEFAULT_BAKE: ScopeBake;          // seed 0, 76 °F, no folds, no marks
export function scopeDough(fraction: number, bake: ScopeBake): { st: DoughState; mood: ScopeMood };
export function buildScope(w: number, h: number, settings?: ScopeRealism, seed?: number): ...;
export function layoutScope(field, st: DoughState, mood: ScopeMood): Scope;
```

`ScopeMood` carries the derived multipliers (φ, bacteria, yeast vigour,
slack, settle, tunnel shrink), so layout and drawing read them without
recomputing. Keep `scopeProgress`, `setScopeRealism` and `getScopeRealism`.

**App wiring:** add an optional `bake?: ScopeBake` prop to
`SkiaFermentationScene`, used only on the scope path. In
`app/(tabs)/index.tsx`, pass it from the store: `bulkStartTimestamp`,
`doughTempF`, `foldTimestamps` and `riseMarks` converted to fractions of
`targetDurationMinutes`. Memoise it so the layout rebuilds only when an input
actually changes or the quantised progress steps, never on every timer
tick. This is the only change outside the scope files and the scene prop.

## Must stay true

- Everything from the brief and reviews 1–5: no `'worklet'`, no MaskFilter
  blur, no per-frame path building or allocation, `scope` off by default,
  today's scene and `model/doughState.ts` untouched, microbes and starch in
  the walls, and the review 4 floors.
- Draws stay within ~10% of 545fbb1 in beautiful mode at every seed, and
  within ~+20% in realistic mode.
- `npx tsc --noEmit`, the reverse sweeps and the 50-seed sweep all pass.
- **Keep commits light:** save stills at half size (or JPEG). The last push
  carried ~12 MB of PNGs and took minutes. If a push is slow, wait for it to
  finish before messaging.

## Report

Push to `codex/animation-detail`, then message Claude with:
- the commit ids for A, B and C;
- the seed-sweep results (pass rate, worst clearance);
- draw counts at 50 / 100 / 130 / 160% for the default bake;
- stills: 100% and 115% default; 50% with no folds vs four folds; 100% at
  68 °F vs 88 °F; 100% for three different seeds.
