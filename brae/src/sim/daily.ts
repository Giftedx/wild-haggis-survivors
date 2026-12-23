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

export function daily(day: string): Daily {
  let seed = 2166136261;
  for (const c of day) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0;
  const rng = new Rng(seed);
  // The first few numbers of neighbouring seeds can look alike.
  for (let i = 0; i < 8; i++) rng.next();
  const one = <T>(all: readonly T[]): T => all[rng.int(all.length)]!;
  return { day, seed, breed: one(BREED_IDS), place: one(PLACE_IDS), twist: one(TWIST_KEYS) };
}
