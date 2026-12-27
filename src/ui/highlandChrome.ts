/**
 * Highland UI Craft Chrome — reusable Phaser Graphics motifs anchored to
 * `docs/ART_STYLE_BIBLE.md` (Hearth / Wild / Grave palettes, upper-left light
 * model, thistle emblem, tartan weave, brass corner studs).
 *
 * Pure draw helpers over an existing `Phaser.GameObjects.Graphics`: callers
 * own lifecycle, depth, scrollFactor, and layout timing (call AFTER responsive
 * stackRows/flowRows settle so overlays align pixel-for-pixel at every viewport).
 */
import type * as Phaser from 'phaser';
import { PALETTE } from '../art/palettes';

export interface BevelButtonOpts {
  /** Primary top-edge highlight tint (upper-left light catch). */
  highlight?: number;
  /** Outer brass/stone frame colour. */
  border?: number;
  /** Border alpha (0–1). */
  borderAlpha?: number;
  /** Draw miniature brass rivets in the four corners. */
  rivets?: boolean;
  /** Subtle outer warm glow (for primary CTA). */
  glow?: number;
}

/**
 * Paint a tactile drop shadow, dark outer frame, upper-left specular bevel,
 * lower shade, and optional brass corner studs around a button's laid-out bounds.
 * Intended for a Graphics layer at `depth < rect.depth` (shadow/glow) plus a
 * trim Graphics layer at `depth > rect.depth` (bevel/border/rivets).
 */
export function paintButtonShadow(
  g: Phaser.GameObjects.Graphics,
  b: { left: number; top: number; width: number; height: number },
  glow?: number,
): void {
  if (glow !== undefined) {
    g.fillStyle(glow, 0.14);
    g.fillRect(b.left - 4, b.top - 4, b.width + 8, b.height + 8);
    g.fillStyle(glow, 0.08);
    g.fillRect(b.left - 7, b.top - 7, b.width + 14, b.height + 14);
  }
  // Soft offset ground drop shadow (upper-left primary light → lower-right shadow)
  g.fillStyle(0x060810, 0.55);
  g.fillRect(b.left + 3, b.top + 4, b.width, b.height);
  g.fillStyle(0x060810, 0.3);
  g.fillRect(b.left + 1, b.top + 2, b.width + 2, b.height + 2);
}

export function paintButtonTrim(
  g: Phaser.GameObjects.Graphics,
  b: { left: number; top: number; width: number; height: number },
  opts: BevelButtonOpts = {},
): void {
  const border = opts.border ?? PALETTE.gold.aged;
  const borderAlpha = opts.borderAlpha ?? 0.65;
  const highlight = opts.highlight ?? 0xffffff;

  // Inner top-left specular bevel (light from upper-left per Art Style Bible)
  g.fillStyle(highlight, 0.24);
  g.fillRect(b.left + 2, b.top + 2, b.width - 4, 2);
  g.fillStyle(highlight, 0.12);
  g.fillRect(b.left + 2, b.top + 4, 2, b.height - 8);

  // Inner bottom-right shade for tactile carved weight
  g.fillStyle(0x05070e, 0.38);
  g.fillRect(b.left + 2, b.top + b.height - 4, b.width - 4, 3);
  g.fillStyle(0x05070e, 0.22);
  g.fillRect(b.left + b.width - 3, b.top + 4, 2, b.height - 8);

  // Outer carved frame line
  g.lineStyle(1.5, border, borderAlpha);
  g.strokeRect(b.left + 0.5, b.top + 0.5, b.width - 1, b.height - 1);

  if (opts.rivets) {
    const inset = 5;
    const corners: Array<[number, number]> = [
      [b.left + inset, b.top + inset],
      [b.left + b.width - inset, b.top + inset],
      [b.left + inset, b.top + b.height - inset],
      [b.left + b.width - inset, b.top + b.height - inset],
    ];
    for (const [rx, ry] of corners) {
      g.fillStyle(PALETTE.peat.shadow, 0.9);
      g.fillCircle(rx, ry, 2.2);
      g.fillStyle(border, 0.9);
      g.fillCircle(rx, ry, 1.4);
      g.fillStyle(0xfff0c0, 0.7);
      g.fillCircle(rx - 0.5, ry - 0.5, 0.6);
    }
  }
}

/**
 * Miniature Scottish thistle emblem flanking a tapered gold divider rule
 * (`ART_STYLE_BIBLE.md` — Signature Motif: The Thistle).
 */
