/** The wee map in the corner, contours and all, drawn from the same hills you run on. */
import { TIDE } from '../sim/data.ts';
import type { Sim } from '../sim/sim.ts';
import { terrain, WORLD_R } from '../sim/terrain.ts';
import { doorstep } from '../sim/visits.ts';
import type { Place } from '../sim/terrain.ts';

const SIZE = 320;
const at = (v: number): number => ((v / (WORLD_R + 3) + 1) * SIZE) / 2;

/** The moor from above. `sea` is where the water stands on a tidal one. */
function sheet(place: Place, sea: number | null): HTMLCanvasElement {
  const { croft, loch, winter } = place;
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d')!;
  const m = terrain(place);
  g.beginPath();
  g.arc(SIZE / 2, SIZE / 2, SIZE / 2 - 2, 0, 7);
  g.clip();
  g.fillStyle = winter ? '#eef3f8' : place.tidal ? '#ecdcae' : '#f4ecd6';
  g.fillRect(0, 0, SIZE, SIZE);
  if (sea !== null) {
    const px = 2;
    for (let i = 0; i < SIZE; i += px) {
      for (let j = 0; j < SIZE; j += px) {
        const h = m.height((((i + px / 2) * 2) / SIZE - 1) * (WORLD_R + 3), (((j + px / 2) * 2) / SIZE - 1) * (WORLD_R + 3));
        g.fillStyle = h < sea ? (h < sea - 0.8 ? '#6fb4d2' : '#93cbe0') : h > 1.1 ? '#dfe0ac' : '#ecdcae';
        g.fillRect(i, j, px, px);
      }
    }
  }
  for (const h of place.hills) {
    const x = at(h.x);
    const y = at(h.z);
    const r = (h.r / (WORLD_R + 3)) * SIZE * 0.55;
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, winter ? 'rgba(120,150,200,.5)' : 'rgba(214,160,84,.55)');
    f.addColorStop(1, winter ? 'rgba(170,190,220,0)' : 'rgba(190,196,120,0)');
    g.fillStyle = f;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.fillStyle = winter ? '#a9dcec' : place.tidal ? 'transparent' : '#8cc4de';
  g.beginPath();
  g.ellipse(at(loch.x), at(loch.z), (loch.r / WORLD_R) * SIZE * 0.44, (loch.r / WORLD_R) * SIZE * 0.4, 0, 0, 7);
  g.fill();
  // Contours by marching squares.
  const n = 130;
  const step = (WORLD_R * 2) / n;
  for (let level = 1; level < 12; level++) {
    g.beginPath();
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const x = -WORLD_R + i * step;
        const z = -WORLD_R + j * step;
        const p: [number, number][] = [[x, z], [x + step, z], [x + step, z + step], [x, z + step]];
        const h = p.map(([a, b]) => m.height(a, b) - level);
        const cut: [number, number][] = [];
        for (let k = 0; k < 4; k++) {
          const a = h[k]!;
          const b = h[(k + 1) % 4]!;
          if (a > 0 === b > 0) continue;
          const t = a / (a - b);
          const q = p[(k + 1) % 4]!;
          cut.push([p[k]![0] + (q[0] - p[k]![0]) * t, p[k]![1] + (q[1] - p[k]![1]) * t]);
        }
        if (cut.length >= 2) {
          g.moveTo(at(cut[0]![0]), at(cut[0]![1]));
          g.lineTo(at(cut[1]![0]), at(cut[1]![1]));
        }
      }
    }
    g.strokeStyle = winter ? (level % 5 === 0 ? 'rgba(50,84,140,.95)' : 'rgba(80,116,170,.6)') : level % 5 === 0 ? 'rgba(176,92,36,.95)' : 'rgba(190,110,50,.62)';
    g.lineWidth = level % 5 === 0 ? 2 : 1.1;
    g.stroke();
  }
  g.fillStyle = '#2b2028';
  g.fillRect(at(croft.x) - 5, at(croft.z) - 4, 10, 8);
  // Antique Ordnance Survey paper vignette, fine engraved bezel rule and cardinal compass ticks.
  const vig = g.createRadialGradient(SIZE / 2, SIZE / 2, SIZE * 0.3, SIZE / 2, SIZE / 2, SIZE * 0.5);
  vig.addColorStop(0, 'rgba(130,96,52,0)');
  vig.addColorStop(1, winter ? 'rgba(60,92,136,.16)' : 'rgba(128,88,44,.18)');
  g.fillStyle = vig;
  g.fillRect(0, 0, SIZE, SIZE);
  g.strokeStyle = winter ? 'rgba(42,68,110,.34)' : 'rgba(92,58,34,.32)';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(SIZE / 2, SIZE / 2, SIZE / 2 - 7, 0, 7);
  g.stroke();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    g.beginPath();
    g.moveTo(SIZE / 2 + Math.cos(a) * (SIZE / 2 - 14), SIZE / 2 + Math.sin(a) * (SIZE / 2 - 14));
    g.lineTo(SIZE / 2 + Math.cos(a) * (SIZE / 2 - 4), SIZE / 2 + Math.sin(a) * (SIZE / 2 - 4));
    g.stroke();
  }
  g.fillStyle = winter ? '#2c466e' : '#5e3a24';
  g.font = '700 16px Cabin, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'top';
  g.fillText('N', SIZE / 2, 13);
  return c;
}

