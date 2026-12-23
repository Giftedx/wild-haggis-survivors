/** The weapons. All of them fire themselves, and the hill gets a say in most of them. */
import type { Sim } from './sim.ts';

const by = (level: number, ...values: number[]): number => values[Math.min(values.length, level) - 1]!;

export function claymoreShape(level: number): { blades: number; reach: number } {
  return { blades: by(level, 1, 1, 2, 2, 3), reach: by(level, 2.7, 3.3, 3.3, 3.3, 4.5) };
}

export function stepWeapons(sim: Sim, dt: number): void {
  const { ground: g } = sim;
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
      const n = by(thistle, 1, 2, 2, 4, 5);
      const a = Math.atan2(target.z - sim.z, target.x - sim.x);
      for (let i = 0; i < n; i++) dart(sim, sim.x, sim.z, a + (i - (n - 1) / 2) * 0.16, thistle, thistle >= 5 ? 1 : 0, -1);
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
  if (caber && ready('caber', by(caber, 2.5, 2.5, 1.8, 1.8, 1.7))) {
    const target = sim.nearest(sim.x, sim.z, 17);
    if (target) {
      const a = Math.atan2(target.z - sim.z, target.x - sim.x);
      const n = caber >= 5 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const b = a + (n === 2 ? (i - 0.5) * 0.5 : 0);
        sim.cabers.push({
          x: sim.x + Math.cos(b), y: sim.y + 1, z: sim.z + Math.sin(b), vx: Math.cos(b) * 11.5, vz: Math.sin(b) * 11.5,
          life: caber >= 5 ? 2.6 : 1.5, damage: by(caber, 24, 38, 38, 60, 66) * sim.might,
          half: by(caber, 1.5, 1.8, 1.8, 2.1, 2.3), spin: 0, seen: new Set(), busAt: 0,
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
      if (!best && sim.bus && sim.busGap(sim.x, sim.z) < 13) best = sim.bus;
      if (!best) continue;
      thrown++;
      sim.bottles.push({ x0: sim.x, z0: sim.z, y0: sim.y + 1.2, x1: best.x + sim.rng.range(-0.8, 0.8), z1: best.z + sim.rng.range(-0.8, 0.8), t: 0, time: 0.62 });
    }
    if (thrown) sim.events.push({ t: 'lob', x: sim.x, z: sim.z, v: thrown });
    else sim.wait.whisky = 0.25;
  }

  const clay = sim.weapons.get('claymore') ?? 0;
  if (clay) {
    const { blades, reach } = claymoreShape(clay);
    sim.blade += (2.9 + sim.stride * 4.6) * dt;
    const power = by(clay, 13, 15, 15, 24, 30) * sim.might;
    for (let i = 0; i < blades; i++) {
      const a = sim.blade + (i / blades) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      for (const at of [0.55, 1]) {
        const x = sim.x + c * reach * at;
        const z = sim.z + s * reach * at;
        sim.near(x, z, 0.75, (e) => {
          if (e.cut > 0) return;
          e.cut = 0.28;
          sim.hit(e, power, c * 6 - s * 5, s * 6 + c * 5, 'claymore');
        });
        if (sim.bus && sim.bus.cut <= 0 && sim.busGap(x, z) < 0.5) {
          sim.bus.cut = 0.28;
          sim.hitBus(power, 'claymore');
        }
      }
    }
  }

  // --- things in flight
  for (let i = sim.darts.length - 1; i >= 0; i--) {
    const p = sim.darts[i]!;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.y += (g.height(p.x, p.z) + 0.9 - p.y) * Math.min(1, 10 * dt);
    p.life -= dt;
    let struck = -2;
    sim.near(p.x, p.z, 0.35, (e) => {
      if (struck !== -2 || e.id === p.seen) return;
      struck = e.id;
      sim.hit(e, p.damage, p.vx * 0.16, p.vz * 0.16, 'thistle');
    });
    if (struck === -2 && sim.bus && sim.busGap(p.x, p.z) < 0.2) {
      struck = 0;
      sim.hitBus(p.damage, 'thistle');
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
    c.y = g.height(c.x, c.z);
    c.life -= dt;
    const sp = Math.hypot(c.vx, c.vz);
    c.spin += sp * 0.75 * dt;
    sim.near(c.x, c.z, c.half, (e) => {
      if (c.seen.has(e.id)) return;
      c.seen.add(e.id);
      sim.hit(e, c.damage * Math.min(1.8, Math.max(0.6, sp / 11.5)), c.vx * 0.9, c.vz * 0.9, 'caber');
    });
    c.busAt -= dt;
    if (sim.bus && c.busAt <= 0 && sim.busGap(c.x, c.z) < c.half * 0.6) {
      c.busAt = 9;
      sim.hitBus(c.damage * 1.6, 'caber');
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
      if (sim.bus && sim.busGap(f.x, f.z) < f.r) sim.hitBus(f.damage * 1.4, 'whisky');
    }
  }
  sim.fires = sim.fires.filter((f) => f.life > 0);
}

function dart(sim: Sim, x: number, z: number, a: number, level: number, splits: number, seen: number, damage?: number): void {
  if (sim.darts.length > 160) return;
  sim.darts.push({
    x, y: sim.ground.height(x, z) + 0.9, z, vx: Math.cos(a) * 21, vz: Math.sin(a) * 21, life: damage ? 0.45 : 0.85,
    damage: damage ?? by(level, 9.5, 9.5, 15, 15, 17) * sim.might, splits, seen,
  });
}
