/** The wee map in the corner, contours and all, drawn from the same hills you run on. */
import type { Sim } from '../sim/sim.ts';
import { CROFT, HILLS, LOCH, moor, WORLD_R } from '../sim/terrain.ts';

const SIZE = 320;
const at = (v: number): number => ((v / (WORLD_R + 3) + 1) * SIZE) / 2;

function sheet(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d')!;
  const m = moor();
  g.beginPath();
  g.arc(SIZE / 2, SIZE / 2, SIZE / 2 - 2, 0, 7);
  g.clip();
  g.fillStyle = '#f4ecd6';
  g.fillRect(0, 0, SIZE, SIZE);
  for (const h of HILLS) {
    const x = at(h.x);
    const y = at(h.z);
    const r = (h.r / (WORLD_R + 3)) * SIZE * 0.55;
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, 'rgba(214,160,84,.55)');
    f.addColorStop(1, 'rgba(190,196,120,0)');
    g.fillStyle = f;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.fillStyle = '#8cc4de';
  g.beginPath();
  g.ellipse(at(LOCH.x), at(LOCH.z), (LOCH.r / WORLD_R) * SIZE * 0.44, (LOCH.r / WORLD_R) * SIZE * 0.4, 0, 0, 7);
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
    g.strokeStyle = level % 5 === 0 ? 'rgba(176,92,36,.95)' : 'rgba(190,110,50,.62)';
    g.lineWidth = level % 5 === 0 ? 2 : 1.1;
    g.stroke();
  }
  g.fillStyle = '#2b2028';
  g.fillRect(at(CROFT.x) - 5, at(CROFT.z) - 4, 10, 8);
  return c;
}

export class MiniMap {
  readonly canvas = document.createElement('canvas');
  private readonly base = sheet();
  constructor() {
    this.canvas.width = this.canvas.height = SIZE;
  }
  draw(sim: Sim, time: number): void {
    const g = this.canvas.getContext('2d')!;
    g.clearRect(0, 0, SIZE, SIZE);
    g.drawImage(this.base, 0, 0);
    HILLS.forEach((h, i) => {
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
    if (sim.bus && !sim.over) {
      g.save();
      g.translate(at(sim.bus.x), at(sim.bus.z));
      g.rotate(sim.bus.heading);
      g.fillStyle = Math.sin(time * 8) > 0 ? '#d3124f' : '#8a0c34';
      g.strokeStyle = '#fff8e6';
      g.lineWidth = 3;
      g.beginPath();
      g.rect(-13, -7, 26, 14);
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
