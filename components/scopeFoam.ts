// Darkfield foam, in the same 390 × 844 design space as the specimens.
// Mixing traps air, then dissolved CO₂ inflates existing cells (TODO verify against references).
// Artistic compression: real cells span tens to hundreds of µm (TODO verify against references).
// Here most inflated cells span 60–140 pt with roughly 8–40 pt of matrix between them.
import { Skia, type SkPathBuilder } from '@shopify/react-native-skia';
import type { DoughState } from '../model/doughState';

const { cos, sin, min, max, hypot, PI } = Math;
const N = 24;
const turn = 2 * PI / N;

// Art-directed jitter, including a collar of sites beyond the eyepiece.
// Third coordinate is the extra squared radius in the power diagram.
const sites = [
  [-16, 36, 1400], [96, 8], [235, 0], [382, -18],
  [-29, 158], [166, 124], [265, 159], [417, 158],
  [84, 229], [184, 229], [381, 263, 1300],
  [98, 334], [247, 338, 850], [353, 369],
  [2, 420, 1200], [96, 464], [273, 444],
  [-12, 542], [205, 543], [344, 554],
  [12, 657], [194, 655], [400, 656, 1900],
  [26, 768], [227, 742], [342, 737],
  [131, 840, 1200], [390, 851],
];

// Neighbours with a clear stretch of wall between them. Last column is
// the start of the tear on the illustrative damage/progress curve.
const seams = [[14, 17, 0.70], [5, 9, 0.79], [21, 24, 0.865], [10, 13, 0.91]];

// Adjacent patches share a traveling strain wave. Keep both sides of
// each tear in the same patch, so even a hairline opening stays joined.
// Centre for wave timing and fibre placement, then a pivot and stretch
// axis (degrees) chosen to give the crowded junctions less travel.
const patches = [
  [63, 174, 90, 240, 0, 0, 1, 4, 8, 11],
  [220, 127, 245, 120, -15, 2, 5, 6, 9],
  [383, 180, 360, 230, 6, 3, 7, 10, 13],
  [38, 524, 75, 500, 15, 14, 15, 17, 20],
  [266, 452, 230, 485, 35, 12, 16, 18, 19],
  [130, 752, 174, 720, 62, 21, 23, 24, 26],
  [376, 746, 363, 746, -20, 22, 25, 27],
];

function smooth(t: number) {
  t = max(0, min(1, t));
  return t * t * (3 - 2 * t);
}

// A supporting plane at the edge of each specimen reserves matrix even
// at full inflation. Include room for motion, the bud and the flexed chain.
type Plane = { nx: number; ny: number; distance: number };
function planes(x: number, y: number, index: number, seeds: number[][], obstacles: number[][]) {
  const bounds: Plane[] = [];
  for (let j = 0; j < seeds.length; j++) {
    if (index === j) continue;
    const [u, v, weight = 0] = seeds[j], dx = u - x, dy = v - y;
    const d = hypot(dx, dy);
    if (d > 230) continue;
    bounds.push({ nx: dx / d, ny: dy / d,
      distance: (d * d + (seeds[index][2] ?? 0) - weight) / (2 * d) - 5 });
  }
  for (const [u, v, a, b, angle] of obstacles) {
    const dx = u - x, dy = v - y, d = hypot(dx, dy);
    if (d > a + 95) continue;
    const nx = dx / d, ny = dy / d;
    const along = nx * cos(angle) + ny * sin(angle);
    const extent = Math.sqrt(b * b + (a * a - b * b) * along * along);
    bounds.push({ nx, ny, distance: d - extent });
  }
  return bounds;
}

function sample(bounds: Plane[], angle: number) {
  const r = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const dx = cos(angle + turn * i), dy = sin(angle + turn * i);
    let distance = 77;
    for (const p of bounds) {
      const dot = p.nx * dx + p.ny * dy;
      if (dot > 0) distance = min(distance, p.distance / dot);
    }
    r[i] = distance;
  }
  return r;
}

