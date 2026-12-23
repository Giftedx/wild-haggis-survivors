/**
 * The whole game, with no graphics in it. Feed it one input per tick and read
 * the state back. The browser draws it; the balance script plays it hundreds of
 * times without drawing anything.
 */
import { bossGap, bossSpot, hitBoss, newBoss, stepBoss, thaw } from './bosses.ts';
import type { Boss } from './bosses.ts';
import {
  arrivals, BOSS_AT, BREEDS, CARDS, CARD_KEYS, CHIEF, CROWD_MAX, DREICH, ENEMIES, FIRE_MIGHT, GREAT, HAGGIS, LATE, MERCY, oatsFor, PAIR, PASSIVE_MAX, PIE, PIECE, REEL, sting, STREAK, TICK, TIDE,
  toughness, WARDEN, WEAPON_MAX, WEAPON_SLOTS, WIND,
} from './data.ts';
import type { BargainKey, Breed, BreedId, CardKey, ChiefKind, EnemyKind, PassiveKey, TwistKey, WeaponKey } from './data.ts';
import { Rng } from './rng.ts';
import { hillAt, PLACES, terrain, WATER_Y, WORLD_R } from './terrain.ts';
import type { BossKind, Hill, Place, PlaceId, Terrain } from './terrain.ts';
import { goOut, stepTide } from './tide.ts';
import type { Tide } from './tide.ts';
import { stepVisits, strike } from './visits.ts';
import { pibroch, stepWeapons } from './weapons.ts';

/** Surely further than `r`? Most things are, and this is far cheaper than finding out how far. */
export const beyond = (dx: number, dz: number, r: number): boolean => dx * dx + dz * dz > r * r * 1.000001;

export interface Input {
  /** Wanted direction on screen, length 0 to 1. */
  x: number;
  z: number;
  leap: boolean;
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  z: number;
  px: number;
  py: number;
  pz: number;
  heading: number;
  hp: number;
  r: number;
  /** Seconds left of the white flash after a hit. */
  flash: number;
  kx: number;
  kz: number;
  phase: number;
  mode: 'walk' | 'aim' | 'charge' | 'rest';
  t: number;
  ax: number;
  az: number;
  /** Claymore grace, so one pass of the blade is one hit. */
  cut: number;
  /** The same for being run into, so a blade in the way never saves them from his heid. */
  bump: number;
  /** Which go of his last sent them flying. Each counts once a go. */
  tag: number;
  hurry: number;
  /** Speed of anything that slides rather than walks. */
  pace: number;
  /** How many times the usual size. */
  big: number;
}

export interface RunOptions {
  place: PlaceId;
  breed: BreedId;
  dreich: boolean;
  /** Cards not found yet, so never offered. */
  locked: readonly CardKey[];
  /** How many times this run you can ask for different cards. */
  swaps: number;
  /** Is there a piece in his pocket? */
  piece: boolean;
  twist: TwistKey | null;
  /** Everything hurts half as much. */
  gentle: boolean;
  /** Two of them, with their short legs on opposite sides. */
  pair: boolean;
}

/** All that belongs to one haggis and not to the other. Health, cards and fires are for both. */
export interface Runner {
  breed: Breed;
  x: number; z: number; y: number;
  px: number; pz: number; py: number;
  vx: number; vz: number; vy: number;
  heading: number;
  airborne: boolean;
  airFrom: number;
  stride: number; wobble: number; tumble: number; dizzy: number; grace: number;
  leapWait: number; leapsLeft: number; leapHeld: boolean;
  fit: number; slope: number;
  hill: number; lapAngle: number; lapStart: number; lapLast: number;
  roll: number; go: number; rollEnds: number;
  wait: Record<WeaponKey, number>;
  blade: number; pipesLeft: number; scorch: number;
}
const OWN = [
  'breed', 'x', 'z', 'y', 'px', 'pz', 'py', 'vx', 'vz', 'vy', 'heading', 'airborne', 'airFrom', 'stride', 'wobble', 'tumble', 'dizzy', 'grace', 'leapWait', 'leapsLeft', 'leapHeld',
  'fit', 'slope', 'hill', 'lapAngle', 'lapStart', 'lapLast', 'roll', 'go', 'rollEnds', 'wait', 'blade', 'pipesLeft', 'scorch',
] as const satisfies readonly (keyof Runner)[];
const STILL: Input = { x: 0, z: 0, leap: false };

export interface Wave {
  x: number;
  z: number;
  r: number;
  max: number;
  speed: number;
  damage: number;
  push: number;
  kind: 'lap' | 'pipes' | 'thump' | 'broom';
  /** Has it had its first moment? Whatever is standing right in the middle is caught by that one. */
  begun?: boolean;
  /** From a fire he has only just been round. It doesn't reach a boss's heart twice. */
  stale?: boolean;
}
export interface Dart { x: number; y: number; z: number; vx: number; vz: number; life: number; damage: number; splits: number; seen: number; seek: boolean }
export interface Caber { x: number; y: number; z: number; vx: number; vz: number; life: number; damage: number; half: number; spin: number; seen: Set<number>; busAt: number }
export interface Bottle { x0: number; z0: number; y0: number; x1: number; z1: number; t: number; time: number }
export interface Fire { x: number; z: number; r: number; life: number; tick: number; damage: number }
export interface Net { x: number; y: number; z: number; vx: number; vz: number; life: number }
export interface Oat { x: number; z: number; vx: number; vz: number; value: number; t: number; pulled: boolean; food: boolean }

export interface Ball { x: number; y: number; z: number; vx: number; vz: number; life: number; damage: number; bounces: number; last: number }
export interface Dog { x: number; z: number; px: number; pz: number; heading: number; wait: number; prey: number; speed: number }
/** Frost running out along the ground. Jump it. `hit` is who it has caught: 1 him, 2 his pal, 3 the both of them. */
export interface Ring { x: number; z: number; r: number; max: number; hit: number }
/** Hail about to land. */
export interface Mark { x: number; z: number; t: number }

export type SimEvent =
  | { t: 'kill'; kind: EnemyKind; id: number; big: boolean; x: number; y: number; z: number; vx: number; vz: number; heading: number }
  | { t: 'lap'; hill: number; first: boolean; x: number; z: number }
  | { t: 'hit'; x: number; y: number; z: number; big: boolean }
  | { t: 'hurt'; amount: number; x: number; z: number }
  | { t: 'pipes' | 'caber' | 'dart' | 'lob' | 'smash' | 'leap' | 'land' | 'tumble' | 'ram' | 'net'; x: number; z: number; v: number }
  | { t: 'oat'; food: boolean }
  | { t: 'level' | 'allcairns' | 'arrives' | 'busaim' | 'buscharge' | 'beached' | 'win' | 'dead' | 'fulltilt' | 'wobble' | 'gustwarn' | 'gust' | 'slam' | 'hail' | 'snuffing' | 'thaw' }
  | { t: 'snuff'; hill: number; x: number; z: number }
  | { t: 'warden' | 'doused' | 'saved'; hill: number; x: number; z: number }
  | { t: 'great'; card: WeaponKey }
  | { t: 'gran'; x: number; z: number }
  | { t: 'stones' | 'bargain' | 'piece' | 'pie' }
  | { t: 'hailhit' | 'bark' | 'skelp'; x: number; z: number }
  | { t: 'tidein' | 'tideout' | 'rage' | 'stayout' | 'gift' }
  | { t: 'chief' | 'chiefdown'; kind: ChiefKind; x: number; z: number }
  | { t: 'streak'; n: number }
  | { t: 'reel'; n: number; full: boolean; x: number; z: number }
  | { t: 'reelend'; n: number }
  | { t: 'meet'; x: number; z: number; whole: boolean }
  | { t: 'moment'; key: Moment };
export type Moment = 'midges' | 'party' | 'coos' | 'crows' | 'skiers' | 'gulls' | 'partans';

const CELL = 3;
const CELLS = 90;
const HALF = (CELL * CELLS) / 2;

export class Sim implements Runner {
  readonly rng: Rng;
  readonly place: Place;
  readonly ground: Terrain;
  readonly hills: readonly Hill[];
  breed: Breed;
  readonly dreich: boolean;
  private readonly locked: readonly CardKey[];
  time = 0;
  over: '' | 'dead' | 'won' = '';
  offer: CardKey[] | null = null;
  /** What the stones are offering. */
  bargain: BargainKey[] | null = null;
  events: SimEvent[] = [];

  // --- the haggis
  x: number; z: number; y: number;
  px: number; pz: number; py: number;
  vx = 0; vz = 0; vy = 0;
  heading = -Math.PI / 2;
  airborne = false;
  airFrom = 0;
  hp: number;
  maxHp: number;
  /** 0 to 1. Built by running with the hill on your short-legged side. */
  stride = 0;
  /** 0 to 1. At 1 the legs go. */
  wobble = 0;
  tumble = 0;
  dizzy = 0;
  grace = 0;
  leapWait = 0;
  /** Leaps still to come before he has to touch down. */
  leapsLeft = 0;
  leapHeld = false;
  /** +1 = perfectly set for this slope, -1 = exactly wrong. */
  fit = 0;
  slope = 0;
  level = 1;
  oats = 0;

