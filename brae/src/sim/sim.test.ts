import { describe, expect, it } from 'vitest';
import { circle, pick, playRun, think } from './bots.ts';
import type { BotKind } from './bots.ts';
import { bossGap } from './bosses.ts';
import { BOSS_AT, BREED_IDS, BREEDS, BUS, CAILLEACH, CARDS, CARD_KEYS, CHIEF, FIRE_MIGHT, GREAT, LATE, PASSIVE_MAX, PIE, STONES, TICK, TIDE, TWIST_KEYS, WARDEN, WEAPON_MAX, WEAPON_SLOTS, WORM } from './data.ts';
import type { WeaponKey } from './data.ts';
import { daily, dayOf } from './daily.ts';
import { Sim } from './sim.ts';
import type { Input, RunOptions, SimEvent } from './sim.ts';
import { DEEDS, unlocked } from './deeds.ts';
import { onSummit, PLACE_IDS, PLACES, terrain } from './terrain.ts';
import { doorstep } from './visits.ts';

const HILLS = PLACES.brae.hills;

it('marks the same small summit for the lesson and the lap counter on every hill', () => {
  for (const id of PLACE_IDS) for (const h of PLACES[id].hills) {
    expect(onSummit(h, h.x, h.z)).toBe(true);
    expect(onSummit(h, h.x, h.z - 0.319 * h.r)).toBe(true);
    expect(onSummit(h, h.x + 0.321 * h.r, h.z)).toBe(false);
  }
});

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
function onHill(hill: number, run: Partial<RunOptions> = {}): Sim {
  const sim = new Sim(1, run);
  const h = sim.hills[hill]!;
  sim.x = sim.px = h.x;
  sim.z = sim.pz = h.z + h.r * 0.62;
  return sim;
}
const backwards = (s: Sim, h: number): Input => {
  const c = circle(s, h);
  const hill = s.hills[h]!;
  const dx = s.x - hill.x;
  const dz = s.z - hill.z;
  const d = Math.hypot(dx, dz);
  // Same distance from the top, other way round.
  const out = (c.x * dx + c.z * dz) / d;
  const way = -s.breed.side;
  return { x: (-dz / d) * way + (dx / d) * out, z: (dx / d) * way + (dz / d) * out, leap: false };
};

