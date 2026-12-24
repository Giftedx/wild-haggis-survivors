/**
 * Where somebody ran, small enough to fit in a link. It is for looking at: a see-through haggis
 * running their run beside yours. The moor is made from the seed, so both of you get the same day.
 */
import { BREED_IDS, CARD_KEYS, TWIST_KEYS } from './data.ts';
import type { BreedId, CardKey, TwistKey } from './data.ts';
import type { RunOptions, Sim } from './sim.ts';
import { PLACE_IDS } from './terrain.ts';
import type { PlaceId } from './terrain.ts';

/** Two looks a second, each a step counted in sixteenths of a metre. */
const EVERY = 0.5;
const UNIT = 1 / 16;
/**
 * A step has to fit in a byte. That is up to 8 metres, and somebody thrown about goes further. Their whole trail is
 * counted in twos then, or threes or fours. The first byte says which, and it is 1 in every link from before this.
 */
const FAR = 127;
const GRAIN = 4;
const HEAD = 16;
/** Twenty minutes. Nobody's link needs to be longer than that. After that the ghost has gone, but how they did still counts. */
const MOST = 2400;

export interface Ghost {
  seed: number;
  breed: BreedId;
  place: PlaceId;
  twist: TwistKey | null;
  dreich: boolean;
  gentle: boolean;
  swaps: number;
  piece: boolean;
  locked: CardKey[];
  won: boolean;
  time: number;
  kills: number;
  /** Cairns he had lit at once, at best. */
  best: number;
  /** x, z, x, z... */
  path: Float32Array;
}
/** How a run is set up, so somebody else can have the same one. */
export const sameAgain = (g: Ghost): { seed: number; options: Partial<RunOptions> } => ({
  seed: g.seed, options: { breed: g.breed, place: g.place, twist: g.twist, dreich: g.dreich, swaps: g.swaps, piece: g.piece, locked: g.locked },
});

