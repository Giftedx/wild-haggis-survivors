/** What turns up at four minutes. Each one is beaten with a hill, but not the same way. */
import { BUS, CAILLEACH, DREICH } from './data.ts';
import { HAGGIS } from './data.ts';
import type { Sim } from './sim.ts';
import { WORLD_R } from './terrain.ts';

export interface Boss {
  kind: 'bus' | 'cailleach';
  x: number; y: number; z: number; px: number; py: number; pz: number;
  heading: number;
  hp: number;
  maxHp: number;
  mode: 'cruise' | 'aim' | 'charge' | 'beached' | 'reverse' | 'walk' | 'slam' | 'snuff' | 'kneel';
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
}

export function newBoss(sim: Sim, x: number, z: number): Boss {
  const kind = sim.place.boss;
  const hp = (kind === 'bus' ? BUS.hp : CAILLEACH.hp) * (sim.dreich ? DREICH.boss : 1);
  const y = sim.ground.height(x, z);
  return {
    kind, x, y, z, px: x, py: y, pz: z, heading: Math.atan2(sim.z - z, sim.x - x), hp, maxHp: hp,
    mode: kind === 'bus' ? 'cruise' : 'walk', t: 1.6, speed: kind === 'bus' ? 6 : 0, flash: 0, cut: 0, charges: 0, thaw: 0, hill: -1, next: 3,
  };
}

export function bossGap(b: Boss, x: number, z: number): number {
  if (b.kind === 'cailleach') return Math.hypot(x - b.x, z - b.z) - CAILLEACH.radius;
  const c = Math.cos(b.heading);
  const s = Math.sin(b.heading);
  const lx = Math.abs((x - b.x) * c + (z - b.z) * s) - BUS.halfLength;
  const lz = Math.abs(-(x - b.x) * s + (z - b.z) * c) - BUS.halfWidth;
  return Math.hypot(Math.max(0, lx), Math.max(0, lz)) + Math.min(0, Math.max(lx, lz));
}

export function hitBoss(sim: Sim, damage: number, by: string): void {
  const b = sim.boss;
  if (!b || sim.over) return;
  const soft = b.kind === 'bus' ? (b.mode === 'beached' ? BUS.beachedDamage : 1) : b.thaw > 0 ? CAILLEACH.thawedDamage : CAILLEACH.frozenDamage;
  const n = damage * soft;
  sim.stats.damage[by] = (sim.stats.damage[by] ?? 0) + n;
  b.hp -= n;
  b.flash = 0.1;
  if (b.hp > 0) return;
  b.hp = 0;
  sim.over = 'won';
  sim.events.push({ t: 'win' });
}

