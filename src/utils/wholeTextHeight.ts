import * as Phaser from 'phaser';

export interface TextMetrics { ascent: number; descent: number; fontSize: number }

/** Round the height of the letters up to whole dots. */
export function wholeMetrics(m: TextMetrics): TextMetrics {
  const ascent = Math.ceil(m.ascent), descent = Math.ceil(m.descent);
  return { ascent, descent, fontSize: ascent + descent };
}

/**
 * Firefox measures letters in parts of a dot: 11.16 above the line and 2.44
 * below it. Phaser makes a canvas of 13.6 rows for them, which the browser cuts
 * to 13, and the tails of "g", "p" and "y" are lost. Chrome gives whole dots.
 */
export function installWholeTextHeight(): void {
  const { Text } = Phaser.GameObjects;
  const draw = Text.prototype.updateText;
  Text.prototype.updateText = function (this: Phaser.GameObjects.Text) {
    const style = this.style as unknown as { metrics: TextMetrics };
    style.metrics = wholeMetrics(style.metrics);
    return draw.call(this);
  };
}
