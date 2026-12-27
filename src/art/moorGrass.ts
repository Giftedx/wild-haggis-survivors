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
  // An old drove road. The wavetable closes the road and burn at opposite
  // edges of the tile. Leave the middle of the field clear for the player.
  const centre = (y: number) => 114 + Math.round(21 * wave[y] + 13 * wave[3 * y % size]);
  const ford = 194;
  const bridge = centre(ford);
  for (let x = 0; x < size; x++) {
    const bend = (x - bridge + size) % size;
    const y = ford + Math.round(27 * wave[bend] - 9 * wave[3 * bend % size]);
    const width = 13 + Math.round(2 * wave[x * 11 % size]);
    for (let j = -width; j <= width; j++) {
      const wear = (1 - (j / width) ** 2) * rng.float(.38, .65);
      dot(x, y + j, peat.mid, wear);
      dot(x, y + j, gold.warm, wear * (Math.abs(Math.abs(j) - 5) < 2 ? .68 : .35));
      if (rng.bool(.064)) dot(x, y + j, stone.highlight, .45);
    }
  }
  // The burn runs shallow over slate. Dark peat banks, broken reflections,
  // clumps of rushes and a green cast from the banks.
  for (let y = 0; y < size; y++) {
    const cx = centre(y);
    const w = 13 + Math.round(3 * wave[7 * y % size] + 2 * wave[11 * y % size]);
    for (let j = -w - 6; j <= w + 6; j++) {
      const x = cx + j;
      const bank = Math.abs(j) - w;
      if (bank >= 0) {
        dot(x, y, bank < 3 ? peat.shadow : gold.aged, rng.float(.4, .8) * (1 - bank / 7));
      } else {
        dot(x, y, loch.deep, .94);
        dot(x, y, loch.cool, .3 + .13 * wave[(size + j * 6 + y * 13) % size]);
        if (bank > -3) dot(x, y, j > 0 ? loch.cool : stone.shadow, .65);
        dot(x, y, COLORS.GRASS, .22);
      }
    }
    if (y % 3 === 0) {
      const x = cx + rng.int(-w + 2, w - 5);
      for (let j = 0; j < 4; j++) dot(x + j, y, loch.cool, .72);
    }
    if (y % 6 === 0) {
      const x = cx + (rng.bool(.5) ? 1 : -1) * (w + 3);
      for (let j = -2; j <= 2; j++) {
        const h = rng.int(3, 9);
        for (let k = 0; k < h; k++) dot(x + j, y - k, j % 2 ? peat.mid : gold.aged, .53);
        dot(x + j + 1, y - h, gold.warm, .59);
      }
    }
  }
  const rect = (x: number, y: number, w: number, h: number, ink: number, a = 1) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) dot(x + i, y + j, ink, a);
  };
  rect(bridge - 25, ford - 9, 55, 24, stone.shadow, .61);
  rect(bridge - 26, ford - 11, 53, 23, peat.shadow);
  for (let x = bridge - 26; x < bridge + 26; x += 4) {
    const y = ford - 10 + rng.int(-1, 1);
    rect(x, y, 3, 21, gold.aged, rng.float(.36, .6));
    rect(x, y, 1, 20, gold.warm, .39);
    for (const k of [-8, 8]) dot(x + 1, ford + k, stone.shadow, 1);
  }
  for (const k of [-10, 10]) {
    rect(bridge - 27, ford + k, 55, 3, peat.warm);
    rect(bridge - 27, ford + k, 55, 1, gold.warm, .69);
    for (const x of [bridge - 23, bridge + 21]) {
      rect(x, ford + k - 6, 4, 9, peat.shadow);
      rect(x, ford + k - 7, 4, 3, gold.warm, .65);
    }
  }
  // A broken arch rising out of the old ring. The split in the wall and
  // the open doorway both frame the path, which runs under the masonry.
  const block = (x: number, y: number, w: number, cap: boolean) => {
    rect(x, y, w, 5, stone.shadow, .95);
    rect(x, y, w - 1, 4, stone.highlight, rng.float(.44, .7));
    rect(x, y, 1, 4, stone.highlight, .65);
    rect(x, y, w, 1, cap ? gold.warm : stone.highlight, .52);
    if (cap) for (let j = 0; j < w; j++) {
      rect(x + j, y - 1, 1, rng.int(1, 4), COLORS.GRASS, .72);
    }
  };
  const archX = 321;
  const archY = 229;
  for (const side of [-1, 1]) {
    for (let j = 0; j < 14; j++) rect(archX + side * 14 - 5 + j, archY - j, 13, 3, stone.shadow, .26);
    for (let k = 0; k < 6; k++) {
      const levels = [6, 4, 2, 1, 0, 1][k];
      for (let j = 0; j < levels; j++) {
        const x = archX + side * (13 + 9 * k + (j % 2) * 2) - 4;
        block(x, archY - 5 * (j + 1), k ? 9 : 11, k > 0 && j === levels - 1);
      }
    }
    block(archX + side * 9 - 5, archY - 34, 11, true);
    block(archX + side * 5 - 4, archY - 38, 10, true);
  }
  block(archX - 3, archY - 40, 7, true);
  // Small windswept pines in pairs, with their shadows sloping down the bank.
  for (const [x, y, h] of [[54, 293, 35], [66, 301, 25], [382, 324, 28], [400, 332, 47],
    [410, 348, 30], [281, 68, 37], [272, 77, 26], [322, 452, 42]]) {
    for (let k = 0; k < h; k++) {
      const w = Math.round((h - k) * .19);
      rect(x + k - w, y - Math.floor(k / 3), w + 2, 3, stone.shadow, .22);
    }
    rect(x - 2, y - h, 4, h, peat.shadow);
    rect(x - 2, y - h, 1, h, gold.aged, .45);
    for (let k = 0; k < 4; k++) {
      const bottom = y - Math.floor(h * (.17 + .17 * k));
      const top = bottom - Math.round(.42 * h);
      for (let j = top; j < bottom; j++) {
        const w = Math.floor((j - top) * (.82 - k * .11));
        const u = x - Math.floor((bottom - j) * .16);
        const edge = rng.int(0, 2);
        rect(u - w - edge, j, 2 * w + edge + 1, 1, stone.shadow);
        rect(u - w - edge, j, 2 * w + edge, 1, COLORS.GRASS, .6);
        rect(u - w - edge, j, w + edge, 1, loch.mid, .36);
        rect(u - w - edge, j, edge + 1, 1, gold.warm, .32);
      }
    }
  }
  return out;
}
