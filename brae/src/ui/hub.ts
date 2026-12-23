/** The way back to the bothy, the page all three haggis games hang off. */
const HOME = 'https://ha.ggis.xyz/';

/** Next door when the hub is serving us, the real address from anywhere else. */
export function hubUrl(host: string, path: string): string {
  if (host === 'ha.ggis.xyz' || host === 'ha-ggis-hub.pages.dev' || host.endsWith('.ha-ggis-hub.pages.dev')) return '/';
  const local = host === 'localhost' || host === '127.0.0.1';
  return local && path.replace(/index\.html$/, '') !== '/' ? '/' : HOME;
}
