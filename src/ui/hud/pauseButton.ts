import * as Phaser from 'phaser';
import { COLORS_CSS } from '../../config';
import { textStyle } from '../typography';
import { computeMinTapHitArea } from '../../utils/touchTargets';
import type { HudWidgetContext } from './hudWidget';

export interface PauseButtonRefs {
  frame: Phaser.GameObjects.Rectangle;
  bg: Phaser.GameObjects.Rectangle;
  text: Phaser.GameObjects.Text;
}

/**
 * Pause button — right-anchored top edge inside a dark Highland slate plaque
 * framed by an aged-gold backing rect (no setStrokeStyle on resized rects).
 *
 * W95 — explicit ≥44pt hit area for touch ergonomics.
 */
export function buildPauseButton(ctx: HudWidgetContext): PauseButtonRefs {
  const { scene, depth: d, viewport } = ctx;
  const { width } = viewport;
  const frame = ctx.addEl(
    scene.add.rectangle(width - 10, 38, 38, 32, 0xc8a040, 0.72)
      .setOrigin(1, 0).setScrollFactor(0).setDepth(d - 0.2),
  ) as Phaser.GameObjects.Rectangle;
  const bg = ctx.addEl(
    scene.add.rectangle(width - 12, 40, 34, 28, 0x111524, 0.9)
      .setOrigin(1, 0).setScrollFactor(0).setDepth(d),
  ) as Phaser.GameObjects.Rectangle;
  const text = ctx.addEl(
    scene.add.text(width - 29, 54, '| |', textStyle('heading', { fontSize: '18px', color: COLORS_CSS.WARM_TAN }))
      .setOrigin(0.5, 0.5).setScrollFactor(0).setDepth(d + 1),
  ) as Phaser.GameObjects.Text;
  const hit = computeMinTapHitArea(bg.width, bg.height, { x: 1, y: 0 });
  bg.setInteractive({
    hitArea: new Phaser.Geom.Rectangle(hit.x, hit.y, hit.width, hit.height),
    hitAreaCallback: Phaser.Geom.Rectangle.Contains,
    useHandCursor: true,
  } as Phaser.Types.Input.InputConfiguration);
  text.setInteractive({
    hitArea: new Phaser.Geom.Rectangle(-22, -22, 44, 44),
    hitAreaCallback: Phaser.Geom.Rectangle.Contains,
    useHandCursor: true,
  } as Phaser.Types.Input.InputConfiguration);
  return { frame, bg, text };
}
