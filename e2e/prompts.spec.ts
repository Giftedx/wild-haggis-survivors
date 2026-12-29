import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

interface Obj { visible: boolean; depth: number; input: { enabled: boolean } | null; getBounds(): { left: number; right: number; top: number; bottom: number } }
interface Run {
  sys: { isActive(): boolean };
  scene: { start(key: string, data?: object): void; launch(key: string, data?: object): void };
  children: { list: Obj[] };
  cameras: { main: { zoom: number } };
  timeManager?: { isGameplayPaused(): boolean; has(key: string): boolean; request(key: string, spec: object): void; release(key: string): void };
  nodePromptUI: { show(opts: object): void; isOpen(): boolean };
  relicOrchestrator: {
    restoreHeld(keys: string[]): void;
    getSystem(): { getSlots(): { def: object }[] };
    openDiscardModal(relic: object, source: string): void;
    isDiscardModalOpen(): boolean;
  };
  launchActIntermission(act: number): void;
}
type Win = Window & { game?: { scene: { getScene(key: string): Run } } };

async function startRun(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('whs_meta_save', JSON.stringify({ saveVersion: 12, hasCompletedTutorial: true, hasSeenDriftTutorial: true }));
  });
  await page.goto('./');
  await active(page, 'MainMenu');
  await page.evaluate(() => (window as Win).game!.scene.getScene('MainMenu').scene.start('Game', { seed: 12345 }));
  await active(page, 'Game');
  await page.waitForFunction(() => (window as Win).game!.scene.getScene('Game').timeManager?.isGameplayPaused() === false, null, { timeout: 30_000 });
}

const active = (page: Page, key: string) =>
  page.waitForFunction((k) => (window as Win).game?.scene.getScene(k)?.sys.isActive(), key, { timeout: 30_000 });

const openRoadPrompt = (page: Page) => page.evaluate(() => {
  const g = (window as Win).game!.scene.getScene('Game');
  g.timeManager!.request('NODE_PROMPT', { pausePhysics: true, timeScale: 0 });
  g.nodePromptUI.show({
    title: 'A peddler on the road',
    body: 'He opens his pack. What will ye have, then? Coin on the stone, no haggling.',
    options: ['a', 'b', 'c'].map((key) => ({ key, label: `Ware ${key}`, subLabel: '10g' })),
    onResolve: () => g.timeManager!.release('NODE_PROMPT'),
  });
});

const openFullSporran = (page: Page) => page.evaluate(() => {
  const { relicOrchestrator: relics } = (window as Win).game!.scene.getScene('Game');
  relics.restoreHeld(['whisky_dram', 'fingals_horn', 'clootie_rag']);
  relics.openDiscardModal(relics.getSystem().getSlots()[1]!.def, 'elite');
});

const openCairnBoons = async (page: Page) => {
  await page.evaluate(() => (window as Win).game!.scene.getScene('Game').scene.launch('CairnBoonPicker', {
    options: [{ id: 'full_mend' }, { id: 'moor_sweep' }, { id: 'glacial_calm' }], onPick: () => undefined,
  }));
  await active(page, 'CairnBoonPicker');
};

const held = (page: Page) => page.evaluate(() => {
  const { timeManager } = (window as Win).game!.scene.getScene('Game');
  return ['UI_PAUSE', 'NODE_PROMPT', 'RELIC_DISCARD', 'ACT_INTERMISSION'].filter((k) => timeManager!.has(k));
});

test('Esc closes a prompt without opening the pause menu as well', async ({ page }) => {
  await startRun(page);
  for (const open of [openRoadPrompt, openFullSporran]) {
    // A player can dismiss it before the game ticks with the prompt open.
    await open(page);
    await page.keyboard.press('Escape');
    await expect.poll(() => held(page)).toEqual([]);
    await open(page);
    await page.waitForTimeout(200);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    expect(await held(page)).toEqual([]);
  }
  // And with nothing else open it still pauses.
  await page.keyboard.press('Escape');
  await expect.poll(() => held(page)).toEqual(['UI_PAUSE']);
  await page.keyboard.press('Escape');
  await expect.poll(() => held(page)).toEqual([]);

  // The pause menu would open unseen, under the route cards.
  await page.evaluate(() => (window as Win).game!.scene.getScene('Game').launchActIntermission(1));
  await active(page, 'ActIntermission');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  expect(await held(page)).toEqual(['ACT_INTERMISSION']);
});

for (const viewport of [{ width: 390, height: 844 }, { width: 667, height: 375 }]) {
  test.describe(`on a ${viewport.width}x${viewport.height} phone`, () => {
    test.use({ viewport });
    for (const [name, key, minDepth, open] of [
      ['road prompt', 'Game', 1401, openRoadPrompt],
      ['full sporran', 'Game', 1601, openFullSporran],
      ['cairn boons', 'CairnBoonPicker', 0, openCairnBoons],
    ] as const) {
      test(`${name}: every choice is on the screen`, async ({ page }) => {
        await startRun(page);
        await open(page);
        await page.waitForTimeout(300);
        const boxes = await page.evaluate(([k, depth]) => {
          const scene = (window as Win).game!.scene.getScene(k);
          const { zoom } = scene.cameras.main;
          const sx = (x: number) => window.innerWidth / 2 + (x - window.innerWidth / 2) * zoom;
          const sy = (y: number) => window.innerHeight / 2 + (y - window.innerHeight / 2) * zoom;
          return scene.children.list
            .filter((o) => o.visible && o.input?.enabled && o.depth >= depth)
            .map((o) => o.getBounds())
            .map((b) => ({ left: sx(b.left), right: sx(b.right), top: sy(b.top), bottom: sy(b.bottom) }))
            // The dimmed background covers everything.
            .filter((b) => b.right - b.left < window.innerWidth - 1 || b.bottom - b.top < window.innerHeight - 1);
        }, [key, minDepth] as const);
        expect(boxes.length).toBeGreaterThanOrEqual(3);
        for (const b of boxes) {
          expect(b.left).toBeGreaterThanOrEqual(0);
          expect(b.top).toBeGreaterThanOrEqual(0);
          expect(b.right).toBeLessThanOrEqual(viewport.width);
          expect(b.bottom).toBeLessThanOrEqual(viewport.height);
        }
      });
    }
  });
}
