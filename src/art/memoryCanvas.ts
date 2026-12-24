import type * as Phaser from 'phaser';

/**
 * A canvas in normal memory. Phaser reads the dots of every canvas it takes as
 * a texture. For a canvas on the graphics card that is a wait of about 2 ms,
 * and the boot bakes hundreds of them.
 */
export function memoryCanvas(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d', { willReadFrequently: true })!;
}

/** Makes `textures.createCanvas`, and with it `graphics.generateTexture`, use a canvas in normal memory. */
export function bakeInMemory(textures: Phaser.Textures.TextureManager): void {
  textures.createCanvas = (key, width = 256, height = 256) => {
    if (textures.exists(key)) return null;
    const ctx = memoryCanvas(width, height);
    // Phaser does this too for a game with hard pixels.
    ctx.imageSmoothingEnabled = false;
    return textures.addCanvas(key, ctx.canvas);
  };
}
