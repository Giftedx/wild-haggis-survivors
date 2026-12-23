import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import {
  fitWidth,
  flowRows,
  flowTiles,
  installMenuScroll,
  isTightLayout,
  resolveGesture,
  scrollToShow,
  showInMenu,
  stackOffsets,
  stackRows,
  tileGrid,
  type Tile,
} from './smallScreen';

const box = (top: number, bottom: number, left = 0, right = 100) => ({ left, right, top, bottom });

/** An object centred on `y`, like a Phaser text with origin 0.5. */
const item = (y: number, height: number, left = 0, right = 100) => ({
  y,
  getBounds() { return box(this.y - height / 2, this.y + height / 2, left, right); },
});

describe('isTightLayout', () => {
  it('is on for phones either way up and for larger text, off for a desktop', () => {
    expect(isTightLayout(390, 844, 1)).toBe(true);
    expect(isTightLayout(844, 390, 1)).toBe(true);
    expect(isTightLayout(1280, 720, 1.4)).toBe(true);
    expect(isTightLayout(1280, 720, 1)).toBe(false);
    expect(isTightLayout(1280, 720, 0.8)).toBe(false);
  });
});

describe('fitWidth', () => {
  const text = (width: number) => {
    const t = { scaleX: 1.4, displayWidth: width, setScale: (s: number) => { t.displayWidth *= s / t.scaleX; t.scaleX = s; } };
    return t as unknown as Phaser.GameObjects.Text;
  };

  it('shrinks a wide text to the space and leaves others alone', () => {
    expect(fitWidth(text(200), 100).displayWidth).toBeCloseTo(100);
    expect(fitWidth(text(80), 100).scaleX).toBe(1.4);
  });
});

describe('stackOffsets', () => {
  it('leaves rows that do not overlap where they are, even when close', () => {
    expect(stackOffsets([box(0, 20), box(21, 40), box(80, 90)], 8)).toEqual([0, 0, 0]);
  });

  it('moves an overlapping row clear, then the rows it now crowds', () => {
    expect(stackOffsets([box(0, 30), box(20, 40), box(50, 60), box(200, 210)], 8)).toEqual([0, 18, 16, 0]);
  });

  it('ignores rows side by side', () => {
    expect(stackOffsets([box(0, 30, 0, 50), box(10, 40, 50, 100)], 8)).toEqual([0, 0]);
  });
});

describe('stackRows and flowRows', () => {
  it('stackRows moves whole rows and returns the lowest bottom', () => {
    const [a, b, c] = [item(10, 20), item(15, 10), item(15, 6)];
    expect(stackRows([[a], [b, c], []], 5)).toBe(35);
    expect([a.y, b.y, c.y]).toEqual([10, 30, 30]);
  });

  it('flowRows places rows from the top whatever their old position', () => {
    const [a, b] = [item(500, 20), item(3, 10)];
    expect(flowRows([[a], [], [b]], 100, 6)).toBe(136);
    expect([a.y, b.y]).toEqual([110, 131]);
  });
});

describe('tiles', () => {
  it('tileGrid uses as many columns as fit, and at least one', () => {
    expect(tileGrid(320, 3, 240, 12, 12)).toEqual({ cols: 1, tileW: 296, centerXs: [160, 160, 160] });
    expect(tileGrid(844, 7, 240, 12, 12).cols).toBe(3);
    expect(tileGrid(200, 2, 240, 12, 12).cols).toBe(1);
    expect(tileGrid(1280, 2, 240, 12, 12).cols).toBe(2);
  });

  it('flowTiles gives tiles in one line the same height and stacks the lines', () => {
    const tile = (height: number) => {
      const bg = { width: 100, height: 0, y: 0, setSize(_w: number, h: number) { bg.height = h; return bg; }, setY(y: number) { bg.y = y; return bg; } };
      return { bg, rows: [[item(0, height)]] };
    };
    const tiles = [tile(40), tile(60), tile(20)];
    expect(flowTiles(tiles as unknown as Tile[], 2, 100, 10)).toBe(230);
    expect(tiles.map((t) => t.bg.height)).toEqual([80, 80, 40]);
    expect(tiles.map((t) => t.bg.y)).toEqual([140, 140, 210]);
  });
});

