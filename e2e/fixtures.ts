import { test as base, type Page } from '@playwright/test';
import type { Game } from 'phaser';

/**
 * Headless Chromium often hits broken / unsupported WebGL framebuffers, which can prevent
 * Phaser from finishing boot (so `callbacks.postBoot` never runs and the canvas never gets
 * `role="application"`). Phaser honors `window.FORCE_CANVAS` during config parsing — see
 * `node_modules/phaser/src/core/Config.js` (end of constructor).
 *
 * A1 M5 (+ 2026-05-10 cultural splash) — both first-launch splashes block
 * the BootScene → MainMenu transition until dismissed. Every existing spec
 * assumes "established player" state, so the fixture merges
 * `photosensitivityWarningSeen: true` AND `culturalContentSplashSeen: true`
 * into the `whs_game_settings` blob before the page runs. Specs that
 * genuinely want to test the first-launch splashes
 * (`photosensitivity-warning.spec.ts`, `cultural-content-splash.spec.ts`)
 * override by clearing the relevant key in their own `page.addInitScript`,
 * which runs after this context-level script.
 */
export const test = base.extend({
  context: async ({ context }, use) => {
    await context.addInitScript(() => {
      (window as Window & { FORCE_CANVAS?: boolean }).FORCE_CANVAS = true;
      // Default dev hook off — specs that need auto-picks / soak throughput
      // set `AUTO_BATTLE = true` in their own `page.addInitScript` (runs after
      // this context script on each navigation).
      (window as Window & { AUTO_BATTLE?: boolean }).AUTO_BATTLE = false;
      try {
        const raw = localStorage.getItem('whs_game_settings');
        const existing = raw && raw.length > 0
          ? (JSON.parse(raw) as Record<string, unknown>)
          : {};
        localStorage.setItem('whs_game_settings', JSON.stringify({
          ...existing,
          photosensitivityWarningSeen: true,
          culturalContentSplashSeen: true,
        }));
      } catch {
        /* ignore — bare storage environments fall through unchanged. */
      }
    });
    await use(context);
  },
});

export { expect } from '@playwright/test';

type GameWindow = Window & { game?: Game };

export async function waitForMainMenu(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as GameWindow).game?.scene.isActive('MainMenu'),
    undefined, { timeout: 30_000 });
}

// A visible canvas can still be booting. Starting Game on the manager
// then leaves MainMenu drawing over the run when Boot finishes.
export async function startGameFromMenu(page: Page, data?: { seed: number }): Promise<void> {
  await waitForMainMenu(page);
  await page.evaluate((options) => {
    (window as GameWindow).game!.scene.getScene('MainMenu').scene.start('Game', options);
  }, data);
  await page.waitForFunction(() => {
    const scenes = (window as GameWindow).game!.scene;
    return scenes.isActive('Game') && !scenes.isActive('MainMenu') && !scenes.isActive('Boot');
  }, undefined, { timeout: 30_000 });
}
