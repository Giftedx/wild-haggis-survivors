/** The way back to the bothy, the page all three haggis games hang off. */
const HOME = 'https://ha.ggis.xyz/';

/** Next door when the hub is serving us, the real address from anywhere else. */
export function hubUrl(host: string, path: string): string {
  if (host === 'ha.ggis.xyz' || host === 'ha-ggis-hub.pages.dev' || host.endsWith('.ha-ggis-hub.pages.dev')) return '/';
  const local = host === 'localhost' || host === '127.0.0.1';
  return local && path.replace(/index\.html$/, '') !== '/' ? '/' : HOME;
}

/** Only the copy the hub serves has the old game next door. */
export const LIVE = import.meta.env.BASE_URL === '/wild/';
const OLD = '/wild-survivors/';
export const oldUrl = (): string | null => (LIVE ? OLD : null);

/** A run somebody shared from the old game, back when it lived here. Null for anything else. */
export function oldRun(search: string, live = LIVE): string | null {
  return live && new URLSearchParams(search).has('run') ? OLD + search : null;
}