  /** The other one, if there are two of them. Everything about "him" in here is about whoever's turn it is. */
  pal: Runner | null = null;
  /** Whose turn it is: 0 him, 1 his pal. Always 0 between ticks. */
  turn: 0 | 1 = 0;
  /** Which side of him his pal is, as they go round the same hill, and how long since they last met. */
  private across = 0;
  private met = 9;

  // --- hills
  hill = -1;
  lapAngle = 0;
  lapStart = 0;
  lapLast = 0;
  readonly lit: boolean[];
  readonly heat: number[];
  /** The hills he has been round without stopping, in order, and how long he has to find his feet on another. */
  readonly reel: { hills: number[]; t: number; from: number } = { hills: [], t: 0, from: 1 };
  /** Has he had all six going at once yet? */
  moorWith = false;
  /** Whoever is on their way to put a fire out, and which one. */
  warden: { who: Enemy; hill: number; t: number } | null = null;

  // --- places to visit
  /** Seconds till Gran's next pie. 0 means it is on the step. */
  pie: number = PIE.first;
  readonly stones = { used: false, near: false, pal: false, turn: 0, from: 0, last: 0 };
  deal: BargainKey | null = null;
  /** Seconds of the Wild Hunt left. */
  hunt = 0;
  swaps: number;
  piece: boolean;
  readonly twist: TwistKey | null;
  /** Can be changed as he goes. */
  gentle: boolean;

  // --- kit
  readonly weapons = new Map<WeaponKey, number>();
  readonly passives = new Map<PassiveKey, number>();
  wait: Record<WeaponKey, number> = { thistle: 0.4, pipes: 0.5, caber: 0.5, whisky: 0.5, claymore: 0, shinty: 0.5, collie: 0 };
  blade = 0;
  pipesLeft = 0;
  /** Till the next lick of fire behind him. */
  scorch = 0;
  ticks = 0;

  enemies: Enemy[] = [];
  waves: Wave[] = [];
  darts: Dart[] = [];
  cabers: Caber[] = [];
  bottles: Bottle[] = [];
  fires: Fire[] = [];
  nets: Net[] = [];
  oatsOut: Oat[] = [];
  balls: Ball[] = [];
  dogs: Dog[] = [];
  rings: Ring[] = [];
  marks: Mark[] = [];
  boss: Boss | null = null;
  /** When the next one is due, how many are behind him, and which was last. */
  bossAt: number = BOSS_AT;
  /** When this day began. A new one starts if you stay out. */
  dawn = 0;
  beaten = 0;
  beat: BossKind | null = null;
  /** The big one, while it is about. */
  chief: { who: Enemy; max: number; kind: ChiefKind } | null = null;
  /** Cards owed to him for nothing. */
  gifts = 0;
  /** Is the offer in front of him one of those? */
  free = false;
  /** Folk bowled over since he got up to speed. */
  roll = 0;
  go = 1;
  rollEnds = 0;
  tide: Tide = { mode: 'out', t: TIDE.first, y: WATER_Y };
  /** Which way it is blowing, and how hard, right now. */
  wind = { x: 0, z: 0, mode: 'calm' as 'calm' | 'warn' | 'blow', t: WIND.first as number, angle: 0 };

  stats = { kills: 0, laps: 0, tumbles: 0, rams: 0, tilt: 0, taken: 0, crowd: 0, tumbled: 0, beached: 0, best: 0, streak: 0, pies: 0, bargains: 0, greats: 0, meets: 0, reel: 0, reels: 0, damage: {} as Record<string, number> };

  private nextId = 1;
  private due = 0;
  private guideAt = 62;
  private wardenAt: number = WARDEN.first;
  private said = new Set<string>();
  private cells = new Int32Array(CELLS * CELLS + 1);
  /** Where each cell's next one goes while sorting, and which cell each one is in. */
  private readonly at = new Int32Array(CELLS * CELLS + 1);
  private readonly where = new Int32Array(CROWD_MAX + 80);
  private order = new Int32Array(CROWD_MAX + 80);

  constructor(seed: number, run: Partial<RunOptions> = {}) {
    this.rng = new Rng(seed);
    this.place = PLACES[run.place ?? 'brae'];
    this.ground = terrain(this.place);
    this.hills = this.place.hills;
    this.breed = BREEDS[run.breed ?? 'classic'];
    this.dreich = run.dreich ?? false;
    this.locked = run.locked ?? [];
    this.swaps = run.swaps ?? 0;
    this.piece = run.piece ?? false;
    this.twist = run.twist ?? null;
    this.gentle = run.gentle ?? false;
    if (this.place.tidal) this.tide.y = TIDE.low;
    if (this.twist === 'gale') this.wind.t = 12;
    this.lit = this.hills.map(() => false);
    this.heat = this.hills.map(() => 0);
    this.hp = this.maxHp = this.breed.hp;
    this.x = this.px = this.place.start.x;
    this.z = this.pz = this.place.start.z;
    this.y = this.py = this.ground.height(this.x, this.z);
    this.weapons.set(this.breed.weapon, 1);
    if (this.twist === 'loaded') {
      const rest = CARD_KEYS.filter((k) => CARDS[k].weapon && k !== this.breed.weapon) as WeaponKey[];
      for (let i = 0; i < 2; i++) this.weapons.set(rest.splice(this.rng.int(rest.length), 1)[0]!, 1);
    }
    if (run.pair) {
      const own = Object.fromEntries(OWN.map((k) => [k, this[k]])) as unknown as Runner;
      // Whoever he is, his pal's legs are the other way about.
      this.pal = { ...own, breed: BREEDS[this.breed.side > 0 ? 'widdershins' : 'classic'], wait: { ...this.wait }, go: 1.5 };
      const { pal } = this;
      this.x = this.px = this.x - 1.6;
      pal.x = pal.px = pal.x + 1.6;
      this.y = this.py = this.ground.height(this.x, this.z);
      pal.y = pal.py = this.ground.height(pal.x, pal.z);
      for (const k of Object.keys(pal.wait) as WeaponKey[]) pal.wait[k] += 0.3;
      this.hp = this.maxHp = Math.max(this.hp, BREEDS.classic.hp) + PAIR.hp;
    }
  }

  // --- two of them -------------------------------------------------------
  /** Does something as his pal. All the rules below are written for one haggis, so they take turns at being him. */
  asPal<T>(what: () => T): T {
    this.exchange();
    const got = what();
    this.exchange();
    return got;
  }
  private exchange(): void {
    const me = this as unknown as Record<string, unknown>;
    const pal = this.pal as unknown as Record<string, unknown>;
    for (const k of OWN) {
      const v = me[k];
      me[k] = pal[k];
      pal[k] = v;
    }
    this.turn = this.turn ? 0 : 1;
  }
  /** Him, then his pal if he has one. */
  each(what: () => void): void {
    what();
    if (this.pal && !this.over) this.asPal(what);
  }
  /** Whichever of them is nearer. */
  closer(x: number, z: number): Runner {
    const { pal } = this;
    return pal && (pal.x - x) ** 2 + (pal.z - z) ** 2 < (this.x - x) ** 2 + (this.z - z) ** 2 ? pal : this;
  }
  /** The spot everything arrives round about, and how much further out it has to start to be out of sight. */
  get middle(): { x: number; z: number; out: number } {
    const { pal } = this;
    return pal ? { x: (this.x + pal.x) / 2, z: (this.z + pal.z) / 2, out: Math.max(0, Math.hypot(this.x - pal.x, this.z - pal.z) - PAIR.near) * 0.75 } : { x: this.x, z: this.z, out: 0 };
  }
  /** One screen has to hold them both, so neither can wander off. */
  private tether(): void {
    const pal = this.pal!;
    const dx = pal.x - this.x;
    const dz = pal.z - this.z;
    // The picture is wider than it is deep.
    const far = Math.hypot(dx, dz * PAIR.deep);
    if (far <= PAIR.far) return;
    const pull = ((far - PAIR.far) / far) * 0.5;
    for (const [r, k] of [[this, 1], [pal, -1]] as const) {
      r.x += dx * pull * k;
      r.z += dz * pull * k;
      if (!r.airborne) r.y = this.floor(r.x, r.z);
    }
  }
  /** They pass each other on the way round. If they have covered the whole hill between them, that's once round. */
  private meet(dt: number): void {
    const pal = this.pal!;
    this.met += dt;
    const h = this.hill >= 0 && this.hill === pal.hill && this.tumble <= 0 && pal.tumble <= 0 ? this.hills[this.hill]! : null;
    if (!h) { this.across = 0; return; }
    let gap = Math.atan2(pal.z - h.z, pal.x - h.x) - Math.atan2(this.z - h.z, this.x - h.x);
    gap = Math.atan2(Math.sin(gap), Math.cos(gap));
    const side = Math.sign(gap);
    const passed = this.across !== 0 && side !== 0 && side !== this.across && Math.abs(gap) < 0.8;
    this.across = side || this.across;
    if (!passed) return;
    const whole = this.lapAngle + pal.lapAngle >= Math.PI * 2 - PAIR.slack;
    if (whole) {
      this.finishLap(this.hill);
      pal.stride = Math.min(1, pal.stride + 0.35);
      for (const r of [this, pal]) {
        r.lapAngle = 0;
        r.lapStart = r.lapLast = Math.atan2(r.z - h.z, r.x - h.x);
      }
      this.stats.meets++;
    } else if (this.met < 1.5) return;
    this.met = 0;
    this.events.push({ t: 'meet', x: (this.x + pal.x) / 2, z: (this.z + pal.z) / 2, whole });
  }

