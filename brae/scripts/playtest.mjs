/**
 * Plays the built game in a real browser with real keys and touches, and fails if any of it breaks.
 *   npm run build && npm run playtest            every screen (desktop, phone, landscape)
 *   node scripts/playtest.mjs desktop shots/     one screen, and keep the pictures
 *   node scripts/playtest.mjs desktop '' detours one part of it: home, away, detours, shore, dares, two or scots
 * The -big screens are the same with larger text.
 * Needs Playwright (the repo root has it). CHROMIUM=/path/to/chrome picks a browser yourself.
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const only = process.argv[2];
const dir = process.argv[3];
const part = process.argv[4];
if (dir) mkdirSync(dir, { recursive: true });

const server = await preview({ preview: { port: 0 }, logLevel: 'silent' });
const url = `${server.resolvedUrls.local[0]}#test`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = 0;

/** Runs in the page. Beats the boss inside a tick, as a hit does, and not while the picture holds still: then the win would never be seen. */
const beatBoss = () => {
  const { sim } = brae;
  sim.step = function (...a) {
    Object.getPrototypeOf(this).step.apply(this, a);
    if (this.offer || this.bargain || !this.boss) return;
    delete this.step;
    this.hitBoss(1e9, 'test');
  };
};
/** A fresh page, and the few things every part of the test does with it. */
async function open(name, { big, ...options }, saved, more = '') {
  const page = await (await browser.newContext(options)).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  page.on('console', (m) => {
    if (m.type() === 'error' || (m.type() === 'warning' && m.text().includes('GPU stall due to ReadPixels'))) errors.push(`${m.text()} ${m.location().url}`);
  });
  // Software drawing is slow, so ask for the lightest picture.
  await page.addInitScript((s) => {
    for (const [k, v] of Object.entries(s)) if (localStorage.getItem(k) === null) localStorage.setItem(k, JSON.stringify(v));
  }, { 'brae.settings': { detail: '0', sound: 0.5, music: 0.5, big: !!big }, ...saved });
  await page.goto(url + more);
  await page.waitForFunction(() => window.brae && document.querySelector('#moor.on'), null, { timeout: 60000 });
  const check = (what, ok) => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${what}`);
    if (!ok) failed++;
  };
  const get = (f) => page.evaluate(f);
  const until = (f, ms = 20000) => page.waitForFunction(f, null, { timeout: ms }).then(() => true, () => false);
  const shot = async (n) => dir && page.screenshot({ path: `${dir}/${name}-${n}.png` });

  // Nobody is looking unless pictures were asked for.
  if (!dir) await page.evaluate(() => brae.view.renderer.setPixelRatio(0.25));
  // On show, inside the screen, and going to the right place.
  const bothy = () => get(() => [...document.querySelectorAll('a')].some((a) => {
    const r = a.getBoundingClientRect();
    return a.textContent === 'Back to the bothy' && a.href === `${location.origin}/` && !a.target && r.width > 0 && r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
  }));
  const finish = () => {
    check('no errors', errors.length === 0);
    for (const e of errors) console.log(e);
  };
  return { page, check, get, until, shot, bothy, finish };
}

/** The first visit: settings, a lap, losing, going again and beating the bus. */
async function home(name, options) {
  const { page, check, get, until, shot, bothy, finish } = await open(name, options);
  check('the title has a way back to the bothy', await bothy());
  await shot('title');
  await page.click('text=Settings');
  await page.click('[name=open]');
  await page.click('text=Done');
  check('the settings can open everything', await get(() => document.querySelectorAll('.title .shut').length === 0));
  await page.click('text=Settings');
  await page.click('[name=open]');
  await page.click('text=Done');
  check('and shut it again', await get(() => document.querySelectorAll('.title .shut').length === 7));
  await page.click('text=Settings');
  await page.keyboard.press('Escape');
  check('Escape closes a sheet', await until(() => !document.querySelector('.sheet'), 3000));
  // Give Up a new key and see that the game listens to it and not the old one.
  if (!options.hasTouch) {
    await page.click('text=Settings');
    await page.click('text=Keys');
    await page.click('.key >> nth=0');
    await page.keyboard.press('KeyI');
    check('a key can be changed', await get(() => document.querySelector('.key').textContent === 'I'));
    await page.click('.key >> nth=4');
    await page.keyboard.press('Space');
    await page.waitForTimeout(100);
    check('and Space can be one of them', await get(() => document.querySelectorAll('.key')[4].textContent === 'Space' && !document.querySelector('.key.on')));
    await shot('keys');
    await page.click('text=Done');
    await page.click('text=Done');
    check('the title says so', await get(() => document.querySelector('.title .keys').textContent.includes('I, A, S, D') || document.querySelector('.title .keys').textContent.includes('IASD')));
  }
  await page.click('.title .btn');
  check('Run starts a run', await until(() => brae.state === 'play' && brae.sim.time > 0.2));
  check('there is no link out during play', (await page.locator('a').count()) === 0);
  if (!options.hasTouch) {
    // A card can turn up with a key already down. He should set off again as soon as it is picked.
    await page.keyboard.down('ArrowRight');
    await page.evaluate(() => { brae.sim.oats = 999; });
    check('enough oats brings the cards', await until(() => { if (brae.state !== 'offer') return false; brae.sim.oats = 0; return true; }));
    await page.waitForTimeout(450);
    await page.keyboard.press('Digit1');
    await until(() => brae.state === 'play');
    check('a key held through the cards still counts', await until(() => brae.sim.vx > 3, 5000));
    await page.keyboard.up('ArrowRight');
  }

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
  check('the pause screen has a way back to the bothy', await bothy());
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
  check('losing shows the end', await until(() => brae.state === 'over' && brae.settled));
  check('the result has a way back to the bothy', await bothy());
  await shot('lost');
  await page.click('.sheet >> text=Again');
  check('Again starts clean', await until(() => brae.state === 'play' && brae.sim.time > 0.3 && brae.sim.level === 1 && brae.sim.stats.laps === 0));

  await page.evaluate(() => { brae.sim.time = 239.9; brae.sim.hp = brae.sim.maxHp = 1e6; });
  check('the bus arrives', await until(() => brae.sim.boss !== null));
  check('and charges', await until(() => brae.sim.boss.charges > 0 || brae.state === 'offer', 25000));
  await shot('bus');
  while (await get(() => brae.state === 'offer')) { await page.waitForTimeout(450); await page.click('.card'); }
  await page.evaluate(beatBoss);
  check('beating it shows the win', await until(() => brae.state === 'over' && brae.settled));
  await shot('won');
  await page.click('text=Title');
  check('and back to the title', await until(() => brae.state === 'title'));

  // Beating the bus opens the other moor and brings a haggis with it. Both should outlast a reload.
  await page.reload();
  check('what you win is still there after a reload', await until(() => document.querySelectorAll('.where .shut').length === 1 && document.querySelectorAll('.faces .shut').length === 4));
  finish();
}

/** A later visit, with the bus already beaten: the list, the other moor and the Cailleach. */
async function away(name, options) {
  const { page, check, get, until, shot, finish } = await open(name, options, { 'brae.deeds': ['bus'] });
  await page.click('.faces .shut');
  check('a locked haggis says how to meet it', await get(() => document.querySelector('.about').textContent.includes('To meet this one') && brae.sim.breed.id === 'classic'));
  await page.click('text=Gran’s list');
  await shot('list');
  check('Gran’s list has it ticked off', await get(() => document.querySelectorAll('.list .done').length === 1));
  await page.click('text=Right you are');
  await page.click('[aria-label="Widdershins"]');
  await page.click('text=The Cauld Corrie');
  await page.waitForTimeout(300);
  check('picks a haggis and a moor', await get(() => brae.sim.breed.id === 'widdershins' && brae.sim.place.id === 'corrie'));
  check('the title fits', await get(() => [...document.querySelectorAll('.title button, .title h1')].every((b) => {
    const r = b.getBoundingClientRect();
    return r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
  })));
  await shot('corrie-title');
  if (!dir) await page.evaluate(() => brae.view.renderer.setPixelRatio(0.25));
  await page.click('.title .btn');
  await until(() => brae.state === 'play' && brae.sim.time > 0.2);
  await page.evaluate(() => {
    const s = brae.sim;
    s.time = 239.95;
    s.hp = s.maxHp = 1e6;
    s.lit[0] = true;
  });
  check('the Cailleach arrives', await until(() => brae.sim.boss?.kind === 'cailleach'));
  await page.evaluate(() => { const { boss, hills } = brae.sim; boss.x = hills[0].x + 5; boss.z = hills[0].z; });
  // Anything he picks up on the way can stop play for a card, so keep clearing those.
  for (let i = 0; i < 80 && (await get(() => brae.sim.lit[0])); i++) {
    if (await get(() => brae.state === 'offer')) await page.click('.card');
    await page.waitForTimeout(450);
  }
  check('and puts out the cairn', await get(() => !brae.sim.lit[0]));
  await shot('cailleach');
  while (await get(() => brae.state === 'offer')) { await page.waitForTimeout(450); await page.click('.card'); }
  await page.evaluate(beatBoss);
  check('beating her opens dreich days', await until(() => brae.state === 'over' && document.querySelector('.got')?.textContent.includes('dreich')));
  await page.waitForTimeout(450);
  await shot('cailleach-won');
  check('every button on the result is in reach', await get(() => [...document.querySelectorAll('.end .btn')].every((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; })));
  const home = new URL('/', url).href;
  await page.route(home, (r) => r.fulfill({ contentType: 'text/html', body: 'the bothy' }));
  await page.click('text=Back to the bothy');
  await page.waitForURL(home, { timeout: 10000 }).catch(() => {});
  check('and it goes there in the same tab', page.url() === home && page.context().pages().length === 1);
  finish();
}

/** Today's run and the places worth a detour. */
async function detours(name, options) {
  const { page, check, get, until, shot, finish } = await open(name, options, { 'brae.deeds': ['cairn', 'great', 'stones'] });
  const fits = (what, spill = false) => page.evaluate(([s, ok]) => {
    const all = [...document.querySelectorAll(s)];
    return all.length > 0 && all.every((c) => {
      const r = c.getBoundingClientRect();
      return r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && (ok || (c.scrollWidth <= c.clientWidth + 1 && c.scrollHeight <= c.clientHeight + 1));
    });
  }, [what, spill]);
  const ready = async () => { while (await get(() => brae.state === 'offer')) { await page.waitForTimeout(450); await page.click('.card'); } };
  check('the title fits with everything on it', await fits('.title button, .title h1', true));

  // A hill's worth of trouble, then the stones.
  await page.click('.title .btn');
  await until(() => brae.state === 'play' && brae.sim.time > 0.2);
  await page.evaluate(() => {
    const s = brae.sim;
    s.hp = s.maxHp = 1e4;
    s.lit[3] = true;
    s.time = 87.9;
    s.x = s.px = s.place.stones.x + 9.2;
    s.z = s.pz = s.place.stones.z;
  });
  check('somebody comes to put a fire out', await until(() => brae.sim.warden?.hill === 3));
  await page.evaluate(() => { const { warden, hills } = brae.sim; warden.who.x = hills[3].x + 3; warden.who.z = hills[3].z; });
  await ready();
  check('and does, if you let them', await until(() => !brae.sim.lit[3] || brae.state === 'offer'));
  await ready();
  await page.evaluate(() => { const { stones, place } = brae.sim; brae.sim.x = place.stones.x + 9.2; brae.sim.z = place.stones.z; stones.near = true; stones.from = stones.last = 0; stones.turn = 7; });
  check('the stones make an offer', await until(() => document.querySelectorAll('.stones .card').length === 3));
  await page.waitForTimeout(450);
  await shot('stones');
  check('it fits on the screen', await fits('.stones .card'));
  await page.click('.stones .card');
  check('taking it goes back to the moor', await until(() => brae.sim.deal && brae.state === 'play'));

  await page.evaluate(() => { const s = brae.sim; s.pie = 0; s.x = s.px = s.place.croft.x + 3; s.z = s.pz = s.place.croft.z + 5.5; });
  check('Gran has a pie out', await until(() => brae.sim.stats.pies === 1));
  await ready();

  // A full weapon and the thing that goes with it.
  await page.evaluate(() => { const s = brae.sim; s.weapons.set('claymore', 5); s.passives.set('shortleg', 1); s.passives.set('kiltpin', 1); s.weapons.set('thistle', 4); s.offer = ['claymore', 'thistle', 'dram']; s.oats = -1e6; });
  check('a great weapon looks like one', await until(() => document.querySelector('.card.great')?.textContent.includes('The Big Birl')));
  await page.waitForTimeout(450);
  await shot('great');
  check('those cards fit too', await fits('.card, .swap'));
  await page.click('.swap');
  check('the cards can be swapped once', await until(() => brae.sim.swaps === 0 && !document.querySelector('.swap')));
  await page.waitForTimeout(450);
  await page.click('.card.great');
  await ready();
  check('and taking it makes it great', await get(() => brae.sim.weapons.get('claymore') === 6));
  await page.click('.round');
  await until(() => brae.state === 'paused');
  await shot('pockets');
  check('the pause screen fits', await fits('.paused'));
  check('pausing shows what he has', await get(() => document.querySelectorAll('.have li').length >= 5 && document.querySelector('.have .great').textContent.includes('Big Birl')));
  await page.click('text=End run');

  // Today's.
  await page.click('text=Today’s run');
  await page.waitForTimeout(300);
  await shot('today');
  check('today’s run says what it is', await fits('.today'));
  if (!dir) await page.evaluate(() => brae.view.renderer.setPixelRatio(0.25));
  await page.click('.today .btn');
  check('and starts', await until(() => brae.state === 'play' && brae.sim.twist && brae.sim.swaps === 0 && brae.sim.time > 0.2));
  await page.evaluate(() => { brae.sim.grace = 0; brae.sim.hurt(1e9); });
  await until(() => brae.state === 'over' && brae.settled);
  await shot('today-over');
  check('the result can be copied', await get(() => [...document.querySelectorAll('.end button')].some((b) => b.textContent === 'Dare a pal')));
  check('and the whole of it fits', await get(() => { const r = document.querySelector('.end').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
  await page.click('text=Title');
  await page.click('text=Today’s run');
  check('today’s best is kept', await get(() => document.querySelector('.today').textContent.includes('Your best today')));
  finish();
}

/** The third moor: the tide, the big one half way, the worm, the postcard, and staying out afterwards. */
async function shore(name, options) {
  const { page, check, get, until, shot, finish } = await open(name, options, { 'brae.deeds': ['bus', 'cailleach', 'worm'] });
  const ready = async () => { while (await get(() => brae.state === 'offer')) { await page.waitForTimeout(450); await page.click('.card'); } };
  const over = async () => { for (let i = 0; i < 40 && !(await get(() => brae.state === 'over' && brae.settled)); i++) { await ready(); await page.waitForTimeout(250); } return get(() => brae.state === 'over' && brae.settled); };
  await page.click('text=Settings');
  await page.click('[name=gentle]');
  check('the settings fit', await get(() => { const r = document.querySelector('.panel').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && (r.bottom <= innerHeight || document.querySelector('.veil').scrollHeight > innerHeight); }));
  await shot('settings');
  await page.click('text=Done');
  await page.click('[aria-label="Drookit Haggis"]');
  await page.click('text=The Drookit Strand');
  await page.waitForTimeout(300);
  await shot('strand-title');
  if (!dir) await page.evaluate(() => brae.view.renderer.setPixelRatio(0.25));
  await page.click('.title .btn');
  check('runs on the strand', await until(() => brae.state === 'play' && brae.sim.time > 0.2 && brae.sim.place.id === 'strand' && brae.sim.breed.id === 'drookit'));
  check('gently', await get(() => brae.sim.gentle));
  await page.evaluate(() => { brae.sim.hp = brae.sim.maxHp = 1e6; brae.sim.tide.t = 0.1; });
  check('the tide comes in', await until(() => brae.sim.tide.mode === 'in'));
  await ready();
  await page.evaluate(() => { brae.sim.time = 149.9; });
  check('the big one gets a name and a bar', await until(() => brae.sim.chief && !document.querySelector('.boss').hidden && document.querySelector('.boss').textContent.includes('Laird')) || await get(() => brae.state === 'offer'));
  await ready();
  await shot('chief');
  await page.evaluate(() => brae.sim.hit(brae.sim.chief.who, 1e9, 0, 0, 'test'));
  check('and leaves a card for nothing', await until(() => document.querySelector('.offer h2, .veil h2')?.textContent.includes('for nothing')) || await get(() => brae.sim.gifts > 0));
  await ready();
  await page.evaluate(() => { brae.sim.time = 239.9; });
  check('the worm arrives', await until(() => brae.sim.boss?.kind === 'worm'));
  await page.evaluate(() => { brae.sim.tide.mode = 'going'; });
  for (let i = 0; i < 40 && !(await get(() => brae.sim.boss.mode === 'beached')); i++) { await ready(); await page.waitForTimeout(250); }
  check('and is left on the sand when the tide goes', await get(() => brae.sim.boss.mode === 'beached'));
  await shot('worm');
  await ready();
  await page.evaluate(beatBoss);
  check('beating it shows the win', await over());
  await shot('worm-won');
  check('with a postcard', await get(() => { const c = document.querySelector('.postcard canvas'); return c?.width > 900 && c.getContext('2d').getImageData(500, 300, 1, 1).data[3] === 255; }));
  const [card] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }).catch(() => null), page.click('.end button:has-text("postcard")')]);
  check('to keep', options.hasTouch || card?.suggestedFilename() === 'wild-haggis.jpg');
  check('and every button is in reach', await get(() => [...document.querySelectorAll('.end .row > *')].every((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; })));
  await page.click('button:has-text("Stay out")');
  check('he can stay out', await until(() => (brae.state === 'play' || brae.state === 'offer') && !brae.sim.over && brae.sim.boss === null));
  await ready();
  check('and the clock says who is next', await until(() => document.querySelector('.clock').textContent.includes('Bus due')));
  await page.evaluate(() => { brae.sim.time = brae.sim.bossAt; });
  for (let i = 0; i < 40 && !(await get(() => brae.sim.boss)); i++) { await ready(); await page.waitForTimeout(250); }
  check('who turns up', await get(() => brae.sim.boss?.kind === 'bus'));
  await ready();
  await page.evaluate(() => { brae.sim.grace = 0; brae.sim.hurt(1e9); });
  check('losing after a win is still a win', await over() && await get(() => document.querySelector('.end h2').textContent === 'That’s yir lot'));
  await page.waitForTimeout(450);
  await shot('stayed');
  check('gentle runs keep no best time', await get(() => !Object.keys(localStorage).some((k) => k.includes('best') && /\d/.test(localStorage.getItem(k) ?? ''))));
  finish();
}

/** Sending somebody your ghost, and the one they get. */
async function dares(name, options) {
  const a = await open(name, options, { 'brae.deeds': ['cairn'] });
  const over = async (p) => { while (await p.get(() => brae.state === 'offer')) { await p.page.waitForTimeout(450); await p.page.click('.card'); } await p.get(() => { brae.sim.grace = 0; brae.sim.hurt(1e9); }); await p.until(() => brae.state === 'over' && brae.settled); };
  const fits = (p, sel) => p.page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; }, sel);
  await a.get(() => {
    Object.defineProperty(navigator, 'share', { value: async (d) => { window.sent = `${d.text} ${d.url}`; } });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.sent = t; } } });
  });
  await a.page.click('.title .btn');
  await a.until(() => brae.state === 'play');
  await a.get(() => { brae.sim.hp = brae.sim.maxHp = 1e6; brae.skip(24, 'sunwise'); });
  await over(a);
  await a.shot('dare-send');
  await a.page.click('text=Dare a pal');
  const link = (await a.get(() => window.sent) ?? '').match(/#(dare=[\w-]+)$/)?.[1];
  a.check('a run can be sent to somebody', !!link && link.length < 1600);
  const first = await a.get(() => ({ id: brae.sim.breed.id, time: brae.sim.time }));
  a.finish();

  const b = await open(name, options, {}, `&${link}`);
  await b.until(() => document.querySelector('.today'));
  await b.page.waitForTimeout(400);
  await b.shot('dare-got');
  b.check('they are told what they have to beat', await fits(b, '.today') && await b.get(() => document.querySelector('.today').textContent.includes('Lasted 0:24')));
  b.check('and it is gone from the address', await b.get(() => !location.hash));
  await b.page.click('text=Take it on');
  b.check('the ghost runs beside them', await b.until(() => brae.state === 'play' && brae.sim.time > 1.2 && brae.view.rival));
  await b.get(() => { brae.sim.hp = brae.sim.maxHp = 1e6; brae.skip(9, 'flat'); });
  await b.page.waitForTimeout(1200);
  await b.shot('dare-run');
  await b.get(() => brae.skip(25, 'flat'));
  b.check('and says so when it goes down', await b.until(() => document.querySelector('.say').textContent.includes('went down')));
  await over(b);
  await b.shot('dare-over');
  b.check('they are told who won', await b.get(() => /You lasted \d+ seconds? longer/.test(document.querySelector('.end').textContent) && document.querySelector('.end').textContent.includes('Dare them back')));
  b.check(`with the same haggis (${first.id})`, await b.page.evaluate((id) => brae.sim.breed.id === id, first.id));
  await b.page.click('.sheet >> text=Again');
  b.check('and can go again', await b.until(() => brae.state === 'play' && brae.sim.time > 0.6 && brae.view.rival));
  b.finish();

  const c = await open(name, options, { 'brae.deeds': ['cairn'] }, '&dare=nonsense');
  await c.until(() => document.querySelector('.today'));
  c.check('a broken link says so', await c.get(() => document.querySelector('.today').textContent.includes('broken')));
  await c.page.waitForTimeout(400);
  await c.page.click('text=Right');
  await c.page.click('text=Today’s run');
  await c.page.waitForTimeout(400);
  await c.page.click('.today .btn');
  await c.until(() => brae.state === 'play');
  await c.get(() => { brae.sim.hp = brae.sim.maxHp = 1e6; brae.skip(12, 'sunwise'); });
  c.check('nobody runs with you the first time today', await c.get(() => !brae.view.rival));
  await over(c);
  await c.page.click('.sheet >> text=Again');
  c.check('your own ghost does the second', await c.until(() => brae.state === 'play' && brae.sim.time > 0.6 && brae.view.rival));
  c.finish();
}

/** Two people, one screen: each with their own keys or their own half of the glass. */
async function two(name, options) {
  const { page, check, get, until, shot, finish } = await open(name, options, { 'brae.deeds': ['cairn'] });
  const { width, height } = page.viewportSize();
  await page.click('.title >> text=Two of you');
  check('the sheet for two fits', await get(() => { const r = document.querySelector('.two').getBoundingClientRect(); const b = document.querySelector('.two .btn').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight; }));
  await shot('two');
  await page.click('.two .btn');
  check('two of them set off', await until(() => brae.state === 'play' && brae.sim.pal && brae.sim.time > 0.2));
  await get(() => { brae.sim.hp = brae.sim.maxHp = 1e6; });
  const cdp = options.hasTouch && await page.context().newCDPSession(page);
  const down = new Set();
  /** Steers them both, with what they would really have in their hands. */
  const steer = async (ways) => {
    if (cdp) {
      const at = [[width * 0.25, height * 0.7], [width * 0.75, height * 0.7]];
      const points = (k) => ways.map(([x, z], id) => ({ id, x: at[id][0] + x * 45 * k, y: at[id][1] + z * 45 * k }));
      if (!down.size) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(0) });
      down.add('glass');
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(1) });
      return;
    }
    const sets = [['KeyD', 'KeyA', 'KeyS', 'KeyW'], ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp']];
    const want = new Set(ways.flatMap(([x, z], i) => [x > 0.35, x < -0.35, z > 0.35, z < -0.35].flatMap((on, k) => (on ? [sets[i][k]] : []))));
    for (const k of down) if (!want.has(k)) { await page.keyboard.up(k); down.delete(k); }
    for (const k of want) if (!down.has(k)) { await page.keyboard.down(k); down.add(k); }
  };
  const letGo = async () => {
    if (cdp && down.size) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    else for (const k of down) await page.keyboard.up(k);
    down.clear();
  };
  const t0 = Date.now();
  while (Date.now() - t0 < 60000 && (await get(() => brae.sim.stats.meets)) === 0) {
    const s = await get(() => { const { sim } = brae; sim.oatsOut.length = 0; const h = sim.hills[0]; return { state: brae.state, h: { x: h.x, z: h.z }, who: [sim, sim.pal].map((r) => ({ x: r.x, z: r.z, side: r.breed.side })) }; });
    if (s.state === 'offer') { await letGo(); await page.waitForTimeout(450); await page.click('.card'); continue; }
    await steer(s.who.map((r) => {
      const [dx, dz] = [r.x - s.h.x, r.z - s.h.z];
      const d = Math.hypot(dx, dz);
      const pull = Math.max(-1, Math.min(1, (10.5 - d) * 0.35));
      return d > 15 ? [-dx / d, -dz / d] : [(-dz / d) * r.side + (dx / d) * pull, (dx / d) * r.side + (dz / d) * pull];
    }));
    await page.waitForTimeout(40);
  }
  await shot('two-met');
  await letGo();
  check('meeting round the back lights the cairn', await get(() => brae.sim.lit[0] && brae.sim.stats.meets === 1));
  // No new cards for a bit, or they'd get the tap.
  await get(() => { brae.sim.oats = -1e6; });
  while (await get(() => brae.state === 'offer')) { await page.waitForTimeout(450); await page.click('.card'); }
  await until(() => !brae.sim.pal.airborne && brae.sim.pal.leapWait <= 0 && brae.sim.pal.tumble <= 0, 5000);
  if (cdp) await page.touchscreen.tap(width * 0.8, height * 0.6);
  else await page.keyboard.press('Enter');
  check('the second one leaps by himself', await until(() => brae.sim.pal.airborne || brae.sim.pal.leapWait > 0, 5000) && await get(() => !brae.sim.airborne));
  await get(() => { brae.sim.oats = 0; });
  check('nobody is out of the picture', await get(() => [brae.sim, brae.sim.pal].every((r) => brae.view.where(r.x, r.y + 1, r.z))));
  await get(() => brae.skip(75, 'sunwise'));
  await page.waitForTimeout(700);
  await shot('two-later');
  while (await get(() => brae.state === 'offer')) { await page.waitForTimeout(450); await page.click('.card'); }
  await get(() => { brae.sim.grace = 0; brae.sim.hurt(1e9); });
  await until(() => brae.state === 'over' && brae.settled);
  await shot('two-over');
  check('the end says how often they met, and has no ghost to send', await get(() => { const t = document.querySelector('.end').textContent; return t.includes('Met round the back') && !t.includes('Dare'); }));
  await page.click('.end >> text=Again');
  check('Again is for two again', await until(() => brae.state === 'play' && brae.sim.pal));
  await page.click('.round');
  await page.click('text=End run');
  await page.click('.title .btn');
  check('and after that one can go out alone', await until(() => brae.state === 'play' && !brae.sim.pal && brae.sim.time > 0.2));
  check('no best time was kept', await get(() => localStorage.getItem('brae.best') === null));
  finish();
}

/** Somebody who had the old game in Scots: this one should start that way, and change over on the spot. */
async function scots(name, options) {
  const old = { settingsVersion: 1, localeKey: 'scs' };
  const { page, check, get, until, shot, finish } = await open(name, options, { whs_game_settings: old });
  const lang = () => get(() => document.documentElement.lang);
  check('whoever had Scots in the old game has it here', await lang() === 'sco' && await get(() => document.querySelector('.title .btn').textContent === 'Rin'));
  await shot('scots-title');
  await page.click('.title >> text=Settings');
  await page.selectOption('[name=words]', 'en');
  check('English changes the open sheet at once', await until(() => document.querySelector('.panel').textContent.includes('Larger text') && document.activeElement.name === 'words', 3000) && await lang() === 'en');
  await page.selectOption('[name=words]', 'sco');
  check('and so does Scots', await until(() => document.querySelector('.panel').textContent.includes('Bigger text'), 3000) && await lang() === 'sco');
  await shot('scots-settings');
  await page.selectOption('[name=words]', 'en');
  await until(() => document.documentElement.lang === 'en', 3000);
  await page.reload();
  await until(() => window.brae);
  check('what is chosen here counts for more than the old game', await lang() === 'en');
  check('and the old game’s settings are left as they were', await get(() => localStorage.getItem('whs_game_settings')) === JSON.stringify(old));
  await page.click('.title >> text=Settings');
  await page.selectOption('[name=words]', 'sco');
  await until(() => document.documentElement.lang === 'sco', 3000);
  await page.keyboard.press('Escape');
  await page.click('.title .btn');
  await until(() => brae.state === 'play' && brae.sim.time > 0.2);
  await page.evaluate(() => { brae.sim.oats = 999; });
  check('the cards are in Scots', await until(() => document.querySelector('.offer h2')?.textContent.endsWith('Tak wan.')));
  await shot('scots-cards');
  check('and fit', await get(() => [...document.querySelectorAll('.card')].every((c) => { const r = c.getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && c.scrollHeight <= c.clientHeight + 1; })));
  finish();
}

async function keys(page) {
  const down = new Set();
  return async (x, z) => {
    const want = new Set();
    if (x > 0.35) want.add('KeyD');
    if (x < -0.35) want.add('KeyA');
    if (z > 0.35) want.add('KeyS');
    if (z < -0.35) want.add('KeyI');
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
    if (!on) await send('touchStart', [{ x: 120, y: page.viewportSize().height - 140 }]);
    on = true;
    await send('touchMove', [{ x: 120 + x * 50, y: page.viewportSize().height - 140 + z * 50 }]);
  };
}

const screens = {
  desktop: { viewport: { width: 1000, height: 600 } },
  phone: { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true },
  landscape: { viewport: { width: 740, height: 360 }, hasTouch: true, isMobile: true },
  'desktop-big': { viewport: { width: 1000, height: 600 }, big: true },
  'phone-big': { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, big: true },
  'landscape-big': { viewport: { width: 740, height: 360 }, hasTouch: true, isMobile: true, big: true },
};
const runs = Object.entries(screens).filter(([name]) => !only || only === name).flatMap(([name, o]) => [home, away, detours, shore, dares, two, scots].filter((f) => !part || f.name === part).map((f) => f(name, o)));
await Promise.all(runs);
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
