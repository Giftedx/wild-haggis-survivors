/** Something to send your mammy: the picture from the moment you won, made into a card. */
import type { Sim } from '../sim/sim.ts';
import { say } from './say.ts';

export const SHOT = [960, 600] as const;

export function postcard(shot: HTMLCanvasElement, sim: Sim, line: string): HTMLCanvasElement {
  const [w, h] = SHOT;
  const pad = 26;
  const foot = 86;
  const c = document.createElement('canvas');
  c.width = w + pad * 2;
  c.height = h + pad + foot;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f6eedb';
  g.fillRect(0, 0, c.width, c.height);
  // Subtle deckled parchment outer frame rule.
  g.strokeStyle = 'rgba(138, 104, 62, .28)';
  g.lineWidth = 2;
  g.strokeRect(10, 10, c.width - 20, c.height - 20);
  g.drawImage(shot, pad, pad);
  const dusk = g.createLinearGradient(0, pad, 0, pad + 210);
  dusk.addColorStop(0, 'rgba(32,18,40,.76)');
  dusk.addColorStop(1, 'rgba(32,18,40,0)');
  g.fillStyle = dusk;
  g.fillRect(pad, pad, w, 210);
  // Crisp inner white print border framing the moor photograph.
  g.strokeStyle = 'rgba(255, 248, 232, .45)';
  g.lineWidth = 2;
  g.strokeRect(pad + 6, pad + 6, w - 12, h - 12);
  const face = '"Hammersmith One", "Trebuchet MS", sans-serif';
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#fff6e0';
  g.font = `30px ${face}`;
  g.fillText(say('Greetings from'), pad + 30, pad + 54);
  const place = say(sim.place.name);
  let size = 76;
  do g.font = `${size}px ${face}`; while (g.measureText(place).width > w - 250 && (size -= 4) > 30);
  g.fillStyle = '#8f0b39';
  g.fillText(place, pad + 28, pad + 60 + size);
  g.fillStyle = '#fff6e0';
  g.fillText(place, pad + 28, pad + 56 + size);
  // First class.
  const [sx, sy] = [pad + w - 142, pad + 24];
  g.fillStyle = '#fffaf0';
  g.fillRect(sx, sy, 116, 138);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 9; i++) for (const y of [sy, sy + 138]) { g.beginPath(); g.arc(sx + 2 + i * 14, y, 4, 0, 7); g.fill(); }
  g.globalCompositeOperation = 'destination-over';
  g.drawImage(shot, pad, pad);
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = '#c41350';
  g.fillRect(sx + 10, sy + 12, 96, 114);
  const [x, y] = [sx + 58, sy + 76];
  const blob = (color: string, dx: number, dy: number, rx: number, ry: number): void => { g.fillStyle = color; g.beginPath(); g.ellipse(x + dx, y + dy, rx, ry, 0, 0, 7); g.fill(); };
  blob('#5a3418', -15, 24, 5, 12); blob('#5a3418', 16, 27, 5, 17);
  blob('#e0a04a', 0, 4, 33, 25); blob('#1f4fa8', 0, -20, 28, 10); blob('#e8283f', 0, -32, 7, 7);
  for (const k of [-1, 1]) { blob('#fff', k * 11, -4, 9, 9); blob('#14141a', k * 9, -3, 4.5, 4.5); }
  blob('#e8927c', 0, 10, 8, 5);
  g.fillStyle = '#fff6e0';
  g.font = `17px ${face}`;
  g.fillText('1st', sx + 17, sy + 33);
  // Classic wavy postmark cancellation ink grazing the stamp corner.
  g.save();
  g.strokeStyle = 'rgba(36, 22, 40, .42)';
  g.lineWidth = 2.2;
  g.beginPath();
  g.arc(sx - 18, sy + 104, 34, 0, 7);
  g.stroke();
  g.beginPath();
  g.arc(sx - 18, sy + 104, 24, 0, 7);
  g.stroke();
  for (let k = 0; k < 3; k++) {
    g.beginPath();
    const py = sy + 92 + k * 12;
    g.moveTo(sx + 16, py);
    g.quadraticCurveTo(sx + 34, py - 6, sx + 52, py);
    g.quadraticCurveTo(sx + 70, py + 6, sx + 88, py);
    g.stroke();
  }
  g.restore();
  g.fillStyle = '#2b2028';
  g.font = `600 27px Cabin, "Trebuchet MS", sans-serif`;
  g.fillText(line, pad + 4, h + pad + 53, w - 190);
  g.textAlign = 'right';
  g.fillStyle = '#8f0b39';
  g.font = `28px ${face}`;
  g.fillText('Wild Haggis', pad + w - 4, h + pad + 53);
  return c;
}