  // --- kit helpers -------------------------------------------------------
  passive(k: PassiveKey): number {
    return this.passives.get(k) ?? 0;
  }
  get might(): number {
    return (1 + 0.18 * this.passive('dram')) * (1 + FIRE_MIGHT * this.burning) * (this.deal === 'fey' ? 1.5 : 1);
  }
  /** How many cairns are burning. */
  get burning(): number {
    let n = 0;
    for (const on of this.lit) if (on) n++;
    return n;
  }
  get haste(): number {
    return Math.pow(0.9, this.passive('kiltpin'));
  }
  get topSpeed(): number {
    const extra = HAGGIS.strideSpeed + (this.passive('shortleg') >= 3 ? 0.15 : 0);
    return HAGGIS.speed * this.breed.speed * (this.deal === 'stone' ? 0.93 : 1) * (1 + extra * this.stride);
  }

  /** Over his knees? */
  wet(x: number, z: number): boolean {
    return this.ground.height(x, z) < this.tide.y - 0.12;
  }
  /** What he stands on, or floats in. */
  floor(x: number, z: number): number {
    return Math.max(this.ground.height(x, z), this.tide.y - 0.55);
  }

  /** How much harder bosses, nets and hail hit than on an ordinary first day. */
  get wrath(): number {
    return (this.dreich ? DREICH.sting : 1) * Math.min(LATE.wrath, 1 + 0.35 * this.beaten);
  }

  /** At this much stride, folk bounce off. */
  get tilting(): boolean {
    return this.stride >= this.breed.ramAt;
  }

  /** Three to pick from. Ones in `not` only come back if there is nothing else, or if they are great. */
  rollCards(not: readonly CardKey[] = []): CardKey[] {
    const spare = not.filter((k) => !this.ripe(k as WeaponKey));
    const open = CARD_KEYS.filter((k) => {
      if (not.includes(k) && !this.ripe(k as WeaponKey)) return false;
      if (this.locked.includes(k) && this.levelOf(k) === 0) return false;
      if (CARDS[k].weapon) {
        const lv = this.weapons.get(k as WeaponKey) ?? 0;
        return lv > 0 ? lv < WEAPON_MAX || this.ripe(k as WeaponKey) : this.weapons.size < WEAPON_SLOTS;
      }
      return this.passive(k as PassiveKey) < PASSIVE_MAX;
    });
    // A great weapon is worth waiting for, so it never has to be waited for twice.
    const picks = open.filter((k) => CARDS[k].weapon && this.ripe(k as WeaponKey)).slice(0, 2);
    for (const k of picks) open.splice(open.indexOf(k), 1);
    while (picks.length < 3 && open.length > 0) {
      const weights = open.map((k) => (CARDS[k].weapon ? (this.weapons.has(k as WeaponKey) ? 2.1 : 1.5) : 1));
      let roll = this.rng.next() * weights.reduce((a, b) => a + b, 0);
      let i = 0;
      while (i < open.length - 1 && (roll -= weights[i]!) > 0) i++;
      picks.push(open.splice(i, 1)[0]!);
    }
    while (picks.length < 3 && spare.length > 0) picks.push(spare.shift()!);
    return picks;
  }
  /** At full strength, with the right thing to go with it. */
  ripe(k: WeaponKey): boolean {
    return this.weapons.get(k) === WEAPON_MAX && this.passive(CARDS[k].great!.with) > 0;
  }
  /** Ask for different cards. */
  swap(): void {
    if (!this.offer || this.swaps <= 0) return;
    this.swaps--;
    this.offer = this.rollCards(this.offer);
  }
  strike(k: BargainKey): void {
    strike(this, k);
    this.checkLevel();
  }
  levelOf(k: CardKey): number {
    return CARDS[k].weapon ? (this.weapons.get(k as WeaponKey) ?? 0) : this.passive(k as PassiveKey);
  }
  choose(k: CardKey): void {
    if (!this.offer?.includes(k)) return;
    this.offer = null;
    if (CARDS[k].weapon) this.weapons.set(k as WeaponKey, this.levelOf(k) + 1);
    else this.passives.set(k as PassiveKey, this.levelOf(k) + 1);
    if (CARDS[k].weapon && this.levelOf(k) === GREAT) {
      this.stats.greats++;
      this.events.push({ t: 'great', card: k as WeaponKey });
    }
    if (k === 'oatcakes') {
      this.maxHp += 25;
      this.heal(45);
    }
    this.checkLevel();
  }
  heal(n: number): void {
    this.hp = Math.min(this.maxHp, this.hp + n);
  }
  private checkLevel(): void {
    if (this.offer || this.bargain || this.over) return;
    if (this.gifts > 0) {
      this.gifts--;
      const cards = this.rollCards();
      if (cards.length > 0) {
        this.offer = cards;
        this.free = true;
        this.events.push({ t: 'gift' });
        return;
      }
      this.heal(this.maxHp);
    }
    if (this.oats < oatsFor(this.level)) return;
    this.oats -= oatsFor(this.level);
    this.free = false;
    this.level++;
    const cards = this.rollCards();
    if (cards.length === 0) {
      this.heal(30);
      return;
    }
    this.offer = cards;
    this.events.push({ t: 'level' });
  }

  // --- the tick ----------------------------------------------------------
  step(input: Input, other: Input = STILL): void {
    if (this.over || this.offer || this.bargain) return;
    const dt = TICK;
    this.ticks++;
    this.time += dt;
    this.stepWind(dt);
    stepTide(this, dt);
    for (let i = 0; i < this.heat.length; i++) this.heat[i] = Math.max(0, this.heat[i]! - dt);
    this.stepHaggis(input, dt);
    this.stepLap();
    if (this.pal) {
      this.asPal(() => { this.stepHaggis(other, dt); this.stepLap(); });
      this.tether();
      this.meet(dt);
    }
    this.stepReel(dt);
    this.index();
    this.stepEnemies(dt);
    stepBoss(this, dt);
    this.arrive(dt);
    this.stepWarden(dt);
    this.stepChief();
    stepWeapons(this, dt);
    this.stepWaves(dt);
    this.stepNets(dt);
    this.sweep();
    this.stats.crowd = Math.max(this.stats.crowd, this.enemies.length);
    this.stepOats(dt);
    this.stepVisits(dt);
    this.checkLevel();
  }

  private stepVisits(dt: number): void {
    const waiting = this.pie > 0;
    this.hunt = Math.max(0, this.hunt - dt);
    stepVisits(this, dt);
    if (waiting && this.pie <= 0) this.events.push({ t: 'pie' });
  }

  private stepWind(dt: number): void {
    if (!this.place.winter && this.twist !== 'gale') return;
    const w = this.wind;
    w.t -= dt;
    if (w.mode === 'blow') {
      // Comes on fast, dies away slowly.
      const k = Math.min(1, (WIND.blow - w.t) * 3, w.t * 1.2) * WIND.force;
      w.x = Math.cos(w.angle) * k;
      w.z = Math.sin(w.angle) * k;
    } else w.x = w.z = 0;
    if (w.t > 0) return;
    if (w.mode === 'calm') {
      w.mode = 'warn';
      w.t = WIND.warn;
      w.angle = this.rng.range(0, Math.PI * 2);
      this.events.push({ t: 'gustwarn' });
    } else if (w.mode === 'warn') {
      w.mode = 'blow';
      w.t = WIND.blow;
      this.events.push({ t: 'gust' });
    } else {
      w.mode = 'calm';
      w.t = WIND.every * this.rng.range(0.7, 1.2) * (this.twist === 'gale' ? 0.45 : 1);
    }
  }

