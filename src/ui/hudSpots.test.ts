import { describe, expect, it } from 'vitest';
import {
  dashLabelSpot,
  hideNotes,
  hudShape,
  minimapBox,
  NOTE_GAP_PX,
  noteStyle,
  noteY,
  placeNote,
  publishHudSpots,
  readHudSpots,
  relicSlotRow,
} from './hudSpots';

/** What the camera shows (zoom 1.3) on the screens that the game meets. */
const VIEWS = {
  'phone upright': { x: 45, y: 97, width: 300, height: 649 },
  'small phone upright': { x: 37, y: 65, width: 246, height: 437 },
  'phone sideways': { x: 97, y: 45, width: 649, height: 300 },
  tablet: { x: 95, y: 136, width: 631, height: 908 },
  laptop: { x: 166, y: 104, width: 1107, height: 692 },
} as const;
const SIZES = [1, 1.4];

type Box = { x: number; y: number; w: number; h: number };
const apart = (a: Box, b: Box) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;

describe('the map, the relic slots and the dash words', () => {
  for (const [name, view] of Object.entries(VIEWS)) {
    for (const uiScale of SIZES) {
      it(`stay on the screen and off each other: ${name}, text x${uiScale}`, () => {
        const map = minimapBox(view, uiScale);
        const row = relicSlotRow(view, uiScale, 3);
        const label = dashLabelSpot(view, uiScale, 100);
        const boxes: Box[] = [
          { x: map.x, y: map.y, w: map.size, h: map.size },
          { x: row.x, y: row.y, w: row.stride * 2 + row.size, h: row.size },
          { x: label.x - 50, y: label.y - 9, w: 100, h: 18 },
        ];
        for (const box of boxes) {
          expect(box.x).toBeGreaterThanOrEqual(view.x);
          expect(box.y).toBeGreaterThanOrEqual(view.y);
          expect(box.x + box.w).toBeLessThanOrEqual(view.x + view.width);
          // The XP bar has the lowest 18.
          expect(box.y + box.h).toBeLessThanOrEqual(view.y + view.height - 18);
        }
        expect(apart(boxes[0]!, boxes[1]!)).toBe(true);
        expect(apart(boxes[0]!, boxes[2]!)).toBe(true);
        expect(apart(boxes[1]!, boxes[2]!)).toBe(true);
      });
    }
  }

  it('leaves half of a phone screen to the left of the map', () => {
    for (const view of Object.values(VIEWS)) {
      expect(minimapBox(view, 1.4).x - view.x).toBeGreaterThan(view.width / 2);
    }
  });
});

describe('hudShape', () => {
  it('knows a phone held upright and one held sideways', () => {
    expect(hudShape(VIEWS['phone upright'])).toBe('narrow');
    expect(hudShape(VIEWS['phone sideways'])).toBe('flat');
    expect(hudShape(VIEWS.tablet)).toBe('wide');
    expect(hudShape(VIEWS.laptop)).toBe('wide');
  });
});

describe('noteY', () => {
  const TOP = 230;

  it('places the first note at the top', () => {
    expect(noteY(TOP, 28, [])).toBe(TOP);
  });

  it('puts the second note under the first, however many lines that has', () => {
    for (const height of [28, 58, 90]) {
      expect(noteY(TOP, 28, [{ y: TOP, height }])).toBe(TOP + height + NOTE_GAP_PX);
    }
  });

  it('takes the top place again once it is free, and does not cover the note still below', () => {
    const lower = { y: TOP + 28 + NOTE_GAP_PX, height: 28 };
    expect(noteY(TOP, 28, [lower])).toBe(TOP);
    // Two lines do not fit above it, so under it.
    expect(noteY(TOP, 58, [lower])).toBe(lower.y + lower.height + NOTE_GAP_PX);
  });

  it('goes under the lowest note whatever order they came in', () => {
    const upper = { y: TOP, height: 28 };
    const lower = { y: TOP + 36, height: 58 };
    expect(noteY(TOP, 28, [lower, upper])).toBe(lower.y + lower.height + NOTE_GAP_PX);
  });
});

describe('placeNote', () => {
  const view = VIEWS.laptop;
  const note = (height: number, active = true) => ({ y: 0, height, active });

  it('keeps notes and hints of one scene apart, under what the HUD has', () => {
    const scene = {} as never;
    publishHudSpots(scene, { ...readHudSpots(scene, view), notesTop: 300 });
    const [first, second] = [note(40), note(28)];
    placeNote(scene, first, view);
    placeNote(scene, second, view);
    expect(first.y).toBe(300);
    expect(second.y).toBe(300 + 40 + NOTE_GAP_PX);
  });

  it('moves live notes down when the display grows, a boss bar for one', () => {
    const scene = {} as never;
    const [first, second] = [note(40), note(28)];
    placeNote(scene, first, view);
    placeNote(scene, second, view);
    publishHudSpots(scene, { ...readHudSpots(scene, view), notesTop: first.y + 25 });
    expect(first.y).toBe(readHudSpots(scene, view).notesTop);
    expect(second.y).toBe(first.y + 40 + NOTE_GAP_PX);
  });

  it('gives the place of a destroyed note to the next one', () => {
    const scene = {} as never;
    const gone = note(40);
    placeNote(scene, gone, view);
    const top = gone.y;
    gone.active = false;
    const next = note(28);
    placeNote(scene, next, view);
    expect(next.y).toBe(top);
  });

  it('does not mix two scenes', () => {
    const [one, two] = [note(40), note(40)];
    placeNote({} as never, one, view);
    placeNote({} as never, two, view);
    expect(two.y).toBe(one.y);
  });

  it('holds notes behind a tutorial, including arrivals while paused, then restores live ones only', () => {
    const scene = {} as never;
    const first = { ...note(32), visible: true };
    const gone = { ...note(32), visible: true };
    const off = { ...note(32), visible: false };
    const late = { ...note(32), visible: true };
    for (const n of [first, gone, off]) placeNote(scene, n, view);
    const resume = hideNotes(scene);
    placeNote(scene, late, view);
    expect([first, gone, off, late].map(n => n.visible)).toEqual([false, false, false, false]);
    gone.active = false;
    resume();
    expect([first, gone, off, late].map(n => n.visible)).toEqual([true, false, false, true]);
  });
});

describe('noteStyle', () => {
  it('wraps inside the screen, between 160 and 420 wide', () => {
    for (const view of Object.values(VIEWS)) {
      const { wrap } = noteStyle(view, 16);
      expect(wrap).toBeGreaterThanOrEqual(160);
      expect(wrap).toBeLessThanOrEqual(Math.min(420, view.width - 24));
    }
  });

  it('is smaller on a phone', () => {
    expect(noteStyle(VIEWS.laptop, 16).fontPx).toBe(16);
    expect(noteStyle(VIEWS['phone upright'], 16).fontPx).toBe(14);
    expect(noteStyle(VIEWS['phone sideways'], 16).fontPx).toBe(14);
  });
});
