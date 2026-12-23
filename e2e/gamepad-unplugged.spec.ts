import { expect, test } from './fixtures';
import { CURRENT_SAVE_VERSION } from '../src/core/SaveManager';

type Game = {
  sys: { isActive(): boolean };
  timeManager: { has(k: string): boolean };
  player: { body: { velocity: { x: number } } };
};
type Win = {
  __pads: Array<number | null>;
  game?: { scene: { scenes: Array<{ sys: { isActive(): boolean; settings: { key: string } }; scene: { start(k: string, d?: object): void } }>; getScene(k: string): Game } };
};

/** The haggis must stop when its gamepad goes, and follow a gamepad in any slot. */
test('an unplugged gamepad lets go of the stick', async ({ page }) => {
  await page.addInitScript((ver) => {
    localStorage.setItem('whs_meta_save', JSON.stringify({ saveVersion: ver, hasCompletedTutorial: true }));
    const w = window as unknown as Win;
    // Per slot: the stick's x, or null with nothing plugged in.
    w.__pads = [null, null, null, null];
    navigator.getGamepads = () => w.__pads.map((x, index) => (x === null ? null : {
      id: 'test pad', index, connected: true, mapping: 'standard', timestamp: performance.now(),
      axes: [x, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    } as unknown as Gamepad));
  }, CURRENT_SAVE_VERSION);
  await page.goto('./');
  await page.waitForFunction(() => (window as unknown as Win).game?.scene.scenes
    .some((s) => s.sys.isActive() && s.sys.settings.key !== 'Boot'), undefined, { timeout: 60_000 });
  await page.evaluate(() => {
    (window as unknown as Win).game!.scene.scenes.find((s) => s.sys.isActive())!.scene.start('Game', { seed: 777 });
  });
  await page.waitForFunction(() => {
    const g = (window as unknown as Win).game!.scene.getScene('Game');
    return g.sys.isActive() && !!g.player && !g.timeManager.has('COUNTDOWN');
  }, undefined, { timeout: 60_000 });

  const setPad = (slot: number, x: number | null) => page.evaluate(([s, v]) => {
    const w = window as unknown as Win;
    const was = w.__pads[s!];
    w.__pads[s!] = v!;
    if ((was === null) === (v === null)) return;
    const event = new Event(v === null ? 'gamepaddisconnected' : 'gamepadconnected');
    window.dispatchEvent(Object.assign(event, { gamepad: { index: s, id: 'test pad' } }));
  }, [slot, x] as const);
  const direction = () => page.evaluate(() =>
    Math.sign(Math.round((window as unknown as Win).game!.scene.getScene('Game').player.body.velocity.x)));

  await setPad(0, 1);
  await expect.poll(direction).toBe(1);
  await setPad(0, null);
  await expect.poll(direction).toBe(0);
  await setPad(1, -1);
  await expect.poll(direction).toBe(-1);
});
