import type Phaser from 'phaser';

/** Turning a phone or dragging a window edge sends a burst of sizes; wait for the last. */
const SETTLE_MS = 200;

/**
 * Calls `rebuild` once the canvas has settled at a new size. Screens lay
 * themselves out when they open, so an open one has to be built again or its
 * buttons can end up off the screen. Stops by itself when the scene shuts down.
 *
 * Uses a real timer: scene time stands still while an overlay is open.
 */
export function onViewportResize(scene: Phaser.Scene, rebuild: () => void): () => void {
  const { scale, events } = scene;
  // Unit-test scenes have neither.
  if (typeof scale?.on !== 'function' || typeof events?.once !== 'function') return () => {};
  let { width, height } = scale;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const onResize = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (scale.width === width && scale.height === height) return;
      ({ width, height } = scale);
      rebuild();
    }, SETTLE_MS);
  };
  const stop = (): void => {
    clearTimeout(timer);
    scale.off('resize', onResize);
    events.off('shutdown', stop);
  };
  scale.on('resize', onResize);
  events.once('shutdown', stop);
  return stop;
}
