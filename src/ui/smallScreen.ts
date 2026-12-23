/**
 * Helpers that keep menus readable on phones and with larger text.
 *
 *  - `fitWidth` shrinks a text that is wider than its space.
 *  - `stackRows` pushes rows down until none overlaps the one above.
 *  - `installMenuScroll` lets the player scroll when the rows end below
 *    the bottom of the screen.
 *
 * Each does nothing when the layout already fits, so roomy screens keep
 * their hand-placed positions.
 */
import type Phaser from 'phaser';

/** Below this width the menus use their phone layout. */
export const NARROW_SCREEN_PX = 600;

/** A phone, held either way, or larger text: too tight for the desktop layout. */
export function isTightLayout(width: number, height: number, uiScale: number): boolean {
  return width < NARROW_SCREEN_PX || height < 600 || uiScale > 1;
}

/** Shrinks `text` to `maxWidth`. Never makes it bigger. */
export function fitWidth<T extends Phaser.GameObjects.Text>(text: T, maxWidth: number): T {
  if (text.displayWidth > maxWidth) text.setScale(text.scaleX * (maxWidth / text.displayWidth));
  return text;
}

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * How far each row must move down to clear the rows above it. A row that
 * moves keeps `gap` clear; rows that were close but not touching stay put.
 * Rows side by side do not affect each other.
 */
export function stackOffsets(rows: readonly Box[], gap: number): number[] {
  const placed: { box: Box; moved: boolean }[] = [];
  return rows.map((row) => {
    let top = row.top;
    for (const { box, moved } of placed) {
      const sideBySide = box.right <= row.left || row.right <= box.left;
      const clear = moved ? box.bottom + gap <= row.top : box.bottom <= row.top;
      if (!sideBySide && !clear) top = Math.max(top, box.bottom + gap);
    }
    const dy = Math.ceil(top - row.top);
    placed.push({ box: { ...row, top: row.top + dy, bottom: row.bottom + dy }, moved: dy > 0 });
    return dy;
  });
}

interface Movable {
  y: number;
  getBounds(): Box;
}

function boxOf(row: readonly Movable[]): Box {
  const bounds = row.map((o) => o.getBounds());
  return {
    left: Math.min(...bounds.map((b) => b.left)),
    right: Math.max(...bounds.map((b) => b.right)),
    top: Math.min(...bounds.map((b) => b.top)),
    bottom: Math.max(...bounds.map((b) => b.bottom)),
  };
}

/**
 * Moves rows down until none overlaps an earlier one. Each row is a group of
 * objects that move together. Returns the bottom of the lowest row.
 */
export function stackRows(rows: readonly (readonly Movable[])[], gap: number): number {
  const filled = rows.filter((row) => row.length > 0);
  const boxes = filled.map(boxOf);
  let bottom = 0;
  stackOffsets(boxes, gap).forEach((dy, i) => {
    if (dy > 0) for (const o of filled[i]!) o.y += dy;
    bottom = Math.max(bottom, boxes[i]!.bottom + dy);
  });
  return bottom;
}

/**
 * Lays rows out one under the other from `top`, wherever they were before.
 * Returns the bottom of the last row.
 */
export function flowRows(rows: readonly (readonly Movable[])[], top: number, gap: number): number {
  let bottom = top - gap;
  for (const row of rows) {
    if (row.length === 0) continue;
    const box = boxOf(row);
    const dy = bottom + gap - box.top;
    for (const o of row) o.y += dy;
    bottom = box.bottom + dy;
  }
  return bottom;
}

export interface TileGrid {
  cols: number;
  tileW: number;
  /** x-centre of each tile, in order. */
  centerXs: number[];
}

/** As many equal columns of at least `minW` as fit, never fewer than one. */
export function tileGrid(
  viewportWidth: number, count: number, minW: number, margin: number, gap: number,
): TileGrid {
  const available = viewportWidth - margin * 2;
  const cols = Math.min(count, Math.max(1, Math.floor((available + gap) / (minW + gap))));
  const tileW = (available - gap * (cols - 1)) / cols;
  return {
    cols,
    tileW,
    centerXs: Array.from({ length: count }, (_, i) => margin + tileW / 2 + (i % cols) * (tileW + gap)),
  };
}

export interface Tile {
  bg: Phaser.GameObjects.Rectangle;
  /** The tile's contents, top to bottom; objects in one row move together. */
  rows: readonly (readonly Movable[])[];
}

