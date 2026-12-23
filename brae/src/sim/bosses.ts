/** What turns up at four minutes. Each one is beaten with a hill, but not the same way. */
import { BUS, CAILLEACH, DREICH, HAGGIS, LATE, PAIR, WORM } from './data.ts';
import type { Sim } from './sim.ts';
import { WORLD_R } from './terrain.ts';
import type { BossKind } from './terrain.ts';
import { comeIn } from './tide.ts';

export interface Boss {
  kind: BossKind;
  x: number; y: number; z: number; px: number; py: number; pz: number;
  heading: number;
  hp: number;
  maxHp: number;
  mode: 'cruise' | 'aim' | 'charge' | 'beached' | 'reverse' | 'walk' | 'slam' | 'snuff' | 'kneel' | 'swim';
  t: number;
  speed: number;
  flash: number;
  cut: number;
  charges: number;
  /** Seconds of thaw left. The Cailleach is only soft while it lasts. */
  thaw: number;
  /** The cairn she is after, or -1. */
  hill: number;
  next: number;
  /** Past half way, and not happy about it. */
  raged: boolean;
  /** The worm's humps, from the neck back. */
  humps: { x: number; z: number; px: number; pz: number }[];
}

export function newBoss(sim: Sim, x: number, z: number, kind: BossKind = sim.place.boss): Boss {
  const hp = { bus: BUS, cailleach: CAILLEACH, worm: WORM }[kind].hp * (sim.dreich ? DREICH.boss : 1) * (1 + LATE.worse * sim.beaten) * (sim.pal ? PAIR.boss : 1);
  const y = sim.ground.height(x, z);
  const back = Math.atan2(z - sim.z, x - sim.x);
  if (kind === 'worm') comeIn(sim);
  return {
    kind, x, y, z, px: x, py: y, pz: z, heading: Math.atan2(sim.z - z, sim.x - x), hp, maxHp: hp,
    mode: kind === 'bus' ? 'cruise' : kind === 'worm' ? 'swim' : 'walk', t: kind === 'worm' ? 4 : 1.6, speed: kind === 'cailleach' ? 0 : 6, flash: 0, cut: 0, charges: 0, thaw: 0, hill: -1, next: 3, raged: false,
    humps: kind === 'worm' ? Array.from({ length: WORM.humps }, (_, i) => {
      const hx = x + Math.cos(back) * WORM.gap * (i + 1);
      const hz = z + Math.sin(back) * WORM.gap * (i + 1);
      return { x: hx, z: hz, px: hx, pz: hz };
    }) : [],
  };
}

/** The part of it closest to a point, for anything aiming at it. */
export function bossSpot(b: Boss, x: number, z: number): { x: number; z: number } {
  let best: { x: number; z: number } = b;
  let least = Math.hypot(x - b.x, z - b.z) - WORM.head;
  if (b.kind === 'worm') for (const h of b.humps) {
    const d = Math.hypot(x - h.x, z - h.z) - WORM.hump;
    if (d < least) { least = d; best = h; }
  }
  return { x: best.x, z: best.z };
}
export function bossGap(b: Boss, x: number, z: number): number {
  if (b.kind === 'cailleach') return Math.hypot(x - b.x, z - b.z) - CAILLEACH.radius;
  if (b.kind === 'worm') {
    let gap = Math.hypot(x - b.x, z - b.z) - WORM.head;
    for (const h of b.humps) gap = Math.min(gap, Math.hypot(x - h.x, z - h.z) - WORM.hump);
    return gap;
  }
  const c = Math.cos(b.heading);
  const s = Math.sin(b.heading);
  const lx = Math.abs((x - b.x) * c + (z - b.z) * s) - BUS.halfLength;
  const lz = Math.abs(-(x - b.x) * s + (z - b.z) * c) - BUS.halfWidth;
  return Math.hypot(Math.max(0, lx), Math.max(0, lz)) + Math.min(0, Math.max(lx, lz));
}

