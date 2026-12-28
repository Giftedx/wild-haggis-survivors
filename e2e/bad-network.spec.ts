import { expect, test } from './fixtures';
import { CURRENT_SAVE_VERSION } from '../src/core/SaveManager';

type Win = { game?: { scene: { scenes: Array<{ sys: { isActive(): boolean; settings: { key: string } }; scene: { start(k: string): void } }> } } };

test.beforeEach(async ({ page }) => {
  await page.addInitScript((ver) => {
    localStorage.setItem('whs_meta_save', JSON.stringify({ saveVersion: ver, hasCompletedTutorial: true }));
  }, CURRENT_SAVE_VERSION);
});

const activeScenes = () => (window as unknown as Win).game?.scene.scenes
  .filter((s) => s.sys.isActive()).map((s) => s.sys.settings.key).join() ?? '';

test.describe('without a service worker', () => {
  test.use({ serviceWorkers: 'block' });

  test('a screen still opens when its download fails at first', async ({ page }) => {
    let online = false;
    let blocked = 0;
    let recovered = 0;
    await page.route(/\/assets\/MetaShopScene-[^/]+\.js(?:\?.*)?$/, (r) => {
      if (online) {
        recovered++;
        return r.continue();
      }
      blocked++;
      return r.abort();
    });
    await page.goto('./');
    await expect.poll(() => page.evaluate(activeScenes), { timeout: 60_000 }).toBe('MainMenu');
    await page.evaluate(() => {
      (window as unknown as Win).game!.scene.scenes.find((s) => s.sys.isActive())!.scene.start('MetaShop');
    });
    await expect.poll(() => blocked).toBeGreaterThan(0);
    await page.waitForTimeout(1500);
    online = true;
    await expect.poll(() => page.evaluate(activeScenes), { timeout: 15_000 }).toBe('MetaShop');
    expect(recovered).toBeGreaterThan(0);
  });
});

test('Scots stays Scots without a network', async ({ page, context, browserName }) => {
  await page.addInitScript(() => {
    const s = JSON.parse(localStorage.getItem('whs_game_settings') ?? '{}');
    localStorage.setItem('whs_game_settings', JSON.stringify({ ...s, localeKey: 'scs' }));
  });
  const ready = async () => {
    await expect.poll(() => page.evaluate(activeScenes), { timeout: 60_000 }).toBe('MainMenu');
  };
  // WebKit's offline emulation rejects navigation before the worker can
  // answer. Take its origin down instead, without stopping the suite server.
  const origin = browserName === 'webkit'
    ? await (await import('vite')).preview({ preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
    : null;
  try {
    await page.goto(origin ? origin.resolvedUrls!.local[0] : './');
    await ready();
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.reload();
    await ready();
    await page.waitForFunction(async () =>
      !!navigator.serviceWorker.controller && (await (await caches.open('locale')).keys()).length > 0,
    );
  } finally {
    await origin?.close();
  }
  if (origin) expect(origin.httpServer.listening).toBe(false);
  else await context.setOffline(true);
  await page.reload();
  await ready();
  const texts = () => page.evaluate(() => {
    const s = (window as unknown as { game: { scene: { getScene(k: string): { children: { list: Array<{ text?: string }> } } } } })
      .game.scene.getScene('MainMenu');
    return s.children.list.map((o) => o.text ?? '').join('|');
  });
  await expect.poll(texts).toContain('GAUN');
});
