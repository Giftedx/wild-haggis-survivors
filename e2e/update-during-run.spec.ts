import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { CURRENT_SAVE_VERSION } from '../src/core/SaveManager';

type Win = {
  __sameLoad?: boolean;
  game?: { scene: { scenes: Array<{ sys: { isActive(): boolean; settings: { key: string } }; scene: { start(k: string, d?: object): void } }> } };
};

let server: Server;
let deploys = 0;

/** The built game, with a service worker that this test can change, as a deploy does. */
test.beforeEach(async ({ baseURL }) => {
  deploys = 0;
  server = createServer((req, res) => {
    void fetch(new URL(req.url!, baseURL)).then(async (r) => {
      let body = Buffer.from(await r.arrayBuffer());
      if (req.url!.endsWith('/sw.js')) body = Buffer.concat([body, Buffer.from(`\n// deploy ${deploys}`)]);
      res.writeHead(r.status, { 'content-type': r.headers.get('content-type') ?? 'text/plain', 'cache-control': 'no-cache' });
      res.end(body);
    }, () => res.destroy());
  });
  await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
});
test.afterEach(() => { server.closeAllConnections(); server.close(); });

const active = (page: Page) => page.evaluate(() => (window as unknown as Win).game?.scene.scenes
  .filter((s) => s.sys.isActive()).map((s) => s.sys.settings.key) ?? []);
const start = (page: Page, key: string) => page.evaluate((k) => {
  (window as unknown as Win).game!.scene.scenes.find((s) => s.sys.isActive())!.scene.start(k, { seed: 777 });
}, key);
const sameLoad = (page: Page) => page.evaluate(() => (window as unknown as Win).__sameLoad === true).catch(() => false);

/** Open the game with its service worker in place, start a run, and deploy a new version. */
async function runAcrossDeploy(page: Page, baseURL: string | undefined): Promise<void> {
  await page.addInitScript((ver) => {
    localStorage.setItem('whs_meta_save', JSON.stringify({ saveVersion: ver, hasCompletedTutorial: true }));
  }, CURRENT_SAVE_VERSION);
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}${new URL(baseURL!).pathname}`;
  await page.goto(url);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => active(page), { timeout: 60_000 }).toEqual(['MainMenu']);
  await page.evaluate(() => { (window as unknown as Win).__sameLoad = true; });
  await start(page, 'Game');
  await expect.poll(() => active(page), { timeout: 30_000 }).toContain('Game');
  deploys++;
  await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
  await page.waitForTimeout(6000);
  expect(await sameLoad(page)).toBe(true);
  expect(await active(page)).toContain('Game');
}

test('a failed update check can retry without overlapping or interrupting play', async ({ page, baseURL }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}${new URL(baseURL!).pathname}`;
  await page.goto(url);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => active(page), { timeout: 60_000 }).toEqual(['MainMenu']);
  const attempts = await page.evaluate(async () => {
    let count = 0;
    const original = ServiceWorkerRegistration.prototype.update;
    ServiceWorkerRegistration.prototype.update = async () => {
      count++;
      throw new TypeError('Disconnected');
    };
    try {
      const check = () => document.dispatchEvent(new Event('visibilitychange'));
      check();
      check();
      await new Promise(done => setTimeout(done, 0));
      window.dispatchEvent(new Event('online'));
      await new Promise(done => setTimeout(done, 0));
      return count;
    } finally {
      ServiceWorkerRegistration.prototype.update = original;
    }
  });
  expect(attempts).toBe(2);
  expect(await active(page)).toEqual(['MainMenu']);
  expect(errors).toEqual([]);
});

test('a new version waits for the end of the run', async ({ page, baseURL }) => {
  await runAcrossDeploy(page, baseURL);
  // Screens of the old version still open, and the menu lets the new one in.
  await start(page, 'Deeds');
  await expect.poll(() => active(page), { timeout: 15_000 }).toEqual(['Deeds']);
  expect(await sameLoad(page)).toBe(true);
  await start(page, 'MainMenu');
  await expect.poll(() => sameLoad(page), { timeout: 20_000 }).toBe(false);
  await expect.poll(() => active(page), { timeout: 60_000 }).toEqual(['MainMenu']);
});

test('a new version let in by another tab leaves the run alone too', async ({ page, baseURL }) => {
  await runAcrossDeploy(page, baseURL);
  await page.evaluate(async () => {
    (await navigator.serviceWorker.ready).waiting!.postMessage({ type: 'SKIP_WAITING' });
  });
  await page.waitForTimeout(3000);
  expect(await sameLoad(page)).toBe(true);
  await start(page, 'GameOver');
  await expect.poll(() => sameLoad(page), { timeout: 20_000 }).toBe(false);
  await expect.poll(() => active(page), { timeout: 60_000 }).toEqual(['MainMenu']);
});
