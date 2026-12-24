import type * as Phaser from 'phaser';
import { describe, expect, it } from 'vitest';
import { cullToView, drawsWithin, reaches, StillDrawing, VIEW_MARGIN, viewOf } from './viewCull';

const camera = (over: object = {}): Phaser.Cameras.Scene2D.Camera =>
  ({ rotation: 0, worldView: { x: 1000, y: 500, width: 800, height: 400 }, shakeEffect: { isRunning: false, intensity: { x: 0, y: 0 } }, ...over }) as never;
const thing = (over: object = {}): Phaser.GameObjects.GameObject =>
  ({ type: 'Image', x: 1200, y: 700, displayWidth: 20, displayHeight: 10, scaleX: 1, scaleY: 1, scrollFactorX: 1, scrollFactorY: 1, filters: null, willRender: () => true, ...over }) as never;

/** Enough of a Graphics to see what it was told: every call is one command. */
function graphics(): { gfx: Phaser.GameObjects.Graphics; drawn: () => string[] } {
  const commandBuffer: unknown[] = [];
  const write = (name: string) => (...a: unknown[]) => void commandBuffer.push(`${name} ${a.join()}`);
  const gfx = { commandBuffer, willRender: () => true, fillPoints: ([{ x, y }]: { x: number; y: number }[]) => void commandBuffer.push(`circle from ${x},${y}`), ...Object.fromEntries(['fillStyle', 'lineStyle', 'fillRect', 'fillEllipse', 'strokeRect', 'beginPath', 'moveTo', 'lineTo', 'strokePath'].map((m) => [m, write(m)])) };
  return { gfx: gfx as never, drawn: () => commandBuffer as string[] };
}

describe('viewOf', () => {
  it('is a little more than the camera shows', () => {
    expect(viewOf(camera())).toEqual({ left: 1000 - VIEW_MARGIN, top: 500 - VIEW_MARGIN, right: 1800 + VIEW_MARGIN, bottom: 900 + VIEW_MARGIN });
  });
  it('is larger while the camera shakes', () => {
    expect(viewOf(camera({ shakeEffect: { isRunning: true, intensity: { x: 0.1, y: 0 } } }))?.left).toBe(1000 - VIEW_MARGIN - 80);
  });
  it('gives up on a camera that turns', () => {
    expect(viewOf(camera({ rotation: 0.1 }))).toBeNull();
  });
});

describe('reaches', () => {
  const box = { left: 1000, top: 500, right: 1800, bottom: 900 };
  it('keeps what is inside, and what only just pokes in', () => {
    expect(reaches(thing(), box)).toBe(true);
    expect(reaches(thing({ x: 975 }), box)).toBe(true);
    expect(reaches(thing({ x: 700, displayWidth: -400 }), box)).toBe(true);
  });
  it.each([['left', { x: 900 }], ['right', { x: 1900 }], ['above', { y: 400 }], ['below', { y: 1000 }]])('drops what is off to the %s', (_, over) => {
    expect(reaches(thing(over), box)).toBe(false);
  });
  it('leaves alone whatever it cannot be sure of', () => {
    const away = { x: -5000 };
    expect(reaches(thing({ ...away, type: 'Container' }), box)).toBe(true);
    expect(reaches(thing({ ...away, type: 'Graphics' }), box)).toBe(true);
    expect(reaches(thing({ ...away, scrollFactorX: 0 }), box)).toBe(true);
    expect(reaches(thing({ ...away, scrollFactorY: 0.3 }), box)).toBe(true);
    expect(reaches(thing({ ...away, filters: {} }), box)).toBe(true);
  });
  it('takes the word of whoever drew a Graphics, at the size it is shown', () => {
    const patch = (over: object): Phaser.GameObjects.GameObject => {
      const g = thing({ type: 'Graphics', displayWidth: undefined, displayHeight: undefined, ...over });
      drawsWithin(g as Phaser.GameObjects.Graphics, 50);
      return g;
    };
    expect(reaches(patch({ x: 960 }), box)).toBe(true);
    expect(reaches(patch({ x: 940 }), box)).toBe(false);
    expect(reaches(patch({ x: 940, scaleX: 2 }), box)).toBe(true);
  });
});

describe('cullToView', () => {
  const near = thing();
  const far = thing({ x: 0 });
  const hidden = thing({ willRender: () => false });
  it('gives the camera what it can see, in the same order', () => {
    const cameras = {} as Phaser.Cameras.Scene2D.CameraManager;
    cullToView(cameras);
    const last = thing({ type: 'Container', x: 0 });
    expect(cameras.getVisibleChildren([near, far, hidden, last], camera())).toEqual([near, last]);
    expect(cameras.getVisibleChildren([near, far, hidden], camera({ rotation: 1 }))).toEqual([near, far]);
  });
});

describe('StillDrawing', () => {
  it('holds the shapes in view, in the order they were drawn, each with its own style', () => {
    const { gfx, drawn } = graphics();
    const still = new StillDrawing(gfx);
    still.fillStyle(1);
    still.fillRect(0, 0, 3000, 3000);
    still.fillStyle(2, 0.5);
    still.fillCircle(1100, 600, 10);
    still.fillCircle(100, 100, 10);
    still.fillEllipse(1500, 800, 40, 20);
    expect(gfx.willRender(camera())).toBe(true);
    expect(drawn()).toEqual(['fillStyle 1,1', 'fillRect 0,0,3000,3000', 'fillStyle 2,0.5', 'circle from 1110,600', 'fillStyle 2,0.5', 'fillEllipse 1500,800,40,20']);
  });
  it('picks again when the camera has moved on, and not before', () => {
    const { gfx, drawn } = graphics();
    const still = new StillDrawing(gfx);
    still.fillCircle(100, 100, 10);
    still.fillCircle(1100, 600, 10);
    gfx.willRender(camera());
    const first = [...drawn()];
    drawn().push('mark');
    gfx.willRender(camera({ worldView: { x: 1001, y: 500, width: 800, height: 400 } }));
    expect(drawn()).toEqual([...first, 'mark']);
    gfx.willRender(camera({ worldView: { x: 0, y: 0, width: 800, height: 400 } }));
    expect(drawn()).toEqual(['fillStyle 0,1', 'circle from 110,100']);
    gfx.willRender(camera({ rotation: 1 }));
    expect(drawn()).toHaveLength(4);
  });
  it('knows how far a line goes', () => {
    const { gfx, drawn } = graphics();
    const still = new StillDrawing(gfx);
    still.lineStyle(4, 7, 0.2);
    still.beginPath();
    still.moveTo(0, 0);
    still.lineTo(1100, 600);
    still.lineTo(2900, 2900);
    still.strokePath();
    still.beginPath();
    still.moveTo(0, 0);
    still.lineTo(50, 50);
    still.strokePath();
    still.strokeRect(0, 0, 3000, 3000);
    gfx.willRender(camera());
    expect(drawn()).toEqual(['lineStyle 4,7,0.2', 'beginPath ', 'moveTo 0,0', 'lineTo 1100,600', 'lineTo 2900,2900', 'strokePath ', 'lineStyle 4,7,0.2', 'strokeRect 0,0,3000,3000']);
  });
});
