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
const lilac = 0xe3aaff, violet = 0x8e36ff;

function makeOptics() {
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
    paint, reflection: reflection.detach(), capsule: capsule.detach(), dimmer: new Float32Array(4),
    cell: radial([0, 0xb34609, 0.45], [54, honey, 0.3], [77, ember, 0.47], [88, honey, 0.55],
      [92, cream, 0.74], [95, ember, 0.29], [98, honey, 0.72], [100, cream, 0.97],
      [103, honey, 0.57], [108, ember, 0.29], [119, honey, 0.12], [144, ember, 0.06], [180, ember, 0]),
    haze: radial([0, ember, 0.17], [52, honey, 0.21], [76, honey, 0.32], [96, honey, 0.59],
      [110, honey, 0.34], [136, ember, 0.15], [180, ember, 0]),
    pool: radial([0, 0x150912, 0.96], [67, 0x230f11, 0.89], [86, 0x461906, 0.8], [97, honey, 0.47],
      [101, cream, 0.63], [108, honey, 0.14], [133, ember, 0]),
    spark: radial([0, 0xfffffa, 1], [17, cream, 0.96], [29, honey, 0.67], [54, ember, 0.21], [100, honey, 0]),
    scar: radial([0, honey, 0.06], [64, honey, 0.11], [84, cream, 0.9], [97, honey, 0.34], [130, honey, 0]),
    starch: radial([0, blue, 0.21], [40, aqua, 0.15], [72, blue, 0.16], [89, aqua, 0.22], [95, blue, 0.38],
      [98, aqua, 0.69], [100, ice, 0.98], [102, aqua, 0.42], [108, blue, 0.22], [125, aqua, 0.04], [154, blue, 0]),
    bead: radial([0, aqua, 0.17], [72, blue, 0.2], [87, aqua, 0.26], [94, blue, 0.49],
      [99, ice, 0.77], [105, aqua, 0.33], [118, blue, 0.14], [154, aqua, 0]),
    fog: radial([0, blue, 0.16], [53, aqua, 0.12], [84, blue, 0.3], [98, aqua, 0.46],
      [114, blue, 0.22], [154, aqua, 0]),
    rings: radial([0, ice, 0.57], [4, aqua, 0.13], [16, aqua, 0], [23, ice, 0.17], [26, blue, 0],
      [35, aqua, 0.1], [38, blue, 0], [49, aqua, 0.19], [52, aqua, 0.04], [60, ice, 0.23],
      [62, blue, 0.02], [74, aqua, 0.18], [77, blue, 0.01], [84, aqua, 0.15], [88, aqua, 0]),
    rodFog: radial([0, lilac, 0.65], [79, violet, 0.56], [138, violet, 0.32], [220, violet, 0]),
    poles: Skia.Shader.MakeLinearGradient(vec(-100, 0), vec(100, 0),
      [0xffb0ff, 0xfff4ff, 0xb14aff, 0xe179fc, 0x9f51f6, 0xffdbff, 0xf593ff]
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
    tissue: linear(-28, 28, [0, ember, 0.05], [0.34, honey, 0.52], [0.52, cream, 0.94], [0.63, honey, 0.53], [1, ember, 0.09]),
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
  [150, 354, 40, 0.78, -39, 0], [315, 637, 34, 0.82, 67, 0.07], [85, 152, 32, 0.74, 54, -0.44],
  [282, 249, 38, 0.74, 122, -0.08], [141, 705, 37, 0.83, -23, 0.61], [221, 496, 31, 0.76, 75, -0.53],
  [359, 434, 39, 0.74, 106, 0.51], [104, 405, 29, 0.81, 122, -0.2], [216, 66, 31, 0.79, 12, 0.9],
];
// Wheat starch A 10–35 µm (TODO verify against references).
const lenses = [
  [22, 286, 105, 0.68, 35, -0.13], [325, 84, 92, 0.62, -37, 0.67], [282, 396, 68, 0.7, -72, -0.8],
  [130, 587, 81, 0.64, 46, -0.37], [271, 825, 113, 0.58, -24, 0.21], [-25, 761, 82, 0.78, -28, 0.77],
  [92, -40, 115, 0.74, 25, -0.9],
];
// Wheat starch B under 10 µm (TODO verify against references).
const beads = [
  [84, 242, 17], [93, 215, 9], [134, 253, 13], [323, 162, 21], [365, 166, 10], [43, 362, 11],
  [165, 542, 18], [224, 560, 11], [251, 578, 6], [88, 663, 25], [47, 680, 9], [311, 731, 21],
  [38, 72, 21], [165, 93, 8], [143, 55, 14], [255, 758, 8], [45, 820, 22], [296, 332, 14],
  [377, 554, 16], [322, 507, 9], [301, 490, 7], [19, 387, 6], [124, 630, 7], [68, 690, 6],
];
// LAB 0.5–1 µm wide (TODO verify against references),
// 2–5 µm long (TODO verify against references).
// x, y, orientation, rods in chain, depth. Short chains are art poses.
const chains = [
  [183, 270, 162, 3, 0.03], [229, 627, -27, 2, -0.31], [65, 474, 57, 2, 0.52],
  [274, 158, 23, 3, -0.28], [57, 394, -57, 2, 0.65], [211, 401, 46, 3, 0.1],
  [130, 103, -105, 2, -0.08], [322, 560, -64, 3, 0.07], [178, 755, 22, 2, -0.72],
  [100, 501, -121, 2, -0.06], [344, 332, 36, 2, 0.74], [226, 190, 57, 2, 0.54],
  [31, 604, 28, 3, -0.55], [276, 702, 51, 2, 0.07], [280, 40, 90, 3, -0.26],
];
// A large cap crosses the field edge. Smaller pockets share the same gas signal.
const bubbles = [
  [0, 539, 239], [389, 318, 79], [166, 184, 45], [237, 676, 42], [284, 532, 32],
  [64, 114, 26], [219, 743, 14], [219, 119, 15], [107, 458, 13], [272, 628, 9], [351, 212, 16],
  [193, 100, 9], [198, 724, 7], [104, 538, 8], [303, 24, 24], [366, 707, 31],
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
  return w[i & 1023] + (w[(i + 1) & 1023] - w[i & 1023]) * fade(t - i);
}

function texture(rand: () => number, scale = 1) {
  const fine = Skia.PathBuilder.Make();
  for (let i = 0; i < 145; i++) {
    const a = rand() * 6.283, r = sqrt(rand()) * 94;
    fine.addCircle(cos(a) * r, sin(a) * r, (0.65 + rand() ** 3 * 4.9) * scale);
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

// Each bundle is a translucent sail and a fan of finer fibres. Two halves
// can retract independently as the gluten tears. Paths are local to a span.
function bundle(rand: () => number, bend: number) {
  const film = Skia.PathBuilder.Make(), fibres = Skia.PathBuilder.Make();
  film.moveTo(3, 0);
  film.cubicTo(21, -39, 60, bend - 2, 100, bend - 1);
  film.cubicTo(65, bend + 1, 29, 34, 3, 0);
  film.close();
  for (let i = 0; i < 9; i++) {
    const y = rand() * 66 - 33, end = bend + rand() * 4 - 2;
    const a = y + rand() * 59 - 30, b = bend + rand() * 21 - 10;
    fibres.moveTo(0, y * 0.37);
    fibres.cubicTo(26, a, 60, b, 100, end);
    fibres.cubicTo(60, b + 0.95, 26, a + rand() * 1.9, 0, y * 0.37);
    fibres.close();
  }
  return { film: film.detach(), fibres: fibres.detach() };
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
  const links = [[0, 1], [0, 2], [0, 3], [2, 3], [2, 4], [3, 4], [3, 5], [6, 0], [1, 2], [5, 4]];
  const web = links.map(([i, j]) => {
    const a = grains[i], b = grains[j];
    const bend = rand() * 46 - 23;
    return {
      i, j, angle: Math.atan2(b[1] - a[1], b[0] - a[0]) / rad,
      length: Math.hypot(b[0] - a[0], b[1] - a[1]), left: bundle(rand, bend), right: bundle(rand, bend)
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
  return {
    w, h, size, web, grains, yeast, optics, walk: walkTable(rand),
    chip: fray(rand), dust: texture(rand, 0.31),
    rods: chains.map(([x, y, a, n, z]) => point([x, y, 9 + rand() * 5, n, a, z], w, h, size)),
    gas: bubbles.map(([x, y, r]) => point([x, y, r, 1, rand() * 50 - 25, 0], w, h, size)),
    pockets: new Float32Array(bubbles.length * 4),
  };
}
export type Scope = ReturnType<typeof buildScope>;

// Both layers sample the same expanding pockets. Keep the giant bubble's
// visible rim near the edge as its radius grows past the width of the field.
function updateGas(s: Scope, st: DoughState, t: number) {
  const gas = sqrt(st.gasVolume), p = s.pockets;
  for (let i = 0; i < s.gas.length; i++) {
    const b = s.gas[i], k = i * 4;
    const phase = (t * (0.073 + 0.011 * (i % 4)) + i * 0.382 + 0.37) % 1;
    const life = i < 5 ? 1 : fade(phase * 6) * fade((1 - phase) * 5);
    const swell = i < 5 ? 0.96 + 0.04 * sin(2 * Math.PI * phase) : 0.4 + phase;
    const r = b[2] * min(1.13, gas * 1.57) * swell;
    p[k] = (i ? b[0] : s.w * 0.23 - r) + sin(t * 0.29 + i) * 4;
    p[k + 1] = b[1] + (i < 5 ? 5 * cos(t * 0.44 + i) : 22 * (0.4 - phase));
    if (i >= 5) {
      p[k] += noise(s.walk, 113 + i * 47 + 5 * t);
      p[k + 1] += noise(s.walk, 87 + i * 47 + 5 * t);
    }
    p[k + 2] = r;
    p[k + 3] = fade((gas * 29 - i) / 4) * life;
  }
}

// Enter the specimen's local coordinates. The caller restores the canvas.
// Blend two fixed optical profiles as the focal plane sweeps over 11 s.
function place(c: SkCanvas, s: Scope, pose: Float32Array, t: number, id: number, jitter: number) {
  const z = pose[5], clock = t * (0.21 + 0.063 * z);
  const n = id * 41 + t * 6.5;
  let x = pose[0] + 7 * sin(clock) + jitter * noise(s.walk, n);
  let y = pose[1] + 5 * cos(clock * 0.8) + jitter * noise(s.walk, n + 13);
  const p = s.pockets; // groups of x, y, radius and visibility
  for (let k = 0; k < p.length; k += 4) {
    if (!p[k + 3]) continue;
    const dx = x - p[k], dy = y - p[k + 1], extent = p[k + 2] + pose[2] * 1.3;
    const d2 = dx * dx + dy * dy;
    if (d2 >= extent * extent) continue;
    const d = max(1, sqrt(d2)), push = min(23, extent - d) * 0.76 * p[k + 3] / d;
    x += dx * push;
    y += dy * push;
  }
  c.save();
  c.translate(x, y);
  c.rotate(pose[4] + jitter * noise(s.walk, n + 29) * 3 + 3 * sin(t * 0.54 + id), 0, 0);
  return fade((abs(z - 0.29 * sin(t * 0.57)) - 0.08) / 0.81);
}

function drawWeb(c: SkCanvas, s: Scope, st: DoughState, t: number) {
  const o = s.optics;
  const strength = st.glutenStrength;
  const a = 0.25 + 0.16 * strength + 0.09 * st.wallIntegrity;
  c.save();
  c.translate(7 * sin(t * 0.21), 5 * cos(t * 0.168));
  for (let i = 0; i < s.web.length; i++) {
    const link = s.web[i];
    // Each span breaks at a different damage level.
    const tear = fade((st.glutenDamage - (i % 5) * 0.156) * 3.3);
    const length = link.length * (0.5 - 0.18 * tear);
    const width = s.size * (1.55 - strength * 0.33 - st.gasVolume * 0.46);
    for (let j = 0; j < 2; j++) {
      const origin = s.grains[j ? link.j : link.i];
      const half = j ? link.right : link.left;
      c.save();
      c.translate(origin[0], origin[1]);
      c.rotate(link.angle + tear * sin(1.73 * i + j + 0.5 * t) * 6, 0, 0);
      c.scale((j ? -1 : 1) * length / 100, width * (1 + 0.07 * sin(i + t * 0.61)));
      if (tear < 0.98) c.drawPath(half.film, ink(o, o.tissue, a * 0.34 * (1 - tear)));
      c.drawPath(half.fibres, ink(o, o.tissue, a));
      c.restore();
    }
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
    const soft = place(c, s, b, t, i, large ? 0.34 : 1.8), sharp = 1 - soft;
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
        rim(c, o, o.sheen, 0.65 * sharp);
        spot(c, o, o.rings, sharp * 0.45, 9, -5, 0.96, 0.99, 88);
        c.drawPath(s.dust, ink(o, o.sheen, sharp * 0.53));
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
  for (let i = 0; i < s.yeast.length; i++) {
    const a = fade(3.45 + 4 * m + 4 * f - i) * (0.82 + 0.18 * m);
    if (a < 0.01) continue;
    const cell = s.yeast[i], b = cell.pose;
    const soft = place(c, s, b, t, 40 + i, 0.68), detail = a * (1 - soft);
    const radius = b[2] * (0.86 + 0.14 * m + 0.014 * sin(t * 0.88 + i));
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
        spot(c, o, o.spark, detail, cell.dots[j] + 3 * sin(i + j + t), cell.dots[j + 1], r, r * 1.2);
      }
    }
    if (i < 4) {
      const bud = fade((m - i * 0.18) * 2) * fade((0.965 - f) * 9);
      if (bud > 0.03) {
        const r = (0.3 + 0.35 * (0.5 + 0.5 * cos(i * 2.2 + f * 6))) * sqrt(bud);
        const pinch = fade((f - 0.62) * 4);
        spot(c, o, o.spark, a * bud * (1 - pinch), 99, 0, 0.37, 0.42);
        c.translate(94 + r * 100 + 9 * pinch, 0);
        c.rotate(13 * sin(i + t * 0.54), 0, 0);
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
  for (let i = 0; i < s.rods.length; i++) {
    if ((i % 3 === 0) !== fast) continue;
    const a = fade(1 + st.microbeActivity * 7 + st.acidity * 9 - i) * (0.42 + 0.58 * st.microbeActivity);
    if (a < 0.01) continue;
    const b = s.rods[i], soft = place(c, s, b, t, 70 + i, 2.1);
    if (fast) c.translate(14 * sin(t * 1.23 + i), 2 * sin(t * 4 + i));
    const r = b[2], width = s.size * (3.46 + 0.47 * cos(i));
    c.translate(-r * (b[3] - 1), 0);
    for (let j = 0; j < b[3]; j++) {
      const angle = 14 * sin(i + j * 0.35 + t * 0.96) + 4 * noise(s.walk, i * 13 + j * 7 + t * 8);
      c.rotate(angle, 0, 0);
      c.save();
      c.scale(r / 100, width / 100);
      c.drawCircle(0, 0, 220, ink(o, o.rodFog, a * (0.73 - 0.13 * soft)));
      if (soft < 0.99) {
        c.drawPath(o.capsule, ink(o, o.poles, a * (1 - soft) * 0.78));
      }
      c.restore();
      c.translate(r * 2.19, 0);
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
    c.rotate(s.gas[i][4] - 31 + 6 * sin(i + t * 0.72) + tilt, 0, 0);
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