export function hitBoss(sim: Sim, damage: number, by: string): void {
  const b = sim.boss;
  if (!b || sim.over) return;
  const soft = b.kind === 'bus' ? (b.mode === 'beached' ? BUS.beachedDamage : 1) : b.kind === 'worm' ? (b.mode === 'beached' ? WORM.dryDamage : WORM.wetDamage) : b.thaw > 0 ? CAILLEACH.thawedDamage : CAILLEACH.frozenDamage;
  const n = damage * soft;
  sim.stats.damage[by] = (sim.stats.damage[by] ?? 0) + n;
  b.hp -= n;
  b.flash = 0.1;
  if (b.hp > 0) {
    if (!b.raged && b.hp < b.maxHp / 2) rage(sim, b);
    return;
  }
  b.hp = 0;
  sim.over = 'won';
  sim.beaten++;
  sim.beat = b.kind;
  sim.events.push({ t: 'win' });
}

/** Half way there. It gets faster, meaner, and it stops travelling alone. */
function rage(sim: Sim, b: Boss): void {
  b.raged = true;
  sim.events.push({ t: 'rage' });
  const n = b.kind === 'bus' ? 14 : b.kind === 'worm' ? 5 : 3;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = b.x + Math.cos(a) * 6;
    const z = b.z + Math.sin(a) * 6;
    if (Math.hypot(x, z) < WORLD_R) sim.spawn(b.kind === 'bus' ? 'tourist' : b.kind === 'worm' ? 'jet' : 'snowman', x, z);
  }
}

/** A cairn's blast has reached her. */
export function thaw(sim: Sim): void {
  const b = sim.boss;
  if (b?.kind !== 'cailleach') return;
  if (b.thaw <= 0) sim.events.push({ t: 'thaw' });
  b.thaw = CAILLEACH.thawTime * (sim.pal ? PAIR.thaw : 1);
  b.mode = 'kneel';
  b.t = CAILLEACH.kneelTime;
}

export function stepBoss(sim: Sim, dt: number): void {
  const b = sim.boss;
  if (b) {
    b.px = b.x; b.py = b.y; b.pz = b.z;
    b.flash = Math.max(0, b.flash - dt);
    b.cut = Math.max(0, b.cut - dt);
    b.t -= dt;
    const step = { bus: stepBus, cailleach: stepCailleach, worm: stepWorm }[b.kind];
    const touch = { bus: touchBus, cailleach: touchCailleach, worm: touchWorm }[b.kind];
    const facing = b.heading;
    // It goes for whichever of them is nearer.
    if (sim.closer(b.x, b.z) === sim) step(sim, b, dt);
    else sim.asPal(() => step(sim, b, dt));
    sim.each(() => { if (bossGap(b, sim.x, sim.z) < HAGGIS.radius) touch(sim, b, dt, facing); });
  }
  stepFrost(sim, dt);
}

function turnTo(b: Boss, x: number, z: number, most: number): void {
  let turn = Math.atan2(z - b.z, x - b.x) - b.heading;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  b.heading += Math.sign(turn) * Math.min(Math.abs(turn), most);
}