export function paintThistleDivider(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  y: number,
  totalWidth: number,
  goldColor: number = PALETTE.gold.aged,
  bloomColor: number = PALETTE.heather.bright,
): void {
  const half = Math.max(24, totalWidth / 2);
  const gap = 12;

  // Tapered flanking rules
  g.fillStyle(goldColor, 0.22);
  g.fillRect(cx - half, y, half - gap, 1);
  g.fillRect(cx + gap, y, half - gap, 1);
  g.fillStyle(goldColor, 0.68);
  g.fillRect(cx - half * 0.62, y, half * 0.62 - gap, 1.5);
  g.fillRect(cx + gap, y, half * 0.62 - gap, 1.5);

  // Small diamond stops flanking the thistle
  for (const s of [-1, 1]) {
    const dx = cx + s * (gap + 1);
    g.fillStyle(goldColor, 0.85);
    g.fillTriangle(dx - 2.5, y + 0.5, dx, y - 2, dx + 2.5, y + 0.5);
    g.fillTriangle(dx - 2.5, y + 0.5, dx, y + 3, dx + 2.5, y + 0.5);
  }

  // Three-lobed purple thistle bloom atop green spiny calyx
  g.fillStyle(0x3a6a2a, 0.95);
  g.fillTriangle(cx - 4, y + 1, cx + 4, y + 1, cx, y + 5);
  g.fillRect(cx - 5, y + 1, 2, 1.5);
  g.fillRect(cx + 3, y + 1, 2, 1.5);
  g.fillStyle(PALETTE.heather.dark, 1);
  g.fillCircle(cx, y - 1.5, 3.2);
  g.fillStyle(bloomColor, 0.95);
  g.fillCircle(cx - 2.2, y - 3.2, 1.8);
  g.fillCircle(cx, y - 4.4, 2.0);
  g.fillCircle(cx + 2.2, y - 3.2, 1.8);
  g.fillStyle(0xe8d0ff, 0.85);
  g.fillCircle(cx - 0.5, y - 4.6, 0.9);
}

/**
 * Paint a subtle diagonal/cross Scottish tartan weave inside a rectangular area.
 * Always kept low-alpha so foreground text keeps ≥ 4.5:1 contrast.
 */
export function paintTartanSheen(
  g: Phaser.GameObjects.Graphics,
  left: number,
  top: number,
  width: number,
  height: number,
  primaryColor: number,
  accentColor: number,
  alpha = 0.065,
): void {
  const step = 18;
  // Horizontal & vertical sett bands
  g.fillStyle(primaryColor, alpha);
  for (let x = left + 8; x < left + width - 4; x += step) {
    const bw = Math.min(5, left + width - x - 2);
    if (bw > 0) g.fillRect(x, top + 2, bw, height - 4);
  }
  for (let y = top + 8; y < top + height - 4; y += step) {
    const bh = Math.min(5, top + height - y - 2);
    if (bh > 0) g.fillRect(left + 2, y, width - 4, bh);
  }
  // Fine overcheck hairline in accent hue
  g.fillStyle(accentColor, alpha * 0.85);
  for (let x = left + 10; x < left + width - 4; x += step * 2) {
    g.fillRect(x, top + 2, 1, height - 4);
  }
  for (let y = top + 10; y < top + height - 4; y += step * 2) {
    g.fillRect(left + 2, y, width - 4, 1);
  }
}

/**
 * Paint ornate double-trimmed Highland panel framing with corner brass brackets
 * and top header luminescence. Used by Level-Up Cards, Pause Panel, Game Over,
 * and Loadout Variant Card.
 */
export function paintHighlandPanelFrame(
  g: Phaser.GameObjects.Graphics,
  left: number,
  top: number,
  width: number,
  height: number,
  accentColor: number,
  opts: {
    innerFill?: number;
    innerAlpha?: number;
    tartanPrimary?: number;
    tartanAlpha?: number;
    headerBandH?: number;
    cornerMarks?: boolean;
  } = {},
): void {
  // Subtle ambient shadow behind panel
  g.fillStyle(0x04060c, 0.55);
  g.fillRect(left + 4, top + 5, width, height);

  if (opts.innerFill !== undefined) {
    g.fillStyle(opts.innerFill, opts.innerAlpha ?? 0.96);
    g.fillRect(left, top, width, height);
  }

  // Subtle top luminosity wash (hearth/moon sheen from above)
  const headerH = opts.headerBandH ?? Math.min(48, Math.round(height * 0.22));
  if (headerH > 0) {
    g.fillStyle(accentColor, 0.09);
    g.fillRect(left + 2, top + 2, width - 4, headerH);
    g.fillStyle(accentColor, 0.04);
    g.fillRect(left + 2, top + 2 + headerH, width - 4, Math.round(headerH * 0.6));
  }

  // Optional tartan weave across the lower interior
  if (opts.tartanPrimary !== undefined) {
    paintTartanSheen(g, left + 4, top + 4, width - 8, height - 8, opts.tartanPrimary, accentColor, opts.tartanAlpha ?? 0.06);
  }

  // Inner carved hairline border (inset 4px)
  g.lineStyle(1, accentColor, 0.32);
  g.strokeRect(left + 4.5, top + 4.5, width - 9, height - 9);

  // Upper-left catch light along inner top rim
  g.fillStyle(0xffffff, 0.16);
  g.fillRect(left + 2, top + 2, width - 4, 1.5);

  // Corner Mackintosh-inspired L-brackets + brass studs
  if (opts.cornerMarks !== false) {
    const arm = Math.min(14, Math.floor(Math.min(width, height) * 0.12));
    g.fillStyle(accentColor, 0.85);
    // Top-left
    g.fillRect(left + 3, top + 3, arm, 2);
    g.fillRect(left + 3, top + 3, 2, arm);
    // Top-right
    g.fillRect(left + width - 3 - arm, top + 3, arm, 2);
    g.fillRect(left + width - 5, top + 3, 2, arm);
    // Bottom-left
    g.fillRect(left + 3, top + height - 5, arm, 2);
    g.fillRect(left + 3, top + height - 3 - arm, 2, arm);
    // Bottom-right
    g.fillRect(left + width - 3 - arm, top + height - 5, arm, 2);
    g.fillRect(left + width - 5, top + height - 3 - arm, 2, arm);
  }
}
