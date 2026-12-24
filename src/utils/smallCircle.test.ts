import { describe, expect, it } from 'vitest';
import { circlePoints } from './smallCircle';

describe('circlePoints', () => {
  it.each([0.1, 1.4, 5, 15, 60])('keeps every corner on the circle, and every edge near it (radius %d)', (radius) => {
    const points = circlePoints(100, 50, radius);
    for (const [i, p] of points.entries()) {
      expect(Math.hypot(p.x - 100, p.y - 50)).toBeCloseTo(radius, 9);
      const next = points[(i + 1) % points.length]!;
      const middle = Math.hypot((p.x + next.x) / 2 - 100, (p.y + next.y) / 2 - 50);
      expect((radius - middle) * 1.5).toBeLessThanOrEqual(0.1);
    }
  });
  it('needs far fewer than Phaser for the small ones, and never more', () => {
    expect(circlePoints(0, 0, 1.4).length).toBeLessThan(16);
    expect(circlePoints(0, 0, 10).length).toBeLessThan(30);
    expect(circlePoints(0, 0, 900)).toHaveLength(100);
  });
});
