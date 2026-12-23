import { test, expect } from './fixtures';

// Blocks at fixed places ran into each other on every desktop size, because the number of lines depends on the run.
test.skip(({ browserName }) => browserName !== 'chromium', 'headless WebGL is not steady on the others');

interface Part { type: string; visible: boolean; alpha: number; text: string; scrollFactorY: number; getBounds(): { left: number; right: number; top: number; bottom: number } }
interface Run {
  sys: { isActive(): boolean };
  player?: { takeDamage(): boolean };
  timeManager?: { isGameplayPaused(): boolean };
  children: { list: Part[] };
  runLifecycle: { handleVictory(): void; handleDeath(): void };
}
type Win = Window & {
  game?: { scene: { getScene(key: string): Run; start(key: string, data?: object): void; stop(key: string): void } };
};

for (const [width, height] of [[960, 600], [1280, 720], [1920, 950]] as const) {
  for (const end of ['handleVictory', 'handleDeath'] as const) {
    test(`no line lies on another at ${width} x ${height} after ${end === 'handleVictory' ? 'a win' : 'a death'}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(() => {
        localStorage.setItem('whs_meta_save', JSON.stringify({ saveVersion: 12, hasCompletedTutorial: true, hasSeenDriftTutorial: true }));
      });
      await page.goto('./');
      await page.waitForFunction(() => (window as Win).game?.scene.getScene('MainMenu')?.sys.isActive(), null, { timeout: 30_000 });
      await page.evaluate(() => {
        const { scene } = (window as Win).game!;
        scene.stop('MainMenu');
        scene.start('Game', { seed: 12345 });
      });
      await page.waitForFunction(() => {
        const run = (window as Win).game!.scene.getScene('Game');
        return run.sys.isActive() && !!run.player && run.timeManager?.isGameplayPaused() === false;
      }, null, { timeout: 30_000 });
      await page.evaluate((how) => {
        const run = (window as Win).game!.scene.getScene('Game');
        run.player!.takeDamage = () => false;
        run.runLifecycle[how]();
      }, end);
      await page.waitForFunction(() => (window as Win).game!.scene.getScene('GameOver')?.sys.isActive(), null, { timeout: 10_000 });
      await page.waitForTimeout(2500);
      const { lines, overlaps } = await page.evaluate(() => {
        // What is pinned to the screen is the button bar. The page slides under it, so it is left out.
        const texts = (window as Win).game!.scene.getScene('GameOver').children.list
          .filter((o) => o.type === 'Text' && o.visible && o.alpha > 0.3 && o.text.trim() !== '' && o.scrollFactorY === 1)
          .map((o) => ({ text: o.text.slice(0, 30), box: o.getBounds() }));
        const found: string[] = [];
        texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => {
          const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
          const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
          if (across > 4 && down > 4) found.push(`${a.text} / ${b.text}: ${Math.round(down)} px`);
        }));
        return { lines: texts.length, overlaps: found };
      });
      expect(lines).toBeGreaterThan(15);
      expect(overlaps).toEqual([]);
    });
  }
}