  private stepHaggis(input: Input, dt: number): void {
    const g = this.ground;
    this.px = this.x; this.py = this.y; this.pz = this.z;
    this.grace = Math.max(0, this.grace - dt);
    this.leapWait = Math.max(0, this.leapWait - dt);
    this.dizzy = Math.max(0, this.dizzy - dt);

    // Afloat, there is no slope to speak of.
    const afloat = g.height(this.x, this.z) < this.tide.y - 0.55 ? 0 : 1;
    const gx = g.gradX(this.x, this.z) * afloat;
    const gz = g.gradZ(this.x, this.z) * afloat;
    const slope = Math.hypot(gx, gz);
    const ux = slope > 1e-4 ? gx / slope : 0;
    const uz = slope > 1e-4 ? gz / slope : 0;
    this.slope = slope;
    const ice = g.onIce(this.x, this.z);

    let mag = Math.min(1, Math.hypot(input.x, input.z));
    let dx = 0;
    let dz = 0;
    if (mag > 0.12) {
      const n = Math.hypot(input.x, input.z);
      dx = input.x / n;
      dz = input.z / n;
      // The drift: on the flat, short legs turn every line into a slow sunwise curve.
      const side = this.breed.side;
      const a = side * HAGGIS.drift * (1 - Math.min(1, slope / 0.3));
      const c = Math.cos(a);
      const s = Math.sin(a);
      [dx, dz] = [dx * c - dz * s, dx * s + dz * c];
      // The hill holds you: near enough to the sunwise contour and your feet find it.
      if (slope > 0.18) {
        const tx = uz * side;
        const tz = -ux * side;
        const dot = dx * tx + dz * tz;
        if (dot > 0.76) {
          const pull = 0.78;
          dx += (tx - dx) * pull;
          dz += (tz - dz) * pull;
          const m = Math.hypot(dx, dz) || 1;
          dx /= m;
          dz /= m;
        }
      }
    } else mag = 0;

    if (this.tumble > 0) {
      // Rolling. The hill has the wheel.
      this.tumble -= dt;
      const k = Math.min(1, 5 * dt);
      const sp = HAGGIS.tumbleSpeed * (0.75 + Math.min(0.5, slope));
      const tx = slope > 0.08 ? -ux : Math.cos(this.heading);
      const tz = slope > 0.08 ? -uz : Math.sin(this.heading);
      this.vx += (tx * sp - this.vx) * k;
      this.vz += (tz * sp - this.vz) * k;
      if (this.tumble <= 0) {
        this.dizzy = HAGGIS.dizzyTime;
        this.grace = Math.max(this.grace, 0.35);
      }
    } else {
      const along = (dx * gx + dz * gz) * mag;
      const grade = along > 0 ? 1 - Math.min(0.42, along * 0.6) : 1 + Math.min(0.28, -along * 0.4);
      // Wading is slow. Go fast enough and he skims.
      const wet = this.wet(this.x, this.z) && !this.breed.webbed ? 0.6 + 0.4 * Math.min(1, Math.max(0, (this.stride - 0.5) / 0.3)) : 1;
      const sp = this.topSpeed * mag * grade * wet * (this.dizzy > 0 ? 0.45 : 1);
      const k = Math.min(1, (this.airborne ? 2.2 : ice ? 1.9 : 11 - 4 * this.stride) * dt);
      this.vx += (dx * sp - this.vx) * k;
      this.vz += (dz * sp - this.vz) * k;
    }

    const speed = Math.hypot(this.vx, this.vz);
    if (speed > 0.6) this.heading = Math.atan2(this.vz, this.vx);

    // How well do the legs suit the slope? Right of travel is (-vz, vx).
    this.fit = speed > 1.5 ? this.breed.side * ((-this.vz * ux + this.vx * uz) / speed) * Math.min(1, slope / 0.28) : 0;
    if (!this.airborne && this.tumble <= 0) {
      const before = this.stride;
      if (this.fit > 0.5) {
        this.stride += HAGGIS.strideGain * this.breed.gain * this.fit * (1 + 0.33 * this.passive('shortleg')) * (this.deal === 'wind' ? 1.3 : 1) * dt;
      } else if (this.fit < -0.35) this.stride -= 0.7 * dt;
      else if (!ice || speed < 2) this.stride -= HAGGIS.strideFade * this.breed.fade * (this.deal === 'wind' ? 0.25 : 1) * (speed < 2 ? 5 : 1) * dt;
      this.stride = Math.min(1, Math.max(0, this.stride));
      if (before < this.breed.ramAt && this.tilting) this.events.push({ t: 'fulltilt' });
      if (this.tilting) this.stats.tilt += dt;

      if (this.fit < -0.42) {
        if (this.wobble === 0) this.events.push({ t: 'wobble' });
        this.wobble += (-this.fit * dt) / (HAGGIS.wobbleTime * (1 + 0.6 * Math.min(2, this.passive('boots'))));
        if (this.wobble >= 1) this.startTumble();
      } else this.wobble = Math.max(0, this.wobble - 1.7 * dt);
    }

    const again = this.airborne && this.leapsLeft > 0 && !this.leapHeld;
    if (input.leap && this.tumble <= 0 && (again || (!this.airborne && this.leapWait <= 0))) {
      this.leapsLeft = again ? this.leapsLeft - 1 : this.breed.leaps - 1;
      this.airborne = true;
      this.airFrom = Math.max(this.airFrom, this.y);
      if (!again) this.airFrom = this.y;
      this.vy = HAGGIS.leapUp;
      this.leapWait = HAGGIS.leapCooldown * Math.pow(0.8, this.passive('lungs'));
      const boost = 1.22;
      this.vx *= boost;
      this.vz *= boost;
      this.wobble = 0;
      this.events.push({ t: 'leap', x: this.x, z: this.z, v: this.stride });
    }
    this.leapHeld = input.leap;

    const catching = (this.airborne ? 1.6 : 1) * (1 - 0.45 * this.stride);
    this.x += (this.vx + this.wind.x * catching) * dt;
    this.z += (this.vz + this.wind.z * catching) * dt;
    for (const o of this.place.obstacles) {
      const ox = this.x - o.x;
      const oz = this.z - o.z;
      const d = Math.hypot(ox, oz);
      const min = o.r + HAGGIS.radius;
      if (d < min && d > 1e-4) {
        this.x = o.x + (ox / d) * min;
        this.z = o.z + (oz / d) * min;
      }
    }
    const out = Math.hypot(this.x, this.z);
    if (out > WORLD_R - 3) {
      this.x *= (WORLD_R - 3) / out;
      this.z *= (WORLD_R - 3) / out;
    }

    const floor = this.floor(this.x, this.z);
    if (this.airborne) {
      this.vy -= HAGGIS.gravity * dt;
      this.y += this.vy * dt;
      this.airFrom = Math.max(this.airFrom, this.y);
      if (this.y <= floor && this.vy < 0) {
        this.y = floor;
        this.airborne = false;
        const fall = Math.max(0, this.airFrom - floor);
        const lungs = 1 + 0.4 * this.passive('lungs');
        this.waves.push({
          x: this.x, z: this.z, r: 0.4, max: 2.8 + fall * 0.55 + this.stride * 1.6, speed: 20,
          damage: (14 + fall * 6 + this.stride * 24) * lungs * this.might, push: 9, kind: 'thump',
        });
        if (this.weapons.get('pipes') === GREAT) pibroch(this);
        this.events.push({ t: 'land', x: this.x, z: this.z, v: fall });
      }
    } else this.y = floor;
  }

  private startTumble(): void {
    this.wobble = 0;
    this.stride = 0;
    this.tumble = HAGGIS.tumbleTime;
    this.grace = HAGGIS.tumbleTime + 0.3;
    this.stats.tumbles++;
    this.endReel();
    this.events.push({ t: 'tumble', x: this.x, z: this.z, v: 1 });
  }

  /** Going once round a hill, sunwise, lights its cairn. */
  private stepLap(): void {
    const i = hillAt(this.place, this.x, this.z);
    if (i < 0) {
      this.hill = -1;
      this.lapAngle = 0;
      return;
    }
    const hill = this.hills[i]!;
    const a = Math.atan2(this.z - hill.z, this.x - hill.x);
    if (i !== this.hill || this.tumble > 0) {
      this.hill = i;
      this.lapAngle = 0;
      this.lapStart = this.lapLast = a;
      return;
    }
    let da = a - this.lapLast;
    if (da > Math.PI) da -= Math.PI * 2;
    if (da < -Math.PI) da += Math.PI * 2;
    da *= this.breed.side;
    this.lapLast = a;
    // Dancing round the summit doesn't count.
    if (Math.hypot(this.x - hill.x, this.z - hill.z) < hill.r * 0.32) return;
    this.lapAngle += da > 0 ? da : da * 3;
    if (this.lapAngle <= 0) {
      this.lapAngle = 0;
      this.lapStart = a;
    }
    if (this.lapAngle >= Math.PI * 2) {
      this.lapAngle = 0;
      this.lapStart = a;
      this.finishLap(i);
    }
  }