describe('running on a slope', () => {
  it('builds full tilt the right way round and never tumbles, for every haggis on every hill', () => {
    for (const place of PLACE_IDS) for (const breed of BREED_IDS) PLACES[place].hills.forEach((h, i) => {
      const sim = onHill(i, { place, breed });
      alone(sim, 6, (s) => circle(s, i));
      expect(sim.stride, `${breed} on ${h.name}`).toBeGreaterThan(BREEDS[breed].ramAt);
      expect(sim.stats.tumbles, `${breed} on ${h.name}`).toBe(0);
    });
  });
  it('sends Widdershins the other way about', () => {
    const angle = (breed: 'classic' | 'widdershins'): number => {
      const sim = onHill(0, { breed });
      alone(sim, 1, (s) => circle(s, 0));
      return sim.x;
    };
    expect(angle('classic')).toBeLessThan(0);
    expect(angle('widdershins')).toBeGreaterThan(0);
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

describe('a reel', () => {
  /** Sets him down on the next hill as if he had just got there, and sends him round. */
  const hop = (sim: Sim, hill: number): SimEvent[] => {
    const h = sim.hills[hill]!;
    sim.x = sim.px = h.x;
    sim.z = sim.pz = h.z + h.r * 0.62;
    const laps = sim.stats.laps;
    const seen: SimEvent[] = [];
    for (let i = 0; i < 20 && sim.stats.laps === laps; i++) seen.push(...alone(sim, 1, (s) => circle(s, hill)));
    return seen;
  };
  const blast = (sim: Sim, hill: number): number => {
    const { laps } = sim.stats;
    const h = sim.hills[hill]!;
    sim.x = sim.px = h.x;
    sim.z = sim.pz = h.z + h.r * 0.62;
    while (sim.stats.laps === laps) alone(sim, 1 / 60, (s) => circle(s, hill));
    return sim.waves.find((w) => w.kind === 'lap')!.damage / sim.might;
  };
  it('makes each new hill’s blast bigger, and all six set off the lot and pay a card', () => {
    const sim = onHill(0);
    const one = blast(sim, 0);
    sim.heat.fill(0);
    expect(blast(sim, 1)).toBeGreaterThan(one * 1.15);
    const cards = [...sim.weapons.values(), ...sim.passives.values()].reduce((a, b) => a + b, 0);
    let last: SimEvent[] = [];
    for (const i of [2, 3, 4, 5]) { sim.waves.length = 0; last = hop(sim, i); }
    expect(last).toContainEqual(expect.objectContaining({ t: 'reel', n: 6, full: true }));
    expect(sim.stats).toMatchObject({ reel: 6, reels: 1 });
    expect(sim.reel.hills).toEqual([]);
    alone(sim, 0.1, () => ({ x: 0, z: 0, leap: false }));
    expect([...sim.weapons.values(), ...sim.passives.values()].reduce((a, b) => a + b, 0)).toBeGreaterThan(cards);
  });
  it('counts each hill once', () => {
    const sim = onHill(0);
    hop(sim, 0);
    hop(sim, 0);
    expect(sim.reel.hills).toEqual([0]);
  });
  it('is over when he falls, or takes too long about it', () => {
    const fell = onHill(0);
    hop(fell, 0);
    hop(fell, 1);
    expect(alone(fell, 3, (s) => backwards(s, 1))).toContainEqual({ t: 'reelend', n: 2 });
    const slow = onHill(0);
    hop(slow, 0);
    expect(slow.reel.hills).toHaveLength(1);
    alone(slow, 12, () => ({ x: 0, z: 0, leap: false }));
    expect(slow.reel.hills).toHaveLength(0);
  });
  it('waits for him while he is going well on a new hill', () => {
    const sim = onHill(0);
    hop(sim, 0);
    sim.x = sim.px = sim.hills[1]!.x;
    sim.z = sim.pz = sim.hills[1]!.z + sim.hills[1]!.r * 0.62;
    alone(sim, 1, (s) => circle(s, 1));
    const left = sim.reel.t;
    alone(sim, 1, (s) => circle(s, 1));
    expect(sim.reel.t).toBeCloseTo(left, 1);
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
    const b = sim.boss!;
    b.x = h.x;
    b.z = h.z + h.r + 8;
    const seen = alone(sim, 7, () => ({ x: 0, z: 0, leap: false }));
    expect(seen.some((e) => e.t === 'beached')).toBe(true);
    b.mode = 'beached';
    const before = b.hp;
    sim.hitBoss(10, 'test');
    expect(before - b.hp).toBe(10 * BUS.beachedDamage);
  });
  it('does not get stuck on the flat', () => {
    const sim = lineUp(10, 20);
    const b = sim.boss!;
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
    sim.hitBoss(1e9, 'test');
    expect(sim.over).toBe('won');
    const t = sim.time;
    sim.step({ x: 1, z: 0, leap: false });
    expect(sim.time).toBe(t);
  });
});

describe('the Cailleach', () => {
  const meet = (): Sim => {
    const sim = new Sim(4, { place: 'corrie' });
    sim.time = BOSS_AT;
    sim.weapons.clear();
    sim.maxHp = sim.hp = 1e6;
    sim.step({ x: 0, z: 0, leap: false });
    return sim;
  };
  it('goes to a lit cairn and puts it out', () => {
    const sim = meet();
    sim.lit[0] = true;
    const h = sim.hills[0]!;
    sim.boss!.x = h.x + 8;
    sim.boss!.z = h.z;
    const seen = alone(sim, 8, () => ({ x: 0, z: 0, leap: false }));
    expect(seen.some((e) => e.t === 'snuff' && e.hill === 0)).toBe(true);
    expect(sim.lit[0]).toBe(false);
  });
  it('shrugs off blows until a lap thaws her', () => {
    const sim = meet();
    const b = sim.boss!;
    const loss = (): number => {
      const was = b.hp;
      sim.hitBoss(100, 'test');
      return was - b.hp;
    };
    expect(loss()).toBeCloseTo(100 * CAILLEACH.frozenDamage);
    const h = sim.hills[0]!;
    b.x = h.x;
    b.z = h.z - h.r;
    sim.x = sim.px = h.x;
    sim.z = sim.pz = h.z + h.r * 0.62;
    // Hold her there while the lap is run.
    const seen = alone(sim, 9, (s) => {
      if (b.thaw <= 0) { b.x = h.x; b.z = h.z - h.r - 3; b.mode = 'walk'; b.next = 9; s.marks.length = s.rings.length = 0; }
      return circle(s, 0);
    });
    expect(seen.some((e) => e.t === 'thaw')).toBe(true);
    b.thaw = 1;
    expect(loss()).toBeCloseTo(100 * CAILLEACH.thawedDamage);
  });
  it('throws a ring of frost you can leap', () => {
    const run = (leap: boolean): number => {
      const sim = meet();
      const b = sim.boss!;
      b.x = sim.x + 6;
      b.z = sim.z;
      b.next = 99;
      sim.rings.push({ x: b.x, z: b.z, r: 1.5, max: 17, hit: 0 });
      alone(sim, 0.8, () => ({ x: 0, z: 0, leap: leap && sim.rings[0] !== undefined && bossGap(b, sim.x, sim.z) - sim.rings[0].r < 1 }));
      return sim.stats.taken;
    };
    expect(run(false)).toBeGreaterThan(0);
    expect(run(true)).toBe(0);
  });
});

const still = (): Input => ({ x: 0, z: 0, leap: false });

describe('the tide', () => {
  it('comes in on its own and goes out when you go round a hill', () => {
    const sim = onHill(1, { place: 'strand' });
    const h = sim.hills[1]!;
    const seen = alone(sim, TIDE.first + TIDE.turn + 1, still);
    expect(seen.filter((e) => e.t === 'tidein')).toHaveLength(1);
    expect(sim.tide.y).toBe(TIDE.high);
    sim.x = sim.px = h.x;
    sim.z = sim.pz = h.z + h.r * 0.62;
    const lap = alone(sim, 10, (s) => circle(s, 1));
    expect(lap.some((e) => e.t === 'tideout')).toBe(true);
    expect(sim.tide.y).toBeLessThan(TIDE.high);
  });
  it('slows everybody who wades but the Drookit Haggis', () => {
    const run = (breed: 'classic' | 'drookit'): number => {
      const sim = new Sim(1, { place: 'strand', breed });
      sim.tide = { mode: 'in', t: 99, y: TIDE.high };
      sim.x = sim.px = 0;
      sim.z = sim.pz = 0;
      for (let i = 0; i < 6.28 * 10 && !sim.wet(sim.x, sim.z); i++) { sim.x = Math.cos(i / 5) * i * 0.5; sim.z = Math.sin(i / 5) * i * 0.5; }
      expect(sim.wet(sim.x, sim.z)).toBe(true);
      const [x, z] = [sim.x, sim.z];
      alone(sim, 0.8, () => ({ x: 1, z: 0, leap: false }));
      return Math.hypot(sim.x - x, sim.z - z);
    };
    expect(run('drookit')).toBeGreaterThan(run('classic') * 1.1);
  });
  it('is only at the shore', () => {
    for (const place of ['brae', 'corrie'] as const) {
      const sim = new Sim(1, { place });
      expect(alone(sim, 60, still).some((e) => e.t === 'tidein')).toBe(false);
    }
  });
});

describe('the Stoor Worm', () => {
  const meet = (): Sim => {
    const sim = new Sim(5, { place: 'strand' });
    sim.time = BOSS_AT;
    sim.weapons.clear();
    sim.maxHp = sim.hp = 1e6;
    sim.step(still());
    return sim;
  };
  it('is hard to hurt till the tide leaves it on the sand', () => {
    const sim = meet();
    alone(sim, TIDE.turn + 1, still);
    const b = sim.boss!;
    expect(b.kind).toBe('worm');
    expect(sim.tide.y).toBeGreaterThan(0);
    const loss = (): number => { const was = b.hp; sim.hitBoss(100, 'test'); return was - b.hp; };
    const wet = loss();
    const h = sim.hills[0]!;
    sim.x = sim.px = h.x;
    sim.z = sim.pz = h.z + h.r * 0.62;
    const seen = alone(sim, 9, (s) => circle(s, 0));
    expect(seen.some((e) => e.t === 'beached')).toBe(true);
    b.mode = 'beached';
    expect(loss()).toBeGreaterThan(wet * 3);
  });
  it('gets its water back in the end', () => {
    const sim = meet();
    alone(sim, 5, still);
    sim.tide.mode = 'going';
    alone(sim, 4, still);
    expect(sim.boss!.mode).toBe('beached');
    alone(sim, TIDE.dry + TIDE.turn + 2, still);
    expect(sim.boss!.mode).not.toBe('beached');
  });
  it('keeps every hump on the moor', () => {
    const sim = meet();
    alone(sim, 25, (s) => circle(s, 2));
    expect(sim.boss!.humps).toHaveLength(WORM.humps);
    for (const h of sim.boss!.humps) expect(Math.hypot(h.x, h.z)).toBeLessThan(95);
  });
});

describe('the big one half way through', () => {
  it('turns up on every moor, and gives a card for nothing when it goes', () => {
    for (const place of PLACE_IDS) {
      const sim = new Sim(6, { place });
      sim.time = CHIEF.at;
      sim.weapons.clear();
      sim.maxHp = sim.hp = 1e6;
      sim.step(still());
      expect(sim.events.some((e) => e.t === 'chief')).toBe(true);
      const { who, max } = sim.chief!;
      expect(who.hp).toBe(max);
      const level = sim.level;
      sim.hit(who, 1e6, 0, 0, 'test');
      const seen: SimEvent[] = [];
      for (let i = 0; i < 240 && !sim.offer; i++) { sim.step(still()); seen.push(...sim.events.splice(0)); }
      expect(sim.chief).toBeNull();
      expect(seen.some((e) => e.t === 'gift')).toBe(true);
      expect(sim.free).toBe(true);
      expect(sim.offer!.length).toBeGreaterThan(0);
      sim.choose(sim.offer![0]!);
      expect(sim.offer).toBeNull();
      expect(sim.level).toBe(level);
    }
  });
});

describe('going on', () => {
  it('makes every boss lose the rag at half health, once', () => {
    for (const place of PLACE_IDS) {
      const sim = new Sim(7, { place });
      sim.time = BOSS_AT;
      sim.step(still());
      const b = sim.boss!;
      b.hp = b.maxHp * 0.501;
      sim.events.length = 0;
      for (let i = 0; i < 5; i++) sim.hitBoss(100, 'test');
      expect(sim.events.filter((e) => e.t === 'rage')).toHaveLength(1);
      expect(b.raged).toBe(true);
    }
  });
  it('lets you stay out after a win, for somebody worse', () => {
    const sim = new Sim(8);
    sim.stayOut();
    expect(sim.dawn).toBe(0);
    sim.time = BOSS_AT;
    sim.step(still());
    const first = sim.boss!.maxHp;
    sim.boss!.hp = 1;
    sim.hitBoss(1e6, 'test');
    expect(sim.over).toBe('won');
    expect(sim.next).toBe('cailleach');
    sim.stayOut();
    expect(sim.over).toBe('');
    expect(sim.boss).toBeNull();
    expect(sim.bossAt - sim.time).toBeCloseTo(LATE.every);
    sim.time = sim.bossAt;
    sim.step(still());
    expect(sim.boss!.kind).toBe('cailleach');
    expect(sim.boss!.maxHp).toBeCloseTo(CAILLEACH.hp * (1 + LATE.worse));
    expect(first).toBe(BUS.hp);
  });
  it('halves the hurt when it is gentle', () => {
    const run = (gentle: boolean): number => {
      const sim = new Sim(3);
      sim.gentle = gentle;
      sim.weapons.clear();
      for (let i = 0; i < 6; i++) sim.spawn('tourist', sim.x + 1, sim.z - 1 + i * 0.3);
      for (let i = 0; i < 20; i++) sim.step(still());
      return sim.stats.taken;
    };
    expect(run(false)).toBeGreaterThan(0);
    expect(run(true)).toBeCloseTo(run(false) / 2);
  });
  it('gives the Drookit Haggis a second leap in the air, and nobody else', () => {
    const leaps = (breed: 'classic' | 'drookit'): number => {
      const sim = new Sim(1, { breed });
      let up = false;
      return alone(sim, 0.7, () => ({ x: 0, z: 0, leap: (up = !up) })).filter((e) => e.t === 'leap').length;
    };
    expect(leaps('classic')).toBe(1);
    expect(leaps('drookit')).toBe(2);
  });
});

describe('winter', () => {
  it('is slippy on the loch and not beside it', () => {
    const slide = (x: number, z: number): number => {
      const sim = new Sim(1, { place: 'corrie' });
      sim.x = sim.px = x;
      sim.z = sim.pz = z;
      sim.vx = 8;
      const from = sim.x;
      alone(sim, 1, () => ({ x: 0, z: 0, leap: false }));
      return sim.x - from;
    };
    const { x, z } = PLACES.corrie.loch;
    expect(terrain(PLACES.corrie).onIce(x, z)).toBe(true);
    expect(slide(x, z)).toBeGreaterThan(slide(-8, 48) * 2);
  });
  it('blows, but only up here', () => {
    const blown = (place: 'brae' | 'corrie'): boolean => alone(new Sim(1, { place }), 40, () => ({ x: 0, z: 0, leap: false })).some((e) => e.t === 'gust');
    expect(blown('corrie')).toBe(true);
    expect(blown('brae')).toBe(false);
  });
});

describe("Gran's list", () => {
  it('starts with one haggis, one moor, and the two new weapons still to find', () => {
    expect(unlocked([])).toMatchObject({ breeds: ['classic'], places: ['brae'], locked: ['shinty', 'collie'], dreich: false });
  });
  it('gives everything once the list is done', () => {
    const all = unlocked(DEEDS.map((d) => d.id));
    expect([...all.breeds].sort()).toEqual([...BREED_IDS].sort());
    expect(all.places).toEqual(PLACE_IDS);
    expect(all.locked).toEqual([]);
  });
  it('never offers a card that is still to find', () => {
    const sim = new Sim(3, { locked: ['shinty', 'collie'] });
    for (let i = 0; i < 200; i++) for (const k of sim.rollCards()) expect(['shinty', 'collie']).not.toContain(k);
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
      for (const k of cards) expect(sim.levelOf(k)).toBeLessThan(CARDS[k].weapon && sim.ripe(k as WeaponKey) ? GREAT : CARDS[k].levels.length);
      sim.offer = cards;
      sim.choose(cards[i % cards.length]!);
      sim.offer = null;
      expect(sim.weapons.size).toBeLessThanOrEqual(WEAPON_SLOTS);
    }
    expect(sim.rollCards()).toEqual([]);
  });
});

describe('Health and Safety', () => {
  const sent = (): Sim => {
    const sim = new Sim(3);
    sim.lit[1] = true;
    sim.time = WARDEN.first;
    sim.step({ x: 0, z: 0, leap: false });
    return sim;
  };
  it('comes for a lit fire and puts it out if left to it', () => {
    const sim = sent();
    expect(sim.warden?.hill).toBe(1);
    let secs = 0;
    while (sim.warden && secs < 30) {
      sim.hp = sim.maxHp;
      sim.offer = null;
      sim.step({ x: 0, z: 0, leap: false });
      secs += TICK;
    }
    expect(secs).toBeGreaterThan(8);
    expect(sim.lit[1]).toBe(false);
  });
  it('leaves the fire alone if you see to him first', () => {
    const sim = sent();
    sim.events.length = 0;
    sim.hit(sim.warden!.who, 1e6, 0, 0, 'ram');
    sim.step({ x: 0, z: 0, leap: false });
    expect(sim.warden).toBeNull();
    expect(sim.lit[1]).toBe(true);
    expect(sim.events.some((e) => e.t === 'saved')).toBe(true);
  });
  it('stays at home when nothing is lit', () => {
    const sim = new Sim(3);
    sim.time = WARDEN.first;
    sim.step({ x: 0, z: 0, leap: false });
    expect(sim.warden).toBeNull();
  });
  it('makes him stronger for every fire that is burning', () => {
    const sim = new Sim(3);
    const before = sim.might;
    sim.lit[0] = sim.lit[4] = true;
    expect(sim.might / before).toBeCloseTo(1 + 2 * FIRE_MIGHT);
  });
});

describe('great weapons', () => {
  const full = (k: WeaponKey): Sim => {
    const sim = new Sim(4);
    sim.weapons.clear();
    sim.weapons.set(k, WEAPON_MAX);
    return sim;
  };
  const weapons = CARD_KEYS.filter((k) => CARDS[k].weapon) as WeaponKey[];
  it('needs the right thing in the other pocket, and is then always offered', () => {
    for (const k of weapons) {
      const sim = full(k);
      expect(sim.rollCards(), k).not.toContain(k);
      sim.passives.set(CARDS[k].great!.with, 1);
      for (let i = 0; i < 20; i++) expect(sim.rollCards(), k).toContain(k);
      sim.offer = [k];
      sim.choose(k);
      expect(sim.weapons.get(k)).toBe(GREAT);
      expect(sim.stats.greats).toBe(1);
      expect(sim.rollCards()).not.toContain(k);
    }
  });
  it('asks for something different for each weapon', () => {
    expect(new Set(weapons.map((k) => CARDS[k].great!.with)).size).toBe(weapons.length);
  });
  it('hits harder than the one before it', () => {
    // Each one alone with a crowd that never thins out much, late enough for it to matter.
    const dealt = (k: WeaponKey, level: number): number => {
      let sum = 0;
      for (const seed of [1, 2, 3]) {
        const sim = new Sim(seed);
        sim.weapons.clear();
        sim.weapons.set(k, level);
        sim.lit.fill(true);
        sim.time = 100;
        while (sim.time < 150) {
          sim.hp = sim.maxHp = 1e6;
          sim.offer = null;
          sim.oats = 0;
          sim.step({ ...think(sim, 'sunwise'), leap: true });
          sim.events.length = 0;
        }
        sum += sim.stats.damage[k] ?? 0;
      }
      return sum;
    };
    for (const k of weapons) expect(dealt(k, GREAT), k).toBeGreaterThan(dealt(k, WEAPON_MAX));
  }, 30000);
});

describe('each card for a weapon', () => {
  const weapons = CARD_KEYS.filter((k) => CARDS[k].weapon) as WeaponKey[];
  it('is worth taking against one big thing on its own', () => {
    // The bus on its own, never running out of puff, parked across from him.
    const dealt = (k: WeaponKey, level: number): number => {
      let sum = 0;
      for (const seed of [1, 2, 3, 4]) {
        const sim = new Sim(seed);
        sim.time = BOSS_AT;
        sim.weapons.clear();
        sim.step(still());
        sim.weapons.set(k, level);
        sim.chief = null;
        for (let i = 0; i < 60 * 14; i++) {
          sim.enemies.length = 0;
          sim.hp = sim.maxHp = 1e6;
          sim.offer = null;
          sim.oats = 0;
          const b = sim.boss!;
          b.hp = 1e5;
          b.x = b.px = sim.x + 5;
          b.z = b.pz = sim.z;
          b.heading = Math.PI / 2;
          sim.step(still());
          sim.events.length = 0;
        }
        sum += sim.stats.damage[k] ?? 0;
      }
      return sum;
    };
    for (const k of weapons) for (let l = 2; l <= GREAT; l++) expect(dealt(k, l), `${k} ${l}`).toBeGreaterThanOrEqual(dealt(k, l - 1) * 0.97);
  }, 60000);
});

describe('one of his shouts', () => {
  it('reaches everybody once, near or far', () => {
    for (const away of [0, 0.5, 1, 1.4, 2.5, 5]) {
      const sim = new Sim(4);
      sim.enemies.length = 0;
      sim.weapons.clear();
      const e = sim.spawn('coo', sim.x + 30, sim.z)!;
      e.hp = 1e6;
      sim.waves.push({ x: e.x - away, z: e.z, r: 0.8, max: 9, speed: 19, damage: 10, push: 0, kind: 'pipes' });
      for (let i = 0; i < 40; i++) sim.step(still());
      expect(sim.stats.damage.pipes, `${away} m away`).toBe(10);
    }
  });
});

describe('a crowded moor', () => {
  it('keeps what falls beside you beside you', () => {
    const sim = new Sim(3);
    sim.oatsOut.length = 0;
    for (let i = 0; i < 400; i++) sim.drop(i < 320 ? -40 + (i % 60) : sim.x + 4, i < 320 ? -50 : sim.z, 1);
    expect(sim.oatsOut.reduce((n, o) => n + o.value, 0)).toBe(400);
    sim.drop(sim.oatsOut[0]!.x, sim.oatsOut[0]!.z, 9);
    expect(sim.oatsOut[0]!.value).toBeGreaterThanOrEqual(10);
  });
  it('gets what you call in to you, however long it has lain there', () => {
    for (const age of [0, 30, 120, 300, 600]) {
      const sim = new Sim(3);
      sim.oatsOut = [2, 5, 9, 14].map((d) => ({ x: sim.x + d, z: sim.z, vx: 0, vz: 0, value: 1, t: age, pulled: true, food: false }));
      alone(sim, 1.5, still);
      expect(sim.oatsOut, `${age} seconds old`).toHaveLength(0);
    }
  });
  it('goes easy on you till your first lap', () => {
    const met = (laps: number): number => {
      const sim = new Sim(8);
      sim.stats.laps = laps;
      let n = 0;
      for (let i = 0; i < 60 * 60; i++) {
        sim.hp = sim.maxHp;
        sim.offer = null;
        sim.oats = 0;
        n = Math.max(n, sim.enemies.length + sim.stats.kills);
        sim.step(still());
        sim.events.length = 0;
      }
      return n;
    };
    expect(met(0)).toBeLessThan(met(1) * 0.8);
  });
});

describe('swapping the cards', () => {
  it('never swaps away a great weapon', () => {
    const sim = new Sim(5, { swaps: 1 });
    sim.weapons.set('claymore', WEAPON_MAX);
    sim.passives.set(CARDS.claymore.great!.with as 'kiltpin', 1);
    sim.offer = ['claymore', 'dram', 'boots'];
    sim.swap();
    expect(sim.offer).toHaveLength(3);
    expect(sim.offer).toContain('claymore');
    expect(sim.offer).not.toContain('dram');
  });
  it('gives new ones as often as you are allowed', () => {
    const sim = new Sim(5, { swaps: 1 });
    sim.offer = ['dram'];
    sim.swap();
    expect(sim.offer).toHaveLength(3);
    expect(sim.offer).not.toContain('dram');
    const had = sim.offer;
    sim.swap();
    expect(sim.offer).toBe(had);
  });
});

describe('places to visit', () => {
  const beside = (sim: Sim): void => {
    const step = doorstep(sim.place);
    sim.x = sim.px = step.x;
    sim.z = sim.pz = step.z;
  };
  it('has a pie at Gran’s, then makes you wait for the next', () => {
    const sim = new Sim(2);
    sim.pie = 0;
    sim.hp = 20;
    beside(sim);
    const still: Input = { x: 0, z: 0, leap: false };
    sim.step(still);
    expect(sim.hp).toBeCloseTo(20 + sim.maxHp * PIE.heals, 0);
    expect(sim.stats.pies).toBe(1);
    sim.hp = 20;
    sim.step(still);
    expect(sim.stats.pies).toBe(1);
    expect(sim.pie).toBeGreaterThan(PIE.every - 1);
  });
  it('lets every haggis go round the stones for one bargain', () => {
    for (const place of PLACE_IDS) for (const breed of BREED_IDS) {
      const sim = new Sim(3, { place, breed });
      const { stones } = sim.place;
      sim.x = sim.px = stones.x + STONES.path;
      sim.z = sim.pz = stones.z;
      let secs = 0;
      while (!sim.bargain && secs < 25) {
        sim.enemies.length = 0;
        const dx = sim.x - stones.x;
        const dz = sim.z - stones.z;
        const d = Math.hypot(dx, dz);
        const pull = Math.max(-1, Math.min(1, (STONES.path - d) * 0.6));
        const way = sim.breed.side;
        sim.step({ x: (-dz / d) * way + (dx / d) * pull, z: (dx / d) * way + (dz / d) * pull, leap: false });
        sim.offer = null;
        secs += TICK;
      }
      expect(sim.bargain, `${breed} on ${place}`).toHaveLength(3);
      expect(sim.bargain!.at(-1)).toBe('leave');
      const [k] = sim.bargain!;
      sim.strike(k!);
      expect(sim.deal).toBe(k);
      expect(sim.stones.used).toBe(true);
    }
  });
  it('leaves you as you were if you walk on', () => {
    const sim = new Sim(3);
    sim.bargain = ['stone', 'fey', 'leave'];
    sim.strike('leave');
    expect([sim.bargain, sim.deal, sim.maxHp, sim.stats.bargains]).toEqual([null, null, 100, 0]);
  });
  it('has nothing in the way of the path round the stones', () => {
    for (const p of PLACE_IDS) for (const o of PLACES[p].obstacles) {
      const d = Math.hypot(o.x - PLACES[p].stones.x, o.z - PLACES[p].stones.z);
      if (d > 7) expect(d, p).toBeGreaterThan(STONES.path + 2);
    }
  });
  it('saves you once with the piece in your pocket', () => {
    const sim = new Sim(3, { piece: true });
    sim.hurt(90);
    expect(sim.hp).toBeCloseTo(45);
    expect(sim.piece).toBe(false);
    sim.grace = 0;
    sim.hurt(90);
    expect(sim.over).toBe('dead');
  });
});

describe('today’s run', () => {
  it('is the same for everybody all day, and different tomorrow', () => {
    expect(daily('2026-12-23')).toEqual(daily('2026-12-23'));
    const year = Array.from({ length: 366 }, (_, i) => daily(dayOf(new Date(2026, 11, 1 + i))));
    year.forEach((d, i) => { if (i > 0) expect(`${d.breed} ${d.place}`).not.toBe(`${year[i - 1]!.breed} ${year[i - 1]!.place}`); });
    year.forEach((d, i) => { if (i > 0) expect(d.twist).not.toBe(year[i - 1]!.twist); });
    const month = Array.from({ length: 60 }, (_, i) => daily(dayOf(new Date(2026, 11, 1 + i))));
    expect(new Set(month.map((d) => d.seed)).size).toBe(60);
    expect(new Set(month.map((d) => d.twist)).size).toBe(TWIST_KEYS.length);
    expect(new Set(month.map((d) => d.breed)).size).toBe(BREED_IDS.length);
    expect(new Set(month.map((d) => d.place)).size).toBe(PLACE_IDS.length);
  });
  it('plays through with every twist', () => {
    for (const twist of TWIST_KEYS) {
      const sim = new Sim(6, { twist });
      playRun(sim, 'sunwise', 60);
      expect(sim.time, twist).toBeGreaterThan(20);
      expect(Number.isFinite(sim.x + sim.hp), twist).toBe(true);
    }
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
    const mean = (bot: BotKind): number => [1, 2, 3].reduce((a, s) => a + finish(s, bot, 240).time, 0) / 3;
    const still = mean('still');
    const flat = mean('flat');
    const sunwise = mean('sunwise');
    expect(flat).toBeGreaterThan(still);
    expect(sunwise).toBeGreaterThan(flat * 1.8);
  }, 30000);
});

describe('the moor', () => {
  it('has no tree or stone standing in a lap', () => {
    for (const p of PLACE_IDS) for (const h of PLACES[p].hills) for (const o of PLACES[p].obstacles) {
      expect(Math.hypot(o.x - h.x, o.z - h.z), `${o.kind} on ${h.name}`).toBeGreaterThan(h.r * 0.8);
    }
  });
  it('gives heights and slopes that agree', () => {
    const g = terrain(PLACES.brae);
    for (let i = 0; i < 200; i++) {
      const x = ((i * 37) % 160) - 80;
      const z = ((i * 71) % 160) - 80;
      expect(g.gradX(x, z)).toBeCloseTo((g.height(x + 0.5, z) - g.height(x - 0.5, z)) / 1, 0);
    }
  });
});