describe('resolveGesture', () => {
  it('tells a tap from a scroll from a slider drag', () => {
    expect(resolveGesture(3, 4)).toBe('press');
    expect(resolveGesture(5, -30)).toBe('scroll');
    expect(resolveGesture(-30, 5)).toBe('pass');
  });
});

describe('scrollToShow', () => {
  it('moves only as far as needed and stays in range', () => {
    expect(scrollToShow(0, { top: 50, bottom: 90 }, 300, 500)).toBe(0);
    expect(scrollToShow(0, { top: 380, bottom: 400 }, 300, 500)).toBe(112);
    expect(scrollToShow(200, { top: 100, bottom: 120 }, 300, 500)).toBe(88);
    expect(scrollToShow(200, { top: 5, bottom: 20 }, 300, 500)).toBe(0);
    expect(scrollToShow(0, { top: 900, bottom: 950 }, 300, 500)).toBe(500);
  });
});

describe('installMenuScroll', () => {
  const makeScene = () => {
    const bar = { y: 0, setScrollFactor: () => bar, setDepth: () => bar, destroy: vi.fn() };
    const input = { onTouchStart: vi.fn(), onTouchMove: vi.fn(), onTouchEnd: vi.fn(), onTouchCancel: vi.fn() };
    const original = { ...input };
    const camera = { scrollY: 0 };
    const scene = {
      scale: { width: 320, height: 500 },
      cameras: { main: camera },
      add: { rectangle: () => bar },
      input: { on: vi.fn(), off: vi.fn() },
      events: { once: vi.fn(), off: vi.fn() },
      game: { input },
    } as unknown as Phaser.Scene;
    return { scene, input, original, camera };
  };
  const touch = (clientX: number, clientY: number) => ({ changedTouches: [{ clientX, clientY }] }) as unknown as TouchEvent;

  it('does nothing when the content fits', () => {
    const { scene, input, original } = makeScene();
    expect(installMenuScroll(scene, { contentBottom: 500 })).toBeNull();
    expect(input).toEqual(original);
  });

  it('holds a touch back until it is a tap', () => {
    const { scene, input, original } = makeScene();
    installMenuScroll(scene, { contentBottom: 900 });
    input.onTouchStart(touch(50, 50));
    expect(original.onTouchStart).not.toHaveBeenCalled();
    input.onTouchEnd(touch(50, 50));
    expect(original.onTouchStart).toHaveBeenCalledOnce();
    expect(original.onTouchEnd).toHaveBeenCalledOnce();
  });

  it('scrolls on a vertical drag without pressing what is under the finger', () => {
    const { scene, input, original, camera } = makeScene();
    installMenuScroll(scene, { contentBottom: 900 });
    input.onTouchStart(touch(50, 300));
    input.onTouchMove(touch(52, 200));
    input.onTouchEnd(touch(52, 200));
    expect(camera.scrollY).toBe(100);
    expect(original.onTouchStart).not.toHaveBeenCalled();
    expect(original.onTouchEnd).not.toHaveBeenCalled();
  });

  it('passes a sideways drag through to sliders', () => {
    const { scene, input, original, camera } = makeScene();
    installMenuScroll(scene, { contentBottom: 900 });
    input.onTouchStart(touch(50, 300));
    input.onTouchMove(touch(90, 303));
    expect(original.onTouchStart).toHaveBeenCalledOnce();
    expect(original.onTouchMove).toHaveBeenCalledOnce();
    expect(camera.scrollY).toBe(0);
  });

  it('shows the focused item, keeps its place when called again, and cleans up', () => {
    const { scene, input, original, camera } = makeScene();
    installMenuScroll(scene, { contentBottom: 900 });
    showInMenu(scene, item(700, 20));
    expect(camera.scrollY).toBe(222);
    const again = installMenuScroll(scene, { contentBottom: 1000 })!;
    expect(again.position).toBe(222);
    installMenuScroll(scene, { contentBottom: 1000, start: 0 })!.destroy();
    expect(camera.scrollY).toBe(0);
    expect(input).toEqual(original);
  });
});
