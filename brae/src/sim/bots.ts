/**
 * Stand-in players for the balance script. None of them is clever: each one is a
 * habit a real player might have, so the gaps between them show what the rules reward.
 */
import { CARDS, WEAPON_MAX } from './data.ts';
import type { CardKey } from './data.ts';
import type { Input, Sim } from './sim.ts';
import { WORLD_R } from './terrain.ts';

export type BotKind = 'still' | 'flat' | 'sunwise' | 'widdershins';
export const BOTS: readonly BotKind[] = ['still', 'flat', 'widdershins', 'sunwise'];

/** Direction away from the crowd, and how pressing it is. */
function fear(sim: Sim, range: number): { x: number; z: number; n: number } {
  let x = 0;
  let z = 0;
  let n = 0;
  for (const e of sim.enemies) {
    const dx = sim.x - e.x;
    const dz = sim.z - e.z;
    const d = Math.hypot(dx, dz) || 1;
    if (d > range) continue;
    const w = (e.r + 0.4) * ((range - d) / range) ** 2;
    x += (dx / d) * w;
    z += (dz / d) * w;
    n += w;
  }
  for (const m of sim.marks) {
    const dx = sim.x - m.x;
    const dz = sim.z - m.z;
    const d = Math.hypot(dx, dz) || 1;
    if (d > 3.4) continue;
    x += (dx / d) * 2;
    z += (dz / d) * 2;
    n += 1;
  }
  const b = sim.boss;
  if (b?.kind === 'cailleach') {
    const dx = sim.x - b.x;
    const dz = sim.z - b.z;
    const d = Math.hypot(dx, dz) || 1;
    if (d < 5 && b.thaw <= 0) { x += (dx / d) * 2; z += (dz / d) * 2; n += 2; }
  } else if (b?.kind === 'worm') {
    const gap = sim.bossGap(sim.x, sim.z);
    if (gap < 4 && b.mode !== 'beached') { x += ((sim.x - b.x) / (gap + 2)) * 0.6; z += ((sim.z - b.z) / (gap + 2)) * 0.6; n += 2; }
  } else if (b && (b.mode === 'charge' || b.mode === 'aim')) {
    // Step out of the coach's lane.
    const hx = Math.cos(b.heading);
    const hz = Math.sin(b.heading);
    const side = (sim.x - b.x) * -hz + (sim.z - b.z) * hx;
    if (Math.abs(side) < 4 && (sim.x - b.x) * hx + (sim.z - b.z) * hz > 0) {
      const s = side > 0 ? 1 : -1;
      x += -hz * s * 3;
      z += hx * s * 3;
      n += 3;
    }
  }
  return { x, z, n };
}

