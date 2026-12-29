/**
 * Keeps the game playable with no signal. The build fills in the two blanks.
 *
 * The old game's worker lived at this same address and served its own saved page for ever. This one replaces it, so
 * the file has to stay at /wild/sw.js. The page itself always comes from the network when there is one, so a new
 * version, or going back to an old one, shows up on the next visit and never in the middle of a run.
 */
const FILES = __FILES__;
const CACHE = 'brae-__VERSION__';
const HOME = self.registration.scope;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(FILES.map((f) => new Request(HOME + f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  // Only our own leavings and the old game's: other games on this site keep caches too.
  const ours = (k) => (k.startsWith('brae-') && k !== CACHE) || (k.startsWith('workbox-') && k.endsWith(HOME));
  e.waitUntil(
    caches.keys()
      .then((all) => Promise.all(all.filter(ours).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// A browser that can't get at its own cache should still be able to play from the network.
const saved = async (key) => {
  try {
    return await (await caches.open(CACHE)).match(key);
  } catch {
    return undefined;
  }
};

async function page(request) {
  // Start the network immediately. A quick response needs no cache read or copies.
  let timer;
  const late = new Promise((done) => { timer = setTimeout(() => done(saved(HOME)), 4000); });
  const live = fetch(request).then(
    async (r) => r.status >= 500 ? await saved(HOME) ?? r : r,
    async () => await saved(HOME) ?? Response.error(),
  );
  try {
    return await Promise.race([live, late]) ?? live;
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(HOME)) return;
  if (request.mode === 'navigate') e.respondWith(page(request));
  else e.respondWith(saved(request).then((r) => r ?? fetch(request)));
});
