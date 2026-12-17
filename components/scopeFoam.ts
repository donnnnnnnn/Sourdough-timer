// Darkfield foam, in the same 390 × 844 design space as the specimens.
// Mixing traps air, then dissolved CO₂ inflates existing cells (TODO verify against references).
// Artistic compression: real cells span tens to hundreds of µm (TODO verify against references).
// Here most inflated cells span 60–140 pt with roughly 8–40 pt of matrix between them.
import { Skia, type SkPathBuilder } from '@shopify/react-native-skia';
import type { ScopeMood } from './scopeScene';
import type { DoughState } from '../model/doughState';

const { cos, sin, min, max, hypot, PI } = Math;
const N = 24;
const turn = 2 * PI / N;

// Art-directed jitter, including a collar of sites beyond the eyepiece.
// Third coordinate is the extra squared radius in the power diagram.
const anchors = [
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
const pairs = [[5, 9, 0.67], [14, 17, 0.76], [21, 24, 0.815], [10, 13, 0.925]];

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
  rods: { pose: Float32Array; halfLength: number }[], settings: { sizeSpread: boolean; walls: boolean },
  rand: () => number, variation: number) {
  const offset = () => variation * (rand() - 0.5);
  const sites = anchors.map(([x, y, w]) => [x + offset(), y + offset(), w ?? 0]);
  const seams = pairs.map(row => row.slice());
  if (variation) {
    if (rand() < 0.5) seams[1] = [17, 20, pairs[1][2]];
    // Swap endpoints only, retaining the four ordered onset windows.
    for (let i = seams.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      for (let k = 0; k < 2; k++) [seams[i][k], seams[j][k]] = [seams[j][k], seams[i][k]];
    }
    // ±0.017 model time is under 4% of plan (art choice).
    for (const seam of seams) seam[2] += 0.034 * (rand() - 0.5);
  }
  const tunnels = [variation && rand() < 0.5 ? 9 : 5,
    variation && rand() < 0.5 ? 18 : 12, variation && rand() < 0.5 ? 24 : 21];
  const dense = variation && rand() < 0.5 ? [4, 8, 11, 15, 19] : [8, 11, 16, 18, 19];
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
  function makeCell([x, y]: number[], i: number, seams: number[][]) {
    const seam = seams.find(([a, b]) => a === i || b === i);
    const mate = seam ? (seam[0] === i ? seam[1] : seam[0]) : -1;
    const angle = seam ? Math.atan2(seeds[mate][1] - y, seeds[mate][0] - x) : i * 0.71;
    const radii = sample(planes(x, y, i, seeds, obstacles), angle);
    const mean = radii.reduce((sum, r) => sum + r, 0) / N;
    // Audit row 5. Keep narrow contacts only along shared edges. Elsewhere the
    // thicker matrix holds back the rim. Reserve this same footprint
    // when seeding the crowd, so it can occupy the extra wall space.
    const room = new Float32Array(N).fill(1);
    if (settings.walls) {
      for (let k = 0; k < N; k++) {
        const theta = angle + k * turn, dx = cos(theta), dy = sin(theta);
        let contact = 0;
        for (const [u, v] of seeds) {
          const along = (u - x) * dx + (v - y) * dy;
          const offset = Math.abs((u - x) * dy - (v - y) * dx);
          if (along > 0 && offset < 24) {
            contact = max(contact, smooth(1 - offset / 24) * smooth((2 * radii[k] + 25 - along) / 14));
          }
        }
        room[k] = 1 - 0.083 * (1 - contact);
      }
    }
    // Audit row 2. Widen the spread by holding the smallest cells back.
    const lag = settings.sizeSpread ? 0.78 * smooth((52 - mean) / 10) : 0;
    const tunnel = tunnels.includes(i);
    const axis = (i === 5 || i === 9 ? 129 : i === 12 ? 38 : i === 18 ? 147 : 14) * PI / 180;
    return { x, y, angle, radii, room, lag, mate, tunnel, axis, dense: dense.includes(i),
      first: seam === seams[0], extra: !!seam && seams.indexOf(seam) >= pairs.length,
      start: seam?.[2] ?? 2 };
  }
  const cells = seeds.map((site, i) => makeCell(site, i, seams));
  // The whole path sweep is expensive on device. Preflight its invariants
  // before making any paths: positive radial clearance even at the 15 pt
  // starting radius, and unobstructed shoulders for every reversible tear.
  if (variation) {
    if (cells.some(c => !c.radii.every(r => r >= 23))) return null;
    // Check the discrete topology both ways without building 401 sets of
    // SkPaths. CanvasKit also compares every path command offline.
    let previous = 0;
    for (let step = 0; step <= 400; step++) {
      const age = min(step, 400 - step) / 200;
      let merges = 0;
      for (const [i, j, start] of seams) {
        if (cells[i].mate !== j || cells[j].mate !== i) return null;
        if (opening(age, start) > 0) merges++;
      }
      const change = step <= 200 ? merges - previous : previous - merges;
      if (change < 0 || change > 1 || (step === 200 && merges !== seams.length)) return null;
      previous = merges;
    }
    for (const [i, j] of seams) {
      const a = cells[i], b = cells[j];
      const d = hypot(a.x - b.x, a.y - b.y);
      const mid = (d * d + seeds[i][2] - seeds[j][2]) / (2 * d);
      const nx = cos(a.angle), ny = sin(a.angle);
      for (const [x, y, major, minor, angle] of obstacles) {
        const dx = x - a.x, dy = y - a.y;
        const u = dx * nx + dy * ny - mid, v = dy * nx - dx * ny;
        const du = max(0, Math.abs(u) - 25), dv = max(0, Math.abs(v) - (i === 5 || i === 17 ? 25 : 38));
        if (hypot(du, dv) > major) continue;
        const projection = (du * Math.sign(u) * cos(angle - a.angle)
          + dv * Math.sign(v) * sin(angle - a.angle)) / max(1, hypot(du, dv));
        if (du * du + dv * dv < minor ** 2 + (major ** 2 - minor ** 2) * projection ** 2) return null;
      }
    }
  }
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
  const base = { cells, film: film.detach(), groups };
  function weaken(merges: number) {
    // Narrow extra tears within existing patches, staggered between
    // the seeded onset windows (art choice). Resample along each new axis.
    const extended = seams.concat([[16, 18, 0.865], [23, 26, 0.72]].slice(0, merges - pairs.length));
    const revised = cells.slice();
    for (const [a, b] of extended.slice(pairs.length)) {
      for (const i of [a, b]) revised[i] = makeCell(seeds[i], i, extended);
    }
    return { ...base, cells: revised };
  }
  return { ...base, weaken };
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
function weave(path: SkPathBuilder, walls: Float32Array[], pressure: number, fatigue: number,
  thick: boolean, mood: ScopeMood) {
  // Taut bundles follow the finished contours below.
  const strands = mood.tension > 0 ? 0 : Math.round(7 + 3 * mood.strengthDelta + 1.5 * mood.tension);
  if (!strands) return;
  const fray = max(0, -mood.strengthDelta);
  const splay = max(0.24, min(1.35, 1 - 0.86 * mood.tension));
  for (const wall of walls) {
    const [x, y, nx, ny, lo, hi, i] = wall;
    const width = (thick ? 13 : 5) + 12 * (1 - pressure) + 5 * fatigue;
    const mid = (lo + hi) / 2;
    for (let j = 0; j < strands; j++) {
      const phase = i * 78.3 + j * 37.17 + 0.27 * sin(j * 13 + i * 5);
      const off = width * ((2 * j - strands + 1) / (strands - 1) + 0.29 * sin(phase * 7));
      const start = lo + fray * (mid - lo) * 0.44 - 14 + 22 * sin(phase * 7);
      const end = hi - fray * (hi - mid) * 0.44 + 14 + 22 * cos(phase * 11);
      const a = off * 1.36 + splay * (11 + 10 * fatigue) * sin(phase * 3);
      const b = off * 1.22 + splay * (9 + 12 * fatigue) * cos(phase * 2);
      const bow = off * 0.8 + splay * 16 * sin(i * 13) - splay * (10 + 32 * fatigue) * cos(phase * 3);
      const center = (lo + hi) * 0.5 + 16 * sin(phase * 4);
      strand(path, x - ny * start + nx * a, y + nx * start + ny * a,
        x - ny * center + nx * bow, y + nx * center + ny * bow,
        x - ny * end + nx * b, y + nx * end + ny * b, 0.72 + 1.58 * sin(phase * 8) ** 4,
        fatigue * min(46, (end - start) * 0.48) * sin(phase * 9));
    }
  }
}

type Lattice = Omit<NonNullable<ReturnType<typeof partition>>, 'weaken'>;

// Keep background colonies registered through every scrub step. Bound
// each cell by its full radial samples, plus the widest possible tear.
// The rounded splines stay inside these supporting planes. Project the
// stretch onto each normal and allow an extra sin(6°) for axis sway.
function clearance(field: Lattice) {
  const axes = Array.from({ length: N }, (_, i) => [cos(i * turn), sin(i * turn)]);
  const limits = field.cells.map(({ x, y, angle, radii, room, lag, mate }, i) => {
    const group = field.groups.find(g => g.indices.includes(i))!;
    const ux = cos(group.axis * PI / 180), uy = sin(group.axis * PI / 180);
    const extent = new Float32Array(N);
    function include(dx: number, dy: number) {
      const px = x + dx - group.pivotX, py = y + dy - group.pivotY;
      const along = 0.76 * (px * ux + py * uy);
      const mx = 0.24 * px + along * ux, my = 0.24 * py + along * uy;
      const sway = 0.081 * hypot(px, py);
      for (let k = 0; k < N; k++) {
        const motion = 0.054 * (Math.abs(mx * axes[k][0] + my * axes[k][1]) + sway);
        extent[k] = max(extent[k], dx * axes[k][0] + dy * axes[k][1] + motion);
      }
    }
    // Before t = 0.38 smaller sites are still tight. Allow full
    // expansion from the start for the three early tunnels.
    const scale = field.cells[i].tunnel ? 1 : 1 - 0.38 * lag;
    for (let k = 0; k < N; k++) {
      const r = 15 + (radii[k] - 15) * room[k] * scale;
      include(r * cos(angle + k * turn), r * sin(angle + k * turn));
    }
    if (mate >= 0) {
      const other = field.cells[mate], d = hypot(x - other.x, y - other.y);
      const mid = (d * d + (anchors[i][2] ?? 0) - (anchors[mate][2] ?? 0)) / (2 * d);
      const nx = cos(angle), ny = sin(angle);
      for (const side of [-1, 1]) {
        for (const offset of [0, 25]) {
          include((mid - offset) * nx - side * 38 * ny, (mid - offset) * ny + side * 38 * nx);
        }
      }
    }
    return { x, y, extent };
  });
  return (x: number, y: number, dx: number, dy: number) => {
    for (let i = 0; i < limits.length; i++) {
      const cell = limits[i], u = x - cell.x, v = y - cell.y;
      if (u * u + v * v > 130 * 130) continue;
      // Both chain tips must clear the same plane, with room for the
      // rounded caps, a slight flex and the whole layer's drift.
      let clear = false;
      for (let k = 0; k < N; k++) {
        const a = axes[k][0], b = axes[k][1];
        if (u * a + v * b > cell.extent[k] + Math.abs(dx * a + dy * b) + 4.5) {
          clear = true;
          break;
        }
      }
      if (!clear) return false;
    }
    return true;
  };
}

// Audit rows 10–12. Compress depth and shorten distant rods so the
// individual foreground chains and the yeast remain legible. Seed once,
// then reveal whole cohorts continuously as activity and acidity rise.
export function colonies(field: Lattice, yeast: Float32Array[], grains: Float32Array[],
  dense: boolean, rand: () => number, bacteria: number) {
  const fits = clearance(field);
  const spacing = dense ? 6 : 9, columns = Math.ceil(390 / spacing);
  const occupied = new Uint8Array(columns * Math.ceil(844 / spacing));
  // Spread the chains along the walls. Reserve the tips as well as
  // the centre, allowing more overlap on the deeper, crowded plane.
  function slotAt(x: number, y: number) {
    return Math.floor(y / spacing) * columns + Math.floor(x / spacing);
  }
  // Keep bright chains clear of gold cell bodies and their buds.
  const gold = yeast.map(p => [p[0], p[1], p[2] * 0.92]);
  for (let i = 0; i < 4; i++) {
    const [x, y, r, , deg] = yeast[i], a = deg * PI / 180;
    gold.push([x + 1.5 * r * cos(a), y + 1.5 * r * sin(a), 0.66 * r]);
  }
  // Keep the accepted chains stable as the coat slides. Fill vacancies
  // from a deterministic reserve sampled after all four original layers.
  function sample(layer: number, goal: number) {
    const chains: number[][] = [];
    let count = 0;
    for (let attempt = 0; count < goal && attempt < 50000; attempt++) {
      const x = 12 + 366 * rand(), y = 12 + 820 * rand();
      const slot = slotAt(x, y);
      if (occupied[slot]) continue;
      const n = rand() < 0.26 ? 3 : 2;
      const angle = PI * rand(), dx = cos(angle), dy = sin(angle);
      const pitch = (layer === 1 ? 16 : 13) + 5 * rand() - (dense ? 3 : 0);
      const reach = (n * pitch - 6) * 0.5;
      if (Math.abs(x - 195) + Math.abs(dx) * reach > 190 ||
          Math.abs(y - 422) + Math.abs(dy) * reach > 417 ||
          !fits(x, y, dx * reach, dy * reach)) continue;
      const first = slotAt(x - reach * dx, y - reach * dy);
      const last = slotAt(x + reach * dx, y + reach * dy);
      if (occupied[first] || occupied[last]) continue;
      if (gold.some(([u, v, radius]) => {
        const t = max(-reach, min(reach, (u - x) * dx + (v - y) * dy));
        return (x + t * dx - u) ** 2 + (y + t * dy - v) ** 2 < radius ** 2;
      })) continue;
      // A few distant chains can show through translucent starch. Keep
      // the bulk of them on the narrow walls between the lenses.
      if (attempt < 5000 && grains.some(p => p[2] > 25 &&
        (x - p[0]) ** 2 + (y - p[1]) ** 2 < (p[2] * 0.94) ** 2) && rand() < 0.88) continue;
      occupied[first] = occupied[slot] = occupied[last] = 1;
      const chain = [x, y, reach];
      for (let j = 0; j < n; j++) {
        const a = pitch * j - reach, b = a + pitch - 6, flex = rand() - 0.5;
        chain.push(x + a * dx - flex * dy, y + a * dy + flex * dx,
          x + b * dx + flex * dy, y + b * dy - flex * dx);
      }
      chains.push(chain);
      count += n;
    }
    return chains;
  }
  return (dense ? [620, 260, 235, 669] : [134, 92, 116, 205]).map((target, layer) => {
    const goal = max(Math.round(target * bacteria), !dense && layer < 2 ? [127, 89][layer] : 0);
    const chains = sample(layer, goal);
    let extended = false;
    function draw(edge?: (y: number) => number) {
      if (edge && !extended) {
        chains.push(...sample(layer, goal * 0.55));
        extended = true;
      }
      const path = Skia.PathBuilder.Make();
      let count = 0;
      for (const chain of chains) {
        if (edge && chain[0] < edge(chain[1]) + 5 + 1.7 * chain[2]) continue;
        for (let i = 3; i < chain.length; i += 4) {
          path.moveTo(chain[i], chain[i + 1]);
          path.lineTo(chain[i + 2], chain[i + 3]);
          count++;
        }
        if (count >= goal) break;
      }
      return { path: path.detach(), count, width: (layer === 1 ? 4.4 : 3.6) - (dense ? 0.55 : 0) };
    }
    return { ...draw(), draw };
  });
}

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
  a: number, b: number, width: number, wave = 0) {
  const d = max(1, hypot(a - x, b - y));
  path.moveTo(x, y);
  if (wave === 0) {
    path.quadTo(u, v, a, b);
    path.quadTo(u + (b - y) * width / d, v - (a - x) * width / d, x, y);
  } else {
    // Elevate the taut quadratic to a cubic. Opposite offsets on the
    // two controls put a loose S bend in both edges of the same fibre.
    const nx = (b - y) / d, ny = (x - a) / d;
    const x1 = (x + 2 * u) / 3 + wave * nx, y1 = (y + 2 * v) / 3 + wave * ny;
    const x2 = (a + 2 * u) / 3 - wave * nx, y2 = (b + 2 * v) / 3 - wave * ny;
    const dx = nx * width * 2 / 3, dy = ny * width * 2 / 3;
    path.cubicTo(x1, y1, x2, y2, a, b);
    path.cubicTo(x2 + dx, y2 + dy, x1 + dx, y1 + dy, x, y);
  }
  path.close();
}

