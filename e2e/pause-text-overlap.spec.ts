import { expect, test } from './fixtures';
import { CURRENT_SAVE_VERSION } from '../src/core/SaveManager';

/** The pause menu's texts must not cover each other, at the start of a run or with a full kit. */

type Obj = { type: string; text?: string; depth: number; visible: boolean; isCropped?: boolean; getBounds(): { x: number; y: number; right: number; bottom: number } };
type Game = {
  children: { list: Obj[] };
  timeManager: { has(k: string): boolean };
  runLifecycle?: unknown;
  sys: { isActive(): boolean };
  levelUpFlow: { grantPassive(k: string): void };
  relicOrchestrator: { restoreHeld(k: string[]): void };
};
type Win = { game?: { scene: { scenes: Array<{ sys: { isActive(): boolean; settings: { key: string } }; scene: { start(k: string, d?: object): void } }>; getScene(k: string): Game } } };

for (const kit of ['no items', 'full kit'] as const) {
  test(`pause menu texts are clear of each other (${kit})`, async ({ page }) => {
    await page.addInitScript((ver) => {
      localStorage.setItem('whs_meta_save', JSON.stringify({ saveVersion: ver, hasCompletedTutorial: true }));
    }, CURRENT_SAVE_VERSION);
    await page.goto('./');
    await page.waitForFunction(() => (window as unknown as Win).game?.scene.scenes
      .some((s) => s.sys.isActive() && s.sys.settings.key !== 'Boot'), undefined, { timeout: 60_000 });
    await page.evaluate(() => {
      (window as unknown as Win).game!.scene.scenes.find((s) => s.sys.isActive())!.scene
        .start('Game', { seed: 777, curseKey: 'thin_hide' });
    });
    await page.waitForFunction(() => {
      const g = (window as unknown as Win).game!.scene.getScene('Game');
      return g.sys.isActive() && !!g.runLifecycle && !g.timeManager.has('COUNTDOWN');
    }, undefined, { timeout: 60_000 });
    if (kit === 'full kit') {
      await page.evaluate(() => {
        const g = (window as unknown as Win).game!.scene.getScene('Game');
        g.relicOrchestrator.restoreHeld(['whisky_dram', 'fingals_horn', 'bronze_clasp']);
        for (const k of ['kilt', 'loch_water', 'sporran', 'whisky_flask', 'irn_bru']) g.levelUpFlow.grantPassive(k);
      });
    }
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => (window as unknown as Win).game!.scene.getScene('Game').timeManager.has('UI_PAUSE'));

    const overlaps = await page.evaluate(() => {
      const texts = (window as unknown as Win).game!.scene.getScene('Game').children.list
        .filter((o) => o.type === 'Text' && o.visible && !o.isCropped && o.depth >= 250 && o.depth < 260 && o.text);
      const out: string[] = [];
      for (let i = 0; i < texts.length; i++) {
        for (let j = i + 1; j < texts.length; j++) {
          const a = texts[i]!.getBounds(), b = texts[j]!.getBounds();
          const w = Math.min(a.right, b.right) - Math.max(a.x, b.x);
          const h = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
          if (w > 2 && h > 2) out.push(`${texts[i]!.text!.slice(0, 20)} / ${texts[j]!.text!.slice(0, 20)}: ${Math.round(h)}px`);
        }
      }
      return out;
    });
    expect(overlaps).toEqual([]);
  });
}
