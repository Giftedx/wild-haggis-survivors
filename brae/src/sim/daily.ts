/** Today's run: the same haggis, the same moor and the same odd weather for everybody. */
import { BREED_IDS, TWIST_KEYS } from './data.ts';
import type { BreedId, TwistKey } from './data.ts';
import { Rng } from './rng.ts';
import { PLACE_IDS } from './terrain.ts';
import type { PlaceId } from './terrain.ts';

export interface Daily { day: string; seed: number; breed: BreedId; place: PlaceId; twist: TwistKey }

/** The day where the player is, as 2026-12-23. */
export function dayOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** A pack of cards in some order that only depends on `seed`. */
function shuffled(seed: number, n: number): number[] {
  const rng = new Rng(Math.imul(seed + 1, 2654435761) >>> 0);
  for (let i = 0; i < 8; i++) rng.next();
  const all = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [all[i], all[j]] = [all[j]!, all[i]!];
  }
  return all;
}
/** Deals from a pack till it runs out, then shuffles. The same one never comes up two days running. */
function dealt(n: number, day: number, salt: number): number {
  const pack = Math.floor(day / n);
  const cards = shuffled(pack * 7 + salt, n);
  if (cards[0] === shuffled((pack - 1) * 7 + salt, n)[n - 1]) [cards[0], cards[1]] = [cards[1]!, cards[0]!];
  return cards[day - pack * n]!;
}

/** Every haggis goes to every moor once in fifteen days, in no order anybody could guess. */
export function daily(day: string): Daily {
  let seed = 2166136261;
  for (const c of day) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0;
  const n = Math.round(Date.parse(`${day}T00:00:00Z`) / 864e5);
  const pair = dealt(BREED_IDS.length * PLACE_IDS.length, n, 1);
  return { day, seed, breed: BREED_IDS[pair % BREED_IDS.length]!, place: PLACE_IDS[Math.floor(pair / BREED_IDS.length)]!, twist: TWIST_KEYS[dealt(TWIST_KEYS.length, n, 2)]! };
}