export function partition(yeast: Float32Array[], grains: Float32Array[],
  rods: { pose: Float32Array; halfLength: number }[]) {
  const obstacles: number[][] = [];
  for (const [i, p] of yeast.entries()) {
    const [x, y, a, aspect, deg] = p, angle = deg * PI / 180;
    obstacles.push([x, y, a * 1.05 + 4, a * aspect * 1.05 + 5, angle]);
    if (i < 4) {
      const r = a * 0.75 + 5;
      obstacles.push([x + 1.64 * a * cos(angle), y + 1.64 * a * sin(angle), r, r, angle]);
    }
  }
  for (const [x, y, a, aspect, deg] of grains) {
    obstacles.push([x, y, a + 5, a * aspect + 6, deg * PI / 180]);
  }
  for (const { pose, halfLength } of rods) {
    const angle = pose[4] * PI / 180;
    const reach = halfLength - 3;
    // A row of discs makes a capsule, leaving the corners free for gas.
    for (let i = -2; i <= 2; i++) {
      const d = reach * i / 2;
      obstacles.push([pose[0] + d * cos(angle), pose[1] + d * sin(angle), 14, 14, 0]);
    }
  }

  // Damped Lloyd relaxation. Approximate the centroid with radial sectors
  // and move all sites simultaneously so their shared bisectors still match.
  const seeds = sites.map(([x, y, weight], i) => {
    const radii = sample(planes(x, y, i, sites, obstacles), 0);
    let sx = 0, sy = 0, area = 0;
    for (let k = 0; k < N; k++) {
      const r = max(0, radii[k]);
      sx += r ** 3 * cos(k * turn);
      sy += r ** 3 * sin(k * turn);
      area += r * r;
    }
    return [x + 0.42 * sx / area, y + 0.42 * sy / area, weight ?? 0];
  });
  const cells = seeds.map(([x, y], i) => {
    const seam = seams.find(([a, b]) => a === i || b === i);
    const mate = seam ? (seam[0] === i ? seam[1] : seam[0]) : -1;
    const angle = seam ? Math.atan2(seeds[mate][1] - y, seeds[mate][0] - x) : i * 0.71;
    const radii = sample(planes(x, y, i, seeds, obstacles), angle);
    return { x, y, angle, radii, mate, start: seam?.[2] ?? 2 };
  });
  const film = Skia.PathBuilder.Make();
  film.moveTo(-50, -50);
  film.lineTo(440, -50);
  film.lineTo(440, 894);
  film.lineTo(-50, 894);
  film.close();
  const groups = patches.map(([x, y, pivotX, pivotY, axis, ...indices]) => ({
    x, y, pivotX, pivotY, axis, indices, walls: [] as Float32Array[],
  }));
  for (const wall of boundaries(seeds)) {
    const [x, y] = wall;
    let best = groups[0], distance = Infinity;
    for (const group of groups) {
      const d = (group.x - x) ** 2 + (group.y - y) ** 2;
      if (d < distance) {
        distance = d;
        best = group;
      }
    }
    best.walls.push(wall);
  }
  return { cells, film: film.detach(), groups };
}

// Clip each power bisector against the other sites once. This skeleton
// carries the gluten across the field even when the gas cells are small.
function boundaries(seeds: number[][]) {
  const walls: Float32Array[] = [];
  for (let i = 0; i < seeds.length; i++) {
    const [x, y, w] = seeds[i];
    for (let j = i + 1; j < seeds.length; j++) {
      const [u, v, weight] = seeds[j];
      const d = hypot(u - x, v - y);
      if (d > 220) continue;
      const nx = (u - x) / d, ny = (v - y) / d;
      const mid = (d * d + w - weight) / (2 * d);
      const a = x + nx * mid, b = y + ny * mid;
      let lo = -100, hi = 100;
      for (let k = 0; k < seeds.length; k++) {
        if (k === i || k === j) continue;
        const [sx, sy, sw] = seeds[k];
        const delta = (sx - a) ** 2 + (sy - b) ** 2 - sw - mid * mid + w;
        const slope = 2 * (nx * (sy - y) - ny * (sx - x));
        if (slope > 0) hi = min(hi, delta / slope);
        else if (slope < 0) lo = max(lo, delta / slope);
        else if (delta < 0) hi = -100;
      }
      if (hi - lo > 14) walls.push(new Float32Array([a, b, nx, ny, lo, hi, walls.length]));
    }
  }
  return walls;
}

