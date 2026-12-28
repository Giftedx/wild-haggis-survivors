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

// Jumping straight to the last waves can open a level-up card before
// the next spawn. Keep picking upgrades on both sides of the reload.
async function playThroughLevelUps(page: Page): Promise<void> {
  await page.addInitScript(() => {
    (window as unknown as { AUTO_BATTLE: boolean }).AUTO_BATTLE = true;
  });
}

test('a run that stopped in the finale still has its last boss', async ({ page }) => {
  await playThroughLevelUps(page);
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
  await playThroughLevelUps(page);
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

/** Close the page and carry on with the saved run, as many times as asked. */
async function resume(page: Page, times: number): Promise<void> {
  for (let i = 0; i < times; i++) {
    await page.reload();
    await openRun(page, undefined);
  }
}

test('a slow does not stick, and the Iron Brew limit holds, over resumes', async ({ page }) => {
  await page.goto('./');
  await openRun(page, { seed: 777, forceVariantKey: 'iron_brew' });
  const state = '(g) => ({ speed: g.player.getBonuses().speed, damage: g.player.getDamageMultiplier(), hits: g.player.getIronBrewStacks() })';
  await game(page, '(g) => { g.player.addMaxHp(1e6); g.player.heal(1e6); for (let i = 0; i < 25; i++) g.player.takeDamage(1); }');
  const before = await game<{ hits: number }>(page, state);
  expect(before.hits).toBe(20);
  await game(page, '(g) => { g.player.applyNetSlow(600000); }');

  await resume(page, 2);
  await game(page, '(g) => { g.player.takeDamage(1); }');
  const after = await game<Record<string, number>>(page, state);
  for (const [k, v] of Object.entries(before)) expect(after[k], k).toBeCloseTo(v, 6);
});

test('what a run gives once does not come back after a resume', async ({ page }) => {
  await page.addInitScript(() => {
    const save = JSON.parse(localStorage.getItem('whs_meta_save')!) as Record<string, unknown>;
    if (save.fallenCairns) return;
    const cairn = { x: 900, y: 900, cause: 'enemy', variantKey: 'classic', timeSurvivedMs: 60_000, inheritedStat: 'critChance', savedAt: 1 };
    localStorage.setItem('whs_meta_save', JSON.stringify({ ...save, fallenCairns: [cairn] }));
  });
  await page.goto('./');
  await openRun(page, { seed: 777, forceVariantKey: 'classic' });
  // Late enough for every landmark. Then walk into each of them.
  await game(page, '(g) => { g.blackClootieSpawnSec = 800; g.player.addMaxHp(1e6); g.player.heal(1e6); g.spawnSystem.timeTravelToSeconds(870); }');
  const spots = '(g) => [g.standingStones, g.reliquary, g.clootieTree, g.blackClootieTree].filter((l) => l && !l.isResolved()).length';
  await expect.poll(() => game(page, spots), { timeout: 15_000 }).toBe(4);
  await game(page, `(g) => {
    const at = (x, y, tick) => { g.player.setPosition(x, y); tick(); };
    at(g.standingStones.stones[0].x, g.standingStones.stones[0].y, () => g.standingStones.tick());
    for (const l of [g.reliquary, g.clootieTree, g.blackClootieTree]) at(l.instance.x, l.instance.y, () => l.tick());
    at(900, 900, () => g.cairnOfEchoesScheduler.tick(0, 900, 900));
    g.moorMomentsState.mercyLuckGranted = true;
  }`);

  await resume(page, 1);
  await page.waitForTimeout(2500);
  expect(await game(page, `(g) => ({
    landmarks: [g.standingStones, g.reliquary, g.clootieTree, g.blackClootieTree].filter(Boolean).length,
    cairns: g.cairnOfEchoesScheduler.getTouchedThisRun().map((c) => c.savedAt),
    mercy: g.moorMomentsState.mercyLuckGranted,
  })`)).toEqual({ landmarks: 0, cairns: [1], mercy: true });
});

test('route cards that were open when the page closed are offered again', async ({ page }) => {
  await page.goto('./');
  await openRun(page, { seed: 777 });
  await game(page, '(g) => { g.player.addMaxHp(1e6); g.launchActIntermission(1); }');
  await resume(page, 1);
  const cards = '(g) => g.scene.manager.isActive("ActIntermission")';
  await expect.poll(() => game(page, cards), { timeout: 10_000 }).toBe(true);
  await page.keyboard.press('1');
  await expect.poll(() => game(page, '(g) => g.runActState.currentAct'), { timeout: 10_000 }).toBe(2);
  await resume(page, 1);
  expect(await game(page, '(g) => [g.runActState.currentAct, g.runActState.pickerHistory.length, g.scene.manager.isActive("ActIntermission")]')).toEqual([2, 1, false]);
});
