import * as Phaser from 'phaser';
import { COLORS_CSS } from '../../config';
import { textStyle } from '../typography';
import type { HudWidgetContext } from './hudWidget';

export interface ShieldDashRefs {
  shield: Phaser.GameObjects.Image;
  dashBg: Phaser.GameObjects.Rectangle;
  dashPrefix: Phaser.GameObjects.Text;
  dashSuffix: Phaser.GameObjects.Text;
  dashPips: Phaser.GameObjects.Image[];
}

/**
 * Shield icon + dash pill — right of the HP bar.
 *
 * Wrapped in a subtle Highland slate pill so the gold text & tartan-cross pips
 * read effortlessly over sunlit grass and stream water.
 */
export function buildShieldDash(
  ctx: HudWidgetContext,
  opts: { dashPipPool: number },
): ShieldDashRefs {
  const { scene, depth: d, hpBarW, hpBarH } = ctx;
  const shield = ctx.addEl(
    scene.add.image(12 + hpBarW + 10, 12 + hpBarH / 2, 'hud_shield')
      .setOrigin(0, 0.5).setScrollFactor(0).setDepth(d + 2).setVisible(false),
  ) as Phaser.GameObjects.Image;
  const dashBg = ctx.addEl(
    scene.add.rectangle(12 + hpBarW + 6, 12 + hpBarH / 2 + 20, 108, 20, 0x101524, 0.76)
      .setOrigin(0, 0.5)
      .setStrokeStyle(1, 0xc8a040, 0.48)
      .setScrollFactor(0).setDepth(d + 1).setVisible(false),
  ) as Phaser.GameObjects.Rectangle;
  const dashStyle = textStyle('body', { fontSize: '13px', color: COLORS_CSS.WHISKY_GOLD });
  const dashPrefix = ctx.addEl(
    scene.add.text(12 + hpBarW + 10, 12 + hpBarH / 2 + 20, '', dashStyle)
      .setOrigin(0, 0.5).setScrollFactor(0).setDepth(d + 2).setVisible(false),
  ) as Phaser.GameObjects.Text;
  const dashPips: Phaser.GameObjects.Image[] = [];
  for (let i = 0; i < opts.dashPipPool; i++) {
    const pip = ctx.addEl(
      scene.add.image(0, 0, 'hud_dash_pip_full')
        .setOrigin(0.5, 0.5).setScrollFactor(0).setDepth(d + 2).setVisible(false),
    ) as Phaser.GameObjects.Image;
    dashPips.push(pip);
  }
  const dashSuffix = ctx.addEl(
    scene.add.text(0, 0, '', dashStyle)
      .setOrigin(0, 0.5).setScrollFactor(0).setDepth(d + 2).setVisible(false),
  ) as Phaser.GameObjects.Text;
  return { shield, dashBg, dashPrefix, dashSuffix, dashPips };
}
