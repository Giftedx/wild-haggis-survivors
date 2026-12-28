import { expect, startGameFromMenu, test } from './fixtures';
import { CURRENT_SAVE_VERSION as CURRENT_META_SAVE_VERSION } from '../src/core/SaveManager';

/**
 * A1 M3 T24 — key-remap end-to-end regression.
 *
 * Seeds a custom `keyBindings.dash` primary (KeyQ) into localStorage,
 * boots into Game, presses Q, and checks the dash on each frame to confirm
 * the rebind round-tripped through persistence → `SettingsManager` →
 * `InputMapper` → `InputManager.consumeDashPressed` → `Player.tryDash`.
 */

const REMAPPED_SETTINGS = {
  settingsVersion: 1,
  masterVolume: 1,
  sfxVolume: 1,
  musicVolume: 1,
  screenShake: false,
  damageNumbers: true,
  reduceParticles: false,
  uiScale: 1,
  highContrastUi: false,
  motionScale: 1,
  captionsEnabled: false,
  banterFrequency: 'off',
  telemetryOptIn: false,
  skipActIntermissions: true,
  ironmoorMode: false,
  photosensitivityWarningSeen: true,
  culturalContentSplashSeen: true,
  keyBindings: {
    moveUp: { primary: 'ArrowUp', secondary: 'KeyW' },
    moveDown: { primary: 'ArrowDown', secondary: 'KeyS' },
    moveLeft: { primary: 'ArrowLeft', secondary: 'KeyA' },
    moveRight: { primary: 'ArrowRight', secondary: 'KeyD' },
    dash: { primary: 'KeyQ' },
    pause: { primary: 'Escape', secondary: 'KeyP' },
  },
} as const;

test.describe('Key remapping E2E', () => {
  test('Dash rebound to Q fires tryDash when Q is pressed', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => { pageErrors.push(err.message); });

    await page.addInitScript(({ ver, profile }) => {
      try {
        localStorage.setItem('whs_game_settings', JSON.stringify(profile));
        const existingRaw = localStorage.getItem('whs_meta_save');
        const existing = (existingRaw
          ? (JSON.parse(existingRaw) as Record<string, unknown>)
          : {}) as Record<string, unknown>;
        localStorage.setItem('whs_meta_save', JSON.stringify({
          ...existing,
          saveVersion: ver,
          hasCompletedTutorial: true,
        }));
        // No AUTO_BATTLE — Player.update skips manual dash input when the
        // auto-battle steering is active; default is off in `e2e/fixtures.ts`.
      } catch {
        /* ignore */
      }
    }, { ver: CURRENT_META_SAVE_VERSION, profile: REMAPPED_SETTINGS });

    await page.goto('./');
    const canvas = page.locator('canvas[role="application"]');
    await expect(canvas).toBeVisible({ timeout: 60_000 });
    await canvas.click({ position: { x: 8, y: 8 } });
    await page.bringToFront();
    await canvas.focus();

    await startGameFromMenu(page);
    await page.waitForFunction(() => {
      const g = (window as unknown as { game: {
        scene: { getScene(k: string): { timeManager: { isGameplayPaused(): boolean } } };
      } }).game;
      return !g.scene.getScene('Game').timeManager.isGameplayPaused();
    }, undefined, { timeout: 10_000 });

    // Sanity: bindings made it into SettingsManager.
    const persistedBinding = await page.evaluate(() => {
      try {
        return JSON.parse(localStorage.getItem('whs_game_settings') ?? '{}').keyBindings?.dash?.primary;
      } catch { return null; }
    });
    expect(persistedBinding).toBe('KeyQ');

    // The dash lasts 180 ms. Observe it in the game loop before sending Q,
    // so a delayed browser round trip cannot miss the whole dash.
    const result = await page.evaluateHandle(() => {
      const { game } = window as unknown as { game: { scene: { getScene(key: string): {
        player: { getIsDashing(): boolean };
        events: { on(event: string, callback: () => void): void };
        input: { keyboard: { keys: Array<{ isDown: boolean } | undefined> } };
      } } } };
      const scene = game.scene.getScene('Game');
      const sample = { dashedOnQ: false };
      scene.events.on('postupdate', () => {
        if (scene.input.keyboard.keys[81]?.isDown && scene.player.getIsDashing()) {
          sample.dashedOnQ = true;
        }
      });
      return sample;
    });
    await page.keyboard.down('q');
    try {
      await page.waitForFunction((sample) => sample.dashedOnQ, result, { timeout: 3000 });
    } finally {
      await page.keyboard.up('q');
      await result.dispose();
    }

    expect(pageErrors, `Page errors during remap test:\n${pageErrors.join('\n')}`).toEqual([]);
  });
});
