import { expect, test } from './fixtures';
import { CURRENT_SAVE_VERSION as CURRENT_META_SAVE_VERSION } from '../src/core/SaveManager';

/**
 * Two runs in a row in one page. The scene object is reused, so anything a
 * run leaves behind shows up in the next. The second run once froze when its
 * first shot landed, because the shot drew from the first run's effects pool.
 */
type GameWindow = Window & {
  AUTO_BATTLE?: boolean;
  game: {
    loop: { frame: number };
    scene: {
      start(key: string, data?: unknown): void;
      stop(key: string): void;
      isActive(key: string): boolean;
      getScene(key: string): {
        revivalAvailable: boolean;
        spawnSystem?: { getGameTimeSec(): number };
        weaponSystem?: { events: { on(name: string, cb: () => void): void } };
        timeManager: { isGameplayPaused(): boolean };
        player: { takeDamage(n: number): boolean; getWhiskyBreathState(): { stacks: number } };
        runLifecycle: { onPlayerHitZero(): void };
      };
    };
  };
  kills: number;
};

test('two runs in a row, with shots landing in both', async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => { pageErrors.push(err.message); });
  await page.addInitScript((saveVersion) => {
    (window as unknown as GameWindow).AUTO_BATTLE = true;
    localStorage.setItem('whs_meta_save', JSON.stringify({
      saveVersion, hasCompletedTutorial: true, hasSeenDriftTutorial: true,
    }));
  }, CURRENT_META_SAVE_VERSION);

  await page.goto('./');
  await page.waitForFunction(() => (window as unknown as GameWindow).game?.scene.isActive('MainMenu'), undefined, { timeout: 60_000 });

  for (const from of ['MainMenu', 'GameOver']) {
    await page.evaluate((key) => {
      const { scene } = (window as unknown as GameWindow).game;
      scene.stop(key);
      scene.start('Game', { seed: 12345 });
    }, from);
    await page.waitForFunction(() => {
      const { scene } = (window as unknown as GameWindow).game;
      return scene.isActive('Game') && !scene.getScene('Game').timeManager.isGameplayPaused();
    }, undefined, { timeout: 30_000 });
    await page.evaluate(() => {
      const w = window as unknown as GameWindow;
      w.kills = 0;
      w.game.scene.getScene('Game').weaponSystem?.events.on('enemyKilled', () => { w.kills += 1; });
    });
    await expect.poll(() => page.evaluate(() => (window as unknown as GameWindow).kills), {
      message: `shots must land in the run after ${from}; errors: ${pageErrors.join('; ')}`,
      timeout: 40_000,
    }).toBeGreaterThan(2);
    expect(await page.evaluate(() => (window as unknown as GameWindow).game.scene.getScene('Game').player.getWhiskyBreathState().stacks), 'kills fill the whisky bar').toBeGreaterThan(0);

    await page.evaluate(() => {
      const scene = (window as unknown as GameWindow).game.scene.getScene('Game');
      const timer = setInterval(() => {
        if (scene.timeManager.isGameplayPaused()) return;
        clearInterval(timer);
        scene.revivalAvailable = false;
        scene.player.takeDamage(99_999);
        scene.runLifecycle.onPlayerHitZero();
      }, 50);
    });
    await page.waitForFunction(() => (window as unknown as GameWindow).game.scene.isActive('GameOver'), undefined, { timeout: 30_000 });
  }

  expect(pageErrors).toEqual([]);
});
