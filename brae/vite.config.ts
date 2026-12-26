import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/** `--mode page` folds the script and styles into index.html, so the whole game is one file. */
const onePage = (): Plugin => ({
  name: 'one-page',
  enforce: 'post',
  // After Vite's own turn: it is still filling in how to fetch the Scots.
  generateBundle: { order: 'post', handler(_, bundle) {
    const html = bundle['index.html'];
    if (html?.type !== 'asset') return;
    let page = String(html.source);
    for (const [name, f] of Object.entries(bundle)) {
      if (f.type === 'chunk') {
        const code = f.code.replace(/<\/script/gi, '<\\/script');
        page = page
          .replace(new RegExp(`<script[^>]*${name}[^>]*></script>`), '')
          .replace('</body>', () => `<script type="module">${code}</script>\n</body>`);
      } else if (name.endsWith('.css')) {
        page = page.replace(new RegExp(`<link[^>]*${name}[^>]*>`), () => `<style>${String(f.source)}</style>`);
      } else continue;
      delete bundle[name];
    }
    html.source = page.replace(/<!-- site -->[^]*<!-- \/site -->\n/, '');
  } },
});

/** Writes sw.js with the list of files to keep, named after what is in them. */
const offline = (): Plugin => ({
  name: 'offline',
  enforce: 'post',
  generateBundle(_, bundle) {
    const extra = ['manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
    const hash = createHash('sha256');
    for (const [name, f] of Object.entries(bundle).sort(([a], [b]) => (a < b ? -1 : 1))) hash.update(name).update(f.type === 'chunk' ? f.code : f.source);
    for (const name of extra) hash.update(readFileSync(new URL(`public/${name}`, import.meta.url)));
    // The page goes in under the folder's own address. Hosts send index.html there with a redirect, which can't be kept.
    const files = ['', ...Object.keys(bundle).filter((n) => n !== 'index.html'), ...extra];
    const code = readFileSync(new URL('src/site/sw.js', import.meta.url), 'utf8');
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: code.replace('__FILES__', JSON.stringify(files)).replace('__VERSION__', hash.digest('hex').slice(0, 12)) });
  },
});

/** Nothing may run or load here but the game's own files. Even if somebody found a way to slip a script into the page, it wouldn't start. */
const strict = (): Plugin => ({
  name: 'strict',
  transformIndexHtml: () => [{
    tag: 'meta',
    injectTo: 'head-prepend',
    attrs: {
      'http-equiv': 'Content-Security-Policy',
      content: "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'",
    },
  }],
  apply: 'build',
});

/** `npm run build` makes the copy the hub serves at /wild/. `--mode page` makes one file that runs from anywhere. */
export default defineConfig(({ mode }) => ({
  base: mode === 'page' ? './' : '/wild/',
  publicDir: mode === 'page' ? false : 'public',
  server: { port: 3001 },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    outDir: mode === 'page' ? 'dist-page' : 'dist',
    ...(mode === 'page'
      ? { assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false as const, rolldownOptions: { output: { codeSplitting: false } } }
      // Keep Three's URL stable across edits to the game.
      : { rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }] } } } }),
  },
  plugins: mode === 'page' ? [onePage()] : [strict(), offline()],
}));
