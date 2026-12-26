import { describe, expect, it } from 'vitest';
import { GAME } from '../config';
import { GRASS_SIZE, moorGrass } from './moorGrass';

describe('moor grass', () => {
  const pixels = moorGrass();

  it('covers the playing field in opaque tiles with no partial edge', () => {
    expect(pixels.length).toBe(GRASS_SIZE * GRASS_SIZE * 4);
    expect(GAME.WORLD_WIDTH % (GRASS_SIZE * 2)).toBe(0);
    expect(GAME.WORLD_HEIGHT % (GRASS_SIZE * 2)).toBe(0);
    expect(pixels.every((v, i) => i % 4 !== 3 || v === 255)).toBe(true);
  });

  it('keeps the turf dark under the bright pickups, with small patches of heather', () => {
    let brightest = 0;
    let flowers = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const luma = 0.21 * pixels[i] + 0.72 * pixels[i + 1] + 0.07 * pixels[i + 2];
      brightest = Math.max(brightest, luma);
      if (pixels[i + 2] > pixels[i + 1] + 20) flowers++;
    }
    expect(brightest).toBeLessThan(170);
    expect(flowers).toBeGreaterThan(0);
    expect(flowers).toBeLessThan(GRASS_SIZE * GRASS_SIZE * 0.01);
  });
});
