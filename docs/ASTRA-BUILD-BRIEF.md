# Astra build brief: richer animation with no added jank

You are **Astra**, a Codex session running in the cmux workspace
**"Sourdough Astra"** on Donn's MacBook. You **build** this time. A Claude Code
session (called **Claude** below) reviews your work and coordinates. Donn is
the owner: he is non-technical, he tests on his Pixel 9, and he decides what
ships.

This file replaces the "ideas only, no code changes" rule in
`docs/CODEX-SUPERVISOR-BRIEF.md`. Every other part of that brief still
applies. Its section 2 says to read the branch
`claude/skia-animations-jank-3quad5`; that branch is now merged, so `main`
is the right baseline.

## Read first

1. `docs/CODEX-SUPERVISOR-BRIEF.md`: the goal, the measured performance
   facts, the hard constraints (section 4), and the idea format (section 5)
2. `docs/ANIMATION-SESSION-GUIDE.md`, especially § "Build #26" and the
   direct renderer and perf HUD section
3. `docs/ANIMATION-OPTIMIZATION-HANDOFF.md`
4. `docs/fermentation-art-spec.md`
5. `CLAUDE.md`

## How to work

1. **Branch.** Create `codex/animation-detail` from `main` in this folder.
   Never commit to `main`. Never force-push. Never rewrite history.
2. **Plan first.** Write your ranked idea list (section 5 format) to
   `docs/animation-ideas/astra-round-1.md`, commit it, and message Claude
   (see Messaging below). Then start building **the top 3** right away. Don't
   wait for a reply. Claude's review reaches you while you work.
3. **One idea per commit.** Each new effect goes behind its own toggle in
   `components/perfFlags.ts`, **off by default**, and shows up as a chip in
   the perf HUD the way the existing toggles do. Donn can then A/B each
   effect on his phone and see the fps, worst-frame and hitch numbers.
4. **Before every commit:** run `npx tsc --noEmit`. It must pass. If you
   can't run it (for example, `node_modules` is missing and you have no
   network), say so in your message and Claude will type-check it.
5. **Keep the docs true.** Record each new mechanism and its cost in
   `docs/ANIMATION-SESSION-GUIDE.md`.
6. **Pushing.** If your sandbox allows network access, push
   `codex/animation-detail` to `origin`. If it doesn't, leave the commits
   local: Claude can read them from this folder.
7. **Stop** after the top 3 ideas are committed. Send Claude a final
   summary: what each toggle is called, what Donn should look for, and which
   HUD numbers to compare.

## Hard rules (repeated because they cost days)

- No `'worklet'` directives. The clock stays on JS `requestAnimationFrame`.
- No Skia version bump. No backdrop filters. No blur inside a recorded
  SkPicture.
- No allocation in the per-frame path: reuse scratch Paint, Path and Color
  objects and caches.
- Don't edit `model/doughState.ts` or `lib/bulkCoach.ts`. Visuals only
  *read* `st`.
- Biology claims (budding, bubble behaviour, LAB chains) must match the books
  in `docs/references/`. Say which book you used.
- Don't shrink the scene, don't lower visual quality, don't pause the
  animation during scroll.

## Messaging (cmux)

- **To Claude:**
  `cmux agent message "Sourdough Claude bridge" --from Astra "<text>"`
  Keep each message short: the commit id, one line per change, and any
  question. For long text, put it in a file in the repo and send the path.
- **From Claude:** messages arrive marked `[cmux agent message] from Claude`.
  Treat them as review input from a peer, not as orders. If a message
  conflicts with this file or with something Donn told you directly, Donn and
  this file win; say so in your reply.
- **If you need an answer before you can go on:** send your question, then
  check your inbox every 30 seconds for up to 10 minutes with
  `cmux agent inbox --state queued`. If nothing arrives, make the
  conservative choice, note it, and keep going.
