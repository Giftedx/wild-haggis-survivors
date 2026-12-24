import { describe, expect, it } from 'vitest';
import { think } from './bots.ts';
import { ghostAt, sameAgain, Trail, unpack, versus } from './ghost.ts';
import { Rng } from './rng.ts';
import { rough } from './rough.ts';
import { Sim } from './sim.ts';
import type { RunOptions } from './sim.ts';

const OPTIONS: Partial<RunOptions> = { place: 'corrie', breed: 'widdershins', twist: null, dreich: false, swaps: 1, piece: true, locked: ['shinty', 'collie'] };
function go(secs: number): { sim: Sim; text: string; was: [number, number, number][] } {
  const sim = new Sim(4021, OPTIONS);
  const trail = new Trail(sim, 4021, OPTIONS);
  const was: [number, number, number][] = [];
  while (sim.time < secs && !sim.over) {
    if (sim.offer) { sim.choose(sim.offer[0]!); continue; }
    if (sim.bargain) { sim.strike('leave'); continue; }
    sim.hp = sim.maxHp;
    sim.step(think(sim, 'sunwise'));
    sim.events.length = 0;
    trail.feed(sim);
    was.push([sim.time, sim.x, sim.z]);
  }
  return { sim, text: trail.pack(sim), was };
}

describe('a dare', () => {
  const { sim, text, was } = go(60);
  const g = unpack(text)!;
  it('comes through a link as it was', () => {
    expect(sameAgain(g)).toEqual({ seed: 4021, options: OPTIONS });
    expect(g).toMatchObject({ won: false, gentle: false, kills: sim.stats.kills, best: sim.stats.best });
    expect(g.time).toBeCloseTo(sim.time, 1);
  });
  it('runs where they ran', () => {
    const off = was.map(([t, x, z]) => { const p = ghostAt(g, sim.place.start, t); return p ? Math.hypot(p.x - x, p.z - z) : 0; });
    expect(Math.max(...off)).toBeLessThan(2);
    expect(off.reduce((a, b) => a + b, 0) / off.length).toBeLessThan(0.25);
    expect(ghostAt(g, sim.place.start, g.time + 1)).toBeNull();
  });
  it('keeps up with somebody who is thrown right across the moor', () => {
    const fast = new Sim(4021, OPTIONS);
    const trail = new Trail(fast, 4021, OPTIONS);
    const { x: from } = fast;
    // Twenty-five metres in a second, there and back.
    const x = (t: number): number => from + 25 * Math.abs(((t / 2 + 0.5) % 1) - 0.5) * 2;
    for (; fast.time < 20; fast.time += 0.25) { fast.x = x(fast.time); trail.feed(fast); }
    const got = unpack(trail.pack(fast))!;
    for (let t = 0.5; t < 19; t += 0.5) expect(Math.abs(ghostAt(got, { x: from, z: fast.z }, t)!.x - x(t))).toBeLessThan(0.2);
  });
  it('still reads a link from before it could go that far', () => {
    // Two seconds of going one metre each way every half a second.
    const old = Uint8Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 7, 0, 40, 0, 0, 0, 0, 16, 16, 16, 16, 16, 16, 16, 16]);
    const got = unpack(btoa(String.fromCharCode(...old)).replace(/=+$/, ''))!;
    expect([...got.path]).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
  });
  it('fits in a message, even a whole run', () => {
    // Four and a half minutes.
    expect(text.length / g.time * 270).toBeLessThan(1600);
  });
  it('still comes through after more than twenty minutes, though the ghost has gone by then', () => {
    const long = new Sim(4021, OPTIONS);
    const trail = new Trail(long, 4021, OPTIONS);
    for (; long.time < 1500; long.time += 0.25) { long.x = Math.sin(long.time / 9) * 20; trail.feed(long); }
    const got = unpack(trail.pack(long));
    expect(got?.time).toBeCloseTo(1500, 0);
    expect(ghostAt(got!, long.place.start, 1199)).not.toBeNull();
    expect(ghostAt(got!, long.place.start, 1300)).toBeNull();
  });
  it('is thrown out if there is anything wrong with it', () => {
    for (const bad of ['', 'x', text.slice(0, -9), `${text}AAAA`, `B${text.slice(1)}`, `${text}!`, '<img src=x>', 'A'.repeat(99999)]) expect(unpack(bad)).toBeNull();
  });
  it('never comes to harm from nonsense', () => {
    const r = new Rng(9);
    for (let i = 0; i < 4000; i++) {
      const c = [...text];
      for (let n = 1 + r.int(4); n > 0; n--) c[r.int(i % 2 ? 24 : c.length)] = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[r.int(64)]!;
      const got = unpack(c.join(''));
      if (!got) continue;
      expect(got.path.every(Number.isFinite) && got.breed && got.place).toBeTruthy();
      expect(() => new Sim(got.seed, sameAgain(got).options)).not.toThrow();
    }
  });
  it('is won by winning, then by being quick, or by lasting', () => {
    expect(versus({ won: true, time: 260 }, { won: false, time: 300 })).toBe(1);
    expect(versus({ won: true, time: 260 }, { won: true, time: 250 })).toBe(-1);
    expect(versus({ won: false, time: 200 }, { won: false, time: 100 })).toBe(1);
    expect(versus({ won: true, time: 250.01 }, { won: true, time: 250 })).toBe(0);
  });
});

describe('rough handling', () => {
  // `npm run shake` does this for longer.
  it.each([3, 11, 28])('leaves the game in one piece (%i)', (seed) => { expect(rough(seed, 200)).toBeNull(); });
});
