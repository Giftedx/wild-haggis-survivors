/**
 * Plays the built game with real keys, a mouse and a made-up gamepad, and does the awkward things people do with them:
 * holding a key too long, using both mouse buttons, losing the graphics card half way. Run `npm run build` first.
 *   npm run hands [word from the names of some checks, or 1/3 for the first third of them]
 * Set WILD_GPU=hardware to check the installed Chrome driver instead of SwiftShader.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
if (!existsSync(join(DIST, 'index.html'))) { console.error('Nothing built. Run npm run build first.'); process.exit(1); }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
let extra = {};
/** What the site has no more, as after a newer version has gone up. */
let gone = null;
const server = createServer((q, s) => {
  const file = join(DIST, new URL(q.url, 'http://x').pathname.replace(/^\/(wild\/)?/, '') || 'index.html');
  if (gone?.test(file) || !existsSync(file) || statSync(file).isDirectory()) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', ...extra });
  s.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, r));
const url = `http://localhost:${server.address().port}/wild/#test`;
const hardware = process.env.WILD_GPU === 'hardware';
const browser = await chromium.launch(hardware
  ? { channel: 'chrome', args: ['--enable-gpu', '--disable-software-rasterizer'] }
  : { executablePath: process.env.CHROMIUM, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

let failed = 0;
const only = process.argv[2];
const [part, parts] = /^\d+\/\d+$/.test(only) ? only.split('/').map(Number) : [];
let nth = 0;
/** One thing to try, in a clean browser. `f` gives back true if it went as it should. */
async function check(what, f, { headers = {}, saved = {}, before = null, title = '.title', size = [640, 400], hash = '' } = {}) {
  if (parts ? nth++ % parts !== part - 1 : only && !what.includes(only)) return;
  extra = headers;
  gone = null;
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] } });
  context.setDefaultTimeout(20000);
  // The initial about:blank document has no access to localStorage.
  // Seed the game on navigation, after the blank page has been created.
  const page = await context.newPage();
  await page.addInitScript((saved) => {
    localStorage.setItem('brae.settings', JSON.stringify({ detail: '0', sound: 0, music: 0, ...saved.settings }));
    if (saved.deeds) localStorage.setItem('brae.deeds', JSON.stringify(saved.deeds));
  }, saved);
  if (before) await page.addInitScript(before);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'warning' && /GPU stall due to ReadPixels|discarded the shadow copy|THREE\.WebGLProgram:[\s\S]*warning/i.test(m.text())) errors.push(m.text());
  });
  let ok = false;
  try {
    await page.goto(url + hash);
    await page.waitForSelector(title, { state: 'attached' });
    if (title === '.title') await page.waitForFunction(() => window.brae && document.querySelector('#moor.on'));
    await page.waitForTimeout(500);
    ok = await f(page);
  } catch (e) {
    errors.push(e.message.split('\n')[0], e.stack?.split('\n').find((line) => line.includes('hands.mjs:')) ?? '');
    const detail = await page.evaluate(() => {
      if (!window.brae) return 'game not ready';
      const { state, sim } = brae;
      return JSON.stringify({ state, time: sim.time, hp: sim.hp, over: sim.over, offer: !!sim.offer, piece: sim.piece });
    }).catch(() => 'page closed');
    errors.push(detail);
  }
  if (errors.length) ok = false;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  for (const e of new Set(errors)) console.log(`     ${e}`);
  await context.close();
}
const state = (page) => page.evaluate(() => brae.state);
const run = async (page) => { await page.evaluate(() => brae.run()); await page.waitForTimeout(300); };
/** Counts leaps from now on, as the game itself sees them. */
const countLeaps = (page) => page.evaluate(() => {
  window.leaps = 0;
  const { sim } = brae;
  const push = sim.events.push;
  sim.events.push = function (...e) { for (const x of e) if (x.t === 'leap') window.leaps++; return push.apply(this, e); };
});
const leaps = (page) => page.evaluate(() => window.leaps);
/** The game reads a gamepad once a picture, and without a graphics card one can take a third of a second. */
const twoPictures = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
// Run first. Chromium only reports the first few stalls in each browser process.
await check('the moor appears without a synchronous frame readback', async (page) => {
  await twoPictures(page);
  if (hardware) {
    const driver = await page.evaluate(() => {
      const gl = brae.view.renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    });
    if (!driver || /SwiftShader|llvmpipe|softpipe|software|Microsoft Basic Render|WARP/i.test(driver)) throw new Error(`Expected hardware WebGL, got ${driver}`);
    console.log('WebGL renderer:', driver);
  }
  return page.evaluate(() => {
    const canvas = document.querySelector('#moor');
    const gl = brae.view.renderer.getContext();
    if (gl.canvas === canvas) return !gl.isContextLost() && canvas.classList.contains('on');
    const ctx = canvas.getContext('2d');
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    // A detached renderer must actually deliver a picture to the player.
    return canvas.classList.contains('on') && canvas.width === gl.drawingBufferWidth &&
      canvas.height === gl.drawingBufferHeight && pixels.some((v, i) => i % 4 === 0 && Math.abs(v - pixels[0]) > 30);
  });
});
await check('automatic detail starts within the software budget on a desktop', async (page) => {
  await page.waitForSelector('#moor.on');
  return page.evaluate(() => {
    const gl = brae.view.renderer.getContext();
    const driver = gl.getExtension('WEBGL_debug_renderer_info');
    if (!driver || !/SwiftShader/i.test(gl.getParameter(driver.UNMASKED_RENDERER_WEBGL))) return gl.canvas === document.querySelector('#moor');
    const pixels = gl.drawingBufferWidth * gl.drawingBufferHeight;
    return brae.view.detail === 0 && pixels > 0 && pixels <= 230400;
  });
}, { saved: { settings: { detail: 'auto' } }, size: [1920, 1080] });
await check('speech stays clear of the map in landscape', async (page) => {
  await run(page);
  return page.evaluate(() => {
    const { sim, view } = brae;
    sim.time = sim.bossAt;
    brae.steps(1, 'sunwise', []);
    const map = document.querySelector('.map').getBoundingClientRect();
    const x = map.left - 12;
    view.where = () => ({ x, y: map.bottom });
    brae.hud();
    const speech = document.querySelector('.bubble.on');
    if (!speech || !speech.textContent) throw new Error('Missing speech by the map: ' + document.querySelector('.bubble')?.textContent);
    if (speech.getBoundingClientRect().right > map.left - 5) throw new Error(`Speech ends at ${speech.getBoundingClientRect().right}, map starts at ${map.left}`);
    // Away from the corner the bubble should still follow the speaker.
    view.where = () => ({ x: 450, y: 180 });
    brae.hud();
    const r = speech.getBoundingClientRect();
    return speech.classList.contains('on') && Math.abs(r.left + r.width / 2 - 450) < 1;
  });
}, { size: [844, 390] });
/** A gamepad that isn't there. `pad.buttons[0].pressed = true` presses A. */
const plugIn = (page) => page.evaluate(() => {
  window.pad = { index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  navigator.getGamepads = () => [window.pad, null, null, null];
});
const button = (page, i, on) => page.evaluate(([i, on]) => { window.pad.buttons[i].pressed = on; }, [i, on]);

for (const key of ['p', 'Escape']) {
  await check(`holding ${key} down pauses, and stays paused`, async (page) => {
    await run(page);
    const seen = [];
    for (let i = 0; i < 6; i++) { await page.keyboard.down(key); seen.push(await state(page)); }
    await page.keyboard.up(key);
    return seen.every((s) => s === 'paused');
  });
}
await check('letting go of Space after the cards come up does not take one', async (page) => {
  await run(page);
  await page.keyboard.down('Space');
  await page.evaluate(() => { brae.sim.oats = 50; });
  await page.waitForFunction(() => brae.state === 'offer');
  for (let i = 0; i < 12; i++) { await page.waitForTimeout(50); await page.keyboard.down('Space'); }
  await page.keyboard.up('Space');
  await page.waitForTimeout(100);
  // There is another lot behind these, so the level is what tells if one went.
  if (await page.evaluate(() => brae.state !== 'offer' || brae.sim.level > 2)) return false;
  // Pressed on purpose, it does.
  await page.keyboard.press('Space');
  await page.waitForTimeout(100);
  return await state(page) !== 'offer' || await page.evaluate(() => brae.sim.level > 2);
});
await check('an arrow held down since before the cards came up leaves them be', async (page) => {
  await run(page);
  await page.keyboard.down('ArrowRight');
  await page.evaluate(() => { brae.sim.oats = 7; });
  await page.waitForFunction(() => brae.state === 'offer');
  const on = () => page.evaluate(() => [...document.querySelectorAll('.card')].indexOf(document.activeElement));
  const seen = [];
  for (let i = 0; i < 4; i++) { await page.keyboard.down('ArrowRight'); seen.push(await on()); }
  await page.keyboard.up('ArrowRight');
  // Pressed on purpose, it moves along one.
  await page.keyboard.press('ArrowRight');
  return seen.every((n) => n === 0) && await on() === 1;
});
await check('one long press of 1 takes one card, though there are two lots to pick from', async (page) => {
  await run(page);
  await page.evaluate(() => { brae.sim.oats = 30; });
  await page.waitForFunction(() => brae.state === 'offer');
  await page.waitForTimeout(450);
  for (let i = 0; i < 16; i++) { await page.keyboard.down('1'); await page.waitForTimeout(40); }
  await page.keyboard.up('1');
  return page.evaluate(() => brae.state === 'offer' && brae.sim.level === 3);
});
await check('lifting a finger leaves a held leap key alone', async (page) => {
  await run(page);
  await page.keyboard.down('Space');
  await page.waitForFunction(() => brae.sim.leapHeld);
  await page.evaluate(() => dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', pointerId: 8 })));
  await page.waitForTimeout(200);
  await twoPictures(page);
  const held = await page.evaluate(() => brae.sim.leapHeld);
  await page.keyboard.up('Space');
  await page.waitForFunction(() => !brae.sim.leapHeld);
  return held;
});
await check('the right mouse button leaps while the left one steers', async (page) => {
  await run(page);
  await countLeaps(page);
  await page.mouse.move(500, 120);
  await page.mouse.down();
  await page.waitForTimeout(500);
  await page.mouse.down({ button: 'right' });
  await page.waitForTimeout(400);
  await page.mouse.up({ button: 'right' });
  // And the left one is steering still, once he is down again.
  await page.waitForFunction(() => window.leaps > 0 && !brae.sim.airborne && Math.hypot(brae.sim.vx, brae.sim.vz) > 3);
  await page.mouse.up();
  return (await leaps(page)) === 1;
});
await check('the left mouse button steers while the right one is down', async (page) => {
  await run(page);
  await page.mouse.move(500, 120);
  await page.mouse.down({ button: 'right' });
  await page.waitForTimeout(100);
  await page.mouse.down();
  await page.waitForFunction(() => Math.hypot(brae.sim.vx, brae.sim.vz) > 3);
  return true;
});
await check('the A that shuts the pause sheet does not leap as well', async (page) => {
  await plugIn(page);
  await run(page);
  await countLeaps(page);
  await button(page, 9, true);
  await page.waitForFunction(() => brae.state === 'paused');
  await button(page, 9, false);
  await page.waitForTimeout(500);
  await button(page, 0, true);
  await page.waitForFunction(() => brae.state === 'play');
  await page.waitForTimeout(400);
  await twoPictures(page);
  const early = await leaps(page);
  await button(page, 0, false);
  await twoPictures(page);
  // At high refresh rates two pictures can fit inside one simulation tick.
  const pressedAt = await page.evaluate(() => { window.pad.buttons[0].pressed = true; return brae.sim.time; });
  await page.waitForFunction((t) => brae.sim.time >= t + 2 / 60, pressedAt);
  return early === 0 && await leaps(page) === 1;
});
await check('a key can be changed after a click somewhere else on the sheet', async (page) => {
  await page.click('text=Settings');
  await page.click('.row >> text=Keys');
  await page.locator('button.key').nth(4).click();
  await page.locator('.sheet h2').click();
  await page.keyboard.press('k');
  return (await page.locator('button.key').nth(4).textContent()) === 'K';
});
await check('it runs where gamepads are not allowed', async (page) => {
  await run(page);
  await page.waitForFunction(() => brae.sim.time > 0.2);
  return true;
}, { headers: { 'permissions-policy': 'gamepad=()' } });
await check('left alone on the sheet for today’s run, he stays on today’s moor', async (page) => {
  // Whatever today is, start from somewhere else.
  await page.evaluate(() => { brae.today(); window.moor = brae.sim.place.id; brae.choose({ place: window.moor === 'strand' ? 'corrie' : 'strand' }); brae.today(); });
  await page.evaluate(() => { brae.sim.time = 201; });
  await page.waitForFunction(() => brae.sim.time < 100);
  return page.evaluate(() => brae.sim.place.id === window.moor);
}, { saved: { settings: { open: true } } });
await check('the sheet for today’s run, left open past midnight, gives him the new day’s', async (page) => {
  await page.click('text=Today’s run');
  const day = () => page.textContent('.today .hint');
  const was = await day();
  await page.evaluate(() => { const Was = Date; window.Date = class extends Was { constructor(...a) { if (a.length) super(...a); else super(Was.now() + 864e5); } }; });
  await page.waitForTimeout(400);
  await page.click('.today .btn');
  await page.waitForTimeout(400);
  if (await state(page) !== 'title' || await day() === was) return false;
  await page.click('.today .btn');
  await page.waitForFunction(() => brae.state === 'play');
  return true;
}, { saved: { settings: { open: true } } });
await check('Again after midnight gives him the new day’s run, not yesterday’s once more', async (page) => {
  await page.click('text=Today’s run');
  const day = () => page.textContent('.today .hint');
  const was = await day();
  await page.click('.today .btn');
  await page.waitForFunction(() => brae.state === 'play' && brae.sim.time > 0.2);
  const over = async () => {
    await page.evaluate(() => { brae.sim.grace = 0; brae.sim.hurt(1e9); });
    await page.waitForFunction(() => brae.state === 'over' && brae.settled);
    await page.click('.end >> text=Again');
  };
  await over();
  // The same day, it is straight back out.
  await page.waitForFunction(() => brae.state === 'play' && brae.sim.time > 0.2 && brae.sim.time < 60);
  await page.evaluate(() => { const Was = Date; window.Date = class extends Was { constructor(...a) { if (a.length) super(...a); else super(Was.now() + 864e5); } }; });
  await over();
  await page.waitForTimeout(400);
  if (await state(page) !== 'title' || await day() === was) return false;
  await page.click('.today .btn');
  await page.waitForFunction(() => brae.state === 'play' && brae.sim.time > 0.2);
  return true;
}, { saved: { settings: { open: true } } });
await check('two things off Gran’s list at once get a note each', async (page) => {
  await run(page);
  const note = () => page.evaluate(() => (document.querySelector('.note.on strong')?.textContent ?? ''));
  await page.evaluate(() => { brae.sim.hp = brae.sim.maxHp = 1e9; brae.sim.stats.tilt = 95; brae.sim.stats.tumbled = 30; });
  const seen = new Set();
  for (let i = 0; i < 150 && seen.size < 2; i++) { const n = await note(); if (n) seen.add(n); await page.waitForTimeout(100); await page.evaluate(() => { if (brae.state === 'offer') brae.sim.oats = 0; }); if (await state(page) === 'offer') await page.keyboard.press('1'); }
  return [...seen].some((n) => n.includes('90 seconds')) && [...seen].some((n) => n.includes('25 folk'));
});
await check('Scots is there to change to, though a newer version has gone up since the page was opened', async (page) => {
  await page.waitForFunction(() => performance.getEntriesByType('resource').some((r) => /scots/.test(r.name)), null, { timeout: 8000 }).catch(() => null);
  await page.waitForTimeout(300);
  // The worker of a newer version throws out what the older one had kept.
  gone = /scots/;
  await page.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); });
  await page.click('text=Settings');
  await page.selectOption('[name=words]', 'sco');
  await page.waitForFunction(() => document.documentElement.lang === 'sco');
  await page.keyboard.press('Escape');
  return page.waitForFunction(() => document.querySelector('.title .btn')?.textContent === 'Rin', null, { timeout: 3000 }).then(() => true, () => false);
});
// Twenty-five minutes, of which the ghost has the first twenty.
const long = Buffer.alloc(16 + 4800);
long.set([1, 0, 0, 0, 0, 1]);
long.writeUInt32BE(7, 6);
long.writeUInt16BE(25 * 60 * 20, 10);
await check('a ghost that runs out before its run does is not said to have gone down', async (page) => {
  await page.click('text=Take it on');
  await page.waitForFunction(() => brae.state === 'play' && brae.view.rival);
  const said = async (time) => {
    await page.evaluate((t) => { brae.sim.hp = brae.sim.maxHp = 1e9; brae.sim.time = t; }, time);
    for (let i = 0; i < 12; i++) { await page.waitForTimeout(100); if ((await page.textContent('.say')).includes('went down')) return true; }
    return false;
  };
  return !(await said(1210)) && await said(1501);
}, { title: '.today', hash: `&dare=${long.toString('base64url')}` });
for (const detail of ['0', '2']) {
  await check(`the picture comes back after the graphics card goes away, at detail ${detail}`, async (page) => {
    await run(page);
    await page.waitForTimeout(400);
    await page.keyboard.press('p');
    // Compare the two completed paused pictures, including the last transfer
    // from the software renderer. A fixed delay can capture a moving frame.
    const waitForStill = () => page.waitForFunction(() => brae.state === 'paused' && brae.stillReady());
    await waitForStill();
    const look = () => page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 40;
      const g = c.getContext('2d');
      brae.view.draw(brae.sim, 1, 0, 'play');
      g.drawImage(document.querySelector('#moor'), 0, 0, 64, 40);
      return [...g.getImageData(0, 0, 64, 40).data];
    });
    const before = await look();
    await page.evaluate(async () => {
      const gl = brae.view.renderer.getContext();
      const x = gl.getExtension('WEBGL_lose_context');
      const wait = (t) => new Promise((r) => gl.canvas.addEventListener(t, r, { once: true }));
      const gone = wait('webglcontextlost');
      x.loseContext();
      await gone;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP' }));
      if (brae.state !== 'paused') throw new Error('Resumed before the picture was restored');
      await new Promise((r) => setTimeout(r, 300));
      const back = wait('webglcontextrestored');
      x.restoreContext();
      await back;
    });
    await waitForStill();
    const after = await look();
    const off = before.reduce((a, v, i) => a + Math.abs(v - after[i]), 0) / before.length;
    if (off >= 2) console.log(`     off by ${off.toFixed(1)}`);
    return off < 2;
  }, { saved: { settings: { detail } } });
}