  private finishLap(i: number): void {
    const hill = this.hills[i]!;
    const first = !this.lit[i];
    const cold = this.heat[i] === 0;
    const stale = this.heat[i]! > 6.5;
    const { hills } = this.reel;
    const next = !hills.includes(i);
    if (next) hills.push(i);
    // He has to keep it going for it to be worth any more.
    const links = next ? hills.length - 1 : 0;
    this.stats.laps++;
    this.lit[i] = true;
    this.heat[i] = 12;
    this.stride = Math.min(1, this.stride + 0.35);
    this.waves.push({
      x: hill.x, z: hill.z, r: 1, max: hill.r + 11 + REEL.wide * links, speed: 34,
      damage: (cold ? 40 : 18) * (1 + this.level * 0.07) * (1 + REEL.more * links) * this.might, push: 15, kind: 'lap', stale,
    });
    this.heal(first ? 22 : cold ? 7 : 2);
    if (first) {
      for (let k = 0; k < 10; k++) {
        const t = (k / 10) * Math.PI * 2;
        this.drop(hill.x + Math.cos(t) * 2, hill.z + Math.sin(t) * 2, 1 + Math.floor(this.level / 5));
      }
    }
    // The fire calls in every oat on the hill.
    for (const o of this.oatsOut) if (Math.hypot(o.x - hill.x, o.z - hill.z) < hill.r + 6) o.pulled = true;
    this.events.push({ t: 'lap', hill: i, first, x: hill.x, z: hill.z });
    if (!stale) goOut(this);
    this.stats.best = Math.max(this.stats.best, this.lit.filter(Boolean).length);
    if (!this.moorWith && this.lit.every(Boolean)) {
      this.moorWith = true;
      this.heal(this.maxHp);
      this.events.push({ t: 'allcairns' });
    }
    if (next) this.linkReel(hill);
  }

  /** One more hill on the reel. The last one sets them all off. */
  private linkReel(at: Hill): void {
    const { reel } = this;
    const n = reel.hills.length;
    const full = n === this.hills.length;
    const gap = Math.min(...this.hills.map((h, i) => (reel.hills.includes(i) ? Infinity : Math.hypot(h.x - at.x, h.z - at.z) - h.r - at.r)));
    reel.t = reel.from = (REEL.time + Math.max(0, full ? 0 : gap) / REEL.pace) * Math.max(this.breed.reel, this.pal?.breed.reel ?? 0);
    this.stats.reel = Math.max(this.stats.reel, n);
    if (n > 1) this.events.push({ t: 'reel', n, full, x: at.x, z: at.z });
    if (!full) return;
    reel.hills.length = 0;
    this.stats.reels++;
    this.gifts++;
    this.heal(REEL.heals);
    for (const h of this.hills) {
      if (h !== at) this.waves.push({ x: h.x, z: h.z, r: 1, max: h.r + 16, speed: 30, damage: REEL.blast * (1 + this.level * 0.07) * this.might, push: 15, kind: 'lap', stale: true });
    }
  }
  private endReel(): void {
    const { hills } = this.reel;
    if (hills.length > 1) this.events.push({ t: 'reelend', n: hills.length });
    hills.length = 0;
  }
  /** Running the right way round a new hill keeps the reel going. Anywhere else, the clock's against him. */
  private stepReel(dt: number): void {
    const { reel, pal } = this;
    if (reel.hills.length === 0) return;
    const holds = (r: Runner): boolean => r.hill >= 0 && r.fit > 0.4 && !reel.hills.includes(r.hill);
    if (holds(this) || (pal && holds(pal))) return;
    reel.t -= dt;
    if (reel.t <= 0) this.endReel();
  }

