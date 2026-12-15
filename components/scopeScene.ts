// Darkfield specimen. Coordinates are points in a 390 × 844 composition.
// Biology follows ASTRA-ROUND-2-SCOPE.md. The pose, brightness and timing
// curves below are illustrative, never inputs to the fermentation model.
import {
  BlendMode, Skia, TileMode, vec,
  type SkCanvas, type SkShader,
} from '@shopify/react-native-skia';
import type { DoughState } from '../model/doughState';

const { sin, cos, sqrt, abs, min, max, floor } = Math;
const rad = Math.PI / 180;
const clamp = (v: number) => max(0, min(1, v));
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
    bead: radial([0, silver, 0.17], [72, slate, 0.2], [87, silver, 0.26], [94, slate, 0.49],
      [99, pearl, 0.77], [105, silver, 0.33], [118, slate, 0.14], [154, silver, 0]),
    fog: radial([0, slate, 0.16], [53, silver, 0.12], [84, slate, 0.3], [98, silver, 0.46],
      [114, slate, 0.22], [154, silver, 0]),
    rings: radial([0, pearl, 0.57], [4, silver, 0.13], [16, silver, 0], [23, pearl, 0.17], [26, slate, 0],
      [35, silver, 0.1], [38, slate, 0], [49, silver, 0.19], [52, silver, 0.04], [60, pearl, 0.23],
      [62, slate, 0.02], [74, silver, 0.18], [77, slate, 0.01], [84, silver, 0.15], [88, silver, 0]),
    rodFog: radial([0, lilac, 0.65], [79, violet, 0.56], [138, violet, 0.32], [220, violet, 0]),
    poles: Skia.Shader.MakeLinearGradient(vec(-100, 0), vec(100, 0),
      [0xefbbef, 0xfff4ff, 0xac65e8, 0xd38aea, 0xa16ae3, 0xf7dff7, 0xe4a8ed]
        .map(rgb => color([0, rgb, 1])), [0, 0.14, 0.28, 0.51, 0.68, 0.86, 1], TileMode.Clamp),
    cytoplasm: linear(-100, 100, [0, honey, 0.84], [0.27, cream, 0.33], [0.54, honey, 0.68], [0.8, cream, 0.43], [1, ember, 0.87]),
    broken: linear(-100, 100, [0, blue, 0.3], [0.45, 0x030815, 0.97], [0.64, 0x070819, 0.9], [1, aqua, 0.3]),
    gas: radial([0, 0x010007, 0.66], [75, 0x000109, 0.72], [90, 0x100723, 0.51], [94, blue, 0.2],
      [96, aqua, 0.28], [97.4, 0x101629, 0.79], [98.8, 0x986cff, 0.55], [100, ice, 0.96],
      [101.2, aqua, 0.58], [103, blue, 0.33], [108, aqua, 0.09], [118, blue, 0]),
    // Keep small reflections at least a pixel wide. The fine violet fringe
    // belongs to the largest pockets, where it can actually be resolved.
    smallGas: radial([0, 0x030212, 0.74], [70, 0x050214, 0.7], [81, blue, 0.2],
      [91, 0x67349a, 0.41], [99, ice, 0.88], [106, aqua, 0.35], [118, blue, 0]),
    mediumGas: radial([0, 0x010007, 0.71], [77, 0x000107, 0.68], [88, blue, 0.26],
      [93, 0x1c0b39, 0.75], [97, 0x9960ff, 0.63], [100, ice, 0.94],
      [103, aqua, 0.46], [110, blue, 0.13], [118, aqua, 0]),
    glint: linear(-100, 100, [0, cream, 1], [0.13, honey, 0.32], [0.29, ember, 0], [0.72, ember, 0], [1, cream, 0.9]),
    sheen: linear(-100, 100, [0, ice, 1], [0.16, aqua, 0.18], [0.33, blue, 0], [0.66, blue, 0], [0.95, lilac, 0.65], [1, ice, 0.95]),
    glass: linear(-100, 100, [0, pearl, 1], [0.16, silver, 0.18], [0.33, slate, 0], [0.66, slate, 0], [1, pearl, 0.93]),
    tissue: Skia.Shader.MakeRadialGradient(vec(50, 0), 50,
      [color([0, honey, 0.31]), color([0, ember, 0.58]), color([0, honey, 0.34]), color([0, ember, 0])],
      [0, 0.38, 0.57, 1], TileMode.Clamp),
    fibre: Skia.Shader.MakeLinearGradient(vec(0, 0), vec(100, 0),
      [color([0, honey, 0]), color([0, honey, 0.63]), color([0, cream, 0.39]), color([0, honey, 0.57]), color([0, honey, 0])],
      [0, 0.23, 0.53, 0.77, 1], TileMode.Clamp),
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
  [164, 371, 40, 0.79, -72, 0], [284, 626, 34, 0.82, 28, 0.07], [71, 147, 32, 0.74, 35, -0.39],
  [305, 219, 37, 0.76, 164, -0.08], [118, 727, 36, 0.83, -43, 0.53], [67, 93, 28, 0.77, 64, -0.49],
  [340, 452, 39, 0.74, 106, 0.49], [202, 422, 29, 0.81, 15, -0.22], [224, 57, 31, 0.79, 12, 0.9],
];
// Wheat starch A 10–35 µm (TODO verify against references).
const lenses = [
  [22, 286, 105, 0.68, 35, -0.13], [325, 84, 92, 0.62, -37, 0.67], [282, 396, 68, 0.7, -72, -0.8],
  [130, 587, 81, 0.64, 46, -0.37], [271, 825, 113, 0.58, -24, 0.21], [-25, 761, 82, 0.78, -28, 0.77],
  [92, -40, 115, 0.74, 25, -0.9],
];
// Wheat starch B under 10 µm (TODO verify against references).
const beads = [
  [84, 242, 17], [93, 215, 9], [134, 253, 13], [323, 148, 21], [365, 154, 10], [43, 362, 11],
  [165, 542, 18], [224, 560, 11], [88, 663, 25], [47, 680, 9], [311, 731, 21],
  [165, 93, 8], [143, 55, 14], [255, 758, 8], [45, 820, 22], [296, 332, 14],
  [377, 554, 16], [322, 507, 9], [19, 387, 6],
];
// LAB 0.5–1 µm wide (TODO verify against references),
// 2–5 µm long (TODO verify against references).
// x, y, orientation, rods in chain, depth. Short chains are art poses.
const chains = [
  [160, 237, 158, 3, 0.03], [211, 606, -27, 2, -0.31], [81, 456, 57, 2, 0.52],
  [273, 139, 23, 3, -0.28], [56, 392, -57, 2, 0.65], [266, 392, -65, 3, 0.1],
  [125, 106, -105, 2, -0.08], [334, 564, -64, 3, 0.07], [181, 752, 22, 2, -0.72],
  [158, 507, -146, 2, -0.06], [344, 332, 36, 2, 0.74], [230, 277, 124, 2, 0.28],
  [115, 604, 28, 3, -0.35], [267, 709, 51, 2, 0.07], [285, 48, 90, 3, -0.26],
  [65, 213, -44, 2, 0.14], [167, 673, 94, 2, -0.12], [257, 481, 26, 3, 0.22],
];
// The first two pockets are caps at the field edges. Index 5 onward
// are small rising pockets. A target index lets a pair join as film tears.
const bubbles = [
  [0, 539, 239], [401, 332, 79], [186, 164, 45], [220, 686, 42], [273, 518, 32],
  [33, 192, 26], [219, 751, 14, 3], [221, 110, 15, 2], [113, 437, 13], [272, 573, 9, 4],
  [357, 222, 16], [191, 100, 9], [172, 717, 7], [104, 538, 8, 0], [308, 32, 24], [366, 707, 31],
  [47, 289, 25], [86, 264, 14], [42, 767, 47], [166, 553, 17], [185, 592, 9],
  [348, 97, 21], [287, 817, 31], [337, 779, 12], [148, 63, 11], [103, 807, 23],
];

