# Science audit: darkfield scope scene (as of 0866211)

Audited December 2026 against published research (web), because the four
reference books in `docs/references/` are not uploaded yet. Every row marked
**book check pending** should be re-checked once the PDFs are in.

Verdicts: **OK** = supported · **Licence** = deliberately unreal for the art,
and the glossary says so · **Fix** = the scene or glossary says something the
research contradicts · **Unverified** = no good source found yet.

| # | Scene claim | Verdict | What the research says |
|---|---|---|---|
| 1 | Gas cells start as air trapped during mixing; no new bubbles form during the rise | **OK** | Cells are incorporated during mixing; over proving, cell *numbers fall* while mean cell volume rises ~156× (Trinh, Manchester thesis). Proving is modelled as CO₂ diffusing into an existing bubble population (Chiotellis & Campbell 2003). |
| 2 | Bubble sizes stay "mostly uniform", with only four discrete tears late | **Fix** | As proving goes on, cell numbers drop and a growing share of gas sits in the *larger* cells (Trinh). Mean bubble width grows ~410 → 675 µm in late proof (Turbin-Orger et al. 2012). The size spread should **widen gradually through bulk** (bigger cells grow faster, small ones lag), not stay even until a few tears. Tears/coalescence late in bulk remain right (row 3). |
| 3 | Late in bulk, thin walls between neighbours give way and two cells merge | **OK** | At the end of proof, bubbles are separated by films thinner than 5 µm and become connected and coalesce (Turbin-Orger et al. 2012). Gas cells are held by a gluten–starch matrix plus a liquid film on its inner side; when the gluten tears locally, that liquid film briefly holds before the cells merge (dual-film theory, J. Cereal Sci. 2009; Gan et al.). |
| 4 | Walls are a translucent gluten-starch sheet running through the whole view | **OK** | Dough is a three-phase medium: viscoelastic gluten-starch matrix, gas cells, liquid phase (Soft Matter, Turbin-Orger et al.). Gliadin and polar lipids sit in the gas cell walls (Li, Dobraszczyk & Wilde 2004). |
| 5 | Walls are thin compared with the cells (8–40 pt walls between 60–140 pt cells) | **Licence, borderline** | Measured *mean* wall thickness in late proof is ~200–230 µm against 410–675 µm bubbles, so the walls are a third to half a bubble wide on average; only the contact points thin to <5 µm. The scene's walls are thinner than real. Thicker walls with pinched-thin contact points would be both truer and closer to a real crumb slice. |
| 6 | Yeast and bacteria live in the walls, not inside the gas | **OK, book check pending** | Follows from row 4 (microbes are in the matrix/liquid phase), but no paper found that images yeast position relative to gas cells directly. |
| 7 | Size scale (yeast about a third of a gas cell) | **Licence** | Yeast are roughly 5–10 µm; late-proof bubbles are ~400–700 µm, i.e. **~50–100× wider than a yeast cell**. True scale would show a sliver of one bubble. The glossary already flags this. |
| 8 | Large starch grains are lens-shaped and bigger than yeast; small ones are round | **OK** | Wheat starch is bimodal: A-granules disc/lens-shaped, ~10–35 µm; B-granules spherical, ~2–6 µm (Molecules/PMC reviews). A-granules are indeed larger than a yeast cell. |
| 9 | Damaged starch is broken down by enzymes into the sugar the yeast eats | **OK** | Dough holds ~5% damaged starch; α- and β-amylase turn it into maltose, which yeast ferments via maltase (substrate-limited dough patents; bakeinfo NZ). Note: the main sourdough yeast *Kazachstania humilis* can't use maltose; its partner bacteria do, and release glucose the yeast uses (from general knowledge, not a source found here: **book check pending**). The "chipped edge" look is artistic. |
| 10 | Bacteria are tiny rods in pairs and short chains, far smaller than yeast | **OK, mostly** | *F. sanfranciscensis*: rods with rounded ends, ~0.6–0.8 × 2–4 µm, singly or in pairs (Bergey's, via tgw1916). Chains are reported for related species (*F. fructivorans*), so "pairs and short chains" is fair for a mixed culture. |
| 11 | Bacteria "drift faster than everything else" | **Fix (glossary wording)** | Sourdough lactobacilli are **non-motile**: they can't swim. Small particles do jiggle (Brownian motion) under a microscope, but inside a stiff dough matrix that is heavily damped. Keep a small jiggle as microscope licence; drop any wording or motion that suggests swimming. |
| 12 | Number of bacteria vs yeast | **Fix** | Sourdough typically holds **about 100 bacteria per yeast cell** (LAB ~10⁸–10⁹ vs yeast ~10⁶–10⁷ CFU/g; ASBE, Turkish sourdough review, Massey thesis). The scene shows roughly as many rod chains as yeast. A truer field would be *crowded* with faint rods. |
| 13 | Yeast bud during bulk and stop as sugar runs out | **Unverified** | Plausible (sourdough yeasts do grow during fermentation, and growth slows as sugars deplete), but no source found yet. **Book check pending** (Ginsberg, Kimbell). |
| 14 | Yeast glossary label "Saccharomyces and wild yeasts" | **Fix (glossary wording)** | Fine but incomplete: in many sourdoughs the dominant yeast is *Kazachstania humilis* (formerly *Candida milleri*), not *Saccharomyces* (general knowledge, no source found here). Suggest "Sourdough yeasts (Kazachstania, Saccharomyces)". **Book check pending.** |

## Recommendations for the next Astra round (after the breathing round)

1. **Widening size spread** (row 2): grow a gradual difference in cell size
   through bulk at layout time (the foam is already re-laid per progress step,
   so this costs nothing per frame). Keep the four late tears on top.
2. **Thicker walls, thin contact points** (row 5): optional, art call. It would
   read more like a real crumb.
3. **Many more, fainter bacteria** (row 12): a single layout-time path of
   far-out-of-focus rods behind the sharp ones, so the count rises without
   adding per-rod draws.
4. **No "fast drift" for rods** (row 11): keep the small jiggle, remove any
   travel that looks like swimming.

## Sources

- Trinh, *Gas cells in bread dough* (PhD thesis, Manchester): https://research.manchester.ac.uk/en/studentTheses/gas-cells-in-bread-dough/
- Chiotellis & Campbell, *Proving of bread dough I* (2003): https://agris.fao.org/search/en/records/65de58cd90674e46e65338bc
- Turbin-Orger et al., *Kinetics of bubble growth in wheat flour dough during proofing studied by X-ray micro-tomography*, J. Cereal Sci. 56 (2012): https://prodinra.inra.fr/record/212865
- Turbin-Orger et al., Soft Matter (dough as a three-phase medium): https://pubs.rsc.org/en/content/getauthorversionpdf/c5sm00100e
- *Mechanism of gas cell stabilization in bread making (I)*, J. Cereal Sci. (2009): https://www.ars.usda.gov/SP2UserFiles/Place/54300510/2009%20-%20Mechanism%20of%20gas%20cell%20stabilization%20in%20bread%20making%20(I).pdf
- Gas cell walls, Scientific Reports (2023): https://www.nature.com/articles/s41598-023-39797-w.pdf
- Li, Dobraszczyk & Wilde (2004), J. Cereal Sci., confocal microscopy of gluten at gas cells (found via search summary; link not confirmed)
- Wheat starch A/B granules: https://pmc.ncbi.nlm.nih.gov/articles/PMC6264545 and https://pmc.ncbi.nlm.nih.gov/articles/PMC10477758
- Damaged starch → maltose: https://patents.google.com/patent/US5385742 and https://www.bakeinfo.co.nz/facts/bread/bread-ingredients/enzymes-in-breadmaking/
- *F. sanfranciscensis* morphology: https://www.tgw1916.net/Lactobacillus/sanfranciscensis.html and https://en.wikipedia.org/wiki/Fructilactobacillus_sanfranciscensis
- Sourdough LAB:yeast ratio: https://asbe.org/?p=13790 , https://iris.unipa.it/retrieve/e3ad8919-473f-da0e-e053-3705fe0a2b96/84.PJFNS-TurkishLiquidSourdoughs.pdf , https://core.ac.uk/download/289155022.pdf
- Non-motile souring bacteria (1971 isolation study): https://pubmed.ncbi.nlm.nih.gov/5553285/