  // --- the crowd ---------------------------------------------------------
  private cellOf(x: number, z: number): number {
    const i = Math.min(CELLS - 1, Math.max(0, ((x + HALF) / CELL) | 0));
    const j = Math.min(CELLS - 1, Math.max(0, ((z + HALF) / CELL) | 0));
    return j * CELLS + i;
  }
  /** Counting sort into cells, rebuilt each tick. */
  private index(): void {
    const { cells, order, enemies, at, where } = this;
    cells.fill(0);
    for (let i = 0; i < enemies.length; i++) {
      const c = this.cellOf(enemies[i]!.x, enemies[i]!.z);
      where[i] = c;
      cells[c + 1]!++;
    }
    let sum = 0;
    for (let i = 1; i < cells.length; i++) cells[i] = sum += cells[i]!;
    at.set(cells);
    for (let i = 0; i < enemies.length; i++) order[at[where[i]!]!++] = i;
  }
  /** Every living enemy whose body touches the circle. */
  near(x: number, z: number, r: number, visit: (e: Enemy, d: number) => void): void {
    const pad = r + 2.4;
    const i0 = Math.max(0, ((x - pad + HALF) / CELL) | 0);
    const i1 = Math.min(CELLS - 1, ((x + pad + HALF) / CELL) | 0);
    const j0 = Math.max(0, ((z - pad + HALF) / CELL) | 0);
    const j1 = Math.min(CELLS - 1, ((z + pad + HALF) / CELL) | 0);
    for (let j = j0; j <= j1; j++) {
      for (let k = this.cells[j * CELLS + i0]!; k < this.cells[j * CELLS + i1 + 1]!; k++) {
        const e = this.enemies[this.order[k]!];
        if (!e || e.hp <= 0) continue;
        const dx = e.x - x;
        const dz = e.z - z;
        if (beyond(dx, dz, r + e.r)) continue;
        const d = Math.hypot(dx, dz);
        if (d < r + e.r) visit(e, d);
      }
    }
  }
  nearest(x: number, z: number, range: number, skip = -1): { x: number; z: number; id: number } | null {
    let best: { x: number; z: number; id: number } | null = null;
    let bd = range;
    for (const e of this.enemies) {
      if (e.hp <= 0 || e.id === skip || beyond(e.x - x, e.z - z, bd + e.r)) continue;
      const d = Math.hypot(e.x - x, e.z - z) - e.r;
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    if (this.boss && this.bossGap(x, z) < bd * 0.9) return { ...bossSpot(this.boss, x, z), id: 0 };
    return best;
  }

  hit(e: Enemy, damage: number, kx: number, kz: number, by: string): void {
    if (e.hp <= 0) return;
    const def = ENEMIES[e.kind];
    // Most things glance off a shell. Not him.
    if (e.kind === 'partan' && by in CARDS) damage *= 0.6;
    this.stats.damage[by] = (this.stats.damage[by] ?? 0) + Math.min(damage, e.hp);
    e.hp -= damage;
    if (e.hp <= 0 && by === 'tumble') this.stats.tumbled++;
    e.flash = 0.12;
    e.kx += kx * (1 - def.heft);
    e.kz += kz * (1 - def.heft);
    this.events.push({ t: 'hit', x: e.x, y: e.y + 0.8, z: e.z, big: damage > 40 });
    if (e.hp > 0) return;
    this.stats.kills++;
    this.events.push({ t: 'kill', kind: e.kind, id: e.id, big: e.big > 1, x: e.x, y: e.y, z: e.z, vx: e.kx, vz: e.kz, heading: e.heading });
    let left = def.oats;
    while (left > 0) {
      const v = left >= 5 ? 5 : left >= 3 ? 3 : 1;
      this.drop(e.x, e.z, v);
      left -= v;
    }
    if (this.rng.next() < (def.heft >= 0.7 ? 0.4 : e.kind === 'guide' ? 0.4 : 0.01)) this.drop(e.x, e.z, 0, true);
    if (e.kind === 'snowman') {
      // The rest of him carries on without him.
      for (let i = 0; i < 3; i++) this.spawn('snowball', e.x + this.rng.range(-1, 1), e.z + this.rng.range(-1, 1));
    }
  }

  drop(x: number, z: number, value: number, food = false): void {
    if (!food && this.oatsOut.length > 320) {
      // Enough lying about. Add it to whichever is closest, so what falls at your feet stays there.
      let near: Oat | null = null;
      let least = Infinity;
      for (const o of this.oatsOut) {
        const d = (o.x - x) ** 2 + (o.z - z) ** 2;
        if (!o.food && !o.pulled && d < least) { least = d; near = o; }
      }
      if (near) {
        near.value += value;
        return;
      }
    }
    // Nobody wants a pie that has been out since Tuesday.
    if (food && this.oatsOut.reduce((n, o) => n + (o.food ? 1 : 0), 0) >= 24) this.oatsOut.splice(this.oatsOut.findIndex((o) => o.food), 1);
    const a = this.rng.range(0, Math.PI * 2);
    const s = this.rng.range(1, 4);
    this.oatsOut.push({ x, z, vx: Math.cos(a) * s, vz: Math.sin(a) * s, value, t: 0, pulled: false, food });
  }

  hurt(amount: number): void {
    if (this.grace > 0 || this.over) return;
    const n = amount * Math.pow(0.88, this.passive('tweed')) * (this.deal === 'fey' ? 1.25 : 1) * (this.gentle ? 0.5 : 1);
    this.hp -= n;
    this.stats.taken += n;
    this.grace = HAGGIS.hurtGrace;
    this.stride = Math.max(0, this.stride - 0.22);
    this.events.push({ t: 'hurt', amount: n, x: this.x, z: this.z });
    if (this.piece && this.hp < this.maxHp * PIECE.at) {
      this.piece = false;
      this.hp = Math.max(0, this.hp) + PIECE.heals;
      this.grace = Math.max(this.grace, 1.2);
      this.events.push({ t: 'piece' });
    }
    if (this.hp <= 0) {
      this.hp = 0;
      this.over = 'dead';
      this.events.push({ t: 'dead' });
    }
  }

  spawn(kind: EnemyKind, x: number, z: number): Enemy | null {
    if (this.enemies.length >= CROWD_MAX) return null;
    const def = ENEMIES[kind];
    const y = this.ground.height(x, z);
    const e: Enemy = {
      id: this.nextId++, kind, x, y, z, px: x, py: y, pz: z,
      heading: Math.atan2(this.z - z, this.x - x),
      hp: def.hp * toughness(this.time) * (1 + LATE.tough * this.beaten) * (this.dreich ? DREICH.toughness : 1) * (this.twist === 'loaded' ? 1.2 : 1) * (this.pal ? PAIR.tough : 1), r: def.radius, flash: 0, kx: 0, kz: 0,
      phase: this.rng.range(0, 6.28), mode: 'walk', t: this.rng.range(0, 1.5), ax: 0, az: 0, cut: 0, bump: 0, tag: 0, hurry: 0, pace: def.speed, big: 1,
    };
    this.enemies.push(e);
    return e;
  }

  /** A spot just out of sight. The camera sees further up the screen than down. */
  private edge(angle = this.rng.range(0, Math.PI * 2)): { x: number; z: number } {
    const { x: mx, z: mz, out } = this.middle;
    for (let i = 0; i < 12; i++) {
      const d = 27 + out + 9 * Math.max(0, -Math.sin(angle)) + this.rng.range(0, 3);
      const x = mx + Math.cos(angle) * d;
      const z = mz + Math.sin(angle) * d;
      if (Math.hypot(x, z) < WORLD_R - 2 && !this.ground.inWater(x, z)) return { x, z };
      angle += 0.9;
    }
    return { x: mx * 0.3, z: mz * 0.3 };
  }

  private once(key: Moment, at: number): boolean {
    if (this.time < at || this.said.has(key)) return false;
    this.said.add(key);
    this.events.push({ t: 'moment', key });
    return true;
  }

  private flock(kind: EnemyKind, n: number, p: { x: number; z: number }, spread: number): void {
    for (let i = 0; i < n; i++) this.spawn(kind, p.x + this.rng.range(-spread, spread), p.z + this.rng.range(-spread, spread));
  }

  private arrive(dt: number): void {
    const t = this.time;
    const boss = this.boss !== null;
    const winter = this.place.winter;
    const { tidal } = this.place;
    const plain: EnemyKind = winter ? 'walker' : tidal ? 'bather' : 'tourist';
    const flyer: EnemyKind = winter ? 'crow' : tidal ? 'gull' : 'midge';
    // It never lets up if you stay out.
    const lost = this.stats.laps === 0 && t < MERCY.until;
    this.due += arrivals(this.beaten ? Math.min(t, 420) : Math.min(t, lost ? MERCY.calm : BOSS_AT)) * (boss ? 0.42 : 1) * (this.dreich ? DREICH.arrivals : 1) * (this.hunt > 0 ? 2 : 1) * (this.twist === 'harvest' ? 1.2 : 1) * (this.pal ? PAIR.folk : 1) * dt;
    const big = this.twist === 'coos' ? 3 : 1;
    // More big ones means fewer ordinary folk, not fewer of everything else.
    const more = (winter ? 0.02 : tidal ? 0.024 : 0.022) * (t > (winter ? 110 : tidal ? 115 : 125) / big ? big - 1 : 0);
    const clouds = this.twist === 'midges';
    while (this.due >= 1) {
      this.due -= 1;
      const p = this.edge();
      const roll = this.rng.next();
      if (winter) {
        if (t > 110 / big && roll < 0.02 * big) this.spawn('snowman', p.x, p.z);
        else if (t > 80 && roll < 0.06 + more) this.spawn('hunter', p.x, p.z);
        else if (t > 50 && roll < 0.14 + more) this.spawn('skier', p.x, p.z);
        else if (t > (clouds ? 12 : 30) && roll < (clouds ? 0.3 : 0.2) + more) this.flock('crow', 4, p, 1.5);
        else this.spawn(plain, p.x, p.z);
      } else if (tidal) {
        const wet = this.tide.mode === 'in' || this.tide.mode === 'coming';
        if (t > 115 / big && roll < 0.024 * big) this.spawn('partan', p.x, p.z);
        else if (t > 80 && roll < 0.065 + more) this.spawn('hunter', p.x, p.z);
        else if (t > 32 && roll < (wet ? 0.24 : 0.1) + more) this.spawn('jet', p.x, p.z);
        else if (t > (clouds ? 12 : 34) && roll < (clouds ? 0.36 : 0.28) + more) this.flock('gull', 4, p, 1.5);
        else this.spawn(plain, p.x, p.z);
      } else if (t > 125 / big && roll < 0.022 * big) this.spawn('coo', p.x, p.z);
      else if (t > 80 && roll < 0.075 + more) this.spawn('hunter', p.x, p.z);
      else if (t > (clouds ? 12 : 38) && roll < (clouds ? 0.3 : 0.16) + more) this.flock('midge', 5, p, 1.5);
      else this.spawn(plain, p.x, p.z);
    }
    if (t > this.guideAt && !boss) {
      this.guideAt += 26;
      const p = this.edge();
      this.spawn('guide', p.x, p.z);
      this.flock(plain, 9, p, 2.5);
    }
    if (t > this.wardenAt && !boss) {
      this.wardenAt += WARDEN.every;
      this.sendWarden(plain);
    }
    if (this.once(winter ? 'crows' : tidal ? 'gulls' : 'midges', lost ? MERCY.midges : 40)) {
      for (let i = 0; i < (flyer === 'midge' ? 26 : 20); i++) {
        const p = this.edge(this.rng.range(-0.5, 0.5));
        this.spawn(flyer, p.x, p.z);
      }
    }
    if (this.once('party', 118)) {
      for (let i = 0; i < 44; i++) {
        const p = this.edge((i / 44) * Math.PI * 2);
        this.spawn(plain, p.x, p.z);
      }
    }
    if (this.once(winter ? 'skiers' : tidal ? 'partans' : 'coos', 178)) {
      const a = this.rng.range(0, Math.PI * 2);
      const n = winter ? 16 : 6;
      for (let i = 0; i < n; i++) {
        const p = this.edge(a + (i - (n - 1) / 2) * (winter ? 0.09 : 0.14));
        const e = this.spawn(winter ? 'skier' : tidal ? 'partan' : 'coo', p.x, p.z);
        if (e) e.t = i * 0.3;
      }
    }
    if (t >= (this.dawn ? this.dawn + CHIEF.later : CHIEF.at) && !this.said.has('chief') && !boss && !this.chief) {
      this.said.add('chief');
      const p = this.edge();
      const kind: ChiefKind = winter ? 'snowman' : tidal ? 'partan' : 'coo';
      // There has to be room for this one.
      this.shift();
      const who = this.spawn(kind, p.x, p.z);
      if (who) {
        who.big = CHIEF.size;
        who.r *= CHIEF.size * 0.92;
        who.hp *= CHIEF.hp;
        this.chief = { who, max: who.hp, kind };
        this.events.push({ t: 'chief', kind, x: p.x, z: p.z });
      }
    }
    if (!boss && t >= this.bossAt) {
      const p = this.edge(Math.atan2(-this.z, -this.x));
      this.boss = newBoss(this, p.x, p.z, this.next);
      this.events.push({ t: 'arrives' });
    }
    // Stragglers catch a lift round to where the action is.
    const { x: mx, z: mz, out } = this.middle;
    for (const e of this.enemies) {
      if (e === this.warden?.who || e === this.chief?.who) continue;
      if ((e.x - mx) ** 2 + (e.z - mz) ** 2 > (47 + out) ** 2) {
        const p = this.edge();
        e.x = e.px = p.x;
        e.z = e.pz = p.z;
        e.y = e.py = this.ground.height(p.x, p.z);
      }
    }
  }

  /** Make room for one more, if there isn't any. Never by losing somebody who matters. */
  private shift(): void {
    if (this.enemies.length < CROWD_MAX) return;
    let i = this.enemies.length - 1;
    while (i >= 0 && (this.enemies[i] === this.warden?.who || this.enemies[i] === this.chief?.who)) i--;
    if (i >= 0) this.enemies.splice(i, 1);
  }
  /** Somebody in a hi-vis has seen your fires. */
  private sendWarden(plain: EnemyKind): void {
    // One he isn't already standing beside, or there is nothing to run for.
    const lit = this.hills.map((_, i) => i).filter((i) => this.lit[i] && i !== this.hill && i !== this.pal?.hill);
    if (lit.length === 0) return;
    const hill = lit[this.rng.int(lit.length)]!;
    const h = this.hills[hill]!;
    let a = Math.atan2(h.z - this.z, h.x - this.x);
    let x = h.x;
    let z = h.z;
    for (let i = 0; i < 12; i++, a += 0.6) {
      x = h.x + Math.cos(a) * WARDEN.from;
      z = h.z + Math.sin(a) * WARDEN.from;
      if (Math.hypot(x, z) < WORLD_R - 3 && !this.ground.inWater(x, z)) break;
    }
    this.shift();
    const who = this.spawn('guide', x, z);
    if (!who) return;
    this.warden = { who, hill, t: WARDEN.douse };
    this.flock(plain, WARDEN.friends, { x, z }, 2);
    this.events.push({ t: 'warden', hill, x: h.x, z: h.z });
  }
  private stepWarden(dt: number): void {
    const w = this.warden;
    if (!w) return;
    const h = this.hills[w.hill]!;
    const at = { hill: w.hill, x: h.x, z: h.z };
    if (w.who.hp <= 0 || !this.lit[w.hill]) {
      if (w.who.hp <= 0) this.events.push({ t: 'saved', ...at });
      this.warden = null;
      return;
    }
    if (beyond(w.who.x - h.x, w.who.z - h.z, WARDEN.reach)) return;
    w.t -= dt;
    if (w.t > 0) return;
    this.lit[w.hill] = false;
    this.heat[w.hill] = 0;
    this.warden = null;
    this.events.push({ t: 'doused', ...at });
  }

  private stepChief(): void {
    const c = this.chief;
    if (!c || c.who.hp > 0) return;
    this.chief = null;
    this.gifts++;
    this.drop(c.who.x, c.who.z, 0, true);
    this.events.push({ t: 'chiefdown', kind: c.kind, x: c.who.x, z: c.who.z });
  }

  /** The first is whoever this moor belongs to. After that they take turns with somebody from away. */
  get next(): BossKind {
    const { boss } = this.place;
    return this.beaten % 2 === 0 ? boss : boss === 'bus' ? 'cailleach' : 'bus';
  }

  /** You have won, and you are not for going home. */
  stayOut(): void {
    if (this.over !== 'won') return;
    this.over = '';
    this.boss = null;
    this.rings = [];
    this.marks = [];
    this.dawn = this.time;
    this.bossAt = this.time + LATE.every;
    this.guideAt = this.wardenAt = this.time + 14;
    this.said.delete('chief');
    this.heal(this.maxHp * 0.5);
    this.each(() => { this.grace = 2; });
    this.events.push({ t: 'stayout' });
  }

  /** How many in one go? */
  private stepRoll(dt: number): void {
    if (this.tilting || this.airborne) this.rollEnds = 0.6;
    else if ((this.rollEnds -= dt) <= 0 && this.roll > 0) {
      if (this.roll >= STREAK) this.events.push({ t: 'streak', n: this.roll });
      this.roll = 0;
      this.go++;
    }
  }
  /** Well clear of the ground, so folk go by underneath. */
  private get high(): boolean {
    return this.airborne && (this.vy > 0 || this.y - this.floor(this.x, this.z) > 0.7);
  }

  private stepEnemies(dt: number): void {
    const g = this.ground;
    this.each(() => this.stepRoll(dt));
    const { high, pal } = this;
    const drag = Math.exp(-6 * dt);
    let me: Enemy;
    let sx = 0;
    let sz = 0;
    const elbow = (o: Enemy, od: number): void => {
      if (o === me) return;
      const push = (me.r + o.r - od) / (od + 0.05);
      const w = o.r > me.r * 1.5 ? 2 : o.r * 1.5 < me.r ? 0.15 : 1;
      sx += (me.x - o.x) * push * w;
      sz += (me.z - o.z) * push * w;
    };
    for (const e of this.enemies) {
      if (e.kind === 'guide') this.near(e.x, e.z, 7, (o) => { if (o.kind === 'tourist' || o.kind === 'walker' || o.kind === 'bather') o.hurry = 0.4; });
    }
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      const def = ENEMIES[e.kind];
      e.px = e.x; e.py = e.y; e.pz = e.z;
      e.flash = Math.max(0, e.flash - dt);
      e.cut = Math.max(0, e.cut - dt);
      e.bump = Math.max(0, e.bump - dt);
      e.hurry = Math.max(0, e.hurry - dt);
      e.t -= dt;
      const prey = pal ? this.closer(e.x, e.z) : this;
      const dx = prey.x - e.x;
      const dz = prey.z - e.z;
      const d = Math.hypot(dx, dz) || 1;
      let wx = dx / d;
      let wz = dz / d;
      let speed = def.speed * (e.hurry > 0 ? 1.45 : 1) * (1 + Math.min(0.3, this.time / 900));

      const slides = e.kind === 'skier' || e.kind === 'snowball' || e.kind === 'jet';
      const wet = this.wet(e.x, e.z);
      if (slides) {
        // Pointed downhill they fly. Pointed uphill they barely move, and they turn like a wardrobe.
        let turn = Math.atan2(dz, dx) - e.heading;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        e.heading += Math.sign(turn) * Math.min(Math.abs(turn), (e.kind === 'skier' ? 1.9 : e.kind === 'jet' ? 2.1 : 1.3) * dt);
        wx = Math.cos(e.heading);
        wz = Math.sin(e.heading);
        if (e.kind === 'jet') {
          // On the water it flies. On the sand somebody has to get off and shove.
          e.pace += ((wet ? 11.5 : 1.9) - e.pace) * (wet ? 1.1 : 2.6) * dt;
        } else {
          const drop = -(wx * g.gradX(e.x, e.z) + wz * g.gradZ(e.x, e.z));
          e.pace += (drop * 30 + (def.speed - e.pace) * 0.9) * dt;
          e.pace = Math.min(16, Math.max(1.6, e.pace));
        }
        speed = e.pace;
      } else if (e.kind === 'crow' || e.kind === 'gull') {
        if (e.mode === 'aim') {
          speed = 0.5;
          e.ax = dx / d;
          e.az = dz / d;
          if (e.t <= 0) { e.mode = 'charge'; e.t = 0.95; }
        } else if (e.mode === 'charge') {
          speed = 14.5;
          wx = e.ax;
          wz = e.az;
          if (e.t <= 0) { e.mode = 'walk'; e.t = this.rng.range(1.8, 3.4); }
        } else {
          // Round and round overhead, waiting for a gap.
          const pull = Math.max(-1, Math.min(1, (d - 8) * 0.3));
          const way = e.id % 2 ? 1 : -1;
          [wx, wz] = [wx * pull - wz * way, wz * pull + wx * way];
          const n = Math.hypot(wx, wz) || 1;
          wx /= n;
          wz /= n;
          speed *= 1.25;
          if (e.t <= 0 && d < 11) { e.mode = 'aim'; e.t = 0.5; }
        }
      } else if (e.kind === 'midge') {
        const w = Math.sin(this.time * 5 + e.phase) * 0.7;
        [wx, wz] = [wx - wz * w, wz + wx * w];
      } else if (e.kind === 'hunter') {
        if (e.mode === 'aim') {
          speed = 0;
          if (e.t > 0.3) { e.ax = dx / d; e.az = dz / d; }
          if (e.t <= 0) {
            this.nets.push({ x: e.x + e.ax, y: e.y + 1.1, z: e.z + e.az, vx: e.ax * 14.5, vz: e.az * 14.5, life: 1.5 });
            this.events.push({ t: 'net', x: e.x, z: e.z, v: 0 });
            e.mode = 'rest';
            e.t = 2.1;
          }
        } else {
          if (d < 7) { wx = -wx; wz = -wz; }
          else if (d < 11) { [wx, wz] = [-wz * 0.8, wx * 0.8]; }
          if (e.t <= 0 && d < 13) { e.mode = 'aim'; e.t = 0.95; }
        }
      } else if (e === this.warden?.who) {
        // Not here for you. Here about the fire.
        const h = this.hills[this.warden.hill]!;
        const hd = Math.hypot(h.x - e.x, h.z - e.z) || 1;
        wx = (h.x - e.x) / hd;
        wz = (h.z - e.z) / hd;
        if (hd < WARDEN.reach * 0.8) speed = 0;
      } else if (e.kind === 'coo' || e.kind === 'partan') {
        if (e.mode === 'walk' && d < 13 && e.t <= 0) { e.mode = 'aim'; e.t = 0.8; }
        else if (e.mode === 'aim') {
          speed = 0;
          if (e.t > 0.2) { e.ax = dx / d; e.az = dz / d; }
          if (e.t <= 0) { e.mode = 'charge'; e.t = 1.25; }
        } else if (e.mode === 'charge') {
          speed = e.kind === 'partan' ? 12 : 13.5; wx = e.ax; wz = e.az;
          if (e.t <= 0) { e.mode = 'rest'; e.t = 1.4; }
        } else if (e.mode === 'rest') {
          speed *= 0.3;
          if (e.t <= 0) { e.mode = 'walk'; e.t = 1.6; }
        }
      }

      if (!def.flies && !slides) {
        const grade = wx * g.gradX(e.x, e.z) + wz * g.gradZ(e.x, e.z);
        speed *= grade > 0 ? 1 / (1 + grade * 1.5) : 1 + Math.min(0.3, -grade * 0.5);
        if (wet) speed *= e.kind === 'partan' ? 1 : 0.55;
        else if (g.onIce(e.x, e.z)) speed *= 0.72;
      }

      // Elbows.
      me = e;
      sx = sz = 0;
      this.near(e.x, e.z, e.r * 0.9, elbow);
      e.kx *= drag;
      e.kz *= drag;
      const cap = 4.5 / Math.max(4.5, Math.hypot(sx, sz) * 6);
      const blown = def.flies ? 1 : 0.5 * (1 - def.heft);
      e.x += (wx * speed + e.kx + sx * 6 * cap + this.wind.x * blown) * dt;
      e.z += (wz * speed + e.kz + sz * 6 * cap + this.wind.z * blown) * dt;
      if (!def.flies) {
        for (const o of this.place.obstacles) {
          const ox = e.x - o.x;
          const oz = e.z - o.z;
          if (beyond(ox, oz, o.r + e.r)) continue;
          const od = Math.hypot(ox, oz);
          if (od < o.r + e.r && od > 1e-4) {
            e.x = o.x + (ox / od) * (o.r + e.r);
            e.z = o.z + (oz / od) * (o.r + e.r);
          }
        }
      }
      e.y = Math.max(g.height(e.x, e.z), this.tide.y + (def.flies ? 0.1 : e.kind === 'jet' ? -0.15 : -0.6));
      if (!slides) {
        const locked = e.mode === 'aim' || e.mode === 'charge';
        const face = locked ? Math.atan2(e.az, e.ax) : e.kind === 'crow' || e.kind === 'gull' || e === this.warden?.who ? Math.atan2(wz, wx) : Math.atan2(dz, dx);
        let turn = face - e.heading;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        e.heading += turn * Math.min(1, 9 * dt);
      }

      if (!pal) this.bump(e, dx, dz, d, high);
    }
    // With two of them, it matters who is up against which.
    if (pal) {
      this.each(() => {
        const up = this.high;
        for (const e of this.enemies) {
          const dx = this.x - e.x;
          const dz = this.z - e.z;
          if (e.hp > 0 && !beyond(dx, dz, e.r + HAGGIS.radius)) this.bump(e, dx, dz, Math.hypot(dx, dz) || 1, up);
        }
      });
    }
  }

