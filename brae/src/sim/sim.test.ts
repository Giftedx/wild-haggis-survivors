import { describe, expect, it } from 'vitest';
import { circle, pick, playRun, think } from './bots.ts';
import type { BotKind } from './bots.ts';
import { BOSS_AT, BUS, CARDS, CARD_KEYS, PASSIVE_MAX, WEAPON_MAX, WEAPON_SLOTS } from './data.ts';
import { Sim } from './sim.ts';
import type { Input, SimEvent } from './sim.ts';
import { HILLS, moor, OBSTACLES } from './terrain.ts';

/** Runs on an empty moor, so only the legs and the hill are being tested. */
function alone(sim: Sim, seconds: number, input: (s: Sim) => Input): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    sim.enemies.length = 0;
    sim.step(input(sim));
    if (sim.offer) sim.choose(sim.offer[0]!);
    seen.push(...sim.events.splice(0));
  }
  return seen;
}
function onHill(hill: number): Sim {
  const sim = new Sim(1);
  const h = HILLS[hill]!;
  sim.x = sim.px = h.x;
  sim.z = sim.pz = h.z + h.r * 0.62;
  return sim;
}
const backwards = (s: Sim, h: number): Input => {
  const c = circle(s, h);
  const hill = HILLS[h]!;
  const dx = s.x - hill.x;
  const dz = s.z - hill.z;
  const d = Math.hypot(dx, dz);
  // Same distance from the top, other way round.
  const out = (c.x * dx + c.z * dz) / d;
  return { x: (dz / d) + (dx / d) * out, z: (-dx / d) + (dz / d) * out, leap: false };
};

describe('running on a slope', () => {
  it('builds full stride sunwise and never tumbles, on every hill', () => {
    HILLS.forEach((_, i) => {
      const sim = onHill(i);
      alone(sim, 6, (s) => circle(s, i));
      expect(sim.stride, HILLS[i]!.name).toBeGreaterThan(0.86);
      expect(sim.stats.tumbles, HILLS[i]!.name).toBe(0);
    });
  });
  it('tumbles you downhill the other way', () => {
    const sim = onHill(1);
    const top = sim.ground.height(sim.x, sim.z);
    alone(sim, 2.2, (s) => backwards(s, 1));
    expect(sim.stats.tumbles).toBeGreaterThan(0);
    expect(sim.y).toBeLessThan(top);
    expect(sim.stride).toBeLessThan(0.3);
  });
  it('loses its stride when you stop', () => {
    const sim = onHill(0);
    alone(sim, 5, (s) => circle(s, 0));
    alone(sim, 3, () => ({ x: 0, z: 0, leap: false }));
    expect(sim.stride).toBeLessThan(0.2);
  });
});

describe('cairns', () => {
  it('lights after one lap sunwise', () => {
    const sim = onHill(0);
    const seen = alone(sim, 9, (s) => circle(s, 0));
    expect(sim.lit[0]).toBe(true);
    expect(seen.some((e) => e.t === 'lap' && e.first)).toBe(true);
  });
  it('stays dark however long you go widdershins', () => {
    const sim = onHill(0);
    alone(sim, 25, (s) => backwards(s, 0));
    expect(sim.lit[0]).toBe(false);
  });
  it('rewards all six', () => {
    const sim = onHill(0);
    sim.lit.fill(true, 1);
    alone(sim, 9, (s) => circle(s, 0));
    expect(sim.moorWith).toBe(true);
  });
});

describe('leaping', () => {
  it('clears a crowd that would otherwise hurt', () => {
    const run = (leap: boolean): number => {
      const sim = new Sim(3);
      sim.weapons.clear();
      for (let i = 0; i < 10; i++) sim.spawn('tourist', sim.x + 2.6, sim.z - 1.5 + i * 0.3);
      for (let i = 0; i < 36; i++) sim.step({ x: 1, z: 0, leap });
      return sim.stats.taken;
    };
    expect(run(false)).toBeGreaterThan(0);
    expect(run(true)).toBe(0);
  });
});

