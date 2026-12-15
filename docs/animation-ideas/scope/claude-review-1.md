# Claude's review of scope round 1 (commit 1e4be69)

The code review passed: no MaskFilter, no per-frame allocation, `ink()` sets
alpha explicitly, `tsc` passes, and draws are down from 416 to 292 at 85%.
The look is a huge step up. Donn asked for a polish pass before any phone
build: "beautiful and lifelike". Work through these in order.

1. **85% and 97% look almost identical.** The end of bulk should read as
   visibly later: more bubbles and bigger ones (a second large cap entering,
   small pockets merging), more bacteria, the gluten film mostly torn into
   loose wisps, and yeast slightly less plump with fewer new buds as sugar
   runs low. Drive all of it from `gasVolume`, `acidity`, `glutenDamage`,
   `sugarAvail` and `microbeActivity`, and make the change continuous across
   the slider, not a jump.
2. **The yeast at 85% sit on a diagonal line** (top-left to bottom-right
   through the middle), which looks arranged. Scatter them more naturally:
   loose clumps of 2–3 (mother and daughter), a few loners, and empty space
   between.
3. **Gluten pinches into points,** so the strands converge like hair or sail
   rigging around the starch. Real gluten under a scope is a translucent,
   veined sheet with fibres that run mostly parallel along the stretch
   direction and fray at torn edges. Fewer convergence points, more soft film.
4. **The violet rods are too neon** and pull the eye from the yeast. Bring
   their brightness down about 25%, desaturate them slightly, and vary rod
   length within a chain (roughly ±20%) so the chains don't look stamped.
5. **Starch colour:** teal is the art spec's amylase colour
   (`docs/fermentation-art-spec.md`). Make starch a pale, cool silver glass
   (near-white rims with only a hint of blue), so the yeast stays the warm
   hero.
6. **Motion:** Donn now watches the scene live in a browser preview that
   Claude rebuilds from your pushed commits, so motion counts as much as the
   stills. Keep the jitter subtle and organic. Nothing should move in perfect
   sine loops that the eye can spot repeating.

Keep the draw count at or below 292 at 85%, with the same rules as before.
When you're done: re-render the six stills (overwrite them), commit, push
`codex/animation-detail`, and message Claude with the commit id and the new
draw counts.