// Bundles of gently bowed strands. Ends overlap at thick junctions and
// the interior fill hides any fibres overtaken by the expanding gas.
function weave(path: SkPathBuilder, walls: Float32Array[], pressure: number) {
  for (const wall of walls) {
    const [x, y, nx, ny, lo, hi, i] = wall;
    const width = 5 + 12 * (1 - pressure);
    for (let j = 0; j < 7; j++) {
      const phase = i * 78.3 + j * 37.17 + 0.27 * sin(j * 13 + i * 5);
      const off = width * ((j - 3) / 3 + 0.29 * sin(phase * 7));
      const start = lo - 14 + 22 * sin(phase * 7);
      const end = hi + 14 + 22 * cos(phase * 11);
      const a = off * 1.36 + 16 * sin(phase * 3);
      const b = off * 1.22 + 13 * cos(phase * 2);
      const bow = off * 0.8 + 12 * sin(i * 13) - 7 * cos(phase * 3);
      const center = (lo + hi) * 0.5 + 16 * sin(phase * 4);
      strand(path, x - ny * start + nx * a, y + nx * start + ny * a,
        x - ny * center + nx * bow, y + nx * center + ny * bow,
        x - ny * end + nx * b, y + nx * end + ny * b, 0.51 + 1.26 * sin(phase * 8) ** 4);
    }
  }
}

type Lattice = ReturnType<typeof partition>;

// Quadratic spline through edge midpoints. A whole cell and a lobe of
// a merged cell share the same outer arc, including its end tangents.
function arc(path: SkPathBuilder, p: Float32Array, start: boolean) {
  const x = (p[2] + p[4]) / 2, y = (p[3] + p[5]) / 2;
  if (start) path.moveTo(x, y);
  else path.quadTo(p[2], p[3], x, y);
  for (let j = 4; j < p.length - 2; j += 2) {
    path.quadTo(p[j], p[j + 1], (p[j] + p[j + 2]) / 2, (p[j + 1] + p[j + 3]) / 2);
  }
}

function closeCell(path: SkPathBuilder, p: Float32Array) {
  const end = p.length - 2;
  path.quadTo(p[end], p[end + 1], (p[end] + p[0]) / 2, (p[end + 1] + p[1]) / 2);
  path.quadTo(p[0], p[1], (p[0] + p[2]) / 2, (p[1] + p[3]) / 2);
  path.quadTo(p[2], p[3], (p[2] + p[4]) / 2, (p[3] + p[5]) / 2);
  path.close();
}

// Tapered strands along the local tangent. Varying the offset on the
// return curve gives a highlight a sharp tip without another stroke.
function strand(path: SkPathBuilder, x: number, y: number, u: number, v: number,
  a: number, b: number, width: number) {
  const d = max(1, hypot(a - x, b - y));
  path.moveTo(x, y);
  path.quadTo(u, v, a, b);
  path.quadTo(u + (b - y) * width / d, v - (a - x) * width / d, x, y);
  path.close();
}

