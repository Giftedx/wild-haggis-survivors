import { describe, expect, it } from 'vitest';
import { fitLinkScale, splitInTwo } from './newGameLink';

describe('fitLinkScale', () => {
  const size = { width: 80, height: 32 };

  it('uses the player text size when there is room', () => {
    expect(fitLinkScale(1.4, size, 400, 60)).toBe(1.4);
  });

  it('shrinks to the tighter side when there is not', () => {
    expect(fitLinkScale(1.4, size, 60, 60)).toBe(0.75);
    expect(fitLinkScale(1.4, size, 400, 32)).toBe(1);
  });
});

describe('splitInTwo', () => {
  it('breaks near the middle and drops no words', () => {
    expect(splitInTwo('↗ New game next door')).toBe('↗ New game\nnext door');
    expect(splitInTwo('↗ New gemme neist door')).toBe('↗ New gemme\nneist door');
  });
});
