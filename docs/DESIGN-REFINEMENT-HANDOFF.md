# Design Refinement Handoff — July 2026

For the session picking up after the design-modernization build. Read this,
then `docs/design-modernization-plan.md` (the vision + rationale), then work
the backlog below. The owner is non-technical: explain decisions plainly and
show evidence (screenshots, measurements) per CLAUDE.md.

## Where things stand

**Update, second refinement session:** the original design branch was merged
to `main` via PR #14. Refinements R1, R2, R4, R5, R6, R7, R8, R11 and R12 are
done and live on **`claude/design-modernization-ux-lc5tfk-rwowjn`** (one commit
each — see the backlog below for per-item status). What's left is device-gated:
**R3, R9, and the rest of R10.**

That session also added evidence tooling under `tools/`, all of which takes
`CHROMIUM_PATH` and `OUT_DIR`:

| Tool | What it proves |
|---|---|
| `measure-web.mjs` | scroll-height baselines for all three screens |
| `motion-check.mjs` | that Reduce Motion actually stops the motion (frame diffing) |
| `fold-label-check.mjs` | the pad countdown's straw → honey → ember ramp |
| `celsius-check.mjs` | every dial detent changes the °C reading |
| `journey-check.mjs` | fold collapse, ruler auto-close, header truncation |
| `shelf-grid-check.mjs` | the loaf grid's column count across window widths |
| `bake-again-check.mjs` | a past bake's plan reaches the Bake screen |

Several of these seed `localStorage` with a `bake-store` v2 payload to reach
states that would otherwise take hours of real bake time. That trick is worth
reusing — Playwright's `page.clock` API is the obvious alternative and it
**hangs this app's boot**, because `waitUntil: 'networkidle'` never settles
against a frozen clock.

### The original build (now on `main`)

Seven commits:

| Commit | What it did |
|---|---|
| `01235b3` | The audit + plan doc, before-screenshots, `tools/screenshot-web.mjs` |
| `b05bc91` | Phase 0: silent Skia fallback, deleted orphaned `/diagnose`, headers off, warm splash colors |
| `dc4a88a` | Phase 1: `theme.ts` token system, Fraunces, `components/ui/` kit + 22-glyph Icon set, Tailwind toolchain removed |
| `3621168` | Phase 2: Dial/Ruler instruments, Journey card, rise Corridor, dough pad, NativeTabs (native) |
| `62cefa2` | Phase 3: store v2 (photo/temp/rise persisted), Shelf gallery, scan ritual, report card + Gauge, share card |
| `d17b34c` | Brand: generated icon set (`tools/generate_app_icon.mjs`), checklist + CLAUDE.md sync |
| `f8248c4` | Compaction: active timer 2.06 → 1.42 screens; countdown merged into the dough pad |

Everything is verified by `npx tsc --noEmit` + web export + Playwright
screenshots (before/after evidence in `docs/design-modernization-shots/`).
**Nothing has run on a physical device yet** — the device gates live in
`docs/launch-checklist.md` §5–6; treat those as the release blockers, not
part of this refinement backlog.

## How to see your work (the verification loop)

```bash
npm install
npx tsc --noEmit                      # after any .ts/.tsx change
npx expo export --platform web
npx serve dist -l 8787 &              # then screenshot with Playwright
node tools/screenshot-web.mjs         # or drive it manually
```

The scroll-height metric is now a script rather than a snippet pasted into a
console — `node tools/measure-web.mjs` prints all three screens.

Current baselines at 390×844: **idle 1001px, active 1130px, Shelf fits one
screen when empty.** Every refinement listed below held these exactly. Don't
regress them without a reason you can defend.

In this cloud container Playwright's bundled browser doesn't match the
pre-installed one, so every tool takes an explicit path:

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome \
  OUT_DIR=./web-shots node tools/screenshot-web.mjs