// Gas crowds the matrix into thin walls, then damaged walls can rupture
// (TODO verify against references). Only layout steps create paths.
// All timing constants are art choices. No elapsed-time latch on a tear.
export function inflate(field: Lattice, st: DoughState) {
  const lattice = field.cells;

  // Retention falls late. Show the opening of the matrix as well as
  // retained gas so the field doesn't revert to its early appearance.
  const damage = st.glutenDamage * (1 - st.wallIntegrity);
  const pressure = smooth(Math.sqrt(st.gasVolume) * 0.88 + 0.66 * damage);
  const age = min(st.fermentation, damage * 1.26);
  const contours = lattice.map(({ x, y, radii, angle }, i) => {
    const p = new Float32Array(N * 2);
    const spread = sin(i * 47.3);
    const base = 16 + 2.4 * spread;
    const scale = pressure * (0.975 + 0.025 * spread);
    for (let k = 0; k < N; k++) {
      const r = base + (radii[k] - base) * scale;
      p[2 * k] = x + r * cos(angle + k * turn);
      p[2 * k + 1] = y + r * sin(angle + k * turn);
    }
    // Soften clipped corners within the convex cell. A weighted average
    // stays on the gas side of every supporting plane.
    const rounded = new Float32Array(p.length);
    for (let j = 0; j < p.length; j++) {
      const a = j + p.length;
      rounded[j] = 0.38 * p[j] + 0.24 * (p[(a - 2) % p.length] + p[(j + 2) % p.length])
        + 0.07 * (p[(a - 4) % p.length] + p[(j + 4) % p.length]);
    }
    return rounded;
  });

  const groups = field.groups.map(group => {
    const cells = Skia.PathBuilder.Make();
    const fibres = Skia.PathBuilder.Make(), light = Skia.PathBuilder.Make();
    weave(fibres, group.walls, pressure);
    for (const i of group.indices) {
      const { x, y, angle, mate, start } = lattice[i], p = contours[i];
      const tear = (age - start) / 0.06;
      const pull = smooth(tear * 2), open = smooth(tear * 2 - 1);
      if (pull > 0) {
        const other = lattice[mate];
        const nx = cos(angle), ny = sin(angle);
        const d = hypot(x - other.x, y - other.y);
        const mid = (d * d + (sites[i][2] ?? 0) - (sites[mate][2] ?? 0)) / (2 * d);
        const u = x + nx * mid, v = y + ny * mid;
        // Bring the centres of the opposing edges into contact. Then pull
        // the two tips apart along the bisector, opening one shared throat.
        const gap = open * min(31, d * 0.263);
        // Bend the shoulders out too, keeping the curve monotone all the
        // way into the throat as the two ends draw back.
        for (let sign = -1; sign <= 1; sign += 2) {
          const j = 2 * ((N + sign * 2) % N);
          p[j] += (u - ny * sign * (gap + 2) - nx * 15 - p[j]) * open;
          p[j + 1] += (v + nx * sign * (gap + 2) - ny * 15 - p[j + 1]) * open;
          const shoulder = j + 2 * sign;
          p[shoulder] += (u - ny * sign * (gap + 7) - nx * 25 - p[shoulder]) * open * 0.78;
          p[shoulder + 1] += (v + nx * sign * (gap + 7) - ny * 25 - p[shoulder + 1]) * open * 0.78;
        }
        for (let k = -1; k <= 1; k++) {
          const j = 2 * ((k + N) % N);
          p[j] += (u - ny * k * gap - p[j]) * pull;
          p[j + 1] += (v + nx * k * gap - p[j + 1]) * pull;
        }
        if (open > 0 && mate < i) {
          for (let side = -1; side <= 1; side += 2) {
            for (let f = 0; f < 6; f++) {
              const t = side * (gap + 15 + f * 1.4);
              const rootX = u - ny * t + nx * (f - 2.5) * 2;
              const rootY = v + nx * t + ny * (f - 2.5) * 2;
              const curl = (1 + 7 * sin(f * 23 + i)) * open;
              strand(fibres, rootX, rootY, rootX + ny * side * 16 + nx * curl, rootY - nx * side * 16 + ny * curl,
                u - ny * side * (gap + curl) + nx * curl, v + nx * side * (gap + curl) + ny * curl, 2.3 * open);
            }
          }
        }
      }

      // Raking light on one shoulder, with shorter secondary reflections.
      for (let k = 0; k < N; k++) {
        if (mate >= 0 && (k < 3 || k > N - 3)) continue;
        const j = k * 2, before = (j + 2 * N - 2) % (2 * N), after = (j + 2) % (2 * N);
        const theta = angle + k * turn;
        const intensity = cos(theta + 2.12 + 0.27 * sin(i * 7));
        const dx = cos(theta), dy = sin(theta);
        if (intensity > 0.92 || intensity < -0.97) {
          const sweep = intensity > 0 ? 1 : 0.55;
          const l = p[before], m = p[before + 1], r = p[after], s = p[after + 1];
          strand(light, l - dx, m - dy, p[j] * 1.5 - (l + r) * 0.25 - 3 * dx,
            p[j + 1] * 1.5 - (m + s) * 0.25 - 3 * dy, r - dx, s - dy, -1.65 * sweep);
        }
      }
      if (open === 0) {
        arc(cells, p, true);
        closeCell(cells, p);
      } else if (mate < i) {
        const q = contours[mate];
        arc(cells, p, true);
        arc(cells, q, false);
        cells.quadTo(p[2], p[3], (p[2] + p[4]) / 2, (p[3] + p[5]) / 2);
        cells.close();
      }
    }
    return {
      x: group.pivotX, y: group.pivotY, axis: group.axis,
      delay: 0.007 * group.y + 0.008 * group.x, motion: new Float32Array(4),
      cells: cells.detach(), light: light.detach(), fibres: fibres.detach(),
    };
  });
  // Visual timing only. The same pressure that inflates the contours
  // drives the wave, easing back as the last walls give way.
  const slack = smooth((damage - 0.58) / 0.22);
  const amplitude = (0.007 + 0.047 * pressure * (0.9 + 0.1 * st.glutenStrength)) * (1 - 0.16 * slack);
  const rate = 1.24 - 0.25 * slack;
  return { film: field.film, groups, pressure, amplitude, rate };
}
