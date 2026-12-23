/**
 * The moor. One height function, baked once into a grid that both the rules and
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
export const LOCH = { x: -21, z: 21, r: 13 };
export const CROFT = { x: -20, z: -48, angle: 0.5 };
export const START = { x: 0, z: 5.5 };

export const HILLS: readonly Hill[] = [
  { name: 'The Wee Brae', x: 0, z: -14, r: 16, h: 6.2, a: 0.4, b: 2.1 },
  { name: 'Ben Tatty', x: 45, z: -31, r: 25, h: 11.5, a: 1.9, b: 0.2 },
  { name: "Gran's Knowe", x: -46, z: -19, r: 19, h: 8, a: 3.0, b: 1.4 },
  { name: 'Sheep Law', x: 35, z: 25, r: 18.5, h: 8.2, a: 5.1, b: 3.3 },
  { name: 'The Muckle Dod', x: -2, z: 55, r: 18, h: 7.6, a: 0.9, b: 5.0 },
  { name: 'Auld Baldy', x: -55, z: 33, r: 20, h: 8.8, a: 2.4, b: 4.2 },
];

const STONES: Obstacle[] = Array.from({ length: 7 }, (_, i) => {
  const t = (i / 7) * Math.PI * 2 + 0.3;
  return { x: 62 + Math.cos(t) * 6.5, z: 2 + Math.sin(t) * 6.5, r: 0.8, kind: 'stone' as const };
});
const PINES: Obstacle[] = (
  [
    [-4, -58], [1, -62], [6, -57], [12, -63], [-1, -68], [-33, -52], [-37, -58], [-30, -60],
    [68, 38], [72, 32], [64, 43], [73, 42], [24, 62], [29, 66], [22, 69], [33, 60],
    [-72, 4], [-76, -2], [-74, 11], [-38, 62], [-32, 67], [-41, 68],
  ] as const
).map(([x, z]) => ({ x, z, r: 0.7, kind: 'pine' as const }));

export const OBSTACLES: readonly Obstacle[] = [
  { x: CROFT.x, z: CROFT.z, r: 4.4, kind: 'croft' },
  ...STONES,
  ...PINES,
];

export function hillRadius(hill: Hill, angle: number): number {
  return hill.r * (1 + 0.05 * Math.sin(2 * angle + hill.a) + 0.035 * Math.sin(3 * angle + hill.b));
}

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The true surface. Only used to bake the grid. */
export function rawHeight(x: number, z: number): number {
  let y = 0;
  for (const hill of HILLS) {
    const dx = x - hill.x;
    const dz = z - hill.z;
    const d = Math.hypot(dx, dz);
    if (d > hill.r * 1.1) continue;
    const t = d / hillRadius(hill, Math.atan2(dz, dx));
    if (t < 1) y += hill.h * 0.5 * (1 + Math.cos(Math.PI * Math.max(0, t * 1.06 - 0.06)));
  }
  // Rough ground, calmer on the hills so their flanks stay readable.
  const rough = 0.22 * Math.sin(x * 0.19 + 1.3) * Math.cos(z * 0.23) + 0.16 * Math.sin(x * 0.41 - z * 0.33);
  y += rough * (1 - Math.min(1, y / 2) * 0.8);
  const dl = Math.hypot(x - LOCH.x, (z - LOCH.z) * 1.15);
  y -= 2.1 * (1 - smooth(LOCH.r * 0.35, LOCH.r, dl));
  // The rim: bigger hills all round, too steep to be part of the moor.
  const dw = Math.hypot(x, z);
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

  constructor() {
    for (let j = 0; j < GRID_N; j++) {
      for (let i = 0; i < GRID_N; i++) {
        this.h[j * GRID_N + i] = rawHeight(i * GRID_STEP - GRID_HALF, j * GRID_STEP - GRID_HALF);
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
}

/** The moor never changes, so every run shares one bake. */
let shared: Terrain | null = null;
export function moor(): Terrain {
  return (shared ??= new Terrain());
}

/** Index of the hill underfoot, or -1. */
export function hillAt(x: number, z: number): number {
  for (let i = 0; i < HILLS.length; i++) {
    const hill = HILLS[i]!;
    const dx = x - hill.x;
    const dz = z - hill.z;
    if (Math.hypot(dx, dz) < hillRadius(hill, Math.atan2(dz, dx))) return i;
  }
  return -1;
}