export function think(sim: Sim, kind: BotKind): Input {
  if (kind === 'still') return { x: 0, z: 0, leap: false };
  const f = fear(sim, 6.5);
  const frost = sim.rings.some((r) => !(r.hit & (1 << sim.turn)) && Math.abs(Math.hypot(sim.x - r.x, sim.z - r.z) - r.r - 2.2) < 1.2);
  const crowded = frost || (f.n > 1.1 && !sim.tilting);
  let x = 0;
  let z = 0;

  if (kind === 'flat') {
    // Classic survivors play: circle in the open and stay off the slopes.
    const cx = sim.x - 8;
    const cz = sim.z - 22;
    const d = Math.hypot(cx, cz) || 1;
    x = -cz / d + (cx / d) * (d < 9 ? 0.6 : -0.6);
    z = cx / d + (cz / d) * (d < 9 ? 0.6 : -0.6);
  } else {
    // Head for the nearest hill worth going round, then go round it.
    let best = 0;
    let score = Infinity;
    // The Cailleach has to be caught in the blast, so go where she is.
    const crone = sim.boss?.kind === 'cailleach' ? sim.boss : null;
    sim.hills.forEach((h, i) => {
      const d = Math.hypot(h.x - sim.x, h.z - sim.z) - h.r;
      const s = Math.max(0, d) + (sim.lit[i] ? 30 : 0) + (sim.heat[i]! > 0 || sim.reel.hills.includes(i) ? 22 : 0) - (i === sim.hill && sim.lapAngle > 0.6 && (crone || sim.heat[i] === 0) ? 60 : 0) +
        (crone ? Math.max(0, Math.hypot(h.x - crone.x, h.z - crone.z) - h.r - 9) * 2 : 0);
      if (s < score) { score = s; best = i; }
    });
    const h = sim.hills[best]!;
    const dx = sim.x - h.x;
    const dz = sim.z - h.z;
    const d = Math.hypot(dx, dz) || 1;
    const lane = h.r * 0.62;
    const way = (kind === 'sunwise' ? 1 : -1) * sim.breed.side;
    if (d > h.r) { x = -dx / d; z = -dz / d; }
    else {
      const pull = Math.max(-1, Math.min(1, (lane - d) * 0.35));
      x = (-dz / d) * way + (dx / d) * pull;
      z = (dx / d) * way + (dz / d) * pull;
    }
  }
  // Anybody would go to Gran's when they are hurt and there is a pie out.
  const { croft } = sim.place;
  if (kind === 'sunwise' && sim.pie <= 0 && sim.hp < sim.maxHp * 0.5 && Math.hypot(croft.x - sim.x, croft.z - sim.z) < 45) {
    const d = Math.hypot(croft.x - sim.x, croft.z - sim.z);
    x = (croft.x - sim.x) / d;
    z = (croft.z - sim.z) / d;
  }
  x += f.x * 1.1;
  z += f.z * 1.1;
  const out = Math.hypot(sim.x, sim.z);
  if (out > WORLD_R - 12) { x -= sim.x / 20; z -= sim.z / 20; }
  const n = Math.hypot(x, z) || 1;
  return { x: x / n, z: z / n, leap: crowded };
}

/** Bots take a great weapon, then what would make one, then a weapon they have, then a new one, then whatever is left. */
export function pick(sim: Sim): CardKey {
  const offer = sim.offer!;
  const rank = (k: CardKey): number =>
    k === 'oatcakes' && sim.hp < sim.maxHp * 0.45 ? 5 : CARDS[k].weapon ? (sim.levelOf(k) > 0 ? 3 : sim.weapons.size < 3 ? 4 : 2) : k === 'dram' || k === 'shortleg' ? 2.5 : 1;
  const all = (k: CardKey): number => {
    if (CARDS[k].weapon) return sim.levelOf(k) === WEAPON_MAX ? 9 : rank(k);
    const makes = [...sim.weapons].some(([w, lv]) => lv >= 3 && CARDS[w].great!.with === k && sim.levelOf(k) === 0);
    return makes ? Math.max(4.5, rank(k)) : rank(k);
  };
  return [...offer].sort((a, b) => all(b) - all(a))[0]!;
}

export function playRun(sim: Sim, kind: BotKind, limit = 420): void {
  while (!sim.over && sim.time < limit) {
    if (sim.offer) sim.choose(pick(sim));
    if (sim.bargain) sim.strike(sim.bargain[0]!);
    sim.step(think(sim, kind), sim.pal ? sim.asPal(() => think(sim, kind)) : undefined);
    sim.events.length = 0;
  }
}

/** Laps of one hill for ever, for the title screen. */
export function circle(sim: Sim, hill: number): Input {
  const h = sim.hills[hill]!;
  const dx = sim.x - h.x;
  const dz = sim.z - h.z;
  const d = Math.hypot(dx, dz) || 1;
  const pull = Math.max(-1, Math.min(1, (h.r * 0.68 - d) * 0.35));
  const way = sim.breed.side;
  return { x: (-dz / d) * way + (dx / d) * pull, z: (dx / d) * way + (dz / d) * pull, leap: false };
}
