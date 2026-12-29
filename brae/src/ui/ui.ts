import { BARGAINS, BREED_IDS, BREEDS, CARDS, GREAT, HAGGIS, oatsFor, TWISTS } from '../sim/data.ts';
import type { BargainKey, BreedId, CardKey, PassiveKey } from '../sim/data.ts';
import type { Daily } from '../sim/daily.ts';
import { deedFor, DEEDS } from '../sim/deeds.ts';
import type { Deed, DeedId, unlocked } from '../sim/deeds.ts';
import { versus } from '../sim/ghost.ts';
import type { Ghost } from '../sim/ghost.ts';
import type { Sim, SimEvent } from '../sim/sim.ts';
import { onSummit, PLACE_IDS, PLACES } from '../sim/terrain.ts';
import type { BossKind, PlaceId } from '../sim/terrain.ts';
import { BARGAIN_ICONS, CAIRN, CRONE_ICON, ICONS, LOCK, PIECE_ICON, portrait, TICK_MARK, WORM_ICON } from './icons.ts';
import { hubUrl, oldUrl } from './hub.ts';
import { JOBS, KEYS, moveKeys, pairOf, rebind } from './keys.ts';
import type { Thumb } from './input.ts';
import type { Job, Keys } from './keys.ts';
import { MiniMap } from './map.ts';
import { arrowSpot } from './arrow.ts';
import { Speech } from './speech.ts';
import { say } from './say.ts';
import type { Words } from './say.ts';
import { BLAMED, BOSS, CHIEFS, LOST, STAYED, WON } from './words.ts';

