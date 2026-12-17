// Darkfield specimen. Coordinates are points in a 390 × 844 composition.
// Biology follows ASTRA-ROUND-2-SCOPE.md. The pose, brightness and timing
// curves below are illustrative, never inputs to the fermentation model.
import {
  BlendMode, ClipOp, PaintStyle, Skia, StrokeCap, TileMode, vec,
  type SkCanvas, type SkShader,
} from '@shopify/react-native-skia';
import { PixelRatio } from 'react-native';
import { estimatedRise } from '../lib/bulkCoach';
import { computeDoughState, DEFAULT_INPUTS, type DoughState } from '../model/doughState';
import { makeBran, type Bran } from './scopeBran';
import { partition, inflate, colonies } from './scopeFoam';
import { CROWD, GLOW, crowdMasks, drawMask, foamMasks, tendScopeBake } from './scopeBake';

export { setScopeBake, scopeBakeStatus } from './scopeBake';

const { sin, cos, sqrt, abs, min, max, floor } = Math;
const rad = Math.PI / 180;
const clamp = (v: number) => max(0, min(1, v));

export type ScopeRealism = { sizeSpread: boolean; bacteria: boolean; rodMotion: boolean; walls: boolean };
let realism: ScopeRealism = { sizeSpread: true, bacteria: true, rodMotion: false, walls: false };

export function setScopeRealism(r: Partial<ScopeRealism>): void {
  realism = { ...realism, ...r };
}

export function getScopeRealism(): ScopeRealism {
  return { ...realism };
}

// Art choices for the microscope only. On the default curve the planned
// finish should still look ripe, with room for the model's over-fermented
// stage (~0.64) near 118% and the last tears through 160% of planned time.
export function scopeProgress(fraction: number): number {
  const f = max(0, min(1.6, fraction));
  if (f <= 1) return 0.56 * f;
  if (f <= 1.2) return 0.56 + (f - 1) * 0.45;
  return 0.65 + (f - 1.2) * 0.875;
}

// Inverse for the HUD, whose simulation buttons specify model progress.
export function scopePlan(progress: number) {
  if (progress <= 0.56) return progress / 0.56;
  if (progress <= 0.65) return 1 + (progress - 0.56) / 0.45;
  return 1.2 + (progress - 0.65) / 0.875;
}

export type ScopeBake = {
  hydration?: number;
  inoculation?: number;
  proteinPct?: number;
  wholeGrain?: number;
  salt?: number;
  seed: number;
  tempF: number;
  foldsAt: number[];
  riseMarks: { at: number; pct: number }[];
};
export const DEFAULT_BAKE: ScopeBake = { seed: 0, tempF: 76, foldsAt: [], riseMarks: [] }; // (art choice)
export type ScopeMood = {
  tension: number; spacing: number; motion: number; size: number; irregularity: number; wallWidth: number; bran: number;
  strengthDelta: number; tearShift: number; merges: number; starter: number;
  phi: number; inflation: number; bacteria: number; vigour: number;
  slack: number; settle: number; alignment: number; tunnelShrink: number;
};

function gasFraction(rise: number) {
  const initial = 0.10; // (TODO verify against references)
  return 1 - (1 - initial) / (1 + max(0, rise));
}

// The plan already includes the temperature correction. Keep the model
// at its reference temperature and vary the visual balance independently.
export function scopeDough(fraction: number, bake: ScopeBake): { st: DoughState; mood: ScopeMood } {
  let mark: ScopeBake['riseMarks'][number] | undefined;
  for (const m of bake.riseMarks) {
    if (m.at <= fraction && (!mark || m.at >= mark.at)) mark = m;
  }
  const expected = (at: number) => estimatedRise(at, 1);
  const gap = mark ? mark.pct - expected(mark.at) : 0;
  // Use a secant around the observation to smooth whole-percent rounding.
  // Half confidence, ±5% window, slope floor and ±15% limit (art choice).
  const at = mark?.at ?? fraction;
  const slope = max(1, (expected(at + 0.05) - expected(at - 0.05)) / 0.10);
  const shift = max(-0.15, min(0.15, 0.5 * gap / slope));
  const phi = gasFraction((expected(fraction) + gap) / 100);
  const progress = scopeProgress(fraction + shift);
  let early = 0, comb = 0, settle = 0;
  const folds = [];
  for (const time of bake.foldsAt) {
    if (time > fraction) continue;
    folds.push({ atProgress: scopeProgress(time) });
    // Re-comb over six half-percent steps. Ease into a 5% dip during
    // the first step and recover by 3% of plan (art choice).
    const age = fraction - time;
    const strength = fade(age / 0.03);
    settle = max(settle, fade(age / 0.005) * (1 - strength));
    comb += strength;
    if (time < 0.60) early += strength; // (art choice)
  }
  const st = computeDoughState(progress, DEFAULT_INPUTS, folds);
  const temp = Math.round((bake.tempF - 32) * 50 / 9) / 10; // match the baseline precision (art choice)
  const reference = 24.4; // rounded 76 °F baseline (art choice)
  function growth(optimum: number) {
    // 7 °C width and limits (art choice)
    const g = (t: number) => Math.exp(-(((t - optimum) / 7) ** 2));
    return max(0.45, min(1.9, g(temp) / g(reference)));
  }
  // The timer already adjusted the plan. These visual responses never
  // enter computeDoughState or the rise correction (TODO verify against references).
  // All defaults, limits and response coefficients below are (art choice).
  const { hydration: h = 0.75, proteinPct = 12.7, wholeGrain = 0,
    inoculation = 0.20, salt = 0.02 } = bake;
  const bran = clamp(wholeGrain);
  // Match flourStrengthFromProtein in the app, centred exactly at bread flour.
  const strength = clamp((proteinPct - 9) / 4.4);
  // Signed, neutral at bread flour. Normalise each side independently
  // so the short strong-flour range has the full response (art choice).
  const strengthDelta = max(-1, min(1, (proteinPct - 12.7) / (proteinPct < 12.7 ? 3.7 : 1.8)));
  const wet = max(-1, min(1, (h - 0.75) / 0.15));
  const salty = max(-1, min(1, (salt - 0.02) / 0.01));
  const starter = 1 + max(-0.5, min(0.8, (inoculation - 0.2) / (inoculation < 0.2 ? 0.3 : 0.25))) *
    (1 - fade((fraction - 0.4) / 0.4));
  const activity = 1 - 0.52 * salty;
  const heat = max(-1, min(1, (bake.tempF - 76) / 12));
  // Let delayed tears catch up by collapse so every seed still
  // completes its last merge (art choice).
  const onsetShift = 0.15 * strengthDelta * (1 - (strengthDelta > 0 ? fade((progress - 0.7) / 0.3) : 0)) - 0.06 * bran;
  const tension = max(-1, min(1, 0.68 * salty + 0.76 * strengthDelta));
  // Expand spacing together with wet pockets. Their local contours
  // still fit inside the preflighted envelope (art choice).
  const mood: ScopeMood = {
    spacing: 1 + 0.40 * max(0, wet),
    size: max(0.5, min(1.65, (1 + wet * (wet < 0 ? 0.24 : 0.40)) * (1 - 0.275 * bran) * (1 - 0.13 * salty))),
    bran, strengthDelta, starter,
    wallWidth: max(0.46, min(1.85, 1 - 0.52 * wet + 0.22 * salty)),
    irregularity: max(-0.85, min(0.6, 0.46 * wet - 0.37 * strengthDelta - 0.13 * salty)),
    tearShift: progress - scopeProgress(fraction + shift - onsetShift),
    merges: strength <= 0.60 ? 6 : strength < 0.78 ? 5 : 4,
    phi, inflation: phi / gasFraction(0.65), // reference rise (art choice)
    bacteria: max(0.45, min(1.9, growth(32) * activity * starter * (1 + 0.3 * bran))),
    vigour: max(0.45, min(1.9, growth(27) * activity)), // Gänzle et al. 1998 (TODO verify against references)
    // Keep the jitter rate constant through the starter fade so the
    // noise phase cannot jump with elapsed time (art choice).
    motion: max(0.45, min(1.9, (1 + 0.76 * heat) * activity)),
    slack: max(0.45, min(1.55, 1 + 0.48 * heat + 0.46 * wet - 0.25 * salty)),
    settle, tension, alignment: max(-1, min(1.4, clamp(comb / 4) + tension)),
    tunnelShrink: 0.7 ** early,
  };
  return { st, mood };
}

