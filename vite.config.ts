/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';
import { resolveBasePath } from './src/utils/basePath';

const pkg = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf-8')
) as { version: string };

/** Node 25+ enables Web Storage in workers with a broken default; Vitest forks then warn and tests can see a useless `localStorage` proxy. */
const nodeMajor = Number.parseInt(process.versions.node.split('.')[0] ?? '0', 10);
const vitestNoWebStorage =
  nodeMajor >= 25
    ? {
        execArgv: ['--no-webstorage'],
      }
    : {};

const base = resolveBasePath(process.env.WHS_BASE);

export default defineConfig({
  // Canonical home is https://ha.ggis.xyz/wild — the build is mounted under
  // the ha-ggis-hub Cloudflare Pages project at the `/wild/` sub-path, so every
  // emitted asset/manifest/SW URL must be `/wild/`-rooted. There is no longer a
  // root-served standalone deployment. Dev server + Playwright preview also run
  // under this base (see server.open and playwright.config baseURL).
  // `WHS_BASE=/wild-survivors/` moves all of it to another path.
  base,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // Phaser 4 ships a strict `exports` field that only exposes the `.`
      // entry — the v3 arcade-physics subset alias
      // (`phaser/dist/phaser-arcade-physics.js`) is no longer reachable.
      // Vendor chunk grows by ~111 KB uncompressed as Matter + Box2D ride
      // along even though we never touch them. Revisit if Phaser publishes
      // a tree-shakeable build.
    },
  },
  server: {
    port: 3000,
    // Open straight to the base path — root 404s.
    open: base,
  },
  build: {
    target: 'ES2020',
    // Phaser 4 vendor chunk currently ~1.66 MB raw (Matter + Box2D ride along until
    // Phaser publishes a tree-shakeable build — see resolve.alias note above).
    // Set above natural size with breathing room so the warning re-fires only on
    // genuine accidental growth.
    chunkSizeWarningLimit: 1750,
    rollupOptions: {
      output: {
        manualChunks(id): string | undefined {
          const normalized = id.replaceAll('\\', '/');
          if (
            normalized.includes('/node_modules/phaser/') ||
            normalized.includes('/node_modules/eventemitter3/')
          ) {
            return 'vendor-phaser';
          }
          if (
            normalized.includes('/src/art/sprites/') ||
            normalized.includes('/src/animation/frameDrawers/enemies/') ||
            normalized.includes('/src/entities/haggisComposition/drawers/')
          ) {
            return 'sprite-art';
          }
          return undefined;
        },
      },
    },
  },
  plugins: [
    {
      name: 'retry-scene-imports',
      apply: 'build',
      renderDynamicImport({ moduleId, targetChunk }) {
        if (!moduleId.endsWith('/scenes/lazyProductionScenes.ts') || !targetChunk) return null;
        // A failed import stays in the browser's module map. Keep the hashed
        // chunk URL from Rollup, but give a retry a fresh module identity.
        // WebKit reuses a failed modulepreload across fragments, so use
        // a query on retries only. The scene loader handles backoff.
        const retry = JSON.stringify(base + targetChunk.fileName + '?retry=');
        // Keep the ordinary import last for Vite's dependency preload list.
        return {
          left: `(() => { const retry = () => import(${retry} + Date.now()); return import(`,
          right: ').catch(retry) })()',
        };
      },
    },
    VitePWA({
      // A new version waits until `main.ts` lets it in. If it took over at once,
      // it would reload the page in the middle of a run.
      registerType: 'prompt',
      // Skip the lazy-loaded Scots overlay chunk from precache. English-only
      // players (the default locale) never download `i18n.scs-*.js`; Scots
      // users fetch it on demand via the dynamic `import('./i18n.scs')` in
      // `ensureLocaleReady`, and the runtime rule below keeps it for offline play.
      // Dev/tool scenes are also lazy-loaded only when explicitly requested
      // (`?export`, `?devScenes=1`, or dev hotkeys), so keep them out of
      // the install-time production cache.
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2}'],
        globIgnores: [
          '**/i18n.scs-*.js',
          '**/CombinationsPreviewScene-*.js',
          '**/SpriteExportScene-*.js',
        ],
        runtimeCaching: [
          {
            urlPattern: /\/assets\/i18n\.scs-[^/]*\.js$/,
            handler: 'CacheFirst',
            options: { cacheName: 'locale', expiration: { maxEntries: 2 } },
          },
        ],
      },
      // SW scope + manifest must stay inside the base sub-path so the hub
      // (served at the same origin root) keeps its own scope. vite base feeds
      // the SW registration scope; id/scope/start_url are pinned explicitly.
      manifest: {
        id: base,
        scope: base,
        start_url: base,
        name: 'Wild Haggis Survivors',
        short_name: 'Haggis',
        description: 'A Vampire Survivors-style browser game with Scottish flair',
        theme_color: '#1a1a2e',
        background_color: '#1a1a2e',
        display: 'standalone',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
        ],
      },
    }),
  ],
  test: {
    globals: false,
    environment: 'node',
    // `server/worker/**` is the cloud-save Worker spike (P3). It is a
    // sibling project — not bundled by Vite, not under `src/tsconfig.json`.
    // Vitest discovers its contract tests directly. ADR 0006 + spike
    // README in `server/worker/README.md`.
    include: [
      'src/**/*.{test,spec}.ts',
      'scripts/**/*.{test,spec}.mjs',
      'server/worker/test/**/*.{test,spec}.ts',
    ],
    // Preloads the Scots overlay chunk so sync `setLocale('scs'); t(...)`
    // patterns in tests keep working after the W18 Scots lazy-load pass.
    // Production still fetches `./i18n.scs` dynamically on first use.
    setupFiles: ['./src/core/i18n.testSetup.ts'],
    // The full suite is now ~600 files. On Windows/Node 25, Vitest's default
    // CPU-based fan-out can exhaust native worker allocation before assertions run.
    maxWorkers: 8,
    minWorkers: 2,
    ...vitestNoWebStorage,
    coverage: {
      provider: 'v8',
      // The text and HTML reports support local review. The JSON summary
      // supports local coverage analysis.
      reporter: ['text', 'html', 'json-summary'],
      include: ['src/**/*.ts'],
      // Tests, type-only files, the Phaser-boot entry, and the procedural
      // sprite-art layer are excluded — sprite-art is data + draw calls
      // (would need an integration harness to "cover" meaningfully).
      exclude: [
        'src/**/*.test.ts',
        'src/**/*.spec.ts',
        'src/**/*.d.ts',
        'src/main.ts',
        'src/art/sprites/**',
      ],
      // Advisory thresholds. The measured baseline on 2026-04-30 was
      //   lines/statements 58.57%, functions 68.01%, branches 86.91%
      // `npm run coverage` enforces these floors. `npm run ci` does not run
      // coverage, so these thresholds are not CI gates.
      thresholds: {
        lines: 56,
        statements: 56,
        functions: 66,
        branches: 84,
      },
    },
  },
});
