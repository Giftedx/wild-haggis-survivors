import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';

// These pages squeezed or cut their rows on a laptop screen, because only a phone got the layout that scrolls.
test.skip(({ browserName }) => browserName !== 'chromium', 'headless WebGL is not steady on the others');

interface Box { left: number; right: number; top: number; bottom: number }
interface Part {
  type: string; name: string; visible: boolean; alpha: number; text: string; scrollFactorY: number;
  input: { enabled: boolean } | null; displayHeight: number; getBounds(): Box;
}
interface MenuPage {
  sys: { isActive(): boolean };
  cameras: { main: { scrollY: number } };
  children: { list: Part[] };
  gamepadNav: { getIndex(): number } | null;
}
type Win = Window & { game?: { scene: { getScene(key: string): MenuPage; start(key: string): void; stop(key: string): void } } };

async function open(page: Page, key: string, settings: object = {}): Promise<void> {
  await page.addInitScript((extra) => {
    localStorage.setItem('whs_meta_save', JSON.stringify({ saveVersion: 12, hasCompletedTutorial: true, hasSeenDriftTutorial: true }));
    localStorage.setItem('whs_game_settings', JSON.stringify({
      photosensitivityWarningSeen: true, culturalContentSplashSeen: true, ...extra,
    }));
  }, settings);
  await page.goto('./');
  await page.waitForFunction(() => (window as Win).game?.scene.getScene('MainMenu')?.sys.isActive(), null, { timeout: 30_000 });
  await page.evaluate((k) => {
    const { scene } = (window as Win).game!;
    scene.stop('MainMenu');
    scene.start(k);
  }, key);
  await page.waitForFunction((k) => (window as Win).game!.scene.getScene(k)?.sys.isActive(), key, { timeout: 30_000 });
  await page.waitForTimeout(900);
}

const SIZES = [[1366, 640, 1], [1280, 720, 1], [390, 760, 1], [390, 760, 1.4], [1366, 640, 1.4]] as const;
for (const key of ['Settings', 'SettingsInput', 'Shop', 'MetaShop', 'Chronicle', 'Deeds', 'Almanac', 'Curse']) {
  for (const [width, height, uiScale] of SIZES) {
    test(`${key} at ${width} x ${height}, text x${uiScale}: nothing overlaps, is cut off or is out of reach`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, key, { uiScale });
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.wheel(0, 5000);
      await page.waitForTimeout(200);
      const found = await page.evaluate(({ k, w, h }) => {
        const scene = (window as Win).game!.scene.getScene(k);
        const { scrollY } = scene.cameras.main;
        const bar = scene.children.list.find((o) => o.name === 'sticky-bar');
        const parts = scene.children.list
          .filter((o) => o.visible && o.scrollFactorY === 1)
          .filter((o) => (o.type === 'Text' && o.text.trim() !== '') || (o.type === 'Rectangle' && o.input?.enabled))
          .map((o) => ({ type: o.type, name: o.type === 'Text' ? o.text.slice(0, 30) : 'control', box: o.getBounds() }));
        const at = (b: Box) => `${Math.round(b.left)},${Math.round(b.top)}`;
        const holds = (out: Box, b: Box) => out.left <= b.left && out.right >= b.right && out.top <= b.top && out.bottom >= b.bottom;
        const problems: string[] = [];
        parts.forEach((a, i) => {
          if (a.box.left < -1 || a.box.right > w + 1) problems.push(`off the side: ${a.name} ${at(a.box)}`);
          if (a.box.bottom - scrollY > h - (bar?.displayHeight ?? 0) + 1) problems.push(`out of reach: ${a.name} ${at(a.box)}`);
          for (const b of parts.slice(i + 1)) {
            if (a.type !== b.type) continue;
            // A curse tile is a control with its own button in it.
            if (a.type === 'Rectangle' && holds(a.box, b.box)) continue;
            const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
            const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
            if (across > 4 && down > 4) problems.push(`overlap: ${a.name} ${at(a.box)} / ${b.name} ${at(b.box)}`);
          }
        });
        return { count: parts.length, problems };
      }, { k: key, w: width, h: height });
      expect(found.count).toBeGreaterThan(15);
      expect(found.problems).toEqual([]);
    });
  }
}

for (const [key, price] of [['Shop', /^\d+g$/], ['MetaShop', /^\d+ culls$/]] as const) {
  test(`${key} shows a price that the player cannot pay yet`, async ({ page }) => {
    await open(page, key);
    const prices = await page.evaluate((k) => (window as Win).game!.scene.getScene(k).children.list
      .filter((o) => o.type === 'Text').map((o) => ({ text: o.text, alpha: o.alpha })), key);
    const shown = prices.filter((p) => price.test(p.text));
    expect(shown.length).toBeGreaterThan(0);
    for (const p of shown) expect(p.alpha, p.text).toBe(1);
  });
}

test('the arrow keys still work after a key that is already in use', async ({ page }) => {
  await open(page, 'SettingsInput');
  const index = () => page.evaluate(() => (window as Win).game!.scene.getScene('SettingsInput').gamepadNav?.getIndex() ?? -1);
  expect(await index()).toBe(0);
  await page.keyboard.press('Enter');
  await expect.poll(index).toBe(-1); // The page waits for a key.
  await page.keyboard.press('KeyS'); // "Move down" has it.
  await expect.poll(index).toBe(0);
  await page.keyboard.press('ArrowDown');
  await expect.poll(index).toBe(1);
});

test('each key press counts once when several land in one frame', async ({ page }) => {
  await open(page, 'SettingsInput');
  const index = await page.evaluate(() => {
    for (let press = 0; press < 3; press++) {
      for (const type of ['keydown', 'keyup']) {
        window.dispatchEvent(new KeyboardEvent(type, { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, bubbles: true, cancelable: true } as KeyboardEventInit));
      }
    }
    return (window as Win).game!.scene.getScene('SettingsInput').gamepadNav!.getIndex();
  });
  expect(index).toBe(3);
});
