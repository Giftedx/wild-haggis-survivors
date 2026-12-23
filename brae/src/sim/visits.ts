/** Two places worth a detour: Gran's door, and the standing stones. */
import { BARGAINS, HUNT_TIME, PIE, STONES } from './data.ts';
import type { BargainKey } from './data.ts';
import type { Sim } from './sim.ts';
import type { Place } from './terrain.ts';

/** The step outside Gran's front door. */
export function doorstep({ croft }: Place): { x: number; z: number } {
  return { x: croft.x + Math.sin(croft.angle) * 5.6, z: croft.z + Math.cos(croft.angle) * 5.6 };
}

export function stepVisits(sim: Sim, dt: number): void {
  // --- Gran
  sim.pie = Math.max(0, sim.pie - dt);
  const { croft, stones } = sim.place;
  // Not if you've no need of it. She'll keep it warm.
  const eater = sim.closer(croft.x, croft.z);
  if (sim.pie <= 0 && sim.hp < sim.maxHp && Math.hypot(eater.x - croft.x, eater.z - croft.z) < PIE.reach) {
    sim.pie = PIE.every;
    sim.stats.pies++;
    sim.heal(sim.maxHp * PIE.heals);
    // She sees them off with the broom while you eat.
    sim.waves.push({ x: eater.x, z: eater.z, r: 0.6, max: PIE.broom, speed: 22, damage: 30 + sim.level * 4.5, push: 20, kind: 'broom' });
    sim.events.push({ t: 'gran', x: croft.x, z: croft.z });
  }

  // --- the stones
  const s = sim.stones;
  if (s.used) return;
  // Whoever set off round them has to be the one to finish it.
  const who = s.near && s.pal ? sim.pal! : s.near ? sim : sim.closer(stones.x, stones.z);
  const dx = who.x - stones.x;
  const dz = who.z - stones.z;
  const d = Math.hypot(dx, dz);
  const a = Math.atan2(dz, dx);
  if (d < STONES.inner || d > STONES.outer) {
    s.near = false;
    s.turn = 0;
    return;
  }
  if (!s.near) {
    s.near = true;
    s.pal = who !== sim;
    s.turn = 0;
    s.from = s.last = a;
    return;
  }
  let da = a - s.last;
  if (da > Math.PI) da -= Math.PI * 2;
  if (da < -Math.PI) da += Math.PI * 2;
  s.last = a;
  da *= who.breed.side;
  s.turn += da > 0 ? da : da * 3;
  if (s.turn <= 0) {
    s.turn = 0;
    s.from = a;
  }
  if (s.turn < Math.PI * 2) return;
  s.used = true;
  const all = (Object.keys(BARGAINS) as BargainKey[]).filter((k) => k !== 'leave');
  const first = all.splice(sim.rng.int(all.length), 1)[0]!;
  sim.bargain = [first, all[sim.rng.int(all.length)]!, 'leave'];
  sim.events.push({ t: 'stones' });
}

export function strike(sim: Sim, k: BargainKey): void {
  if (!sim.bargain?.includes(k)) return;
  sim.bargain = null;
  if (k === 'leave') return;
  sim.deal = k;
  sim.stats.bargains++;
  if (k === 'stone') {
    sim.maxHp += 60;
    sim.heal(sim.maxHp);
  } else if (k === 'wind') {
    sim.maxHp -= 15;
    sim.hp = Math.min(sim.hp, sim.maxHp);
  } else if (k === 'hunt') sim.hunt = HUNT_TIME;
  sim.events.push({ t: 'bargain' });
}
