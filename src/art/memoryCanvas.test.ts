import type * as Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bakeInMemory, memoryCanvas } from './memoryCanvas';

const getContext = vi.fn();

function stubCanvas(): void {
  getContext.mockImplementation(function (this: unknown) {
    return { canvas: this, imageSmoothingEnabled: true };
  });
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext }) });
}

afterEach(() => {
  vi.unstubAllGlobals();
  getContext.mockReset();
});

describe('memoryCanvas', () => {
  it('asks for a canvas that is cheap to read, in the size asked for', () => {
    stubCanvas();
    expect(memoryCanvas(12, 34).canvas).toMatchObject({ width: 12, height: 34 });
    expect(getContext).toHaveBeenCalledWith('2d', { willReadFrequently: true });
  });
});

describe('bakeInMemory', () => {
  const manager = () => {
    const made = new Map<string, HTMLCanvasElement>();
    const textures = { exists: (key: string) => made.has(key), addCanvas: (key: string, canvas: HTMLCanvasElement) => { made.set(key, canvas); return key; } };
    bakeInMemory(textures as unknown as Phaser.Textures.TextureManager);
    return { made, textures: textures as unknown as Phaser.Textures.TextureManager };
  };

  it('takes such a canvas for a new texture, with hard pixels', () => {
    stubCanvas();
    const { made, textures } = manager();
    expect(textures.createCanvas('hare', 20, 10)).toBe('hare');
    expect(made.get('hare')).toMatchObject({ width: 20, height: 10 });
    expect(getContext.mock.results[0]!.value.imageSmoothingEnabled).toBe(false);
  });

  it('gives nothing for a name that is taken, as Phaser does', () => {
    stubCanvas();
    const { textures } = manager();
    textures.createCanvas('hare');
    expect(textures.createCanvas('hare')).toBeNull();
  });
});