function stepBus(sim: Sim, b: Boss, dt: number): void {
  const g = sim.ground;
  const dx = sim.x - b.x;
  const dz = sim.z - b.z;
  const d = Math.hypot(dx, dz) || 1;
  const angry = b.raged;
  const hx = Math.cos(b.heading);
  const hz = Math.sin(b.heading);
  const grade = hx * g.gradX(b.x + hx * 2, b.z + hz * 2) + hz * g.gradZ(b.x + hx * 2, b.z + hz * 2);
  let want = 0;
  if (b.mode === 'cruise') {
    turnTo(b, sim.x, sim.z, 1.7 * dt);
    want = BUS.cruiseSpeed / (1 + Math.max(0, grade) * 3);
    if (b.t <= 0 && d < 36) {
      b.mode = 'aim';
      b.t = BUS.aimTime * (angry ? 0.75 : 1);
      sim.events.push({ t: 'busaim' });
    }
  } else if (b.mode === 'aim') {
    if (b.t > 0.32) turnTo(b, sim.x, sim.z, 3.4 * dt);
    if (b.t <= 0) {
      b.mode = 'charge';
      b.t = BUS.chargeTime;
      b.charges++;
      sim.events.push({ t: 'buscharge' });
    }
  } else if (b.mode === 'charge') {
    want = BUS.chargeSpeed * (angry ? 1.12 : 1);
    if (grade > BUS.beachGrade && b.speed > 12) {
      b.mode = 'beached';
      b.t = BUS.beachedTime;
      b.speed = 0;
      sim.stats.beached++;
      sim.events.push({ t: 'beached' });
      for (let i = 0; i < 6; i++) {
        sim.spawn('tourist', b.x - hz * 2.6 + sim.rng.range(-3, 3) * hx, b.z + hx * 2.6 + sim.rng.range(-3, 3) * hz);
      }
    } else if (b.t <= 0 || Math.hypot(b.x + hx * 6, b.z + hz * 6) > WORLD_R) {
      const again = angry && b.charges % 3 !== 0;
      b.mode = again ? 'aim' : 'cruise';
      b.t = again ? 0.95 : 2.1;
      if (again) sim.events.push({ t: 'busaim' });
    }
  } else if (b.mode === 'beached') {
    if (b.t <= 0) { b.mode = 'reverse'; b.t = 0.9; }
  } else {
    want = -9;
    if (b.t <= 0) { b.mode = 'cruise'; b.t = 1.6; }
  }
  b.speed += (want - b.speed) * Math.min(1, (b.mode === 'charge' ? 3.4 : 4.5) * dt);
  if (b.mode === 'beached') b.speed = 0;
  b.x += hx * b.speed * dt;
  b.z += hz * b.speed * dt;
  const out = Math.hypot(b.x, b.z);
  if (out > WORLD_R - 2) { b.x *= (WORLD_R - 2) / out; b.z *= (WORLD_R - 2) / out; }
  b.y = Math.max(g.height(b.x, b.z), sim.tide.y - 0.3);

  // It is not careful with its own passengers.
  if (Math.abs(b.speed) > 7) {
    sim.near(b.x, b.z, 5, (e) => {
      if (bossGap(b, e.x, e.z) < e.r) sim.hit(e, 400, hx * 16 - hz * 6, hz * 16 + hx * 6, 'bus');
    });
  }
}
/** `facing` is which way it pointed before it moved. With `px` and `pz` that says which side of it he was on. */
function touchBus(sim: Sim, b: Boss, dt: number, facing: number): void {
  if (!barge(sim, b, b.mode === 'beached') && Math.abs(b.speed) > 5 && sim.grace <= 0 && !(sim.airborne && sim.y > b.y + 2.6)) {
    sim.hurt(BUS.damage * (b.mode === 'charge' ? 1.25 : 0.8) * sim.wrath);
    sim.grace = Math.max(sim.grace, 0.9);
  }
  // Solid either way.
  const hx = Math.cos(facing);
  const hz = Math.sin(facing);
  const side = (b.px - sim.x) * -hz + (b.pz - sim.z) * hx > 0 ? -1 : 1;
  const slip = Math.abs(b.speed) * 0.7 + 5;
  sim.x += -hz * side * slip * dt;
  sim.z += hx * side * slip * dt;
}

/** Rolling or running flat out into the boss. True if it was the haggis doing the hitting. */
function barge(sim: Sim, b: Boss, soft: boolean): boolean {
  if (!(sim.tumble > 0 || (sim.tilting && soft))) return false;
  if (b.cut <= 0) {
    b.cut = 0.5;
    const roll = sim.tumble > 0;
    sim.hitBoss(70 * (roll ? sim.breed.tumble : 1) * sim.might * (1 + sim.level * 0.05), roll ? 'tumble' : 'ram');
    sim.events.push({ t: 'ram', x: sim.x, z: sim.z, v: 2 });
  }
  return true;
}

