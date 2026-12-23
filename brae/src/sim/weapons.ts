/** The weapons. All of them fire themselves, and the hill gets a say in most of them. */
import { GREAT } from './data.ts';
import { bossSpot } from './bosses.ts';
import { beyond } from './sim.ts';
import type { Sim } from './sim.ts';

/** Where along a blade it bites. */
const SHORT = [0.55, 1] as const;
const LONG = [0.35, 0.68, 1] as const;

/** The first goes straight at them, and the rest open out either side of it. */
const fan = (i: number, gap: number): number => Math.ceil(i / 2) * (i % 2 ? gap : -gap);

const by = (level: number, ...values: number[]): number => values[Math.min(values.length, level) - 1]!;

/** `stride` only matters to the great one, which opens out as he gets up to speed. */
export function claymoreShape(level: number, stride: number): { blades: number; reach: number } {
  return { blades: by(level, 1, 1, 2, 2, 3), reach: by(level, 2.7, 3.3, 3.3, 3.3, 4.5) * (level >= GREAT ? 1 + 0.5 * stride * stride : 1) };
}

/** One breath of the Great Pibroch. */
export function pibroch(sim: Sim): void {
  sim.waves.push({ x: sim.x, z: sim.z, r: 0.8, max: 13, speed: 24, damage: 34 * sim.might, push: 15, kind: 'pipes' });
  sim.events.push({ t: 'pipes', x: sim.x, z: sim.z, v: GREAT });
}

export function stepWeapons(sim: Sim, dt: number): void {
  // They carry the same, and each fires their own.
  sim.each(() => fire(sim, dt));
  const collie = sim.weapons.get('collie') ?? 0;
  while (sim.dogs.length < (collie ? by(collie, 1, 1, 2, 2, 3, 5) : 0)) {
    sim.dogs.push({ x: sim.x - 1, z: sim.z + 1, px: sim.x - 1, pz: sim.z + 1, heading: 0, wait: 0.3 * sim.dogs.length, prey: -1, speed: 0 });
  }
  if (sim.dogs.length) stepDogs(sim, dt, collie);
  fly(sim, dt);
}

