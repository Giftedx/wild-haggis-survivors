/** A player with no sense at all, and a check that the game keeps its head. */
import { BREED_IDS, CARD_KEYS, TICK, TWIST_KEYS } from './data.ts';
import { Rng } from './rng.ts';
import { Sim } from './sim.ts';
import type { Input } from './sim.ts';
import { PLACE_IDS } from './terrain.ts';

/** The first thing that makes no sense, or null. */
export function senseless(s: Sim): string | null {
  const bad = (what: string, ...n: number[]): string | null => (n.every(Number.isFinite) ? null : `${what} is ${n.join(', ')}`);
  const far = 400;
  const { pal } = s;
  return bad('he', s.x, s.y, s.z, s.vx, s.vy, s.vz, s.heading, s.hp, s.oats, s.lapAngle)
    ?? (Math.abs(s.x) > far || Math.abs(s.z) > far ? `he has left the moor: ${s.x}, ${s.z}` : null)
    ?? (pal ? bad('his pal', pal.x, pal.y, pal.z, pal.vx, pal.vy, pal.vz, pal.heading, pal.lapAngle) ?? (Math.abs(pal.x) > 95 || Math.abs(pal.z) > 95 ? `his pal has left the moor: ${pal.x}, ${pal.z}` : null) ?? (s.turn || pal.breed.side === s.breed.side ? 'they have got mixed up' : null) : null)
    ?? (s.hp > s.maxHp + 1e-6 ? `health ${s.hp} of ${s.maxHp}` : null)
    ?? (s.stride < 0 || s.stride > 1.000001 || s.wobble < 0 ? `stride ${s.stride}, wobble ${s.wobble}` : null)
    ?? (s.offer && (s.offer.length === 0 || new Set(s.offer).size < s.offer.length) ? `cards ${s.offer.join()}` : null)
    ?? (s.hp <= 0 && s.over !== 'dead' ? 'no health, still going' : null)
    ?? (s.boss ? bad('the boss', s.boss.x, s.boss.z, s.boss.hp) : null)
    ?? (s.enemies.length > 420 || s.oatsOut.length > 2000 || s.darts.length > 500 || s.waves.length > 200 || s.fires.length > 300 ? `a pile-up: ${s.enemies.length} folk, ${s.oatsOut.length} oats, ${s.darts.length} darts, ${s.waves.length} waves, ${s.fires.length} fires` : null);
}
/** One in a while: everybody else on the moor. */
function crowdSense(s: Sim): string | null {
  for (const e of s.enemies) if (![e.x, e.y, e.z, e.hp, e.kx, e.kz, e.heading].every(Number.isFinite)) return `a ${e.kind} is at ${e.x}, ${e.y}, ${e.z} with ${e.hp}`;
  for (const list of [s.oatsOut, s.darts, s.cabers, s.fires, s.balls, s.dogs, s.waves]) for (const o of list) if (!Number.isFinite(o.x + o.z)) return 'something is nowhere';
  return null;
}

/** Plays one senseless run. The same seed always makes the same mess. */
export function rough(seed: number, secs = 420): string | null {
  const r = new Rng(seed * 7919);
  for (let i = 0; i < 6; i++) r.next();
  const one = <T>(all: readonly T[]): T => all[r.int(all.length)]!;
  const s = new Sim(seed, {
    place: one(PLACE_IDS), breed: one(BREED_IDS), dreich: r.next() < 0.3, twist: r.next() < 0.5 ? one(TWIST_KEYS) : null,
    locked: r.next() < 0.3 ? CARD_KEYS.filter(() => r.next() < 0.3) : [], swaps: r.int(3), piece: r.next() < 0.5, gentle: r.next() < 0.3, pair: seed % 3 === 0,
  });
  const at = (what: string): string => `${what} (${s.breed.id} on ${s.place.id} at ${s.time.toFixed(2)}s, beaten ${s.beaten})`;
  // Some of these can't be hurt, so the late game gets a going over too.
  const tough = r.next() < 0.6;
  let hold: Input = { x: 0, z: 0, leap: false };
  let change = 0;
  let mood = 0;
  for (let n = 0; s.time < secs; n++) {
    if (s.offer) {
      if (s.swaps > 0 && r.next() < 0.5) s.swap();
      s.choose(one(s.offer));
      if (s.offer) continue;
    }
    if (s.bargain) { s.strike(r.next() < 0.7 ? one(s.bargain) : 'leave'); continue; }
    if (s.over === 'won') { s.stayOut(); if (s.over) return at('won, and can’t stay out'); }
    if (s.over) break;
    if ((change -= TICK) <= 0) {
      change = r.range(0.02, 2.5);
      mood = r.int(6);
      const a = r.range(0, Math.PI * 2);
      hold = mood === 0 ? { x: 0, z: 0, leap: r.next() < 0.5 } : { x: Math.cos(a) * r.next(), z: Math.sin(a), leap: r.next() < 0.3 };
    }
    // Round and round the nearest thing, one way or the other.
    if (mood > 3) {
      const h = s.hills[n % 7200 < 3600 ? 0 : 3]!;
      const [dx, dz] = [s.x - h.x, s.z - h.z];
      const d = Math.hypot(dx, dz) || 1;
      const turn = mood === 4 ? 1 : -1;
      const pull = (d - 11) * 0.15;
      hold = { x: (-dz * turn) / d - (dx / d) * pull, z: (dx * turn) / d - (dz / d) * pull, leap: hold.leap };
      const l = Math.hypot(hold.x, hold.z);
      if (l > 1) { hold.x /= l; hold.z /= l; }
    }
    if (tough) s.hp = s.maxHp;
    const before = s.time;
    // His pal does much the same, a wee bit differently.
    s.step(hold, s.pal ? { x: mood === 1 ? -hold.x : hold.x, z: mood === 2 ? -hold.z : hold.z, leap: hold.leap !== (mood === 3) } : undefined);
    s.events.length = 0;
    if (!s.over && !s.offer && !s.bargain && s.time <= before) return at('time stood still');
    const w = senseless(s) ?? (n % 60 === 0 ? crowdSense(s) : null);
    if (w) return at(w);
  }
  return null;
}
