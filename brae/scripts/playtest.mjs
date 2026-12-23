/**
 * Plays the built game in a real browser with real keys and touches, and fails if any of it breaks.
 *   npm run build && npm run playtest            both screens
 *   node scripts/playtest.mjs desktop shots/     one screen, and keep the pictures
 * Needs Playwright (the repo root has it). CHROMIUM=/path/to/chrome picks a browser yourself.
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const only = process.argv[2];
const dir = process.argv[3];
if (dir) mkdirSync(dir, { recursive: true });

const server = await preview({ preview: { port: 0 }, logLevel: 'silent' });
const url = `${server.resolvedUrls.local[0]}#test`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = 0;

async function play(name, options) {
  const page = await (await browser.newContext(options)).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${m.text()} ${m.location().url}`));
  // Software drawing is slow, so ask for the lightest picture.
  await page.addInitScript(() => localStorage.setItem('brae.settings', JSON.stringify({ detail: '0', sound: 0.5, music: 0.5 })));
  await page.goto(url);
  const check = (what, ok) => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${what}`);
    if (!ok) failed++;
  };
  const get = (f) => page.evaluate(f);
  const until = (f, ms = 20000) => page.waitForFunction(f, null, { timeout: ms }).then(() => true, () => false);
  const shot = async (n) => dir && page.screenshot({ path: `${dir}/${name}-${n}.png` });

  // Nobody is looking unless pictures were asked for.
  if (!dir) await page.evaluate(() => brae.view.renderer.setPixelRatio(0.25));
  await page.click('.title .btn');
  check('Run starts a run', await until(() => brae.state === 'play' && brae.sim.time > 0.2));

  // Go once round the first hill, steering only with what a player has.
  const steer = options.hasTouch ? await thumb(page) : await keys(page);
  await page.evaluate(() => { brae.sim.hp = brae.sim.maxHp = 400; });
  const t0 = Date.now();
  while (Date.now() - t0 < 60000 && (await get(() => brae.sim.stats.laps)) === 0) {
    const s = await get(() => ({ state: brae.state, x: brae.sim.x, z: brae.sim.z }));
    if (s.state === 'offer') {
      await steer(0, 0);
      await page.waitForTimeout(450);
      if (options.hasTouch) await page.tap('.card');
      else await page.keyboard.press('Digit2');
      await until(() => brae.state !== 'offer');
      continue;
    }
    const dx = s.x;
    const dz = s.z + 14;
    const d = Math.hypot(dx, dz);
    const pull = Math.max(-1, Math.min(1, (10.5 - d) * 0.35));
    await steer(d > 15 ? -dx / d : -dz / d + (dx / d) * pull, d > 15 ? -dz / d : dx / d + (dz / d) * pull);
    await page.waitForTimeout(40);
  }
  await steer(0, 0);
  check('one lap by hand lights the cairn', await get(() => brae.sim.lit[0]));
  await shot('lap');

  // The new cairn's oats are still flying in, and each level they buy stops play for a card.
  await page.evaluate(() => { brae.sim.oatsOut.length = 0; });
  while (!(await get(() => brae.state === 'play' && !brae.sim.offer))) { await page.waitForTimeout(450); await page.click('.card'); }
  if (options.hasTouch) await page.tap('.leap');
  else await page.keyboard.press('Space');
  check('leap leaves the ground', await until(() => brae.sim.airborne || brae.sim.leapWait > 0, 5000));

  await page.click('.round');
  check('pause stops the clock', await until(() => brae.state === 'paused'));
  const at = await get(() => brae.sim.time);
  await page.waitForTimeout(400);
  check('and it stays stopped', at === (await get(() => brae.sim.time)));
  await shot('paused');
  await page.click('text=Carry on');

  await page.evaluate(() => { brae.sim.oats += 60; });
  check('levelling up offers cards', await until(() => brae.state === 'offer'));
  await page.waitForTimeout(450);
  await shot('cards');
  const fits = await get(() => [...document.querySelectorAll('.card')].every((c) => {
    const r = c.getBoundingClientRect();
    return r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && c.scrollHeight <= c.clientHeight + 1;
  }));
  check('every card fits on the screen', fits);
  while (await get(() => brae.state === 'offer')) { await page.click('.card'); await page.waitForTimeout(450); }

  // Lose, go again, and make sure the second run is a real one.
  await page.evaluate(() => { brae.sim.grace = 0; brae.sim.hurt(1e9); });
  check('losing shows the end', await until(() => brae.state === 'over'));
  await page.waitForTimeout(450);
  await shot('lost');
  await page.click('text=Again');
  check('Again starts clean', await until(() => brae.state === 'play' && brae.sim.time > 0.3 && brae.sim.level === 1 && brae.sim.stats.laps === 0));

  await page.evaluate(() => { brae.sim.time = 239.9; brae.sim.hp = brae.sim.maxHp = 1e6; });
  check('the bus arrives', await until(() => brae.sim.bus !== null));
  check('and charges', await until(() => brae.sim.bus.charges > 0 || brae.state === 'offer', 25000));
  await shot('bus');
  while (await get(() => brae.state === 'offer')) { await page.waitForTimeout(450); await page.click('.card'); }
  await page.evaluate(() => brae.sim.hitBus(1e9, 'test'));
  check('beating it shows the win', await until(() => brae.state === 'over'));
  await page.waitForTimeout(450);
  await shot('won');
  await page.click('text=Title');
  check('and back to the title', await until(() => brae.state === 'title'));
  check('no errors', errors.length === 0);
  for (const e of errors) console.log(e);
}

async function keys(page) {
  const down = new Set();
  return async (x, z) => {
    const want = new Set();
    if (x > 0.35) want.add('KeyD');
    if (x < -0.35) want.add('KeyA');
    if (z > 0.35) want.add('KeyS');
    if (z < -0.35) want.add('KeyW');
    for (const k of down) if (!want.has(k)) { await page.keyboard.up(k); down.delete(k); }
    for (const k of want) if (!down.has(k)) { await page.keyboard.down(k); down.add(k); }
  };
}
async function thumb(page) {
  const cdp = await page.context().newCDPSession(page);
  let on = false;
  const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  return async (x, z) => {
    if (x === 0 && z === 0) {
      if (on) await send('touchEnd', []);
      on = false;
      return;
    }
    if (!on) await send('touchStart', [{ x: 120, y: 560 }]);
    on = true;
    await send('touchMove', [{ x: 120 + x * 50, y: 560 + z * 50 }]);
  };
}

const runs = [];
if (only !== 'phone') runs.push(play('desktop', { viewport: { width: 1000, height: 600 } }));
if (only !== 'desktop') runs.push(play('phone', { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }));
await Promise.all(runs);
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
