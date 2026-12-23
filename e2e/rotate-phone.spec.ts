import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

const LANDSCAPE = { width: 844, height: 390 };
const PORTRAIT = { width: 390, height: 844 };

test.skip(({ browserName }) => browserName === 'firefox', 'isMobile is not supported there');
test.use({ viewport: LANDSCAPE, hasTouch: true, isMobile: true });

interface Obj { visible: boolean; input: { enabled: boolean } | null; depth: number; getBounds(): { centerX: number } }
interface Scene {
  sys: { isActive(): boolean; settings: { key: string } };
  scene: { start(key: string, data?: object): void };
  children: { list: Obj[] };
  cameras: { main: { zoom: number } };
  timeManager?: { isGameplayPaused(): boolean };
  toggleUiPause(): void;
  launchActIntermission(act: number): void;
  levelUpFlow: { handleLevelUp(level: number): void };
  drawnHand: { id: string }[];
  pickedIndices: Set<number>;
}
type Win = Window & { game?: { canvas: HTMLCanvasElement; scene: { getScene(key: string): Scene; scenes: Scene[] } } };

async function open(page: Page, key: string): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('whs_meta_save', JSON.stringify({ saveVersion: 12, hasCompletedTutorial: true, hasSeenDriftTutorial: true }));
  });
  await page.goto('./');
  await active(page, 'MainMenu');
  if (key !== 'MainMenu') {
    await page.evaluate((k) => (window as Win).game!.scene.getScene('MainMenu').scene.start(k, { seed: 12345 }), key);
    await active(page, key);
  }
}

const active = (page: Page, key: string) =>
  page.waitForFunction((k) => (window as Win).game?.scene.getScene(k)?.sys.isActive(), key, { timeout: 30_000 });

/** Turns the phone and checks that nothing to tap in the scene is left past the right edge. */
async function rotateAndCheck(page: Page, key: string): Promise<void> {
  const tappable = () => page.evaluate((k) => {
    const { game } = window as Win;
    const scene = game!.scene.getScene(k);
    const { zoom } = scene.cameras.main;
    const mid = window.innerWidth / 2;
    return {
      canvas: game!.canvas.width,
      xs: scene.children.list
        // In a run, only what lies over the HUD: that is moved again once the run goes on.
        .filter((o) => o.visible && o.input?.enabled && (k !== 'Game' || o.depth >= 200))
        .map((o) => Math.round(mid + (o.getBounds().centerX - mid) * zoom)),
    };
  }, key);
  expect((await tappable()).xs.length).toBeGreaterThan(0);
  await page.setViewportSize(PORTRAIT);
  await expect.poll(async () => (await tappable()).canvas).toBe(PORTRAIT.width);
  await expect.poll(async () => {
    const { xs } = await tappable();
    return xs.length > 0 && xs.every((x) => x > 0 && x < PORTRAIT.width);
  }).toBe(true);
}

for (const key of ['MainMenu', 'Curse', 'Settings']) {
  test(`${key}: all in reach after the phone is turned`, async ({ page }) => {
    await open(page, key);
    await page.waitForTimeout(500);
    await rotateAndCheck(page, key);
  });
}

test('the charms on offer stay the same after the phone is turned', async ({ page }) => {
  await open(page, 'Sporran');
  await page.waitForTimeout(500);
  await page.keyboard.press('2');
  const draft = () => page.evaluate(() => {
    const s = (window as Win).game!.scene.getScene('Sporran');
    return { hand: s.drawnHand.map((c) => c.id), picked: [...s.pickedIndices] };
  });
  const before = await draft();
  expect(before.picked).toEqual([1]);
  await rotateAndCheck(page, 'Sporran');
  expect(await draft()).toEqual(before);
});

const OVERLAYS: [string, string, (page: Page) => Promise<void>][] = [
  ['pause menu', 'Game', (page) => page.evaluate(() => (window as Win).game!.scene.getScene('Game').toggleUiPause())],
  ['level-up cards', 'Game', (page) => page.evaluate(() => {
    const g = (window as Win).game!.scene.getScene('Game') as Scene & { timeManager: { request(k: string, o: object): void } };
    g.timeManager.request('LEVEL_UP', { pausePhysics: true, timeScale: 0 });
    g.levelUpFlow.handleLevelUp(2);
  })],
  ['route cards', 'ActIntermission', (page) => page.evaluate(() => (window as Win).game!.scene.getScene('Game').launchActIntermission(1))],
];
for (const [name, key, show] of OVERLAYS) {
  test(`${name}: all in reach after the phone is turned`, async ({ page }) => {
    await open(page, 'Game');
    await page.waitForFunction(() => (window as Win).game!.scene.getScene('Game').timeManager?.isGameplayPaused() === false, null, { timeout: 30_000 });
    await show(page);
    await active(page, key);
    await page.waitForTimeout(800);
    await rotateAndCheck(page, key);
  });
}
