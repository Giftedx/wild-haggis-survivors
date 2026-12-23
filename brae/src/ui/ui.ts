import { BARGAINS, BOSS_AT, BREED_IDS, BREEDS, CARDS, GREAT, HAGGIS, oatsFor, TWISTS } from '../sim/data.ts';
import type { BargainKey, BreedId, CardKey, PassiveKey } from '../sim/data.ts';
import type { Daily } from '../sim/daily.ts';
import { deedFor, DEEDS } from '../sim/deeds.ts';
import type { Deed, DeedId, unlocked } from '../sim/deeds.ts';
import type { Sim, SimEvent } from '../sim/sim.ts';
import { PLACE_IDS, PLACES } from '../sim/terrain.ts';
import type { PlaceId } from '../sim/terrain.ts';
import { BARGAIN_ICONS, CAIRN, CRONE_ICON, ICONS, LOCK, PIECE_ICON, portrait, TICK_MARK } from './icons.ts';
import { hubUrl, oldUrl } from './hub.ts';
import { JOBS, KEYS, moveKeys, rebind } from './keys.ts';
import type { Job, Keys } from './keys.ts';
import { MiniMap } from './map.ts';

/** What the next run will be. */
export interface Choice { breed: BreedId; place: PlaceId; dreich: boolean }
/** The best of today's goes. */
export interface Today { day: string; won: boolean; time: number; best: number }
export interface Settings { sound: number; music: number; shake: boolean; calm: boolean; big: boolean; keys: Keys; detail: 'auto' | '0' | '1' | '2'; open: boolean }

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};
const bothy = (cls: string): HTMLAnchorElement => {
  const a = el('a', cls, 'Back to the bothy');
  a.href = hubUrl(location.hostname, location.pathname);
  return a;
};
/** To the game that used to live here. Null where it isn't next door. */
const oldGame = (cls: string): HTMLAnchorElement | null => {
  const href = oldUrl();
  if (!href) return null;
  const a = el('a', cls, 'The old game');
  a.href = href;
  return a;
};
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** A hill's name in the middle of a sentence. */
const mid = (name: string): string => name.replace(/^The /, 'the ');
const nice = (day: string): string => new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
export const howItWent = (t: Today): string => (t.won ? `home in ${clock(t.time)}` : `${clock(t.time)}, ${t.best} of 6 cairns`);
/** What a card is called at its next level, and anything worth knowing before you take it. */
function face(sim: Sim, k: CardKey): { name: string; level: string; line: string; hint: string; great: boolean } {
  const c = CARDS[k];
  const lv = sim.levelOf(k);
  const great = c.great !== undefined && lv + 1 === GREAT;
  if (great) return { name: c.great!.name, level: `${c.name}, made great`, line: c.great!.line, hint: '', great };
  const last = c.weapon && lv + 1 === c.levels.length;
  const level = lv === 0 ? (c.weapon ? 'New weapon' : 'New') : last ? 'Final level' : `Level ${lv + 1}`;
  let hint = '';
  if (c.great) {
    const have = sim.passive(c.great.with) > 0;
    const other = CARDS[c.great.with].name;
    hint = last ? (have ? `Then comes ${c.great.name}` : `Get ${other} to make it great`) : have ? `Goes with your ${other}` : '';
  } else if (lv === 0) {
    const [w] = [...sim.weapons.keys()].filter((x) => CARDS[x].great!.with === (k as PassiveKey));
    if (w) hint = `Makes a full ${CARDS[w].name} great`;
  }
  return { name: c.name, level, line: c.levels[lv]!, hint, great };
}
const BUS_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v12h-2a2.5 2.5 0 0 1-5 0H9.5a2.5 2.5 0 0 1-5 0H3zm2 2v4h4V7zm5.5 0v4h4V7zM16 7v4h3V7z"/></svg>'.replace(/\.500/g, '.5');
/** Contour rings behind each card's picture. */
const RINGS = `<svg viewBox="0 0 200 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true" fill="none" stroke="#b8672c" stroke-opacity=".45" stroke-width="1.5">${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M${100 - 34 - i * 19} ${76 + i * 2}C${100 - 34 - i * 19} ${30 - i * 13} ${100 + 26 + i * 15} ${22 - i * 14} ${100 + 38 + i * 19} ${66 - i * 2}S${70 - i * 13} ${126 + i * 13} ${100 - 34 - i * 19} ${76 + i * 2}Z"/>`).join('')}</svg>`;

const LOST = [
  'Flat on your back with your wee legs in the air. We have all had Fridays like it.',
  "They'll have you on a tea towel by Tuesday.",
  'Gran says you were very brave. Gran says that about everybody.',
  'You went down swinging. Well. Rolling.',
];
const WON = {
  bus: ["The bus is on its side in a bog and the driver's asking for his mammy.", 'Fifty-two seats, one star. The moor is yours.'],
  cailleach: ['She says it was a draw. She says she’ll be back in November.', 'The auld yin’s away to her bed. Spring can come now.'],
};
const BOSS = {
  bus: { name: 'McTavish See-It-All Tours', due: 'Bus due in', it: 'the bus comes', won: 'You saw off the bus', icon: BUS_ICON },
  cailleach: { name: 'The Cailleach', due: 'Cailleach in', it: 'the Cailleach comes', won: 'You thawed the winter', icon: CRONE_ICON },
};

export class Ui {
  readonly root: HTMLElement;
  private readonly hud = el('div', 'hud');
  private readonly map = new MiniMap();
  private readonly layer = el('div');
  private readonly p: Record<string, HTMLElement> = {};
  private readonly was = new Map<string, string>();
  private queue: { text: string; hold: number; key: string }[] = [];
  private sayLeft = 0;
  private told = new Set<string>();
  private kitSeen = '';
  private opened = 0;
  private wrong = 0;
  private crowded = 0;
  private noteLeft = 0;
  private mapped = -1;
  /** Which side the hill goes on. */
  private hand = 'right';
  private keys: Keys = KEYS;
  touch = matchMedia('(pointer: coarse)').matches;
  onLeap: () => void = () => {};
  onPause: () => void = () => {};

  constructor(root: HTMLElement) {
    this.root = root;
    this.hud.innerHTML = `
      <div class="edge" data-p="edge"></div>
      <div class="oats"><i data-p="oats"></i></div>
      <div class="vital"><div class="bar"><b data-p="ghost"></b><i data-p="hp"></i></div><p><span data-p="hpt"></span><span data-p="lvl"></span></p><div class="kit" data-p="kit"></div></div>
      <div class="clock" data-p="clock"><small data-p="due"></small><span data-p="time"></span></div>
      <div class="boss" data-p="boss" hidden><span data-p="bossname"></span><div><i data-p="bossbar"></i></div></div>
      <div class="corner"><div data-p="map"></div><div class="cairns" data-p="cairns">${CAIRN.repeat(6)}</div></div>
      <div class="stride" data-p="stride"><p data-p="stridet"></p><div class="track"><i data-p="strideb"></i><b data-p="ram"></b></div></div>
      <div class="say" data-p="say" role="status" aria-live="polite"></div>
      <div class="arrow" data-p="arrow" hidden></div>
      <div class="note" data-p="note" role="status"></div>
      <div class="stick" data-p="stick" hidden><i></i></div>`;
    for (const e of this.hud.querySelectorAll<HTMLElement>('[data-p]')) this.p[e.dataset.p!] = e;
    this.map.canvas.className = 'map';
    this.map.canvas.setAttribute('aria-label', 'Map of the moor');
    this.p.map!.append(this.map.canvas);
    const pause = el('button', 'round', '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 3h4v14H4zM12 3h4v14h-4z"/></svg>');
    pause.setAttribute('aria-label', 'Pause');
    pause.onclick = () => this.onPause();
    this.hud.querySelector('.corner')!.append(pause);
    const leap = el('button', 'leap', 'Leap');
    leap.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.onLeap();
    });
    this.p.leap = leap;
    this.hud.append(leap);
    // The page comes with the title already on it. It goes when the first real sheet opens.
    this.layer.append(...root.children);
    root.append(this.hud, this.layer);
    this.setTouch(this.touch);
    this.hud.hidden = true;
  }
  setTouch(on: boolean): void {
    this.touch = on;
    this.p.leap!.hidden = !on;
    this.root.classList.toggle('touch', on);
  }

  setLook(big: boolean, keys: Keys): void {
    this.root.classList.toggle('big', big);
    this.keys = keys;
  }

  private set(k: string, prop: string, v: string): void {
    const id = k + prop;
    if (this.was.get(id) === v) return;
    this.was.set(id, v);
    if (prop === 'text') this.p[k]!.textContent = v;
    else if (prop === 'class') this.p[k]!.className = v;
    else if (prop === 'hidden') this.p[k]!.hidden = v === '1';
    else this.p[k]!.style.setProperty(prop, v);
  }

  begin(sim: Sim): void {
    const boss = BOSS[sim.place.boss];
    this.set('due', 'text', boss.due);
    this.set('bossname', 'text', boss.name);
    this.p.arrow!.innerHTML = boss.icon;
    this.set('note', 'class', 'note');
    this.noteLeft = 0;
    this.hand = sim.breed.side > 0 ? 'right' : 'left';
    this.told.clear();
    this.mapped = -1;
    this.queue = [];
    this.sayLeft = 0;
    this.wrong = this.crowded = 0;
    this.kitSeen = '';
    this.hud.hidden = false;
    this.clear();
    this.set('say', 'class', 'say');
  }
  /** One line at a time, each only once a run. */
  private tell(key: string, text: string, hold = 4, now = false): void {
    if (this.told.has(key)) return;
    this.told.add(key);
    if (now) {
      this.queue = [];
      this.sayLeft = 0;
    }
    this.queue.push({ key, text, hold });
  }

  onEvent(e: SimEvent, sim: Sim): void {
    const left = sim.lit.filter((l) => !l).length;
    const { hand } = this;
    if (e.t === 'tumble') this.tell(`t${Math.min(2, ++this.wrong)}`, this.wrong === 1 ? `Wrong way round! Keep the hill on your ${hand}.` : `Hill on your ${hand}. Your short legs are on that side.`, 3.5, true);
    else if (e.t === 'lap' && e.first && left > 0 && !sim.boss) {
      const name = sim.hills[e.hill]!.name;
      this.tell(`c${left}`, left === sim.hills.length - 1 ? `${name} is lit! Every fire makes you hit harder. Five to go.` : `${name} is lit. ${left} to go.`, 3.4, true);
    } else if (e.t === 'warden') this.tell(`w${sim.time | 0}`, this.told.has('warden') ? `They’re after the fire on ${mid(sim.hills[e.hill]!.name)}.` : `Health and Safety! They’re after the fire on ${mid(sim.hills[e.hill]!.name)}. Stop the one in the blue ring.`, this.told.has('warden') ? 3 : 4.8, true), this.told.add('warden');
    else if (e.t === 'doused') this.tell(`d${sim.time | 0}`, `${sim.hills[e.hill]!.name} is out. Once round lights it again.`, 3.4, true);
    else if (e.t === 'saved') this.tell(`s${sim.time | 0}`, 'That’s them told. The fire’s safe.', 2.6, true);
    else if (e.t === 'pie') this.tell('pie', 'Gran’s got a pie out. It’s on the map if you’re needing it.', 4);
    else if (e.t === 'gran') this.tell(`g${sim.stats.pies}`, sim.stats.pies === 1 ? '“Get that down ye. I’ll see to this lot.”' : '“Another? Ye’re wasting away.”', 3.2, true);
    else if (e.t === 'piece') this.tell('piece', 'Lucky you had a piece in your pocket.', 3, true);
    else if (e.t === 'great') this.tell(`gr${e.card}`, `${CARDS[e.card].great!.name}!`, 2.6, true);
    else if (e.t === 'fulltilt') this.tell('tilt', 'Full tilt! Run right through them.', 3, true);
    else if (e.t === 'allcairns') this.tell('all', 'All six lit. The moor’s with you now.', 5, true);
    else if (e.t === 'arrives') {
      if (sim.place.boss === 'bus') this.tell('bus', 'Here’s the bus. Get a hill between you and it.', 4.5, true);
      else {
        this.tell('crone', 'The Cailleach. She’s frozen hard, and she’s come for your fires.', 4.5, true);
        this.tell('crone2', 'Finish a lap with her near the hill. The blast will thaw her.', 5);
      }
    } else if (e.t === 'busaim') this.tell('aim', 'It’s lining you up. Stand on a slope and jump clear.', 4);
    else if (e.t === 'beached') this.tell('beach', 'It’s stuck! It takes double while its wheels are spinning.', 3.6, true);
    else if (e.t === 'snuffing' && sim.boss) this.tell('snuff', `She’s putting out ${mid(sim.hills[sim.boss.hill]!.name)}. Get round it before she’s done!`, 3.6);
    else if (e.t === 'thaw') this.tell('thaw', 'She’s thawing! Give her everything.', 3.4, true);
    else if (e.t === 'slam') this.tell('slam', 'Leap the frost!', 2.4, true);
    else if (e.t === 'hail') this.tell('hail', 'Hail. Keep out of the blue rings.', 3);
    else if (e.t === 'gustwarn') this.tell('gust', 'Wind’s getting up. It shoves you less when you’re running well.', 3.8);
    else if (e.t === 'moment') {
      this.tell(e.key, {
        midges: 'Midges! They don’t mind hills.', party: sim.place.winter ? 'A whole hillwalking club, from every side.' : 'A coach party, from every side. Get up to speed.',
        coos: 'Coos! They can’t charge uphill.', crows: 'Crows. Move when they stop to stare.', skiers: 'Skiers! Fast downhill, hopeless going up.',
      }[e.key], 3.6, true);
    }
  }
  /** Something ticked off Gran's list. */
  deed(d: Deed): void {
    this.p.note!.innerHTML = `${TICK_MARK}<p><strong>${d.name}</strong>${d.gives}</p>`;
    this.set('note', 'class', 'note on');
    this.noteLeft = 5.5;
  }

  frame(sim: Sim, dt: number, time: number, boss: { x: number; y: number; hidden: boolean } | null, thumb: { x: number; y: number; dx: number; dy: number } | null): void {
    const f = (n: number): string => `scaleX(${Math.max(0, Math.min(1, n)).toFixed(3)})`;
    this.set('oats', 'transform', f(sim.oats / oatsFor(sim.level)));
    this.set('hp', 'transform', f(sim.hp / sim.maxHp));
    this.set('ghost', 'transform', f(sim.hp / sim.maxHp));
    this.set('hpt', 'text', `${Math.ceil(sim.hp)} health`);
    this.set('lvl', 'text', `Level ${sim.level}`);
    const low = sim.hp / sim.maxHp;
    this.set('edge', 'opacity', (Math.max(0, 0.34 - low) * (1.5 + 0.5 * Math.sin(time * 5)) + (sim.grace > HAGGIS.hurtGrace - 0.2 && sim.tumble <= 0 ? 0.3 : 0)).toFixed(2));
    this.set('time', 'text', clock(Math.max(0, BOSS_AT - sim.time)));
    this.set('clock', 'class', sim.time > BOSS_AT - 30 ? 'clock late' : 'clock');
    this.set('clock', 'hidden', sim.boss ? '1' : '');
    this.set('boss', 'hidden', sim.boss ? '' : '1');
    if (sim.boss) {
      const b = sim.boss;
      this.set('bossbar', 'transform', f(b.hp / b.maxHp));
      this.set('boss', 'class', `boss${b.kind === 'cailleach' && b.thaw <= 0 ? ' cold' : b.thaw > 0 || b.mode === 'beached' ? ' soft' : ''}`);
    }
    this.noteLeft -= dt;
    if (this.noteLeft <= 0) this.set('note', 'class', 'note');

    const kit = [...sim.weapons].map(([k, v]) => k + v).join() + sim.piece;
    if (kit !== this.kitSeen) {
      this.kitSeen = kit;
      this.p.kit!.innerHTML = [...sim.weapons]
        .map(([k, v]) => `<div role="img" class="${v >= GREAT ? 'great' : ''}" aria-label="${v >= GREAT ? CARDS[k].great!.name : `${CARDS[k].name}, level ${v}`}">${ICONS[k]}<span>${[1, 2, 3, 4, 5].map((i) => `<u class="${i <= v ? 'on' : ''}"></u>`).join('')}</span></div>`)
        .join('') + (sim.piece ? `<div class="piece" role="img" aria-label="A piece in your pocket">${PIECE_ICON}</div>` : '');
    }
    sim.lit.forEach((on, i) => this.p.cairns!.children[i]!.classList.toggle('lit', on));

    const bad = sim.wobble > 0.12 || sim.tumble > 0;
    const full = sim.tilting;
    this.set('stride', 'class', `stride${bad ? ' bad' : full ? ' full' : ''}`);
    this.set('ram', 'left', `${sim.breed.ramAt * 100}%`);
    this.set('strideb', 'transform', f(bad ? Math.max(sim.wobble, sim.tumble > 0 ? 1 : 0) : sim.stride));
    this.set('stridet', 'text', sim.tumble > 0 ? 'Tumbling' : bad ? 'Wrong way' : full ? 'Full tilt' : sim.fit > 0.5 ? 'Good footing' : 'Stride');
    this.set('leap', '--wait', (sim.leapWait / HAGGIS.leapCooldown).toFixed(2));

    // The map is small and he crosses it slowly, so a few times a second is plenty.
    if (time - this.mapped > 0.06 || time < this.mapped) {
      this.mapped = time;
      this.map.draw(sim, time);
    }
    this.set('arrow', 'hidden', boss?.hidden && !sim.over ? '' : '1');
    if (boss?.hidden) {
      const a = Math.atan2(-boss.y * innerHeight, boss.x * innerWidth);
      const k = Math.min((innerWidth / 2 - 62) / Math.max(1e-3, Math.abs(Math.cos(a))), (innerHeight / 2 - 90) / Math.max(1e-3, Math.abs(Math.sin(a))));
      this.set('arrow', 'left', `${(innerWidth / 2 + Math.cos(a) * k).toFixed(0)}px`);
      this.set('arrow', 'top', `${(innerHeight / 2 + Math.sin(a) * k).toFixed(0)}px`);
      this.set('arrow', '--a', `${a.toFixed(2)}rad`);
    }
    this.set('stick', 'hidden', thumb ? '' : '1');
    if (thumb) {
      this.set('stick', 'left', `${thumb.x.toFixed(0)}px`);
      this.set('stick', 'top', `${thumb.y.toFixed(0)}px`);
      (this.p.stick!.firstElementChild as HTMLElement).style.transform = `translate(${thumb.dx.toFixed(0)}px, ${thumb.dy.toFixed(0)}px)`;
    }
    this.coach(sim, dt);
    this.sayLeft -= dt;
    if (this.sayLeft <= 0) {
      const n = this.queue.shift();
      if (n) {
        this.sayLeft = n.hold;
        this.set('say', 'text', n.text);
        this.set('say', 'class', 'say on');
      } else this.set('say', 'class', 'say');
    }
  }

  /** The first minute teaches by watching what you do, not by stopping you. */
  private coach(sim: Sim, dt: number): void {
    if (sim.over) return;
    if (sim.time > 0.4) this.tell('move', this.touch ? 'Drag anywhere to run. Make for the light on the hill.' : `Run with ${moveKeys(this.keys)}. Make for the light on the hill.`, 4.5);
    if (sim.hill >= 0 && sim.stats.laps === 0) this.tell('hill', `Follow the arrows round. Keep the hill on your ${this.hand}.`, 4.5);
    if (sim.lapAngle > 2.6 && sim.stats.laps === 0) this.tell('half', 'Halfway. Once right round lights the cairn.', 3.2);
    if (sim.ground.onIce(sim.x, sim.z) && !sim.airborne) this.tell('ice', 'Ice. You’ll keep your stride, but you’ll not stop.', 3.4);
    const { stones } = sim.place;
    if (!sim.stones.used && Math.hypot(sim.x - stones.x, sim.z - stones.z) < 19) this.tell('stones', 'Standing stones. Go once round them and see what they want.', 4);
    let close = 0;
    for (const e of sim.enemies) if (Math.abs(e.x - sim.x) < 3 && Math.abs(e.z - sim.z) < 3) close++;
    this.crowded = close >= 6 && sim.stride < 0.8 ? this.crowded + dt : 0;
    if (this.crowded > 0.5) this.tell('leap', this.touch ? 'Hemmed in? Leap over them.' : `Hemmed in? ${this.keys.leap[1]} leaps over them.`, 3.2, true);
  }

  // --- sheets --------------------------------------------------------------
  clear(): void {
    this.root.classList.remove('busy');
    this.layer.replaceChildren();
  }
  private open(node: HTMLElement, focus?: HTMLElement): void {
    this.root.classList.add('busy');
    this.layer.replaceChildren(node);
    this.opened = performance.now();
    focus?.focus({ preventScroll: true });
  }
  /** Stops a key still held from play picking something by accident. */
  get settled(): boolean {
    return performance.now() - this.opened > 380;
  }
  step(by: number): void {
    const all = [...this.layer.querySelectorAll<HTMLElement>('button, input, select, a')];
    if (all.length) all[(all.indexOf(document.activeElement as HTMLElement) + by + all.length) % all.length]!.focus();
  }
  press(): void {
    if (this.settled) (document.activeElement as HTMLElement | null)?.click();
  }
  pickNumber(n: number): void {
    if (this.settled) this.layer.querySelectorAll<HTMLElement>('.card')[n]?.click();
  }

  /** The title is where you pick your haggis and your moor. `focus` keeps the keyboard where it was. */
  title(o: { best: number; done: readonly DeedId[]; have: ReturnType<typeof unlocked>; before: boolean; choice: Choice; onChoose: (c: Choice) => void; onRun: () => void; onSettings: () => void; onList: () => void; onToday: (() => void) | null }, focus = 'run'): void {
    this.hud.hidden = true;
    const { choice, have } = o;
    const breed = BREEDS[choice.breed];
    const t = el('div', 'title');
    const [short, long] = breed.side > 0 ? ['right', 'left'] : ['left', 'right'];
    const box = el('div', 'in', `<h1>Wild Haggis</h1>
      <p class="lead">${o.done.length ? PLACES[choice.place].line : `Short legs on the ${short}, long legs on the ${long}. Run round the hills the right way and nobody can stop you. The tour bus gets here in four minutes.`}</p>`);
    const all: [string, HTMLElement][] = [];
    const add = (to: HTMLElement, key: string, cls: string, html: string, onclick: () => void): HTMLButtonElement => {
      const b = el('button', cls, html);
      b.onclick = onclick;
      all.push([key, b]);
      to.append(b);
      return b;
    };
    // Nothing to choose until there is something to choose from, but show what is out there.
    const line = el('p', 'about', `<strong>${breed.name}.</strong> ${breed.line}`);
    line.setAttribute('aria-live', 'polite');
    const faces = el('div', 'faces');
    const pick = <K extends BreedId | PlaceId>(to: HTMLElement, k: K, on: boolean, open: boolean, name: string, html: string, go: () => void): void => {
      const b = add(to, k, `${to === faces ? 'face' : 'chip'}${on ? ' on' : ''}${open ? '' : ' shut'}`, html, () => {
        if (open) go();
        else line.innerHTML = `<strong>${name}.</strong> ${k === 'corrie' ? 'To get here' : 'To meet this one'}: ${deedFor(k)!.name.toLowerCase()}.`;
      });
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', open ? name : `${name}, locked`);
    };
    for (const k of BREED_IDS) {
      const open = have.breeds.includes(k);
      pick(faces, k, k === choice.breed, open, BREEDS[k].name, portrait(k, have.gold) + (open ? '' : `<i>${LOCK}</i>`), () => o.onChoose({ ...choice, breed: k }));
    }
    const where = el('div', 'where');
    for (const k of PLACE_IDS) {
      const open = have.places.includes(k);
      pick(where, k, k === choice.place, open, PLACES[k].name, (open ? '' : LOCK) + PLACES[k].name, () => o.onChoose({ ...choice, place: k }));
    }
    if (have.dreich) add(where, 'dreich', `chip${choice.dreich ? ' on' : ''}`, 'Dreich day', () => o.onChoose({ ...choice, dreich: !choice.dreich })).setAttribute('aria-pressed', String(choice.dreich));
    const row = el('div', 'row');
    add(row, 'run', 'btn', 'Run', o.onRun);
    if (o.onToday) add(row, 'today', 'btn plain', 'Today’s run', o.onToday);
    add(row, 'list', 'btn plain', `Gran’s list ${o.done.length}/${DEEDS.length}`, o.onList);
    add(row, 'settings', 'btn plain', 'Settings', o.onSettings);
    box.append(faces, line, where, row, el('p', 'keys', (this.touch ? 'Drag to run. Tap Leap to jump.' : `${moveKeys(this.keys)} to run. ${this.keys.leap[1]} to leap.`) + (o.best ? ` Your fastest win here: ${clock(o.best)}.` : '')));
    t.append(box, bothy('btn plain bothy'));
    // Somebody who played the old one may well have come looking for it.
    const old = o.before ? oldGame('old') : null;
    if (old) t.append(old);
    this.open(t, all.find(([k]) => k === focus)?.[1]);
  }

  list(done: readonly DeedId[], onClose: () => void): void {
    const veil = el('div', 'veil');
    const box = el('div', 'sheet panel list', `<h2>Gran’s list</h2><ul>${DEEDS.map((d) => `<li class="${done.includes(d.id) ? 'done' : ''}"><i>${done.includes(d.id) ? TICK_MARK : ''}</i><p><strong>${d.name}</strong>${d.gives}</p></li>`).join('')}</ul>`);
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Gran’s list');
    const row = el('div', 'row');
    const close = el('button', 'btn', 'Right you are');
    close.onclick = onClose;
    row.append(close);
    box.append(row);
    veil.append(box);
    this.open(veil, close);
  }

  /** Same for everybody till midnight. */
  today(d: Daily, best: Today | null, o: { gold: boolean; onRun: () => void; onClose: () => void }): void {
    const veil = el('div', 'veil');
    const breed = BREEDS[d.breed];
    const twist = TWISTS[d.twist];
    const box = el('div', 'sheet panel today', `<h2>Today’s run</h2><p class="hint">${nice(d.day)}. The same for everybody till midnight.</p>
      <div class="who">${portrait(d.breed, o.gold)}<p><strong>${breed.name}</strong>${PLACES[d.place].name}</p></div>
      <p class="twist"><strong>${twist.name}</strong>${twist.line}</p>
      <p class="hint">${best ? `Your best today: ${howItWent(best)}.` : 'You’ve not been out yet today.'}</p>`);
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Today’s run');
    const row = el('div', 'row');
    const go = el('button', 'btn', 'Run');
    go.onclick = o.onRun;
    const back = el('button', 'btn plain', 'Not now');
    back.onclick = o.onClose;
    row.append(go, back);
    box.append(row);
    veil.append(box);
    this.open(veil, go);
  }

  bargain(sim: Sim, onPick: (k: BargainKey) => void): void {
    const veil = el('div', 'veil');
    const box = el('div', 'offer stones', '<h2>The stones have an offer</h2>');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'A bargain with the standing stones');
    const cards = el('div', 'cards');
    for (const k of sim.bargain!) {
      const b = BARGAINS[k];
      const card = el('button', 'card', `<div class="pic">${RINGS}${BARGAIN_ICONS[k]}</div><strong>${b.name}</strong><span>${b.get}</span><em>${b.cost}</em>`);
      card.onclick = () => { if (this.settled) onPick(k); };
      cards.append(card);
    }
    box.append(cards, el('p', '', 'They only ask once.'));
    veil.append(box);
    this.open(veil, cards.firstElementChild as HTMLElement);
  }

  offer(sim: Sim, onPick: (k: CardKey) => void, onSwap: () => void): void {
    const veil = el('div', 'veil');
    const box = el('div', 'offer', `<h2>Level ${sim.level}. Take one.</h2>`);
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Choose an upgrade');
    const cards = el('div', 'cards');
    for (const k of sim.offer!) {
      const c = face(sim, k);
      const b = el('button', `card${CARDS[k].weapon ? ' weapon' : ''}${c.great ? ' great' : ''}`, `<div class="pic">${RINGS}${ICONS[k]}</div><strong>${c.name}</strong><em>${c.level}</em><span>${c.line}${c.hint ? `<small>${c.hint}</small>` : ''}</span>`);
      b.onclick = () => { if (this.settled) onPick(k); };
      cards.append(b);
    }
    box.append(cards);
    if (sim.swaps > 0) {
      const swap = el('button', 'btn plain swap', 'Swap these');
      swap.onclick = () => { if (this.settled) onSwap(); };
      box.append(swap);
    }
    if (!this.touch) box.append(el('p', '', 'Press 1, 2 or 3, or click.'));
    veil.append(box);
    this.open(veil, cards.firstElementChild as HTMLElement);
  }

  settings(s: Settings, o: { paused: boolean; sim: Sim; onChange: (s: Settings) => void; onClose: () => void; onQuit: () => void; onKeys: () => void }): void {
    const veil = el('div', 'veil');
    const box = el('div', `sheet panel${o.paused ? ' paused' : ''}`, `<h2>${o.paused ? 'Paused' : 'Settings'}</h2>${o.paused ? this.pockets(o.sim) : ''}
      <label>Sounds <input type="range" min="0" max="1" step="0.05" name="sound" value="${s.sound}"></label>
      <label>Music <input type="range" min="0" max="1" step="0.05" name="music" value="${s.music}"></label>
      <label>Screen shake <input type="checkbox" name="shake" ${s.shake ? 'checked' : ''}></label>
      <label>Reduce flashing <input type="checkbox" name="calm" ${s.calm ? 'checked' : ''}></label>
      <label>Larger text <input type="checkbox" name="big" ${s.big ? 'checked' : ''}></label>
      <label>Picture <select name="detail">${([['auto', 'Automatic'], ['2', 'Best'], ['1', 'Lighter'], ['0', 'Fastest']] as const).map(([v, n]) => `<option value="${v}" ${v === s.detail ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      ${o.paused ? '' : `<label>Open every moor and haggis now <input type="checkbox" name="open" ${s.open ? 'checked' : ''}></label>`}`);
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', o.paused ? 'Paused' : 'Settings');
    const get = (n: string): HTMLInputElement => box.querySelector(`[name=${n}]`)!;
    box.oninput = () => o.onChange({ ...s, sound: +get('sound').value, music: +get('music').value, shake: get('shake').checked, calm: get('calm').checked, big: get('big').checked, detail: get('detail').value as Settings['detail'], open: o.paused ? s.open : get('open').checked });
    const row = el('div', 'row');
    const close = el('button', 'btn', o.paused ? 'Carry on' : 'Done');
    close.onclick = o.onClose;
    row.append(close);
    if (o.paused) {
      const quit = el('button', 'btn plain', 'End run');
      quit.onclick = o.onQuit;
      row.append(quit);
    }
    if (!this.touch) {
      const keys = el('button', 'btn plain', 'Keys');
      keys.onclick = o.onKeys;
      row.append(keys);
    }
    const out = o.paused ? bothy('btn plain') : oldGame('btn plain');
    if (out) row.append(out);
    box.append(row);
    veil.append(box);
    this.open(veil, close);
  }

  /** What he is carrying, for a look while paused. */
  private pockets(sim: Sim): string {
    const all = [...sim.weapons, ...sim.passives] as [CardKey, number][];
    const line = ([k, v]: [CardKey, number]): string => `<li class="${v >= GREAT ? 'great' : ''}">${ICONS[k]}<span>${v >= GREAT ? CARDS[k].great!.name : `${CARDS[k].name} ${v}`}</span></li>`;
    return `<ul class="have" aria-label="What you’re carrying">${all.map(line).join('')}${sim.deal ? `<li>${BARGAIN_ICONS[sim.deal]}<span>${BARGAINS[sim.deal].name}</span></li>` : ''}</ul>`;
  }

  /** Pick a job, press a key. */
  keySheet(keys: Keys, o: { onChange: (k: Keys) => void; onClose: () => void }): void {
    let now = keys;
    let asking: Job | null = null;
    const veil = el('div', 'veil');
    const box = el('div', 'sheet panel', '<h2>Keys</h2>');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Keys');
    const say = el('p', 'hint');
    say.setAttribute('aria-live', 'polite');
    const all = {} as Record<Job, HTMLButtonElement>;
    const show = (text = 'Pick one, then press the key you want. Arrow keys work too.'): void => {
      for (const j of Object.keys(JOBS) as Job[]) {
        all[j].textContent = asking === j ? 'Press a key' : now[j][1];
        all[j].setAttribute('aria-label', `${JOBS[j]}: ${now[j][1]}`);
        all[j].classList.toggle('on', asking === j);
      }
      say.textContent = text;
    };
    for (const j of Object.keys(JOBS) as Job[]) {
      const line = el('div', 'pair', `<span>${JOBS[j]}</span>`);
      all[j] = el('button', 'key');
      all[j].onclick = () => { asking = j; show(`Press a key for ${JOBS[j].toLowerCase()}. Escape to leave it.`); };
      line.append(all[j]);
      box.append(line);
    }
    const hear = (e: KeyboardEvent): void => {
      if (!asking) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      const job = asking;
      const next = e.code === 'Escape' ? now : rebind(now, job, e.code, e.key);
      if (!next) return show('The menus need that one. Try another.');
      asking = null;
      if (next !== now) o.onChange((now = next));
      show();
    };
    // Letting go of Space on a button counts as clicking it.
    const swallow = (e: KeyboardEvent): void => { if (e.code === 'Space' && performance.now() - heard < 600) e.preventDefault(); };
    let heard = -1e9;
    veil.addEventListener('keydown', (e) => { if (asking) heard = performance.now(); hear(e); });
    veil.addEventListener('keyup', swallow);
    const row = el('div', 'row');
    const close = el('button', 'btn', 'Done');
    close.onclick = o.onClose;
    const reset = el('button', 'btn plain', 'Put them back');
    reset.onclick = () => { asking = null; o.onChange((now = KEYS)); show(); };
    row.append(close, reset);
    box.append(say, row);
    veil.append(box);
    show();
    this.open(veil, close);
  }

  end(sim: Sim, o: { today: { d: Daily; best: Today; better: boolean } | null; best: boolean; earned: readonly Deed[]; done: readonly DeedId[]; onAgain: () => void; onTitle: () => void }): void {
    const won = sim.over === 'won';
    const boss = sim.place.boss;
    const six = sim.hills.length;
    const lines = won ? WON[boss] : LOST;
    // What Gran wants next: whatever this run came closest to.
    const next = DEEDS.filter((d) => !o.done.includes(d.id)).map((d) => ({ d, k: d.done(sim) })).sort((a, b) => b.k - a.k)[0];
    const tip = won
      ? sim.stats.best < six ? `Next time, light all six cairns before ${BOSS[boss].it}.` : 'All six cairns as well. That’s the lot.'
      : sim.stats.laps === 0 ? `Get up on a hill early, and go round with it on your ${this.hand}.`
        : !sim.boss ? 'Keep going round. At full tilt they bounce off you.'
          : boss === 'bus' ? 'Stand on a steep slope when the bus lines up. It gets stuck.' : 'Let her come to a lit cairn, then finish a lap of that hill.';
    const veil = el('div', 'veil');
    const box = el('div', 'sheet end', `<header><h2>${won ? BOSS[boss].won : 'Doon ye go'}</h2><p>${lines[Math.floor(sim.time * 7) % lines.length]}</p></header>
      <div class="body">${o.earned.map((d) => `<p class="got">${TICK_MARK}<span><strong>${d.name}</strong>${d.gives}</span></p>`).join('')}<dl>
        <div><dt>Time</dt><dd>${clock(sim.time)}</dd></div><div><dt>Folk seen off</dt><dd>${sim.stats.kills}</dd></div>
        <div><dt>Cairns lit</dt><dd>${sim.stats.best} of ${six}</dd></div><div><dt>Times round</dt><dd>${sim.stats.laps}</dd></div>
        <div><dt>At full tilt</dt><dd>${clock(sim.stats.tilt)}</dd></div><div><dt>Tumbles</dt><dd>${sim.stats.tumbles}</dd></div>
      </dl>${o.today ? `<p class="tip">${o.today.better ? 'Your best go today.' : `Your best today is still ${howItWent(o.today.best)}.`}</p>` : ''}<p class="tip">${o.best ? 'Your fastest win yet. ' : ''}${tip}</p>${next && !o.earned.length && !o.today ? `<p class="next">On Gran’s list: ${next.d.name.toLowerCase()}.${next.k > 0 ? ` You got ${Math.round(next.k * 100)}% of the way.` : ''}</p>` : ''}</div>`);
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Run over');
    const row = el('div', 'row');
    const again = el('button', 'btn', 'Again');
    again.onclick = () => { if (this.settled) o.onAgain(); };
    const home = el('button', 'btn plain', 'Title');
    home.onclick = () => { if (this.settled) o.onTitle(); };
    row.append(again, home);
    if (o.today) {
      const { d, best } = o.today;
      const copy = el('button', 'btn plain', 'Copy result');
      const text = `Wild Haggis, ${nice(d.day)}\n${BREEDS[d.breed].name}, ${PLACES[d.place].name}. ${TWISTS[d.twist].name}.\n${best.won ? `Home in ${clock(best.time)}` : `Lasted ${clock(best.time)}`}, ${best.best} of ${six} cairns lit`;
      copy.onclick = () => {
        navigator.clipboard?.writeText(text).then(() => { copy.textContent = 'Copied'; }, () => { copy.textContent = 'Couldn’t copy'; }) ?? (copy.textContent = 'Couldn’t copy');
      };
      row.append(copy);
    }
    row.append(bothy('btn plain'));
    box.querySelector('.body')!.append(row);
    veil.append(box);
    this.open(veil, again);
  }

  sorry(): void {
    const old = oldGame('btn');
    const box = el('div', 'sorry', `<div><p>This game needs WebGL, and this browser has it switched off. Try another browser, or turn on hardware acceleration in its settings.</p>${old ? '<p>The old game should still run here.</p>' : ''}</div>`);
    const row = el('div', 'row');
    if (old) row.append(old);
    row.append(bothy('btn plain'));
    box.firstElementChild!.append(row);
    this.layer.replaceChildren(box);
  }
}
