/**
 * GlassBackdrop — the frosted-glass pane INSIDE a GlassCard.
 *
 * v3: WORLD-ANCHORED via native counter-scroll. The pane hosts a canvas the
 * size of the WHOLE scene (black base → blurred scene picture → espresso
 * tint), clipped by the card, and counter-translated by an RN Animated
 * transform bound to the ScrollView's native-driven scroll value:
 *
 *     translateY = scrollY − (contentTop + contentY)
 *
 * Because the transform runs on the UI thread in the same frame as the
 * scroll, the blurred world stays pixel-locked under the moving glass at any
 * fling speed. The two JS-driven designs both failed on-device:
 *   • live JS offsets  → content lags native card motion 1–2 frames = the
 *     "very choppy when scrolling" stutter;
 *   • frozen offsets   → sprites ride along with the card and snap on
 *     settle — glaring through the owner's near-clear tuned glass
 *     ("totally breaks the illusion of frosted glass over the ferment").
 *
 * Content updates (fresh scene pictures) still arrive over glassStage's
 * pub/sub channel, throttled/bounded four ways (each earned by an on-device
 * jank report — "choppy later in bulk" build #19, "scrolling is jerky even
 * pre-bulk" build #20):
 *
 *   1. STAGGERED, not synchronized. Every pane used to gate on the same
 *      "tick % 3" condition, so ALL mounted panes redrew — each
 *      re-rasterizing + re-blurring a layer — on the SAME published frame:
 *      a periodic multi-pane GPU burst. Each pane now owns a stable slot
 *      (glassStage.nextPaneSlot()) and only redraws on its own turn,
 *      spreading that cost evenly across frames instead.
 *   2. WIDENING through bulk. The organism cast a pane replays grows
 *      through bulk (more yeast, LAB chains, bubbles, fraying gluten), so
 *      each redraw itself gets costlier over time even with #1 fixed. The
 *      update period grows with glassStage.getSceneProgress() to hold total
 *      per-pane GPU time roughly constant — imperceptible behind blur.
 *   3. SLOWER WHILE SCROLLING. Scroll frames are when the GPU is already
 *      compositing ~9 moving panes; the period doubles while scroll events
 *      are streaming (glassStage.isScrollActive()). Position is native-
 *      driven and unaffected — only the frost content's frame rate drops,
 *      invisible while everything is in motion.
 *   4. BLUR CLIPPED TO THE VISIBLE SLICE. The canvas is scene-sized, but
 *      only a card-height sliver ever shows through the card's overflow
 *      clip. Un-clipped, every redraw rasterized + blurred the WHOLE scene
 *      (~200 full-screen blur passes/sec pre-bulk — the reason build #20
 *      janked while scrolling even with #1 and #2 in place). The blur layer
 *      is now clipped to the visible slice + BLUR_CLIP_MARGIN.
 *
 * Build #26 (September 2026) — the pane's own cost, not the scene's:
 *
 *   5. FILLS CLIPPED TO THE BAND TOO. The black base and the tint used to be
 *      full-canvas fills — with ~9 scene-sized pane surfaces refreshing
 *      ~77×/s that was ~230 full-screen fills a second on the main thread
 *      (RN Skia renders EVERY view on the Android main thread, and that
 *      same thread drives the JS animation clock, so main-thread GPU time
 *      is exactly what starves the rAF loop — see the session guide). The
 *      card now carries the same "black + tint" as a solid RN background
 *      colour, so the pane only fills the band. Pixel-identical: outside
 *      the band the old pane showed black+tint, and so does the card.
 *   6. DIRECT RENDERER (`pane: 'direct'` chip). Same pattern as the scene:
 *      record the pane picture on the JS thread and hand it to a bare
 *      SkiaPictureView with two JSI calls — no React render, no scene-graph
 *      visit, no reanimated worklet replay on the main thread per refresh.
 *      The declarative path is kept whole behind `pane: 'react'` (proven
 *      on device) and the pane flips itself back if the direct loop throws.
 *   7. HALF-RESOLUTION SURFACE (`paneRes` chip). A pane only ever shows
 *      blurred content and flat fills, so a half-size surface scaled ×2 by
 *      the compositor has nothing sharp to lose, and 4× fewer pixels to
 *      clear, fill, blur and present.
 *   8. `glass: 'plain'` diagnostic: base + tint only, no blur, no replay —
 *      tells the owner in seconds whether the panes or the scene are the
 *      bottleneck.
 *
 * Panes fully off-screen skip updates outright regardless of turn. The
 * card-anchored sheen gradient lives in its own tiny static canvas so it
 * doesn't ride the world transform.
 */
import { useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, StyleSheet, type ViewStyle } from 'react-native';
import {
  Canvas,
  Group,
  Paint,
  Blur,
  Picture,
  Rect,
  LinearGradient,
  Skia,
  SkiaPictureView,
  ClipOp,
  TileMode,
  createPicture,
  vec,
  type SkPaint,
  type SkPicture,
} from '@shopify/react-native-skia';
import {
  getContentTop,
  getScenePicture,
  getSceneHeight,
  getSceneProgress,
  getSceneWidth,
  getScrollAnim,
  getScrollY,
  isScrollActive,
  nextPaneSlot,
  subscribeScenePicture,
  TINT_RGB,
} from './glassStage';
import {
  getPerfFlags,
  getPerfFlagsVersion,
  notePaneFallback,
  notePaneRedraw,
  subscribePerfFlags,
} from './perfFlags';

/**
 * Tuner-px → Skia-sigma calibration. The frosted-glass tuner expresses blur
 * in CSS px in a desktop browser; on-device (build #14, Pixel 9) the same
 * number rendered visibly ~2× stronger — the phone's ~2.6× pixel density and
 * Skia's Gaussian differ from the browser's backdrop-filter. This factor
 * keeps the tuner readout pasteable 1:1 into the `blur` prop. Tweak HERE to
 * re-calibrate globally; tweak per-card props for per-panel character.
 * MUST stay equal to TUNER_BLUR_SCALE in tools/frosted-glass-tuner.html.
 */
const TUNER_BLUR_SCALE = 0.5;

// Panes within this many px beyond the screen edge keep updating, so a pane
// entering the viewport never shows a stale frame.
const OFFSCREEN_MARGIN = 120;

// Update period (in published scene ticks) a pane waits between redraws.
// Widens through bulk — see the file header for why. At 60fps scene ticks:
// period 4 ≈ 15fps, period 7 ≈ 8.5fps. (Was 3/20fps; build #20 was still
// GPU-bound enough that scrolling janked even pre-bulk. 15fps organism
// drift behind frost is indistinguishable from 20.)
const BASE_PERIOD = 4;
const PERIOD_GROWTH = 3;

// While a scroll is in flight the period doubles: compositing ~9 moving
// panes is the GPU's busiest moment, and pane POSITION is native-driven so
// only the frost content's frame rate drops — invisible while everything is
// moving. (Direct response to "scrolling is jerky even pre-bulk", build #20.)
const SCROLLING_PERIOD_SCALE = 2;

// The pane's drawing (base, blur layer, tint) is clipped to the slice of the
// scene the card can actually reveal, plus this margin (px) of scroll drift
// on each side. Without the clip, every redraw rasterized + Gaussian-blurred
// the ENTIRE scene-sized canvas to show a card-height sliver — the single
// biggest GPU line item (~200 full-screen blur passes/sec pre-bulk). The
// margin covers scroll travel between a pane's redraws; if a violent fling
// outruns it, the card edge briefly shows the card's own solid base colour
// (black + tint, identical to what the pane paints) without organisms —
// behind frost, in motion, effectively invisible. Overrun degrades to
// "plain glass", never to sharp sprites leaking through.
const BLUR_CLIP_MARGIN = 160;

function nowMs(): number {
  const p = (globalThis as { performance?: { now?: () => number } }).performance;
  return p && p.now ? p.now() : Date.now();
}

// ── Direct pane renderer helpers ─────────────────────────────────────────────
// Module scratches: one black paint, one tint paint, and blur paints cached
// by quantized sigma (image filters are immutable). Skia snapshots paint
// state into the recording at call time, so mutating between calls is safe.
const BLACK_PAINT = Skia.Paint();
BLACK_PAINT.setColor(Skia.Color('black'));
const TINT_PAINT = Skia.Paint();
const BLUR_PAINTS = new Map<number, SkPaint>();
function blurPaint(sigma: number): SkPaint {
  const key = Math.max(0.25, Math.round(sigma * 4) / 4);
  let p = BLUR_PAINTS.get(key);
  if (!p) {
    p = Skia.Paint();
    // Same filter the declarative <Blur> declares (sksg/Recorder/commands/
    // ImageFilters.js: MakeBlur(σ, σ, TileMode.Decal, null)) and the same
    // saveLayer(paint) call Player.js makes for a <Group layer>.
    p.setImageFilter(Skia.ImageFilter.MakeBlur(key, key, TileMode.Decal, null));
    BLUR_PAINTS.set(key, p);
  }
  return p;
}

interface PaneDraw {
  h: number;
  contentY: number;
  tintAlpha: number;
  sigma: number;
  res: number;
  plain: boolean;
  direct: boolean;
}

