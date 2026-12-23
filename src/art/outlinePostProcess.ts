/**
 * Post-process border -- gives any baked sprite texture a 1px margin on each
 * side and firms up its soft edges. Called once per texture key immediately
 * after the Graphics-based bake writes it into the TextureManager.
 *
 * This was written to draw a dark outline. Phaser 4 buffers the draws of a
 * RenderTexture, so all of the copies landed on the centre without their tint,
 * and no outline has shown since. The look that players know is kept here.
 */
import type * as Phaser from 'phaser';

/** Eight outline copies and the sprite itself, all on the centre. */
const COPIES = 9;

/**
 * Replace the texture at `textureKey` with a version that is 2px wider and
 * 2px taller.
 *
 * The result is a canvas, not a RenderTexture: the browser can drop the WebGL
 * context (a phone does it when you switch apps), and Phaser can only upload
 * again what still exists outside of graphics memory.
 */
export function applyOutline(
  scene: Phaser.Scene,
  textureKey: string,
  width: number,
  height: number,
): void {
  const source = scene.textures.get(textureKey).getSourceImage() as HTMLCanvasElement;
  const canvas = document.createElement('canvas');
  canvas.width = width + 2;
  canvas.height = height + 2;
  const ctx = canvas.getContext('2d')!;
  for (let i = 0; i < COPIES; i++) ctx.drawImage(source, 1, 1);

  // addCanvas rejects duplicate keys, so remove the original first.
  scene.textures.remove(textureKey);
  scene.textures.addCanvas(textureKey, canvas);
}

/**
 * Snapshot texture keys currently in the TextureManager.
 * Used with {@link outlineNewTextures} to batch-outline everything a
 * bake function added.
 */
export function snapshotTextureKeys(scene: Phaser.Scene): Set<string> {
  return new Set(scene.textures.getTextureKeys());
}

/** Keys that must never receive an outline (shadows, pickups, UI). */
const OUTLINE_SKIP = new Set([
  'entity_shadow',
  'boss_shadow',
]);

/**
 * Apply outlines to every texture key that appeared since `before` was
 * captured, skipping any key in the OUTLINE_SKIP set.
 *
 * Skipped entirely in sprite-export mode (`?export=sprites`): the exported
 * atlas PNG shows bare sprites.
 */
export function outlineNewTextures(
  scene: Phaser.Scene,
  before: Set<string>,
): void {
  if (
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).has('export')
  ) {
    return;
  }
  for (const key of scene.textures.getTextureKeys()) {
    if (before.has(key)) continue;
    if (OUTLINE_SKIP.has(key)) continue;

    const frame = scene.textures.getFrame(key);
    if (!frame) continue;
    applyOutline(scene, key, frame.width, frame.height);
  }
}
