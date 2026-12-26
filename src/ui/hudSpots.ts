/**
 * Where the parts of the play display go, so that none lies on another.
 *
 * The HUD knows how far down its own words reach. It says so here once a
 * layout, and the streak words, the notes and the hints read it. All numbers
 * are camera units (screen pixels divided by the camera zoom).
 */
import type * as Phaser from 'phaser';

export interface HudView {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** `narrow` is a phone held upright, `flat` one held sideways. */
export type HudShape = 'narrow' | 'flat' | 'wide';

const NARROW_BELOW = 440;
const FLAT_BELOW = 360;

export function hudShape({ width, height }: { width: number; height: number }): HudShape {
  if (width < NARROW_BELOW) return 'narrow';
  return height < FLAT_BELOW ? 'flat' : 'wide';
}

// ── The map and the relic slots ─────────────────────────────────────

const MAP_SIZE = 150;
const MAP_MARGIN = 12;
/** The XP bar and its gaps, under the map. */
const MAP_BOTTOM = 24;
const RELIC_SLOT = 34;
const RELIC_GAP = 6;

/** Left, top and side of the map, in the bottom right corner. */
export function minimapBox(view: HudView, uiScale: number): { x: number; y: number; size: number } {
  const size = Math.round(Math.min(MAP_SIZE * uiScale, view.width * 0.36, view.height * 0.42));
  return {
    x: view.x + view.width - MAP_MARGIN - size,
    y: view.y + view.height - MAP_BOTTOM - size,
    size,
  };
}

/** The first of the relic slots: over the map, or beside it where the screen is low. */
export function relicSlotRow(
  view: HudView,
  uiScale: number,
  count: number,
): { x: number; y: number; size: number; stride: number } {
  const scale = Math.max(0.7, uiScale);
  const size = Math.round(RELIC_SLOT * scale);
  const stride = size + Math.round(RELIC_GAP * scale);
  const rowW = count * stride - (stride - size);
  const map = minimapBox(view, uiScale);
  return hudShape(view) === 'flat'
    ? { x: map.x - 8 - rowW, y: map.y + map.size - size, size, stride }
    : { x: map.x + map.size - rowW, y: map.y - 10 - size, size, stride };
}

/** Middle of the "tap to dash" words: over the relic slots, which are over the map or left of it. */
export function dashLabelSpot(view: HudView, uiScale: number, labelWidth: number): { x: number; y: number } {
  const row = relicSlotRow(view, uiScale, 3);
  return {
    x: Math.min(row.x + row.stride + row.size / 2, view.x + view.width - 8 - labelWidth / 2),
    y: row.y - 16,
  };
}

// ── The road map ────────────────────────────────────────────────────

export interface RoadMapPlace {
  readonly right: number;
  readonly top: number;
  readonly uiScale: number;
  /** The words alone, where there is no room for the icons. */
  readonly compact: boolean;
}

/** Draws the road map there and tells how high it is. */
export type DrawRoadMap = (place: RoadMapPlace) => number;

const roadMaps = new WeakMap<object, DrawRoadMap>();

/** The HUD places the road map with its own parts. A new function here makes it do so again. */
export function showRoadMap(scene: Phaser.Scene, draw: DrawRoadMap | null): void {
  if (draw) roadMaps.set(scene, draw);
  else roadMaps.delete(scene);
}

export function roadMapOf(scene: Phaser.Scene): DrawRoadMap | null {
  return roadMaps.get(scene) ?? null;
}

// ── The streak words and the top of the notes ───────────────────────

export interface HudSpots {
  readonly streak: {
    readonly x: number;
    readonly y: number;
    /** 0.5 puts the middle of the words at (x, y), 1 their top right corner. */
    readonly origin: 0.5 | 1;
    readonly fontPx: number;
    /** How much of the swell of a long streak there is room for. */
    readonly growth: number;
    /** Two short lines in place of one long one. */
    readonly stacked: boolean;
  };
  /** No note or hint goes higher than this. */
  readonly notesTop: number;
}

const published = new WeakMap<object, HudSpots>();

/** Live notes that the display now reaches move down out of its way. */
export function publishHudSpots(scene: Phaser.Scene, spots: HudSpots): void {
  published.set(scene, spots);
  let y = spots.notesTop;
  for (const note of liveNotes(scene).sort((a, b) => a.y - b.y)) {
    note.y = Math.max(note.y, y);
    y = note.y + note.height + NOTE_GAP_PX;
  }
}

/** Before a HUD has said anything: the places that suit a wide screen. */
export function readHudSpots(scene: Phaser.Scene, view: HudView): HudSpots {
  return published.get(scene) ?? {
    streak: { x: view.x + view.width / 2, y: view.y + Math.max(view.height * 0.2, 98), origin: 0.5, fontPx: 30, growth: 1, stacked: false },
    notesTop: view.y + 130,
  };
}

// ── Notes and hints share one lane ──────────────────────────────────

/** Clear space between two notes. */
export const NOTE_GAP_PX = 8;

export interface Note {
  y: number;
  readonly height: number;
  visible?: boolean;
  /** Phaser sets this to false on a destroyed object. */
  readonly active?: boolean;
}

/**
 * Top of a new note of the given height: the highest place under `top` that is
 * clear of the live ones. To count them is not enough. A wrapped note is
 * taller, and when the upper of two leaves, the lower one stays where it is.
 */
export function noteY(top: number, height: number, live: readonly Pick<Note, 'y' | 'height'>[]): number {
  let y = top;
  for (const note of [...live].sort((a, b) => a.y - b.y)) {
    if (y + height + NOTE_GAP_PX <= note.y) break;
    y = Math.max(y, note.y + note.height + NOTE_GAP_PX);
  }
  return y;
}

const lanes = new WeakMap<object, Note[]>();
const hidden = new WeakMap<object, Set<Note>>();

/** Pausing also freezes a toast's slide and fade. Keep it for after the
 * tutorial, including notes that arrive in the frame the prompt opened. */
export function hideNotes(scene: object): () => void {
  const held = new Set(liveNotes(scene).filter(note => note.visible));
  hidden.set(scene, held);
  for (const note of held) note.visible = false;
  return () => {
    hidden.delete(scene);
    for (const note of held) if (note.active !== false) note.visible = true;
  };
}

function liveNotes(scene: object): Note[] {
  return (lanes.get(scene) ?? []).filter((note) => note.active !== false);
}

/** Moves the note clear of every other live note and hint of the scene. */
export function placeNote(scene: Phaser.Scene, note: Note, view: HudView): void {
  const live = liveNotes(scene).filter((other) => other !== note);
  note.y = noteY(readHudSpots(scene, view).notesTop, note.height, live);
  lanes.set(scene, [...live, note]);
  const held = hidden.get(scene);
  if (held && note.visible) {
    held.add(note);
    note.visible = false;
  }
}

/** Font size and wrap of a note or hint: smaller, and off the haggis, on a phone. */
export function noteStyle(view: HudView, basePx: number): { fontPx: number; wrap: number } {
  const shape = hudShape(view);
  const room = shape === 'flat' ? view.width * 0.45 : view.width - 48;
  return { fontPx: shape === 'wide' ? basePx : basePx - 2, wrap: Math.max(160, Math.min(420, room)) };
}
