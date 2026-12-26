/**
 * The moors. One height function, baked once into a grid that both the rules and
 * the renderer read, so what you see is exactly what you run on.
 *
 * Axes: +x is right on screen, +z is down the screen, y is up.
 */
export interface Hill {
  name: string;
  x: number;
  z: number;
  /** Foot radius. */
  r: number;
  /** Summit height. */
  h: number;
  /** Two phases that keep the outline from being a perfect circle. */
  a: number;
  b: number;
}

export interface Obstacle {
  x: number;
  z: number;
  r: number;
  kind: 'croft' | 'stone' | 'pine';
}

export const WORLD_R = 90;
export const WATER_Y = -0.7;

export type PlaceId = 'brae' | 'corrie' | 'strand';
export type BossKind = 'bus' | 'cailleach' | 'worm';
export interface Place {
  id: PlaceId;
  name: string;
  /** One line for the title screen. */
  line: string;
  hills: readonly Hill[];
  loch: { x: number; z: number; r: number };
  croft: { x: number; z: number; angle: number };
  /** The middle of the standing stones. */
  stones: { x: number; z: number };
  start: { x: number; z: number };
  obstacles: readonly Obstacle[];
  /** Snow, wind, and a loch frozen hard enough to run on. */
  winter: boolean;
  /** Sand, and a sea that comes in over it. */
  tidal: boolean;
  boss: BossKind;
  /** Ways across the moor. Only for looks: nobody runs any faster on them. */
  tracks: readonly Track[];
}
export interface Track { kind: 'road' | 'path' | 'burn'; wide: number; along: readonly (readonly [number, number])[] }

const at = (kind: Obstacle['kind'], r: number, spots: readonly (readonly [number, number])[]): Obstacle[] => spots.map(([x, z]) => ({ x, z, r, kind }));
const ring = (cx: number, cz: number): Obstacle[] =>
  at('stone', 0.8, Array.from({ length: 7 }, (_, i) => {
    const t = (i / 7) * Math.PI * 2 + 0.3;
    return [cx + Math.cos(t) * 6.5, cz + Math.sin(t) * 6.5] as const;
  }));

