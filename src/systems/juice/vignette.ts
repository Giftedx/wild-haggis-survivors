import * as Phaser from 'phaser';

/**
 * Draw a subtle, static twilight-moor camera vignette behind the HUD.
 * Gently frames the sunlit central combat arena AND lifts edge-anchored HUD
 * text/bars off light grass or stream tiles. Never animated (zero PEAT risk).
 */
export function drawAmbientMoorVignette(
  gfx: Phaser.GameObjects.Graphics,
  width: number,
  height: number,
): void {
  gfx.clear();
  const maxInset = Math.min(72, Math.round(Math.min(width, height) * 0.14));
  const steps = 6;
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    const inset = Math.round((1 - t) * maxInset);
    // Top edge slightly stronger to anchor the top HUD bar cleanly
    const topAlpha = (t * t) * 0.24 + 0.025;
    const sideAlpha = (t * t) * 0.15;
    gfx.fillStyle(0x0b0f1c, topAlpha);
    gfx.fillRect(0, 0, width, inset);
    gfx.fillStyle(0x0b0f1c, sideAlpha);
    gfx.fillRect(0, height - inset, width, inset);
    gfx.fillRect(0, 0, inset, height);
    gfx.fillRect(width - inset, 0, inset, height);
  }
}

/** Draw the danger vignette — warm ember glow, not cold alarm red.
 *  Two layers: deep crimson base + amber outer edge for a hearthfire-dying feel.
 *
 *  Pure draw — caller owns the Graphics object and the layout dimensions.
 *  Re-call whenever layout changes (resize) so the vignette refits. */
export function drawDangerVignette(
  gfx: Phaser.GameObjects.Graphics,
  width: number,
  height: number,
): void {
  gfx.clear();

  // Deep crimson base layer — the danger signal
  const steps = 8;
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    const inset = (1 - t) * 80;
    const alpha = t * t * 0.5;
    gfx.fillStyle(0x881111, alpha);
    gfx.fillRect(0, 0, width, inset);
    gfx.fillRect(0, height - inset, width, inset);
    gfx.fillRect(0, 0, inset, height);
    gfx.fillRect(width - inset, 0, inset, height);
  }
  // Warm amber outer fringe — like embers at the edge of the hearth
  for (let i = 0; i < 4; i++) {
    const t = i / 4;
    const inset = (1 - t) * 30;
    const alpha = t * t * 0.25;
    gfx.fillStyle(0xcc6622, alpha);
    gfx.fillRect(0, 0, width, inset);
    gfx.fillRect(0, height - inset, width, inset);
    gfx.fillRect(0, 0, inset, height);
    gfx.fillRect(width - inset, 0, inset, height);
  }
}
