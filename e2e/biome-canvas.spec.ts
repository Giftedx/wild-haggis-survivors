import type { Game, GameObjects } from 'phaser';
import type { GameScene } from '../src/scenes/GameScene';
import { CURRENT_SAVE_VERSION } from '../src/core/SaveManager';
import { expect, startGameFromMenu, test } from './fixtures';

test('Canvas keeps one visible mist layer across biome reseeds and releases it on exit', async ({ page }) => {
  await page.addInitScript((saveVersion) => {
    localStorage.setItem('whs_meta_save', JSON.stringify({ saveVersion, hasCompletedTutorial: true }));
  }, CURRENT_SAVE_VERSION);
  await page.goto('./');
  await page.locator('canvas[role="application"]').click({ position: { x: 8, y: 8 } });
  await startGameFromMenu(page, { seed: 771 });

  const result = await page.evaluate(() => {
    const game = (window as Window & { game: Game }).game;
    const scene = game.scene.getScene('Game') as GameScene;
    const controller = scene.biomeController!;
    function readLayer() {
      const layers = scene.children.list.filter(o => (o as GameObjects.Image).texture?.key === 'biome_mist');
      if (layers.length !== 1) throw new Error(`Expected one biome layer, found ${layers.length}`);
      const image = layers[0] as GameObjects.Image;
      const source = image.texture.getSourceImage() as HTMLCanvasElement;
      const ctx = source.getContext('2d')!;
      const { seeds, worldWidth, worldHeight } = controller.getManager().getLayout();
      const visible = image.visible && image.alpha > 0 && image.displayWidth === worldWidth
        && image.displayHeight === worldHeight && seeds.every(({ x, y }) =>
          ctx.getImageData(x * source.width / worldWidth, y * source.height / worldHeight, 1, 1).data[3] >= 35);
      return { source, visible };
    }
    const before = readLayer();
    const { worldWidth, worldHeight } = controller.getManager().getLayout();
    controller.reseed(scene, scene.runRng.branch(), worldWidth, worldHeight);
    const after = readLayer();
    scene.scene.stop();
    return { before: before.visible, after: after.visible, replaced: before.source !== after.source };
  });
  expect(result).toEqual({ before: true, after: true, replaced: true });
  await page.waitForFunction(() => {
    const game = (window as Window & { game: Game }).game;
    return !game.scene.isActive('Game') && !game.textures.exists('biome_mist');
  }, undefined, { timeout: 5_000 });
});