export const PLACES: Record<PlaceId, Place> = {
  brae: {
    id: 'brae',
    name: 'The Home Moor',
    line: 'Heather, midges and a coach park. The tour bus is due.',
    hills: [
      { name: 'The Wee Brae', x: 0, z: -14, r: 16, h: 6.2, a: 0.4, b: 2.1 },
      { name: 'Ben Tatty', x: 45, z: -31, r: 25, h: 11.5, a: 1.9, b: 0.2 },
      { name: "Gran's Knowe", x: -46, z: -19, r: 19, h: 8, a: 3.0, b: 1.4 },
      { name: 'Sheep Law', x: 35, z: 25, r: 18.5, h: 8.2, a: 5.1, b: 3.3 },
      { name: 'The Muckle Dod', x: -2, z: 55, r: 18, h: 7.6, a: 0.9, b: 5.0 },
      { name: 'Auld Baldy', x: -55, z: 33, r: 20, h: 8.8, a: 2.4, b: 4.2 },
    ],
    loch: { x: -21, z: 21, r: 13 },
    croft: { x: -20, z: -48, angle: 0.5 },
    stones: { x: 62, z: 2 },
    start: { x: 0, z: 5.5 },
    obstacles: [
      ...at('croft', 4.4, [[-20, -48]]),
      ...ring(62, 2),
      ...at('pine', 0.7, [
        [-4, -58], [1, -62], [6, -57], [12, -63], [-1, -68], [-33, -52], [-37, -58], [-30, -60],
        [68, 38], [72, 32], [64, 43], [73, 42], [24, 62], [29, 66], [22, 69], [33, 60],
        [-72, 4], [-76, -2], [-74, 11], [-38, 62], [-32, 67], [-41, 68],
      ]),
    ],
    winter: false,
    tidal: false,
    boss: 'bus',
    tracks: [
      { kind: 'road', wide: 4.6, along: [[-104, 6], [-88, 7], [-73, 7.4], [-60, 6.5], [-40, 3], [-17, 4.5], [2, 8.5], [15, 6], [27, 0], [44, -2], [57, -7], [66, -10], [77, -7], [90, -3], [104, 0]] },
      { kind: 'path', wide: 1.7, along: [[-19, 5], [-22, -8], [-21.5, -25], [-19, -36], [-17.3, -43]] },
      { kind: 'path', wide: 1.5, along: [[27, 0], [18, -14], [18, -30], [9, -44], [-2, -48], [-13, -44], [-17.3, -43]] },
      { kind: 'burn', wide: 2.6, along: [[-31, 104], [-29, 88], [-31, 74], [-27, 60], [-29, 47], [-25, 37], [-23, 29]] },
      { kind: 'burn', wide: 2.2, along: [[-12, 22], [-3, 29], [8, 32], [16, 45], [21, 56], [19, 68], [27, 78], [30, 90], [34, 104]] },
    ],
  },
  corrie: {
    id: 'corrie',
    name: 'The Cauld Corrie',
    line: 'Snow, a frozen loch and a wind that shoves. The Cailleach is out walking.',
    hills: [
      { name: 'The Bothy Brae', x: 0, z: -20, r: 17, h: 7.6, a: 1.1, b: 3.7 },
      { name: 'Ben Baltic', x: -48, z: -32, r: 26, h: 12.8, a: 0.3, b: 2.6 },
      { name: 'The Cold Shoulder', x: 45, z: -36, r: 23, h: 11.2, a: 2.2, b: 0.9 },
      { name: "Auld Wife's Lap", x: 57, z: 19, r: 19, h: 8.8, a: 4.4, b: 1.8 },
      { name: 'The Snell Neb', x: -42, z: 29, r: 20, h: 10.2, a: 5.6, b: 4.9 },
      { name: 'Meikle Drift', x: 23, z: 62, r: 18.5, h: 8.4, a: 3.3, b: 0.4 },
    ],
    loch: { x: 9, z: 21, r: 20 },
    croft: { x: -13, z: -62, angle: 0.35 },
    stones: { x: -12, z: 66 },
    start: { x: 0, z: 0 },
    obstacles: [
      ...at('croft', 4.4, [[-13, -62]]),
      ...ring(-12, 66),
      ...at('pine', 0.7, [
        [8, -58], [13, -63], [19, -59], [16, -69], [6, -66], [-76, 0], [-72, 6], [-79, 7], [-70, -1],
        [78, -10], [74, -5], [80, -3], [48, 52], [53, 57], [46, 60], [57, 51], [-52, 60], [-46, 64], [-57, 54],
      ]),
    ],
    winter: true,
    tidal: false,
    boss: 'cailleach',
    tracks: [
      { kind: 'road', wide: 4.2, along: [[-104, -2], [-88, 2], [-75, 3.2], [-64, 3], [-44, 2], [-22, 4], [-6, 1.5], [10, -1], [24, -3], [38, -8], [54, -6], [70, -11], [84, -16], [104, -22]] },
      { kind: 'path', wide: 1.9, along: [[-10.8, -56.6], [-15, -46], [-20, -34], [-20.5, -16], [-16, 2], [-16, 18], [-17, 34], [-14, 48], [-13, 57]] },
    ],
  },
  strand: {
    id: 'strand',
    name: 'The Drookit Strand',
    line: 'Six wee islands when the tide’s in. Something big comes in with it.',
    hills: [
      { name: 'The Limpet', x: 0, z: -16, r: 16.5, h: 7, a: 2.0, b: 0.7 },
      { name: 'The Muckle Skerry', x: 47, z: -29, r: 24, h: 11.6, a: 0.6, b: 3.1 },
      { name: "Selkie's Knowe", x: -47, z: -25, r: 20, h: 9.2, a: 4.0, b: 2.2 },
      { name: 'Puffin Law', x: 41, z: 28, r: 19.5, h: 9, a: 1.3, b: 5.4 },
      { name: 'The Auld Salt', x: -8, z: 54, r: 18.5, h: 8, a: 5.2, b: 1.0 },
      { name: 'Ben Buckie', x: -56, z: 31, r: 20.5, h: 9.8, a: 3.1, b: 4.4 },
    ],
    loch: { x: -20, z: 16, r: 12 },
    croft: { x: 16, z: -58, angle: -0.3 },
    stones: { x: 26, z: 66 },
    start: { x: 0, z: 4 },
    obstacles: [
      ...at('croft', 4.4, [[16, -58]]),
      ...ring(26, 66),
      ...at('pine', 0.7, [
        [30, -62], [35, -66], [5, -66], [-1, -62], [-30, -58], [-36, -62], [70, 0], [75, 5], [73, -7],
        [-78, -4], [-75, 5], [-34, 70], [-40, 66], [-29, 75], [60, 56], [55, 62], [66, 50],
      ]),
    ],
    winter: false,
    tidal: true,
    boss: 'worm',
    tracks: [
      { kind: 'path', wide: 2.4, along: [[14.4, -52.5], [10, -42], [4, -31]] },
      { kind: 'path', wide: 2.4, along: [[12, -5], [18, 5], [27, 16]] },
      { kind: 'path', wide: 2.4, along: [[-1, -1], [-5, 12], [-3, 25], [-6, 38]] },
      { kind: 'path', wide: 2.4, along: [[-14, -18], [-22, -23], [-30, -24]] },
      { kind: 'path', wide: 2.4, along: [[14, -20], [20, -26], [27, -29]] },
      { kind: 'path', wide: 2.4, along: [[-52, -7], [-49, 3], [-52, 14]] },
      { kind: 'path', wide: 2.4, along: [[44, -7], [40, 2], [41, 11]] },
    ],
  },
};
export const PLACE_IDS = Object.keys(PLACES) as PlaceId[];