function fire(sim: Sim, dt: number): void {
  const ready = (k: keyof Sim['wait'], every: number): boolean => {
    sim.wait[k] -= dt;
    if (sim.wait[k] > 0) return false;
    sim.wait[k] += every * sim.haste;
    return true;
  };

  const thistle = sim.weapons.get('thistle') ?? 0;
  if (thistle && ready('thistle', 0.72)) {
    const target = sim.nearest(sim.x, sim.z, 16);
    if (target) {
      const n = by(thistle, 1, 2, 2, 4, 5, 6);
      const a = Math.atan2(target.z - sim.z, target.x - sim.x);
      for (let i = 0; i < n; i++) dart(sim, sim.x, sim.z, a + (thistle >= GREAT ? fan(i, 0.36) : (i - (n - 1) / 2) * 0.16), thistle, thistle >= 5 ? 1 : 0, -1);
      sim.events.push({ t: 'dart', x: sim.x, z: sim.z, v: n });
    } else sim.wait.thistle = 0.1;
  }

  const pipes = sim.weapons.get('pipes') ?? 0;
  if (pipes && (ready('pipes', by(pipes, 2.7, 2.7, 1.95, 1.95, 1.95)) || sim.pipesLeft > 0)) {
    const fresh = sim.pipesLeft <= 0;
    if (fresh) sim.pipesLeft = pipes >= 5 ? 0.44 : 0.001;
    const at = sim.pipesLeft;
    sim.pipesLeft -= dt;
    // At level five: now, and twice more a fifth of a second apart.
    if (fresh || Math.floor(at / 0.2) !== Math.floor(Math.max(0, sim.pipesLeft) / 0.2)) {
      sim.waves.push({
        x: sim.x, z: sim.z, r: 0.8, max: by(pipes, 5.4, 6.8, 6.8, 7.8, 8.4), speed: 19,
        damage: by(pipes, 11, 14, 14, 23, 25) * sim.might, push: 12, kind: 'pipes',
      });
      sim.events.push({ t: 'pipes', x: sim.x, z: sim.z, v: pipes });
    }
  }

  const caber = sim.weapons.get('caber') ?? 0;
  if (caber && ready('caber', by(caber, 2.5, 2.5, 1.8, 1.8, 1.7, 1.35))) {
    const target = sim.nearest(sim.x, sim.z, 17);
    if (target) {
      const a = Math.atan2(target.z - sim.z, target.x - sim.x);
      const n = caber === 5 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const b = a + (n === 2 ? (i - 0.5) * 0.5 : 0);
        sim.cabers.push({
          x: sim.x + Math.cos(b), y: sim.y + 1, z: sim.z + Math.sin(b), vx: Math.cos(b) * 11.5, vz: Math.sin(b) * 11.5,
          life: caber >= 5 ? 2.6 : 1.5, damage: by(caber, 24, 38, 38, 60, 66, 200) * sim.might,
          half: by(caber, 1.5, 1.8, 1.8, 2.1, 2.3, 5), spin: 0, seen: new Set(), busAt: 0,
        });
      }
      sim.events.push({ t: 'caber', x: sim.x, z: sim.z, v: n });
    } else sim.wait.caber = 0.2;
  }

  const whisky = sim.weapons.get('whisky') ?? 0;
  if (whisky && ready('whisky', by(whisky, 2.9, 2.9, 2.1, 2.1, 2.1))) {
    const n = whisky >= 5 ? 3 : 1;
    let thrown = 0;
    for (let i = 0; i < n; i++) {
      // Aim into the thick of it: best of a few random picks.
      let best: { x: number; z: number } | null = null;
      let most = -1;
      for (let k = 0; k < 5 && sim.enemies.length > 0; k++) {
        const e = sim.enemies[sim.rng.int(sim.enemies.length)]!;
        if (Math.hypot(e.x - sim.x, e.z - sim.z) > 13) continue;
        let c = 0;
        sim.near(e.x, e.z, 2.5, () => c++);
        if (c > most) { most = c; best = e; }
      }
      if (!best && sim.boss && sim.bossGap(sim.x, sim.z) < 13) best = bossSpot(sim.boss, sim.x, sim.z);
      if (!best) continue;
      thrown++;
      sim.bottles.push({ x0: sim.x, z0: sim.z, y0: sim.y + 1.2, x1: best.x + sim.rng.range(-0.8, 0.8), z1: best.z + sim.rng.range(-0.8, 0.8), t: 0, time: 0.62 });
    }
    if (thrown) sim.events.push({ t: 'lob', x: sim.x, z: sim.z, v: thrown });
    else sim.wait.whisky = 0.25;
  }

  const clay = sim.weapons.get('claymore') ?? 0;
  if (clay) {
    const { blades, reach } = claymoreShape(clay, sim.stride);
    sim.blade += (2.9 + sim.stride * 4.6) * dt;
    const power = by(clay, 13, 15, 15, 24, 30, sim.tilting ? 52 : 34) * sim.might;
    for (let i = 0; i < blades; i++) {
      const a = sim.blade + (i / blades) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      for (const at of clay >= GREAT ? LONG : SHORT) {
        const x = sim.x + c * reach * at;
        const z = sim.z + s * reach * at;
        sim.near(x, z, 0.75, (e) => {
          if (e.cut > 0) return;
          e.cut = 0.28;
          sim.hit(e, power, c * 6 - s * 5, s * 6 + c * 5, 'claymore');
        });
        if (sim.boss && sim.boss.cut <= 0 && sim.bossGap(x, z) < 0.5) {
          sim.boss.cut = 0.28;
          sim.hitBoss(power, 'claymore');
        }
      }
    }
  }

  const shinty = sim.weapons.get('shinty') ?? 0;
  if (shinty && ready('shinty', by(shinty, 1.7, 1.7, 1.25, 1.25, 1.2))) {
    const target = sim.nearest(sim.x, sim.z, 15);
    if (target) {
      const a = Math.atan2(target.z - sim.z, target.x - sim.x);
      const n = shinty >= GREAT ? 2 + sim.lit.filter(Boolean).length : shinty >= 5 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const b = a + fan(i, 0.5);
        sim.balls.push({
          x: sim.x, y: sim.y + 0.5, z: sim.z, vx: Math.cos(b) * 19, vz: Math.sin(b) * 19, life: 1.1,
          damage: by(shinty, 15, 15, 16, 24, 26) * sim.might, bounces: by(shinty, 3, 5, 5, 7, 14, 14), last: -1,
        });
      }
      sim.events.push({ t: 'skelp', x: sim.x, z: sim.z });
    } else sim.wait.shinty = 0.15;
  }

  // Cask Strength: he leaves a lit fuse of himself across the moor.
  if (whisky >= GREAT) {
    sim.scorch -= dt;
    if (sim.scorch <= 0 && sim.tilting && !sim.airborne) {
      sim.scorch = 0.2;
      sim.fires.push({ x: sim.x, z: sim.z, r: 2, life: 2.2, tick: 0.1, damage: 20 * sim.might });
    }
  }
}

