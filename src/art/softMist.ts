import * as Phaser from 'phaser';
import { memoryCanvas } from './memoryCanvas';

const KEY = 'fx_soft_mist';
const SIZE = 64;

/** The same falloff for individual sprites and the static Canvas biome layer. */
export function createMistCanvas(): HTMLCanvasElement {
  const ctx = memoryCanvas(SIZE, SIZE);
  const r = SIZE / 2;
  const fade = ctx.createRadialGradient(r, r, 0, r, r, r);
  // Cosine: flat in the middle and flat at the edge, so that no ring shows.
  for (let i = 0; i <= 16; i++) {
    const a = 0.5 + 0.5 * Math.cos((i / 16) * Math.PI);
    fade.addColorStop(i / 16, `rgba(255,255,255,${a.toFixed(3)})`);
  }
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, SIZE, SIZE);
  return ctx.canvas;
}

/**
 * A bank of mist, or a glow, that fades out to its edge. `w` and `h` are the
 * full size of the picture. About half of that is dense enough to see.
 */
export function addMist(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  color: number,
  alpha: number,
): Phaser.GameObjects.Image {
  if (!scene.textures.exists(KEY)) {
    scene.textures.addCanvas(KEY, createMistCanvas())?.setFilter(Phaser.Textures.FilterMode.LINEAR);
  }
  return scene.add.image(x, y, KEY).setDisplaySize(w, h).setTint(color).setAlpha(alpha);
}
