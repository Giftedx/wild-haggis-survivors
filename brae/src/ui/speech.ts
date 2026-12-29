/** One speech bubble at a time, over whoever said it. It's only patter: nothing you need to know is ever said here. */
import type { Sim, SimEvent } from '../sim/sim.ts';
import { say } from './say.ts';
import { BOSS_SAYS, CHATTER, FLYING } from './words.ts';

type Spot = { x: number; y: number; z: number };
type Where = (x: number, y: number, z: number) => { x: number; y: number } | null;

export class Speech {
  readonly el = document.createElement('div');
  private left = 0;
  private quiet = 3;
  private who: Spot | null = null;
  private high = 2.4;
  private half = 100;
  private tall = 40;
  private corner: { width: number; height: number; rect: DOMRect } | null = null;
  private readonly heard: string[] = [];

  constructor() {
    this.el.className = 'bubble';
    this.el.setAttribute('aria-hidden', 'true');
  }
  hush(): void {
    this.left = 0;
    this.quiet = 3;
    this.who = null;
    this.el.classList.remove('on');
  }
  /** Somebody important cuts in on whoever was talking. */
  private say(text: string, who: Spot, high: number, hold = 2.4): void {
    this.who = who;
    this.high = high;
    this.left = hold;
    this.quiet = 3.5 + Math.random() * 4;
    this.el.textContent = say(text);
    this.corner = null;
    this.el.classList.remove('on');
  }
  /** Something from the list that hasn't been said lately. */
  private fresh(all: readonly string[]): string | null {
    const left = all.filter((t) => !this.heard.includes(t));
    const t = left[Math.floor(Math.random() * left.length)];
    if (!t) return null;
    this.heard.push(t);
    if (this.heard.length > 26) this.heard.shift();
    return t;
  }

  onEvent(e: SimEvent, sim: Sim): void {
    const b = sim.boss;
    if (b) {
      const says = BOSS_SAYS[b.kind];
      const high = b.kind === 'cailleach' ? 6.6 : 5;
      if (e.t === 'arrives') this.say(says.comes, b, high, 3.2);
      else if (e.t === 'rage') this.say(says.rages, b, high, 3);
      else if ((e.t === 'thaw' || e.t === 'beached') && Math.random() < 0.6) this.say(says.soft, b, high);
    }
    if (e.t === 'warden' && sim.warden) this.say(this.fresh(CHATTER.warden!) ?? CHATTER.warden![0]!, sim.warden.who, 3.6, 2.6);
    else if (e.t === 'kill' && this.left <= 0 && this.quiet < 2 && Math.random() < 0.08 && ['tourist', 'walker', 'bather', 'guide'].includes(e.kind)) {
      const t = this.fresh(FLYING);
      if (t) this.say(t, { x: e.x + e.vx * 0.25, y: e.y + 2, z: e.z + e.vz * 0.25 }, 1.5, 1.3);
    }
  }

  /** `told` is the game's own message, which nobody talks over. */
  frame(sim: Sim, dt: number, where: Where, told: Element | null, corner: Element): void {
    this.left -= dt;
    this.quiet -= dt;
    if (this.left <= 0 && this.quiet <= 0 && !sim.over) {
      this.quiet = 1;
      // Near enough to matter, far enough that he isn't on top of them.
      const near = sim.enemies.filter((e) => CHATTER[e.kind] && e.hp > 0 && Math.abs(e.x - sim.x) < 17 && Math.abs(e.z - sim.z) < 11 && Math.hypot(e.x - sim.x, e.z - sim.z) > 5);
      const e = near[Math.floor(Math.random() * near.length)];
      const t = e && this.fresh(CHATTER[e.kind]!);
      if (e && t) this.say(t, e, e.kind === 'guide' ? 4 : e.big > 1 ? 4.6 : 2.7);
    }
    const { who } = this;
    // Nobody finishes a sentence in mid-air.
    if (who && 'hp' in who && (who as { hp: number }).hp <= 0 && !sim.over) this.left = Math.min(this.left, 0.15);
    let at = who && this.left > 0 && !sim.over ? where(who.x, who.y + this.high, who.z) : null;
    // Measure once per line and again if the player turns the screen.
    if (at && (this.corner?.width !== innerWidth || this.corner.height !== innerHeight)) {
      this.half = this.el.offsetWidth / 2 + 8;
      this.tall = this.el.offsetHeight + 4;
      this.corner = { width: innerWidth, height: innerHeight, rect: corner.getBoundingClientRect() };
    }
    const r = this.corner?.rect;
    const right = at && r && at.y - this.tall < r.bottom && at.y + 10 > r.top ? r.left : innerWidth;
    if (right < 2 * this.half) at = null;
    const x = at ? Math.max(this.half, Math.min(right - this.half, at.x)) : 0;
    if (at && told) {
      const r = told.getBoundingClientRect();
      if (x + this.half > r.left && x - this.half < r.right && at.y + 10 > r.top && at.y - this.tall < r.bottom) at = null;
    }
    this.el.classList.toggle('on', at !== null);
    if (at) this.el.style.transform = `translate(${x.toFixed(0)}px, ${at.y.toFixed(0)}px) translate(-50%, -100%)`;
  }
}