describe('the bus', () => {
  const lineUp = (x: number, z: number): Sim => {
    const sim = new Sim(2);
    sim.time = BOSS_AT;
    sim.weapons.clear();
    sim.x = sim.px = x;
    sim.z = sim.pz = z;
    sim.step({ x: 0, z: 0, leap: false });
    sim.maxHp = sim.hp = 1e6;
    return sim;
  };
  it('gets stuck on a hill and takes double', () => {
    const h = HILLS[1]!;
    const sim = lineUp(h.x, h.z + h.r * 0.45);
    const b = sim.bus!;
    b.x = h.x;
    b.z = h.z + h.r + 8;
    const seen = alone(sim, 7, () => ({ x: 0, z: 0, leap: false }));
    expect(seen.some((e) => e.t === 'beached')).toBe(true);
    b.mode = 'beached';
    const before = b.hp;
    sim.hitBus(10, 'test');
    expect(before - b.hp).toBe(10 * BUS.beachedDamage);
  });
  it('does not get stuck on the flat', () => {
    const sim = lineUp(10, 20);
    const b = sim.bus!;
    b.x = 10;
    b.z = 36;
    b.mode = 'aim';
    b.t = 0.5;
    const seen = alone(sim, 2, () => ({ x: 0, z: 0, leap: false }));
    expect(seen.some((e) => e.t === 'buscharge')).toBe(true);
    expect(seen.some((e) => e.t === 'beached')).toBe(false);
  });
  it('ends the run when it goes', () => {
    const sim = lineUp(0, 5);
    sim.hitBus(1e9, 'test');
    expect(sim.over).toBe('won');
    const t = sim.time;
    sim.step({ x: 1, z: 0, leap: false });
    expect(sim.time).toBe(t);
  });
});

describe('cards', () => {
  it('has a line of copy for every level', () => {
    for (const k of CARD_KEYS) expect(CARDS[k].levels.length, k).toBe(CARDS[k].weapon ? WEAPON_MAX : PASSIVE_MAX);
  });
  it('never offers a full card, a fifth weapon or the same card twice', () => {
    const sim = new Sim(9);
    for (let i = 0; i < 80; i++) {
      const cards = sim.rollCards();
      if (cards.length === 0) break;
      expect(new Set(cards).size).toBe(cards.length);
      for (const k of cards) expect(sim.levelOf(k)).toBeLessThan(CARDS[k].levels.length);
      sim.offer = cards;
      sim.choose(cards[i % cards.length]!);
      sim.offer = null;
      expect(sim.weapons.size).toBeLessThanOrEqual(WEAPON_SLOTS);
    }
    expect(sim.rollCards()).toEqual([]);
  });
});

describe('a whole run', () => {
  const finish = (seed: number, bot: BotKind, limit?: number): Sim => {
    const sim = new Sim(seed);
    playRun(sim, bot, limit);
    return sim;
  };
  it('plays out the same way twice from the same seed', () => {
    const a = finish(42, 'sunwise', 90);
    const b = finish(42, 'sunwise', 90);
    expect([b.x, b.z, b.hp, b.oats, b.stats]).toEqual([a.x, a.z, a.hp, a.oats, a.stats]);
    expect(finish(43, 'sunwise', 90).stats).not.toEqual(a.stats);
  });
  it('starts clean after another run has ended', () => {
    const fresh = finish(7, 'flat', 20);
    finish(8, 'flat');
    const again = finish(7, 'flat', 20);
    expect(again.stats).toEqual(fresh.stats);
  });
  it('keeps every number finite and everyone on the moor', () => {
    const sim = new Sim(11);
    while (!sim.over && sim.time < 150) {
      if (sim.offer) sim.choose(pick(sim));
      sim.step(think(sim, 'sunwise'));
      sim.events.length = 0;
      if (Math.round(sim.time * 60) % 120 !== 0) continue;
      for (const o of [sim, ...sim.enemies, ...sim.oatsOut]) expect(Number.isFinite(o.x + o.z)).toBe(true);
      expect(Math.hypot(sim.x, sim.z)).toBeLessThan(90);
    }
  });
  it('rewards going the right way round over everything else', () => {
    const mean = (bot: BotKind): number => [1, 2, 3].reduce((a, s) => a + finish(s, bot, 180).time, 0) / 3;
    const still = mean('still');
    const flat = mean('flat');
    const sunwise = mean('sunwise');
    expect(flat).toBeGreaterThan(still);
    expect(sunwise).toBeGreaterThan(flat * 1.8);
  }, 30000);
});

describe('the moor', () => {
  it('has no tree or stone standing in a lap', () => {
    for (const h of HILLS) for (const o of OBSTACLES) expect(Math.hypot(o.x - h.x, o.z - h.z), `${o.kind} on ${h.name}`).toBeGreaterThan(h.r * 0.8);
  });
  it('gives heights and slopes that agree', () => {
    const g = moor();
    for (let i = 0; i < 200; i++) {
      const x = ((i * 37) % 160) - 80;
      const z = ((i * 71) % 160) - 80;
      expect(g.gradX(x, z)).toBeCloseTo((g.height(x + 0.5, z) - g.height(x - 0.5, z)) / 1, 0);
    }
  });
});