/**
 * She walks from fire to fire, putting them out. Weapons hardly mark her while she
 * is frozen; the blast from a lap brings her to her knees and thaws her.
 */
function stepCailleach(sim: Sim, b: Boss, dt: number): void {
  const g = sim.ground;
  const C = CAILLEACH;
  const angry = b.raged;
  const d = Math.hypot(sim.x - b.x, sim.z - b.z) || 1;
  b.thaw = Math.max(0, b.thaw - dt);
  b.next -= dt;
  let want = 0;
  if (b.mode === 'walk') {
    if (b.hill < 0 || !sim.lit[b.hill]) {
      b.hill = -1;
      let near = Infinity;
      sim.hills.forEach((h, i) => {
        const away = Math.hypot(h.x - b.x, h.z - b.z);
        if (sim.lit[i] && away < near) { near = away; b.hill = i; }
      });
    }
    const h = sim.hills[b.hill];
    const tx = h ? h.x : sim.x;
    const tz = h ? h.z : sim.z;
    turnTo(b, tx, tz, 2.2 * dt);
    // She lets nobody get too far from her.
    want = C.speed * (angry ? 1.25 : 1) * (d > 34 ? 2.4 : 1);
    if (h && Math.hypot(tx - b.x, tz - b.z) < 2.6) {
      b.mode = 'snuff';
      b.t = C.snuffTime;
      sim.events.push({ t: 'snuffing' });
    } else if (b.next <= 0 && d < 24) attack(sim, b, d, angry);
  } else if (b.mode === 'snuff') {
    if (b.t <= 0) {
      const h = sim.hills[b.hill]!;
      sim.lit[b.hill] = false;
      sim.heat[b.hill] = 0;
      sim.rings.push({ x: h.x, z: h.z, r: 1.5, max: C.ringMax, hit: 0 });
      sim.events.push({ t: 'snuff', hill: b.hill, x: h.x, z: h.z });
      b.hill = -1;
      b.mode = 'walk';
      b.next = Math.max(b.next, 1.6);
    }
  } else if (b.mode === 'slam') {
    if (b.t > 0.3) turnTo(b, sim.x, sim.z, 2.5 * dt);
    if (b.t <= 0) {
      sim.rings.push({ x: b.x, z: b.z, r: 1.5, max: C.ringMax, hit: 0 });
      if (angry) sim.rings.push({ x: b.x, z: b.z, r: -5, max: C.ringMax, hit: 0 });
      sim.events.push({ t: 'slam' });
      b.mode = 'walk';
      b.next = angry ? 2.6 : 3.6;
    }
  } else if (b.t <= 0) b.mode = 'walk';

  b.speed += (want - b.speed) * Math.min(1, 4 * dt);
  b.x += Math.cos(b.heading) * b.speed * dt;
  b.z += Math.sin(b.heading) * b.speed * dt;
  b.y = g.height(b.x, b.z);
}
function touchCailleach(sim: Sim, b: Boss): void {
  const C = CAILLEACH;
  if (!barge(sim, b, b.thaw > 0) && sim.grace <= 0 && b.mode !== 'kneel' && !(sim.airborne && sim.y > b.y + 4)) sim.hurt(C.damage * sim.wrath);
  const gap = C.radius + HAGGIS.radius;
  const d = Math.hypot(sim.x - b.x, sim.z - b.z) || 1;
  sim.x = b.x + ((sim.x - b.x) / d) * gap;
  sim.z = b.z + ((sim.z - b.z) / d) * gap;
}

/**
 * The Stoor Worm. It owns whatever is under water and can't touch what isn't. Up on
 * a hill it can only spit at you, and a lap of one leaves it lying on the sand.
 */
