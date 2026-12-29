/**
 * How heavy the built game is: how long it takes to open, and what a busy frame costs.
 *   npm run build && npm run speed
 * This machine may well draw in software, so only compare its times with each other, on the same machine with nothing else running.
 * Draw calls, triangles and late shaders are the same anywhere. A late shader is one built mid-run, which shows as a stutter.
 */
import { createRequire } from 'node:module';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const outDir = process.argv[2];
const server = await preview({ preview: { port: 0 }, logLevel: 'silent', ...(outDir && { build: { outDir } }) });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

for (const [place, detail] of [['brae', '2'], ['brae', '1'], ['brae', '0'], ['corrie', '2'], ['strand', '2']]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.addInitScript(({ place, detail }) => {
    // A fresh profile otherwise locks Corrie and Strand and silently selects Brae.
    localStorage.setItem('brae.settings', JSON.stringify({ detail, open: true }));
    localStorage.setItem('brae.choice', JSON.stringify({ place, breed: 'classic' }));
    let n = 7;
    window.resetSpeedSeed = () => { n = 7; };
    Math.random = () => { n = (n * 48271) % 2147483647; return n / 2147483647; };
  }, { place, detail });
  await page.goto(`${server.resolvedUrls.local[0]}#test`);
  await page.waitForFunction(() => window.brae?.view.renderer.info.render.frame > 20, null, { timeout: 60000 });
  const ready = await page.evaluate(() => performance.now());
  // Time for the title to draw, and for the boss's shaders to be built behind it.
  await page.waitForTimeout(3500);
  const seen = await page.evaluate((where) => {
    window.requestAnimationFrame = () => 1;
    const { view } = brae;
    const { renderer } = view;
    const { info } = renderer;
    const gl = renderer.getContext();
    const dot = new Uint8Array(4);
    brae.choose({ place: where, breed: 'classic' });
    // The title consumes a different number of random values at different frame rates.
    window.resetSpeedSeed();
    const now = Date.now;
    Date.now = () => 0;
    try { brae.run(); } finally { Date.now = now; }
    const { sim } = brae;
    if (sim.place.id !== where) throw new Error(`Expected ${where}, got ${sim.place.id}`);
    // Reading a dot back makes it wait until the frame is really finished.
    const frame = () => { view.draw(sim, 0.5, 1 / 60, 'play'); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot); };
    const to = (t) => { sim.maxHp = sim.hp = 1e6; brae.skip(t, 'sunwise'); };
    to(228);
    for (let i = 0; i < 3; i++) frame();
    const times = [];
    for (let i = 0; i < 9; i++) { const a = performance.now(); frame(); times.push(performance.now() - a); }
    info.autoReset = false;
    info.reset();
    frame();
    const { calls, triangles } = info.render;
    info.autoReset = true;
    const lit = () => info.programs.filter((p) => !p.cacheKey.startsWith('depth'));
    const before = new Set(lit());
    to(302);
    frame();
    return { frame: times.sort((a, b) => a - b)[4], calls, triangles, late: lit().filter((p) => !before.has(p)).length, paint: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0 };
  }, place);
  console.log(`${place.padEnd(6)} detail ${detail}: first paint ${(seen.paint / 1000).toFixed(2)}s, moving ${(ready / 1000).toFixed(2)}s, frame ${seen.frame.toFixed(0)}ms, ${seen.calls} draw calls, ${(seen.triangles / 1000).toFixed(0)}k triangles, ${seen.late} late shaders`);
  await page.close();
  if (seen.late) process.exitCode = 1;
}
await browser.close();
await server.close();