/**
 * Lays each tile's rows out one under the other and sizes the tiles to fit
 * them; tiles side by side get the same height. Returns the lowest bottom.
 */
export function flowTiles(tiles: readonly Tile[], cols: number, top: number, gap: number): number {
  let bottom = top - gap;
  for (let i = 0; i < tiles.length; i += cols) {
    const line = tiles.slice(i, i + cols);
    const lineTop = bottom + gap;
    bottom = Math.max(...line.map((tile) => flowRows(tile.rows, lineTop + 10, 8) + 10));
    for (const { bg } of line) bg.setSize(bg.width, bottom - lineTop).setY((lineTop + bottom) / 2);
  }
  return bottom;
}

// ── Scrolling ───────────────────────────────────────────────────────

/** A finger must travel this far before a press becomes a scroll. */
export const DRAG_START_PX = 8;

export type Gesture = 'press' | 'scroll' | 'pass';

/** What a touch is, once it has moved by (dx, dy). Sideways drags go to sliders. */
export function resolveGesture(dx: number, dy: number): Gesture {
  if (Math.hypot(dx, dy) < DRAG_START_PX) return 'press';
  return Math.abs(dy) >= Math.abs(dx) ? 'scroll' : 'pass';
}

/** Scroll position that brings top..bottom into view, moving as little as it can. */
export function scrollToShow(
  scroll: number,
  item: { top: number; bottom: number },
  viewHeight: number,
  max: number,
  margin = 12,
): number {
  let next = scroll;
  if (item.bottom + margin > next + viewHeight) next = item.bottom + margin - viewHeight;
  if (item.top - margin < next) next = item.top - margin;
  return Math.max(0, Math.min(max, next));
}

export interface MenuScrollOpts {
  /** Lowest point of the content, in the scene's own units. */
  contentBottom: number;
  /** The visible area. Defaults to the whole screen at zoom 1. */
  view?: { x: number; y: number; width: number; height: number; zoom: number };
  /** Moves the content. Defaults to scrolling the main camera. */
  apply?: (scroll: number) => void;
  depth?: number;
  /** Where to start. Defaults to where the last scroll on this scene was. */
  start?: number;
}

export interface MenuScroll {
  readonly position: number;
  /** Brings an object into view. */
  show(target: Movable & { scrollFactorY?: number }): void;
  destroy(): void;
}

/** The Phaser input manager's touch entry points, which its own types leave out. */
interface TouchEntryPoints {
  onTouchStart(e: TouchEvent): void;
  onTouchMove(e: TouchEvent): void;
  onTouchEnd(e: TouchEvent): void;
  onTouchCancel(e: TouchEvent): void;
}

const menuScrolls = new WeakMap<Phaser.Scene, MenuScroll>();

/** Scrolls a scene's menu, if it scrolls, so that `target` is in view. */
export function showInMenu(scene: Phaser.Scene, target: Movable): void {
  menuScrolls.get(scene)?.show(target);
}

/**
 * Draws a pop-up over a menu that may be scrolled: everything `build` adds
 * stays put on the screen.
 */
export function pinToScreen<T>(scene: Phaser.Scene, build: () => T): T {
  const before = new Set(scene.children.list);
  const result = build();
  for (const o of scene.children.list) {
    if (!before.has(o)) (o as Phaser.GameObjects.Rectangle).setScrollFactor(0);
  }
  return result;
}

/**
 * Lets the player scroll a menu that is taller than the screen, by finger,
 * by wheel, or by moving the focus. Returns null when everything fits.
 * Call it again when the content changes height; the position is kept.
 *
 * Buttons act on `pointerdown`, so while a menu scrolls a touch is held back
 * until we know whether it is a tap, a scroll or a sideways slider drag.
 */
