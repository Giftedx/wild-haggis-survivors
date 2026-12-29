import { expect, test } from './fixtures';

type Img = { setOrigin(x: number, y?: number): Img; setScrollFactor(x: number): Img; setDepth(d: number): Img; setDisplaySize(w: number, h: number): Img };
type Win = {
  FORCE_CANVAS?: boolean;
  FORCE_WEBGL?: boolean;
  __lose?: { loseContext(): void; restoreContext(): void };
  game?: {
    renderer: { type: number; gl: WebGLRenderingContext; snapshotPixel(x: number, y: number, cb: (c: { red: number }) => void): void };
    scene: { scenes: Array<{ sys: { isActive(): boolean; settings: { key: string } }; add: { rectangle(x: number, y: number, w: number, h: number, c: number): Img; image(x: number, y: number, k: string): Img } }> };
  };
};

/** A phone drops the WebGL context when you switch apps. The haggis must be there when you come back. */
test('the haggis is still drawn after the WebGL context is lost', async ({ page }) => {
  // Exercise recovery even on SwiftShader, where ordinary startup uses Canvas.
  await page.addInitScript(() => {
    const w = window as unknown as Win;
    w.FORCE_CANVAS = false;
    const gl = document.createElement('canvas').getContext('webgl');
    w.FORCE_WEBGL = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  });
  await page.goto('./');
  await page.waitForFunction(() => (window as unknown as Win).game?.scene.scenes
    .some((s) => s.sys.isActive() && s.sys.settings.key !== 'Boot'), undefined, { timeout: 60_000 });
  test.skip(await page.evaluate(() => (window as unknown as Win).game!.renderer.type !== 2), 'no WebGL here');

  await page.evaluate(() => {
    const s = (window as unknown as Win).game!.scene.scenes.find((x) => x.sys.isActive())!;
    s.add.rectangle(0, 0, 200, 200, 0x0000ff).setOrigin(0).setScrollFactor(0).setDepth(1e6);
    s.add.image(0, 0, 'haggis_classic').setOrigin(0).setScrollFactor(0).setDepth(1e6 + 1).setDisplaySize(200, 200);
  });
  // The belly is brown. Without the haggis, only the blue behind it shows.
  const red = () => page.evaluate(() => new Promise<number>((done) => {
    (window as unknown as Win).game!.renderer.snapshotPixel(100, 100, (c) => done(c.red));
  }));
  expect(await red()).toBeGreaterThan(40);

  await page.evaluate(() => {
    const w = window as unknown as Win;
    w.__lose = w.game!.renderer.gl.getExtension('WEBGL_lose_context')!;
    w.__lose.loseContext();
  });
  await page.waitForTimeout(500);
  await page.evaluate(() => (window as unknown as Win).__lose!.restoreContext());
  await page.waitForTimeout(500);
  expect(await red()).toBeGreaterThan(40);
});
