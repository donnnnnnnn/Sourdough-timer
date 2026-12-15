# Claude review 4: a crumb story bakers recognise, and a beauty/realism switch

Build this after review 3 (stronger breathing) is pushed. Read
`docs/animation-ideas/scope/science-audit.md` first; this round acts on it
(commit that file too).

Donn's direction, in his words: stretch the truth where accuracy loses
beauty; let him toggle between "unreal but beautiful" and "realistic"; show
the gluten network weakening and what really happens to the alveoli (some
merge into oversized holes, other areas get denser) **without** it looking
like the network collapsed or disappeared, as the original animation did; and
make the arc read the way bakers know under-, properly and over-fermented
bread turns out, shading the biology a little where that helps.

## 0. Fix the timeline first (scope path only)

With `DEFAULT_INPUTS`, `computeDoughState` reaches "Peak Bulk" at 41–60% and
"Over-fermented" from 64% of the baker's planned bulk time
(gas 0.23, wallIntegrity 0 by 100%). The timer clamps `fraction` to 0–1, so a
baker who hits their planned time sees deep overproof, and real overproof
past the target is never shown.

For the scope scene only (today's scene untouched, `model/doughState.ts`
untouched):

- Export `scopeProgress(fraction: number): number` from `scopeScene.ts`,
  mapping the baker's fraction (elapsed ÷ planned, **uncapped**, clamp it to
  0–1.6 yourself) onto the model's progress, so that 100% of the planned time
  lands at the model's Peak/Ripe edge (≈0.55–0.60) and over-fermentation
  begins around 115–120% of the plan. A monotone piecewise curve is fine.
- In `SkiaFermentationScene.tsx`, when `flags.scope` is on, compute `st` from
  `scopeProgress(fraction)` instead of `clamp(fraction, 0, 1)`. Keep the 0.5%
  quantisation. Demo progress (`flags.demoProgress`) keeps meaning model
  progress as now.
- Write the mapping and its reasoning in a comment; mark the exact numbers as
  art choices.

## 1. The crumb story (three acts, by baker's fraction)

Aim for something a baker would recognise from cut loaves. Shading the truth
is allowed when it serves recognition; say so in comments.

**Underproofed (≈0–70% of plan).** Tight foam: small cells, thick creamy
walls, taut bright fibres. A few oversized irregular pockets sit among the
tight areas, which is the "fool's crumb" bakers know from underproofed loaves.
(Licence: in reality those big holes mostly open in the oven.) Sizes are
uneven in a lumpy way: tight here, one big pocket there.

**Properly fermented (≈85–110%).** The most beautiful moment. An open, lively
honeycomb: varied sizes spread evenly across the field, thin glossy walls,
aligned taut fibres, the brightest rims and the strongest breathing. Nothing
torn.

**Overproofed (≈120–160%).** The network weakens, but visibly *remains*:
- Fibres slacken: less aligned, a little wavier, frayed ends, slightly dimmer.
- Some walls tear and neighbours merge into a few large, ragged holes (the
  existing tears, possibly one or two more).
- Elsewhere the foam **densifies**. Gas has escaped and the matrix slumps, so
  cells in those regions shrink and lose their tension, and the walls between
  them thicken and pack tighter. The result is a patchwork: a few big ragged
  voids beside tighter, smaller, duller cells. That is how an overproofed
  slice looks: denser overall, with some big irregular holes.
- Breathing gets lazier and lower (review 3 already started this).
- **Floors:** the matrix film stays at least ~70% of its peak brightness, at
  least ~80% of walls stay intact, at most ~6 merges in view, and nothing
  goes black or empty. It should read "tired and slumped", never "gone".

All of this happens at layout time (`layoutScope`, re-run per 0.5% step), so
no per-frame cost. Transitions between steps must be smooth when scrubbing
both ways: no popping.

## 2. Beauty / realism switches

Four independent switches, **default = beautiful**:

| Switch | Beautiful (default) | Realistic |
|---|---|---|
| `sizeSpread` | Sizes follow the three-act story above | Spread also widens steadily through bulk: bigger cells keep pulling ahead (audit row 2) |
| `bacteria` | **Several times today's count** (see 2a): bacteria clearly outnumber yeast at a glance | A crowded field: denser again, mostly faint and out of focus, approaching "far more bacteria than yeast" (a true 100:1 isn't needed) (audit row 12) |
| `rodMotion` | Today's motion | Non-motile: a small damped jiggle only, nothing that travels or looks like swimming (audit row 11) |
| `walls` | Thin luminous walls | Walls a third to half a cell wide on average, pinched thin only where cells nearly touch (audit row 5) |

### 2a. More bacteria in both modes (Donn's call)

Today there are about 18 rod chains to ~10 yeast cells, roughly 6 rods per
yeast. Real sourdough has about 100 bacteria per yeast cell. Donn wants a lot
more bacteria **even in beautiful mode**:

- **Beautiful:** at least 5× today's rods in view. Most of the new ones sit
  in a soft, out-of-focus depth layer (pairs and short chains, faint lilac
  haze), with today's sharp chains in front. It should read as "the walls are
  alive with bacteria" while yeast stays the star.
- **Realistic:** at least 15–20× today's rods, so the walls look teeming.
- They live in the walls only, like everything else, and thicken as acidity
  and microbe activity rise (more of them late in bulk, as now).
- Cost: draw the background crowd as one or a few **layout-time paths**
  (re-laid per 0.5% step, positions taken from the wall regions), with a
  slow shared drift/jiggle by transforming whole groups, never per-rod draws
  or per-frame paths. Only the front sharp chains keep individual motion.
  This must stay inside the draw budgets below.

API (the browser preview depends on these exact names):

```ts
export type ScopeRealism = { sizeSpread: boolean; bacteria: boolean; rodMotion: boolean; walls: boolean };
export function setScopeRealism(r: Partial<ScopeRealism>): void;
export function getScopeRealism(): ScopeRealism;
export function scopeProgress(fraction: number): number;
```

A module-level setting is fine. After `setScopeRealism`, the caller re-runs
`buildScope` and `layoutScope`. Also add one HUD chip, `real`, in
`perfFlags.ts` that turns all four on together, so Donn can compare on the
phone. In the scene, rebuild the field when it changes.

Both modes must look good. Where realistic would look ugly, find the
nearest-to-true version that still looks good, and note the compromise in a
comment.

## Must stay true

- Everything from the brief and earlier reviews: no `'worklet'`, no
  MaskFilter blur, no per-frame path building or allocation, `scope` stays
  off by default, today's scene is untouched, never edit
  `model/doughState.ts`.
- Microbes and starch stay in the walls in every act and mode, at peak breath.
- Draws: beautiful mode within ~10% of review 3's counts; realistic mode
  within ~+20%.
- `npx tsc --noEmit` passes; reverse-scrub check passes.

## Report

Push to `codex/animation-detail`. Message Claude with:
- the commit id;
- the `scopeProgress` mapping (a few sample points);
- draw counts at 50%, 100%, 130% and 160% of plan, in both modes;
- stills at those four points in beautiful mode, and at 100% in realistic
  mode.
