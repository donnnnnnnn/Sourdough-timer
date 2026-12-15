# Astra round 2: a beautiful, lifelike microscope view

**Donn's verdict on round 1:** the scene is "really boring". He wants it
**glowing on black but beautiful and lifelike**: it should feel like looking
down a darkfield or fluorescence microscope at living dough. Round 1's tweaks
were too small to see, because every organism is drawn as a tiny speck across
the whole screen, so it reads as a night sky rather than a microscope.

This round is a **new scene**, not tweaks. Every rule in
`docs/ASTRA-BUILD-BRIEF.md` still applies (hard rules, messaging, branch
`codex/animation-detail`, `tsc` before every commit, never touch `main`),
except where this file says otherwise.

## What to build

One new switch, **`scope`** (in `perfFlags`, off by default, a chip in the
HUD). When it is on, the slow and fast layers draw the new microscope scene
in place of today's. Today's scene code stays as it is, so Donn can flip
between them. Keep `film` working for the old scene. You may drop `bend` and
`grain` if the new scene makes them moot.

## Art direction

Aim for something a person would screenshot. Use real darkfield and
fluorescence micrographs of yeast and dough as your mental reference:
luminous edges, translucent bodies, depth.

1. **Magnification.** Zoom in. Show roughly **6–14 yeast cells** in the field
   at peak, each about **45–80 pt across**, big enough to show what's inside.
   Keep the relative sizes true:
   - yeast: oval, about 5–10 µm
   - lactic acid bacteria: rods about 0.5–1 µm wide and 2–5 µm long, so far
     smaller than yeast, in pairs and short chains
   - wheat starch: big lens-shaped A-granules (about 10–35 µm, larger than
     yeast) and small round B-granules (under 10 µm)
   - CO₂ bubbles: from small up to larger than the field

   These sizes are general textbook values. The reference PDFs aren't in
   `docs/references/` yet, so write `TODO verify against references` next to
   each number you use.
2. **What darkfield looks like.** Light scatters at edges. A cell reads as a
   bright rim (the membrane and wall) around a dim, translucent body. Inside
   are a darker vacuole with its own faint bright edge, a few bright
   granules, and bud scars on the mother cell. Buds pinch off at a narrow
   neck. Starch granules are glassy lenses with bright rims, some showing
   faint concentric growth rings. Bubbles are large spheres with a bright
   refractive ring and a dark interior. Gluten is faint, fibrous, translucent
   film and strands that stretch between granules, not a grid of lines.
3. **Depth of field.** Use at least three focal planes. The middle plane is
   sharp. Nearer and farther organisms are soft, larger or smaller, and
   dimmer, with their edges spread into a halo. The focal plane slowly
   "breathes" (a gentle sway over 8–15 s) so organisms drift in and out of
   focus. **Do defocus with cached gradient shaders, not MaskFilter blur.**
   Precompute a few softness levels.
4. **Living motion.**
   - **Brownian jitter:** small random-walk displacement and rotation on every
     small particle; bacteria and small starch jiggle most, yeast less.
   - **Slow stage drift:** the whole field translates a few points over tens
     of seconds, with a different speed per focal plane (parallax).
   - **Bacteria:** chains flex slightly, and some rods swim or twitch.
   - **Bubbles:** they grow and nudge their neighbours aside.
5. **Eyepiece and camera feel.**
   - a soft circular falloff to black toward the edges of the screen, drawn
     on top (not additive) and subtle enough that the glass panels still
     read
   - very faint chromatic fringing: a violet or amber offset on the
     brightest rims only, and only if it's cheap
   - optional faint static grain, drawn once, never regenerated per frame
6. **The science drives it** (read `st` only; never edit `doughState.ts`):
   - yeast count, plumpness and budding: `microbeActivity`, `fermentation`
   - bacteria population: `acidity`, `microbeActivity`
   - bubble count and size: `gasVolume`
   - gluten film, from organized to stretched to torn: `glutenStrength`,
     `glutenDamage`, `wallIntegrity`
   - starch: always present. A few damaged granules look ragged early when
     `sugarAvail` is high (amylase works on damaged starch).

   Late bulk should look visibly different from early bulk: busier, gassier,
   with the gluten film torn.

## Performance budget (as important as the look)

- Draw count at 85% bulk must be **at or below today's** (Astra measured
  about 414). Fewer, bigger organisms should make that easy.
- **No MaskFilter** in the new scene. Use only gradients and cached shaders.
- The per-frame path must not allocate. Precompute geometry at layout time
  in typed arrays, and keep cached shaders at module scope or in a small
  keyed cache.
- Keep the slow/fast split: anything that moves fast (bubbles, swimming
  rods) goes on the fast layer.
- The glass panes replay the same picture. Keep it cheap.

## Process: show the look before polishing the code

1. **Stills first.** Render the `scope` scene off the phone with CanvasKit
   (as you did in round 1) at progress **0.06, 0.40, 0.85 and 0.97**, at
   390×844 pt, scale 2. Also render 3 frames 0.5 s apart at 0.85 to show
   motion. Save them to `docs/animation-ideas/scope/` (named like
   `p085-t0.png`). Commit, and message Claude the folder path.
2. Claude reviews the images and replies with notes. Iterate until we both
   think it's beautiful, at most 3 rounds, then send it to Donn.
3. Report draw counts for today's scene against `scope` at 85% and 97%.
4. Push the branch. Claude starts a phone build once Donn approves the
   stills.