function fade(v: number) {
  const x = clamp(v);
  return x * x * (3 - 2 * x);
}

// Radius 100 in local space. Outside the wall is a broad skirt of
// scattered light. One radial profile includes both wall and halo.
type Stop = [position: number, rgb: number, opacity: number];
function color([, rgb, a]: Stop) {
  return new Float32Array([(rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255, a]);
}
function radial(...stops: Stop[]) {
  const radius = stops[stops.length - 1][0];
  return Skia.Shader.MakeRadialGradient(vec(0, 0), radius, stops.map(color),
    stops.map(s => s[0] / radius), TileMode.Clamp);
}
function linear(y0: number, y1: number, ...stops: Stop[]) {
  return Skia.Shader.MakeLinearGradient(vec(0, y0), vec(0, y1),
    stops.map(color), stops.map(s => s[0]), TileMode.Clamp);
}
const honey = 0xff9c31, cream = 0xfff5c5, ember = 0xff5809;
const aqua = 0x64dfea, ice = 0xd8ffff, blue = 0x4876ca;
const lilac = 0xdab5f0, violet = 0x9052dc;
const pearl = 0xf7fbff, silver = 0xbccfe3, slate = 0x788ea7;

function reflectionPath() {
  // Tangential crescents catch more light on one shoulder of the wall.
  const reflection = Skia.PathBuilder.Make();
  reflection.moveTo(-72, -67);
  reflection.cubicTo(-53, -91, -11, -109, 36, -92);
  reflection.cubicTo(-11, -102, -50, -83, -72, -67);
  reflection.close();
  reflection.moveTo(-48, -76);
  reflection.quadTo(-18, -96, 4, -89);
  reflection.quadTo(-18, -92, -48, -76);
  reflection.close();
  reflection.moveTo(69, 71);
  reflection.quadTo(39, 102, -8, 98);
  reflection.quadTo(39, 96, 69, 71);
  reflection.close();
  return reflection;
}

function makeOptics() {
  const bead: Stop[] = [[0, silver, 0.17], [72, slate, 0.2], [87, silver, 0.26], [94, slate, 0.49],
      [99, pearl, 0.77], [105, silver, 0.33], [118, slate, 0.14], [154, silver, 0]];
  const fog: Stop[] = [[0, slate, 0.16], [53, silver, 0.12], [84, slate, 0.3], [98, silver, 0.46],
      [114, slate, 0.22], [154, silver, 0]];
  // Late rods overlap the last buds. Combine the same two additive
  // profiles in one pass for small starch at that peak. The 32 focus
  // intervals and fog falloff are (art choice). Cache once per module.
  const scaled = (stops: Stop[], weight: number) =>
    radial(...stops.map(([r, rgb, a]): Stop => [r, rgb, a * weight]));
  const beadBlend = Array.from({ length: 33 }, (_, i) => {
    const soft = i / 32;
    return Skia.Shader.MakeBlend(BlendMode.Plus, scaled(bead, 1 - soft), scaled(fog, 0.79 * soft));
  });
  const capsule = Skia.PathBuilder.Make();
  capsule.moveTo(-68, -87);
  capsule.cubicTo(-20, -92, 22, -77, 68, -86);
  capsule.cubicTo(111, -91, 111, 86, 69, 88);
  capsule.quadTo(13, 79, -68, 88);
  capsule.cubicTo(-110, 89, -110, -84, -68, -87);
  capsule.close();
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  return {
    paint, reflection: reflectionPath().detach(), capsule: capsule.detach(), dimmer: new Float32Array(4),
    cell: radial([0, 0xb34609, 0.45], [54, honey, 0.3], [77, ember, 0.47], [88, honey, 0.55],
      [92, cream, 0.74], [95, ember, 0.29], [98, honey, 0.72], [100, cream, 0.97],
      [103, honey, 0.57], [108, ember, 0.29], [119, honey, 0.12], [144, ember, 0.06], [180, ember, 0]),
    haze: radial([0, ember, 0.17], [52, honey, 0.21], [76, honey, 0.32], [96, honey, 0.59],
      [110, honey, 0.34], [136, ember, 0.15], [180, ember, 0]),
    pool: radial([0, 0x150912, 0.96], [67, 0x230f11, 0.89], [86, 0x461906, 0.8], [97, honey, 0.47],
      [101, cream, 0.63], [108, honey, 0.14], [133, ember, 0]),
    spark: radial([0, 0xfffffa, 1], [17, cream, 0.96], [29, honey, 0.67], [54, ember, 0.21], [100, honey, 0]),
    scar: radial([0, honey, 0.06], [64, honey, 0.11], [84, cream, 0.9], [97, honey, 0.34], [130, honey, 0]),
    starch: radial([0, slate, 0.21], [40, silver, 0.15], [72, slate, 0.16], [89, silver, 0.22], [95, slate, 0.38],
      [98, silver, 0.69], [100, pearl, 0.98], [102, silver, 0.42], [108, slate, 0.22], [125, silver, 0.04], [154, slate, 0]),
    bead: radial(...bead), fog: radial(...fog), beadBlend,
    rings: radial([0, pearl, 0.57], [4, silver, 0.13], [16, silver, 0], [23, pearl, 0.17], [26, slate, 0],
      [35, silver, 0.1], [38, slate, 0], [49, silver, 0.19], [52, silver, 0.04], [60, pearl, 0.23],
      [62, slate, 0.02], [74, silver, 0.18], [77, slate, 0.01], [84, silver, 0.15], [88, silver, 0]),
    rodFog: radial([0, lilac, 0.65], [79, violet, 0.56], [138, violet, 0.32], [220, violet, 0]),
    // One short mirrored gradient gives the distant rods lit ends
    // and darker centres without separating the chains into draws.
    colony: Skia.Shader.MakeLinearGradient(vec(0, 0), vec(21, -13),
      [color([0, 0xf5d7ff, 1]), color([0, lilac, 0.91]), color([0, violet, 0.72]),
        color([0, 0xb582e4, 0.84]), color([0, 0xf7bdef, 1]), color([0, violet, 0.77])],
      [0, 0.12, 0.4, 0.63, 0.78, 1], TileMode.Mirror),
    poles: Skia.Shader.MakeLinearGradient(vec(-100, 0), vec(100, 0),
      [0xefbbef, 0xfff4ff, 0xac65e8, 0xd38aea, 0xa16ae3, 0xf7dff7, 0xe4a8ed]
        .map(rgb => color([0, rgb, 1])), [0, 0.14, 0.28, 0.51, 0.68, 0.86, 1], TileMode.Clamp),
    cytoplasm: linear(-100, 100, [0, honey, 0.84], [0.27, cream, 0.33], [0.54, honey, 0.68], [0.8, cream, 0.43], [1, ember, 0.87]),
    broken: linear(-100, 100, [0, blue, 0.3], [0.45, 0x030815, 0.97], [0.64, 0x070819, 0.9], [1, aqua, 0.3]),
    glint: linear(-100, 100, [0, cream, 1], [0.13, honey, 0.32], [0.29, ember, 0], [0.72, ember, 0], [1, cream, 0.9]),
    glass: linear(-100, 100, [0, pearl, 1], [0.16, silver, 0.18], [0.33, slate, 0], [0.66, slate, 0], [1, pearl, 0.93]),
    film: linear(-50, 900, [0, 0x231e28, 0.58], [0.28, 0x603d29, 0.25], [0.49, 0x48211b, 0.30],
      [0.74, 0x64321e, 0.25], [1, 0x241622, 0.56]),
    bran: linear(0, 844, [0, 0x99501e, 1], [0.55, 0xe6923e, 1], [1, 0xad5623, 1]), // (art choice)
    fibre: linear(0, 844, [0, honey, 0.32], [0.4, 0xffbf6c, 0.67], [0.68, honey, 0.43], [1, cream, 0.49]),
    gas: linear(0, 844, [0, 0x01020b, 1], [0.5, 0x02030a, 1], [1, 0x01010a, 1]),
    rim: Skia.Shader.MakeLinearGradient(vec(0, 0), vec(38, 83),
      [color([0, ice, 0.9]), color([0, aqua, 0.6]), color([0, blue, 0.53]), color([0, lilac, 0.51]),
        color([0, ice, 0.9])], [0, 0.19, 0.49, 0.73, 1], TileMode.Mirror),
    fringe: linear(0, 844, [0, blue, 0.55], [0.39, 0x8c73ef, 0.68], [0.67, blue, 0.7], [1, aqua, 0.4]),
    vignette: radial([0, 0, 0], [36, 0, 0], [59, 0, 0.07], [78, 0, 0.21], [94, 0, 0.53], [101, 0, 0.82]),
  };
}
type Optics = ReturnType<typeof makeOptics>;
let optics: Optics | undefined;

function ink(o: Optics, shader: SkShader, alpha: number, over = false) {
  const p = o.paint;
  p.setShader(shader);
  p.setAlphaf(alpha);
  p.setBlendMode(over ? BlendMode.SrcOver : BlendMode.Plus);
  return p;
}

function spot(c: SkCanvas, o: Optics, shader: SkShader, a: number,
  x: number, y: number, sx: number, sy: number, r = 100, over = false) {
  if (a <= 0) return;
  c.save();
  c.translate(x, y);
  c.scale(sx, sy);
  c.drawCircle(0, 0, r, ink(o, shader, a, over));
  c.restore();
}

// x, y, long radius, aspect ratio, angle, signed depth. 8 pt/µm is a design scale.
// Yeast 5–10 µm (TODO verify against references). Order controls emergence.
const cells = [
  [164, 389, 38, 0.79, -97, 0], [291, 635, 34, 0.82, 28, 0.07], [75, 151, 30, 0.74, 24, -0.39],
  [303, 245, 35, 0.76, 164, -0.08], [120, 727, 36, 0.83, -43, 0.53], [57, 97, 28, 0.77, 64, -0.49],
  [348, 464, 36, 0.74, 106, 0.49], [202, 437, 29, 0.81, 15, -0.22], [171, 34, 29, 0.79, 12, 0.9],
];
// Wheat starch A 10–35 µm (TODO verify against references).
const lenses = [
  [10, 303, 66, 0.65, 36, -0.13], [333, 86, 65, 0.59, -37, 0.67],
  [110, 580, 62, 0.64, 46, -0.37], [273, 846, 80, 0.58, -24, 0.21],
];
// Wheat starch B under 10 µm (TODO verify against references).
const beads = [
  [118, 279, 14], [91, 285, 7], [129, 194, 8], [351, 170, 16], [382, 181, 7], [53, 378, 9],
  [152, 521, 13], [230, 607, 10], [81, 658, 17], [63, 683, 8], [280, 715, 13],
  [104, 79, 7], [237, 94, 11], [171, 780, 9], [42, 838, 16], [302, 309, 11],
  [380, 510, 11], [302, 501, 8], [33, 366, 6],
];
// LAB 0.5–1 µm wide (TODO verify against references),
// 2–5 µm long (TODO verify against references).
// x, y, orientation, rods in chain, depth. Short chains are art poses.
const chains = [
  [195, 285, 157, 3, 0.03], [200, 605, -21, 2, -0.31], [47, 455, 60, 2, 0.52],
  [265, 79, 32, 3, -0.28], [64, 397, -57, 2, 0.65], [306, 380, -69, 3, 0.1],
  [111, 107, -101, 2, -0.08], [273, 550, -64, 3, 0.07], [205, 794, 22, 2, -0.72],
  [118, 522, -146, 2, -0.06], [378, 423, 27, 2, 0.74], [175, 488, 134, 2, 0.28],
  [110, 614, 28, 3, -0.35], [291, 766, 51, 2, 0.07], [291, 203, 14, 3, -0.26],
  [32, 220, -62, 2, 0.14], [139, 659, 95, 2, -0.12], [51, 585, 107, 3, 0.22],
];

function randomSource(timestamp = 0) {
  // Mix both halves of millisecond timestamps, including consecutive starts.
  let seed = (timestamp | 0) ^ Math.imul(floor(timestamp / 4294967296), 0x9e3779b1);
  seed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
  seed = 3049 ^ seed ^ (seed >>> 16);
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

// Fastest sampling is 6.5 Hz, so even the shortest walk lasts over 157 s.
// Interpolate a looping, mean-reverting walk. Time sampling keeps the fast
// and slow pictures in sync even after a missed tick or Reduce Motion.
function walkTable(rand: () => number) {
  const walk = new Float32Array(1024);
  let x = 0;
  for (let i = 0; i < walk.length; i++) {
    x = x * 0.86 + rand() - 0.5;
    walk[i] = x;
  }
  return walk;
}
function noise(w: Float32Array, t: number) {
  const i = floor(t);
  // Cubic interpolation keeps velocity continuous through each sample.
  const u = t - i, a = w[(i - 1) & 1023], b = w[i & 1023];
  const c = w[(i + 1) & 1023], d = w[(i + 2) & 1023];
  return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
}

function texture(rand: () => number, scale = 1, highlights?: ReturnType<typeof reflectionPath>) {
  const fine = Skia.PathBuilder.Make();
  for (let i = 0; i < 145; i++) {
    const a = rand() * 6.283, r = sqrt(rand()) * 94;
    const x = cos(a) * r, y = sin(a) * r, radius = (0.65 + rand() ** 3 * 4.9) * scale;
    fine.addCircle(x, y, radius);
    highlights?.addCircle(x, y, radius * 0.9);
  }
  return fine.detach();
}

function fray(rand: () => number) {
  const path = Skia.PathBuilder.Make();
  for (let i = 0; i < 24; i++) {
    const a = -0.6 + rand() * 0.83, r = 78 + rand() * 28;
    path.moveTo(100 * cos(a), 100 * sin(a));
    path.lineTo(r * cos(a + 0.04), r * sin(a + 0.04));
    path.lineTo(103 * cos(a + 0.08), 103 * sin(a + 0.08));
    path.close();
  }
  return path.detach();
}

// Keep one registration for the film and specimens, including during resize.
function point(row: number[]) {
  const [x, y, r, ratio, angle, z] = row;
  return new Float32Array([x, y, r * (1 + 0.16 * z), ratio, angle, z]);
}
export function buildScope(w: number, h: number, settings = getScopeRealism(), seed = 0) {
  // Retry with a prime stride. After eight misses use the checked anchors
  // while preserving the starter, reflections and crowd for this bake.
  for (let attempt = 0; ; attempt++) {
    const candidate = seed + attempt * 104729;
    const field = buildCandidate(w, h, settings, candidate, attempt < 8 && seed !== 0 ? 8 : 0);
    if (field) return { ...field, attempt };
  }
}

function buildCandidate(w: number, h: number, settings: ScopeRealism, seed: number, variation: number) {
  const roll = randomSource(seed);
  const flipX = seed && roll() < 0.5 ? -1 : 1;
  const flipY = seed && roll() < 0.5 ? -1 : 1;
  const bacteria = seed ? 0.85 + 0.30 * roll() : 1;
  const vigour = seed ? 0.9 + 0.2 * roll() : 1;
  function scatter(p: Float32Array) {
    p[0] += variation * (roll() - 0.5);
    p[1] += variation * (roll() - 0.5);
    return p;
  }
  const rand = randomSource();
  optics ??= makeOptics();
  const grains = lenses.map(point);
  for (const [x, y, r] of beads) grains.push(point([x, y, r, 0.93, rand() * 180, rand() * 2 - 1]));
  grains.forEach(scatter);
  const yeast = cells.map(row => {
    const dots = new Float32Array(9);
    for (let j = 0; j < dots.length; j += 3) {
      const theta = rand() * 6.283;
      dots[j] = cos(theta) * (45 + rand() * 26);
      dots[j + 1] = sin(theta) * (58 + rand() * 23);
      dots[j + 2] = 0.12 + rand() * 0.16;
    }
    return { pose: scatter(point(row)), dots, fine: texture(rand) };
  });
  // A lens catches the same light on its rim and surface specks.
  const highlights = reflectionPath(), walk = walkTable(rand);
  const chip = fray(rand), dust = texture(rand, 0.31, highlights);
  const rods = chains.map(([x, y, a, n, z]) => {
    const pose = point([x, y, 9 + rand() * 3, n, a, z]);
    const radii = new Float32Array(n);
    let halfLength = 0;
    for (let j = 0; j < n; j++) {
      radii[j] = pose[2] * (0.8 + 0.4 * rand());
      halfLength += radii[j] * 1.06;
    }
    return { pose: scatter(pose), radii, halfLength };
  });
  const poses = yeast.map(cell => cell.pose);
  const lattice = partition(poses, grains, rods, settings, roll, variation);
  if (!lattice) return null;
  const crowd = colonies(lattice, poses, grains, settings.bacteria, seed ? roll : rand, bacteria);
  // Extra throats need their own colony clearance. Cache only the last
  // weak-flour variant and keep the original field for normal flour.
  let weak: { merges: number; lattice: Omit<NonNullable<typeof lattice>, 'weaken'>; crowd: typeof crowd } | undefined;
  function forStrength(merges: number) {
    if (merges === 4) return null;
    if (weak?.merges !== merges) {
      const variant = lattice!.weaken(merges);
      weak = { merges, lattice: variant,
        crowd: colonies(variant, poses, grains, settings.bacteria, randomSource(seed), bacteria) };
    }
    return weak;
  }
  const grainRoll = randomSource(seed);
  type Layers = ReturnType<typeof crowd[number]['draw']>[];
  let coat: Bran | undefined;
  let coatedCrowd: { source: typeof crowd; amount: number; spacing: number; layers: Layers } | undefined;
  function withBran(amount: number, source: typeof crowd, spacing: number) {
    if (amount <= 0.08) return null;
    const sheet = coat ??= makeBran(grainRoll, PixelRatio.get() * max(w / 390, h / 844) * 1.25);
    // A triangular corner gains area quadratically with travel. Anchor it
    // to the viewport even when wet dough zooms the stage about its centre.
    const inset = 1 - 1 / spacing;
    const dx = 195 * inset;
    const dy = 474 * (1 - ((amount - 0.08) / 0.92) ** 0.42) - 422 * inset;
    const edge = (y: number) => dx + sheet.edge(y - dy);
    if (coatedCrowd?.source !== source || coatedCrowd.amount !== amount || coatedCrowd.spacing !== spacing) {
      coatedCrowd = { source, amount, spacing, layers: source.map(layer => layer.draw(edge)) };
    }
    return { coat: { ...sheet, dx, dy, edge }, crowd: coatedCrowd.layers };
  }
  const aspect = (h * 390) / (w * 844);
  return {
    w, h, flipX, flipY, vigour, bacteria, aspectX: min(1, aspect), aspectY: min(1, 1 / aspect),
    withBran, forStrength, grains, yeast, optics, walk, chip, dust, highlights: highlights.detach(), rods, lattice,
    wave: { time: 0, phase: 0 }, settings, crowd,
  };
}

export function layoutScope(field: ReturnType<typeof buildScope>, st: DoughState, mood: ScopeMood, showBran = true) {
  const variant = field.forStrength(mood.merges);
  const lattice = variant?.lattice ?? field.lattice;
  const source = variant?.crowd ?? field.crowd;
  const coated = showBran && mood.bran ? field.withBran(mood.bran, source, mood.spacing) : null;
  const crowd = coated?.crowd ?? source;
  const bran = coated?.coat;
  // Keep the original indices (depth, bud and motion phases) when a
  // specimen is excluded. Include jitter and the full reach of a chain.
  function covered(p: Float32Array, radius: number) {
    return p[0] < bran!.edge(p[1]) + 1.65 * radius + 5;
  }
  const hidden = bran && {
    grains: field.grains.map(p => covered(p, p[2])),
    yeast: field.yeast.map(({ pose }, i) => covered(pose, pose[2] * (i < 4 ? 2.3 : 1.25))),
    rods: field.rods.map(r => covered(r.pose, r.halfLength + 7)),
  };
  // Seed density already lives in the colony paths (art choice).
  const limit = (x: number) => max(0.45, min(1.9, x));
  const warmth = limit(limit(field.bacteria * mood.bacteria) / field.bacteria);
  const vigour = limit(field.vigour * mood.vigour * mood.starter);
  const yeastCount = min(field.yeast.length, (3.45 + 4 * st.microbeActivity + 4 * st.fermentation) * mood.starter);
  // Keep cool yeast legible when the violet colonies dim (art choice).
  const light = max(vigour, min(1, 1.4 - warmth) * mood.starter);
  const rodCount = min(1, warmth + 0.12); // (art choice)
  // Blend the late and warm cohorts as whole paths (art choice).
  const population = new Float32Array([
    0.48 + 0.52 * max(st.microbeActivity, st.acidity),
    0.32 + 0.68 * fade(st.microbeActivity * 0.62 + st.acidity),
    fade((st.acidity - 0.08) / 0.8) * clamp((warmth - 0.6) / 0.4),
    clamp((warmth - 1) / 0.6) * max(st.acidity, st.microbeActivity, mood.starter - 1),
  ]);
  return { ...field, bran, hidden, lattice, crowd, vigour, yeastCount, population, warmth,
    light: min(1.9, light), rodCount, motion: mood.motion, spacing: mood.spacing,
    aspectX: field.aspectX / mood.spacing, aspectY: field.aspectY / mood.spacing,
    combineStarch: st.fermentation >= 0.90 && st.fermentation < 0.99, // (art choice)
    foam: inflate(lattice, st, field.settings, mood, bran) };
}
export type Scope = ReturnType<typeof layoutScope>;

// Keep more rods visible as activity and available sugar fall.
// These are visual weights, not biological thresholds.
function slowdown(st: DoughState) {
  return fade((1 - st.microbeActivity) * 2.55);
}

function lateActivity(st: DoughState) {
  const spent = (1 - fade((st.sugarAvail - 0.15) * 4)) * slowdown(st);
  return fade((st.glutenDamage - 0.70) * 10) * (0.44 * fade((st.acidity - 0.91) * 11) + 0.56 * spent);
}

function driftX(s: Scope, t: number) {
  return 6 * noise(s.walk, 376 + t * 0.24);
}
function driftY(s: Scope, t: number) {
  return 5 * noise(s.walk, 137 + t * 0.19);
}

// Enter the specimen's local coordinates. The caller restores the canvas.
// Blend two fixed optical profiles as the focal plane sweeps over 11 s.
function place(c: SkCanvas, s: Scope, pose: Float32Array, t: number, id: number, jitter: number, damping = 1, speed = 1) {
  const z = pose[5], clock = t * (1 + 0.19 * z);
  const n = id * 41 + t * speed * 6.5;
  const x = pose[0] + damping * (0.14 * (driftX(s, clock) - driftX(s, t)) + jitter * noise(s.walk, n));
  const y = pose[1] + damping * (0.14 * (driftY(s, clock) - driftY(s, t)) + jitter * noise(s.walk, n + 13));
  c.save();
  c.translate(x, y);
  // The lattice covers the viewport. Keep the specimens in proportion.
  c.scale(s.aspectX, s.aspectY);
  c.rotate(pose[4] + damping * (jitter * noise(s.walk, n + 29) + 2 * noise(s.walk, id * 9 + t * 0.52)), 0, 0);
  const focus = 0.29 * sin(t * 0.57 + 0.36 * noise(s.walk, 514 + t * 0.32));
  return fade((abs(z - focus) - 0.08) / 0.81);
}

function stage(c: SkCanvas, s: Scope, t: number) {
  c.save();
  c.scale(s.w / 390, s.h / 844);
  const breath = 0.005 * noise(s.walk, 725 + t * 0.47);
  c.translate(195 + driftX(s, t), 422 + driftY(s, t));
  c.scale(s.flipX * (1 + breath), s.flipY * (1 - breath * 0.7));
  if (s.spacing !== 1) c.scale(s.spacing, s.spacing);
  c.translate(-195, -422);
}

// Both axes expand together, with most of the travel across the patch.
// The smaller stretch along it keeps the ends of the long walls joined.
type Patch = Scope['foam']['groups'][number];
function stretch(c: SkCanvas, patch: Patch) {
  const m = patch.motion;
  c.save();
  c.translate(patch.x, patch.y);
  c.rotate(m[0], 0, 0);
  c.scale(1 + m[1], 1 + m[2]);
  c.rotate(-m[0], 0, 0);
  c.translate(-patch.x, -patch.y);
}

function breathe(g: Patch, amplitude: number, pulse: number, tilt: number) {
  const m = g.motion;
  m[0] = g.axis + 6 * tilt;
  m[1] = amplitude * pulse;
  m[2] = 0.24 * m[1];
  m[3] = 0.905 + 1.75 * m[1];
}

function drawBran(c: SkCanvas, s: Scope) {
  const b = s.bran;
  if (!b) return;
  c.save();
  c.translate(b.dx, b.dy);
  if (b.mask) drawMask(c, b.mask, ink(s.optics, b.mask.shader, 1, true));
  else b.drawLayers(c, 422 + 440 / s.spacing - b.dy);
  c.restore();
}

function drawFoam(c: SkCanvas, s: Scope, t: number) {
  const o = s.optics, f = s.foam;
  // Integrate the rate across layouts. Multiplying the entire elapsed
  // time by a new rate would jump the walls on every late progress step.
  const clock = s.wave;
  clock.phase = t < clock.time ? t * f.rate : clock.phase + (t - clock.time) * f.rate;
  clock.time = t;
  const wave = clock.phase + 0.31 * noise(s.walk, 725 + t * 0.43);
  // With the `bake` flag, cached coverage masks stand in for the fibre
  // fills and the wall strokes: same transform, shader, alpha and blend.
  const baked = foamMasks(f);
  c.drawPath(f.film, ink(o, o.film, f.filmAlpha));
  if (f.tint) c.drawPath(f.film, ink(o, o.bran, f.tint));
  if (s.bran) {
    drawBran(c, s);
    c.save();
    c.translate(s.bran.dx, s.bran.dy);
    c.clipPath(s.bran.body, ClipOp.Difference, false);
    c.translate(-s.bran.dx, -s.bran.dy);
  }
  for (let i = 0; i < f.groups.length; i++) {
    const g = f.groups[i];
    const sway = noise(s.walk, 83 * i + 47 + t * 0.39);
    const phase = wave - g.delay + 0.23 * sway;
    breathe(g, f.amplitude, sin(phase), sin(0.53 * phase + i + sway));
    stretch(c, g);
    // An empty list means that layer is not cached: draw its path.
    const fibres = baked?.fibres[i];
    if (fibres) drawMask(c, fibres, ink(o, fibres.shader, f.fibreAlpha));
    else if (!baked?.fibres.length) c.drawPath(g.fibres, ink(o, o.fibre, f.fibreAlpha));
    c.restore();
  }
  // All fibres go underneath all cavities. Reuse the exact same motion for
  // the fill, its thin refractive rim and the travelling light on the rim.
  const pen = o.paint;
  for (let i = 0; i < f.groups.length; i++) {
    const g = f.groups[i], shimmer = g.motion[3] * f.gloss;
    stretch(c, g);
    c.drawPath(g.cells, ink(o, o.gas, 1, true));
    const wall = baked?.wall[i], glow = baked?.glow[i], edge = baked?.rim[i];
    if (wall) drawMask(c, wall, ink(o, wall.shader, s.settings.walls ? 0.076 : 0.046));
    if (glow) drawMask(c, glow, ink(o, glow.shader, GLOW * shimmer));
    if (edge) drawMask(c, edge, ink(o, edge.shader, shimmer));
    pen.setStyle(PaintStyle.Stroke);
    if (!baked?.wall.length) {
      pen.setStrokeWidth(f.wallWidth);
      c.drawPath(g.cells, ink(o, o.fringe, s.settings.walls ? 0.076 : 0.046));
    }
    if (!baked?.glow.length) {
      pen.setStrokeWidth(6);
      c.drawPath(g.cells, ink(o, o.fringe, 0.10 * shimmer));
      pen.setStrokeWidth(2.7);
      c.drawPath(g.cells, ink(o, o.fringe, 0.32 * shimmer));
    }
    if (!baked?.rim.length) {
      pen.setStrokeWidth(f.rimWidth);
      c.drawPath(g.cells, ink(o, o.rim, shimmer));
    }
    pen.setStyle(PaintStyle.Fill);
    // Slide just the tapered reflections along the lit shoulder's tangent.
    const slide = (g.motion[3] - 0.905) * 16;
    c.translate(slide, -0.61 * slide);
    c.drawPath(g.light, ink(o, o.rim, 0.79 * shimmer));
    c.restore();
  }
  if (s.bran) c.restore();
}

function rim(c: SkCanvas, o: Optics, shader: SkShader, alpha: number) {
  c.drawPath(o.reflection, ink(o, shader, alpha));
}

function drawStarch(c: SkCanvas, s: Scope, st: DoughState, t: number) {
  const o = s.optics;
  const damage = fade((st.sugarAvail - 0.15) * 22);
  for (let i = 0; i < s.grains.length; i++) {
    if (s.hidden?.grains[i]) continue;
    const b = s.grains[i], large = i < lenses.length;
    const soft = place(c, s, b, t, i, large ? 0.28 : 1.15), sharp = 1 - soft;
    const a = large ? 0.69 : 0.66;
    c.scale(b[2] / 100, b[2] * b[3] / 100);
    if (large) {
      c.save();
      c.scale(1.06, 1.06);
      c.drawPath(s.dust, ink(o, o.fog, 0.39));
      c.restore();
    }
    if (!large && s.combineStarch && soft > 0.04 && sharp > 0.04) {
      c.drawCircle(0, 0, 154, ink(o, o.beadBlend[Math.round(soft * (o.beadBlend.length - 1))], a));
      c.restore();
      continue;
    }
    if (soft > 0.04) c.drawCircle(0, 0, 154, ink(o, o.fog, a * soft * 0.79));
    if (sharp > 0.04) {
      c.drawCircle(0, 0, 154, ink(o, large ? o.starch : o.bead, a * sharp));
      if (large && sharp > 0.09) {
        c.drawPath(s.highlights, ink(o, o.glass, 0.65 * sharp));
        spot(c, o, o.rings, sharp * 0.45, 9, -5, 0.96, 0.99, 88);
        if (i % 3 === 0 && damage > 0.01) {
          c.drawPath(s.chip, ink(o, o.broken, sharp * damage, true));
        }
      }
    }
    c.restore();
  }
}

function wall(c: SkCanvas, o: Optics, a: number, soft: number) {
  if (soft > 0.01) c.drawCircle(0, 0, 180, ink(o, o.haze, a * soft * 0.75));
  if (soft < 0.99) c.drawCircle(0, 0, 180, ink(o, o.cell, a * (1 - soft)));
}

function drawCells(c: SkCanvas, s: Scope, st: DoughState, t: number) {
  const o = s.optics, m = st.microbeActivity, f = st.fermentation;
  const spent = (1 - fade((st.sugarAvail - 0.15) * 4)) * (1 - m);
  for (let i = 0; i < s.yeast.length; i++) {
    if (s.hidden?.yeast[i]) continue;
    // Brightness and plumpness share the starter and dial response (art choice).
    const a = fade(s.yeastCount - i) * min(1, (0.82 + 0.18 * m) * s.light);
    if (a < 0.01) continue;
    const cell = s.yeast[i], b = cell.pose;
    const soft = place(c, s, b, t, 40 + i, 0.52, 1, s.motion), detail = a * (1 - soft);
    const radius = b[2] * (0.86 + 0.14 * m * min(1.12, s.vigour) - 0.14 * spent + 0.012 * noise(s.walk, 27 * i + t * 0.64));
    c.scale(radius / 100, radius / 100 * b[3]);
    wall(c, o, a, soft);
    if (detail > 0.055) {
      rim(c, o, o.glint, detail * 0.85);
      c.drawPath(cell.fine, ink(o, o.cytoplasm, detail * 0.83));
      const pool = 0.33 + 0.08 * cos(i * 2) + 0.08 * f;
      spot(c, o, o.pool, detail, -17 + 12 * sin(i), 23 * cos(i * 2), pool, pool * 1.13, 133, true);
      spot(c, o, o.spark, detail, 43, 27 * sin(i + 1), 0.31, 0.39);
      spot(c, o, o.scar, 0.69 * detail, -66, -36, 0.083, 0.158, 130);
      if (i % 2 === 0) spot(c, o, o.scar, 0.53 * detail, -76, 1, 0.067, 0.14, 130);
      for (let j = 0; j < cell.dots.length; j += 3) {
        const r = cell.dots[j + 2];
        spot(c, o, o.spark, detail, cell.dots[j] + 3 * noise(s.walk, 17 * i + j + t * 0.85), cell.dots[j + 1], r, r * 1.2);
      }
    }
    if (i < 4) {
      const bud = fade((m * s.vigour - i * 0.18 - spent) * 2) * fade((0.99 - f - i * 0.014) * 9);
      if (bud > 0.03) {
        const r = (0.3 + 0.35 * (0.5 + 0.5 * cos(i * 2.2 + f * 6))) * sqrt(bud);
        const pinch = fade((f - 0.62) * 4);
        const bridge = a * bud * (1 - pinch);
        if (bridge > 0.01) spot(c, o, o.spark, bridge, 99, 0, 0.37, 0.42);
        c.translate(94 + r * 100 + 9 * pinch, 0);
        c.rotate(9 * noise(s.walk, 11 * i + t * 0.54), 0, 0);
        c.scale(r, r * 1.13);
        wall(c, o, a * bud, soft);
        spot(c, o, o.pool, detail * bud, 8, -17, 0.37, 0.4, 133, true);
        spot(c, o, o.spark, detail * bud, -24, 41, 0.23, 0.28);
      }
    }
    c.restore();
  }
}

// A soft background, half-sharp pairs and a late cohort. Move entire
// paths together. Nested strokes feather each chain without a blur.
function drawCrowd(c: SkCanvas, s: Scope, t: number) {
  const o = s.optics, pen = o.paint;
  t *= s.motion;
  const drift = s.settings.rodMotion ? 0.13 : 0.72;
  const cached = crowdMasks(s.crowd), baked = cached?.length ? cached : null;
  if (!baked) {
    pen.setStyle(PaintStyle.Stroke);
    pen.setStrokeCap(StrokeCap.Round);
  }
  for (let i = 0; i < s.crowd.length; i++) {
    const a = s.population[i] * s.warmth * (s.settings.bacteria ? 0.77 : 1);
    if (a <= 0) continue;
    const path = s.crowd[i].path;
    c.save();
    c.translate(drift * Math.tanh(noise(s.walk, t * 0.91 + 31 * i)),
      drift * Math.tanh(noise(s.walk, t * 0.71 + 59 * i)));
    if (baked) {
      // One mask holds both strokes of a plane at their original shares.
      const m = baked[i];
      // A warm, sour dough can push the combined alpha past 1. Plus
      // blending adds, so a second pass carries the remainder.
      const gain = a * (i < 2 ? CROWD[i][0] + CROWD[i][1] : 0.38);
      if (m) drawMask(c, m, ink(o, m.shader, gain));
      if (m && gain > 1) drawMask(c, m, ink(o, m.shader, gain - 1));
      c.restore();
      continue;
    }
    // Broad scattered light in the distance, a narrower edge and
    // a brighter core at mid-depth. Five strokes at full population.
    if (i < 2) {
      pen.setStrokeWidth(i === 0 ? 7 : 6);
      c.drawPath(path, ink(o, o.colony, a * (i === 0 ? 0.115 : 0.16)));
    }
    pen.setStrokeWidth(s.crowd[i].width);
    c.drawPath(path, ink(o, o.colony, a * (i === 1 ? 0.60 : i === 0 ? 0.29 : 0.38)));
    c.restore();
  }
  pen.setStrokeCap(StrokeCap.Butt);
  pen.setStyle(PaintStyle.Fill);
}

function drawRods(c: SkCanvas, s: Scope, st: DoughState, t: number, fast: boolean) {
  const o = s.optics;
  // Audit row 11. Keep only a damped jiggle in the non-motile option.
  const damping = s.settings.rodMotion ? 0.14 : 1;
  const late = lateActivity(st);
  const motion = t * s.motion;
  const density = 1 + st.microbeActivity * 5 + st.acidity * 6 + late * (3 + 6 * slowdown(st));
  const brightness = min(1, 0.75 * s.warmth) * (0.42 + 0.58 * max(st.microbeActivity, st.acidity));
  for (let i = 0; i < s.rods.length; i++) {
    if (s.hidden?.rods[i]) continue;
    if ((i % 3 === 0) !== fast) continue;
    const a = brightness * fade(density * s.rodCount - i);
    if (a < 0.01) continue;
    const chain = s.rods[i], soft = place(c, s, chain.pose, t, 70 + i, 0.85, damping, s.motion);
    const n = 13 * i;
    if (fast && !s.settings.rodMotion) c.translate(3.5 * noise(s.walk, n + motion * 1.5), noise(s.walk, n + 21 + motion * 3.7));
    const width = 3.46 + 0.47 * cos(i);
    // Share the common bend between the ends of a long chain. Pivoting
    // at the first pole threw the last one into the contracting wall.
    const bend = chain.radii.length > 2 ? 5 * rad * noise(s.walk, n + motion * 0.76) : 0;
    c.translate(-chain.halfLength, -chain.halfLength * bend * damping);
    let last = 0;
    for (let j = 0; j < chain.radii.length; j++) {
      const r = chain.radii[j];
      const angle = damping * (5 * noise(s.walk, n + j * 0.35 + motion * 0.76) + 2.5 * noise(s.walk, n + j * 7 + motion * 4));
      c.rotate(angle - last, 0, 0);
      last = angle;
      c.translate(r * 1.06, 0);
      c.save();
      c.scale(r / 100, width / 100);
      c.drawCircle(0, 0, 220, ink(o, o.rodFog, a * (0.73 - 0.13 * soft)));
      if (soft < 0.99) {
        c.drawPath(o.capsule, ink(o, o.poles, a * (1 - soft) * 0.78));
      }
      c.restore();
      c.translate(r * 1.06, 0);
    }
    c.restore();
  }
}

export function drawScopeSlow(c: SkCanvas, s: Scope, st: DoughState, t: number) {
  stage(c, s, t);
  drawFoam(c, s, t);
  drawCrowd(c, s, t);
  drawStarch(c, s, st, t);
  drawRods(c, s, st, t, false);
  drawCells(c, s, st, t);
  c.restore();
}

export function drawScopeFast(c: SkCanvas, s: Scope, st: DoughState, t: number, dim: number) {
  // The fast pass runs once per frame: advance the mask cache here (flag `bake`).
  tendScopeBake(s);
  stage(c, s, t);
  drawRods(c, s, st, t, true);
  c.restore();
  const o = s.optics;
  c.save();
  c.translate(s.w / 2, s.h / 2);
  const radius = Math.hypot(s.w, s.h) / 200;
  c.scale(radius, radius);
  c.drawCircle(0, 0, 101, ink(o, o.vignette, 1, true));
  c.restore();
  // Dim the complete field on black in idle mode without a saveLayer.
  if (dim < 1) {
    o.dimmer[3] = 1 - dim;
    c.drawColor(o.dimmer, BlendMode.SrcOver);
  }
}
