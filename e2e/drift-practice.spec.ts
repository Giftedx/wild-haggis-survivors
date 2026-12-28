import { expect, startGameFromMenu, test } from './fixtures';
import { CURRENT_SAVE_VERSION as CURRENT_META_SAVE_VERSION } from '../src/core/SaveManager';


test.describe('post-FTUE drift practice', () => {
  test('shows the marker on the first eligible run and persists skip', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => { pageErrors.push(err.message); });

    await page.addInitScript((saveVersion) => {
      try {
        localStorage.setItem('whs_meta_save', JSON.stringify({
          saveVersion,
          hasCompletedTutorial: true,
          hasSeenDriftTutorial: false,
        }));
        localStorage.removeItem('whs_save');
      } catch {
        /* ignore */
      }
    }, CURRENT_META_SAVE_VERSION);

    await page.goto('./');
    const canvas = page.locator('canvas[role="application"]');
    await expect(canvas).toBeVisible({ timeout: 60_000 });
    await canvas.click({ position: { x: 8, y: 8 } });
    await page.bringToFront();

    await startGameFromMenu(page, { seed: 12345 });

    await page.waitForFunction(() => {
      const g = (window as unknown as { game?: {
        scene: { getScene(k: string): unknown };
      } }).game;
      const scene = g?.scene.getScene('Game') as {
        children?: { list?: Array<{ name?: string }> };
      } | undefined;
      const names = scene?.children?.list?.map((o) => o.name) ?? [];
      return names.includes('drift-practice-banner')
        && names.includes('drift-practice-marker');
    }, undefined, { timeout: 12_000 });

    await page.keyboard.press('Enter');

    await page.waitForFunction(() => {
      try {
        const raw = localStorage.getItem('whs_meta_save');
        if (!raw) return false;
        return JSON.parse(raw).hasSeenDriftTutorial === true;
      } catch {
        return false;
      }
    }, undefined, { timeout: 5_000 });

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('\n')}`).toEqual([]);
  });
});
