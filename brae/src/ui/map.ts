/** The wee map in the corner, contours and all, drawn from the same hills you run on. */
import type { Sim } from '../sim/sim.ts';
import { terrain, WORLD_R } from '../sim/terrain.ts';
import { doorstep } from '../sim/visits.ts';
import type { Place } from '../sim/terrain.ts';

const SIZE = 320;
const at = (v: number): number => ((v / (WORLD_R + 3) + 1) * SIZE) / 2;

function sheet(place: Place): HTMLCanvasElement {
  const { croft, loch, winter } = place;
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d')!;
  const m = terrain(place);
  g.beginPath();
  g.arc(SIZE / 2, SIZE / 2, SIZE / 2 - 2, 0, 7);
  g.clip();
  g.fillStyle = winter ? '#eef3f8' : '#f4ecd6';
  g.fillRect(0, 0, SIZE, SIZE);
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
  g.fillStyle = winter ? '#a9dcec' : '#8cc4de';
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
  return c;
}

export class MiniMap {
  readonly canvas = document.createElement('canvas');
  private readonly sheets = new Map<string, HTMLCanvasElement>();
  constructor() {
    this.canvas.width = this.canvas.height = SIZE;
  }
  draw(sim: Sim, time: number): void {
    const g = this.canvas.getContext('2d')!;
    g.clearRect(0, 0, SIZE, SIZE);
    let base = this.sheets.get(sim.place.id);
    if (!base) this.sheets.set(sim.place.id, (base = sheet(sim.place)));
    g.drawImage(base, 0, 0);
    sim.hills.forEach((h, i) => {
      const x = at(h.x);
      const y = at(h.z);
      const lit = sim.lit[i];
      if (lit) {
        g.fillStyle = 'rgba(255,170,40,.5)';
        g.beginPath();
        g.arc(x, y, 17, 0, 7);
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
    g.save();
    g.translate(at(sim.x), at(sim.z));
    g.rotate(sim.heading);
    g.fillStyle = '#1f4fa8';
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
