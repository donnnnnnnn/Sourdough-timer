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
