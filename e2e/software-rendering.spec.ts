// Use the real startup path. The shared fixture forces Canvas before Phaser boots.
import { expect, test } from '@playwright/test';
import type { Game } from 'phaser';
import { startGameFromMenu } from './fixtures';

type GameWindow = Window & { game?: Game };

test.use({ launchOptions: {
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
} });

test.skip(({ browserName }) => browserName !== 'chromium', 'SwiftShader is selected with Chromium flags');

test('SwiftShader starts a visible run without synchronous WebGL readbacks', async ({ page }) => {
  const issues: string[] = [];
  page.on('pageerror', (error) => issues.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || /GPU stall due to ReadPixels/i.test(message.text())) {
      issues.push(message.text());
    }
  });
  await page.addInitScript(() => {
    localStorage.setItem('whs_game_settings', JSON.stringify({
      photosensitivityWarningSeen: true, culturalContentSplashSeen: true,
    }));
  });
  await page.goto('./');
  const canvas = page.locator('canvas[role="application"]');
  await expect(canvas).toBeVisible();
  await startGameFromMenu(page, { seed: 12345 });
  const frame = await page.evaluate(() => (window as GameWindow).game!.loop.frame);
  await page.waitForFunction((start) => (window as GameWindow).game!.loop.frame >= start + 30, frame);
  expect(issues).toEqual([]);
  expect(await canvas.evaluate((c: HTMLCanvasElement) => {
    const ctx = c.getContext('2d');
    if (!ctx) return false;
    const pixels = ctx.getImageData(0, 0, c.width, c.height).data;
    return pixels.some((v, i) => i % 4 === 0 && Math.abs(v - pixels[0]) > 30);
  })).toBe(true);
});
