/**
 * Where the game is served. Set `WHS_BASE` at build time to move it, e.g.
 * `WHS_BASE=/wild-survivors/ npm run build`. Also read by `vite.config.ts`
 * and `playwright.config.ts`, so keep it free of browser and Phaser code.
 */
export const DEFAULT_BASE = '/wild/';

/** This game's address once the new game has `/wild/`. */
export const MOVED_BASE = '/wild-survivors/';

/** Turn the `WHS_BASE` value into a path with a slash at both ends. */
export function resolveBasePath(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (trimmed === '') return DEFAULT_BASE;
  const base = `/${trimmed.replace(/^\/|\/$/g, '')}/`;
  if (!/^\/([\w-]+\/)+$/.test(base)) {
    throw new Error(`WHS_BASE must be a path like ${MOVED_BASE}, got "${raw}"`);
  }
  return base;
}

/** The new game's address, or null while this game still sits there itself. */
export function newGameUrl(base: string): string | null {
  return base === MOVED_BASE ? DEFAULT_BASE : null;
}
