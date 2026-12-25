/**
 * `film_grain` — 128×128 noise texture tiled across the screen for the
 * film-grain post effect. The specks are mixed in plain numbers and put on
 * the canvas once. One canvas call per speck (~20k) froze the splash.
 */

import * as Phaser from 'phaser';

const SIZE = 128;

export function bakeFilmGrain(scene: Phaser.Scene): void {
  if (scene.textures.exists('film_grain')) return;
  const tex = scene.textures.createCanvas('film_grain', SIZE, SIZE);
  if (!tex) return;
  const ctx = tex.getContext();
  if (!ctx) return;
  ctx.putImageData(new ImageData(mixGrain(), SIZE, SIZE), 0, 0);
  tex.refresh();
}

/** Red, green, blue and alpha of each dot. */
export function mixGrain(random: () => number = Math.random): Uint8ClampedArray<ArrayBuffer> {
  // Colours are multiplied by their alpha until the end, as a canvas keeps them.
  const mix = new Float32Array(SIZE * SIZE * 4);
  const speck = (x: number, y: number, wide: number, r: number, g: number, b: number, a: number): void => {
    for (let v = y; v < y + wide; v++) {
      for (let u = x; u < x + wide; u++) {
        const i = (v * SIZE + u) * 4;
        mix[i] = r * a + mix[i] * (1 - a);
        mix[i + 1] = g * a + mix[i + 1] * (1 - a);
        mix[i + 2] = b * a + mix[i + 2] * (1 - a);
        mix[i + 3] = a + mix[i + 3] * (1 - a);
      }
    }
  };
  const spot = (wide: number): number => Math.floor(random() * (SIZE - wide));

  for (let i = 0; i < 10000; i++) {
    const x = spot(0);
    const y = spot(0);
    speck(x, y, 1, 255, 245, 220, random() * 0.13);
    if (random() > 0.52) speck(x, y, 1, 6, 10, 22, random() * 0.11);
  }
  // Larger, rarer specks — photographic clumping when stretched full-screen.
  for (let i = 0; i < 900; i++) {
    const x = spot(2);
    const y = spot(2);
    const a = random() * 0.045;
    speck(x, y, 2, 255, 238, 210, a);
    if (random() > 0.45) speck(x, y, 2, 12, 18, 40, a * 0.85);
  }
  // Subtle violet fringe (very low) — stops the grain feeling purely monochrome.
  for (let i = 0; i < 3200; i++) speck(spot(0), spot(0), 1, 180, 160, 220, random() * 0.028);

  const out = new Uint8ClampedArray(mix.length);
  for (let i = 0; i < mix.length; i += 4) {
    const a = mix[i + 3];
    if (a === 0) continue;
    out[i] = mix[i] / a;
    out[i + 1] = mix[i + 1] / a;
    out[i + 2] = mix[i + 2] / a;
    out[i + 3] = a * 255;
  }
  return out;
}