function recordPanePicture(d: PaneDraw, sceneW: number, pic: SkPicture | null): SkPicture {
  const sliceTop = getContentTop() + d.contentY - getScrollY();
  const band = Skia.XYWHRect(0, sliceTop - BLUR_CLIP_MARGIN, sceneW, d.h + 2 * BLUR_CLIP_MARGIN);
  return createPicture((canvas) => {
    if (d.res !== 1) canvas.scale(d.res, d.res);
    // Opaque base for the band: hides the sharp full-focus organisms behind
    // the card. Outside the band the card's own base colour does this job.
    canvas.drawRect(band, BLACK_PAINT);
    if (!d.plain && pic) {
      canvas.save();
      canvas.clipRect(band, ClipOp.Intersect, false);
      canvas.saveLayer(blurPaint(d.sigma));
      canvas.drawPicture(pic);
      canvas.restore(); // composite the blurred layer back
      canvas.restore(); // pop the band clip
    }
    if (d.tintAlpha > 0.004) {
      TINT_PAINT.setColor(Skia.Color(`rgba(${TINT_RGB[0]},${TINT_RGB[1]},${TINT_RGB[2]},${d.tintAlpha})`));
      canvas.drawRect(band, TINT_PAINT);
    }
  });
}

interface GlassBackdropProps {
  /** Card size from onLayout, px. */
  w: number;
  h: number;
  /** Card left edge within the scroll content (== screen x; no h-scroll). */
  x: number;
  /** Card top within the scroll content, px (scroll-independent). */
  contentY: number;
  /** Final espresso-overlay opacity (0..0.92) — 1:1 with the tuner readout. */
  tint: number;
  /** Blur in tuner units, px. */
  blur: number;
}

