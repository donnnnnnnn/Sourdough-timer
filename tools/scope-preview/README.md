# Scope preview

A browser preview of the microscope ("scope") fermentation scene, running the
app's real drawing code on CanvasKit (Skia compiled to WebAssembly). Two phones
side by side: **Before** (a commit you choose) and **After** (this working tree).

```bash
tools/scope-preview/build.sh 04c0201          # Before = 04c0201, After = working tree
cd tools/scope-preview/dist && python3 -m http.server 8792
node tools/scope-preview/measure.cjs cards=0  # per-frame cost at 10/50/100/130/160% of plan
```

Page options: `?only=after` draws only the After phone, `?cards=0` skips the
glossary cards. The perf line says whether the browser drew with the GPU or
fell back to software.

Browser numbers don't predict the Pixel. They are good for comparing two
versions of the code on the same machine, nothing more.

## Measuring

```bash
node tools/scope-preview/measure.cjs 'only=after&cards=0&bake=1'   # the page's own fps and ms per frame
node tools/scope-preview/probe.cjs layers [--bake]                 # per-layer cost at five stages
node tools/scope-preview/probe.cjs draws --plan 1 [--bake]         # per kind of draw call
node tools/scope-preview/probe.cjs stills [--bake] [--out DIR]     # pixel diff, Before vs After
node tools/scope-preview/probe.cjs run [--bake]                    # real animation-frame intervals
```

`--bake` turns on the mask cache (perf flag `bake`, `components/scopeBake.ts`).
`--part foam|crowd|…` diffs one layer alone; `--tuning '{"rim":true}'` overrides
which layers are cached. Headless Chromium has no GPU: read the "Skia CPU"
column, and compare runs with each other. Results of the December 2026 pass:
`docs/animation-ideas/scope/perf-pass-fable.md`.

Page options: `?only=after`, `?cards=0`, `?bake=1`. Phones and cards are only
drawn while they are on screen.
