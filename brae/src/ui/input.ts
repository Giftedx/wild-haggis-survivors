/** Keyboard, mouse, touch and gamepad, boiled down to one direction and one button for each of them. */
import type { Input } from '../sim/sim.ts';
import { jobsOf, KEYS, pairOf } from './keys.ts';
import type { Job, Keys } from './keys.ts';

const WAYS: Partial<Record<Job, readonly [number, number]>> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const REACH = 52;
export type PadButton = 'a' | 'b' | 'start' | 'up' | 'down' | 'left' | 'right';
/** The buttons that mean something, by their number on a standard gamepad. */
const PAD: Record<number, PadButton> = { 0: 'a', 1: 'b', 9: 'start', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const pads = (): Gamepad[] => {
  // A page that puts the game in a frame can forbid gamepads, and then even asking is an error.
  try { return [...(navigator.getGamepads?.() ?? [])].filter((g): g is Gamepad => !!g?.connected); } catch { return []; }
};
export interface Thumb { x: number; y: number; dx: number; dy: number }

/** What one player is asking for. */
class Hand {
  jobs: Record<string, Job> = {};
  leapAt = -1e9;
  // A key and a second finger can both be holding Leap.
  readonly leaps = new Set<string | number>();
  /** Not yet seen by the game, so a slow frame can't swallow a tap. */
  leapNew = false;
  /** A is still down from working a menu, so it doesn't count till it has been let go. */
  padSpent = false;
  stick: { id: number; x: number; y: number; dx: number; dy: number; mouse: boolean; from: number; far: number } | null = null;
  leap(source?: string | number): void {
    this.leapAt = performance.now();
    this.leapNew = true;
    if (source !== undefined) this.leaps.add(source);
  }
  rest(): void {
    this.leaps.clear();
    this.leapNew = false;
    this.padSpent = true;
    this.leapAt = -1e9;
  }
}

export class Controls {
  private readonly held = new Set<string>();
  private readonly both = [new Hand(), new Hand()] as const;
  private fingers = false;
  private readonly padBefore = new Map<number, boolean[]>();
  private connected: Gamepad[] = [];
  /** Turned off while a menu is open, so nothing runs on underneath. */
  live = false;
  /** Two of them playing. */
  private pair = false;
  private keys: Keys = KEYS;
  onTouch: () => void = () => {};
  onPad: (button: PadButton) => void = () => {};
  /** What he was last played with, so the words on screen can match. */
  hands: 'keys' | 'touch' | 'pad' = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys';
  onHands: () => void = () => {};
  /** Where he is on the screen, so the mouse can lead him from there. */
  him: () => { x: number; y: number } | null = () => null;

  constructor(canvas: HTMLCanvasElement) {
    this.set(KEYS, false);
    addEventListener('keydown', (e) => {
      this.use('keys');
      // Held down since before the cards came up, it would take one for you.
      if (e.repeat && (e.code === 'Enter' || e.code === 'Space')) e.preventDefault();
      for (const h of this.both) {
        const job = h.jobs[e.code];
        // Remembered even while a card is up. If the key is still down afterwards, he should still be running.
        if (job && WAYS[job] && !e.metaKey && !e.ctrlKey) {
          this.held.add(e.code);
          if (this.live) e.preventDefault();
        } else if (this.live && job === 'leap' && !e.ctrlKey && !e.metaKey && !e.altKey) {
          if (!e.repeat) h.leap(e.code);
          e.preventDefault();
        }
      }
    });
    addEventListener('keyup', (e) => {
      this.held.delete(e.code);
      // A Mac never says when a letter comes up while Command is down.
      if (e.key === 'Meta') {
        this.held.clear();
        for (const h of this.both) for (const source of h.leaps) if (typeof source === 'string') h.leaps.delete(source);
      }
      for (const h of this.both) h.leaps.delete(e.code);
    });
    addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.clear(); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      this.fingers = e.pointerType === 'touch';
      if (this.fingers) { this.use('touch'); this.onTouch(); }
      if (!this.live) return;
      // Sharing a screen, each has the half they are sitting at.
      const h = this.both[this.halves && this.fingers && e.clientX > innerWidth / 2 ? 1 : 0];
      // A second finger anywhere leaps, and so does the right mouse button.
      if (h.stick || e.button === 2) {
        h.leap(e.pointerId);
        return;
      }
      const mouse = e.pointerType === 'mouse';
      h.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, mouse, from: performance.now(), far: 0 };
      try { canvas.setPointerCapture(e.pointerId); } catch { /* already gone */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' && e.button >= 0) this.second(e);
      for (const h of this.both) {
        const s = h.stick;
        if (!s || s.id !== e.pointerId) continue;
        if (s.mouse) { s.x = e.clientX; s.y = e.clientY; continue; }
        s.dx = (e.clientX - s.x) / REACH;
        s.dy = (e.clientY - s.y) / REACH;
        const n = Math.hypot(s.dx, s.dy);
        s.far = Math.max(s.far, n);
        if (n > 1) {
          // The base trails the thumb, so turning back is always a short move.
          s.x += (s.dx - s.dx / n) * REACH;
          s.y += (s.dy - s.dy / n) * REACH;
          s.dx /= n;
          s.dy /= n;
        }
      }
    });
    const up = (e: PointerEvent): void => {
      for (const h of this.both) {
        const s = h.stick;
        if (s?.id === e.pointerId) {
          h.stick = null;
          // There's no room for two Leap buttons, so a tap does it.
          if (this.pair && this.live && !s.mouse && e.type === 'pointerup' && s.far < 0.3 && performance.now() - s.from < 260) h.leap();
        }
        h.leaps.delete(e.pointerId);
      }
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    canvas.addEventListener('lostpointercapture', up);
  }
  /** While one mouse button is down, the browser reports any other as a kind of move. */
  private second(e: PointerEvent): void {
    const h = this.both[0];
    const down = (e.buttons & (e.button === 0 ? 1 : e.button === 2 ? 2 : 0)) !== 0;
    if (e.button === 2) {
      if (down && this.live) h.leap(e.pointerId);
      else h.leaps.delete(e.pointerId);
    } else if (e.button === 0) {
      if (!down && h.stick?.mouse) h.stick = null;
      else if (down && this.live) h.stick ??= { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, mouse: true, from: performance.now(), far: 0 };
    }
  }
  /** Whose keys are whose. */
  set(keys: Keys, pair: boolean): void {
    this.keys = keys;
    this.pair = pair;
    const { mine, pals } = pair ? pairOf(keys) : { mine: jobsOf(keys), pals: {} };
    this.both[0].jobs = mine;
    this.both[1].jobs = pals;
  }
  setPair(on: boolean): void {
    if (on === this.pair) return;
    this.clear();
    this.set(this.keys, on);
  }
  /** Is this the key that stops everything? */
  pauses(code: string): boolean {
    return this.both[0].jobs[code] === 'pause';
  }
  /** With a gamepad in the room, whoever is on the glass can have all of it. */
  private get halves(): boolean {
    return this.pair && !this.connected.length;
  }
  leap(): void {
    this.both[0].leap();
  }
  private use(hands: 'keys' | 'touch' | 'pad'): void {
    if (this.hands === hands) return;
    this.hands = hands;
    this.onHands();
  }
  private clear(): void {
    this.held.clear();
    for (const h of this.both) h.stick = null;
    this.rest();
  }
  /** Forget any leap, for when a menu opens or shuts. Whichever way he was going, he is going still. */
  rest(): void {
    for (const h of this.both) h.rest();
  }
  /** Where the thumbs are, one for each player who is using one. */
  get thumbs(): (Thumb | null)[] {
    return this.both.map(({ stick: s }) => (s && !s.mouse ? { x: s.x, y: s.y, dx: s.dx * REACH, dy: s.dy * REACH } : null));
  }
  /** One gamepad between two is for his pal. With two they have one each. */
  private padFor(who: 0 | 1): Gamepad | undefined {
    const all = this.connected;
    if (!this.pair) return who ? undefined : all[0];
    return all.length > 1 ? all[who] : who ? all[0] : undefined;
  }
  read(who: 0 | 1 = 0): Input {
    const h = this.both[who];
    let x = 0;
    let z = 0;
    for (const k of this.held) {
      const way = WAYS[h.jobs[k]!];
      x += way?.[0] ?? 0;
      z += way?.[1] ?? 0;
    }
    const s = h.stick;
    if (s?.mouse) {
      const at = this.him() ?? { x: innerWidth / 2, y: innerHeight * 0.53 };
      const n = Math.max(40, Math.hypot(s.x - at.x, s.y - at.y));
      x = (s.x - at.x) / n;
      z = (s.y - at.y) / n;
    } else if (s) {
      x = s.dx;
      z = s.dy;
    }
    let press = false;
    const p = this.padFor(who);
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
      press = !h.padSpent && !!p.buttons[0]?.pressed;
    }
    const n = Math.hypot(x, z);
    if (n > 1) {
      x /= n;
      z /= n;
    }
    // A press just before landing still counts.
    const tapped = h.leapNew;
    h.leapNew = false;
    return { x, z, leap: press || tapped || h.leaps.size > 0 || performance.now() - h.leapAt < 140 };
  }
  /** Whatever he was last played with is what shakes. */
  buzz(ms: number, hard: number): void {
    const all = this.connected;
    for (const p of this.pair ? all : all.slice(0, 1)) void p.vibrationActuator?.playEffect('dual-rumble', { duration: ms * 2, strongMagnitude: hard, weakMagnitude: hard * 0.6 })?.catch(() => { /* not this one */ });
    if (!all.length && this.fingers) navigator.vibrate?.(ms);
  }
  /** Gamepad buttons for the menus. Any of them will do. */
  poll(): void {
    // One browser read for menus, both players and all simulation ticks in this frame.
    this.connected = pads();
    for (const index of this.padBefore.keys()) {
      if (!this.connected.some(p => p.index === index)) this.padBefore.delete(index);
    }
    for (const p of this.connected) {
      const now = p.buttons.map((b) => b.pressed);
      const [x = 0, y = 0] = p.axes;
      // The stick works the menus as well. A little one way isn't enough, or a tired stick would wander about by itself.
      now[12] ||= y < -0.6; now[13] ||= y > 0.6; now[14] ||= x < -0.6; now[15] ||= x > 0.6;
      if (now.some(Boolean)) this.use('pad');
      const was = this.padBefore.get(p.index) ?? [];
      // Several polls can fall between ticks. Remember short taps and releases
      // here, before a menu action can consume this same press with rest().
      const hand = this.padFor(0) === p ? this.both[0] : this.padFor(1) === p ? this.both[1] : undefined;
      if (hand) {
        if (!now[0]) hand.padSpent = false;
        else if (!was[0] && !hand.padSpent && this.live) hand.leapNew = true;
      }
      for (const [i, name] of Object.entries(PAD)) if (now[+i] && !was[+i]) this.onPad(name);
      this.padBefore.set(p.index, now);
    }
  }
}