export function installMenuScroll(scene: Phaser.Scene, opts: MenuScrollOpts): MenuScroll | null {
  const previous = menuScrolls.get(scene);
  const start = opts.start ?? previous?.position ?? 0;
  const wasScrolled = (previous?.position ?? 0) > 0;
  previous?.destroy();
  const view = opts.view ?? {
    x: 0, y: 0, width: scene.scale.width, height: scene.scale.height, zoom: 1,
  };
  const max = Math.ceil(opts.contentBottom - (view.y + view.height));
  const apply = opts.apply ?? ((y: number) => { scene.cameras.main.scrollY = y; });
  if (max <= 0) {
    if (wasScrolled) apply(0);
    return null;
  }

  const barH = Math.max(24, (view.height * view.height) / (view.height + max));
  const bar = scene.add
    .rectangle(view.x + view.width - 3, view.y + barH / 2, 3, barH, 0xe8c860, 0.7)
    .setScrollFactor(0)
    .setDepth(opts.depth ?? 998);

  let scroll = 0;
  const scrollTo = (y: number): void => {
    scroll = Math.max(0, Math.min(max, y));
    apply(scroll);
    bar.y = view.y + barH / 2 + (view.height - barH) * (scroll / max);
  };

  const onWheel = (_p: unknown, _over: unknown, _dx: number, dy: number): void => {
    scrollTo(scroll + dy / view.zoom);
  };
  scene.input.on('wheel', onWheel);

  const input = scene.game.input as unknown as TouchEntryPoints;
  const { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel } = input;
  let held: { event: TouchEvent; x: number; y: number; from: number; gesture: Gesture } | null = null;
  input.onTouchStart = (e) => {
    const touch = e.changedTouches[0];
    if (held || !touch) return;
    held = { event: e, x: touch.clientX, y: touch.clientY, from: scroll, gesture: 'press' };
  };
  input.onTouchMove = (e) => {
    const touch = e.changedTouches[0];
    if (!held || !touch) return;
    const dy = touch.clientY - held.y;
    if (held.gesture === 'press') {
      held.gesture = resolveGesture(touch.clientX - held.x, dy);
      if (held.gesture === 'pass') onTouchStart.call(input, held.event);
    }
    if (held.gesture === 'pass') onTouchMove.call(input, e);
    if (held.gesture === 'scroll') scrollTo(held.from - dy / view.zoom);
  };
  input.onTouchEnd = (e) => {
    const gesture = held?.gesture;
    if (gesture === 'press') onTouchStart.call(input, held!.event);
    held = null;
    if (gesture !== 'scroll') onTouchEnd.call(input, e);
  };
  input.onTouchCancel = (e) => {
    const gesture = held?.gesture;
    held = null;
    if (gesture === 'pass') onTouchCancel.call(input, e);
  };

  let live = true;
  const handle: MenuScroll = {
    get position() { return scroll; },
    show(target) {
      // Pinned to the screen, so always in view.
      if (!opts.apply && target.scrollFactorY === 0) return;
      const b = target.getBounds();
      const moved = opts.apply ? scroll : 0; // `apply` shifts the objects themselves
      scrollTo(scrollToShow(
        scroll,
        { top: b.top + moved - view.y, bottom: b.bottom + moved - view.y },
        view.height,
        max,
      ));
    },
    destroy() {
      if (!live) return;
      live = false;
      Object.assign(input, { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel });
      scene.input?.off('wheel', onWheel);
      scene.events.off('shutdown', handle.destroy);
      menuScrolls.delete(scene);
      bar.destroy();
    },
  };
  scene.events.once('shutdown', handle.destroy);
  menuScrolls.set(scene, handle);
  if (wasScrolled || start > 0) scrollTo(start);
  return handle;
}

type DialogPart = Phaser.GameObjects.Rectangle | Phaser.GameObjects.Text | Phaser.GameObjects.Image | Phaser.GameObjects.Arc;

/** Centres a finished dialog in the visible area, and shrinks all of it alike if it is too big. */
export function fitDialog(
  parts: readonly DialogPart[],
  area: { x: number; y: number; width: number; height: number },
  margin = 8,
): void {
  const bounds = parts.map((part) => part.getBounds());
  const left = Math.min(...bounds.map((b) => b.left));
  const right = Math.max(...bounds.map((b) => b.right));
  const top = Math.min(...bounds.map((b) => b.top));
  const bottom = Math.max(...bounds.map((b) => b.bottom));
  const k = Math.min(1, (area.width - margin * 2) / (right - left), (area.height - margin * 2) / (bottom - top));
  const toX = (x: number): number => area.x + area.width / 2 + (x - (left + right) / 2) * k;
  const toY = (y: number): number => area.y + area.height / 2 + (y - (top + bottom) / 2) * k;
  for (const part of parts) {
    part.setPosition(toX(part.x), toY(part.y)).setScale(part.scaleX * k, part.scaleY * k);
  }
}
