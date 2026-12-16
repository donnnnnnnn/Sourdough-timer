# Claude's review 2: replace the bubbles and gluten with one foam layer

Donn watched the live preview and liked it ("much better"). His note: the
air bubbles seem off. He expects a **network or lattice of gas cells, mostly
fairly consistent in size with a few large irregular ones**, with the
gluten/air lattice **all throughout as one translucent layer and the microbes
overlaid on it.** That matches the science, so build it.

## The science (general bread science; the reference PDFs aren't uploaded yet, so mark each claim `TODO verify against references`)

- Gas cells come from **air trapped during mixing**. Yeast CO₂ dissolves into
  the dough's water and diffuses into those existing cells. **Fermentation
  doesn't create new cells**: it inflates the ones already there. So no
  bubble should fade in from nothing or fade out, as the small pockets do now.
- Dough during bulk is a **foam**: gas cells separated by walls of
  gluten–starch matrix. Early on the cells are small, round, far apart and
  fairly uniform, with thick walls. As gas builds, the cells grow, press
  against each other and turn rounded-polygonal, and the walls thin. The size
  spread widens over time (big cells grow at small ones' expense).
- Late in bulk, some thin walls **rupture**. Neighbours merge into a few
  **large, irregular cells** with ragged wall remnants. Drive this from
  `glutenDamage` and `wallIntegrity`.
- **Microbes and starch live in the matrix, never inside a gas cell.** Yeast,
  bacteria and starch granules sit in the walls, often at the thicker
  junctions where three walls meet.
- **Scale is artistic licence:** real gas cells are tens to hundreds of µm,
  far bigger than this field at yeast magnification. Draw them smaller than
  life (most cells about 60–140 pt across, walls about 8–40 pt thick, with a
  few large ones crossing the screen edge) and say so in a code comment.
  Claude will say so in the glossary too.

## The look (darkfield)

- **One matrix layer** fills the field: a faint, veined, translucent film,
  the gluten. The interface where matrix meets gas scatters light, so
  **each gas cell has a thin bright rim and a dark interior** with at most a
  faint inner highlight.
- Fibres in the walls run along the stretch direction, and torn walls fray.
- Starch granules, yeast and bacteria are overlaid on the walls, as now.

## Motion

- The whole lattice breathes slowly as cells inflate with `gasVolume`.
- Rims shimmer subtly. Nothing pops in or out.
- When a wall ruptures, the two cells merge smoothly over a second or two
  (drive it from progress, so scrubbing the slider plays it forward and
  back).

## Performance

- Compute the lattice at layout time: a jittered Voronoi-style partition,
  relaxed so the cells are even, with a handful of seeds weighted larger. When
  progress steps (the layout already rebuilds at 0.5% steps), recompute cell
  radii and rupture states into **combined paths**: one path for all the
  rims, one for all the interiors, and one for the wall fibres. Per frame,
  draw those few paths with cached gradient shaders and a transform. Never
  build paths per frame.
- This replaces `drawWeb` and the bubble pockets, so the draw count should
  fall well below 292.
- Same rules as before: no MaskFilter, no per-frame allocation, slow/fast
  split, `tsc` before each commit.

## Deliverable

Commit and push `codex/animation-detail`, re-render the six stills, and
message Claude with the commit id and draw counts. Claude rebuilds Donn's
browser preview from your pushed commit, so make sure the push lands.