// --- odd places to be played in
/** Out for a bit, then done in, then out again. */
const whole = async (page) => {
  await run(page);
  await page.waitForTimeout(300);
  await page.evaluate(() => { brae.sim.time = 239.9; brae.sim.hp = brae.sim.maxHp = 1e6; });
  await page.waitForFunction(() => brae.sim.boss);
  await page.evaluate(() => brae.sim.hitBoss(1e9, 'test'));
  await page.waitForFunction(() => brae.state === 'over' && brae.settled);
  await page.click('.end >> text=Again');
  await page.waitForFunction(() => brae.state === 'play' && brae.sim.time > 0.2 && brae.sim.time < 60);
  await page.evaluate(() => { brae.sim.grace = 0; brae.sim.hurt(1e9); });
  await page.waitForFunction(() => brae.state === 'over' && brae.settled);
  await page.click('.end >> text=Title');
  return (await state(page)) === 'title';
};
await check('it plays with storage blocked', whole, { before: () => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } }); Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('no', 'SecurityError'); } }); } });
await check('it plays with storage full', whole, { before: () => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; } });
await check('it plays with no sound to be had', whole, { before: () => { window.AudioContext = class { constructor() { throw new DOMException('no', 'NotSupportedError'); } }; } });
for (const [i, junk] of ['null', '7', '"x"', '[]', '{}', '{"a', '[null,{"day":5}]', '{"breed":"x","place":9,"dreich":"y","day":"x","ghost":4,"time":"a","keys":7,"words":[],"detail":{},"sound":"loud"}'].entries()) {
  await check(`it shrugs off a damaged save (${i})`, async (page) => {
    // The setting for a quick picture is one of the things damaged.
    await page.evaluate(() => { brae.view.setDetail(0, 0.5); brae.run(); });
    await page.waitForFunction(() => brae.sim.time > 0.2);
    await page.evaluate(() => { brae.title(); brae.today(); [...document.querySelectorAll('.today button')][0].click(); });
    await page.waitForFunction(() => brae.state === 'play' && brae.sim.time > 0.2);
    await page.evaluate(() => { brae.sim.grace = 0; brae.sim.hurt(1e9); });
    await page.waitForFunction(() => brae.state === 'over');
    return page.evaluate(() => !/NaN|undefined|null/.test(document.querySelector('#ui').innerText));
  }, { before: `for (const k of ['settings', 'deeds', 'choice', 'pace', 'today', 'today.ghost', 'best', 'best.strand']) localStorage.setItem('brae.' + k, ${JSON.stringify(junk)});`, size: [240, 160] });
}
await check('without WebGL it says so and shows the way out', async (page) => (await page.textContent('.sorry')).includes('WebGL') && await page.locator('.sorry a').count() > 0,
  { title: '.sorry', before: () => { const was = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : was.call(this, k, ...a); }; } });
