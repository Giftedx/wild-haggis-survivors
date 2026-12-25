/**
 * Pure palette for the MainMenu "foot strip" — three bottom-of-
 * screen text lines that recede visually so the landing art reads
 * first: the short bests strip, the history/win-rate summary, and
 * the credit / build line in the corner.
 *
 * High-contrast mode bumps every colour up one luminance step and
 * also adds a dark stroke to the credit text (it sits on top of the
 * parallax mountain peaks, which are much lighter in HC). The stats
 * lines ride on the dimmed lower half of the screen and don't need
 * the stroke.
 */

export interface MenuFooterStroke {
  color: string;
  thickness: number;
}

export interface MenuFooterPalette {
  /** Bests strip ("⏱ 3:42 • 💀 420 • …"). */
  statsStrip: string;
  /** History summary ("last 10 runs: 4W/6L, trend ↑"). */
  historyStrip: string;
  /** Credit + version lines in the corner. */
  creditText: string;
  /** Only present in high-contrast mode (credit sits on the mountain silhouette). */
  creditStroke: MenuFooterStroke | null;
}

export function resolveMenuFooterPalette(highContrastUi: boolean): MenuFooterPalette {
  if (highContrastUi) {
    return {
      statsStrip: '#9aaed7',
      historyStrip: '#91a7db',
      creditText: '#91a7db',
      creditStroke: { color: '#0a0c10', thickness: 3 },
    };
  }
  return {
    statsStrip: '#7b8eb9', // scene-specific: pinned by menuFooterPalette.test.ts (near TEXT_DIM)
    historyStrip: '#6f8ab3', // scene-specific: slightly darker than TEXT_DIM for recessive layering
    creditText: '#6b86b4', // scene-specific: dimmest footer tier, below TEXT_DIM
    creditStroke: null,
  };
}