/** Whatever is already in the air, or alight. */
function fly(sim: Sim, dt: number): void {
  const { ground: g } = sim;
  const whisky = sim.weapons.get('whisky') ?? 0;
  for (const b of sim.balls) {
    b.vx -= g.gradX(b.x, b.z) * 9 * dt;
    b.vz -= g.gradZ(b.x, b.z) * 9 * dt;
    b.x += (b.vx + sim.wind.x) * dt;
    b.z += (b.vz + sim.wind.z) * dt;
    b.y += (sim.floor(b.x, b.z) + 0.55 - b.y) * Math.min(1, 12 * dt);
    b.life -= dt;
    let struck = -1;
    sim.near(b.x, b.z, 0.45, (e) => {
      if (struck >= 0 || e.id === b.last) return;
      struck = e.id;
      sim.hit(e, b.damage, b.vx * 0.35, b.vz * 0.35, 'shinty');
    });
    if (struck < 0 && b.last !== 0 && sim.boss && sim.bossGap(b.x, b.z) < 0.4) {
      struck = 0;
      sim.hitBoss(b.damage, 'shinty');
      sim.events.push({ t: 'hit', x: b.x, y: b.y + 0.5, z: b.z, big: false });
    }
    if (struck < 0) continue;
    b.last = struck;
    b.life = 0.75;
    if (--b.bounces <= 0) { b.life = 0; continue; }
    const next = sim.nearest(b.x, b.z, 11, struck);
    const a = next ? Math.atan2(next.z - b.z, next.x - b.x) : Math.atan2(-b.vz, -b.vx) + sim.rng.range(-0.8, 0.8);
    b.vx = Math.cos(a) * 20;
    b.vz = Math.sin(a) * 20;
  }
  sim.balls = sim.balls.filter((b) => b.life > 0);

  for (let i = sim.darts.length - 1; i >= 0; i--) {
    const p = sim.darts[i]!;
    if (p.seek && (sim.ticks + i) % 5 === 0) seek(sim, p);
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.y += (sim.floor(p.x, p.z) + 0.9 - p.y) * Math.min(1, 10 * dt);
    p.life -= dt;
    let struck = -2;
    sim.near(p.x, p.z, 0.35, (e) => {
      if (struck !== -2 || e.id === p.seen) return;
      struck = e.id;
      sim.hit(e, p.damage, p.vx * 0.16, p.vz * 0.16, 'thistle');
    });
    if (struck === -2 && sim.boss && sim.bossGap(p.x, p.z) < 0.2) {
      struck = 0;
      sim.hitBoss(p.damage, 'thistle');
      sim.events.push({ t: 'hit', x: p.x, y: p.y, z: p.z, big: false });
    }
    if (struck !== -2 && p.splits > 0) {
      const a = Math.atan2(p.vz, p.vx);
      for (const da of [-0.9, 0, 0.9]) dart(sim, p.x, p.z, a + da, 1, 0, struck, p.damage * 0.55);
    }
    if (struck !== -2 || p.life <= 0) {
      sim.darts[i] = sim.darts[sim.darts.length - 1]!;
      sim.darts.pop();
    }
  }

  for (const c of sim.cabers) {
    c.vx -= g.gradX(c.x, c.z) * 15 * dt;
    c.vz -= g.gradZ(c.x, c.z) * 15 * dt;
    c.x += c.vx * dt;
    c.z += c.vz * dt;
    c.y = sim.floor(c.x, c.z);
    c.life -= dt;
    const sp = Math.hypot(c.vx, c.vz);
    c.spin += sp * 0.75 * dt;
    sim.near(c.x, c.z, c.half, (e) => {
      if (c.seen.has(e.id)) return;
      c.seen.add(e.id);
      sim.hit(e, c.damage * Math.min(1.8, Math.max(0.6, sp / 11.5)), c.vx * 0.9, c.vz * 0.9, 'caber');
    });
    c.busAt -= dt;
    if (sim.boss && c.busAt <= 0 && sim.bossGap(c.x, c.z) < c.half * 0.6) {
      c.busAt = 9;
      sim.hitBoss(c.damage * 1.6, 'caber');
    }
  }
  sim.cabers = sim.cabers.filter((c) => c.life > 0);

  for (const b of sim.bottles) {
    b.t += dt;
    if (b.t >= b.time) {
      sim.fires.push({ x: b.x1, z: b.z1, r: by(whisky, 2.1, 2.8, 2.8, 3, 3), life: 3.6, tick: 0, damage: by(whisky, 7, 8, 8, 14, 14) * sim.might });
      sim.events.push({ t: 'smash', x: b.x1, z: b.z1, v: 1 });
    }
  }
  sim.bottles = sim.bottles.filter((b) => b.t < b.time);

  for (const f of sim.fires) {
    f.life -= dt;
    f.x -= g.gradX(f.x, f.z) * 4.5 * dt;
    f.z -= g.gradZ(f.x, f.z) * 4.5 * dt;
    f.tick -= dt;
    if (f.tick <= 0) {
      f.tick += 0.35;
      sim.near(f.x, f.z, f.r, (e) => sim.hit(e, f.damage, 0, 0, 'whisky'));
      if (sim.boss && sim.bossGap(f.x, f.z) < f.r) sim.hitBoss(f.damage * 1.4, 'whisky');
    }
  }
  sim.fires = sim.fires.filter((f) => f.life > 0);
}

