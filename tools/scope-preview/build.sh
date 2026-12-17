#!/bin/bash
# Build the browser preview of the microscope ("scope") scene.
#
#   tools/scope-preview/build.sh [BEFORE_COMMIT]
#
# "After" is this working tree. "Before" is BEFORE_COMMIT (default: the
# working tree too), checked out into a temporary git worktree. Output goes
# to tools/scope-preview/dist/ (git-ignored). Serve it with
#   cd tools/scope-preview/dist && python3 -m http.server 8792
# and open http://localhost:8792/. measure.cjs drives it headlessly.
#
# How it works: esbuild bundles the app's real scene code for the browser,
# swapping React Native Skia's native layer for its CanvasKit (WebAssembly)
# backend via the shims here. Two tiny exports are appended to the scene
# files at build time (and removed again afterwards) so the page can call
# the internal recorder and draw helpers.
set -e
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../.." && pwd); OUT=$HERE/dist
mkdir -p "$OUT"
cp "$HERE/index.html" "$HERE/probe.html" "$OUT/"
cp "$ROOT/node_modules/canvaskit-wasm/bin/full/canvaskit.js" "$ROOT/node_modules/canvaskit-wasm/bin/full/canvaskit.wasm" "$OUT/"

bundle() { # <source root> <global name> <out file>
  local SRC=$1
  cp "$SRC/components/SkiaFermentationScene.tsx" "$OUT/.scene.bak"; cp "$SRC/components/scopeScene.ts" "$OUT/.scope.bak"
  echo 'export const __h = { buildLayout, recordScenePicture };' >> "$SRC/components/SkiaFermentationScene.tsx"
  local BRAN=""
  if grep -q 'function drawBran(' "$SRC/components/scopeScene.ts"; then BRAN='drawBran,'; fi
  printf '\nexport const __parts = { %s drawCells, drawStarch, drawRods, drawFoam, drawCrowd, drawScopeFast, lensCount: lenses.length };\n' "$BRAN" >> "$SRC/components/scopeScene.ts"
  [ -f "$SRC/components/scopeBake.ts" ] && BAKE="export * as bake from './scopeBake';" || BAKE=""
  cat > "$SRC/components/__web.ts" <<EOT
export { __h } from './SkiaFermentationScene';
export { buildScope, layoutScope, drawScopeSlow, scopeProgress, __parts, scopeDough, DEFAULT_BAKE, setScopeRealism, getScopeRealism } from './scopeScene';
$BAKE
export { setPerfFlags } from './perfFlags';
export { computeDoughState, DEFAULT_INPUTS } from '../model/doughState';
export { createPicture } from '@shopify/react-native-skia';
EOT
  NODE_PATH="$ROOT/node_modules" npx -y esbuild@0.28.2 "$SRC/components/__web.ts" --bundle --platform=browser --format=iife \
    --global-name=$2 --minify --outfile="$OUT/$3" \
    --alias:@shopify/react-native-skia="$HERE/web-skia-shim.js" --alias:react-native="$HERE/rn-shim.js" \
    --alias:react="$HERE/react-stub.js" --alias:react/jsx-runtime="$HERE/react-stub.js" \
    --loader:.tsx=tsx --jsx=automatic --log-level=warning \
    --define:process.env.NODE_ENV='"production"' --define:__DEV__=false || STATUS=$?
  cp "$OUT/.scene.bak" "$SRC/components/SkiaFermentationScene.tsx"; cp "$OUT/.scope.bak" "$SRC/components/scopeScene.ts"
  rm -f "$SRC/components/__web.ts" "$OUT/.scene.bak" "$OUT/.scope.bak"
  [ -z "$STATUS" ] || exit $STATUS
  echo "built $3 from $SRC"
}

bundle "$ROOT" Scene scene.js
if [ -n "$1" ]; then
  WT=$(mktemp -d); git -C "$ROOT" worktree add -q --detach "$WT" "$1"; ln -s "$ROOT/node_modules" "$WT/node_modules"
  bundle "$WT" SceneBefore scene-before.js
  git -C "$ROOT" worktree remove --force "$WT"
else
  cp "$OUT/scene.js" "$OUT/scene-before.js"
fi
ls -la "$OUT"
