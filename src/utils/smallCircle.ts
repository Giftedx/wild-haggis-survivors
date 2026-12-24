import type * as Phaser from 'phaser';

/** How many corners Phaser gives every circle, whatever its size. */
const PHASER = 100;

/** The camera of a run is never closer than this. */
const ZOOM = 1.5;

/**
 * The corners of a circle: as many as it takes for no edge to be further than
 * a tenth of a pixel from the round, but no more than Phaser would take.
 */
export function circlePoints(x: number, y: number, radius: number): { x: number; y: number }[] {
  const across = Math.max(radius * ZOOM, 0.5);
  const count = Math.min(PHASER, Math.max(8, Math.ceil(Math.PI / Math.acos(1 - 0.1 / across))));
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    return { x: x + Math.cos(a) * radius, y: y + Math.sin(a) * radius };
  });
}

/** `gfx.fillCircle` for circles that are cut into triangles again for every frame. */
export function fillSmallCircle(gfx: Phaser.GameObjects.Graphics, x: number, y: number, radius: number): void {
  gfx.fillPoints(circlePoints(x, y, radius) as Phaser.Math.Vector2[], true);
}
