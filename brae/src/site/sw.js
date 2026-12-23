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
  const kept = await saved(HOME);
  if (!kept) return fetch(request);
  const late = new Promise((ok) => { setTimeout(ok, 4000, kept.clone()); });
  const live = fetch(request).then((r) => (r.status >= 500 ? kept.clone() : r), () => kept.clone());
  return Promise.race([live, late]);
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(HOME)) return;
  if (request.mode === 'navigate') e.respondWith(page(request));
  else e.respondWith(saved(request).then((r) => r ?? fetch(request)));
});
