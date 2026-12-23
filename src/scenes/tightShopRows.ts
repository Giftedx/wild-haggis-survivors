import type Phaser from 'phaser';
import { fitWidth, flowRows } from '../ui/smallScreen';

type Item = Phaser.GameObjects.Rectangle | Phaser.GameObjects.Text;

const isText = (o: Item): o is Phaser.GameObjects.Text => o.type === 'Text';

/**
 * Phone / large-text layout for the rows of both shops. Each row is as tall
 * as its text: name, description and tier pips on the left, button or status
 * on the right.
 *
 * A row arrives as [background, name, description, ...pips, ...button].
 * Returns the bottom of the last row.
 */
export function layoutTightShopRows(
  rows: readonly (readonly Phaser.GameObjects.GameObject[])[],
  opts: { width: number; top: number; actionW: number; uiScale: number },
): number {
  const { width, actionW, uiScale } = opts;
  const left = 16;
  const textW = width - left * 2 - actionW - 10;
  let bottom = opts.top;
  for (const row of rows) {
    const [bg, name, desc, ...rest] = row as [
      Phaser.GameObjects.Rectangle, Phaser.GameObjects.Text, Phaser.GameObjects.Text, ...Item[],
    ];
    const pips = rest.filter((o) => !isText(o) && o.width < 20);
    const action = rest.filter((o) => !pips.includes(o));
    const top = bottom + 6;
    fitWidth(name.setX(left).setScale(uiScale), textW);
    desc.setX(left).setScale(uiScale).setWordWrapWidth(textW / uiScale);
    pips.forEach((pip, i) => pip.setX(left + 7 + i * 18));
    bottom = Math.max(flowRows([[name], [desc], pips], top + 8, 5) + 8, top + 52);
    bg.setSize(width - 16, bottom - top).setY((top + bottom) / 2);
    for (const o of action) {
      o.setPosition(width - left - actionW / 2, (top + bottom) / 2);
      if (isText(o)) fitWidth(o.setScale(uiScale), actionW - 8);
    }
  }
  return bottom;
}