function stepWorm(sim: Sim, b: Boss, dt: number): void {
  const W = WORM;
  const dx = sim.x - b.x;
  const dz = sim.z - b.z;
  const d = Math.hypot(dx, dz) || 1;
  const dry = sim.tide.y < -0.35;
  if (dry && b.mode !== 'beached') {
    b.mode = 'beached';
    sim.stats.beached++;
    sim.events.push({ t: 'beached' });
  }
  const hx = Math.cos(b.heading);
  const hz = Math.sin(b.heading);
  const ashore = (x: number, z: number): boolean => sim.ground.height(x, z) > sim.tide.y + 0.5;
  // Swimming, it keeps off the sand, so a lap above the water is a lap it can only spit at.
  const shallow = (x: number, z: number): boolean => sim.ground.height(x, z) > sim.tide.y + (b.mode === 'swim' ? -0.35 : 0.5);
  let want = 0;
  if (b.mode === 'beached') {
    if (!dry && sim.tide.y > 0) { b.mode = 'swim'; b.t = 1.6; }
  } else if (b.mode === 'swim') {
    turnTo(b, sim.x, sim.z, 1.9 * dt);
    want = W.swim * (b.raged ? 1.2 : 1);
    if (ashore(b.x + hx * 4, b.z + hz * 4)) {
      // Round the edge of the island, looking for a way at you.
      b.heading += (b.charges % 2 ? 1 : -1) * 2.7 * dt;
      want *= 0.7;
    }
    if (b.t <= 0 && d < 34) {
      b.charges++;
      if (!ashore(sim.x, sim.z) || (d < 12 && b.charges % 3 === 0)) {
        b.mode = 'aim';
        b.t = W.aimTime * (b.raged ? 0.8 : 1);
        sim.events.push({ t: 'busaim' });
      } else {
        if (d < 17 && b.charges % 2) {
          sim.rings.push({ x: b.x, z: b.z, r: 1.5, max: CAILLEACH.ringMax + 4, hit: 0 });
          sim.events.push({ t: 'slam' });
        } else spit(sim, b.raged ? 7 : 5);
        b.t = b.raged ? 2 : 2.9;
      }
    }
  } else if (b.mode === 'aim') {
    if (b.t > 0.3) turnTo(b, sim.x, sim.z, 3.6 * dt);
    if (b.t <= 0) { b.mode = 'charge'; b.t = W.lungeTime; sim.events.push({ t: 'buscharge' }); }
  } else {
    want = W.lunge;
    if (b.t <= 0 || ashore(b.x + hx * 2.5, b.z + hz * 2.5)) { b.mode = 'swim'; b.t = b.raged ? 1.6 : 2.4; }
  }
  b.speed += (want - b.speed) * Math.min(1, (b.mode === 'charge' ? 5 : 3.5) * dt);
  if (b.mode === 'beached') b.speed = 0;
  // Never up on to the grass.
  const nx = b.x + hx * b.speed * dt;
  const nz = b.z + hz * b.speed * dt;
  if (!shallow(nx, nz) || sim.ground.height(nx, nz) < sim.ground.height(b.x, b.z)) { b.x = nx; b.z = nz; }
  else {
    // Along the shore and a little out to sea, rather than stopping dead with its nose on the sand.
    const gx = sim.ground.gradX(b.x, b.z);
    const gz = sim.ground.gradZ(b.x, b.z);
    const n = Math.hypot(gx, gz) || 1;
    const side = hx * -gz + hz * gx > 0 ? 1 : -1;
    b.x += ((-gz * side - gx * 0.3) / n) * b.speed * dt;
    b.z += ((gx * side - gz * 0.3) / n) * b.speed * dt;
  }
  const out = Math.hypot(b.x, b.z);
  if (out > WORLD_R - 2) { b.x *= (WORLD_R - 2) / out; b.z *= (WORLD_R - 2) / out; }
  b.y = Math.max(sim.ground.height(b.x, b.z), sim.tide.y - 0.4);
  let ax = b.x;
  let az = b.z;
  let gap: number = W.gap + 0.4;
  for (const h of b.humps) {
    h.px = h.x;
    h.pz = h.z;
    const lx = h.x - ax;
    const lz = h.z - az;
    const l = Math.hypot(lx, lz) || 1;
    if (l > gap) {
      h.x = ax + (lx / l) * gap;
      h.z = az + (lz / l) * gap;
    }
    ax = h.x;
    az = h.z;
    gap = W.gap;
  }
  if (b.mode === 'charge') sim.near(b.x, b.z, W.head, (e) => sim.hit(e, 400, hx * 14, hz * 14, 'worm'));
}
function touchWorm(sim: Sim, b: Boss): void {
  const W = WORM;
  const over = sim.airborne && sim.y > b.y + 1.5;
  if (over) return;
  if (!barge(sim, b, b.mode === 'beached') && sim.grace <= 0 && b.mode !== 'beached') {
    sim.hurt(W.damage * (b.mode === 'charge' ? 1.3 : 1) * sim.wrath);
  }
  // Shoved off the nearest bit of it.
  let nearest = { x: b.x, z: b.z, r: W.head as number };
  let least = Math.hypot(sim.x - b.x, sim.z - b.z) - W.head;
  for (const h of b.humps) {
    const l = Math.hypot(sim.x - h.x, sim.z - h.z) - W.hump;
    if (l < least) { least = l; nearest = { x: h.x, z: h.z, r: W.hump }; }
  }
  const l = Math.hypot(sim.x - nearest.x, sim.z - nearest.z) || 1;
  const to = nearest.r + HAGGIS.radius;
  sim.x = nearest.x + ((sim.x - nearest.x) / l) * to;
  sim.z = nearest.z + ((sim.z - nearest.z) / l) * to;
}