/** Remembers the way he went. Call it once a tick. */
export class Trail {
  readonly steps: number[] = [];
  private x: number;
  private z: number;
  private readonly from: { seed: number; options: Partial<RunOptions> };
  /** Has it been easy going at any point? */
  gentle = false;
  constructor(sim: Sim, seed: number, options: Partial<RunOptions>) {
    this.from = { seed, options };
    this.x = Math.round(sim.x / UNIT);
    this.z = Math.round(sim.z / UNIT);
  }
  feed(sim: Sim): void {
    this.gentle ||= sim.gentle;
    // Only the first day counts. After that everybody's moor is different.
    if (sim.beaten > (sim.over === 'won' ? 1 : 0)) return;
    while (this.steps.length / 2 < Math.floor(sim.time / EVERY) && this.steps.length / 2 < MOST) {
      // Measured from where the last step ended up, so rounding never adds up.
      const dx = Math.round(sim.x / UNIT) - this.x;
      const dz = Math.round(sim.z / UNIT) - this.z;
      this.x += dx;
      this.z += dz;
      this.steps.push(dx, dz);
    }
  }
  pack(sim: Sim): string {
    const { seed, options: o } = this.from;
    const n = this.steps.length;
    const b = new Uint8Array(HEAD + n);
    const v = new DataView(b.buffer);
    const grain = Math.min(GRAIN, Math.max(1, Math.ceil(Math.max(0, ...this.steps.map(Math.abs)) / FAR)));
    b[0] = grain;
    b[1] = BREED_IDS.indexOf(o.breed ?? 'classic');
    b[2] = PLACE_IDS.indexOf(o.place ?? 'brae');
    b[3] = o.twist ? TWIST_KEYS.indexOf(o.twist) + 1 : 0;
    b[4] = +!!o.dreich | (+this.gentle << 1) | (+!!o.piece << 2) | (+(sim.over === 'won') << 3) | (Math.min(3, o.swaps ?? 0) << 4);
    b[5] = sim.stats.best;
    v.setUint32(6, seed);
    v.setUint16(10, Math.min(65535, Math.round(sim.time * 20)));
    v.setUint16(12, Math.min(65535, sim.stats.kills));
    v.setUint16(14, (o.locked ?? []).reduce((a, k) => a | (1 << CARD_KEYS.indexOf(k)), 0));
    const at = [0, 0];
    const put = [0, 0];
    this.steps.forEach((step, i) => {
      const k = i % 2;
      at[k]! += step;
      const d = Math.max(-FAR, Math.min(FAR, Math.round(at[k]! / grain) - put[k]!));
      put[k]! += d;
      v.setInt8(HEAD + i, d);
    });
    let s = '';
    for (const c of b) s += String.fromCharCode(c);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
}

/** Reads one back. Links come from anybody, so anything the least bit odd is null. */
export function unpack(text: string): Ghost | null {
  if (text.length > (HEAD + MOST * 2) * 1.4 || !/^[\w-]+$/.test(text)) return null;
  let b: Uint8Array;
  try {
    b = Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  const grain = b[0]!;
  if (b.length < HEAD || !(grain >= 1 && grain <= GRAIN) || b.length % 2) return null;
  const v = new DataView(b.buffer);
  const breed = BREED_IDS[b[1]!];
  const place = PLACE_IDS[b[2]!];
  const twist = b[3] ? TWIST_KEYS[b[3] - 1] : null;
  const flags = b[4]!;
  const time = v.getUint16(10) / 20;
  const cards = v.getUint16(14);
  const looks = (b.length - HEAD) / 2;
  if (!breed || !place || twist === undefined || flags > 63 || b[5]! > 6 || cards >> CARD_KEYS.length) return null;
  if (time < 1 || Math.abs(looks - Math.min(MOST, Math.floor(time / EVERY))) > 1 || looks > MOST) return null;
  const path = new Float32Array(looks * 2);
  for (let i = 0; i < path.length; i++) path[i] = (path[i - 2] ?? 0) + v.getInt8(HEAD + i) * UNIT * grain;
  return {
    breed, place, twist, time, path, seed: v.getUint32(6), dreich: !!(flags & 1), gentle: !!(flags & 2), piece: !!(flags & 4), won: !!(flags & 8), swaps: flags >> 4,
    best: b[5]!, kills: v.getUint16(12), locked: CARD_KEYS.filter((_, i) => cards & (1 << i)),
  };
}

/** Where the ghost is at some moment, smoothly. Null once their run is over. `from` is where everybody starts. */
export function ghostAt(g: Ghost, from: { x: number; z: number }, time: number): { x: number; z: number; vx: number; vz: number } | null {
  const last = g.path.length / 2;
  // The trail can stop a moment short of the run, and a very long run has more of it than fits.
  if (time > g.time || time > (last + 2) * EVERY) return null;
  const at = (i: number, k: 0 | 1): number => {
    const j = Math.min(i, last);
    return (k ? from.z : from.x) + (j <= 0 ? 0 : g.path[(j - 1) * 2 + k]!);
  };
  const t = time / EVERY;
  const i = Math.floor(t);
  const f = t - i;
  const curve = (k: 0 | 1): [number, number] => {
    const [a, b, c, d] = [at(i - 1, k), at(i, k), at(i + 1, k), at(i + 2, k)];
    const [p, q, r] = [(c - a) / 2, a - 2.5 * b + 2 * c - d / 2, (d - a) / 2 + 1.5 * (b - c)];
    return [b + f * (p + f * (q + f * r)), (p + f * (2 * q + f * 3 * r)) / EVERY];
  };
  const [x, vx] = curve(0);
  const [z, vz] = curve(1);
  return { x, z, vx, vz };
}

/** Who did better? A win beats a loss, then it's the quicker win, or the longer go. Above zero is you. */
export function versus(you: { won: boolean; time: number }, them: { won: boolean; time: number }): number {
  if (you.won !== them.won) return you.won ? 1 : -1;
  const d = you.won ? them.time - you.time : you.time - them.time;
  // They are only told apart to a twentieth of a second.
  return Math.abs(d) < 0.05 ? 0 : Math.sign(d);
}
