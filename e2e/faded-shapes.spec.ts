import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

// Phaser multiplies the alpha of a shape by the alpha of its fill. These shapes had a fill of 0,
// so they stayed invisible however far their own alpha rose.
test.skip(({ browserName }) => browserName !== 'chromium', 'headless WebGL is not steady on the others');

interface Shape { type: string; alpha: number; fillAlpha: number; fillColor: number; width: number; height: number; depth: number; visible: boolean }
interface Run {
  sys: { isActive(): boolean };
  player?: { x: number; y: number; body: { reset(x: number, y: number): void }; takeDamage(): boolean };
  timeManager?: { isGameplayPaused(): boolean };
  children: { list: Shape[] };
  runLifecycle: { handleVictory(): void; handleDeath(): void };
  spawnSystem: { showBossWarning(text: string, key: string): void };
}
type Win = Window & {
  game?: { scene: { getScene(key: string): Run; start(key: string, data?: object): void; stop(key: string): void } };
};

async function startRun(page: Page): Promise<void> {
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
  await page.evaluate(() => { (window as Win).game!.scene.getScene('Game').player!.takeDamage = () => false; });
}

/** How solid the shape at this depth is drawn, from 0 to 1. */
const strength = (page: Page, depth: number, color: number) => page.evaluate(([d, c]) => {
  const shapes = (window as Win).game!.scene.getScene('Game').children.list
    .filter((o) => o.type === 'Rectangle' && o.visible && o.depth === d && o.fillColor === c);
  return Math.max(0, ...shapes.map((o) => o.alpha * o.fillAlpha));
}, [depth, color] as const);

test('the edge of the world glows red as he comes near it', async ({ page }) => {
  await startRun(page);
  expect(await strength(page, 44, 0xff0000)).toBe(0);
  await page.evaluate(() => (window as Win).game!.scene.getScene('Game').player!.body.reset(60, 1000));
  await expect.poll(() => strength(page, 44, 0xff0000)).toBeGreaterThan(0.05);
  expect(await strength(page, 44, 0xff0000)).toBeLessThanOrEqual(0.15);
});

test('a boss warning stands on a dark band', async ({ page }) => {
  await startRun(page);
  await page.evaluate(() => (window as Win).game!.scene.getScene('Game').spawnSystem.showBossWarning('A TEST BOSS', 'gordon'));
  await expect.poll(() => strength(page, 150, 0x0a0000), { intervals: [50] }).toBeGreaterThan(0.7);
  await expect.poll(() => strength(page, 150, 0x0a0000), { timeout: 15_000 }).toBe(0);
});

for (const [name, end, color, least] of [['a win fades to gold', 'handleVictory', 0xd4a017, 0.2], ['a death fades to black', 'handleDeath', 0x000000, 0.4]] as const) {
  test(name, async ({ page }) => {
    await startRun(page);
    await page.evaluate((how) => (window as Win).game!.scene.getScene('Game').runLifecycle[how](), end);
    await expect.poll(() => strength(page, 500, color), { intervals: [50] }).toBeGreaterThan(least);
    await page.waitForFunction(() => (window as Win).game!.scene.getScene('GameOver')?.sys.isActive(), null, { timeout: 10_000 });
  });
}
