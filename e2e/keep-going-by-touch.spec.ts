import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

// After a win a player can keep going. That took Enter or a gamepad, so a phone had no way to say yes.
test.skip(({ browserName }) => browserName !== 'chromium', 'headless WebGL is not steady on the others');

interface Label { text?: string; x: number; y: number; displayWidth: number; displayHeight: number }
interface Run {
  sys: { isActive(): boolean };
  player?: { takeDamage(): boolean };
  timeManager?: { isGameplayPaused(): boolean };
  cameras: { main: { width: number; height: number; zoom: number } };
  children: { list: Label[] };
  runLifecycle: { handleVictory(): void; isPostBell(): boolean };
}
type Win = Window & {
  game?: { scene: { getScene(key: string): Run; start(key: string, data?: object): void; stop(key: string): void } };
};

async function win(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('whs_meta_save', JSON.stringify({ saveVersion: 12, hasCompletedTutorial: true, hasSeenDriftTutorial: true }));
  });
  await page.goto('./');
  await page.waitForFunction(() => (window as Win).game?.scene.getScene('MainMenu')?.sys.isActive(), null, { timeout: 30_000 });
  await page.evaluate(() => {
    const { scene } = (window as Win).game!;
    scene.stop('MainMenu');
    scene.start('Game', { seed: 12345 });
  });
  await page.waitForFunction(() => {
    const run = (window as Win).game!.scene.getScene('Game');
    return run.sys.isActive() && !!run.player && run.timeManager?.isGameplayPaused() === false;
  }, null, { timeout: 30_000 });
  await page.evaluate(() => {
    const run = (window as Win).game!.scene.getScene('Game');
    run.player!.takeDamage = () => false;
    run.runLifecycle.handleVictory();
  });
}

/** Where the button is on the screen, in CSS pixels. */
const button = (page: Page) => page.evaluate(() => {
  const run = (window as Win).game!.scene.getScene('Game');
  const found = run.children.list.find((o) => o.text === "KEEP GOIN'");
  if (!found) return null;
  const { width, height, zoom } = run.cameras.main;
  return { x: width / 2 + (found.x - width / 2) * zoom, y: height / 2 + (found.y - height / 2) * zoom };
});
const state = (page: Page) => page.evaluate(() => {
  const { scene } = (window as Win).game!;
  const run = scene.getScene('Game');
  return { over: scene.getScene('GameOver')?.sys.isActive() ?? false, playing: run.sys.isActive() && run.timeManager!.isGameplayPaused() === false, postBell: run.runLifecycle.isPostBell() };
});

for (const [name, viewport] of [['sideways', { width: 844, height: 390 }], ['upright', { width: 390, height: 844 }]] as const) {
  test.describe(`a phone held ${name}`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });

    test('a tap on the button after a win keeps the run going', async ({ page }) => {
      await win(page);
      await expect.poll(() => button(page), { intervals: [50] }).not.toBeNull();
      const at = (await button(page))!;
      expect(at.x).toBeGreaterThan(0);
      expect(at.x).toBeLessThan(viewport.width);
      expect(at.y).toBeGreaterThan(0);
      expect(at.y).toBeLessThan(viewport.height);
      await page.touchscreen.tap(at.x, at.y);
      await expect.poll(() => state(page)).toEqual({ over: false, playing: true, postBell: true });
      expect(await button(page)).toBeNull();
      await page.waitForTimeout(3500);
      expect(await state(page)).toEqual({ over: false, playing: true, postBell: true });
    });
  });
}

test.describe('a phone held sideways', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test('a tap at the moment of the win, or beside the button, does not take the offer', async ({ page }) => {
    await win(page);
    await page.touchscreen.tap(422, 240);
    await expect.poll(() => button(page), { intervals: [50] }).not.toBeNull();
    await page.touchscreen.tap(800, 60);
    await expect.poll(async () => (await state(page)).over, { timeout: 10_000 }).toBe(true);
    expect((await state(page)).postBell).toBe(false);
  });
});

test('a player with a keyboard still takes the offer with Enter, and gets no button', async ({ page }) => {
  await win(page);
  await page.waitForTimeout(600);
  expect(await button(page)).toBeNull();
  await page.keyboard.press('Enter');
  await expect.poll(() => state(page)).toEqual({ over: false, playing: true, postBell: true });
});
