import type { GameObjects } from 'phaser';
import { PALETTE } from '../../art/palettes';
import { paintTartanSheen } from '../../ui/highlandChrome';

export interface PauseGlenMoon {
  readonly mx: number;
  readonly my: number;
  readonly moon: number;
}

/**
 * Print a moonlit Highland glen framing an opaque hearth-slate pause column.
 * Smooth undulating Cairngorm ridges replace jagged triangles, and the central
 * panel fully occludes combat toasts/boss bars beneath it.
 */
export function paintPauseGlen(
  g: GameObjects.Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  panel: number,
): PauseGlenMoon | null {
  g.setPosition(x, y);
  const panelW = Math.min(w - 24, Math.max(430, panel));
  const side = (w - panelW) / 2;

  // Opaque rich Highland slate central column so ZERO combat clutter bleeds through
  const panelLeft = (w - panelW) / 2;
  g.fillStyle(0x0e1322, 0.98);
  g.fillRect(panelLeft, 0, panelW, h);
  g.fillStyle(PALETTE.gold.warm, 0.06);
  g.fillRect(panelLeft + 4, 0, panelW - 8, Math.round(h * 0.24));
  paintTartanSheen(g, panelLeft + 6, 8, panelW - 12, h - 16, PALETTE.heather.dark, PALETTE.gold.aged, 0.045);

  if (side < 64) {
    // Still draw delicate brass vertical rules on narrower viewports
    g.fillStyle(PALETTE.gold.aged, 0.6);
    g.fillRect(panelLeft, 0, 2, h);
    g.fillRect(panelLeft + panelW - 2, 0, 2, h);
    return null;
  }

  // Deep twilight sky wash on the flanking glen panes
  g.fillStyle(0x0b101e, 0.92);
  g.fillRect(0, 0, side, h);
  g.fillRect(w - side, 0, side, h);

  // Crisp harvest moon disc (silky radial halo is layered via softMist in PauseMenu)
  const moon = Math.min(side * 0.22, h * 0.095);
  const mx = w - side * 0.52;
  const my = h * 0.30;
  g.fillStyle(PALETTE.gold.warm, 0.96).fillCircle(mx, my, moon);
  g.fillStyle(0xfff2c2, 0.42).fillCircle(mx - moon * 0.2, my - moon * 0.2, moon * 0.6);
  g.fillStyle(PALETTE.peat.mid, 0.16).fillCircle(mx - moon * 0.28, my + moon * 0.22, moon * 0.24);
  g.fillStyle(PALETTE.peat.mid, 0.12).fillCircle(mx + moon * 0.34, my - moon * 0.24, moon * 0.14);

  for (const s of [-1, 1]) {
    const u = (a: number) => s < 0 ? a * side : w - a * side;
    // Quiet stars across upper twilight glen
    for (let j = 0; j < 24; j++) {
      const a = u(0.08 + ((j * 17) % 23) / 26);
      const b = h * (0.05 + ((j * 11) % 23) / 56);
      if (Math.hypot(a - mx, b - my) < moon * 1.4) continue;
      g.fillStyle(j % 3 === 0 ? PALETTE.gold.warm : PALETTE.heather.bright, 0.55);
      g.fillRect(a, b, j % 4 ? 1 : 2, 2);
    }
    // Smooth organic Highland hill layers (harmonized with MainMenu dusk palette)
    for (const [i, col] of [0x2a2442, 0x20263e, 0x161d32, 0x0f1526].entries()) {
      const base = 0.52 + 0.115 * i;
      g.fillStyle(col, 1);
      g.beginPath().moveTo(u(0), h);
      for (let j = 0; j <= 24; j++) {
        const a = j / 24;
        const ridge = 0.065 * Math.sin(a * 4.2 + s * 1.1 + i * 1.6)
          + 0.022 * Math.cos(a * 9.5 + i * 2.1);
        g.lineTo(u(a), h * Math.min(1, base + ridge + a * 0.11));
      }
      g.lineTo(u(1), h).closePath().fillPath();
    }
    // Soft Scots pine silhouettes anchored along the glen floor
    for (let j = 0; j < 11; j++) {
      const a = 0.06 + (j / 12) * 0.86;
      const cx = u(a);
      const foot = h * (0.83 + 0.11 * a);
      const size = h * (0.11 + 0.14 * (1 - a) + Math.sin(j * 5 + s) * 0.04);
      g.fillStyle(0x0b101d, 1);
      for (let t = 0; t < 3; t++) {
        const peak = foot - size + size * t * 0.22;
        const r = size * (0.09 + t * 0.042);
        g.fillTriangle(cx, peak, cx - r, peak + size * 0.54, cx + r, peak + size * 0.54);
      }
    }
    g.fillStyle(0x0b101d, 1).beginPath().moveTo(u(0), h).lineTo(u(0), 0.78 * h)
      .lineTo(u(1), 0.9 * h).lineTo(u(1), h).closePath().fillPath();
    // Gilded Celtic selvage braid framing the central pause column
    g.fillStyle(PALETTE.gold.aged, 0.72).fillRect(u(1), 0, 2, h);
    g.fillStyle(PALETTE.gold.aged, 0.35).fillRect(u(0.975), 0, 1, h);
    for (let j = 22; j < h; j += 44) {
      const cx = u(0.988);
      g.fillStyle(PALETTE.gold.warm, 0.75);
      g.fillTriangle(cx - 3.5, j, cx + 3.5, j, cx, j - 7);
      g.fillTriangle(cx - 3.5, j, cx + 3.5, j, cx, j + 7);
    }
  }
  return { mx: x + mx, my: y + my, moon };
}
