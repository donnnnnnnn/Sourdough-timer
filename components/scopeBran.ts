// One cropped wheat coat in specimen coordinates. All geometry, including
// the torn seam and the fan of gluten, is immutable for the life of a bake.
import { bakeCoat } from './scopeBake';
import { PaintStyle, type SkCanvas, Skia, TileMode, vec, type SkPathBuilder } from '@shopify/react-native-skia';

const { sin, exp, min, max } = Math;

export function makeBran(rand: () => number, scale: number) {
  const offset = 14 * rand() - 7, phase = rand() * 1.2;
  const slope = 0.47 + 0.14 * rand();
  // The same boundary drives placement, contact and the foreground clip.
  const edge = (y: number) => (y - 370) * slope + offset + 7 * sin(y / 38 + phase) + 15 * exp(-((y - 650) ** 2) / 3600);
  // The leading corner is intact. The tear starts further down the same
  // sheet, so exposing more of it reveals chambers without a cross-fade.
  const torn = (y: number) => min(1, max(0, (y - 662) / 34));
  const seam = (y: number) => torn(y) * (28 + 14 * sin(y / 51 + phase) + 7 * sin(y / 17) + 3 * sin(y / 6));
  const layers: { path: ReturnType<SkPathBuilder['detach']>; shader: ReturnType<typeof gradient>; width: number }[] = [];
  function gradient(colors: number[], alpha: number) {
    return Skia.Shader.MakeLinearGradient(vec(15, 765), vec(190, 665),
      colors.map(c => new Float32Array([(c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255, alpha])),
      colors.map((_, i) => i / (colors.length - 1)), TileMode.Clamp);
  }
  function layer(p: SkPathBuilder, colors: number[], alpha: number, width = 0) {
    const path = p.detach();
    layers.push({ path, shader: gradient(colors, alpha), width });
    return path;
  }
  function trace(p: SkPathBuilder, shift: (y: number) => number, start = 280, end = 960) {
    p.moveTo(edge(start) - shift(start), start);
    for (let y = start + 5; y < end; y += 10) {
      p.quadTo(edge(y) - shift(y), y, edge(y + 5) - shift(y + 5), y + 5);
    }
  }
  function sheet(shift: (y: number) => number) {
    const p = Skia.PathBuilder.Make();
    trace(p, shift);
    p.lineTo(-200, 960); p.lineTo(-200, 280); p.close();
    return p;
  }
  const body = layer(sheet(() => 0), [0x31110a, 0x73300f, 0x351407, 0x682709, 0x421205], 0.89);
  const gold = [0x753012, 0xff9229, 0xffce67, 0xe97420, 0xffdb84];
  const walls = Skia.PathBuilder.Make(), cores = Skia.PathBuilder.Make(), dust = Skia.PathBuilder.Make();
  trace(walls, () => 1, 660);
  // Offset the two rows. Each bowed cross-wall has its own thickness.
  for (let row = 0; row < 2; row++) {
    const d = row * 25;
    if (row) trace(walls, y => d + 3 * sin(y / 25), 660);
    for (let y = 663 + 14 * row; y < 940;) {
      const h = 19 + rand() * 23, w = 0.6 + 2.1 * rand();
      const x = edge(y) - d - (row ? 3 * sin(y / 25) : 1);
      const v = y + 4 + 13 * rand(), u = edge(v) - d - 25 - 3 * sin(v / 25);
      walls.moveTo(x, y); walls.quadTo(x - 13, y + 2, u, v);
      cores.moveTo(x, y); cores.quadTo(x - 13, y + 2 - w, u, v);
      cores.quadTo(x - 13, y + 2 + w, x, y);
      for (let j = 0; j < 30; j++) {
        const b = y + rand() * h, a = edge(b) - d - 3 - 21 * rand(), r = 0.35 + rand() ** 3 * 1.35;
        dust.moveTo(a - r, b); dust.quadTo(a, b - 2 * r, a + r, b);
        dust.quadTo(a, b + 1.6 * r, a - r, b);
      }
      y += h;
    }
  }
  const chambersStart = layers.length;
  layer(dust, gold, 0.53);
  const grid = layer(walls, gold, 0.19, 8);
  layers.push({ path: grid, shader: gradient(gold, 0.82), width: 2.15 });
  layer(cores, [0xff8922, 0xffebaa], 0.64);
  const chambersEnd = layers.length;
  // Overlapping translucent pericarp. Contrast fades across the far side.
  layer(sheet(seam), [0x140907, 0x401906, 0x210904, 0x511905], 0.93);
  layer(sheet(y => seam(y) + 9 + 5 * sin(y / 14)), [0x190907, 0x290c05], 0.47);
  const bands = Skia.PathBuilder.Make(), sheen = Skia.PathBuilder.Make();
  for (let i = 0; i < 36; i++) {
    const d = 3 + 4.25 * i + rand() * 2, a = rand() * 6;
    const x = (y: number) => edge(y) - max(seam(y) + 1, d + 16 * (1 + Math.tanh((y - 625 - i) / 70)) + 3 * sin(y / 52) + 2 * sin(y / 21 + a));
    for (let y = 340 + rand() * 45; y < 940;) {
      const end = min(960, y + 52 + 145 * rand()), w = 0.45 + 2.9 * rand() ** 3;
      const p = rand() < 0.29 ? sheen : bands;
      const n = Math.ceil((end - y) / 5);
      p.moveTo(x(y), y);
      for (let j = 1; j <= n; j++) {
        const v = y + (end - y) * j / n;
        p.lineTo(x(v), v);
      }
      for (let j = n - 1; j >= 0; j--) {
        const v = y + (end - y) * j / n;
        p.lineTo(x(v) - w * sin(Math.PI * j / n) ** 0.45, v);
      }
      p.close(); y = end + rand() * 5;
    }
  }
  layer(bands, [0x462010, 0x894318, 0xd96c1b, 0xffc15b], 0.53);
  layer(sheen, [0x381407, 0x803818, 0xff9a32, 0xffdc79], 0.58);
  const peel = Skia.PathBuilder.Make();
  trace(peel, seam);
  layer(peel, gold, 0.78, 1.45);
  const fan = Skia.PathBuilder.Make();
  for (let j = 0; j < 7; j++) {
    trace(fan, y => -1.9 - j * (0.17 + (1 - exp(-((y - 650) ** 2) / 2500)) *
      (1.8 + 1.4 * sin(y / 28 + j / 5))) - sin(y / 14 + j) * 0.45, 365 + j * 10, 945 - j * 20);
  }
  const wrap = layer(fan, [0xbb4610, 0xffad3a, 0xffdf89], 0.47, 0.83);
  function drawLayers(c: SkCanvas, bottom = Infinity) {
    for (let i = 0; i < layers.length; i++) {
      if (bottom < 650 && i >= chambersStart && i < chambersEnd) continue;
      const layer = layers[i];
      pen.setShader(layer.shader);
      pen.setStyle(layer.width ? PaintStyle.Stroke : PaintStyle.Fill);
      pen.setStrokeWidth(layer.width);
      c.drawPath(layer.path, pen);
    }
  }
  const pen = Skia.Paint();
  pen.setAntiAlias(true);
  const mask = bakeCoat(scale, drawLayers);
  return { body, edge, wrap, mask, drawLayers };
}
export type Bran = ReturnType<typeof makeBran>;