/** Where you are going, rather than where you are. */
function spit(sim: Sim, n: number): void {
  for (let i = 0; i < n; i++) {
    const lead = 0.25 + i * 0.22;
    sim.marks.push({ x: sim.x + sim.vx * lead + sim.rng.range(-2.2, 2.2), z: sim.z + sim.vz * lead + sim.rng.range(-2.2, 2.2), t: CAILLEACH.hailTime + i * 0.12 });
  }
  sim.events.push({ t: 'hail' });
}

function attack(sim: Sim, b: Boss, d: number, angry: boolean): void {
  if (d < 13 && b.charges++ % 2 === 0) {
    b.mode = 'slam';
    b.t = CAILLEACH.slamTime;
    return;
  }
  // Hail, where you are going rather than where you are.
  spit(sim, angry ? 7 : 4);
  b.next = angry ? 2.4 : 3.4;
}

function stepFrost(sim: Sim, dt: number): void {
  const C = CAILLEACH;
  const sting = sim.wrath;
  for (const r of sim.rings) {
    r.r += C.ringSpeed * dt;
    sim.each(() => {
      const who = 1 << sim.turn;
      if (r.hit & who || r.r < 0 || Math.abs(Math.hypot(sim.x - r.x, sim.z - r.z) - r.r) > 0.8) return;
      const up = sim.airborne && sim.y - sim.floor(sim.x, sim.z) > 0.45;
      if (up || sim.tumble > 0) return;
      r.hit |= who;
      sim.hurt(C.ringDamage * sting);
    });
  }
  sim.rings = sim.rings.filter((r) => r.r < r.max);
  for (const m of sim.marks) {
    m.t -= dt;
    if (m.t > 0) continue;
    sim.events.push({ t: 'hailhit', x: m.x, z: m.z });
    sim.each(() => { if (Math.hypot(sim.x - m.x, sim.z - m.z) < C.hailRadius && sim.tumble <= 0) sim.hurt(C.hailDamage * sting); });
    // Hail doesn't care who it lands on.
    sim.near(m.x, m.z, C.hailRadius, (e) => sim.hit(e, 60, 0, 0, 'hail'));
  }
  sim.marks = sim.marks.filter((m) => m.t > 0);
}