export function hillRadius(hill: Hill, angle: number): number {
  return hill.r * (1 + 0.05 * Math.sin(2 * angle + hill.a) + 0.035 * Math.sin(3 * angle + hill.b));
}

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The true surface. Only used to bake the grid. */
export function rawHeight(place: Place, x: number, z: number): number {
  let y = 0;
  for (const hill of place.hills) {
    const dx = x - hill.x;
    const dz = z - hill.z;
    // Most of the moor is nowhere near most of its hills.
    if (dx * dx + dz * dz > (hill.r * 1.11) ** 2) continue;
    const d = Math.hypot(dx, dz);
    if (d > hill.r * 1.1) continue;
    const t = d / hillRadius(hill, Math.atan2(dz, dx));
    if (t < 1) y += hill.h * 0.5 * (1 + Math.cos(Math.PI * Math.max(0, t * 1.06 - 0.06)));
  }
  // Rough ground, calmer on the hills so their flanks stay readable.
  const rough = 0.22 * Math.sin(x * 0.19 + 1.3) * Math.cos(z * 0.23) + 0.16 * Math.sin(x * 0.41 - z * 0.33);
  y += rough * (1 - Math.min(1, y / 2) * 0.8);
  const dl = Math.hypot(x - place.loch.x, (z - place.loch.z) * 1.15);
  y -= 2.1 * (1 - smooth(place.loch.r * 0.35, place.loch.r, dl));
  if (place.winter) y = Math.max(y, WATER_Y);
  // The rim: bigger hills all round, too steep to be part of the moor.
  const dw = Math.hypot(x, z);
  if (dw < WORLD_R - 4) return y;
  const ang = Math.atan2(z, x);
  const rim = 24 + 7 * Math.sin(ang * 5 + 1) + 5 * Math.sin(ang * 11);
  y += smooth(WORLD_R - 4, WORLD_R + 44, dw) * rim;
  return y;
}

export const GRID_HALF = 128;
export const GRID_N = 513;
export const GRID_STEP = (GRID_HALF * 2) / (GRID_N - 1);

export class Terrain {
  readonly h = new Float32Array(GRID_N * GRID_N);
  readonly gx = new Float32Array(GRID_N * GRID_N);
  readonly gz = new Float32Array(GRID_N * GRID_N);

  readonly place: Place;

  constructor(place: Place) {
    this.place = place;
    for (let j = 0; j < GRID_N; j++) {
      for (let i = 0; i < GRID_N; i++) {
        this.h[j * GRID_N + i] = rawHeight(place, i * GRID_STEP - GRID_HALF, j * GRID_STEP - GRID_HALF);
      }
    }
    for (let j = 0; j < GRID_N; j++) {
      for (let i = 0; i < GRID_N; i++) {
        const l = this.h[j * GRID_N + Math.max(0, i - 1)]!;
        const r = this.h[j * GRID_N + Math.min(GRID_N - 1, i + 1)]!;
        const u = this.h[Math.max(0, j - 1) * GRID_N + i]!;
        const d = this.h[Math.min(GRID_N - 1, j + 1) * GRID_N + i]!;
        this.gx[j * GRID_N + i] = (r - l) / (2 * GRID_STEP);
        this.gz[j * GRID_N + i] = (d - u) / (2 * GRID_STEP);
      }
    }
  }

  private sample(f: Float32Array, x: number, z: number): number {
    const fx = Math.min(GRID_N - 1.001, Math.max(0, (x + GRID_HALF) / GRID_STEP));
    const fz = Math.min(GRID_N - 1.001, Math.max(0, (z + GRID_HALF) / GRID_STEP));
    const i = fx | 0;
    const j = fz | 0;
    const u = fx - i;
    const v = fz - j;
    const k = j * GRID_N + i;
    return (
      (f[k]! * (1 - u) + f[k + 1]! * u) * (1 - v) + (f[k + GRID_N]! * (1 - u) + f[k + GRID_N + 1]! * u) * v
    );
  }

  height(x: number, z: number): number {
    return this.sample(this.h, x, z);
  }
  /** Gradient: points uphill, length is the slope (rise over run). */
  gradX(x: number, z: number): number {
    return this.sample(this.gx, x, z);
  }
  gradZ(x: number, z: number): number {
    return this.sample(this.gz, x, z);
  }
  inWater(x: number, z: number): boolean {
    return this.height(x, z) < WATER_Y - 0.12;
  }
  onIce(x: number, z: number): boolean {
    return this.place.winter && this.height(x, z) < WATER_Y + 0.02;
  }
}

/** A moor never changes, so every run on it shares one bake. */
const baked = new Map<PlaceId, Terrain>();
export function terrain(place: Place): Terrain {
  let t = baked.get(place.id);
  if (!t) baked.set(place.id, (t = new Terrain(place)));
  return t;
}

/** Circles around the summit itself are too small to count as a lap. */
export function onSummit(hill: Hill, x: number, z: number): boolean {
  return Math.hypot(x - hill.x, z - hill.z) < hill.r * 0.32;
}

/** Index of the hill underfoot, or -1. */
export function hillAt(place: Place, x: number, z: number): number {
  return place.hills.findIndex((hill) => {
    const dx = x - hill.x;
    const dz = z - hill.z;
    return Math.hypot(dx, dz) < hillRadius(hill, Math.atan2(dz, dx));
  });
}
