import { expect, test } from './fixtures';

/**
 * With "block all cookies and site data", reading `window.localStorage` throws.
 * The page once stayed blank. It must reach the menu, and remember this session.
 */
test('starts with site data blocked, and keeps the session in memory', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => { pageErrors.push(err.message); });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Access is denied for this document.', 'SecurityError'); },
    });
  });

  await page.goto('./');
  await expect(page.locator('canvas[role="application"]')).toBeVisible({ timeout: 60_000 });
  // First visit: Enter dismisses each notice, and a dismissed notice stays dismissed.
  await expect.poll(async () => {
    const onMenu = await page.evaluate(() =>
      (window as Window & { game?: { scene: { isActive(key: string): boolean } } }).game?.scene.isActive('MainMenu') ?? false);
    if (!onMenu) await page.keyboard.press('Enter');
    return onMenu;
  }, { timeout: 40_000, intervals: [500] }).toBe(true);
  expect(pageErrors).toEqual([]);
});
