import { describe, expect, it } from 'vitest';
import { Pace, RUNGS } from './pace.ts';

/** Plays `n` frames on a device that takes `cost(rung)` over each. */
const play = (p: Pace, n: number, cost: (rung: number) => number): void => { for (let i = 0; i < n; i++) p.feed(cost(p.rung)); };

describe('picture quality', () => {
  it('stays put when there is time to spare', () => {
    const p = new Pace(0, null);
    play(p, 2000, () => 16.7);
    expect(p.rung).toBe(0);
  });
  it('steps down only as far as it has to', () => {
    const p = new Pace(0, null);
    play(p, 2000, (r) => [45, 34, 24, 16.7, 16.7, 16.7][r]!);
    expect(p.rung).toBe(3);
  });
  it('stops at the bottom', () => {
    const p = new Pace(0, null);
    play(p, 4000, (r) => 120 - r * 12);
    expect(p.rung).toBe(RUNGS.length - 1);
  });
  it('does not spoil the picture on a phone held to 30 frames a second', () => {
    const p = new Pace(2, null);
    play(p, 2000, () => 33.3);
    expect(p.rung).toBe(2);
  });
  it('shrugs off one bad frame, and the tab waking up', () => {
    const p = new Pace(0, null);
    play(p, 100, () => 16.7);
    p.feed(120);
    p.feed(9000);
    play(p, 100, () => 16.7);
    expect(p.rung).toBe(0);
  });
  it('helps a device so slow that every frame is a very long one', () => {
    const p = new Pace(0, null);
    play(p, 1000, (r) => 900 - r * 150);
    expect(p.rung).toBe(RUNGS.length - 1);
  });
  it('starts near where it ended last time, and never better than usual', () => {
    expect(new Pace(0, 3).rung).toBe(2);
    expect(new Pace(2, 0).rung).toBe(2);
    expect(new Pace(0, null).rung).toBe(0);
  });
});