/** A cairn's blast has reached her. */
export function thaw(sim: Sim): void {
  const b = sim.boss;
  if (b?.kind !== 'cailleach') return;
  if (b.thaw <= 0) sim.events.push({ t: 'thaw' });
  b.thaw = CAILLEACH.thawTime;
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
    if (b.kind === 'bus') stepBus(sim, b, dt);
    else stepCailleach(sim, b, dt);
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
  const angry = b.hp < b.maxHp * 0.5;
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
  b.y = Math.max(g.height(b.x, b.z), -1);

  // It is not careful with its own passengers.
  if (Math.abs(b.speed) > 7) {
    sim.near(b.x, b.z, 5, (e) => {
      if (bossGap(b, e.x, e.z) < e.r) sim.hit(e, 400, hx * 16 - hz * 6, hz * 16 + hx * 6, 'bus');
    });
  }
  if (bossGap(b, sim.x, sim.z) < HAGGIS.radius) {
    if (!barge(sim, b, b.mode === 'beached') && Math.abs(b.speed) > 5 && sim.grace <= 0 && !(sim.airborne && sim.y > b.y + 2.6)) {
      sim.hurt(BUS.damage * (b.mode === 'charge' ? 1.25 : 0.8) * (sim.dreich ? DREICH.sting : 1));
      sim.grace = Math.max(sim.grace, 0.9);
    }
    // Solid either way.
    const side = -dx * -hz + -dz * hx > 0 ? -1 : 1;
    const slip = Math.abs(b.speed) * 0.7 + 5;
    sim.x += -hz * side * slip * dt;
    sim.z += hx * side * slip * dt;
  }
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
  const angry = b.hp < b.maxHp * 0.5;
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
      sim.rings.push({ x: h.x, z: h.z, r: 1.5, max: C.ringMax, hit: false });
      sim.events.push({ t: 'snuff', hill: b.hill, x: h.x, z: h.z });
      b.hill = -1;
      b.mode = 'walk';
      b.next = Math.max(b.next, 1.6);
    }
  } else if (b.mode === 'slam') {
    if (b.t > 0.3) turnTo(b, sim.x, sim.z, 2.5 * dt);
    if (b.t <= 0) {
      sim.rings.push({ x: b.x, z: b.z, r: 1.5, max: C.ringMax, hit: false });
      if (angry) sim.rings.push({ x: b.x, z: b.z, r: -5, max: C.ringMax, hit: false });
      sim.events.push({ t: 'slam' });
      b.mode = 'walk';
      b.next = angry ? 2.6 : 3.6;
    }
  } else if (b.t <= 0) b.mode = 'walk';

  b.speed += (want - b.speed) * Math.min(1, 4 * dt);
  b.x += Math.cos(b.heading) * b.speed * dt;
  b.z += Math.sin(b.heading) * b.speed * dt;
  b.y = g.height(b.x, b.z);
  if (bossGap(b, sim.x, sim.z) < HAGGIS.radius) {
    if (!barge(sim, b, b.thaw > 0) && sim.grace <= 0 && b.mode !== 'kneel' && !(sim.airborne && sim.y > b.y + 4)) sim.hurt(C.damage * (sim.dreich ? DREICH.sting : 1));
    const gap = C.radius + HAGGIS.radius;
    sim.x = b.x + ((sim.x - b.x) / d) * gap;
    sim.z = b.z + ((sim.z - b.z) / d) * gap;
  }
}

function attack(sim: Sim, b: Boss, d: number, angry: boolean): void {
  if (d < 13 && b.charges++ % 2 === 0) {
    b.mode = 'slam';
    b.t = CAILLEACH.slamTime;
    return;
  }
  // Hail, where you are going rather than where you are.
  const n = angry ? 7 : 4;
  for (let i = 0; i < n; i++) {
    const lead = 0.25 + i * 0.22;
    sim.marks.push({
      x: sim.x + sim.vx * lead + sim.rng.range(-2.2, 2.2), z: sim.z + sim.vz * lead + sim.rng.range(-2.2, 2.2), t: CAILLEACH.hailTime + i * 0.12,
    });
  }
  b.next = angry ? 2.4 : 3.4;
  sim.events.push({ t: 'hail' });
}

function stepFrost(sim: Sim, dt: number): void {
  const C = CAILLEACH;
  const sting = sim.dreich ? DREICH.sting : 1;
  for (const r of sim.rings) {
    r.r += C.ringSpeed * dt;
    const d = Math.hypot(sim.x - r.x, sim.z - r.z);
    if (r.hit || r.r < 0 || Math.abs(d - r.r) > 0.8) continue;
    const up = sim.airborne && sim.y - sim.ground.height(sim.x, sim.z) > 0.45;
    if (up || sim.tumble > 0) continue;
    r.hit = true;
    sim.hurt(C.ringDamage * sting);
  }
  sim.rings = sim.rings.filter((r) => r.r < r.max);
  for (const m of sim.marks) {
    m.t -= dt;
    if (m.t > 0) continue;
    sim.events.push({ t: 'hailhit', x: m.x, z: m.z });
    if (Math.hypot(sim.x - m.x, sim.z - m.z) < C.hailRadius && sim.tumble <= 0) sim.hurt(C.hailDamage * sting);
    // Hail doesn't care who it lands on.
    sim.near(m.x, m.z, C.hailRadius, (e) => sim.hit(e, 60, 0, 0, 'hail'));
  }
  sim.marks = sim.marks.filter((m) => m.t > 0);
}
