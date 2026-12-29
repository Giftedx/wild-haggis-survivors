import { expect, startGameFromMenu, test } from './fixtures';
import type { Game } from 'phaser';
import type { GameScene } from '../src/scenes/GameScene';
import { CURRENT_SAVE_VERSION as CURRENT_META_SAVE_VERSION } from '../src/core/SaveManager';

/**
 * Shinty Parry (DESIGN_IDEAS §1) input smoke. Asserts E opens the
 * parry window: idle → active for 350ms → ready if nothing hit. Phases derived
 * from the Player's `isShintyParryActive()` + `isShintyParryReady()`
 * HUD accessors (`src/entities/Player.ts`). Constants live in
 * `src/entities/shintyParry.ts` (`PARRY_WINDOW_MS = 350`).
 */


type ParryWindow = typeof window & {
  game: Game;
  parry: { opened?: number; lastActive?: number; closed?: number; ready?: boolean };
};

test.describe('shinty parry (DESIGN_IDEAS §1)', () => {
  test('E opens the parry window for 350ms of game time', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => { pageErrors.push(err.message); });

    await page.addInitScript((saveVersion) => {
      try {
        localStorage.setItem('whs_meta_save', JSON.stringify({
          saveVersion,
          hasCompletedTutorial: true,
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
    await canvas.focus();

    await startGameFromMenu(page, { seed: 12345 });

    await page.waitForFunction(() => {
      const scene = (window as ParryWindow).game.scene.getScene('Game') as GameScene;
      return !scene.getTimeManager().isGameplayPaused();
    }, undefined, { timeout: 10_000 });

    // The spawn clock and parry timer advance by the same scaled delta.
    // Record both sides of the closing frame even when the host drops frames.
    const idle = await page.evaluate(() => {
      const w = window as ParryWindow;
      const scene = w.game.scene.getScene('Game') as GameScene;
      const player = scene.getPlayer();
      const trace: ParryWindow['parry'] = {};
      w.parry = trace;
      const record = () => {
        const ms = scene.getSpawnSystem().getGameTimeSec() * 1000;
        if (player.isShintyParryActive()) {
          trace.opened ??= ms;
          trace.lastActive = ms - trace.opened;
        } else if (trace.opened !== undefined) {
          trace.closed = ms - trace.opened;
          trace.ready = player.isShintyParryReady();
          scene.events.off('postupdate', record);
        }
      };
      scene.events.on('postupdate', record);
      return { active: player.isShintyParryActive(), ready: player.isShintyParryReady() };
    });
    expect(idle).toEqual({ active: false, ready: true });
    await page.keyboard.down('e');
    await page.waitForFunction(() => (window as ParryWindow).parry.opened !== undefined,
      undefined, { timeout: 1_000 });
    await page.keyboard.up('e');
    await page.waitForFunction(() => {
      const { closed, lastActive } = (window as ParryWindow).parry;
      return closed !== undefined || (lastActive ?? 0) > 350;
    }, undefined, { timeout: 10_000 });
    const trace = await page.evaluate(() => (window as ParryWindow).parry);
    // GameScene caps a normal-speed update at 100ms. The first inactive
    // frame must land within one tick of expiry, allowing for clock rounding.
    expect(trace.lastActive).toBeLessThanOrEqual(350 + 1e-6);
    expect(trace.closed).toBeGreaterThanOrEqual(350 - 1e-6);
    expect(trace.closed).toBeLessThanOrEqual(450 + 1e-6);
    expect(trace.ready).toBe(true);

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join('\n')}`).toEqual([]);
  });
});