```

Note: on web the Skia scene intentionally falls back to the pure-JS
`FermentationScene` (drifting orbs) — the real microscopy scene is
native-only. Judge glass/scene interplay on device, not on web.

## Invariants — do not break these

1. **Skia scene**: JS-thread RAF → `createPicture`. Never add `'worklet'`
   directives to `components/SkiaFermentationScene.tsx` (`docs/SKIA-HANDOFF.md`
   — this crashed every build for a day). New motion elsewhere may use
   Reanimated 4's **CSS-style API** (no worklet directives needed); the
   existing kit uses classic `Animated`, which is fine — don't migrate it
   for style points.
2. **Glass contract**: a `GlassCard`'s `radius` prop must match its visual
   radius; cards register rects with `glassStage` and re-measure on layout/
   scroll-settle. Any programmatic scroll must also call `setScrollY(...)` +
   bump the measure tick (see the `isActive` effect in
   `app/(tabs)/index.tsx` for the pattern) or the blurred panels render at a
   stale offset.
3. **Fallback ladder**: web → `FermentationScene` directly; native error →
   `FermentationScene` in production, red diagnostic panel only in
   `__DEV__` (`components/SkiaErrorBoundary.tsx`).
4. **Tokens**: every color/size/motion/haptic constant comes from
   `components/theme.ts`. Honey (`C.accent`) is reserved for living/active
   things — running timer, due fold, the culture. Ordinary controls are
   cream/parchment. The accent ramp is `accentForFraction()`.
5. **Store**: temperatures stored in °F always; `tempUnit` is display-only
   (`formatTemp`). Persist version 2 — new `BakeLog`/`PendingSession` fields
   must stay optional (old rows lack them). Photos are copied into
   `Paths.document` via the new expo-file-system `File` API
   (`persistPhoto` in `app/(tabs)/log.tsx`).
6. **Tabs**: NativeTabs on native, classic styled `Tabs` on web (NativeTabs'
   web rendering floats a pill over content). Both live in
   `app/(tabs)/_layout.tsx`.
7. **Gestures** use core `PanResponder` (no react-native-gesture-handler
   dependency) in Dial/Ruler/Corridor. Keep it that way unless a real need
   appears.
8. **Timer-screen logic** (alarm sync effect, Android panel sync, undo
   snapshot, late-fold flow) predates the redesign and is battle-tested —
   restyle around it, don't refactor it casually.

## Refinement backlog

**Done** (one commit each, on `claude/design-modernization-ux-lc5tfk-rwowjn`):

- **R1 — Reduce-motion support.** `components/ui/useReducedMotion.ts` is the
  single source of truth (matchMedia on web, `AccessibilityInfo` +
  `reduceMotionChanged` on native). Ambient loops hold steady, bubbles don't
  render, transitions become instant, both fermentation scenes freeze. Ambient
  repaint measured 0.91% → 0.00% (idle) and 0.97% → 0.06% (active, the residue
  being the clock digits). **The native Skia freeze is unverified** — it's in
  launch-checklist §5.
- **R2 — Corridor band recompute.** `xMax` quantized to 15-minute steps: 4801
  band rebuilds → 7 over a 6h bake against a 4h target. Also added the time-axis
  labels the item suggested (dashed target line, "now"/"target").
- **R4 — Pad label focus.** Straw → honey inside 5 minutes → ember when due.
  Also closed the dead zone where a due-but-not-late fold read
  "NEXT FOLD IN 00:00"; it now says "Fold N due now".
- **R5 — Journey polish.** (a) folds collapse into one row after three, tap to
  expand; (b) the ruler auto-closes 3.2s after the last detent; (d) the 320pt
  header **was** truncating ("3/5 · THE…") and now sheds the ordinal and the
  word "lands" instead. **(c) is still an open question for the owner** — see
  below.
- **R6 — °C granularity.** 14 of 32 detents showed no change in whole-°C mode.
  °C now displays half-degrees: 33 detents, 33 distinct readings. The conversion
  moved into `lib/bulkCoach.tempValue`, which the Dial had been duplicating.
- **R7 — "Bake it again."** Solved as the item suggested: write the store from
  the Shelf, re-seed the Bake screen's local plan state on focus (guarded on
  being idle). Carries planned bulk + fold count only, deliberately not the
  kitchen temperature — that's a reading, not a decision.
- **R8 — Shelf grid on wide screens.** Column count computed from
  `useWindowDimensions` against a ~170pt target card, floored at two. 390pt → 2
  columns (unchanged), 820pt → 4, 1024pt → 5.
- **R11 — Empty-state illustration.** A drawn shelf, a dashed loaf, one bubble.
  `EmptyState` gained an optional `illustration` slot. Note: the bubble is an
  `Animated.View` over the SVG, **not** an animated `<Circle>` — animating SVG
  attributes forces `useNativeDriver: false` and re-renders the subtree every
  frame (the first version made Playwright's screenshot time out).
- **R12 — Sweep the leftovers.** `fonts.mono`, the `C.purple*`/`C.orange*`
  aliases and Journey's dead `autolyse` path are gone. The web tab bar's icons
  now come from `components/ui/Icon.tsx`, which let `lucide-react-native` go
  entirely: **web bundle 4.8MB → 3MB**, A/B measured.

**Still open — all three need a physical device:**

**R3 — Feel pass on the instruments.** Dial maps ~180px of arc to 32°F
(~5.6px per detent); may be twitchy. Tune `motion.pressIn/release` if the
squish feels mushy on 120Hz screens. One correction to the original note: the
Ruler's **whole 58pt strip** carries the PanResponder, not the 22×34 thumb, so
the touch target already clears 44pt — the thumb is a visual indicator and
`hitSlop` would do nothing. Resizing it is purely a look-and-feel call.

**R9 — Icon micro-review at size.** Check `undo` (arc math is approximate),
`fold` (wave + arrowhead), `share` at 12–14px on a real screen. Note `undo` now
also appears at button size on the Shelf's "Bake it again", and `clock`/`shelf`
appear in the web tab bar.

**R10 — Celebration v2 + scan-ritual tuning.** The plan's "scene surge" on bulk
end is still unbuilt. One part of this item is already settled by inspection:
the ritual does **not** add latency when the model is slow — `handlePhoto` uses
`Promise.all([analyzeCrumbPhoto(uri), delay(2600)])`, so 2.6s is a floor, not
an addition. The status-line cadence still wants checking against real model
latency on device.

**Open question for the owner (R5c):** `scienceOpen` on the Journey card stays
open across phase changes. That reads right — someone who opened the science is
probably still reading it — so it was left alone, but it's the owner's call.

## Watch-outs discovered while building

- `Squish` wraps children in a `TouchableOpacity` — a percentage width on
  `Squish`'s `style` sizes the *inner* view, not the touchable. Size a plain
  outer `View` instead (see `LoafCard` in `log.tsx` for the pattern).
- RN-web: `window.scrollTo` doesn't scroll the app — the ScrollView is an
  inner overflow container; use `mouse.wheel` in Playwright.
- `gap` + `justifyContent: 'space-between'` + percentage children
  over-constrain wrapped rows on web; use `rowGap` + `space-between`.
- expo-file-system's modern API (`File`, `Paths`) is sync-ish and throws on
  web — keep it behind the `Platform.OS === 'web'` guard + dynamic import.
- `npx expo install` in this cloud env dies with a TCP stream error —
  `npm view <pkg> dist-tags` for the `sdk-56` tag, then plain
  `npm install pkg@version`.
- Recording folds past the planned count works by design (`FoldDots` shows
  `max(planned, completed)`); don't "fix" it.

## Definition of done for any refinement

- `npx tsc --noEmit` clean.
- Fresh web screenshots of every touched screen; compare against
  `docs/design-modernization-shots/after-*.jpg`; update those if the look
  changes deliberately.
- Scroll-height baselines respected (or the new number justified in the
  commit message).
- New interactive elements: `accessibilityLabel`/`Role`, 44pt targets.
- Anything requiring native behavior → add to `docs/launch-checklist.md` §5
  instead of claiming it verified.
- Commit per refinement with the `feat(scope):`/`fix(scope):` style used on
  this branch; push to `claude/design-modernization-ux-lc5tfk`; PR only if
  the owner asks.
