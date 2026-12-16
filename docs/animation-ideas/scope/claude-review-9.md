# Claude review 9: strands stay inside the walls

Build on 04c0201. Review 8 worked: hydration, starter, temperature, whole
grain, weak flour and low salt all read clearly at phone size. Donn wants it
kept.

One problem. With **strong flour (14–14.5% protein)** and **3% salt**, the
gluten strands turn into bright, straight gold lines that run across the gas
cells, like a web laid over the scene. Check `review-8.png` (protein 14.5%
and salt 3% panels) or the preview at 100% of plan.

Two causes, as far as Claude can tell from `weave()` in `scopeFoam.ts`:

- Strands are laid along the straight power-diagram edges between seeds,
  with ends overshooting by ±14 plus jitter. Once the cells round out, those
  straight lines no longer match the real rims, so they cut across gas.
- In review 7 that was hidden because the strands were faint and bowed.
  Review 8 makes strong dough brighter (`fibreAlpha` up to ×1.53), thicker
  (`thickness` up to 1.85) and straighter (`splay` down to 0.24), so the
  crossings show.

Real gluten sits in the dough between the cells and never crosses gas.

## Fix

1. **No strand is ever visible inside a gas cell**, at any setting, stage,
   seed or realism mix. Choose the cheapest way that holds:
   - Draw the cell interiors opaquely enough over the strand layer.
   - Or clip the strand layer to the matrix (field minus cells), using a
     path built at layout time, never per frame.
   - Or build the strands so they end before the rims.

   Measure the clip cost if you clip. A per-frame `clipPath` over a complex
   path can be expensive on the Pixel's GPU. Pick the one that adds least
   to the frame.
2. **Taut strands follow the walls.** Strong, salty dough shows tension as
   strands running *along* each wall, parallel to and hugging the actual
   cell rims (curving with them), packed tighter and brighter, and meeting
   cleanly at the junctions. No straight chords between junctions that leave
   the wall, and no ends poking out into a cell.
3. **Keep the strength story readable.** 14.5% should still look clearly
   stronger than typical: brighter, denser, more orderly bundles, even
   round cells, and later tears. 9% stays faint and frayed. 3% salt reads
   as tight and orderly, 1% as slack and wavy. Just without the web.
4. **Typical dough may change only where strands were crossing cells.**
   Say how much, and show a typical still next to review 8's.

Everything else from reviews 1–8 still holds: no `'worklet'`, no MaskFilter
blur, no per-frame path building or allocation, the timing untouched, the
50-seed sweep, and at most 300 draws.

## Check it automatically

Add a measure to `tools/scope-check.cjs`: render the strand layer alone,
then count lit strand pixels inside every gas cell, with each cell shrunk
1.5 pt inward so anti-aliased rims don't count. Report the worst share
across the extreme sweep (protein 9 / 14.5, salt 1 / 3, hydration 60 / 90,
whole grain 100, temperature 64 / 88) at 50, 100, 130 and 160% of plan. The
target is **0**. Anything above 0.1% of a cell's area fails.

## Report

Push, wait until the push reaches origin, then message Claude with:

- the commit id;
- the inside-cell strand number (worst case and where);
- a contact sheet, at half size, of protein 14.5% and salt 3% at 50, 100
  and 130% of plan, plus protein 9% and typical at 100%;
- draw counts for typical at 50/100/130/160% and the sweep peak;
- the extra frame cost of the fix, if you measured one.
