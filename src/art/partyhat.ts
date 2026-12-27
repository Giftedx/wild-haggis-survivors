/** The same blue cracker hat as the bothy. Draw from the straight lower
 * edge so the three visible folds stay on the brow during animation. */
export function drawPartyhat(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  bottom: number,
  width: number,
): void {
  const fold = width / 3;
  const left = cx - width / 2;
  const notch = bottom - width * 0.24;
  const peak = bottom - width * 0.52;
  // The back of the open band shows between the front points.
  g.fillStyle(0x111895, 1);
  for (const side of [-1, 1]) {
    const x = cx + side * fold / 2;
    g.fillTriangle(x - fold / 2, notch, x, peak + width * 0.08, x + fold / 2, notch);
  }
  for (let i = 0; i < 3; i++) {
    const x = left + i * fold;
    const mid = x + fold / 2;
    const tip = peak + (i === 1 ? 0 : width * 0.04);
    g.fillStyle(0x4067ff, 1);
    g.fillRect(x, notch, fold / 2, bottom - notch);
    g.fillTriangle(x, notch, mid, tip, mid, notch);
    g.fillStyle(0x1938ec, 1);
    g.fillRect(mid, notch, fold / 2, bottom - notch);
    g.fillTriangle(mid, notch, mid, tip, x + fold, notch);
  }
}
