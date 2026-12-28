import { expect, startGameFromMenu, test } from './fixtures';
import { CURRENT_SAVE_VERSION as CURRENT_META_SAVE_VERSION } from '../src/core/SaveManager';


test.describe('stance toggle (DESIGN_IDEAS §1)', () => {
  test('Q cycles loose -> braced -> reeling -> loose', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => { pageErrors.push(err.message); });

    await page.addInitScript((saveVersion) => {
      try {
        localStorage.setItem('whs_meta_save', JSON.stringify({
          saveVersion,
          hasCompletedTutorial: true,
        }));
        localStorage.removeItem('whs_save');
      } catch {
        /* ignore */
      }
      (window as Window & { AUTO_BATTLE?: boolean }).AUTO_BATTLE = true;
    }, CURRENT_META_SAVE_VERSION);

    await page.goto('./');
    const canvas = page.locator('canvas[role="application"]');
    await expect(canvas).toBeVisible({ timeout: 60_000 });
    await canvas.click({ position: { x: 8, y: 8 } });
    await page.bringToFront();

    await startGameFromMenu(page, { seed: 12345 });

    const readStance = async (): Promise<string | null> =>
      page.evaluate(() => {
        const g = (window as unknown as { game?: {
          scene: { getScene(k: string): unknown };
        } }).game;
        const scene = g?.scene.getScene('Game') as {
          player?: { getStance?: () => string };
        } | undefined;
        return scene?.player?.getStance?.() ?? null;
      });

    expect(await readStance()).toBe('loose');

    // Wait for COUNTDOWN — Player.update is gated on
    // `!timeManager.isGameplayPaused()`. Without the wait, Q lands
    // during the 3-2-1 freeze and the stance never cycles.
    await page.waitForFunction(() => {
      const g = (window as unknown as { game?: {
        scene: { getScene(k: string): unknown };
      } }).game;
      const gs = g?.scene.getScene('Game') as {
        timeManager?: { isGameplayPaused(): boolean };
      } | undefined;
      return gs?.timeManager?.isGameplayPaused?.() === false;
    }, undefined, { timeout: 10_000 });

    // Hold/release Q so each press spans at least one Phaser frame —
    // `press()` can fire keydown→keyup inside a single frame, missing
    // the rising-edge debounce on `stanceCycleKeyPrevDown`.
    const sampled = (down: boolean) => page.waitForFunction((pressed) => {
      const g = (window as unknown as { game: {
        scene: { getScene(k: string): { player: { stanceCycleKeyPrevDown: boolean } } };
      } }).game;
      return g.scene.getScene('Game').player.stanceCycleKeyPrevDown === pressed;
    }, down, { timeout: 1_000 });
    const tapQ = async () => {
      await page.keyboard.down('q');
      try {
        await sampled(true);
      } finally {
        await page.keyboard.up('q');
      }
      await sampled(false);
    };

    await tapQ();
    expect(await readStance()).toBe('braced');

    await tapQ();
    expect(await readStance()).toBe('reeling');

    await tapQ();
    expect(await readStance()).toBe('loose');

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('\n')}`).toEqual([]);
  });
});