function dart(sim: Sim, x: number, z: number, a: number, level: number, splits: number, seen: number, damage?: number): void {
  if (sim.darts.length > 160) return;
  sim.darts.push({
    x, y: sim.floor(x, z) + 0.9, z, vx: Math.cos(a) * 21, vz: Math.sin(a) * 21, life: damage ? 0.45 : 0.85,
    damage: damage ?? by(level, 9.5, 9.5, 15, 15, 17) * sim.might, splits, seen, seek: (sim.weapons.get('thistle') ?? 0) >= GREAT,
  });
}

/** Thistledown leans towards whoever is close by. */
function seek(sim: Sim, p: Sim['darts'][number]): void {
  let best = Infinity;
  let bx = 0;
  let bz = 0;
  sim.near(p.x, p.z, 5.5, (e, d) => {
    if (d >= best || e.id === p.seen) return;
    best = d;
    bx = e.x;
    bz = e.z;
  });
  if (sim.boss && sim.bossGap(p.x, p.z) < Math.min(best, 5.5)) {
    const at = bossSpot(sim.boss, p.x, p.z);
    best = 0;
    bx = at.x;
    bz = at.z;
  }
  if (best === Infinity) return;
  const a = Math.atan2(p.vz, p.vx);
  let turn = Math.atan2(bz - p.z, bx - p.x) - a;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  const to = a + Math.max(-0.6, Math.min(0.6, turn));
  p.vx = Math.cos(to) * 21;
  p.vz = Math.sin(to) * 21;
}

