/** Beasts who were here first. They graze, they stare, and they leg it when you come through. Only for looks. */
import { WORLD_R } from '../sim/terrain.ts';
import type { Place, Terrain } from '../sim/terrain.ts';
import type { Folk } from './folk.ts';

interface Beast { x: number; z: number; h: number; to: number; run: number; wait: number; phase: number; size: number }
const HERD = 16;

export class Critters {
  private readonly place: Place;
  private readonly g: Terrain;
  private readonly all: Beast[] = [];

  constructor(place: Place, g: Terrain) {
    this.place = place;
    this.g = g;
    for (let i = 0; this.all.length < HERD && i < 400; i++) {
      // In twos and threes, up the sides of the hills.
      const mate = this.all.length % 3 ? this.all[this.all.length - 1] : null;
      const a = Math.random() * 6.283;
      const d = Math.sqrt(Math.random()) * (WORLD_R - 12);
      const x = mate ? mate.x + (Math.random() - 0.5) * 6 : Math.cos(a) * d;
      const z = mate ? mate.z + (Math.random() - 0.5) * 6 : Math.sin(a) * d;
      if (this.ok(x, z) && (mate || Math.hypot(x - place.start.x, z - place.start.z) > 9)) this.all.push({ x, z, h: a, to: a, run: 0, wait: Math.random() * 5, phase: Math.random() * 6, size: 0.9 + Math.random() * 0.25 });
    }
  }
  private ok(x: number, z: number): boolean {
    const { place, g } = this;
    if (Math.hypot(x, z) > WORLD_R - 6 || g.height(x, z) < (place.tidal ? 1.6 : -0.4)) return false;
    return !place.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 1);
  }

  draw(folk: Folk, x: number, z: number, scary: number, dt: number, seen: (x: number, y: number, z: number, r: number) => boolean, shadow?: (x: number, y: number, z: number, r: number) => void): void {
    const { winter, tidal } = this.place;
    const kind = winter ? 'hare' : tidal ? 'puffin' : 'sheep';
    const fast = winter ? 12 : tidal ? 4.5 : 8.5;
    for (const [i, b] of this.all.entries()) {
      const dx = b.x - x;
      const dz = b.z - z;
      const d = Math.hypot(dx, dz);
      if (d < 5 + scary * 5 && b.run < 0.5) {
        b.run = 1.6 + Math.random();
        b.to = Math.atan2(dz, dx) + (Math.random() - 0.5) * 1.1;
      }
      b.run -= dt;
      b.wait -= dt;
      if (b.run <= 0 && b.wait <= 0) {
        b.wait = 2 + Math.random() * 6;
        b.to = b.h + (Math.random() - 0.5) * 2.4;
      }
      const pace = b.run > 0 ? fast * Math.min(1, b.run * 1.5) : b.wait < 1.2 ? 0.8 : 0;
      let turn = b.to - b.h;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      b.h += turn * Math.min(1, dt * (b.run > 0 ? 9 : 2));
      const nx = b.x + Math.cos(b.h) * pace * dt;
      const nz = b.z + Math.sin(b.h) * pace * dt;
      if (this.ok(nx, nz)) { b.x = nx; b.z = nz; } else b.to = b.h + 1.9;
      b.phase += pace * dt * (tidal ? 5 : 2.4);
      const y = this.g.height(b.x, b.z);
      if (!seen(b.x, y, b.z, 2)) continue;
      const hop = b.run > 0 ? Math.abs(Math.sin(b.phase)) * (winter ? 0.6 : 0.16) : 0;
      const lean = -Math.atan(Math.cos(b.h) * this.g.gradX(b.x, b.z) + Math.sin(b.h) * this.g.gradZ(b.x, b.z));
      folk.put(kind, i, b.x, y + hop, b.z, b.h, b.phase, 0, b.size * (tidal ? 1.25 : winter ? 1.15 : 1.2), tidal ? 0 : lean);
      shadow?.(b.x, y, b.z, b.size * (tidal ? 0.42 : winter ? 0.46 : 0.68) * Math.max(0.55, 1 - hop * 0.45));
    }
  }
}
