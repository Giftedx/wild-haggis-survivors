import { expect, test } from './fixtures';
import { CURRENT_SAVE_VERSION as CURRENT_META_SAVE_VERSION } from '../src/core/SaveManager';

interface PhaserGameLike {
  scene: {
    start(k: string, data?: unknown): void;
    isActive(k: string): boolean;
    getScene(k: string): unknown;
  };
}

interface BoundsLike {
  x: number;
  y: number;
  w: number;
  h: number;
  bottom: number;
}

test.describe('GameOver action/link layout', () => {
  test('mobile uiScale 1.4 keeps action labels, share links, and Wee Tale separated', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.addInitScript((metaSaveVersion) => {
      try {
        localStorage.setItem('whs_meta_save', JSON.stringify({
          saveVersion: metaSaveVersion,
          hasCompletedTutorial: true,
        }));
        const raw = localStorage.getItem('whs_game_settings');
        const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        localStorage.setItem('whs_game_settings', JSON.stringify({
          ...existing,
          uiScale: 1.4,
          captureEnabled: true,
          reduceFlashing: true,
          photosensitivityWarningSeen: true,
          culturalContentSplashSeen: true,
        }));
      } catch { /* ignore */ }
    }, CURRENT_META_SAVE_VERSION);

    await page.goto('./');
    await expect(page.locator('canvas[role="application"]')).toBeVisible({ timeout: 60_000 });

    const ready = await page.evaluate(async () => {
      const g = (window as unknown as { game?: PhaserGameLike }).game;
      if (!g) return false;
      const gameScene = g.scene.getScene('Game') as {
        getClipRecorder?: () => { isAvailable: () => boolean };
        getBossKillHighlight?: () => unknown;
      };
      gameScene.getClipRecorder = () => ({ isAvailable: () => true });
      gameScene.getBossKillHighlight = () => ({
        bossKey: 'gordon',
        blob: new Blob(['stub-highlight-bytes'], { type: 'video/webm' }),
        extension: 'webm',
        capturedAtSec: 312,
      });
      g.scene.start('GameOver', {
        mode: 'death',
        isVictory: false,
        summary: {
          timeSurvivedSec: 600,
          enemiesKilled: 420,
          bossGold: 100,
          coinGold: 400,
          coinGoldSpent: 0,
          bestCombo: 64,
          victory: false,
        },
        runResult: {
          save: {},
          goldEarned: 500,
          newlyUnlockedVariants: [],
        },
        xpLevel: 18,
        bossKillCount: 1,
        ownedPassiveCount: 4,
        weaponCount: 5,
        evolvedCount: 1,
        buildSummary: 'Tartan Toss / Whisky Glass / Bagpipes',
        variantLabel: 'Wild Haggis',
        variantKey: 'haggis',
        weaponDamage: { tartan_toss: 12_400 },
        seedCode: 'TEST-1234-MIST',
        runSeed: 1234,
        ironmoor: false,
        isDaily: false,
        name: 'Hamish',
      });
      const deadline = Date.now() + 15_000;
      while (Date.now() < deadline) {
        if (g.scene.isActive('GameOver')) return true;
        await new Promise((r) => setTimeout(r, 50));
      }
      return false;
    });
    expect(ready, 'GameOver scene failed to activate').toBe(true);

    await page.waitForTimeout(1_800);

    // The buttons stay at the bottom of the screen and everything else scrolls
    // behind them, so look at the end of the page: that is where they could cover something.
    await page.mouse.move(195, 300);
    for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 600);
    await page.waitForTimeout(200);

    const layout = await page.evaluate(() => {
      const g = (window as unknown as { game?: PhaserGameLike }).game;
      const over = g?.scene.getScene('GameOver') as { children?: { list?: unknown[] }; cameras: { main: { scrollY: number } } } | undefined;
      const scrollY = over?.cameras.main.scrollY ?? 0;
      const children = over?.children?.list ?? [];
      const toBounds = (obj: unknown): BoundsLike | null => {
        const candidate = obj as { getBounds?: () => { x: number; y: number; width: number; height: number; bottom: number } };
        if (typeof candidate.getBounds !== 'function') return null;
        const b = candidate.getBounds();
        const up = scrollY * ((obj as { scrollFactorY?: number }).scrollFactorY ?? 1);
        return { x: b.x, y: b.y - up, w: b.width, h: b.height, bottom: b.bottom - up };
      };
      const items = children.map((obj) => {
        const candidate = obj as { type?: string; text?: string; depth?: number; x?: number; y?: number };
        return {
          type: candidate.type ?? '',
          text: candidate.text ?? '',
          depth: candidate.depth ?? 0,
          x: candidate.x ?? 0,
          y: candidate.y ?? 0,
          bounds: toBounds(obj),
        };
      });
      const buttonRects = items
        .filter((item) => item.type === 'Rectangle' && item.depth === 211 && item.y > 520)
        .sort((a, b) => a.x - b.x);
      const labels = ['NEXT RUN', 'GOLD SHOP', "TAE GRAN'S"].map((text) => items.find((item) => item.text === text));
      const seed = items.find((item) => item.text.startsWith('Seed: TEST-1234-MIST'));
      const postcard = items.find((item) => item.text.includes('save postcard'));
      const share = items.find((item) => item.text.includes('share this run'));
      const tale = items.find((item) => item.text.includes('The boots remembered the road'));
      return { buttonRects, labels, seed, postcard, share, tale };
    });

    expect(layout.buttonRects.length, 'three action button rectangles').toBe(3);
    for (let i = 0; i < 3; i++) {
      const rect = layout.buttonRects[i]!.bounds!;
      const label = layout.labels[i];
      expect(label?.bounds, `missing action label ${i}`).toBeTruthy();
      const labelBounds = label!.bounds!;
      expect(labelBounds.x, `label ${label!.text} left edge stays in button`).toBeGreaterThanOrEqual(rect.x - 5);
      expect(labelBounds.x + labelBounds.w, `label ${label!.text} right edge stays in button`).toBeLessThanOrEqual(rect.x + rect.w + 5);
    }

    const actionTop = Math.min(...layout.buttonRects.map((rect) => rect.bounds!.y));
    const actionBottom = Math.max(...layout.buttonRects.map((rect) => rect.bounds!.bottom));
    expect(actionBottom, 'the action row is on-screen').toBeLessThanOrEqual(664);
    expect(layout.seed?.bounds?.bottom, 'seed row stays above share/postcard links').toBeLessThanOrEqual((layout.postcard?.bounds?.y ?? 0) + 1);
    expect(layout.share?.bounds?.bottom, 'share link stays above the Wee Tale').toBeLessThanOrEqual((layout.tale?.bounds?.y ?? 0) + 1);
    expect(layout.tale?.bounds?.y, 'Wee Tale can be scrolled on-screen').toBeGreaterThan(0);
    expect(layout.tale?.bounds?.bottom, 'Wee Tale clears the action row').toBeLessThan(actionTop - 4);
  });
});
