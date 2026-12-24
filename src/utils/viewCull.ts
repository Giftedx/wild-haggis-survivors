/**
 * The moor is about seven screens in size, and Phaser does all the work for
 * every object on it, 60 times a second, wherever the camera is. These two
 * give Phaser only what the camera can see. The picture is the same.
 */
import type * as Phaser from 'phaser';
import { fillSmallCircle } from './smallCircle';

export interface ViewBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** World pixels past the edge of the view that still count as seen. */
export const VIEW_MARGIN = 64;

/**
 * What the camera shows, or null for a camera that turns. A shake moves the
 * picture but not `worldView`, so a camera that shakes sees a little further.
 */
export function viewOf(camera: Phaser.Cameras.Scene2D.Camera): ViewBox | null {
  // Phaser's own types leave this one out.
  if ('rotation' in camera && camera.rotation !== 0) return null;
  const { x, y, width, height } = camera.worldView;
  const { isRunning, intensity } = camera.shakeEffect;
  const margin = VIEW_MARGIN + (isRunning ? Math.max(intensity.x * width, intensity.y * height) : 0);
  return { left: x - margin, top: y - margin, right: x + width + margin, bottom: y + height + margin };
}

/** The kinds that never draw past their own size, whatever way they are turned. */
const SIZED = new Set(['Image', 'Sprite', 'Arc', 'Ellipse', 'Text']);

/** A Graphics has no size, so whoever draws it has to say how far it goes. */
const REACH = new WeakMap<Phaser.GameObjects.GameObject, number>();

/** Nothing in this drawing is further than `distance` from its own position. */
export function drawsWithin(gfx: Phaser.GameObjects.Graphics, distance: number): void {
  REACH.set(gfx, distance);
}

type Placed = Phaser.GameObjects.Image;

/** False only if no part of the object can be in the box. */
export function reaches(object: Phaser.GameObjects.GameObject, box: ViewBox): boolean {
  const own = REACH.get(object);
  if (own === undefined && !SIZED.has(object.type)) return true;
  const o = object as Placed;
  // Anything fixed to the screen has its own idea of where it is, and a filter can draw outside its object.
  if (o.scrollFactorX !== 1 || o.scrollFactorY !== 1 || o.filters) return true;
  // From any point of an image to any other is less than its width and height together.
  const size = own === undefined ? Math.abs(o.displayWidth) + Math.abs(o.displayHeight) : own * Math.max(Math.abs(o.scaleX), Math.abs(o.scaleY));
  return o.x + size >= box.left && o.x - size <= box.right && o.y + size >= box.top && o.y - size <= box.bottom;
}

/** Makes every camera of a scene skip what it cannot see. */
export function cullToView(cameras: Phaser.Cameras.Scene2D.CameraManager): void {
  cameras.getVisibleChildren = (children, camera) => {
    const box = viewOf(camera);
    return children.filter((child) => child.willRender(camera) && (box === null || reaches(child, box)));
  };
}

interface Piece extends ViewBox {
  readonly commands: readonly unknown[];
}

/** How far the camera goes before the pieces are picked again. */
const STEP = 128;

/**
 * A large drawing that never changes. Phaser cuts a Graphics into triangles
 * again for every frame, so this one holds only the shapes in view. It has the
 * methods of Graphics, and each shape is kept with the box around it.
 */
export class StillDrawing {
  private readonly pieces: Piece[] = [];
  private fill: [number, number] = [0, 1];
  private line: [number, number, number] = [1, 0, 1];
  private path: { x: number; y: number }[] = [];
  private seen = '';

  constructor(private readonly gfx: Phaser.GameObjects.Graphics) {
    const willRender = gfx.willRender.bind(gfx);
    // Phaser asks this once the camera has settled for the frame, and right before it draws.
    gfx.willRender = (camera) => {
      this.pick(viewOf(camera));
      return willRender(camera);
    };
  }

  fillStyle(color: number, alpha = 1): void {
    this.fill = [color, alpha];
  }

  lineStyle(width: number, color: number, alpha = 1): void {
    this.line = [width, color, alpha];
  }

  fillRect(x: number, y: number, width: number, height: number): void {
    this.filled({ left: x, top: y, right: x + width, bottom: y + height }, (g) => g.fillRect(x, y, width, height));
  }

  fillEllipse(x: number, y: number, width: number, height: number): void {
    this.filled({ left: x - width / 2, top: y - height / 2, right: x + width / 2, bottom: y + height / 2 }, (g) => g.fillEllipse(x, y, width, height));
  }

  fillCircle(x: number, y: number, radius: number): void {
    this.filled({ left: x - radius, top: y - radius, right: x + radius, bottom: y + radius }, (g) => fillSmallCircle(g, x, y, radius));
  }

  strokeRect(x: number, y: number, width: number, height: number): void {
    this.stroked([{ x, y }, { x: x + width, y: y + height }], (g) => g.strokeRect(x, y, width, height));
  }

  beginPath(): void {
    this.path = [];
  }

  moveTo(x: number, y: number): void {
    this.path.push({ x, y });
  }

  lineTo(x: number, y: number): void {
    this.path.push({ x, y });
  }

  strokePath(): void {
    const { path } = this;
    this.stroked(path, (g) => {
      g.beginPath();
      path.forEach(({ x, y }, i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.strokePath();
    });
  }

  private filled(box: ViewBox, draw: (g: Phaser.GameObjects.Graphics) => void): void {
    this.gfx.fillStyle(...this.fill);
    this.keep(box, draw);
  }

  private stroked(points: readonly { x: number; y: number }[], draw: (g: Phaser.GameObjects.Graphics) => void): void {
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const [width] = this.line;
    this.gfx.lineStyle(...this.line);
    this.keep({ left: Math.min(...xs) - width, top: Math.min(...ys) - width, right: Math.max(...xs) + width, bottom: Math.max(...ys) + width }, draw);
  }

  /** Takes the commands that Phaser wrote for one shape, the style before it included. */
  private keep(box: ViewBox, draw: (g: Phaser.GameObjects.Graphics) => void): void {
    draw(this.gfx);
    this.pieces.push({ ...box, commands: this.gfx.commandBuffer.splice(0) });
    this.seen = '';
  }

  private pick(view: ViewBox | null): void {
    const [left, top, right, bottom] = view
      ? [Math.floor(view.left / STEP), Math.floor(view.top / STEP), Math.ceil(view.right / STEP), Math.ceil(view.bottom / STEP)].map((n) => n * STEP)
      : [-Infinity, -Infinity, Infinity, Infinity];
    const seen = `${left} ${top} ${right} ${bottom}`;
    if (seen === this.seen) return;
    this.seen = seen;
    const { commandBuffer } = this.gfx;
    commandBuffer.length = 0;
    // In the order they were drawn, because the later ones lie on top.
    for (const p of this.pieces) {
      if (p.right < left || p.left > right || p.bottom < top || p.top > bottom) continue;
      for (const c of p.commands) commandBuffer.push(c);
    }
  }
}
