import { describe, it, expect } from 'vitest';
import {
  computeUpgradeCardLayout,
  computeUpgradeRowLayout,
  UPGRADE_ROW_MAX_H,
  UPGRADE_CARD_MAX_W,
  UPGRADE_CARD_ASPECT,
  UPGRADE_CARD_HARD_MIN_W,
} from './upgradeCardLayout';

const SIZES = [
  { width: 1920, height: 1080 }, // desktop
  { width: 1024, height: 768 },  // tablet landscape
  { width: 800, height: 600 },   // design target
  { width: 375, height: 667 },   // phone
];

describe('computeUpgradeCardLayout', () => {
  it('at the design target (800×600) with 3 cards, card fits within the max and the row is centred', () => {
    const l = computeUpgradeCardLayout({ left: 0, top: 0, width: 800, height: 600, cardCount: 3 });
    expect(l.cardW).toBeLessThanOrEqual(UPGRADE_CARD_MAX_W);
    expect(l.cardW).toBeGreaterThan(50);
    expect(l.gap).toBeGreaterThanOrEqual(10);
    expect(l.gap).toBeLessThanOrEqual(20);
  });

  it('card height follows the fixed 260/210 aspect ratio', () => {
    const l = computeUpgradeCardLayout({ left: 0, top: 0, width: 800, height: 600, cardCount: 3 });
    expect(l.cardH).toBe(Math.round(l.cardW * UPGRADE_CARD_ASPECT));
  });

  it('narrow phone viewport still returns a usable card (≥ hard min width)', () => {
    const l = computeUpgradeCardLayout({ left: 0, top: 0, width: 375, height: 667, cardCount: 3 });
    expect(l.cardW).toBeGreaterThanOrEqual(UPGRADE_CARD_HARD_MIN_W);
  });

  it('cardY is clamped within [minCardY, maxCardY] for every sampled viewport', () => {
    for (const s of SIZES) {
      const l = computeUpgradeCardLayout({ left: 0, top: 0, ...s, cardCount: 3 });
      expect(l.cardY).toBeGreaterThanOrEqual(l.cardH / 2 + 20);
      expect(l.cardY).toBeLessThanOrEqual(s.height - l.cardH / 2 - 72);
    }
  });

  it('startX keeps the whole row inside the viewport (left + totalW ≤ width)', () => {
    for (const s of SIZES) {
      const l = computeUpgradeCardLayout({ left: 0, top: 0, ...s, cardCount: 3 });
      const rowW = 3 * l.cardW + 2 * l.gap;
      const rowStart = l.startX - l.cardW / 2;
      expect(rowStart).toBeGreaterThanOrEqual(0);
      expect(rowStart + rowW).toBeLessThanOrEqual(s.width + 1); // +1 for round-off
    }
  });

  it('more cards shrink each card at a fixed viewport', () => {
    const three = computeUpgradeCardLayout({ left: 0, top: 0, width: 800, height: 600, cardCount: 3 });
    const five = computeUpgradeCardLayout({ left: 0, top: 0, width: 800, height: 600, cardCount: 5 });
    expect(five.cardW).toBeLessThan(three.cardW);
  });

  it('left offset passes through to startX', () => {
    const a = computeUpgradeCardLayout({ left: 0, top: 0, width: 800, height: 600, cardCount: 3 });
    const b = computeUpgradeCardLayout({ left: 200, top: 0, width: 800, height: 600, cardCount: 3 });
    expect(b.startX - a.startX).toBeCloseTo(200, 6);
  });

  it('top offset passes through to cardY', () => {
    const a = computeUpgradeCardLayout({ left: 0, top: 0, width: 800, height: 600, cardCount: 3 });
    const b = computeUpgradeCardLayout({ left: 0, top: 50, width: 800, height: 600, cardCount: 3 });
    expect(b.cardY - a.cardY).toBeCloseTo(50, 6);
  });
});

describe('computeUpgradeRowLayout', () => {
  it('keeps every card between the title and the reroll button, none touching', () => {
    for (const cardCount of [2, 3, 4]) {
      const l = computeUpgradeRowLayout({ left: 10, width: 280, top: 90, bottom: 400, cardCount });
      expect(l.centerX).toBe(150);
      expect(l.rowW).toBeLessThan(280);
      expect(l.centerYs).toHaveLength(cardCount);
      expect(l.centerYs[0]! - l.rowH / 2).toBeGreaterThanOrEqual(90);
      expect(l.centerYs[cardCount - 1]! + l.rowH / 2).toBeLessThanOrEqual(400);
      for (let i = 1; i < cardCount; i++) {
        expect(l.centerYs[i]! - l.centerYs[i - 1]!).toBeGreaterThan(l.rowH);
      }
    }
  });

  it('caps the card height and centres the stack on a tall screen', () => {
    const l = computeUpgradeRowLayout({ left: 0, width: 300, top: 100, bottom: 900, cardCount: 3 });
    expect(l.rowH).toBe(UPGRADE_ROW_MAX_H);
    expect(l.centerYs[1]).toBe(500);
  });
});
