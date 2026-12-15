# Astra’s first round of microscope details

Ranked by visible gain per unit of render cost on the current full-size scene.
These are lighting and drawing choices from the [art spec](../fermentation-art-spec.md).
The reference folder has a reading list only. None of these ideas makes a new
biology claim or changes populations, timing, paths of travel or dough state.

Costs below are estimates per scene draw and per visible glass replay. Even
the cached slow picture costs Android main-thread time on replay. Only its
JS recording runs every second or third accepted tick.

For each comparison, long-press **· perf ·**, select **sim bulk 85%** and
leave all other switches at their defaults. Take a baseline, turn on one
effect, then switch it off again. Give each setting three seconds to settle
and watch several one-second windows both still and scrolling. Repeat at 97%.
Look for steady or higher fps and no increase in worst ms, late/s, hitch/s
or JS work (average and max). Compare similar panes/s and check the first
toggle for a hitch too. Reject visual losses even if the numbers improve.

### 1. Glassy bubble rims

- What the owner would see: A fine honey-colored lip inside a soft glow. A white reflection rocks along the upper left edge, leaving the center clearer.
- What drives it: Existing gasVolume, size, wobble and fade.
- How it works: Combine the faint fill, bright seam and soft falloff into one reusable radial gradient. Scale it with the existing radius and use the current white dot for the reflection. Leave the rise and recycling math alone.
- Render cost: Two draws per visible bubble instead of three on the main thread every tick. Removes one blurred stroke with default masks and avoids overlapping fill and ring. One fixed shader.
- Jank risk: Low. A larger disc than the old fill covers the soft edge, so check fill cost.
- How we'd test it: `film` with ring on mask, then grad. Check fps, worst, late, hitch and JS work as above, especially on many overlapping bubbles.
- Constraint check: The film owns only bubble shading when enabled. Keep all other rings, scene scale and the fast clock intact.

### 2. Curved violet chains

- What the owner would see: The little violet rods turn to follow the bend in each chain. The bright ends point along the curve, including near the tips.
- What drives it: Existing microbeActivity layout and ambient chain rotation.
- How it works: The rod centers already lie on a parabola but every rod faces the same way. Precompute the local tangent for each position at layout time and rotate the rod and any split detail together.
- Render cost: Same main-thread draws, masks and nominal coverage. A few numbers per chain at layout time, small angle arithmetic on slow recordings only.
- Jank risk: Low. Reuses existing transforms with no per-frame geometry allocation.
- How we'd test it: `bend` on longer chains. Check fps, worst, late, hitch and JS work as above, and watch for gaps at the ends.
- Constraint check: Preserve rod counts, centers and division state. No new LAB rules.

### 3. Depth in amber cells

- What the owner would see: Tiny grains stand out around the bright center of a gold cell. As it tilts, near and far grains shift slightly against one another.
- What drives it: Existing microbeActivity brightness and ambient cell motion.
- How it works: Give the existing dots stable depth offsets and spread their positions away from the brightest center using the same seeded samples. Project a gentle tilt onto those positions with one shared motion term per cell. Keep the flecks inside the wall.
- Render cost: Same dot budget, no additional blur or passes on the main thread. Precompute directions at layout time and replace repeated grain trigonometry with scalar math on slow ticks.
- Jank risk: Low. No new sprites or shader variants.
- How we'd test it: `grain` on large amber cells. Check fps, worst, late, hitch and JS work as above, plus flicker during rotation.
- Constraint check: Keep the original seeded layout stream and bud cycle. No new claims about cell contents.

### 4. Swept gluten fibers

- What the owner would see: Some long amber threads have a gentle S bend between their glowing anchors.
- What drives it: glutenStrength, glutenDamage and the existing sway.
- How it works: Replace the intact quadratic with a cubic using opposing offsets along the strand normal. Precompute a signed amount per strand and leave snapped ends alone.
- Render cost: Same main-thread strokes and masks. A cubic can take more segments and cover a slightly wider mask on every replay.
- Jank risk: Medium. Masked paths are already costly.
- How we'd test it: `sweep` with strand on mask and stack. Check fps, worst, late, hitch and JS work, including early bulk when the web is easy to see.
- Constraint check: Reuse the scratch path, keep junctions and break thresholds fixed.

### 5. Side-lit red clusters

- What the owner would see: Red clumps show distinct lobes in different orientations instead of repeating the same silhouette.
- What drives it: Existing acidity and glutenDamage visibility, ambient orientation.
- How it works: Rotate the current lobe offsets around each cluster center using a seed angle cached at layout. Preserve their relative sizes, glow and approach to the junction.
- Render cost: Same main-thread draws, overdraw within a cluster and halo. A few multiplies per slow recording.
- Jank risk: Low. No extra transforms or filters on replay.
- How we'd test it: `lobes` at 97%. Check fps, worst, late, hitch and JS work and inspect contact with the web.
- Constraint check: Keep the current targets and interaction timing.

### 6. Depth around teal rings

- What the owner would see: The beads on the near side of a teal ring look larger than the ones rolling away.
- What drives it: Existing spin, fermentation and sugarAvail visibility.
- How it works: Use the vertical component of each knob position to vary the radius of its dot and glow together. Balance the near and far areas around the original size.
- Render cost: Same main-thread dots, glows, masks and roughly the same covered area. Scalar scaling at slow cadence.
- Jank risk: Low. Biggest gain is early, when these rings are bright.
- How we'd test it: `knobs` in autolyse and live early bulk, then the late simulations. Check fps, worst, late, hitch and JS work.
- Constraint check: Keep speck trajectories and ring timing fixed.

### 7. Uneven light in green clusters

- What the owner would see: Yellow-green groups have a brighter side and a softer side as they drift.
- What drives it: Existing acidity visibility and ambient shimmer.
- How it works: Bias the individual orb radii by their position relative to the shared center. Normalize total squared radius once per layout and keep singletons untouched.
- Render cost: Unchanged main-thread glow count, approximate coverage and blur. Layout-time arithmetic only.
- Jank risk: Low. Small, late-appearing details limit the payoff.
- How we'd test it: `facets` at 97%. Check fps, worst, late, hitch and JS work, and look for any lost small dots.
- Constraint check: Keep the palette and cluster membership.

### 8. Directional junction glints

- What the owner would see: The golden knots where threads meet have a tiny bright edge angled toward a connected thread.
- What drives it: Existing glutenStrength and glutenDamage visibility.
- How it works: Store a short offset toward a connected neighbor at layout time. Shift the inner light by a fraction of its radius while keeping the halo centered, skipping damaged contacts.
- Render cost: Same main-thread glow and halo, slight change in overlap. Two scalar offsets per eligible node on slow ticks.
- Jank risk: Low. Small payoff and possible visual misalignment on thin strands.
- How we'd test it: `knots` on intact and damaged webs. Check fps, worst, late, hitch and JS work and confirm the lights stay attached.
- Constraint check: No additional lines, filters or changes to network connectivity.

## Leave out of this round

Extra blurred lines for each fiber multiply the cost of the most expensive
paths in the scene and the panes. A whole-scene glow swap and reduced
resolution already failed the Pixel 9 comparison. Keep the proven scroll,
glass and renderer defaults so each new chip has one clear comparison.
