import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({}));

import { mixGrain } from './filmGrain';

/** The same numbers every time. */
function dice(): () => number {
  let s = 12345;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

describe('mixGrain', () => {
  const grain = mixGrain(dice());

  it('fills a 128 by 128 picture', () => {
    expect(grain.length).toBe(128 * 128 * 4);
  });

  it('is faint everywhere, so it never hides the game', () => {
    let most = 0;
    let sum = 0;
    for (let i = 3; i < grain.length; i += 4) {
      most = Math.max(most, grain[i]);
      sum += grain[i];
    }
    // Specks can lie on top of each other, so a few dots are stronger than one speck can be.
    expect(most).toBeLessThan(160);
    // The mean alpha of the version that drew each speck on the canvas was 16.
    expect(sum / (128 * 128)).toBeGreaterThan(13);
    expect(sum / (128 * 128)).toBeLessThan(19);
  });

  it('has light specks and dark specks', () => {
    let light = 0;
    let dark = 0;
    for (let i = 0; i < grain.length; i += 4) {
      if (grain[i + 3] < 8) continue;
      if (grain[i] > 200) light++;
      if (grain[i] < 60) dark++;
    }
    expect(light).toBeGreaterThan(500);
    expect(dark).toBeGreaterThan(50);
  });
});
