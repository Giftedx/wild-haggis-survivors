/**
 * Small link to the new game, in the top left corner of the main menu.
 *
 * The corner beside the haggis is the only spot that stays clear on every
 * phone size and text size, so the text shrinks to fit it if it must.
 */
import { GAME_FONT } from '../../config';
import type * as Phaser from 'phaser';
import { t } from '../../core/i18n';
import type { SeedLinkStyleSet } from '../seedLinkStyle';

const MARGIN = 2;
const PAD = 5;
/** Ends above the title, and is tall enough for a thumb. */
const HEIGHT = 40;

/** Text scale that keeps the link inside its box. */
export function fitLinkScale(
  uiScale: number,
  size: { width: number; height: number },
  maxWidth: number,
  maxHeight: number,
): number {
  return Math.min(uiScale, maxWidth / size.width, maxHeight / size.height);
}

/** Break a line in two near its middle. */
export function splitInTwo(line: string): string {
  const words = line.split(' ');
  const half = Math.ceil(words.length / 2);
  return `${words.slice(0, half).join(' ')}\n${words.slice(half).join(' ')}`;
}

export interface NewGameLinkOpts {
  x: number;
  y: number;
  /** Clear width from `x` to the haggis. */
  width: number;
  uiScale: number;
  style: SeedLinkStyleSet;
  onActivate: () => void;
}

/** Draws the link. Returns its box, which also carries the focus outline. */
export function createNewGameLink(
  scene: Phaser.Scene,
  { x, y, width, uiScale, style, onActivate }: NewGameLinkOpts,
): Phaser.GameObjects.Rectangle {
  const line = t('ui.menu.new_game_link');
  const fit = () => fitLinkScale(uiScale, text, width - MARGIN - PAD * 2, HEIGHT - 2);
  const text = scene.add
    .text(x + MARGIN + PAD, y + MARGIN + HEIGHT / 2, line, {
      fontFamily: GAME_FONT,
      fontSize: '15px',
      color: style.idle.color,
      stroke: style.idle.stroke,
      strokeThickness: Math.max(2, style.idle.strokeThickness),
    })
    .setOrigin(0, 0.5);
  if (fit() < uiScale) text.setText(splitInTwo(line));
  text.setScale(fit());

  const box = scene.add
    .rectangle(x + MARGIN, y + MARGIN, text.displayWidth + PAD * 2, HEIGHT, 0x130b1c, 0.62)
    .setOrigin(0, 0)
    .setInteractive({ useHandCursor: true });
  text.setDepth(box.depth + 1);
  const paint = (s: SeedLinkStyleSet['idle'], bgAlpha: number) => {
    text.setColor(s.color);
    text.setStroke(s.stroke, Math.max(2, s.strokeThickness));
    box.setFillStyle(0x130b1c, bgAlpha);
  };
  box.on('pointerover', () => paint(style.hover, 0.82));
  box.on('pointerout', () => paint(style.idle, 0.62));
  box.on('pointerdown', onActivate);
  return box;
}