// Offset the same quadratic control polygon as arc(), including the
// shoulders of an open seam. Stagger the tapered ends so adjacent fibres
// overlap along the wall. All distances and optical weights are art choices.
function bindRim(path: SkPathBuilder, p: Float32Array, i: number, mood: ScopeMood,
  fatigue: number, thick: boolean, open: boolean) {
  const count = Math.round(3 + 2 * mood.tension + mood.strengthDelta);
  const pitch = (thick ? 3.8 : 3.1) - 0.85 * mood.tension;
  const band = new Float32Array(4 * N);
  for (let lane = 0; lane < count; lane++) {
    const phase = 7 * i + 2.4 * lane;
    const start = open ? 2 : 0;
    const length = open ? N - 3 : N;
    for (let k = 0; k < length; k++) {
      const j = (start + k) % N, prev = 2 * ((j + N - 1) % N), next = 2 * ((j + 1) % N);
      const dx = p[next] - p[prev], dy = p[next + 1] - p[prev + 1];
      const d = max(0.01, hypot(dx, dy));
      const wave = sin(2 * j * turn + phase) + 0.45 * sin(5 * j * turn - phase);
      const offset = 2.4 + lane * pitch + (1.5 - mood.tension + fatigue) * wave;
      const width = (0.65 + 0.95 * mood.tension) * (0.72 + 0.28 * cos(phase + j * turn))
        * sin(open ? PI * k / (length - 1) * 3 : (2 + lane % 3) * j * turn / 2 + phase) ** 2;
      for (let side = 0; side < 2; side++) {
        const r = (offset + side * width) / d;
        const a = 2 * (side ? 2 * length - 1 - k : k);
        band[a] = p[2 * j] + dy * r;
        band[a + 1] = p[2 * j + 1] - dx * r;
      }
    }
    // Opposite windings leave the middle empty. At a torn wall join
    // the two edges at their tapered tips instead of closing the gap.
    const span = (open ? 4 : 2) * length;
    for (let first = 0; first < 4 * length; first += span) {
      const last = first + span - 2;
      path.moveTo((band[last] + band[first]) / 2, (band[last + 1] + band[first + 1]) / 2);
      for (let a = first; a <= last; a += 2) {
        const b = a === last ? first : a + 2;
        path.quadTo(band[a], band[a + 1], (band[a] + band[b]) / 2, (band[a + 1] + band[b + 1]) / 2);
      }
      path.close();
    }
  }
}