function randomSource() {
  let seed = 3049;
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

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

// Full sheets have rippling veins. Detached ends share the same curve,
// but each fibre stops at a different distance and curls out of the film.
function sheet(rand: () => number) {
  const film = Skia.PathBuilder.Make(), veins = Skia.PathBuilder.Make();
  const ends = Skia.PathBuilder.Make();
  const bow = (rand() - 0.5) * 46;
  // Vary width and slope together so the veins bend around a fold.
  film.moveTo(0, -26);
  film.cubicTo(23, -38 + bow, 32, -14 + bow, 47, -18 + bow);
  film.cubicTo(67, -22 + bow, 67, -31 - bow, 100, -25);
  film.lineTo(100, 28);
  film.cubicTo(67, 10 - bow, 58, 12 + bow, 47, 16 + bow);
  film.cubicTo(32, 21 + bow, 29, 35 + bow, 0, 26);
  film.close();
  for (let i = 0; i < 16; i++) {
    const y = i * 3 - 23 + rand() * 6, thick = 0.19 + rand() ** 3 * 1.32;
    const a = y * 1.48 + bow + rand() * 14 - 7, b = y * 0.95 - bow + rand() * 19 - 10;
    const tail = y + rand() * 12 - 6;
    const fold = y * 0.64 + bow + (a - b) * 0.08;
    veins.moveTo(0, y);
    veins.cubicTo(19, a, 31, fold + 5, 47, fold);
    veins.cubicTo(63, fold - 5, 71, b, 100, tail);
    veins.cubicTo(71, b + thick, 63, fold - 5 + thick, 47, fold + thick);
    veins.cubicTo(31, fold + 5 + thick, 19, a + thick, 0, y);
    veins.close();
    for (let j = 0; j < 2; j++) {
      const x = j * 100, sign = j ? -1 : 1;
      const end = x + sign * (18 + rand() * 26);
      const curl = y + rand() * 40 - 20;
      const base = j ? tail : y, bend = j ? b : a;
      ends.moveTo(x, base);
      ends.cubicTo(x + sign * 14, bend, end - sign * 5, bend, end, curl);
      ends.cubicTo(end - sign * 5, bend + thick, x + sign * 14, bend + thick, x, base);
      ends.close();
    }
  }
  return { film: film.detach(), veins: veins.detach(), ends: ends.detach() };
}

// A pose stores screen x/y, radius, aspect (rod count for chains), angle
// and depth. Keep immutable layout separate from the gas scratch buffer.
function point(row: number[], w: number, h: number, size: number) {
  const [x, y, r, ratio, angle, z] = row;
  return new Float32Array([x * w / 390, y * h / 844, r * size * (1 + 0.16 * z), ratio, angle, z]);
}
export function buildScope(w: number, h: number) {
  const rand = randomSource();
  optics ??= makeOptics();
  const size = min(1.2, w / 390, h / 844);
  const grains = lenses.map(row => point(row, w, h, size));
  // Off-centre anchors keep neighboring sheets from meeting at a point.
  const spans = [
    [-24, 270, 328, 63], [36, 309, 306, 390], [-12, 258, 111, 614],
    [259, 402, 312, 822], [121, 575, 287, 345], [340, 92, 277, 424],
    [162, 577, -33, 791], [2, 771, 327, 826],
  ];
  const web = spans.map(([x, y, u, v]) => {
    const dx = (u - x) * w / 390, dy = (v - y) * h / 844;
    return {
      x: x * w / 390, y: y * h / 844, angle: Math.atan2(dy, dx) / rad,
      length: Math.hypot(dx, dy), ...sheet(rand),
    };
  });
  for (const [x, y, r] of beads) grains.push(point([x, y, r, 0.93, rand() * 180, rand() * 2 - 1], w, h, size));
  const yeast = cells.map(row => {
    const dots = new Float32Array(9);
    for (let j = 0; j < dots.length; j += 3) {
      const theta = rand() * 6.283;
      dots[j] = cos(theta) * (45 + rand() * 26);
      dots[j + 1] = sin(theta) * (58 + rand() * 23);
      dots[j + 2] = 0.12 + rand() * 0.16;
    }
    return { pose: point(row, w, h, size), dots, fine: texture(rand) };
  });
  // A lens catches the same light on its rim and surface specks.
  const highlights = reflectionPath(), walk = walkTable(rand);
  const chip = fray(rand), dust = texture(rand, 0.31, highlights);
  return {
    w, h, size, web, grains, yeast, optics, walk, chip, dust, highlights: highlights.detach(),
    rods: chains.map(([x, y, a, n, z]) => {
      const pose = point([x, y, 10 + rand() * 4, n, a, z], w, h, size);
      const radii = new Float32Array(n);
      let halfLength = 0;
      for (let j = 0; j < n; j++) {
        radii[j] = pose[2] * (0.8 + 0.4 * rand());
        halfLength += radii[j] * 1.06;
      }
      return { pose, radii, halfLength };
    }),
    gas: bubbles.map(([x, y, r]) => point([x, y, r, 1, rand() * 50 - 25, 0], w, h, size)),
    pockets: new Float32Array(bubbles.length * 4),
  };
}
export type Scope = ReturnType<typeof buildScope>;

// Retained gas falls near the end of the default bake. Expose more of
// each pocket as film breaks down, without changing the model's volume.
// These are visual weights, not biological thresholds.
function slowdown(st: DoughState) {
  return fade((1 - st.microbeActivity) * 2.55);
}

function exposure(st: DoughState) {
  const spent = (1 - fade((st.sugarAvail - 0.15) * 4)) * slowdown(st);
  return fade((st.glutenDamage - 0.70) * 10) * (0.44 * fade((st.acidity - 0.91) * 11) + 0.56 * spent);
}

// Sample the same radii for slow-layer displacement and fast-layer drawing.
function updateGas(s: Scope, st: DoughState, t: number) {
  const gas = sqrt(st.gasVolume), p = s.pockets, late = exposure(st);
  const scale = min(1.13, gas * 1.57) + gas * late * 1.18;
  // Reserve the last pockets for ruptured film as activity subsides.
  const reveal = min(15, gas * 27) + late * min(1, gas * 5) * (6.5 + 5.5 * slowdown(st));
  for (let i = 0; i < s.gas.length; i++) {
    const b = s.gas[i], k = i * 4, n = 113 + i * 47;
    const phase = i < 5 ? 0 : (t * (0.066 + 0.0023 * i) + i * 0.382 + 0.37
      + 0.035 * noise(s.walk, n + t * 0.4)) % 1;
    const life = i < 5 ? 1 : fade(phase * 6) * fade((1 - phase) * 5);
    const swell = i < 5 ? 0.97 + 0.026 * noise(s.walk, n + t * 0.64) : 0.4 + phase;
    const r = b[2] * scale * swell * (i === 1 ? 1 + late * 0.78 : 1);
    let x = b[0] + 4 * noise(s.walk, n + 38 + t * 0.36);
    let y = b[1] + 5 * noise(s.walk, n + 18 + t * 0.37);
    if (i === 0) x += s.w * (0.21 + late * 0.115) - r;
    if (i === 1) x += r * late * 0.31;
    if (i >= 5) {
      x += noise(s.walk, n + 4.1 * t);
      y += 22 * (0.4 - phase) + noise(s.walk, n - 26 + 4.3 * t);
    }
    // Carry smaller rims into the growing parent and dissolve them in stages.
    const target = bubbles[i][3];
    let visible = fade((reveal - i) / 4);
    if (target !== undefined) {
      const j = target * 4, dx = p[j] - x, dy = p[j + 1] - y;
      const distance = max(1, sqrt(dx * dx + dy * dy));
      const pull = late * max(0, distance - p[j + 2]) / distance;
      x += dx * pull;
      y += dy * pull;
      visible *= 1 - fade((late - 0.24 - (i % 3) * 0.12) * 2.1);
    }
    p[k] = x;
    p[k + 1] = y;
    p[k + 2] = r;
    p[k + 3] = visible * life;
  }
}

function driftX(s: Scope, t: number) {
  return 6 * noise(s.walk, 376 + t * 0.24);
}
function driftY(s: Scope, t: number) {
  return 5 * noise(s.walk, 137 + t * 0.19);
}

// Enter the specimen's local coordinates. The caller restores the canvas.
// Blend two fixed optical profiles as the focal plane sweeps over 11 s.
function place(c: SkCanvas, s: Scope, pose: Float32Array, t: number, id: number, jitter: number) {
  const z = pose[5], clock = t * (1 + 0.19 * z);
  const n = id * 41 + t * 6.5;
  let x = pose[0] + driftX(s, clock) + jitter * noise(s.walk, n);
  let y = pose[1] + driftY(s, clock) + jitter * noise(s.walk, n + 13);
  const p = s.pockets; // groups of x, y, radius and visibility
  for (let k = 0; k < p.length; k += 4) {
    if (!p[k + 3]) continue;
    const dx = x - p[k], dy = y - p[k + 1], extent = p[k + 2] + pose[2] * 1.3;
    const d2 = dx * dx + dy * dy;
    if (d2 >= extent * extent) continue;
    const d = max(1, 12 * s.size, sqrt(d2)), push = min(23, extent - d) * 0.76 * p[k + 3] / d;
    x += dx * push;
    y += dy * push;
  }
  c.save();
  c.translate(x, y);
  c.rotate(pose[4] + jitter * noise(s.walk, n + 29) * 1.35 + 4 * noise(s.walk, id * 9 + t * 0.52), 0, 0);
  const focus = 0.29 * sin(t * 0.57 + 0.36 * noise(s.walk, 514 + t * 0.32));
  return fade((abs(z - focus) - 0.08) / 0.81);
}

function drawWeb(c: SkCanvas, s: Scope, st: DoughState, t: number) {
  const o = s.optics;
  const strength = st.glutenStrength;
  const a = 0.28 + 0.21 * strength + 0.12 * st.wallIntegrity;
  const width = s.size * (1.6 - strength * 0.35 - st.gasVolume * 0.54);
  const late = exposure(st);
  c.save();
  c.translate(driftX(s, t), driftY(s, t));
  for (let i = 0; i < s.web.length; i++) {
    const link = s.web[i], n = i * 31 + t * 0.48;
    const tear = fade((st.glutenDamage + 0.21 * late - 0.35 - (i * 5 % 8) * 0.065) * 4.6);
    c.save();
    c.translate(link.x, link.y);
    c.rotate(link.angle + tear * 3 * noise(s.walk, n), 0, 0);
    c.scale(link.length / 100, width * (1 + 0.05 * noise(s.walk, n + 12)));
    if (tear < 0.995) {
      c.drawPath(link.film, ink(o, o.tissue, a * 0.61 * (1 - tear)));
      c.drawPath(link.veins, ink(o, o.fibre, a * (1 - tear)));
    }
    if (tear > 0.005) c.drawPath(link.ends, ink(o, o.fibre, a * tear * 1.43));
    c.restore();
  }
  c.restore();
}

function rim(c: SkCanvas, o: Optics, shader: SkShader, alpha: number) {
  c.drawPath(o.reflection, ink(o, shader, alpha));
}

function drawStarch(c: SkCanvas, s: Scope, st: DoughState, t: number) {
  const o = s.optics;
  const damage = fade((st.sugarAvail - 0.15) * 22);
  for (let i = 0; i < s.grains.length; i++) {
    const b = s.grains[i], large = i < lenses.length;
    const soft = place(c, s, b, t, i, large ? 0.28 : 1.15), sharp = 1 - soft;
    const a = large ? 0.69 : 0.66;
    c.scale(b[2] / 100, b[2] * b[3] / 100);
    if (large) {
      c.save();
      c.scale(1.52, 1.72);
      c.drawPath(s.dust, ink(o, o.fog, 0.39));
      c.restore();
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
    const a = fade(3.45 + 4 * m + 4 * f - i) * (0.82 + 0.18 * m);
    if (a < 0.01) continue;
    const cell = s.yeast[i], b = cell.pose;
    const soft = place(c, s, b, t, 40 + i, 0.52), detail = a * (1 - soft);
    const radius = b[2] * (0.86 + 0.14 * m - 0.14 * spent + 0.012 * noise(s.walk, 27 * i + t * 0.64));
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
      const bud = fade((m - i * 0.18 - spent) * 2) * fade((0.99 - f - i * 0.014) * 9);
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

function drawRods(c: SkCanvas, s: Scope, st: DoughState, t: number, fast: boolean) {
  const o = s.optics;
  const late = exposure(st);
  const density = 1 + st.microbeActivity * 5 + st.acidity * 6 + late * (3 + 6 * slowdown(st));
  const brightness = 0.75 * (0.42 + 0.58 * max(st.microbeActivity, st.acidity));
  for (let i = 0; i < s.rods.length; i++) {
    if ((i % 3 === 0) !== fast) continue;
    const a = brightness * fade(density - i);
    if (a < 0.01) continue;
    const chain = s.rods[i], soft = place(c, s, chain.pose, t, 70 + i, 1.55);
    const n = 13 * i;
    if (fast) c.translate(11 * noise(s.walk, n + t * 1.5), 2 * noise(s.walk, n + 21 + t * 3.7));
    const width = s.size * (3.46 + 0.47 * cos(i));
    c.translate(-chain.halfLength, 0);
    for (let j = 0; j < chain.radii.length; j++) {
      const r = chain.radii[j];
      const angle = 12 * noise(s.walk, n + j * 0.35 + t * 0.76) + 2.5 * noise(s.walk, n + j * 7 + t * 4);
      c.rotate(angle, 0, 0);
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
  updateGas(s, st, t);
  drawWeb(c, s, st, t);
  drawStarch(c, s, st, t);
  drawRods(c, s, st, t, false);
  drawCells(c, s, st, t);
}

export function drawScopeFast(c: SkCanvas, s: Scope, st: DoughState, t: number, dim: number) {
  updateGas(s, st, t);
  drawRods(c, s, st, t, true);
  const p = s.pockets, o = s.optics;
  for (let i = 0; i < s.gas.length; i++) {
    const k = i * 4, r = p[k + 2], a = p[k + 3];
    if (a < 0.01) continue;
    c.save();
    c.translate(p[k], p[k + 1]);
    const tilt = i < 5 ? 0 : 7 * noise(s.walk, 31 + i * 47 + 5 * t);
    c.rotate(s.gas[i][4] - 31 + 6 * noise(s.walk, i * 47 + t * 0.72) + tilt, 0, 0);
    c.scale(r / 100, r / 100);
    // Choose by the pocket's layout radius to avoid changing profiles mid-pulse.
    const base = bubbles[i][2];
    const profile = base > 60 ? o.gas : base > 30 ? o.mediumGas : o.smallGas;
    c.drawCircle(0, 0, 118, ink(o, profile, a * 0.88, true));
    if (r > 10) rim(c, o, o.sheen, a * fade((r - 10) / 8));
    c.restore();
  }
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
