/**
 * `boss_shadow` — wider, deeper version of entity_shadow for boss
 * encounters. Boss sprites are 2× the size, so the shadow needs to
 * match to sell the weight.
 */

import * as Phaser from 'phaser';

export function bakeBossShadow(scene: Phaser.Scene): void {
  const s = 80;
  const g = scene.add.graphics();
  const cx = s / 2, cy = s / 2;
  // ── BOSS PRESENCE RING — crimson & aged-gold Highland threat halo
  // etched around the footprint so bosses read unmistakably on any biome
  // while keeping their hand-painted sprites 100% vibrant (no red wash!). ──
  g.fillStyle(0x9a1818, 0.16);
  g.fillEllipse(cx, cy, 78, 28);
  g.lineStyle(2, 0xd43830, 0.58);
  g.strokeEllipse(cx, cy, 74, 26);
  g.lineStyle(1, 0xe8b848, 0.52);
  g.strokeEllipse(cx, cy, 68, 23);
  // Wide penumbra — boss casts a big presence
  g.fillStyle(0x0a1a0a, 0.22);
  g.fillEllipse(cx, cy, 70, 23);
  // Mid shadow
  g.fillStyle(0x081808, 0.33);
  g.fillEllipse(cx, cy, 58, 18);
  // Inner shadow
  g.fillStyle(0x061206, 0.48);
  g.fillEllipse(cx, cy, 42, 12);
  // Core contact — darkest point
  g.fillStyle(0x040e04, 0.58);
  g.fillEllipse(cx, cy, 26, 8);
  // ── HARD-EDGED GROUND-CONTACT SPOT — dense ellipse at the
  // centre, scaled up for boss footprint. ──
  g.fillStyle(0x020a02, 0.85);
  g.fillEllipse(cx, cy, 14, 4.4);
  g.fillStyle(0x000000, 0.7);
  g.fillEllipse(cx, cy, 8.4, 2.8);
  g.generateTexture('boss_shadow', s, s);
  g.destroy();
}