function opening(age: number, start: number) {
  return smooth((age - start) / 0.03 - 1);
}

// Gas crowds the matrix into thin walls, then damaged walls can rupture
// (TODO verify against references). Only layout steps create paths.
// All timing constants are art choices. No elapsed-time latch on a tear.
export function inflate(field: Lattice, st: DoughState, settings: { sizeSpread: boolean; walls: boolean }, mood: ScopeMood, bran?: { edge: (y: number) => number; dy: number }) {
  const lattice = field.cells;
  const t = st.fermentation;
  const damage = st.glutenDamage * (1 - st.wallIntegrity);
  // Saturate at the reserved wall envelope (art choice). Additional gas
  // after peak cannot expand through the other specimens.
  const pressure = min(1, mood.inflation);
  const settle = 1 - 0.05 * mood.settle; // (art choice)
  const age = min(t, damage * 1.26);
  // Planned 70–85% opens the tight crumb. Let damage soften the light
  // and fibres before it can tear a seam (115% plan is only t ≈ 0.63).
  const ripe = smooth((t - 0.38) / 0.11);
  const tired = smooth((t - 0.56) / 0.14) * smooth(damage / 0.11);
  const spent = smooth((age - 0.71) / 0.29);
  const fatigue = 0.79 * tired + 0.21 * spent;
  // Spacing already enlarges the early pockets. Reserve extra local
  // expansion for the opening crumb so the tunnel waists survive (art choice).
  const size = min(1, mood.size) + max(0, mood.size - 1) * ripe;
  const contours = lattice.map(({ x, y, radii, room, lag, angle, mate }, i) => {
    const p = new Float32Array(N * 2);
    const spread = sin(i * 47.3);
    const base = 13 + 2 * spread;
    // Cut-loaf licence: fool’s crumb holes mostly open in the oven
    // (TODO verify against references). Stretch three existing sites
    // along their free diagonals, then let the short axes catch up.
    const { tunnel, axis, dense } = lattice[i];
    // Folds distribute gas (TODO verify against references). Keep a
    // residual waist through peak in unfolded dough (art choice).
    const tight = 0.073 * smooth(t / 0.15) + pressure * 0.081;
    const long = (i === 12 ? 0.82 : 1) * (0.77 * smooth(t / 0.14) + 0.23 * smooth(t / 0.39));
    const early = tunnel ? tight + (long - tight) * mood.tunnelShrink : tight;
    const peak = pressure * (0.965 + 0.035 * spread);
    // Two islands slump first, left of the central mother and below
    // her on the right. Spread the loss across the field by 160%.
    // Delay the local slump for strong flour, but keep the final
    // collapse independent of strength (art choice).
    const hold = 1 - max(0, mood.strengthDelta) * (1 - tired);
    const loss = mate < 0 ? (dense ? 0.30 : 0.025) * tired * hold * (1 - spent)
      + spent * (0.54 + 0.21 * sin(i * 9.3)) : 0;
    const scale = (early + (peak - early) * ripe) * (1 - t * lag) * (1 - loss);
    // Round towards the inscribed circle or scallop the shoulders.
    // Keep the early tunnel axes and late collapse legible (art choice).
    const shape = ripe * (1 - spent);
    const round = max(0, -mood.irregularity) * shape;
    const radius = round ? radii.reduce((a, b) => min(a, b)) : 0;
    const sag = max(0, -mood.strengthDelta) * tired * (1 - spent);
    for (let k = 0; k < N; k++) {
      const theta = angle + k * turn;
      const slump = loss * 0.42 * sin(theta) ** 2;
      const irregular = (1 - ripe + spent) * (0.5 + 0.5 * sin(3 * theta + 7 * i));
      const taper = tunnel ? mood.tunnelShrink * (1 - ripe + 0.46 * ripe * (1 - tired)) * smooth(t / 0.16) * sin(theta - axis) ** 2
        * (0.58 + 0.19 * cos(theta - axis)) : 0;
      const nominal = settle * (base + (radii[k] - base) * scale * room[k]) * (1 - slump - 0.13 * irregular - taper);
      // Reserve the same maximum envelope used for colony clearance.
      // Wetter walls undulate more, stronger flour evens the lobes (art choice).
      const envelope = 15 + (radii[k] - 15) * room[k] * (tunnel ? 1 : 1 - 0.38 * lag);
      const ripple = sin(3 * theta + 7 * i) - 0.6 * spread;
      const lobe = max(0.48, min(1.8, 1 + max(0, mood.irregularity) * ripple * shape
        - sag * (0.23 - 0.25 * sin(theta))));
      const roundedRadius = nominal + round * (min(nominal, radius) - nominal);
      const r = min(envelope, roundedRadius * size * lobe);
      p[2 * k] = x + r * cos(angle + k * turn);
      p[2 * k + 1] = y + r * sin(angle + k * turn);
    }
    // Ease the facing shoulder back along its own radius. Leave a
    // narrower film at the fan's waist. Never pull a wall out past its
    // original clearance envelope or change the tear schedule.
    if (bran && x > bran.edge(y) + 12) {
      const edge = bran.edge;
      for (let j = 0; j < p.length; j += 2) {
        const dx = p[j] - x, dy = p[j + 1] - y;
        const gap = 12 - 8 * Math.exp(-(((p[j + 1] - bran.dy - 650) / 42) ** 2));
        if (p[j] > edge(p[j + 1]) + gap) continue;
        let lo = 0, hi = 1;
        for (let k = 0; k < 10; k++) {
          const f = (lo + hi) / 2;
          if (x + f * dx < edge(y + f * dy) + gap) hi = f;
          else lo = f;
        }
        p[j] = x + lo * dx;
        p[j + 1] = y + lo * dy;
      }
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

  // Follow the shifted onset through the steep damage ramp at 120%.
  // The damage allowance for weak seams uses a visual slope (art choice).
  // Fatigue, slump, gas and the model clock still use unshifted age.
  const tearAge = min(t - mood.tearShift, damage * 1.26 - min(0, mood.tearShift) * 9);
  const groups = field.groups.map(group => {
    const cells = Skia.PathBuilder.Make();
    const fibres = Skia.PathBuilder.Make(), light = Skia.PathBuilder.Make();
    // Temperature slack and fold alignment modulate the existing
    // S bends and bundle spread (art choice).
    const comb = mood.alignment + 0.35 * mood.settle;
    const loose = max(0, min(1.7, fatigue + 0.31 + (mood.slack - 1) - 0.31 * comb - 0.24 * mood.tension)); // (art choice)
    weave(fibres, group.walls, pressure * ripe + 0.28 * comb, loose, settings.walls, mood);
    for (const i of group.indices) {
      const { x, y, angle, mate, start } = lattice[i], p = contours[i];
      const tear = (tearAge - start) / 0.06;
      // Stretch the first shared wall to a filament before it breaks.
      const tension = lattice[i].first ? 0.92 * smooth((t - 0.56) / 0.075) : 0;
      const pull = tension + (1 - tension) * smooth(tear * 2), open = opening(tearAge, start);
      if (pull > 0) {
        const other = lattice[mate];
        const nx = cos(angle), ny = sin(angle);
        const d = hypot(x - other.x, y - other.y);
        const mid = (d * d + (anchors[i][2] ?? 0) - (anchors[mate][2] ?? 0)) / (2 * d);
        const u = x + nx * mid, v = y + ny * mid;
        // Bring the centres of the opposing edges into contact. Then pull
        // the two tips apart along the bisector, opening one shared throat.
        const narrow = i === 5 || mate === 5 || i === 20 || mate === 20;
        const gap = open * min(lattice[i].extra ? 8 : narrow ? 18 : 31, d * 0.263); // (art choice)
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

      if (mood.tension > 0) bindRim(fibres, p, i, mood, loose, settings.walls, open > 0);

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
  // All wave and optical response limits below are (art choice).
  // Visual timing only. The same pressure that inflates the contours
  // drives the wave, easing back as the last walls give way.
  // Once stretch reaches the clearance limit, carry extra slack in
  // the wave rate and reflected light instead (art choice).
  const amplitude = min(0.054, min(mood.slack, 1.4) * (0.007 + 0.047 * pressure * (0.68 + 0.32 * ripe) *
    (0.9 + 0.1 * st.glutenStrength)) * (1 - 0.32 * fatigue));
  const rate = max(0.91, min(1.55, 1.24 - 0.29 * fatigue + 0.5 * (mood.slack - 1)));
  const gloss = (0.77 + 0.23 * ripe) * (1 - 0.27 * fatigue) * (1 + 0.32 * (mood.spacing - 1) * (1 - fatigue));
  const filmAlpha = min(1, 1 - (settings.walls ? 0.04 : 0.24) * ripe + 0.14 * fatigue);
  const fibreAlpha = (0.50 + st.glutenStrength * 0.12) * (1 - 0.24 * fatigue) * (1 + 0.32 * mood.alignment + 0.14 * mood.settle);
  // Stroke widths and brightness response (art choice).
  return { film: field.film, groups, pressure, amplitude, rate, gloss, filmAlpha,
    tint: 0.055 * mood.bran, wallWidth: (settings.walls ? 15 : 12) * mood.wallWidth,
    rimWidth: 1.18 * mood.wallWidth, fibreAlpha: max(0.13, min(1, fibreAlpha * (1 + 0.53 * mood.strengthDelta))) };
}
