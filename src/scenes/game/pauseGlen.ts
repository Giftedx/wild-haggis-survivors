import type { GameObjects } from 'phaser';

/** Print a glen around the pause controls. Only built on entry and resize. */
export function paintPauseGlen(g: GameObjects.Graphics, x: number, y: number, w: number, h: number, panel: number): void {
  g.setPosition(x, y);
  const side = (w - Math.max(410, panel)) / 2;
  if (side < 80) return;
  const moon = Math.min(side * 0.28, h * 0.13);
  const mx = w - side * 0.54;
  const my = h * 0.34;
  g.fillStyle(0xf98765, 0.07).fillCircle(mx, my, moon * 1.35);
  g.fillStyle(0xeea464, 0.16).fillCircle(mx, my, moon * 1.1);
  g.fillStyle(0xe5ad6c, 0.85).fillCircle(mx, my, moon);
  for (const s of [-1, 1]) {
    const u = (a: number) => s < 0 ? a * side : w - a * side;
    for (let j = 0; j < 23; j++) {
      const a = u(0.1 + (j * 17 % 23) / 28);
      const b = h * (0.06 + (j * 11 % 23) / 68);
      if (Math.hypot(a - mx, b - my) < moon) continue;
      g.fillStyle(0xffdda4, 0.62).fillRect(a, b, j % 4 ? 1 : 2, 2);
    }
    for (const [i, col] of [0x694669, 0x3e385c, 0x252b48, 0x121c30].entries()) {
      const base = 0.44 + 0.136 * i;
      g.fillStyle(col, 1);
      g.beginPath().moveTo(u(0), h);
      for (let j = 0; j <= 22; j++) {
        const a = j / 22;
        const ridge = 0.105 * Math.sin(a * 6 + s + i * 2) + 0.025 * Math.cos(j * 1.7);
        g.lineTo(u(a), h * Math.min(1, base + ridge + a * 0.16));
      }
      g.lineTo(u(1), h).closePath().fillPath();
    }
    for (let j = 0; j < 13; j++) {
      const a = j / 14;
      const cx = u(a);
      const foot = h * (0.8 + 0.13 * a);
      const size = h * (0.13 + 0.18 * (1 - a) + Math.sin(j * 7 + s) * 0.08);
      g.fillStyle(0x131e31);
      for (let t = 0; t < 3; t++) {
        const peak = foot - size + size * t * 0.21;
        const r = size * (0.1 + t * 0.045);
        g.fillTriangle(cx, peak, cx - r, peak + size * 0.57, cx + r, peak + size * 0.57);
      }
    }
    g.fillStyle(0x131e31).beginPath().moveTo(u(0), h).lineTo(u(0), 0.73 * h)
      .lineTo(u(1), 0.87 * h).lineTo(u(1), h).closePath().fillPath();
    // Gilded braid at the selvage, with the dark panel clear for text.
    g.fillStyle(0xd69953, 0.58).fillRect(u(1), 0, 2, h);
    g.fillRect(u(0.975), 0, 1, h);
    for (let j = 18; j < h; j += 40) {
      const cx = u(0.988);
      g.fillTriangle(cx - 4, j, cx + 4, j, cx, j - 8);
      g.fillTriangle(cx - 4, j, cx + 4, j, cx, j + 8);
    }
  }
}