export class MiniMap {
  readonly canvas = document.createElement('canvas');
  private readonly sheets = new Map<string, HTMLCanvasElement>();
  constructor() {
    this.canvas.width = this.canvas.height = SIZE;
  }
  draw(sim: Sim, time: number, rival: { x: number; z: number } | null): void {
    const g = this.canvas.getContext('2d')!;
    g.clearRect(0, 0, SIZE, SIZE);
    const get = (id: string, sea: number | null): HTMLCanvasElement => {
      let s = this.sheets.get(id);
      if (!s) this.sheets.set(id, (s = sheet(sim.place, sea)));
      return s;
    };
    if (sim.place.tidal) {
      g.drawImage(get('strand', TIDE.low), 0, 0);
      g.globalAlpha = (sim.tide.y - TIDE.low) / (TIDE.high - TIDE.low);
      if (g.globalAlpha > 0) g.drawImage(get('strand in', TIDE.high), 0, 0);
      g.globalAlpha = 1;
    } else g.drawImage(get(sim.place.id, null), 0, 0);
    // The reel so far is a ribbon from hill to hill, and wherever it could go next is waiting.
    const { hills } = sim.reel;
    if (hills.length && !sim.over) {
      g.strokeStyle = '#d3124f';
      g.lineWidth = 6;
      g.lineJoin = g.lineCap = 'round';
      g.beginPath();
      for (const i of hills) g.lineTo(at(sim.hills[i]!.x), at(sim.hills[i]!.z));
      g.stroke();
      g.lineWidth = 3.5;
      sim.hills.forEach((h, i) => {
        if (hills.includes(i)) return;
        g.beginPath();
        g.arc(at(h.x), at(h.z), 20 + 3 * Math.sin(time * 5), 0, 7);
        g.stroke();
      });
    }
    sim.hills.forEach((h, i) => {
      const x = at(h.x);
      const y = at(h.z);
      const lit = sim.lit[i];
      if (lit) {
        const pulse = 17 + 2.2 * Math.sin(time * 4 + i);
        const halo = g.createRadialGradient(x, y, 4, x, y, pulse + 4);
        halo.addColorStop(0, 'rgba(255,190,56,.75)');
        halo.addColorStop(1, 'rgba(255,140,28,0)');
        g.fillStyle = halo;
        g.beginPath();
        g.arc(x, y, pulse + 4, 0, 7);
        g.fill();
      }
      g.fillStyle = lit ? '#d2430f' : '#2b2028';
      g.strokeStyle = '#fff8e6';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(x, y - 12);
      g.lineTo(x + 11, y + 9);
      g.lineTo(x - 11, y + 9);
      g.closePath();
      g.stroke();
      g.fill();
    });
    if (!sim.stones.used) {
      const x = at(sim.place.stones.x);
      const y = at(sim.place.stones.z);
      g.fillStyle = '#1d6f63';
      g.strokeStyle = '#fff8e6';
      g.lineWidth = 5;
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * 6.283;
        g.moveTo(x + Math.cos(a) * 9 + 3.2, y + Math.sin(a) * 9);
        g.arc(x + Math.cos(a) * 9, y + Math.sin(a) * 9, 3.2, 0, 6.3);
      }
      g.stroke();
      g.fill();
    }
    if (sim.pie <= 0) {
      const d = doorstep(sim.place);
      const y = at(d.z) + 6;
      g.fillStyle = '#e0912c';
      g.strokeStyle = '#2b2028';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(at(d.x) - 13, y);
      g.arc(at(d.x), y, 11, Math.PI, 0);
      g.lineTo(at(d.x) + 13, y);
      g.lineTo(at(d.x) + 8, y + 7);
      g.lineTo(at(d.x) - 8, y + 7);
      g.closePath();
      g.fill();
      g.stroke();
    }
    if (sim.warden && !sim.over) {
      g.fillStyle = '#1779c9';
      g.strokeStyle = '#fff8e6';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(at(sim.warden.who.x), at(sim.warden.who.z), 8, 0, 7);
      g.stroke();
      g.fill();
      const h = sim.hills[sim.warden.hill]!;
      g.strokeStyle = '#1779c9';
      g.lineWidth = 5;
      g.beginPath();
      g.arc(at(h.x), at(h.z), 20 + 4 * Math.sin(time * 6), 0, 7);
      g.stroke();
    }
    if (rival) {
      g.fillStyle = '#e4f3ff';
      g.strokeStyle = '#3d6a94';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(at(rival.x), at(rival.z), 7, 0, 7);
      g.fill();
      g.stroke();
    }
    if (sim.chief && !sim.over) {
      g.fillStyle = '#d3124f';
      g.strokeStyle = '#fff8e6';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(at(sim.chief.who.x), at(sim.chief.who.z), 9, 0, 7);
      g.stroke();
      g.fill();
    }
    if (sim.boss && !sim.over) {
      g.save();
      g.translate(at(sim.boss.x), at(sim.boss.z));
      g.rotate(sim.boss.heading);
      g.fillStyle = Math.sin(time * 8) > 0 ? '#d3124f' : '#8a0c34';
      g.strokeStyle = '#fff8e6';
      g.lineWidth = 3;
      g.beginPath();
      if (sim.boss.kind === 'bus') g.rect(-13, -7, 26, 14);
      else g.arc(0, 0, 11, 0, 7);
      g.stroke();
      g.fill();
      g.restore();
    }
    for (const [who, blue] of [[sim.pal, '#0f8fc4'], [sim, '#1f4fa8']] as const) {
      if (!who) continue;
      g.save();
      g.translate(at(who.x), at(who.z));
      g.rotate(who.heading);
      g.fillStyle = sim.pal && who === sim ? '#d98200' : blue;
      g.strokeStyle = '#fff8e6';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(15, 0);
      g.lineTo(-10, -10);
      g.lineTo(-5, 0);
      g.lineTo(-10, 10);
      g.closePath();
      g.stroke();
      g.fill();
      g.restore();
    }
  }
}
