/** Keyboard, mouse, touch and gamepad, boiled down to one direction and one button. */
import type { Input } from '../sim/sim.ts';
import { jobsOf, KEYS } from './keys.ts';
import type { Job } from './keys.ts';

const WAYS: Partial<Record<Job, readonly [number, number]>> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const REACH = 52;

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
  onPad: (button: 'a' | 'start' | 'left' | 'right') => void = () => {};

  constructor(canvas: HTMLCanvasElement) {
    addEventListener('keydown', (e) => {
      if (!this.live) return;
      const job = this.jobs[e.code];
      if (job && WAYS[job]) {
        this.held.add(e.code);
        e.preventDefault();
      } else if (job === 'leap') {
        if (!e.repeat) this.leap(true);
        e.preventDefault();
      }
    });
    addEventListener('keyup', (e) => {
      this.held.delete(e.code);
      if (this.jobs[e.code] === 'leap') this.leapHeld = false;
    });
    addEventListener('blur', () => this.clear());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      this.fingers = e.pointerType === 'touch';
      if (this.fingers) this.onTouch();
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
  clear(): void {
    this.held.clear();
    this.stick = null;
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
    let pad = false;
    const p = navigator.getGamepads?.().find((g) => g?.connected);
    if (p) {
      if (Math.hypot(p.axes[0] ?? 0, p.axes[1] ?? 0) > 0.25) {
        x = p.axes[0]!;
        z = p.axes[1]!;
      }
      pad = p.buttons[0]?.pressed ?? false;
    }
    const n = Math.hypot(x, z);
    if (n > 1) {
      x /= n;
      z /= n;
    }
    // A press just before landing still counts.
    const tapped = this.leapNew;
    this.leapNew = false;
    return { x, z, leap: pad || tapped || this.leapHeld || performance.now() - this.leapAt < 140 };
  }
  /** Whatever he was last played with is what shakes. */
  buzz(ms: number, hard: number): void {
    const p = navigator.getGamepads?.().find((g) => g?.connected);
    if (p) void p.vibrationActuator?.playEffect('dual-rumble', { duration: ms * 2, strongMagnitude: hard, weakMagnitude: hard * 0.6 })?.catch(() => { /* not this one */ });
    else if (this.fingers) navigator.vibrate?.(ms);
  }
  /** Gamepad buttons for the menus. */
  poll(): void {
    const p = navigator.getGamepads?.().find((g) => g?.connected);
    if (!p) return;
    const names = { 0: 'a', 9: 'start', 14: 'left', 15: 'right' } as const;
    const now = p.buttons.map((b) => b.pressed);
    for (const [i, name] of Object.entries(names)) if (now[+i] && !this.padBefore[+i]) this.onPad(name);
    this.padBefore = now;
  }
}
