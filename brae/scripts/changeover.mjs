/**
 * What somebody who has played the old game sees on the day the new one takes over its address, and if it is ever
 * put back. Needs both built: `npm run build` here, and in the repo root for the old one.
 *   npm run changeover
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const NEW = fileURLToPath(new URL('../dist/', import.meta.url));
const OLD = fileURLToPath(new URL('../../dist/', import.meta.url));
for (const d of [NEW, OLD]) if (!existsSync(join(d, 'sw.js'))) { console.error(`Nothing built in ${d}`); process.exit(1); }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

// Behaves like the hub's host: anything missing under /wild/ gets that folder's page, and index.html is a redirect.
let root = OLD;
let asked = '';
const server = createServer((q, s) => {
  const { pathname, search } = new URL(q.url, 'http://x');
  if (pathname.startsWith('/wild-survivors/')) { asked = pathname + search; s.writeHead(200, { 'content-type': 'text/html' }); return s.end('<title>moved</title>'); }
  if (!pathname.startsWith('/wild/')) { s.writeHead(pathname === '/favicon.ico' ? 204 : 404); return s.end(); }
  if (pathname === '/wild/index.html') { s.writeHead(308, { location: '/wild/' }); return s.end(); }
  if (search === '?maintenance') { s.writeHead(503); return s.end('Maintenance'); }
  let file = join(root, pathname.slice(6) || 'index.html');
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(root, 'index.html');
  s.writeHead(200, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache',
    // The hub's own rule for what a page may load.
    'content-security-policy': "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; manifest-src 'self'; media-src 'self' blob: data:",
  });
  s.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, r));
const url = `http://localhost:${server.address().port}/wild/`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const context = await browser.newContext({ viewport: { width: 640, height: 400 } });
await context.addInitScript(() => { if (!localStorage.getItem('brae.settings')) localStorage.setItem('brae.settings', '{"detail":"0"}'); });
let failed = 0;
const check = (what, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
const errors = [];

/** One visit: which game it is on arrival, and which it is once things settle. */
async function visit(f, to = url, settle = 4000) {
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(to);
  const which = () => page.evaluate(() => (document.querySelector('#moor') ? 'new' : document.title === 'moved' ? 'moved' : 'old')).catch(() => 'between');
  const first = await which();
  await page.waitForTimeout(settle);
  const then = await which();
  const extra = await f?.(page);
  await page.close();
  return { first, then, extra };
}
const save = (page) => page.evaluate(() => localStorage.getItem('whs_meta_save'));
const caches = (page) => page.evaluate(async () => (await window.caches.keys()).sort());

const before = await visit(async (page) => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForTimeout(1500);
  // A save of the old game's own making: give it a bare one and let it fill in the rest.
  await page.evaluate(() => localStorage.setItem('whs_meta_save', '{"saveVersion":12}'));
  await page.reload();
  await page.waitForTimeout(2500);
  // Another game on the same site, whose things are not ours to tidy.
  await page.evaluate(async () => { await window.caches.open('somebody-else'); });
  return save(page);
});
check('the old game is there and has a save', before.then === 'old' && before.extra?.includes('saveVersion'));
errors.length = 0;

root = NEW;
const first = await visit(save);
check('the first visit after the change ends in the new game', first.then === 'new');
check('the old save is untouched', first.extra === before.extra);
const second = await visit(async (page) => ({ link: await page.locator('.title .old').getAttribute('href'), caches: await caches(page) }));
check('the next visit opens it straight away', second.first === 'new');
check('somebody with an old save is shown the way to the old game', second.extra.link === '/wild-survivors/');
check('the old game’s copy is cleared out and nobody else’s is', second.extra.caches.length === 2 && second.extra.caches[0].startsWith('brae-') && second.extra.caches[1] === 'somebody-else');
const shared = await visit(null, `${url}?run=ABCD-EFGH&v=classic&t=300&o=v`, 1000);
check('a run shared from the old game goes to its new address', shared.then === 'moved' && asked === '/wild-survivors/?run=ABCD-EFGH&v=classic&t=300&o=v');
const down = await visit(null, url + '?maintenance');
check('a temporary server outage opens the saved game', down.first === 'new' && down.then === 'new');
await context.setOffline(true);
const alone = await visit(async (page) => { await page.click('.title .btn'); await page.waitForTimeout(1500); return page.evaluate(() => document.querySelector('.hud').hidden === false); });
check('it opens and plays with no signal', alone.first === 'new' && alone.extra);
await context.setOffline(false);
check('no errors in the new game', errors.filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e)).length === 0);
for (const e of errors) console.log(`     ${e}`);

root = OLD;
const back = await visit(save);
check('putting the old game back shows on the next visit', back.first === 'old' && back.then === 'old' && back.extra === before.extra);
const again = await visit();
check('and it stays back', again.first === 'old' && again.then === 'old');

await browser.close();
server.close();
process.exit(failed ? 1 : 0);
