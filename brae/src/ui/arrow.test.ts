import { describe, expect, it } from 'vitest';
import { arrowSpot } from './arrow.ts';

const UP = -Math.PI / 2;
const fromHim = (p: { x: number; y: number }, w: number, h: number): number => Math.hypot(p.x - w / 2, p.y - h / 2);

describe('the arrow to what you cannot see', () => {
  it('sits out the way it points when nothing is there', () => {
    const p = arrowSpot(UP, 1440, 900, []);
    expect(p.x).toBeCloseTo(720);
    expect(p.y).toBeCloseTo(90);
  });
  it('comes in along the same line past what is in the way', () => {
    const p = arrowSpot(UP, 1440, 900, [{ left: 600, right: 840, top: 160, bottom: 240 }, { left: 660, right: 780, top: 18, bottom: 80 }]);
    expect(p.x).toBeCloseTo(720);
    expect(p.y).toBeGreaterThan(285);
  });
  it('goes to one side before it covers the haggis', () => {
    // A phone on its side, with the clock and two lines of advice above him.
    const busy = [{ left: 375, right: 470, top: 18, bottom: 78 }, { left: 260, right: 584, top: 92, bottom: 160 }];
    const p = arrowSpot(UP, 844, 390, busy);
    expect(fromHim(p, 844, 390)).toBeGreaterThanOrEqual(88);
    expect(busy.some((r) => p.x > r.left - 40 && p.x < r.right + 40 && p.y > r.top - 40 && p.y < r.bottom + 40)).toBe(false);
  });
  it('keeps clear of the bus clock on a landscape phone', () => {
    const clock = { left: 360, right: 484, top: 18, bottom: 78 };
    const p = arrowSpot(UP, 844, 390, [clock]);
    expect(fromHim(p, 844, 390)).toBeGreaterThanOrEqual(88);
    expect(p.x > clock.left - 56 && p.x < clock.right + 56 && p.y > clock.top - 56 && p.y < clock.bottom + 56).toBe(false);
  });
  it('stays off him even when there is nowhere good to go', () => {
    const p = arrowSpot(0.4, 320, 320, [{ left: -999, right: 999, top: -999, bottom: 999 }]);
    expect(fromHim(p, 320, 320)).toBeGreaterThanOrEqual(88);
  });
});
