import type Phaser from 'phaser';
import { fitWidth, flowRows } from '../ui/smallScreen';
import { sceneHeaderTextStyle, sceneSubtitleTextStyle } from './sceneHeaderStyle';

export interface PageHeaderOpts {
  title: string;
  titleColor: string;
  subtitle: string;
  subtitleColor: string;
  width: number;
  uiScale: number;
  /** See `isTightLayout`. */
  tight: boolean;
}

/**
 * The title of a page and the line below it. A tight layout shrinks the title
 * to the screen and puts the line under it, however many lines it wraps to.
 * Returns the bottom of the header.
 */
export function addPageHeader(scene: Phaser.Scene, opts: PageHeaderOpts): number {
  const { width, uiScale } = opts;
  const title = scene.add
    .text(width / 2, 36, opts.title, sceneHeaderTextStyle(opts.titleColor))
    .setOrigin(0.5)
    .setScale(uiScale);
  const subtitle = scene.add
    .text(width / 2, 70, opts.subtitle, sceneSubtitleTextStyle(opts.subtitleColor, width, uiScale))
    .setOrigin(0.5)
    .setScale(uiScale);
  if (!opts.tight) return 82;
  fitWidth(title, width - 16);
  return Math.ceil(flowRows([[title], [subtitle]], 14, 4));
}