/** Out to whoever is nearest you, a nip, and on to the next. Back to heel when it's quiet. */
function stepDogs(sim: Sim, dt: number, level: number): void {
  const bite = by(level, 19, 29, 29, 43, 50) * sim.might;
  const top = level >= 4 ? 19 : 15.5;
  if (level >= GREAT) {
    // Good dogs bring things back.
    for (const o of sim.oatsOut) if (!o.pulled && o.t > 0.25 && sim.dogs.some((g) => !beyond(o.x - g.x, o.z - g.z, 3.2))) o.pulled = true;
  }
  sim.dogs.forEach((dog, i) => {
    // With two to look after, every second one goes with his pal.
    const at = sim.pal && i % 2 ? sim.pal : sim;
    dog.px = dog.x;
    dog.pz = dog.z;
    dog.wait -= dt;
    const heel = sim.blade * 0.2 + (i / sim.dogs.length) * 6.28 + sim.time * 0.8;
    let tx = at.x + Math.cos(heel) * 2.4;
    let tz = at.z + Math.sin(heel) * 2.4;
    let prey = sim.enemies.find((e) => e.id === dog.prey && e.hp > 0);
    if (dog.wait <= 0 && !prey) {
      let best = 13;
      for (const e of sim.enemies) {
        // Not one a sister is already after.
        if (e.hp <= 0 || sim.dogs.some((o) => o !== dog && o.prey === e.id)) continue;
        const d = Math.hypot(e.x - at.x, e.z - at.z) + Math.hypot(e.x - dog.x, e.z - dog.z) * 0.4;
        if (d < best) { best = d; prey = e; }
      }
      dog.prey = prey?.id ?? -1;
    }
    const boss = !prey && dog.wait <= 0 && sim.boss && sim.bossGap(at.x, at.z) < 12 ? bossSpot(sim.boss, dog.x, dog.z) : null;
    if (prey) { tx = prey.x; tz = prey.z; }
    else if (boss) { tx = boss.x; tz = boss.z; }
    const dx = tx - dog.x;
    const dz = tz - dog.z;
    const d = Math.hypot(dx, dz) || 1;
    const far = Math.hypot(dog.x - at.x, dog.z - at.z);
    const want = far > 40 ? 60 : prey || boss ? top : Math.min(sim.topSpeed + 4, d * 5);
    dog.speed += (want - dog.speed) * Math.min(1, 9 * dt);
    if (d > 0.3) {
      let turn = Math.atan2(dz, dx) - dog.heading;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      dog.heading += turn * Math.min(1, 12 * dt);
      const step = Math.min(d, dog.speed * dt);
      dog.x += (dx / d) * step;
      dog.z += (dz / d) * step;
    }
    const caught = prey ? d < prey.r + 0.6 : boss ? sim.bossGap(dog.x, dog.z) < 0.6 : false;
    if (!caught) return;
    const ax = dog.x - at.x;
    const az = dog.z - at.z;
    const an = Math.hypot(ax, az) || 1;
    if (prey) sim.hit(prey, bite, (ax / an) * 11, (az / an) * 11, 'collie');
    else sim.hitBoss(bite, 'collie');
    if (level >= 5) sim.waves.push({ x: dog.x, z: dog.z, r: 0.4, max: 3.4, speed: 16, damage: bite * 0.8, push: 11, kind: 'pipes' });
    sim.events.push({ t: 'bark', x: dog.x, z: dog.z });
    dog.prey = -1;
    dog.wait = by(level, 0.5, 0.5, 0.45, 0.3, 0.28) * sim.haste;
  });
}
