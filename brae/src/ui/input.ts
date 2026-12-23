/** Keyboard, mouse, touch and gamepad, boiled down to one direction and one button. */
import type { Input } from '../sim/sim.ts';
import { jobsOf, KEYS } from './keys.ts';
import type { Job } from './keys.ts';

const WAYS: Partial<Record<Job, readonly [number, number]>> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const REACH = 52;
export type PadButton = 'a' | 'b' | 'start' | 'up' | 'down' | 'left' | 'right';
/** The buttons that mean something, by their number on a standard gamepad. */
const PAD: Record<number, PadButton> = { 0: 'a', 1: 'b', 9: 'start', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const pad = (): Gamepad | null | undefined => navigator.getGamepads?.().find((g) => g?.connected);

export class Controls {
  private readonly held = new Set<string>();
  private leapAt = -1e9;
  private leapHeld = false;
  /** Not yet seen by the game, so a slow frame can't swallow a tap. */
  private leapNew = false;
  private stick: { id: number; x: number; y: number; dx: number; dy: number; mouse: boolean } | null = null;
  private fingers = false;
  private padBefore: boolean[] = [];
  /** Turned off while a menu is open, so nothing runs on underneath. */
  live = false;
  jobs: Record<string, Job> = jobsOf(KEYS);
  onTouch: () => void = () => {};
  onPad: (button: PadButton) => void = () => {};
  /** What he was last played with, so the words on screen can match. */
  hands: 'keys' | 'touch' | 'pad' = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys';
  onHands: () => void = () => {};

  constructor(canvas: HTMLCanvasElement) {
    addEventListener('keydown', (e) => {
      this.use('keys');
      const job = this.jobs[e.code];
      // Remembered even while a card is up. If the key is still down afterwards, he should still be running.
      if (job && WAYS[job] && !e.metaKey && !e.ctrlKey) {
        this.held.add(e.code);
        if (this.live) e.preventDefault();
      } else if (this.live && job === 'leap') {
        if (!e.repeat) this.leap(true);
        e.preventDefault();
      }
    });
    addEventListener('keyup', (e) => {
      this.held.delete(e.code);
      // A Mac never says when a letter comes up while Command is down.
      if (e.key === 'Meta') this.held.clear();
      if (this.jobs[e.code] === 'leap') this.leapHeld = false;
    });
    addEventListener('blur', () => this.clear());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      this.fingers = e.pointerType === 'touch';
      if (this.fingers) { this.use('touch'); this.onTouch(); }
      if (!this.live) return;
      // A second finger anywhere leaps, and so does the right mouse button.
      if (this.stick || e.button === 2) {
        this.leap(true);
        return;
      }
      const mouse = e.pointerType === 'mouse';
      this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, mouse };
      if (mouse) this.point(e);
      try { canvas.setPointerCapture(e.pointerId); } catch { /* already gone */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      const s = this.stick;
      if (!s || s.id !== e.pointerId) return;
      if (s.mouse) return this.point(e);
      s.dx = (e.clientX - s.x) / REACH;
      s.dy = (e.clientY - s.y) / REACH;
      const n = Math.hypot(s.dx, s.dy);
      if (n > 1) {
        // The base trails the thumb, so turning back is always a short move.
        s.x += (s.dx - s.dx / n) * REACH;
        s.y += (s.dy - s.dy / n) * REACH;
        s.dx /= n;
        s.dy /= n;
      }
    });
    const up = (e: PointerEvent): void => {
      if (this.stick?.id === e.pointerId) this.stick = null;
      this.leapHeld = false;
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }
  private point(e: PointerEvent): void {
    const s = this.stick!;
    const x = e.clientX - innerWidth / 2;
    const y = e.clientY - innerHeight * 0.53;
    const n = Math.max(40, Math.hypot(x, y));
    s.dx = x / n;
    s.dy = y / n;
  }
  leap(held = false): void {
    this.leapAt = performance.now();
    this.leapNew = true;
    this.leapHeld = held;
  }
  private use(hands: 'keys' | 'touch' | 'pad'): void {
    if (this.hands === hands) return;
    this.hands = hands;
    this.onHands();
  }
  private clear(): void {
    this.held.clear();
    this.stick = null;
    this.rest();
  }
  /** Forget any leap, for when a menu opens or shuts. Whichever way he was going, he is going still. */
  rest(): void {
    this.leapHeld = this.leapNew = false;
    this.leapAt = -1e9;
  }
  get thumb(): { x: number; y: number; dx: number; dy: number } | null {
    const s = this.stick;
    return s && !s.mouse ? { x: s.x, y: s.y, dx: s.dx * REACH, dy: s.dy * REACH } : null;
  }
  read(): Input {
    let x = 0;
    let z = 0;
    for (const k of this.held) {
      const way = WAYS[this.jobs[k]!];
      x += way?.[0] ?? 0;
      z += way?.[1] ?? 0;
    }
    if (this.stick) {
      x = this.stick.dx;
      z = this.stick.dy;
    }
    let press = false;
    const p = pad();
    if (p) {
      const on = (i: number): number => (p.buttons[i]?.pressed ? 1 : 0);
      if (on(12) + on(13) + on(14) + on(15)) {
        x = on(15) - on(14);
        z = on(13) - on(12);
      }
      if (Math.hypot(p.axes[0] ?? 0, p.axes[1] ?? 0) > 0.25) {
        x = p.axes[0]!;
        z = p.axes[1]!;
      }
      press = p.buttons[0]?.pressed ?? false;
    }
    const n = Math.hypot(x, z);
    if (n > 1) {
      x /= n;
      z /= n;
    }
    // A press just before landing still counts.
    const tapped = this.leapNew;
    this.leapNew = false;
    return { x, z, leap: press || tapped || this.leapHeld || performance.now() - this.leapAt < 140 };
  }
  /** Whatever he was last played with is what shakes. */
  buzz(ms: number, hard: number): void {
    const p = pad();
    if (p) void p.vibrationActuator?.playEffect('dual-rumble', { duration: ms * 2, strongMagnitude: hard, weakMagnitude: hard * 0.6 })?.catch(() => { /* not this one */ });
    else if (this.fingers) navigator.vibrate?.(ms);
  }
  /** Gamepad buttons for the menus. */
  poll(): void {
    const p = pad();
    if (!p) return;
    const now = p.buttons.map((b) => b.pressed);
    const [x = 0, y = 0] = p.axes;
    // The stick works the menus as well. A little one way isn't enough, or a tired stick would wander about by itself.
    now[12] ||= y < -0.6; now[13] ||= y > 0.6; now[14] ||= x < -0.6; now[15] ||= x > 0.6;
    if (now.some(Boolean)) this.use('pad');
    for (const [i, name] of Object.entries(PAD)) if (now[+i] && !this.padBefore[+i]) this.onPad(name);
    this.padBefore = now;
  }
}
