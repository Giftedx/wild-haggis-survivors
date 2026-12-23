import { describe, it, expect } from 'vitest';
import {
  decideEnqueue,
  toastY,
  toastWrapWidth,
  MAX_PENDING_TOASTS,
  MAX_VISIBLE_TOASTS,
  TOAST_TOP_OFFSET_PX,
  TOAST_GAP_PX,
  TOAST_MIN_WRAP_WIDTH,
  TOAST_MAX_WRAP_WIDTH,
  TOAST_HORIZONTAL_PADDING,
} from './toastLayout';

describe('toastY', () => {
  const TOP = 100 + TOAST_TOP_OFFSET_PX;

  it('places the first toast at viewportY + top offset', () => {
    expect(toastY(100, 28, [])).toBe(TOP);
  });

  it('puts the second toast under the first, however many lines that has', () => {
    for (const height of [28, 58, 90]) {
      expect(toastY(100, 28, [{ y: TOP, height }])).toBe(TOP + height + TOAST_GAP_PX);
    }
  });

  it('takes the top place again once it is free, and does not cover the toast still below', () => {
    const lower = { y: TOP + 28 + TOAST_GAP_PX, height: 28 };
    expect(toastY(100, 28, [lower])).toBe(TOP);
    // Two lines do not fit above it, so under it.
    expect(toastY(100, 58, [lower])).toBe(lower.y + lower.height + TOAST_GAP_PX);
  });

  it('goes under the lowest toast whatever order they came in', () => {
    const upper = { y: TOP, height: 28 };
    const lower = { y: TOP + 36, height: 58 };
    expect(toastY(100, 28, [lower, upper])).toBe(lower.y + lower.height + TOAST_GAP_PX);
  });
});

describe('toastWrapWidth', () => {
  it('uses (viewport - padding) in the clamp window', () => {
    // 500 - 24 = 476 → clamped down to MAX (420)
    // A viewport between MIN+pad (184) and MAX+pad (444) maps 1:1.
    expect(toastWrapWidth(300)).toBe(300 - TOAST_HORIZONTAL_PADDING);
    expect(toastWrapWidth(444)).toBe(TOAST_MAX_WRAP_WIDTH); // 444 - 24 = 420
  });

  it('clamps narrow viewports up to the MIN wrap width', () => {
    expect(toastWrapWidth(50)).toBe(TOAST_MIN_WRAP_WIDTH);
    expect(toastWrapWidth(0)).toBe(TOAST_MIN_WRAP_WIDTH);
  });

  it('clamps wide viewports down to the MAX wrap width', () => {
    expect(toastWrapWidth(1200)).toBe(TOAST_MAX_WRAP_WIDTH);
    expect(toastWrapWidth(10_000)).toBe(TOAST_MAX_WRAP_WIDTH);
  });

  it('is monotonic in the linear range', () => {
    // Every step in viewport width produces an equal or larger wrap width.
    const a = toastWrapWidth(200);
    const b = toastWrapWidth(300);
    const c = toastWrapWidth(400);
    expect(a).toBeLessThanOrEqual(b);
    expect(b).toBeLessThanOrEqual(c);
  });
});

describe('tuning constants', () => {
  it('max wrap ≥ min wrap', () => {
    expect(TOAST_MAX_WRAP_WIDTH).toBeGreaterThanOrEqual(TOAST_MIN_WRAP_WIDTH);
  });

  it('stack gap is positive — toasts don\'t overlap', () => {
    expect(TOAST_GAP_PX).toBeGreaterThan(0);
  });

  it('visible cap is at least 1', () => {
    expect(MAX_VISIBLE_TOASTS).toBeGreaterThanOrEqual(1);
  });
});

describe('decideEnqueue (P2.6 toast queue policy)', () => {
  it('spawns immediately when the visible lane has room', () => {
    expect(decideEnqueue(0, 0).kind).toBe('spawn-now');
    expect(decideEnqueue(MAX_VISIBLE_TOASTS - 1, 0).kind).toBe('spawn-now');
  });

  it('queues when the visible lane is full and the pending lane has room', () => {
    expect(decideEnqueue(MAX_VISIBLE_TOASTS, 0).kind).toBe('queue');
    expect(decideEnqueue(MAX_VISIBLE_TOASTS, MAX_PENDING_TOASTS - 1).kind).toBe('queue');
  });

  it('drops the oldest pending entry when both lanes are full', () => {
    const decision = decideEnqueue(MAX_VISIBLE_TOASTS, MAX_PENDING_TOASTS);
    expect(decision.kind).toBe('queue-with-drop');
    if (decision.kind === 'queue-with-drop') {
      expect(decision.droppedIndex).toBe(0);
    }
  });

  it('honours custom caps (zero visible forces queueing)', () => {
    expect(decideEnqueue(0, 0, 0, 5).kind).toBe('queue');
  });

  it('honours custom caps (zero pending forces drop on second arrival)', () => {
    expect(decideEnqueue(2, 0, 2, 0).kind).toBe('queue-with-drop');
  });
});
