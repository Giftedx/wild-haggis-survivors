import { describe, it, expect } from 'vitest';
import { decideEnqueue, MAX_PENDING_TOASTS, MAX_VISIBLE_TOASTS } from './toastLayout';

describe('tuning constants', () => {
  it('visible cap is at least 1', () => {
    expect(MAX_VISIBLE_TOASTS).toBeGreaterThanOrEqual(1);
  });
});

describe('decideEnqueue (P2.6 toast queue policy)', () => {
  it('spawns immediately when the visible lane has room', () => {
    expect(decideEnqueue(0, 0).kind).toBe('spawn-now');
    expect(decideEnqueue(MAX_VISIBLE_TOASTS - 1, 0).kind).toBe('spawn-now');
  });

  it('keeps the second combat message out of the player approach lane', () => {
    expect(decideEnqueue(1, 0).kind).toBe('queue');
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
