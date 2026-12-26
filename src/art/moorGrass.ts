import { COLORS } from '../config';
import { createRNG } from '../utils/rng';
import { PALETTE } from './palettes';

/** One dot covers two world pixels. Nine copies cover the full moor. */
export const GRASS_SIZE = 500;

/** Bake the ground once, entirely outside the run's random stream. */
export function moorGrass(): Uint8ClampedArray<ArrayBuffer> {
  const size = GRASS_SIZE;
  const out = new Uint8ClampedArray(size * size * 4);
  const rng = createRNG('moor-grass');
  const { gold, loch, stone, heather, peat } = PALETTE;
  const dot = (x: number, y: number, color: number, a: number) => {
    // A tussock that crosses the edge continues on the opposite side.
    const i = 4 * (((y + size) % size) * size + (x + size) % size);
    out[i] += ((color >> 16) - out[i]) * a;
    out[i + 1] += (((color >> 8) & 255) - out[i + 1]) * a;
    out[i + 2] += ((color & 255) - out[i + 2]) * a;
    out[i + 3] = 255;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) dot(x, y, COLORS.GRASS, 1);
  }
  // Broken bands of cool shadow and sunlit grass. Shorter strokes
  // break up the long ones without a visible boundary at the tile edges.
  for (const r of [50, 15, 4]) {
    for (let i = 0; i < size * size / (r * r); i++) {
      const x = rng.int(0, size - 1);
      const y = rng.int(0, size - 1);
      const light = rng.bool(0.42);
      const color = light ? gold.warm : loch.deep;
      const a = light ? 0.045 : 0.13;
      for (let row = -r; row <= r; row++) {
        const w = Math.round((r - Math.abs(row)) * rng.float(0.7, 1.4));
        const start = x - Math.round(row * 0.6);
        for (let j = -w; j <= w; j++) dot(start + j, y + row, color, a);
      }
    }
  }
  // A patchwork of peat banks, sedge and sheltered pools. The sums of whole
  // waves tile in both directions. Bake the colour once, outside the frame loop.
  const wave = new Float32Array(size);
  for (let i = 0; i < size; i++) wave[i] = Math.sin(i * Math.PI * 2 / size);
  for (let y = 0; y < size; y++) {
    const bend = Math.round(wave[3 * y % size] * 17 + wave[7 * y % size] * 4);
    for (let x = 0; x < size; x++) {
      const bank = wave[(size + x * 2 + y + bend) % size]
        + 0.56 * wave[(size * 3 + x * 3 - y * 3) % size]
        + 0.24 * wave[(x * 8 + y * 5) % size] + 0.12 * wave[(x * 13 + y * 19) % size];
      if (bank < -0.77) dot(x, y, 0x162e38, Math.min(.65, (-.77 - bank) * .73));
      else if (bank < -0.69) dot(x, y, 0x799244, .31);
      else if (bank > .42) dot(x, y, 0x998039, Math.min(.71, (bank - .42) * .67));
    }
  }
  // Heather growing in drifts, with a cooler lee and a lip of sunlight.
  // Low values keep the pickup gems and enemy outlines distinct.
  for (let i = 0; i < 24; i++) {
    const bloom = i % 3 === 0;
    const x = rng.int(0, size - 1);
    const y = rng.int(0, size - 1);
    for (let j = 0; j < 55; j++) {
      const u = x + rng.int(-33, 33);
      const v = y - Math.floor((u - x) / 3) + rng.int(-7, 7);
      const h = rng.int(2, 7);
      dot(u - 1, v, peat.shadow, .52);
      dot(u - 2, v + 1, stone.shadow, .44);
      for (let k = 0; k < h; k++) {
        dot(u, v - k, stone.shadow, 0.39);
        dot(u + 1, v - k, bloom ? heather.dark : peat.mid, 0.42);
      }
      dot(u + 2, v - h, bloom ? heather.bright : gold.warm, 0.46);
      dot(u + 2, v - h + 1, bloom ? heather.mid : gold.aged, 0.4);
    }
  }
  // Broken rings of old drystone foundations. Offset courses, a dark foot
  // and a grassy cap suggest height without implying a collision wall.
  for (const [cx, cy, radius] of [[61, 90, 34], [313, 195, 24], [184, 370, 42]]) {
    for (let i = 0; i < 28; i++) {
      if ((i + cy) % 11 < 4) continue;
      const angle = i * Math.PI / 14;
      const x = cx + Math.round(Math.cos(angle) * radius);
      const y = cy + Math.round(Math.sin(angle) * radius * .65);
      const span = 2 + (i % 3);
      for (let j = -span; j <= span; j++) {
        dot(x + j - 1, y + 3, peat.shadow, .54);
        dot(x + j, y + 2, stone.shadow, .72);
        dot(x + j, y + 1, stone.shadow, .56);
        dot(x + j, y, i % 4 ? 0x8b8967 : 0x6e7651, .76);
        if (j > -span) dot(x + j, y - 1, 0xbda378, .52);
      }
    }
  }
  // Roots, blades bent east, and small clusters of purple flowers.
  for (let i = 0; i < 640; i++) {
    const x = rng.int(0, size - 1);
    const y = rng.int(0, size - 1);
    const flowering = rng.bool(0.045);
    const count = flowering ? 18 : rng.int(2, 6);
    for (let j = 0; j < count; j++) {
      const u = x + rng.int(-9, 9);
      const v = y + rng.int(-4, 4);
      const h = rng.int(1, flowering ? 4 : 3);
      dot(u + 1, v, stone.shadow, 0.45);
      dot(u, v, stone.shadow, 0.55);
      for (let k = 1; k < h; k++) dot(u, v - k, gold.aged, 0.15);
      dot(u + 1, v - h, flowering ? heather.bright : gold.warm, flowering ? 0.65 : 0.21);
      if (flowering) dot(u, v - h + 1, heather.dark, 0.75);
    }
  }
  return out;
}