  /** One of the crowd, up against him. Who comes off worse? */
  private bump(e: Enemy, dx: number, dz: number, d: number, high: boolean): void {
    const def = ENEMIES[e.kind];
    if (d >= e.r + HAGGIS.radius || this.over || ((e.kind === 'crow' || e.kind === 'gull') && e.mode !== 'charge')) return;
    if (this.tumble > 0) {
      if (e.bump > 0) return;
      e.bump = 0.4;
      const pow = HAGGIS.tumbleDamage * this.breed.tumble * (this.passive('boots') >= 3 ? 2 : 1) * (1 + this.level * 0.05) * this.might;
      this.hit(e, pow, (-dx / d) * 13, (-dz / d) * 13, 'tumble');
    } else if (high && !def.flies) {
      // Sailed right over.
    } else if (this.tilting && !this.airborne) {
      if (e.bump > 0) return;
      e.bump = 0.35;
      this.stats.rams++;
      if (e.tag !== this.go) {
        e.tag = this.go;
        this.stats.streak = Math.max(this.stats.streak, ++this.roll);
      }
      const sp = Math.hypot(this.vx, this.vz) || 1;
      this.hit(
        e, HAGGIS.ramDamage * (1 + this.level * 0.06) * this.might,
        (this.vx / sp) * 15 - (dx / d) * 6, (this.vz / sp) * 15 - (dz / d) * 6, 'ram',
      );
      this.stride -= def.heft >= 0.7 ? 0.2 : def.flies ? 0.006 : 0.022;
      this.events.push({ t: 'ram', x: e.x, z: e.z, v: 1 });
    } else if (this.grace <= 0) {
      this.hurt(def.damage * (e.big > 1 ? 1.25 : 1) * Math.min(LATE.worst, sting(this.time) * (1 + LATE.sting * this.beaten)) * (this.dreich ? DREICH.sting : 1));
      e.kx -= (dx / d) * 8;
      e.kz -= (dz / d) * 8;
    }
  }

