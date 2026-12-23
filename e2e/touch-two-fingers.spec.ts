import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

// Two fingers need the DevTools touch API, so this runs on Chromium only.
test.skip(({ browserName }) => browserName !== 'chromium', 'multi-touch is sent over CDP');
test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

interface Player { x: number; y: number; dashCharges: number; takeDamage(): boolean }
interface Run {
  player?: Player;
  timeManager?: { isGameplayPaused(): boolean };
  launchActIntermission(act: number): void;
}
type Win = Window & {
  game?: { scene: { getScene(key: string): Run & { sys: { isActive(): boolean } }; start(key: string, data?: object): void; stop(key: string): void } };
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

const player = (page: Page) => page.evaluate(() => {
  const { x, dashCharges } = (window as Win).game!.scene.getScene('Game').player!;
  return { x, dashCharges };
});

test('a second finger dashes while the first steers', async ({ page }) => {
  await startRun(page);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number; id: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints });

  await touch('touchStart', [{ x: 150, y: 250, id: 1 }]);
  await touch('touchMove', [{ x: 200, y: 250, id: 1 }]);
  await page.waitForTimeout(200);
  const before = await player(page);
  // In the middle of the band marked for dashing, where the empty curio slots sit.
  await touch('touchStart', [{ x: 200, y: 250, id: 1 }, { x: 750, y: 250, id: 2 }]);
  await expect.poll(async () => (await player(page)).dashCharges).toBeLessThan(before.dashCharges);
  await touch('touchEnd', []);
});

test('the haggis stops when the steering finger lifts over the route cards', async ({ page }) => {
  await startRun(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 150, y: 250, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y: 250, id: 1 }] });
  await page.evaluate(() => (window as Win).game!.scene.getScene('Game').launchActIntermission(1));
  await page.waitForFunction(() => (window as Win).game!.scene.getScene('ActIntermission')?.sys.isActive());
  await page.waitForTimeout(400);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(200);
  await page.keyboard.press('1');
  await page.waitForFunction(() => {
    const { scene } = (window as Win).game!;
    return !scene.getScene('ActIntermission').sys.isActive() && scene.getScene('Game').timeManager!.isGameplayPaused() === false;
  });
  await page.waitForTimeout(400);
  const { x } = await player(page);
  await page.waitForTimeout(600);
  expect(Math.abs((await player(page)).x - x)).toBeLessThan(5);
});
