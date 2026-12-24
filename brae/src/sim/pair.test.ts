import { describe, expect, it } from 'vitest';
import { FIRES, WAVES } from '../render/glsl.ts';
import { circle, playRun, think } from './bots.ts';
import { bossGap, newBoss } from './bosses.ts';
import { BREEDS, GREAT, HAGGIS, PAIR } from './data.ts';
import { senseless } from './rough.ts';
import { Sim } from './sim.ts';
import type { Input, SimEvent } from './sim.ts';

const STILL: Input = { x: 0, z: 0, leap: false };
/** Two of them side by side on the first hill, with nobody else about. */
function two(breed: 'classic' | 'widdershins' = 'classic'): Sim {
  const sim = new Sim(3, { pair: true, breed });
  const h = sim.hills[0]!;
  const pal = sim.pal!;
  for (const [r, k] of [[sim, 1], [pal, -1]] as const) {
    r.x = r.px = h.x + k * r.breed.side * 0.3;
    r.z = r.pz = h.z + h.r * 0.68;
    r.y = r.py = sim.ground.height(r.x, r.z);
  }
  return sim;
}
function go(sim: Sim, secs: number, mine: (s: Sim) => Input, pals: (s: Sim) => Input): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let i = 0; i < secs * 60; i++) {
    sim.enemies.length = 0;
    sim.step(mine(sim), sim.asPal(() => pals(sim)));
    if (sim.offer) sim.choose(sim.offer[0]!);
    seen.push(...sim.events.splice(0));
  }
  return seen;
}

describe('two of them', () => {
  it('never have more fires or rings of theirs going than can be drawn', () => {
    const sim = two();
    sim.weapons.set('whisky', GREAT);
    let most = 0;
    let rings = 0;
    for (let i = 0; i < 40 * 60; i++) {
      sim.hp = sim.maxHp;
      if (sim.offer) sim.choose(sim.offer[0]!);
      sim.step(circle(sim, 0), sim.asPal(() => circle(sim, 0)));
      sim.events.length = 0;
      most = Math.max(most, sim.fires.length);
      rings = Math.max(rings, sim.waves.length);
    }
    // One haggis never has this many.
    expect(most).toBeGreaterThan(20);
    expect(most).toBeLessThanOrEqual(FIRES);
    expect(rings).toBeLessThanOrEqual(WAVES);
  });
  it('always have their short legs on opposite sides', () => {
    for (const breed of ['classic', 'widdershins', 'runner', 'belly', 'drookit'] as const) {
      const sim = new Sim(1, { pair: true, breed });
      expect(sim.pal!.breed.side).toBe(-sim.breed.side);
    }
    expect(new Sim(1).pal).toBeNull();
  });
  it('light a cairn between them in about half the time one takes', () => {
    const lapTime = (sim: Sim, step: () => void): number => {
      while (!sim.stats.laps && sim.time < 40) { sim.enemies.length = 0; step(); if (sim.offer) sim.choose(sim.offer[0]!); sim.events.length = 0; }
      return sim.time;
    };
    const both = two();
    const pair = lapTime(both, () => both.step(circle(both, 0), both.asPal(() => circle(both, 0))));
    const single = new Sim(3);
    Object.assign(single, { x: both.hills[0]!.x, z: both.hills[0]!.z + both.hills[0]!.r * 0.68 });
    const one = lapTime(single, () => single.step(circle(single, 0)));
    expect(both.lit[0]).toBe(true);
    expect(both.stats.meets).toBe(1);
    expect(pair).toBeLessThan(one * 0.72);
  });
  it('don’t light anything by shuffling back and forth past each other', () => {
    const sim = two();
    const seen = go(sim, 14, (s) => ({ x: s.time % 1.6 < 0.8 ? 1 : -1, z: 0, leap: false }), (s) => ({ x: s.time % 1.6 < 0.8 ? -1 : 1, z: 0, leap: false }));
    expect(seen.some((e) => e.t === 'meet' && e.whole)).toBe(false);
    expect(sim.stats.laps).toBe(0);
  });
  it('can each still go right round alone', () => {
    const sim = two();
    const seen = go(sim, 14, () => STILL, (s) => circle(s, 0));
    expect(seen.some((e) => e.t === 'lap')).toBe(true);
  });
  it('stay close enough for one screen', () => {
    const sim = two();
    go(sim, 12, () => ({ x: 1, z: 0, leap: false }), () => ({ x: -1, z: 0, leap: false }));
    const pal = sim.pal!;
    expect(Math.hypot(sim.x - pal.x, (sim.z - pal.z) * PAIR.deep)).toBeLessThan(PAIR.far + 1);
  });
  it('share one lot of health, but each get their own moment to recover', () => {
    const sim = two();
    const { hp } = sim;
    sim.hurt(10);
    expect(sim.hp).toBeCloseTo(hp - 10);
    expect(sim.grace).toBeGreaterThan(0);
    expect(sim.pal!.grace).toBe(0);
    sim.asPal(() => sim.hurt(10));
    expect(sim.hp).toBeCloseTo(hp - 20);
    expect(sim.maxHp).toBe(BREEDS.classic.hp + PAIR.hp);
  });
  it('a frost ring has to be jumped by both', () => {
    const run = (mine: boolean, pals: boolean): number => {
      const sim = two();
      const pal = sim.pal!;
      Object.assign(sim, { x: 0, z: 0, y: sim.ground.height(0, 0) });
      Object.assign(pal, { x: 0.5, z: 0, y: sim.ground.height(0.5, 0) });
      sim.boss = newBoss(sim, 60, 60, 'bus');
      sim.rings.push({ x: 0, z: -7, r: 5, max: 17, hit: 0 });
      const was = sim.hp;
      go(sim, 0.7, () => ({ ...STILL, leap: mine }), () => ({ ...STILL, leap: pals }));
      return was - sim.hp;
    };
    const none = run(false, false);
    expect(run(true, true)).toBe(0);
    expect(run(true, false)).toBeCloseTo(none / 2);
    expect(run(false, true)).toBeCloseTo(none / 2);
  });
  it('bosses go for whoever is nearer, and are solid to both', () => {
    const sim = two();
    const pal = sim.pal!;
    sim.boss = newBoss(sim, pal.x + 3, pal.z + 9, 'cailleach');
    go(sim, 6, () => STILL, () => STILL);
    if (!sim.over) for (const r of [sim, pal]) expect(bossGap(sim.boss, r.x, r.z)).toBeGreaterThan(HAGGIS.radius - 0.4);
    expect(sim.turn).toBe(0);
  });
  it('the same seed and the same steering always end the same way', () => {
    const run = (): string => {
      const sim = new Sim(91, { pair: true });
      playRun(sim, 'sunwise', 100);
      return [sim.time, sim.x, sim.pal!.x, sim.hp, sim.stats.kills, sim.stats.meets].join();
    };
    expect(run()).toBe(run());
  });
  it('a whole run holds together', () => {
    const sim = new Sim(12, { pair: true, place: 'strand' });
    while (!sim.over && sim.time < 200) {
      if (sim.offer) sim.choose(sim.offer[0]!);
      if (sim.bargain) sim.strike(sim.bargain[0]!);
      sim.step(think(sim, 'sunwise'), sim.asPal(() => think(sim, 'sunwise')));
      sim.events.length = 0;
      expect(senseless(sim)).toBeNull();
    }
    expect(sim.stats.meets).toBeGreaterThan(3);
  });
});