  // --- the boss ----------------------------------------------------------
  /** Distance from a point to whatever the boss is made of. */
  bossGap(x: number, z: number): number {
    return bossGap(this.boss!, x, z);
  }
  hitBoss(damage: number, by: string): void {
    hitBoss(this, damage, by);
  }

  // --- loose things ------------------------------------------------------
  private stepWaves(dt: number): void {
    for (const w of this.waves) {
      const from = w.begun ? w.r : -Infinity;
      w.begun = true;
      w.r += w.speed * dt;
      const name = { lap: 'cairn', pipes: 'pipes', thump: 'leap', broom: 'gran' }[w.kind];
      const visit = (e: Enemy, d: number): void => {
        if (e.hp <= 0 || d - e.r > w.r || d - e.r <= from) return;
        const k = d || 1;
        this.hit(e, w.damage, ((e.x - w.x) / k) * w.push, ((e.z - w.z) / k) * w.push, name);
      };
      if (w.max > 14) for (const e of this.enemies) visit(e, Math.hypot(e.x - w.x, e.z - w.z));
      else this.near(w.x, w.z, w.r, visit);
      if (this.boss) {
        const gap = this.bossGap(w.x, w.z);
        if (gap > from && gap <= w.r) {
          if (w.kind === 'lap' && !w.stale) thaw(this);
          this.hitBoss(w.damage, name);
        }
      }
    }
    this.waves = this.waves.filter((w) => w.r < w.max);
  }
  private stepNets(dt: number): void {
    for (const n of this.nets) {
      n.x += (n.vx + this.wind.x * 0.8) * dt;
      n.z += (n.vz + this.wind.z * 0.8) * dt;
      n.life -= dt;
      n.y += (this.floor(n.x, n.z) + 1 - n.y) * Math.min(1, 6 * dt);
      this.each(() => {
        if (n.life <= 0 || Math.hypot(n.x - this.x, n.z - this.z) >= HAGGIS.radius + 0.35 || Math.abs(n.y - this.y) >= 2) return;
        n.life = 0;
        if (this.tumble <= 0) this.hurt(ENEMIES.hunter.damage * this.wrath);
      });
    }
    this.nets = this.nets.filter((n) => n.life > 0);
  }
  private sweep(): void {
    let n = 0;
    for (const e of this.enemies) if (e.hp > 0) this.enemies[n++] = e;
    this.enemies.length = n;
  }
  private stepOats(dt: number): void {
    const reach = HAGGIS.pickup * (1 + 0.4 * this.passive('sporran'));
    const bonus = (this.passive('sporran') >= 3 ? 1.2 : 1) * (this.deal === 'hunt' ? 1.5 : 1) * (this.twist === 'harvest' ? 1.33 : 1);
    const drag = Math.exp(-2.6 * dt);
    let n = 0;
    for (const o of this.oatsOut) {
      o.t += dt;
      const to = this.closer(o.x, o.z);
      const dx = to.x - o.x;
      const dz = to.z - o.z;
      // Most of them are lying still, out of reach.
      if (!o.pulled && o.t >= 4 && beyond(dx, dz, reach) && !this.place.tidal) {
        o.vx = o.vz = 0;
        this.oatsOut[n++] = o;
        continue;
      }
      const d = Math.hypot(dx, dz) || 1;
      if (!o.pulled && d < reach && o.t > 0.25) o.pulled = true;
      if (o.pulled) {
        // The longer it has lain, the faster it comes. It stops at his feet, or it would go to and fro past him.
        const s = Math.min(11 + this.topSpeed + o.t * 2, (d - 0.5) / dt);
        o.vx = (dx / d) * s;
        o.vz = (dz / d) * s;
      } else if (this.wet(o.x, o.z) && this.place.tidal) {
        // Afloat: they bob in towards you.
        o.vx = (dx / d) * 0.8;
        o.vz = (dz / d) * 0.8;
      } else if (o.t < 4) {
        // Oats roll downhill, so the glens fill up.
        o.vx = o.vx * drag - this.ground.gradX(o.x, o.z) * 14 * dt;
        o.vz = o.vz * drag - this.ground.gradZ(o.x, o.z) * 14 * dt;
      } else o.vx = o.vz = 0;
      o.x += o.vx * dt;
      o.z += o.vz * dt;
      if (o.pulled && d < 1) {
        if (o.food) this.heal(20);
        else this.oats += o.value * bonus;
        this.events.push({ t: 'oat', food: o.food });
      } else this.oatsOut[n++] = o;
    }
    this.oatsOut.length = n;
  }
}
