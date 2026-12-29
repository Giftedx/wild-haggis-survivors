/**
 * Watches the built game play itself, frame by frame, and looks for flashing.
 *   npm run build && npm run flashes                     every moor, with "Reduce flashing" on
 *   node scripts/flashes.mjs corrie 225 12 full          one moor, from 225s, for 12s, with it off
 * The rule is WCAG's general flash: more than three light-dark-light swings in a second, each of a tenth of full
 * brightness or more, over a quarter of any patch 341 by 256 pixels on a
 * 1024 by 768 screen. Drawn at half that size here, which keeps the proportions. This is a check for us, not a certificate.
 */
import { createRequire } from 'node:module';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const [, , place, from = '228', secs = '10', full] = process.argv;
const FPS = 30;
const W = 64;
const H = 48;

const server = await preview({ preview: { port: 0 }, logLevel: 'silent' });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function watch(where) {
  const page = await browser.newPage({ viewport: { width: 512, height: 384 } });
  await page.addInitScript(({ calm, step, keep }) => {
    if (keep) window.keep = [];
    localStorage.setItem('brae.settings', JSON.stringify({ detail: '1', sound: 0, music: 0, open: true, calm }));
    // Frames come when asked for, a thirtieth of a second apart by the game's own clock.
    let now = 0;
    // The same run and the same sparks every time.
    let n = 7;
    Math.random = () => { n = (n * 48271) % 2147483647; return n / 2147483647; };
    Date.now = () => 1.7e12;
    let next = null;
    performance.now = () => now;
    window.requestAnimationFrame = (f) => { next = f; return 1; };
    window.tickOnce = () => { now += step; const f = next; next = null; f?.(now); };
  }, { calm: full !== 'full', step: 1000 / FPS, keep: !!process.env.KEEP });
  await page.goto(`${server.resolvedUrls.local[0]}#test`);
  // Loading waits for a frame too, so hand it one.
  await page.waitForFunction(() => { if (!window.brae) window.tickOnce(); return !!window.brae; }, null, { polling: 100, timeout: 60000 });
  const seen = await page.evaluate(async ({ where, from, frames, W, H }) => {
    brae.choose({ place: where, breed: 'classic' });
    brae.run();
    brae.sim.hp = brae.sim.maxHp = 1e6;
    brae.skip(from, 'sunwise');
    brae.autopilot = 'sunwise';
    brae.view.renderer.setPixelRatio(0.5);
    const began = new Date().getTime();
    const small = Object.assign(document.createElement('canvas'), { width: W, height: H });
    const c = small.getContext('2d', { willReadFrequently: true });
    const lin = Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
    const out = [];
    const what = [];
    const tick = async () => {
      window.tickOnce();
      while (!brae.pictureReady()) await new Promise((r) => setTimeout(r, 0));
    };
    for (let i = 0; i < frames; i++) {
      brae.sim.hp = brae.sim.maxHp;
      await tick();
      if (brae.state === 'offer') { for (let j = 0; j < 14; j++) await tick(); document.querySelector('.card').click(); }
      if (brae.state !== 'play') break;
      c.drawImage(document.querySelector('#moor'), 0, 0, W, H);
      const d = c.getImageData(0, 0, W, H).data;
      out.push(Array.from({ length: W * H }, (_, k) => +(0.2126 * lin[d[k * 4]] + 0.7152 * lin[d[k * 4 + 1]] + 0.0722 * lin[d[k * 4 + 2]]).toFixed(3)));
      what.push(brae.sim.time);
      if (window.keep) window.keep.push(document.querySelector('#moor').toDataURL('image/jpeg'));
      if (i % 10 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    return { out, what, took: new Date().getTime() - began };
  }, { where, from: +from, frames: +secs * FPS, W, H });
  if (process.env.KEEP) { const { writeFileSync } = await import('node:fs'); (await page.evaluate(() => window.keep)).forEach((u, i) => writeFileSync(`${process.env.KEEP}/${where}-${String(i).padStart(3, '0')}.jpg`, Buffer.from(u.split(',')[1], 'base64'))); }
  await page.close();

  // For each frame, which cells have just turned brighter (1) or darker (-1) after moving by a tenth or more.
  const turns = seen.out.map(() => new Int8Array(W * H));
  for (let k = 0; k < W * H; k++) {
    let far = seen.out[0][k];
    let dir = 0;
    seen.out.forEach((f, i) => {
      const v = f[k];
      if (dir * (v - far) > 0) far = v;
      else if (Math.abs(v - far) >= 0.1 && Math.min(v, far) < 0.8) {
        dir = turns[i][k] = Math.sign(v - far);
        far = v;
      }
    });
  }
  // A patch swings when a quarter more of it turns one way than the other within a tenth of a second. Things merely moving
  // past turn some cells up while others go down, all at different times, and never add up to a swing.
  let worst = { swings: 0, t: 0 };
  let most = 0;
  for (let y = 0; y + 16 <= H; y += 4) for (let x = 0; x + 21 <= W; x += 3) {
    const at = [];
    let last = 0;
    for (let i = 0; i < turns.length; i++) {
      let net = 0;
      for (let v = 0; v < 16; v++) for (let u = 0; u < 21; u++) {
        const k = (y + v) * W + x + u;
        net += turns[i][k] + (turns[i - 1]?.[k] ?? 0) + (turns[i - 2]?.[k] ?? 0);
      }
      most = Math.max(most, Math.abs(net) / 336);
      if (Math.abs(net) / 336 >= 0.25 && Math.sign(net) !== last) { at.push(i); last = Math.sign(net); }
    }
    for (const i of at) {
      const swings = at.filter((n) => n >= i && n < i + FPS).length;
      if (swings > worst.swings) worst = { swings, t: seen.what[i] };
    }
  }
  // Three flashes are six swings.
  const ok = worst.swings <= 6 && seen.out.length >= FPS;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${where}: at most ${worst.swings} swings in a second (limit 6)${worst.swings ? ` at ${worst.t.toFixed(0)}s` : ''}; most of a patch to turn at once ${(most * 100).toFixed(0)}% (25% makes a swing); watched ${(seen.out.length / FPS).toFixed(0)}s, took ${(seen.took / 1000).toFixed(0)}s`);
  return ok;
}
const results = await Promise.all((place ? [place] : ['brae', 'corrie', 'strand']).map(watch));
await browser.close();
await server.close();
process.exit(results.every(Boolean) ? 0 : 1);