await check('leaving the window with a key down stops him, and he stays stopped', async (page) => {
  await run(page);
  await page.keyboard.down('d');
  await page.waitForTimeout(500);
  await page.evaluate(() => dispatchEvent(new Event('blur')));
  if (await state(page) !== 'paused') return false;
  await page.waitForTimeout(450);
  await page.click('text=Carry on');
  await page.waitForFunction(() => brae.state === 'play' && Math.hypot(brae.sim.vx, brae.sim.vz) < 1);
  await page.waitForTimeout(400);
  return page.evaluate(() => Math.hypot(brae.sim.vx, brae.sim.vz) < 1);
});
await check('a hidden tab pauses, and makes no noise', async (page) => {
  await run(page);
  await page.keyboard.press('Shift');
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(300);
  const [now, sound] = await page.evaluate(() => [brae.state, window.ctx?.state]);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  // The sound can take half a second to come back on a slow machine.
  const back = await page.waitForFunction(() => window.ctx.state === 'running', null, { timeout: 10_000 }).then(() => true, () => false);
  return now === 'paused' && sound === 'suspended' && back;
}, { before: () => { const Was = AudioContext; window.AudioContext = class extends Was { constructor() { super(); window.ctx = this; } }; } });
await check('the picture fits however the window is turned', async (page) => {
  await run(page);
  for (const [width, height] of [[400, 640], [900, 300], [320, 320], [640, 400]]) {
    await page.setViewportSize({ width, height });
    // It follows on the next frame, which can be a while coming on a slow machine.
    const fine = await page.waitForFunction(() => { const c = document.querySelector('#moor'); const r = c.getBoundingClientRect(); return Math.abs(r.width - innerWidth) < 1 && Math.abs(r.height - innerHeight) < 1 && Math.abs(c.width / c.height - innerWidth / innerHeight) < 0.02; }, null, { timeout: 5000 }).then(() => true, () => false);
    if (!fine) return false;
  }
  // Minimised, some browsers say there is no window at all.
  await page.evaluate(() => { for (const k of ['innerWidth', 'innerHeight']) Object.defineProperty(window, k, { value: 0, configurable: true }); dispatchEvent(new Event('resize')); });
  await page.waitForTimeout(200);
  return page.evaluate(() => Number.isFinite(brae.view.camera?.aspect ?? 1));
});
await check('losing the graphics card half way pauses, and he can carry on', async (page) => {
  await run(page);
  await page.evaluate(() => { const x = brae.view.renderer.getContext().getExtension('WEBGL_lose_context'); x.loseContext(); setTimeout(() => x.restoreContext(), 400); });
  await page.waitForFunction(() => brae.state === 'paused');
  await page.waitForTimeout(900);
  const was = await page.evaluate(() => brae.sim.time);
  await page.click('text=Carry on');
  await page.waitForFunction((was) => brae.sim.time > was, was);
  return true;
});
await check('a card taken while the graphics card is away does not set him running unseen', async (page) => {
  await run(page);
  await page.evaluate(() => { brae.sim.oats = 7; });
  await page.waitForFunction(() => brae.state === 'offer');
  await page.waitForTimeout(450);
  await page.evaluate(() => { window.gone = brae.view.renderer.getContext().getExtension('WEBGL_lose_context'); window.gone.loseContext(); });
  await page.waitForTimeout(300);
  await page.keyboard.press('1');
  await page.waitForFunction(() => brae.state !== 'offer');
  await page.waitForTimeout(300);
  const [now, was] = await page.evaluate(() => [brae.state, brae.sim.time]);
  await page.waitForTimeout(300);
  if (now !== 'paused' || await page.evaluate(() => brae.sim.time) !== was) return false;
  await page.evaluate(() => window.gone.restoreContext());
  await page.waitForTimeout(900);
  await page.click('text=Carry on');
  await page.waitForFunction((was) => brae.sim.time > was, was);
  return true;
});

await browser.close();
server.close();
process.exit(failed ? 1 : 0);