/** What the next run will be. */
export interface Choice { breed: BreedId; place: PlaceId; dreich: boolean }
/** The best of today's goes. */
export interface Today { day: string; won: boolean; time: number; best: number }
export interface Settings { sound: number; music: number; shake: boolean; calm: boolean; gentle: boolean; big: boolean; keys: Keys; detail: 'auto' | '0' | '1' | '2'; open: boolean; words: Words }

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};
const bothy = (cls: string): HTMLAnchorElement => {
  const a = el('a', cls, say('Back to the bothy'));
  a.href = hubUrl(location.hostname, location.pathname);
  return a;
};
/** To the game that used to live here. Null where it isn't next door. */
const oldGame = (cls: string): HTMLAnchorElement | null => {
  const href = oldUrl();
  if (!href) return null;
  const a = el('a', cls, say('The old game'));
  a.href = href;
  return a;
};
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** A thing to do, part way through a sentence. It only gives up its first capital. */
const into = (deed: string): string => { const d = say(deed); return d.charAt(0).toLowerCase() + d.slice(1); };
/** A hill's name in the middle of a sentence. */
const mid = (name: string): string => say(name).replace(/^Th(?=[ea] )/, 'th');
/** Which side of him something is on. */
const sideOf = (side: number): string => (side > 0 ? say('right') : say('left'));
/** Browsers don't know the Scots for the days, so the names go through `say` like everything else. */
const nice = (day: string): string => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).formatToParts(new Date(`${day}T12:00:00`)).map((p) => say(p.value)).join('');
const howItWent = (t: Today): string => (t.won ? say('home in {time}', { time: clock(t.time) }) : say('{time}, {n} of 6 cairns', { time: clock(t.time), n: t.best }));
/** Who won, you or the ghost. */
function duel(sim: Sim, g: Ghost): string {
  const won = sim.over === 'won';
  const v = versus({ won, time: sim.time }, g);
  const by = Math.max(1, Math.round(Math.abs(sim.time - g.time)));
  const secs = by === 1 ? say('1 second') : say('{n} seconds', { n: by });
  if (v === 0) return say('Dead level with the ghost. Nobody’s happy with that.');
  if (v > 0) return won ? g.won ? say('You beat them home by {secs}.', { secs }) : say('You got home and they didn’t. You win.') : say('You lasted {secs} longer. You win.', { secs });
  return won ? say('They beat you home by {secs}.', { secs }) : g.won ? say('They got home. You didn’t. Again?') : say('They lasted {secs} longer.', { secs });
}
/** What a card is called at its next level, and anything worth knowing before you take it. */
function face(sim: Sim, k: CardKey): { name: string; level: string; line: string; hint: string; great: boolean } {
  const c = CARDS[k];
  const lv = sim.levelOf(k);
  const great = c.great !== undefined && lv + 1 === GREAT;
  if (great) return { name: say(c.great!.name), level: say('{name}, made great', { name: say(c.name) }), line: say(c.great!.line), hint: '', great };
  const last = c.weapon && lv + 1 === c.levels.length;
  const level = lv === 0 ? (c.weapon ? say('New weapon') : say('New')) : last ? say('Final level') : say('Level {n}', { n: lv + 1 });
  let hint = '';
  if (c.great) {
    const have = sim.passive(c.great.with) > 0;
    const other = say(CARDS[c.great.with].name);
    hint = last ? (have ? say('Then comes {name}', { name: say(c.great.name) }) : say('Get {name} to make it great', { name: other })) : have ? say('Goes with your {name}', { name: other }) : '';
  } else if (lv === 0) {
    const [w] = [...sim.weapons.keys()].filter((x) => CARDS[x].great!.with === (k as PassiveKey));
    if (w) hint = say('Makes a full {name} great', { name: say(CARDS[w].name) });
  }
  return { name: say(c.name), level, line: say(c.levels[lv]!), hint, great };
}
const BUS_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v12h-2a2.5 2.5 0 0 1-5 0H9.5a2.5 2.5 0 0 1-5 0H3zm2 2v4h4V7zm5.5 0v4h4V7zM16 7v4h3V7z"/></svg>'.replace(/\.500/g, '.5');
/** Contour rings behind each card's picture. */
const RINGS = `<svg viewBox="0 0 200 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true" fill="none" stroke="#b8672c" stroke-opacity=".45" stroke-width="1.5">${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M${100 - 34 - i * 19} ${76 + i * 2}C${100 - 34 - i * 19} ${30 - i * 13} ${100 + 26 + i * 15} ${22 - i * 14} ${100 + 38 + i * 19} ${66 - i * 2}S${70 - i * 13} ${126 + i * 13} ${100 - 34 - i * 19} ${76 + i * 2}Z"/>`).join('')}</svg>`;

const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 3h3l-1 12h-2zM12.5 17.5a2 2 0 1 1-.01 4 2 2 0 0 1 .01-4z"/></svg>';
const BOSS_ICONS: Record<BossKind, string> = { worm: WORM_ICON, bus: BUS_ICON, cailleach: CRONE_ICON };

/** What a Claude page lends the game, when it is running in one. */
interface Host { use(name: 'downloads'): Promise<{ save(file: { filename: string; data: Blob }): Promise<unknown> } | null> }

export class Ui {
  readonly root: HTMLElement;
  private readonly hud = el('div', 'hud');
  private readonly map = new MiniMap();
  private readonly speech = new Speech();
  /** Parts of the screen the arrow keeps off. */
  private busy: DOMRect[] = [];
  private looked = -9;
  private viewKey = '';
  private readonly layer = el('div');
  private readonly p: Record<string, HTMLElement> = {};
  private readonly was = new Map<string, string>();
  private queue: { text: string; hold: number; key: string }[] = [];
  private sayLeft = 0;
  private hillLesson = '';
  private told = new Set<string>();
  private kitSeen = '';
  private opened = 0;
  private settleMs = 380;
  private wrong = 0;
  private crowded = 0;
  private noteLeft = 0;
  /** Ticked off, and still to be said so. */
  private notes: Deed[] = [];
  private mapped = -1;
  /** Which side the hill goes on. */
  private side = 1;
  private keys: Keys = KEYS;
  /** Never been out before, so say a bit more. */
  private fresh = false;
  /** Playing with a gamepad. */
  pad = false;
  /** What Escape does with the sheet that is open. Null if it has to be answered. */
  back: (() => void) | null = null;
  touch = matchMedia('(pointer: coarse)').matches;
  /** Where the ghost is, if there is one. */
  rival: { x: number; z: number } | null = null;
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
      <div class="corner" data-p="corner"><div data-p="map"></div><div class="cairns" data-p="cairns">${CAIRN.repeat(6)}</div></div>
      <div class="stride" data-p="stride"><p data-p="stridet"></p><div class="track"><i data-p="strideb"></i><b data-p="ram"></b></div></div>
      <div class="stride pal" data-p="palstride" hidden><p data-p="palstridet"></p><div class="track"><i data-p="palstrideb"></i><b data-p="palram"></b></div></div>
      <div class="reel" data-p="reel" hidden><p><span data-p="reelt"></span><em data-p="reeln">${'<u></u>'.repeat(6)}</em></p><i data-p="reelb"></i></div>
      <div class="say" data-p="say" role="status" aria-live="polite"><span data-p="said"></span></div>
      <div class="arrow" data-p="arrow" hidden></div>
      <div class="note" data-p="note" role="status"></div>
      <div class="stick" data-p="stick" hidden><i></i></div><div class="stick" data-p="palstick" hidden><i></i></div>`;
    for (const e of this.hud.querySelectorAll<HTMLElement>('[data-p]')) this.p[e.dataset.p!] = e;
    this.map.canvas.className = 'map';
    this.p.map!.append(this.map.canvas);
    const pause = el('button', 'round', '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 3h4v14H4zM12 3h4v14h-4z"/></svg>');
    this.p.pause = pause;
    pause.onclick = () => this.onPause();
    this.p.corner!.append(pause);
    const leap = el('button', 'leap');
    leap.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.onLeap();
    });
    // Voice control, switches and screen readers click without ever pressing.
    leap.addEventListener('click', (e) => { if (e.detail === 0) this.onLeap(); });
    this.p.leap = leap;
    this.hud.append(leap);
    // The page comes with the title already on it. It goes when the first real sheet opens.
    this.layer.append(...root.children);
    this.hud.prepend(this.speech.el);
    root.append(this.hud, this.layer);
    this.setTouch(this.touch);
    this.reword();
    this.hud.hidden = true;
  }
  /** The few words that are there from the start, for when they change. The rest are found afresh each time they are shown. */
  reword(): void {
    this.set('leap', 'text', say('Leap'));
    this.p.pause!.setAttribute('aria-label', say('Pause'));
    this.map.canvas.setAttribute('aria-label', say('Map of the moor'));
    this.kitSeen = '';
  }
  setTouch(on: boolean): void {
    this.touch = on;
    this.set('leap', 'hidden', on && !this.root.classList.contains('pair') ? '' : '1');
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
    else if (prop === 'data') this.p[k]!.dataset.at = v;
    else this.p[k]!.style.setProperty(prop, v);
  }

  begin(sim: Sim, fresh = false): void {
    this.fresh = fresh;
    this.speech.hush();
    this.looked = -9;
    this.set('note', 'class', 'note');
    this.noteLeft = 0;
    this.notes = [];
    this.side = sim.breed.side;
    this.root.classList.toggle('pair', sim.pal !== null);
    this.set('palstride', 'hidden', sim.pal ? '' : '1');
    this.set('leap', 'hidden', sim.pal || !this.touch ? '1' : '');
    this.told.clear();
    this.mapped = -1;
    this.queue = [];
    this.hillLesson = '';
    this.sayLeft = 0;
    this.wrong = this.crowded = 0;
    this.kitSeen = '';
    this.hud.hidden = false;
    this.clear();
    this.set('say', 'class', 'say');
    this.rival = null;
  }
  /** Says whose ghost it is as they set off, and how it went for them when they are done. */
  ghost(g: Ghost, yours: boolean, done: boolean): void {
    if (!done) this.tell('ghost', yours ? say('The ghost is you, on your best go today.') : say('The ghost is how they ran it. Beat it.'), 4.5);
    else if (yours) this.tell('ghostly', g.won ? say('You were home by now last time.') : say('You’ve lasted longer than last time.'), 3.5, true);
    else this.tell('ghostly', g.won ? say('They were home by now. Get a shift on.') : say('That’s where they went down. You’re ahead.'), 4, true);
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
    this.speech.onEvent(e, sim);
    const boss = sim.boss?.kind;
    const left = sim.lit.filter((l) => !l).length;
    const hand = sideOf(this.side);
    if (e.t === 'tumble' && sim.pal) {
      const { breed } = sim.closer(e.x, e.z);
      const n = `t${breed.id}`;
      this.tell(this.told.has(n) ? `${n}2` : n, say('{name}! Wrong way round. Keep the hill on your {hand}.', { name: say(breed.name), hand: sideOf(breed.side) }), 3.5, true);
    } else if (e.t === 'meet') this.tell(e.whole ? 'meet' : 'pass', e.whole ? say('That’s the whole hill between you! Half the time.') : say('You’ve passed. Keep going till you meet again.'), 3.4, true);
    // Said twice, unless he still hasn't been right round one. Then it's worth saying again.
    else if (e.t === 'tumble') this.tell(`t${++this.wrong < 3 || (sim.stats.laps === 0 && this.wrong % 2 === 0) ? this.wrong : 2}`, this.wrong === 1 ? say('Wrong way round! Keep the hill on your {hand}.', { hand }) : say('Hill on your {hand}. Your short legs are on that side.', { hand }), 3.5, true);
    else if (e.t === 'lap' && e.first && left > 0 && !sim.boss) {
      const name = say(sim.hills[e.hill]!.name);
      this.tell(`c${left}`, left === sim.hills.length - 1 ? say('{name} is lit! Every fire makes you hit harder. Five to go.', { name }) : say('{name} is lit. {n} to go.', { name, n: left }), 3.4, true);
      if (sim.stats.laps === 1) this.tell('reel', say('Straight on to the next hill, before the bar runs out! That’s a reel.'), 4.6);
    } else if (e.t === 'warden') this.tell(`w${sim.time | 0}`, this.told.has('warden') ? say('They’re after the fire on {hill}.', { hill: mid(sim.hills[e.hill]!.name) }) : say('Health and Safety! They’re after the fire on {hill}. Stop the one in the blue ring.', { hill: mid(sim.hills[e.hill]!.name) }), this.told.has('warden') ? 3 : 4.8, true), this.told.add('warden');
    else if (e.t === 'doused') this.tell(`d${sim.time | 0}`, say('{name} is out. Once round lights it again.', { name: say(sim.hills[e.hill]!.name) }), 3.4, true);
    else if (e.t === 'saved') this.tell(`s${sim.time | 0}`, say('That’s them told. The fire’s safe.'), 2.6, true);
    else if (e.t === 'oat' && !e.food) { if (this.fresh && sim.level === 1) this.tell('oats', say('Oats! They fill the yellow line up top. Fill it and you get to pick a card.'), 4.6); }
    else if (e.t === 'pie') this.tell('pie', say('Gran’s got a pie out. It’s on the map if you’re needing it.'), 4);
    else if (e.t === 'gran') this.tell(`g${sim.stats.pies}`, sim.stats.pies === 1 ? say('“Get that down ye. I’ll see to this lot.”') : say('“Another? Ye’re wasting away.”'), 3.2, true);
    else if (e.t === 'piece') this.tell('piece', say('Lucky you had a piece in your pocket.'), 3, true);
    else if (e.t === 'great') this.tell(`gr${e.card}`, `${say(CARDS[e.card].great!.name)}!`, 2.6, true);
    else if (e.t === 'fulltilt') this.tell('tilt', say('Full tilt! Run right through them.'), 3, true);
    else if (e.t === 'allcairns') this.tell('all', say('All six lit. The moor’s with you now.'), 5, true);
    else if (e.t === 'arrives') {
      if (boss === 'bus') this.tell(`bus${sim.beaten}`, say('Here’s the bus. Get a hill between you and it.'), 4.5, true);
      else if (boss === 'worm') {
        this.tell(`worm${sim.beaten}`, say('The Stoor Worm. In the water it’s quick, and most things slide off it.'), 4.5, true);
        this.tell('worm2', say('Go once round a hill. That turns the tide and leaves it stranded.'), 5);
      } else {
        this.tell(`crone${sim.beaten}`, say('The Cailleach. She’s frozen hard, and she’s come for your fires.'), 4.5, true);
        this.tell('crone2', say('Finish a lap with her near the hill. The blast will thaw her.'), 5);
      }
    } else if (e.t === 'busaim') this.tell(`aim${boss}`, boss === 'worm' ? say('It’s lining you up. Get out of the water.') : say('It’s lining you up. Stand on a slope and jump clear.'), 4);
    else if (e.t === 'beached') this.tell(`beach${boss === 'worm' ? sim.stats.beached : ''}`, boss === 'worm' ? say('It’s stranded! Get into it before the tide’s back.') : say('It’s stuck! It takes double while its wheels are spinning.'), 3.6, true);
    else if (e.t === 'snuffing' && sim.boss) this.tell('snuff', say('She’s putting out {hill}. Get round it before she’s done!', { hill: mid(sim.hills[sim.boss.hill]!.name) }), 3.6);
    else if (e.t === 'thaw') this.tell('thaw', say('She’s thawing! Give her everything.'), 3.4, true);
    else if (e.t === 'slam') this.tell(`slam${boss}`, boss === 'worm' ? say('Leap the wave!') : say('Leap the frost!'), 2.4, true);
    else if (e.t === 'hail') this.tell(`hail${boss}`, boss === 'worm' ? say('It spits. Keep out of the blue rings.') : say('Hail. Keep out of the blue rings.'), 3);
    else if (e.t === 'gustwarn') this.tell('gust', say('Wind’s getting up. It shoves you less when you’re running well.'), 3.8);
    else if (e.t === 'rage') this.tell(`rage${sim.beaten}`, boss === 'bus' ? say('Half way! The driver’s raging now.') : boss === 'worm' ? say('Half way! Now it’s in a mood.') : say('Half way! She’s lost her patience.'), 3.2, true);
    else if (e.t === 'tidein') {
      if (boss !== 'worm') this.tell(this.told.has('tide') ? `tide${sim.time | 0}` : 'tide', this.told.has('tide') ? say('Tide’s coming in.') : say('Tide’s coming in! Up a hill, or you’ll be wading.'), 3.6);
    } else if (e.t === 'tideout') {
      if (sim.stats.laps) this.tell('ebb', say('Every time round sends the tide back out.'), 3.6);
    } else if (e.t === 'chief') this.tell(`chief${sim.beaten}`, say(CHIEFS[e.kind].comes), 4.6, true);
    else if (e.t === 'chiefdown') this.tell(`chiefdown${sim.beaten}`, say(CHIEFS[e.kind].goes), 3.4, true);
    else if (e.t === 'streak') this.tell(`n${sim.time | 0}`, e.n >= 40 ? say('{n} in one go! Somebody stop this animal.', { n: e.n }) : e.n >= 25 ? say('{n} in one go! They’ll be talking about that.', { n: e.n }) : say('{n} in one go!', { n: e.n }), 2.2);
    else if (e.t === 'reel') {
      if (e.full) this.tell(`full${sim.stats.reels}`, sim.stats.reels === 1 ? say('A full reel! All six hills and never a foot wrong. Have a card on the house.') : say('Another full reel! Another card.'), 4.6, true);
      else this.tell(e.n < 4 ? 'reel2' : `reel${e.n}`, e.n < 4 ? say('You’re reeling! Every new hill makes the blast bigger.') : e.n === 4 ? say('Four in a row! Two more for a full reel.') : say('Five! One more hill. Don’t fall over.'), 3.2);
    } else if (e.t === 'reelend') { if (e.n > 2) this.tell(`end${sim.time | 0}`, say('That’s the reel done, at {n}.', { n: e.n }), 2.2); }
    else if (e.t === 'stayout') this.tell(`out${sim.beaten}`, say('Right then. Another day, more folk, and somebody worse on the way.'), 4.6, true);
    else if (e.t === 'moment') {
      this.tell(e.key, {
        midges: say('Midges! They don’t mind hills.'), party: sim.place.winter ? say('A whole hillwalking club, from every side.') : sim.place.tidal ? say('The whole swimming club, from every side.') : say('A coach party, from every side. Get up to speed.'),
        coos: say('Coos! They can’t charge uphill.'), crows: say('Crows. Move when they stop to stare.'), skiers: say('Skiers! Fast downhill, hopeless going up.'), gulls: say('Gulls. They want your oats, and then you.'), partans: say('Partans! Big crabs. They can’t charge uphill.'),
      }[e.key], 3.6, true);
    }
  }
  /** Something ticked off Gran's list. */
  deed(d: Deed): void { this.notes.push(d); }
  /** One note at a time, however many come at once. */
  private note(dt: number): void {
    this.noteLeft -= dt;
    if (this.noteLeft > 0) return;
    const d = this.notes.shift();
    this.set('note', 'class', d ? 'note on' : 'note');
    if (!d) return;
    this.p.note!.innerHTML = `${TICK_MARK}<p><strong>${say(d.name)}</strong>${say(d.gives)}</p>`;
    this.noteLeft = 5.5;
  }

  frame(sim: Sim, dt: number, time: number, mark: { x: number; y: number; hidden: boolean; hill?: boolean } | null, thumbs: readonly (Thumb | null)[], where: (x: number, y: number, z: number) => { x: number; y: number } | null): void {
    this.speech.frame(sim, dt, where, this.root.querySelector('.say.on > span'), this.p.corner!);
    const f = (n: number): string => `scaleX(${Math.max(0, Math.min(1, n)).toFixed(3)})`;
    this.set('oats', 'transform', f(sim.oats / oatsFor(sim.level)));
    this.set('hp', 'transform', f(sim.hp / sim.maxHp));
    this.set('ghost', 'transform', f(sim.hp / sim.maxHp));
    this.set('hpt', 'text', say('{n} health', { n: Math.ceil(sim.hp) }));
    this.set('lvl', 'text', say('Level {n}', { n: sim.level }));
    const low = sim.hp / sim.maxHp;
    this.set('edge', 'opacity', (Math.max(0, 0.34 - low) * (1.5 + 0.5 * Math.sin(time * 5)) + ([sim, sim.pal].some((r) => r && r.grace > HAGGIS.hurtGrace - 0.2 && r.tumble <= 0) ? 0.3 : 0)).toFixed(2));
    this.set('time', 'text', clock(Math.max(0, sim.bossAt - sim.time)));
    this.set('clock', 'class', sim.time > sim.bossAt - 30 ? 'clock late' : 'clock');
    this.set('clock', 'hidden', sim.boss ? '1' : '');
    this.set('due', 'text', say(BOSS[sim.next].due));
    const fight = sim.boss || (sim.chief && !sim.over);
    this.set('boss', 'hidden', fight ? '' : '1');
    this.set('say', 'data', fight ? 'low' : '');
    this.set('bossname', 'text', sim.boss ? say(BOSS[sim.boss.kind].name) : sim.chief ? say(CHIEFS[sim.chief.kind].name) : '');
    if (!sim.boss && sim.chief) {
      this.set('bossbar', 'transform', f(sim.chief.who.hp / sim.chief.max));
      this.set('boss', 'class', 'boss chief');
    }
    if (sim.boss) {
      const b = sim.boss;
      this.set('bossbar', 'transform', f(b.hp / b.maxHp));
      this.set('boss', 'class', `boss${(b.kind === 'cailleach' && b.thaw <= 0) || (b.kind === 'worm' && b.mode !== 'beached') ? ' cold' : b.thaw > 0 || b.mode === 'beached' ? ' soft' : ''}`);
    }
    this.note(dt);

    const kit = [...sim.weapons].map(([k, v]) => k + v).join() + sim.piece;
    if (kit !== this.kitSeen) {
      this.kitSeen = kit;
      this.p.kit!.innerHTML = [...sim.weapons]
        .map(([k, v]) => `<div role="img" class="${v >= GREAT ? 'great' : ''}" aria-label="${v >= GREAT ? say(CARDS[k].great!.name) : say('{name}, level {n}', { name: say(CARDS[k].name), n: v })}">${ICONS[k]}<span>${[1, 2, 3, 4, 5].map((i) => `<u class="${i <= v ? 'on' : ''}"></u>`).join('')}</span></div>`)
        .join('') + (sim.piece ? `<div class="piece" role="img" aria-label="${say('A piece in your pocket')}">${PIECE_ICON}</div>` : '');
    }
    sim.lit.forEach((on, i) => this.p.cairns!.children[i]!.classList.toggle('lit', on));

    const legs = (pal: '' | 'pal', usual: string): void => {
      const bad = sim.wobble > 0.12 || sim.tumble > 0;
      const full = sim.tilting;
      this.set(`${pal}stride`, 'class', `stride${pal && ' pal'}${bad ? ' bad' : full ? ' full' : ''}`);
      this.set(`${pal}ram`, 'left', `${sim.breed.ramAt * 100}%`);
      this.set(`${pal}strideb`, 'transform', f(bad ? Math.max(sim.wobble, sim.tumble > 0 ? 1 : 0) : sim.stride));
      this.set(`${pal}stridet`, 'text', sim.tumble > 0 ? say('Tumbling') : bad ? say('Wrong way') : full ? say('Full tilt') : sim.fit > 0.5 ? say('Good footing') : usual);
    };
    legs('', sim.pal ? say(sim.breed.name) : say('Stride'));
    if (sim.pal) sim.asPal(() => legs('pal', say(sim.breed.name)));
    const { reel } = sim;
    const links = reel.hills.length;
    this.set('reel', 'hidden', links && !sim.over ? '' : '1');
    if (links) {
      this.set('reel', 'class', `reel${reel.t < 2 ? ' late' : ''}`);
      this.set('reelt', 'text', links === 1 ? say('Next hill') : say('Reel of {n}', { n: links }));
      this.set('reelb', 'transform', f(reel.t / reel.from));
      [...this.p.reeln!.children].forEach((u, i) => u.classList.toggle('on', i < links));
    }
    this.set('leap', '--wait', (sim.leapWait / HAGGIS.leapCooldown).toFixed(2));

    // The map is small and he crosses it slowly, so a few times a second is plenty.
    if (time - this.mapped > 0.06 || time < this.mapped) {
      this.mapped = time;
      this.map.draw(sim, time, this.rival);
    }
    this.set('arrow', 'hidden', mark?.hidden && !sim.over ? '' : '1');
    if (mark?.hidden) {
      this.set('arrow', 'class', `arrow${mark.hill ? ' hill' : ''}`);
      const icon = mark.hill ? CAIRN : sim.boss ? BOSS_ICONS[sim.boss.kind] : STAR;
      if (this.was.get('icon') !== icon) { this.was.set('icon', icon); this.p.arrow!.innerHTML = icon; }
      const a = Math.atan2(-mark.y * innerHeight, mark.x * innerWidth);
      const viewKey = `${innerWidth}x${innerHeight}`;
      if (time - this.looked > 1 || time < this.looked || this.viewKey !== viewKey) {
        this.looked = time;
        this.viewKey = viewKey;
        this.busy = [...this.hud.querySelectorAll('.vital, .corner, .stride, .reel, .leap, .clock, .boss, .say.on > span')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
      }
      const at = arrowSpot(a, innerWidth, innerHeight, this.busy);
      this.set('arrow', 'left', `${at.x.toFixed(0)}px`);
      this.set('arrow', 'top', `${at.y.toFixed(0)}px`);
      this.set('arrow', '--a', `${a.toFixed(2)}rad`);
    }
    (['stick', 'palstick'] as const).forEach((k, i) => {
      const thumb = thumbs[i];
      this.set(k, 'hidden', thumb ? '' : '1');
      if (!thumb) return;
      this.set(k, 'left', `${thumb.x.toFixed(0)}px`);
      this.set(k, 'top', `${thumb.y.toFixed(0)}px`);
      (this.p[k]!.firstElementChild as HTMLElement).style.transform = `translate(${thumb.dx.toFixed(0)}px, ${thumb.dy.toFixed(0)}px)`;
    });
    this.coach(sim, dt);
    this.sayLeft -= dt;
    if (this.sayLeft <= 0) {
      const n = this.queue.shift();
      this.hillLesson = n?.key === 'hill' ? n.text : '';
      if (n) {
        this.sayLeft = n.hold;
        this.set('said', 'text', n.text);
        this.set('say', 'class', 'say on');
      } else this.set('say', 'class', 'say');
    }
    // A queued lesson may arrive after the runner crossed the whole hill.
    // The painted trail exists only on a slope. Point back until re-entry.
    if (this.hillLesson) {
      const hill = sim.hills[sim.hill];
      const top = hill && onSummit(hill, sim.x, sim.z);
      this.set('said', 'text', !hill ? say('Climb onto a hill slope and run round it.') : top ? say('Run down the slope a little. Loops at the top don’t count.') : this.hillLesson);
      if (!hill || top) this.told.delete('hill');
      else this.told.add('hill');
    }
  }

  /** The first minute teaches by watching what you do, not by stopping you. */
  private coach(sim: Sim, dt: number): void {
    if (sim.over) return;
    if (sim.pal) {
      if (sim.time > 0.4) this.tell('two', say('Your short legs are on opposite sides, so you go round opposite ways.'), 4.6);
      if (sim.stats.laps === 0) this.tell('two2', say('Set off round the same hill together. When you meet, that’s once round.'), 5);
      if (Math.min(sim.hp / sim.maxHp, 1) < 0.35) this.tell('share', say('It’s the one lot of health between you. Mind each other.'), 3.6);
    } else if (sim.time > 0.4) this.tell('move', `${this.pad ? say('Run with the left stick.') : this.touch ? say('Drag anywhere to run.') : say('Run with {keys}.', { keys: moveKeys(this.keys) })} ${this.fresh ? say('Climb onto a hill slope and run round it.') : say('Make for the light on the hill.')}`, 4.5);
    if (!this.hillLesson && sim.hill >= 0 && sim.stats.laps === 0 && !sim.pal) this.tell('hill', say('Follow the arrows round. Keep the hill on your {hand}.', { hand: sideOf(this.side) }), 4.5);
    if (this.fresh && sim.stride > 0.35 && sim.stats.laps === 0) this.tell('bar', say('That’s your stride building. Get it past the mark and they bounce off you.'), 4.2);
    if (sim.lapAngle > 2.6 && sim.stats.laps === 0 && !sim.pal) this.tell('half', say('Halfway. Once right round lights the cairn.'), 3.2);
    if (sim.place.tidal && sim.time > 14) this.tell('sand', say('Tide’s out for now. It’ll not stay out.'), 3.6);
    if (sim.ground.onIce(sim.x, sim.z) && !sim.airborne) this.tell('ice', say('Ice. You’ll keep your stride, but you’ll not stop.'), 3.4);
    const { stones } = sim.place;
    if (!sim.stones.used && Math.hypot(sim.x - stones.x, sim.z - stones.z) < 19) this.tell('stones', say('Standing stones. Go once round them and see what they want.'), 4);
    let close = 0;
    for (const e of sim.enemies) if (Math.abs(e.x - sim.x) < 3 && Math.abs(e.z - sim.z) < 3) close++;
    this.crowded = close >= 6 && sim.stride < 0.8 ? this.crowded + dt : 0;
    if (this.crowded > 0.5 && !sim.pal) this.tell('leap', this.pad ? say('Hemmed in? {key} leaps over them.', { key: 'A' }) : this.touch ? say('Hemmed in? Leap over them.') : say('Hemmed in? {key} leaps over them.', { key: this.keys.leap[1] }), 3.2, true);
  }

  // --- sheets --------------------------------------------------------------
  clear(): void {
    this.back = null;
    this.hud.inert = false;
    this.root.classList.remove('busy');
    this.layer.replaceChildren();
  }
  /** Whatever is up in front of the moor, if anything is. */
  get sheet(): Element | null {
    return this.layer.firstElementChild;
  }
  private open(node: HTMLElement, focus?: HTMLElement, back: (() => void) | null = null, settleMs = 380): void {
    this.back = back;
    this.settleMs = settleMs;
    // Nothing behind a sheet can be reached with Tab, or read out.
    this.hud.inert = true;
    const box = node.querySelector('[role=dialog]');
    if (box) {
      box.setAttribute('aria-modal', 'true');
      const [name, more] = [box.querySelector('h2')!, box.querySelector('header p, .offer > p, .hint')];
      name.id = 'sheet-name';
      box.setAttribute('aria-labelledby', name.id);
      if (more) {
        more.id = 'sheet-more';
        box.setAttribute('aria-describedby', more.id);
      }
    }
    this.root.classList.add('busy');
    this.layer.replaceChildren(node);
    this.opened = performance.now();
    focus?.focus({ preventScroll: true });
  }
  /** Stops a key still held from play picking something by accident. */
  get settled(): boolean {
    return performance.now() - this.opened > this.settleMs;
  }
  step(by: number): void {
    const all = [...this.layer.querySelectorAll<HTMLElement>('button, input, select, a')];
    if (all.length) all[(all.indexOf(document.activeElement as HTMLElement) + by + all.length) % all.length]!.focus();
  }
  /** Left and right on a slider or a list change it. False if that isn't what has the focus. */
  nudge(by: number): boolean {
    const on = document.activeElement;
    if (on instanceof HTMLInputElement && on.type === 'range') by > 0 ? on.stepUp(2) : on.stepDown(2);
    else if (on instanceof HTMLSelectElement) on.selectedIndex = Math.max(0, Math.min(on.length - 1, on.selectedIndex + by));
    else return false;
    on.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }
  press(): void {
    if (this.settled) (document.activeElement as HTMLElement | null)?.click();
  }
  pickNumber(n: number): void {
    if (this.settled) this.layer.querySelectorAll<HTMLElement>('.card')[n]?.click();
  }

  /** The title is where you pick your haggis and your moor. `focus` keeps the keyboard where it was. */
  title(o: { best: number; done: readonly DeedId[]; have: ReturnType<typeof unlocked>; before: boolean; choice: Choice; onChoose: (c: Choice) => void; onRun: () => void; onSettings: () => void; onList: () => void; onPair: () => void; onToday: (() => void) | null }, focus = 'run'): void {
    this.hud.hidden = true;
    const { choice, have } = o;
    const breed = BREEDS[choice.breed];
    const t = el('div', 'title');
    const [short, long] = [sideOf(breed.side), sideOf(-breed.side)];
    const box = el('div', 'in', `<h1>Wild Haggis</h1>
      <p class="lead">${o.done.length ? say(PLACES[choice.place].line) : say('Short legs on the {short}, long legs on the {long}. Run round the hills the right way and nobody can stop you. The tour bus gets here in four minutes.', { short, long })}</p>`);
    const all: [string, HTMLElement][] = [];
    const add = (to: HTMLElement, key: string, cls: string, html: string, onclick: () => void): HTMLButtonElement => {
      const b = el('button', cls, html);
      b.onclick = onclick;
      all.push([key, b]);
      to.append(b);
      return b;
    };
    // Nothing to choose until there is something to choose from, but show what is out there.
    const line = el('p', 'about', `<strong>${say(breed.name)}.</strong> ${say(breed.line)}`);
    line.setAttribute('aria-live', 'polite');
    const faces = el('div', 'faces');
    const pick = <K extends BreedId | PlaceId>(to: HTMLElement, k: K, on: boolean, open: boolean, name: string, html: string, go: () => void): void => {
      const b = add(to, k, `${to === faces ? 'face' : 'chip'}${on ? ' on' : ''}${open ? '' : ' shut'}`, html, () => {
        if (open) go();
        else line.innerHTML = `<strong>${name}.</strong> ${k in PLACES ? say('To get here: {deed}.', { deed: into(deedFor(k)!.name) }) : say('To meet this one: {deed}.', { deed: into(deedFor(k)!.name) })}`;
      });
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', open ? name : say('{name}, locked', { name }));
    };
    for (const k of BREED_IDS) {
      const open = have.breeds.includes(k);
      pick(faces, k, k === choice.breed, open, say(BREEDS[k].name), portrait(k, have) + (open ? '' : `<i>${LOCK}</i>`), () => o.onChoose({ ...choice, breed: k }));
    }
    const where = el('div', 'where');
    for (const k of PLACE_IDS) {
      const open = have.places.includes(k);
      pick(where, k, k === choice.place, open, say(PLACES[k].name), (open ? '' : LOCK) + say(PLACES[k].name), () => o.onChoose({ ...choice, place: k }));
    }
    if (have.dreich) add(where, 'dreich', `chip${choice.dreich ? ' on' : ''}`, say('Dreich day'), () => o.onChoose({ ...choice, dreich: !choice.dreich })).setAttribute('aria-pressed', String(choice.dreich));
    const row = el('div', 'row');
    add(row, 'run', 'btn', say('Run'), o.onRun);
    if (o.onToday) add(row, 'today', 'btn plain', say('Today’s run'), o.onToday);
    add(row, 'pair', 'btn plain', say('Two of you'), o.onPair);
    add(row, 'list', 'btn plain', say('Gran’s list {n}/{of}', { n: o.done.length, of: DEEDS.length }), o.onList);
    add(row, 'settings', 'btn plain', say('Settings'), o.onSettings);
    const how = el('p', 'keys');
    // As plain text: a key can be called < or &.
    how.textContent = (this.pad ? say('Left stick to run. A to leap.') : this.touch ? say('Drag to run. Tap Leap to jump.') : say('{keys} to run, or hold the mouse. {leap} to leap. A gamepad works too.', { keys: moveKeys(this.keys), leap: this.keys.leap[1] })) + (o.best ? ` ${say('Your fastest win here: {time}.', { time: clock(o.best) })}` : '');
    box.append(faces, line, where, row, how);
    t.append(box, bothy('btn plain bothy'));
    // Somebody who played the old one may well have come looking for it.
    const old = o.before ? oldGame('old') : null;
    if (old) t.append(old);
    this.open(t, all.find(([k]) => k === focus)?.[1]);
  }

  list(done: readonly DeedId[], onClose: () => void): void {
    const veil = el('div', 'veil');
    const box = el('div', 'sheet panel list', `<h2>${say('Gran’s list')}</h2><ul>${DEEDS.map((d) => `<li class="${done.includes(d.id) ? 'done' : ''}"><i>${done.includes(d.id) ? TICK_MARK : ''}</i><p><strong>${say(d.name)}</strong>${say(d.gives)}</p></li>`).join('')}</ul>`);
    box.setAttribute('role', 'dialog');
    const row = el('div', 'row');
    const close = el('button', 'btn', say('Right you are'));
    close.onclick = onClose;
    row.append(close);
    box.append(row);
    veil.append(box);
    this.open(veil, close, onClose);
  }

  /** Who is who, and which keys are whose, before two of them set off. */
  pair(keys: Keys, o: { have: Parameters<typeof portrait>[1]; choice: Choice; onRun: () => void; onClose: () => void }): void {
    const veil = el('div', 'veil');
    const one = BREEDS[o.choice.breed];
    const two = BREEDS[one.side > 0 ? 'widdershins' : 'classic'];
    const whose = pairOf(keys);
    const box = el('div', 'sheet panel today two', `<h2>${say('Two of you')}</h2><p class="hint">${say('Your short legs are on opposite sides, so you go round a hill opposite ways. Meet round the back and it’s lit in half the time.')}</p>`);
    box.setAttribute('role', 'dialog');
    [one, two].forEach((b, i) => {
      const p = el('div', `who ${i ? 'blue' : 'gold'}`, `${portrait(b.id, o.have)}<p><strong>${say(b.name)}</strong>${say('Hill on your {hand}', { hand: sideOf(b.side) })}<small></small></p>`);
      // As plain text: a key can be called < or &.
      p.querySelector('small')!.textContent = this.touch ? say('Drag on the {side} half to run, tap it to leap', { side: sideOf(i ? 1 : -1) }) : i ? whose.palsSay : whose.mineSay;
      box.append(p);
    });
    box.append(el('p', 'hint', `${this.touch ? say('Best sideways on, flat between you.') : say('A gamepad goes to the second of you, or bring one each.')} ${say('You share your health and your cards.')}`));
    const row = el('div', 'row');
    const go = el('button', 'btn', say('Run'));
    go.onclick = o.onRun;
    const back = el('button', 'btn plain', say('Not now'));
    back.onclick = o.onClose;
    row.append(go, back);
    box.append(row);
    veil.append(box);
    this.open(veil, go, o.onClose);
  }

  /** Same for everybody till midnight. */
  today(d: Daily, best: Today | null, o: { have: { gold: boolean; feather: boolean }; onRun: () => void; onClose: () => void }): void {
    const veil = el('div', 'veil');
    const breed = BREEDS[d.breed];
    const twist = TWISTS[d.twist];
    const box = el('div', 'sheet panel today', `<h2>${say('Today’s run')}</h2><p class="hint">${say('{day}. The same for everybody till midnight.', { day: nice(d.day) })}</p>
      <div class="who">${portrait(d.breed, o.have)}<p><strong>${say(breed.name)}</strong>${say(PLACES[d.place].name)}</p></div>
      <p class="twist"><strong>${say(twist.name)}</strong>${say(twist.line)}</p>
      <p class="hint">${best ? say('Your best today: {how}.', { how: howItWent(best) }) : say('You’ve not been out yet today.')}</p>`);
    box.setAttribute('role', 'dialog');
    const row = el('div', 'row');
    const go = el('button', 'btn', say('Run'));
    go.onclick = o.onRun;
    const back = el('button', 'btn plain', say('Not now'));
    back.onclick = o.onClose;
    row.append(go, back);
    box.append(row);
    veil.append(box);
    this.open(veil, go, o.onClose);
  }

  /** Somebody has sent you their ghost. Null if the link got broken on the way. */
  dared(g: Ghost | null, o: { have: { gold: boolean; feather: boolean }; onRun: () => void; onClose: () => void }): void {
    const veil = el('div', 'veil');
    const box = el('div', 'sheet panel today');
    box.setAttribute('role', 'dialog');
    const row = el('div', 'row');
    const back = el('button', g ? 'btn plain' : 'btn', g ? say('Not now') : say('Right'));
    back.onclick = o.onClose;
    if (g) {
      const twist = g.twist && TWISTS[g.twist];
      box.innerHTML = `<h2>${say('You’ve been dared')}</h2><p class="hint">${say('Somebody sent you their ghost. It runs beside you, on the same moor with the same luck.')}</p>
        <div class="who">${portrait(g.breed, o.have)}<p><strong>${say(BREEDS[g.breed].name)}</strong>${g.dreich ? say('{place}, on a dreich day', { place: say(PLACES[g.place].name) }) : say(PLACES[g.place].name)}</p></div>
        <p class="twist"><strong>${g.won ? say('Home in {time}', { time: clock(g.time) }) : say('Lasted {time}', { time: clock(g.time) })}</strong>${g.gentle ? say('{kills} folk seen off, {n} of 6 cairns lit, with Gentle going on.', { kills: g.kills, n: g.best }) : say('{kills} folk seen off, {n} of 6 cairns lit.', { kills: g.kills, n: g.best })}${twist ? ` ${say(twist.name)}: ${say(twist.line)}` : ''}</p>
        <p class="hint">${g.won ? say('Get home quicker and you’ve won.') : say('Get home, or just last longer, and you’ve won.')}</p>`;
      const go = el('button', 'btn', say('Take it on'));
      go.onclick = o.onRun;
      row.append(go);
    } else box.innerHTML = `<h2>${say('That dare’s broken')}</h2><p class="hint">${say('Some of the link went missing on the way here. Ask them to send it again.')}</p>`;
    row.append(back);
    box.append(row);
    veil.append(box);
    this.open(veil, row.firstElementChild as HTMLElement, o.onClose);
  }

  bargain(sim: Sim, onPick: (k: BargainKey) => void): void {
    const veil = el('div', 'veil');
    const box = el('div', 'offer stones', `<h2>${say('The stones have an offer')}</h2>`);
    box.setAttribute('role', 'dialog');
    const cards = el('div', 'cards');
    for (const k of sim.bargain!) {
      const b = BARGAINS[k];
      const card = el('button', 'card', `<div class="pic">${RINGS}${BARGAIN_ICONS[k]}</div><strong>${say(b.name)}</strong><span>${say(b.get)}</span><em>${say(b.cost)}</em>`);
      card.onclick = () => { if (this.settled) onPick(k); };
      cards.append(card);
    }
    box.append(cards, el('p', '', say('They only ask once.')));
    veil.append(box);
    this.open(veil, cards.firstElementChild as HTMLElement);
  }

  offer(sim: Sim, onPick: (k: CardKey) => void, onSwap: () => void): void {
    const veil = el('div', 'veil');
    const box = el('div', 'offer', `<h2>${sim.free ? say('One for nothing. Take your pick.') : say('Level {n}. Take one.', { n: sim.level })}</h2>`);
    box.setAttribute('role', 'dialog');
    const cards = el('div', 'cards');
    for (const k of sim.offer!) {
      const c = face(sim, k);
      const b = el('button', `card${CARDS[k].weapon ? ' weapon' : ''}${c.great ? ' great' : ''}`, `<div class="pic">${RINGS}${ICONS[k]}</div><strong>${c.name}</strong><em>${c.level}</em><span>${c.line}${c.hint ? `<small>${c.hint}</small>` : ''}</span>`);
      b.onclick = () => { if (this.settled) onPick(k); };
      cards.append(b);
    }
    box.append(cards);
    if (sim.swaps > 0) {
      const swap = el('button', 'btn plain swap', say('Swap these'));
      swap.onclick = () => { if (this.settled) onSwap(); };
      box.append(swap);
    }
    if (!this.touch || this.pad) box.append(el('p', '', this.pad ? say('Pick with the stick. A takes it.') : say('Press 1, 2 or 3, or click.')));
    veil.append(box);
    this.open(veil, cards.firstElementChild as HTMLElement);
  }

  /** `focus` keeps the keyboard on the choice just made. */
  settings(s: Settings, o: { paused: boolean; sim: Sim; onChange: (s: Settings) => void; onClose: () => void; onQuit: () => void; onKeys: () => void }, focus?: string): void {
    const pick = (name: string, now: string, all: [string, string][]): string => `<select name="${name}">${all.map(([v, n]) => `<option value="${v}" ${v === now ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
    const veil = el('div', 'veil');
    const box = el('div', `sheet panel${o.paused ? ' paused' : ''}`, `<h2>${o.paused ? say('Paused') : say('Settings')}</h2>${o.paused ? this.pockets(o.sim) : ''}
      <label>${say('Sounds')} <input type="range" min="0" max="1" step="0.05" name="sound" value="${s.sound}"></label>
      <label>${say('Music')} <input type="range" min="0" max="1" step="0.05" name="music" value="${s.music}"></label>
      <label>${say('Shake and buzz')} <input type="checkbox" name="shake" ${s.shake ? 'checked' : ''}></label>
      <label>${say('Reduce flashing')} <input type="checkbox" name="calm" ${s.calm ? 'checked' : ''}></label>
      <label>${say('Gentle going')} <small>${say('half the hurt')}</small> <input type="checkbox" name="gentle" ${s.gentle ? 'checked' : ''}></label>
      <label>${say('Larger text')} <input type="checkbox" name="big" ${s.big ? 'checked' : ''}></label>
      <label>${say('Picture')} ${pick('detail', s.detail, [['auto', say('Automatic')], ['2', say('Best')], ['1', say('Lighter')], ['0', say('Fastest')]])}</label>
      <label>${say('Words')} ${pick('words', s.words, [['en', 'English'], ['sco', 'Scots']])}</label>
      ${o.paused ? '' : `<label>${say('Open every moor and haggis now')} <input type="checkbox" name="open" ${s.open ? 'checked' : ''}></label>`}`);
    box.setAttribute('role', 'dialog');
    const get = (n: string): HTMLInputElement => box.querySelector(`[name=${n}]`)!;
    box.oninput = () => o.onChange({ ...s, sound: +get('sound').value, music: +get('music').value, shake: get('shake').checked, calm: get('calm').checked, gentle: get('gentle').checked, big: get('big').checked, detail: get('detail').value as Settings['detail'], words: get('words').value as Words, open: o.paused ? s.open : get('open').checked });
    const row = el('div', 'row');
    const close = el('button', 'btn', o.paused ? say('Carry on') : say('Done'));
    close.onclick = o.onClose;
    row.append(close);
    if (o.paused) {
      const quit = el('button', 'btn plain', say('End run'));
      quit.onclick = o.onQuit;
      row.append(quit);
    }
    if (!this.touch) {
      const keys = el('button', 'btn plain', say('Keys'));
      keys.onclick = o.onKeys;
      row.append(keys);
    }
    if (document.fullscreenEnabled) {
      const full = el('button', 'btn plain', document.fullscreenElement ? say('Leave full screen') : say('Full screen'));
      full.onclick = () => {
        const go = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
        go.then(() => { full.textContent = document.fullscreenElement ? say('Leave full screen') : say('Full screen'); }, () => { full.textContent = say('Not allowed here'); });
      };
      row.append(full);
    }
    const out = o.paused ? bothy('btn plain') : oldGame('btn plain');
    if (out) row.append(out);
    box.append(row);
    veil.append(box);
    const on = focus && get(focus);
    this.open(veil, on || close, o.onClose);
    if (on) on.scrollIntoView({ block: 'nearest' });
  }

  /** What he is carrying, for a look while paused. */
  private pockets(sim: Sim): string {
    const all = [...sim.weapons, ...sim.passives] as [CardKey, number][];
    const line = ([k, v]: [CardKey, number]): string => `<li class="${v >= GREAT ? 'great' : ''}">${ICONS[k]}<span>${v >= GREAT ? say(CARDS[k].great!.name) : `${say(CARDS[k].name)} ${v}`}</span></li>`;
    return `<ul class="have" aria-label="${say('What you’re carrying')}">${all.map(line).join('')}${sim.deal ? `<li>${BARGAIN_ICONS[sim.deal]}<span>${say(BARGAINS[sim.deal].name)}</span></li>` : ''}</ul>`;
  }

  /** Pick a job, press a key. */
  keySheet(keys: Keys, o: { onChange: (k: Keys) => void; onClose: () => void }): void {
    let now = keys;
    let asking: Job | null = null;
    const veil = el('div', 'veil');
    const box = el('div', 'sheet panel', `<h2>${say('Keys')}</h2>`);
    box.setAttribute('role', 'dialog');
    const hint = el('p', 'hint');
    hint.setAttribute('aria-live', 'polite');
    const all = {} as Record<Job, HTMLButtonElement>;
    const show = (text = say('Pick one, then press the key you want. Arrow keys work too.')): void => {
      for (const j of Object.keys(JOBS) as Job[]) {
        all[j].textContent = asking === j ? say('Press a key') : now[j][1];
        all[j].setAttribute('aria-label', `${say(JOBS[j])}: ${now[j][1]}`);
        all[j].classList.toggle('on', asking === j);
      }
      hint.textContent = text;
    };
    for (const j of Object.keys(JOBS) as Job[]) {
      const line = el('div', 'pair', `<span>${say(JOBS[j])}</span>`);
      all[j] = el('button', 'key');
      // Not every browser gives a button the focus when it is clicked, and without it the key would never be heard.
      all[j].onclick = () => { asking = j; all[j].focus(); show(say('Press a key for {job}. Escape to leave it.', { job: say(JOBS[j]).toLowerCase() })); };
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
      if (!next) return show(say('The menus need that one. Try another.'));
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
    const close = el('button', 'btn', say('Done'));
    close.onclick = o.onClose;
    const reset = el('button', 'btn plain', say('Put them back'));
    reset.onclick = () => { asking = null; o.onChange((now = KEYS)); show(); };
    row.append(close, reset);
    box.append(hint, row);
    veil.append(box);
    // A click on the sheet itself has to keep the focus somewhere in here too.
    veil.tabIndex = -1;
    show();
    this.open(veil, close, o.onClose);
  }

  end(sim: Sim, o: { today: { d: Daily; best: Today; better: boolean } | null; best: boolean; earned: readonly Deed[]; done: readonly DeedId[]; card: HTMLCanvasElement | null; onAgain: () => void; onTitle: () => void; onStay: (() => void) | null; dare: Ghost | null; link: string | null }): void {
    const won = sim.over === 'won';
    const boss = sim.boss?.kind ?? sim.beat ?? sim.place.boss;
    const again2 = !won && sim.beaten > 0;
    const six = sim.hills.length;
    const lines = won ? WON[boss] : again2 ? STAYED : LOST;
    // What Gran wants next: whatever this run came closest to.
    const next = DEEDS.filter((d) => !o.done.includes(d.id)).map((d) => ({ d, k: d.done(sim) })).sort((a, b) => b.k - a.k)[0];
    const tip = won
      ? sim.stats.best < six ? say(BOSS[boss].tip) : say('All six cairns as well. That’s the lot.')
      : sim.pal && sim.stats.meets < 3 ? say('Set off round the same hill together, one each way. Every time you meet, that’s once round.')
        : sim.stats.laps === 0 ? say('Get up on a hill early, and go round with it on your {hand}.', { hand: sideOf(this.side) })
        : sim.stats.reel < 4 ? say('Go straight from one hill to the next without falling. Every one makes the blast bigger.')
        : !sim.boss ? say('Keep going round. At full tilt they bounce off you.')
          : boss === 'worm' ? say('When the worm comes, go once round a hill. It’s helpless on dry sand.') : boss === 'bus' ? say('Stand on a steep slope when the bus lines up. It gets stuck.') : say('Let her come to a lit cairn, then finish a lap of that hill.');
    const [most, much] = Object.entries(sim.stats.damage).sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
    const all = Object.values(sim.stats.damage).reduce((a, b) => a + b, 0);
    const what = most in CARDS ? ((sim.weapons.get(most as never) ?? 0) >= GREAT ? CARDS[most as CardKey].great!.name : CARDS[most as CardKey].name) : BLAMED[most];
    const did = what && all > 0 ? say('{what} did the most, {n}% of it.', { what: say(what), n: Math.round((much / all) * 100) }) : '';
    const veil = el('div', 'veil');
    const box = el('div', `sheet end${o.card ? ' won' : ''}`, `<header><h2>${won ? say(BOSS[boss].won) : again2 ? say('That’s yir lot') : say('Doon ye go')}</h2><p>${say(lines[Math.floor(sim.time * 7) % lines.length]!)}</p></header>
      <div class="body"><div class="gots${o.earned.length > 2 ? ' many' : ''}">${o.earned.map((d) => `<p class="got">${TICK_MARK}<span><strong>${say(d.name)}</strong>${say(d.gives)}</span></p>`).join('')}</div><dl>
        <div><dt>${say('Time')}</dt><dd>${clock(sim.time)}</dd></div><div><dt>${say('Folk seen off')}</dt><dd>${sim.stats.kills}</dd></div>
        <div><dt>${say('Cairns lit')}</dt><dd>${say('{n} of {of}', { n: sim.stats.best, of: six })}</dd></div><div><dt>${say('Times round')}</dt><dd>${sim.stats.laps}</dd></div>
        <div><dt>${say('Longest reel')}</dt><dd>${sim.stats.reels > 1 ? say('Full, {n} times', { n: sim.stats.reels }) : sim.stats.reels ? say('Full') : sim.stats.reel}</dd></div><div><dt>${sim.pal ? say('Met round the back') : say('Most in one go')}</dt><dd>${sim.pal ? sim.stats.meets : sim.stats.streak}</dd></div>
      </dl><p class="did">${did}</p>${o.dare ? `<p class="tip">${duel(sim, o.dare)}</p>` : ''}${o.today ? `<p class="tip">${o.today.better ? say('Your best go today.') : say('Your best today is still {how}.', { how: howItWent(o.today.best) })}</p>` : ''}<p class="tip">${o.best ? `${say('Your fastest win yet.')} ` : ''}${tip}</p>${next && !o.earned.length && !o.today ? `<p class="next">${say('On Gran’s list: {deed}.', { deed: into(next.d.name) })}${next.k > 0 ? ` ${say('You got {n}% of the way.', { n: Math.round(next.k * 100) })}` : ''}</p>` : ''}</div>`);
    box.setAttribute('role', 'dialog');
    const row = el('div', 'row');
    const again = el('button', 'btn', say('Again'));
    again.onclick = () => { if (this.settled) o.onAgain(); };
    const home = el('button', 'btn plain', say('Title'));
    home.onclick = () => { if (this.settled) o.onTitle(); };
    row.append(again);
    if (o.onStay) {
      const stay = el('button', 'btn plain', say('Stay out'));
      stay.onclick = () => { if (this.settled) o.onStay!(); };
      row.append(stay);
    }
    if (o.link) row.append(this.dareButton(sim, o.link, !!o.dare));
    row.append(home);
    if (o.card) this.keepsake(box.querySelector('.body')!, o.card, sim);
    if (o.today && !o.link) {
      const { d, best } = o.today;
      const copy = el('button', 'btn plain', say('Copy result'));
      const text = `Wild Haggis, ${nice(d.day)}\n${say(BREEDS[d.breed].name)}, ${say(PLACES[d.place].name)}. ${say(TWISTS[d.twist].name)}.\n${best.won ? say('Home in {time}, {n} of {of} cairns lit', { time: clock(best.time), n: best.best, of: six }) : say('Lasted {time}, {n} of {of} cairns lit', { time: clock(best.time), n: best.best, of: six })}`;
      copy.onclick = () => {
        navigator.clipboard?.writeText(text).then(() => { copy.textContent = say('Copied'); }, () => { copy.textContent = say('Couldn’t copy'); }) ?? (copy.textContent = say('Couldn’t copy'));
      };
      row.append(copy);
    }
    row.append(bothy('btn plain'));
    box.querySelector('.body')!.append(row);
    veil.append(box);
    veil.addEventListener('keyup', (e) => {
      if (e.code === 'Space' && !this.settled) e.preventDefault();
    });
    this.open(veil, again, null, 1000);
  }

  /** Sends your ghost to somebody. */
  private dareButton(sim: Sim, link: string, back: boolean): HTMLButtonElement {
    const b = el('button', 'btn plain', back ? say('Dare them back') : say('Dare a pal'));
    const how = { time: clock(sim.time), place: mid(sim.place.name) };
    const text = sim.over === 'won' ? say('Home in {time} on {place}. My ghost’s waiting for you.', how) : say('Lasted {time} on {place}. My ghost’s waiting for you.', how);
    b.onclick = () => {
      if (this.touch && 'share' in navigator) navigator.share({ text, url: link }).catch(() => { /* changed their mind */ });
      else if (navigator.clipboard) navigator.clipboard.writeText(`${text}\n${link}`).then(() => { b.textContent = say('Link copied'); }, () => { b.textContent = say('Couldn’t copy'); });
      else b.textContent = say('Couldn’t copy');
    };
    return b;
  }

  /** The postcard on the sheet, and a button to keep it. */
  private keepsake(body: HTMLElement, card: HTMLCanvasElement, sim: Sim): void {
    const pic = el('figure', 'postcard');
    card.setAttribute('role', 'img');
    card.setAttribute('aria-label', say('A postcard from {place}', { place: mid(sim.place.name) }));
    pic.append(card);
    body.prepend(pic);
    const keep = el('button', 'btn plain', this.touch && 'share' in navigator ? say('Send postcard') : say('Save postcard'));
    // Inside a Claude page only Claude can save a file, and the button goes if it can't.
    const host = (window as { claude?: Host }).claude;
    const saver = host?.use('downloads').catch(() => null);
    saver?.then((d) => { keep.hidden = !d; });
    if (saver) keep.textContent = say('Save postcard');
    keep.onclick = () => card.toBlob(async (b) => {
      if (!b) return;
      if (saver) {
        const name = 'wild-haggis.jpg';
        await (await saver)?.save({ filename: name, data: b }).then(
          () => { keep.textContent = say('Saved'); },
          (e: { code?: string }) => { if (e?.code !== 'declined') keep.textContent = say('Couldn’t save'); },
        );
        return;
      }
      const file = new File([b], 'wild-haggis.jpg', { type: 'image/jpeg' });
      if (this.touch && navigator.canShare?.({ files: [file] })) {
        navigator.share({ files: [file] }).catch(() => { /* changed their mind */ });
        return;
      }
      const a = el('a');
      a.href = URL.createObjectURL(b);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }, 'image/jpeg', 0.92);
    pic.append(keep);
  }

  /** It fell over before it got going. Most likely something odd in what was saved. */
  stuck(onFresh: () => void): void {
    const box = el('div', 'sorry', `<div><p>${say('It tripped over its own legs on the way out the door.')}</p><p>${say('Something saved in this browser may be the trouble. You can play without it, and nothing saved will be touched.')}</p></div>`);
    const row = el('div', 'row');
    const go = el('button', 'btn', say('Play without it'));
    go.onclick = onFresh;
    const retry = el('button', 'btn plain', say('Try again'));
    retry.onclick = () => location.reload();
    row.append(go, retry, bothy('btn plain'));
    box.firstElementChild!.append(row);
    this.layer.replaceChildren(box);
  }

  sorry(): void {
    const old = oldGame('btn');
    const box = el('div', 'sorry', `<div><p>${say('This game needs WebGL, and this browser has it switched off. Try another browser, or turn on hardware acceleration in its settings.')}</p>${old ? `<p>${say('The old game should still run here.')}</p>` : ''}</div>`);
    const row = el('div', 'row');
    if (old) row.append(old);
    row.append(bothy('btn plain'));
    box.firstElementChild!.append(row);
    this.layer.replaceChildren(box);
  }
}
