import * as Phaser from 'phaser';
import { COLORS, COLORS_CSS } from '../../config';
import { textStyle } from '../typography';
import type { HudWidgetContext } from './hudWidget';

export interface HpBarRefs {
  frame: Phaser.GameObjects.Rectangle;
  bg: Phaser.GameObjects.Rectangle;
  fill: Phaser.GameObjects.Rectangle;
  gloss: Phaser.GameObjects.Rectangle;
  text: Phaser.GameObjects.Text;
}

export function buildHpBar(ctx: HudWidgetContext): HpBarRefs {
  const { scene, depth: d, hpBarW, hpBarH } = ctx;
  // Separate backing frame rect (no setStrokeStyle on resized rects — avoids
  // Phaser 4 WebGL stroke-geometry desync when width shrinks on narrow screens).
  const frame = ctx.addEl(
    scene.add.rectangle(10, 10, hpBarW + 4, hpBarH + 4, 0xc8a040, 0.78)
      .setOrigin(0, 0).setScrollFactor(0).setDepth(d - 0.2),
  );
  const bg = ctx.addEl(
    scene.add.rectangle(12, 12, hpBarW, hpBarH, 0x111522, 0.96)
      .setOrigin(0, 0).setScrollFactor(0).setDepth(d),
  );
  const fill = ctx.addEl(
    scene.add.rectangle(12, 12, hpBarW, hpBarH, COLORS.HP_RED)
      .setOrigin(0, 0).setScrollFactor(0).setDepth(d + 1),
  );
  // Subtle upper-edge specular sheen so the gauge reads as crafted glass/enamel.
  const gloss = ctx.addEl(
    scene.add.rectangle(12, 13, hpBarW, 4, 0xffffff, 0.24)
      .setOrigin(0, 0).setScrollFactor(0).setDepth(d + 1.5),
  );
  const text = ctx.addEl(
    scene.add.text(
      12 + hpBarW / 2, 12 + hpBarH / 2, '',
      textStyle('body', { color: COLORS_CSS.WARM_TAN }),
    ).setOrigin(0.5).setScrollFactor(0).setDepth(d + 2),
  );
  return { frame, bg, fill, gloss, text };
}