export function GlassBackdrop({ w, h, x, contentY, tint, blur }: GlassBackdropProps) {
  const [, force] = useReducer((c: number) => c + 1, 0);
  // Stable per-instance slot for staggering — lazy initializer so
  // nextPaneSlot() (a mutating counter) runs exactly once per mount, not on
  // every render (a plain useRef(nextPaneSlot()) argument would).
  const [mySlot] = useState(() => nextPaneSlot());

  // Perf flags only change by hand in the HUD; re-render on those rare events.
  useSyncExternalStore(subscribePerfFlags, getPerfFlagsVersion, getPerfFlagsVersion);
  const flags = getPerfFlags();
  const direct = flags.pane === 'direct';
  const res = flags.paneRes;
  const plain = flags.glass === 'plain';

  const tintAlpha = Math.min(0.92, Math.max(0, tint));
  const sigma = blur * TUNER_BLUR_SCALE;

  // The subscription closure below reads the LATEST props through this ref
  // so the direct path never needs to re-subscribe (and lose its slot turn)
  // when a flag or tint flips.
  const drawRef = useRef<PaneDraw>({ h, contentY, tintAlpha, sigma, res, plain, direct });
  drawRef.current = { h, contentY, tintAlpha, sigma, res, plain, direct };
  const pvRef = useRef<SkiaPictureView>(null);

  useEffect(() => {
    let misses = 0;
    return subscribeScenePicture((tick) => {
      // 1. Staggered turn-taking: only redraw on this pane's slot, so
      // mounted panes never all rasterize+blur in the same frame. The period
      // widens through bulk and doubles while a scroll is streaming events.
      let period = BASE_PERIOD + Math.round(getSceneProgress() * PERIOD_GROWTH);
      if (isScrollActive()) period *= SCROLLING_PERIOD_SCALE;
      if (tick % period !== mySlot % period) return;
      // 2. Off-screen panes skip updates outright.
      const sceneH = getSceneHeight();
      if (sceneH > 0) {
        const liveY = getContentTop() + contentY - getScrollY();
        if (liveY + h < -OFFSCREEN_MARGIN || liveY > sceneH + OFFSCREEN_MARGIN) return;
      }

      const d = drawRef.current;
      if (!d.direct) {
        notePaneRedraw(-1);
        force();
        return;
      }
      // 3. Direct path: record + hand to the native view, zero React.
      const t0 = nowMs();
      try {
        const view = pvRef.current;
        const api = (globalThis as { SkiaViewApi?: any }).SkiaViewApi;
        if (!view || !api?.setJsiProperty || !api?.requestRedraw) {
          // Tolerate a transient null ref (the view mounts one commit after
          // the flag flips); only give up if it stays missing ~2 seconds of
          // this pane's turns.
          if (++misses > 30) notePaneFallback('SkiaViewApi or pane view ref unavailable');
          return;
        }
        misses = 0;
        const pic = recordPanePicture(d, getSceneWidth(), getScenePicture() as SkPicture | null);
        api.setJsiProperty(view.nativeId, 'picture', pic);
        api.requestRedraw(view.nativeId);
        notePaneRedraw(nowMs() - t0);
      } catch (e) {
        // Outside React — the card's SilentBoundary can't see a throw here.
        console.warn('[GlassBackdrop] direct pane renderer failed, using React path:', e);
        notePaneFallback(e instanceof Error ? e.message : String(e));
      }
    });
  }, [contentY, h, mySlot]);

  // World anchor: static base −(contentTop + contentY), plus the live native
  // scroll value. setValue keeps working on native-driven values, so measure
  // corrections land without re-creating the node. The effect runs every
  // render (contentTop can change without a prop change) but only crosses the
  // bridge when the value actually moved — panes re-render ~15×/sec each on
  // the react path, and unconditional setValue was a native round-trip per
  // redraw per pane.
  const baseRef = useRef(new Animated.Value(-(getContentTop() + contentY)));
  const lastBaseRef = useRef(-(getContentTop() + contentY));
  useEffect(() => {
    const base = -(getContentTop() + contentY);
    if (base !== lastBaseRef.current) {
      lastBaseRef.current = base;
      baseRef.current.setValue(base);
    }
  });
  const scrollAnim = getScrollAnim() as Animated.Value | null;
  const translateY = useMemo(
    () => (scrollAnim ? Animated.add(scrollAnim, baseRef.current) : null),
    [scrollAnim],
  );

  const sceneW = getSceneWidth();
  const sceneH = getSceneHeight();
  if (!translateY || w <= 0 || h <= 0 || sceneW <= 0 || sceneH <= 0) return null;

  const pic = getScenePicture() as SkPicture | null;
  if (!pic) return null;

  // At paneRes < 1 the Skia view's LAYOUT is shrunk (that is what shrinks its
  // native backing surface) and the compositor scales it back up around its
  // centre; left/top place the scaled result exactly over the scene rect.
  const canvasStyle: ViewStyle =
    res === 1
      ? { width: sceneW, height: sceneH }
      : {
          position: 'absolute',
          left: (sceneW - sceneW * res) / 2,
          top: (sceneH - sceneH * res) / 2,
          width: sceneW * res,
          height: sceneH * res,
          transform: [{ scale: 1 / res }],
        };

  const sliceTop = getContentTop() + contentY - getScrollY();
  const bandY = sliceTop - BLUR_CLIP_MARGIN;
  const bandH = h + 2 * BLUR_CLIP_MARGIN;
  const bandClip = Skia.XYWHRect(0, bandY, sceneW, bandH);

  return (
    <>
      {/* Scene-sized, world-locked layer. The uniform black base and tint
          ride the transform too, but being uniform they read as static. */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: -x,
          top: 0,
          width: sceneW,
          height: sceneH,
          transform: [{ translateY }],
        }}>
        {direct ? (
          <SkiaPictureView ref={pvRef} mode="default" style={canvasStyle} />
        ) : (
          <Canvas pointerEvents="none" style={canvasStyle}>
            <Group transform={res === 1 ? undefined : [{ scale: res }]}>
              {/* Opaque base for the band: hides the sharp full-focus
                  organisms behind the card. Outside the band the card's own
                  solid base colour (paneBaseColor) does the same job. */}
              <Rect x={0} y={bandY} width={sceneW} height={bandH} color="black" />
              {/* Clip OUTSIDE the layer group so the clip is guaranteed to be
                  on the canvas before saveLayer bounds are computed. */}
              {!plain && (
                <Group clip={bandClip}>
                  <Group layer={<Paint><Blur blur={sigma} /></Paint>}>
                    <Picture picture={pic} />
                  </Group>
                </Group>
              )}
              {/* Warm espresso tint — mutes the additive glow into a pane. */}
              {tintAlpha > 0.004 && (
                <Rect
                  x={0}
                  y={bandY}
                  width={sceneW}
                  height={bandH}
                  color={`rgba(${TINT_RGB[0]},${TINT_RGB[1]},${TINT_RGB[2]},${tintAlpha})`}
                />
              )}
            </Group>
          </Canvas>
        )}
      </Animated.View>
      {/* Card-anchored top sheen: must NOT ride the world transform. Static
          tiny canvas — never re-renders except on card resize. */}
      <Canvas pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Rect x={0} y={0} width={w} height={h}>
          <LinearGradient
            start={vec(0, 0)}
            end={vec(0, h)}
            colors={['rgba(255,240,220,0.12)', 'rgba(255,240,220,0.0)']}
            positions={[0, 0.5]}
          />
        </Rect>
      </Canvas>
    </>
  );
}

export default GlassBackdrop;
