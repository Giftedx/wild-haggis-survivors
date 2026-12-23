import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { CURRENT_SAVE_VERSION } from '../src/core/SaveManager';

/**
 * A run that is resumed after the page closed must be the same run: same
 * passives, stat cards, curse, map and daily status, with the last boss still
 * to fight, or with waves still coming if the bell has rung.
 */

async function game<R>(page: Page, fn: string): Promise<R> {
  return page.evaluate(
    (src) => (new Function('g', `return (${src})(g)`))(
      (window as unknown as { game: { scene: { getScene(k: string): unknown } } }).game.scene.getScene('Game'),
    ),
    fn,
  ) as Promise<R>;
}

async function openRun(page: Page, data: object | undefined): Promise<void> {
  await page.waitForFunction(() => {
    const g = (window as unknown as { game?: { scene: { scenes: Array<{ sys: { isActive(): boolean; settings: { key: string } } }> } } }).game;
    return g?.scene.scenes.some((s) => s.sys.isActive() && s.sys.settings.key !== 'Boot');
  }, undefined, { timeout: 60_000 });
  await page.evaluate((d) => {
    const g = (window as unknown as { game: { scene: { scenes: Array<{ sys: { isActive(): boolean }; scene: { start(k: string, d?: object): void } }> } } }).game;
    g.scene.scenes.find((s) => s.sys.isActive())!.scene.start('Game', d);
  }, data);
  await page.waitForFunction(() => {
    const g = (window as unknown as { game: { scene: { getScene(k: string): { sys: { isActive(): boolean }; timeManager?: { has(k: string): boolean }; runLifecycle?: unknown } } } }).game.scene.getScene('Game');
    return g.sys.isActive() && !!g.runLifecycle && !g.timeManager?.has('COUNTDOWN');
  }, undefined, { timeout: 60_000 });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript((ver) => {
    if (localStorage.getItem('whs_meta_save')) return;
    localStorage.setItem('whs_meta_save', JSON.stringify({ saveVersion: ver, hasCompletedTutorial: true }));
  }, CURRENT_SAVE_VERSION);
});

const STATE = `(g) => ({
  passives: g.ownedPassives, damage: g.player.getDamageMultiplier(), maxHp: g.player.getMaxHp(),
  crit: g.player.getCritChance(), dashes: g.player.getMaxDashCharges(), gold: g.runModifiers.goldMult,
  curse: g.activeCurseKey, sporran: g.committedSporranIds, seed: g.runRng.seed,
})`;

test('a resumed run keeps its passives, cards, curse and map', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await openRun(page, { seed: 777, curseKey: 'empty_larder', pickedSporranIds: ['boon_silver', 'boon_coal'] });
  await game(page, `(g) => {
    for (const k of ['kilt', 'loch_water']) g.levelUpFlow.grantPassive(k);
    g.levelUpFlow.applyStatBoost('damage', 0.5);
    g.levelUpFlow.applyStatBoost('maxHp', 40);
  }`);
  const before = await game(page, STATE);
  expect(before).toMatchObject({ curse: 'empty_larder', seed: 777, passives: ['kilt', 'loch_water'] });

  await page.reload();
  await openRun(page, undefined);
  expect(errors).toEqual([]);
  expect(await game(page, STATE)).toEqual(before);
});

test('a resumed daily run is still the daily run', async ({ page }) => {
  await page.goto('./');
  await openRun(page, { seed: 555, isDaily: true, forceVariantKey: 'classic' });
  await page.reload();
  await openRun(page, undefined);
  expect(await game(page, '(g) => ({ daily: g.runIsDaily, seed: g.runRng.seed })')).toEqual({ daily: true, seed: 555 });
});

test('a run that stopped in the finale still has its last boss', async ({ page }) => {
  await page.goto('./');
  await openRun(page, { seed: 777 });
  await game(page, '(g) => { g.player.addMaxHp(1e6); g.spawnSystem.timeTravelToSeconds(898); }');
  const boss = '(g) => g.spawnSystem.pool.getChildren().some((e) => e.active && e.isBoss() && e.getEnemyKey() === "taxman")';
  await expect.poll(() => game(page, boss), { timeout: 30_000 }).toBe(true);

  await page.reload();
  await openRun(page, undefined);
  await expect.poll(() => game(page, boss), { timeout: 20_000 }).toBe(true);
});

test('waves keep coming past the bell, also after a resume', async ({ page }) => {
  await page.goto('./');
  await openRun(page, { seed: 777 });
  await game(page, '(g) => { g.player.addMaxHp(1e6); g.spawnSystem.applyResumeTime(905); g.runLifecycle.forcePostBell(); }');
  const enemies = '(g) => g.spawnSystem.pool.countActive(true)';
  await expect.poll(() => game(page, enemies), { timeout: 20_000 }).toBeGreaterThan(5);

  await page.reload();
  await openRun(page, undefined);
  expect(await game(page, '(g) => g.isPostBell()')).toBe(true);
  await expect.poll(() => game(page, enemies), { timeout: 20_000 }).toBeGreaterThan(5);
});

test('hiding the page saves the run, and a finished run is not kept', async ({ page }) => {
  await page.goto('./');
  await openRun(page, { seed: 777 });
  const hide = () => page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    const run = (JSON.parse(localStorage.getItem('whs_meta_save')!) as { activeRun: { runSeed?: number } | null }).activeRun;
    return run?.runSeed ?? null;
  });
  expect(await hide()).toBe(777);
  await game(page, '(g) => { g.timeManager.request("RUN_END", { pausePhysics: true, timeScale: 0 }); }');
  expect(await hide()).toBeNull();
});
