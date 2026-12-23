import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/** `--mode page` folds the script and styles into index.html, so the whole game is one file. */
const onePage = (): Plugin => ({
  name: 'one-page',
  enforce: 'post',
  generateBundle(_, bundle) {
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
    html.source = page;
  },
});

export default defineConfig(({ mode }) => ({
  base: './',
  server: { port: 3001 },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    outDir: mode === 'page' ? 'dist-page' : 'dist',
    ...(mode === 'page' ? { assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false as const } : {}),
  },
  plugins: mode === 'page' ? [onePage()] : [],
}));
