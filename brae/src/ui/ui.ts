import { BOSS_AT, BUS, CARDS, HAGGIS, oatsFor } from '../sim/data.ts';
import type { CardKey, WeaponKey } from '../sim/data.ts';
import type { Sim, SimEvent } from '../sim/sim.ts';
import { HILLS } from '../sim/terrain.ts';
import { CAIRN, ICONS } from './icons.ts';
import { MiniMap } from './map.ts';

export interface Settings { sound: number; music: number; shake: boolean; detail: 'auto' | '0' | '1' | '2' }

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const BUS_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v12h-2a2.5 2.5 0 0 1-5 0H9.5a2.5 2.5 0 0 1-5 0H3zm2 2v4h4V7zm5.5 0v4h4V7zM16 7v4h3V7z"/></svg>'.replace(/\.500/g, '.5');
/** Contour rings behind each card's picture. */
const RINGS = `<svg viewBox="0 0 200 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true" fill="none" stroke="#b8672c" stroke-opacity=".45" stroke-width="1.5">${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M${100 - 34 - i * 19} ${76 + i * 2}C${100 - 34 - i * 19} ${30 - i * 13} ${100 + 26 + i * 15} ${22 - i * 14} ${100 + 38 + i * 19} ${66 - i * 2}S${70 - i * 13} ${126 + i * 13} ${100 - 34 - i * 19} ${76 + i * 2}Z"/>`).join('')}</svg>`;

const LOST = [
  'Flat on your back with your wee legs in the air. We have all had Fridays like it.',
  "They'll have you on a tea towel by Tuesday.",
  'Gran says you were very brave. Gran says that about everybody.',
  'You went down swinging. Well. Rolling.',
];
const WON = [
  "The bus is on its side in a bog and the driver's asking for his mammy.",
  'Fifty-two seats, one star. The moor is yours.',
];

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
  touch = matchMedia('(pointer: coarse)').matches;
  onLeap: () => void = () => {};
  onPause: () => void = () => {};

  constructor(root: HTMLElement) {
    this.root = root;
    this.hud.innerHTML = `
      <div class="edge" data-p="edge"></div>
      <div class="oats"><i data-p="oats"></i></div>
      <div class="vital"><div class="bar"><b data-p="ghost"></b><i data-p="hp"></i></div><p><span data-p="hpt"></span><span data-p="lvl"></span></p><div class="kit" data-p="kit"></div></div>
      <div class="clock" data-p="clock"><small>Bus due in</small><span data-p="time"></span></div>
      <div class="boss" data-p="boss" hidden>McTavish See-It-All Tours<div><i data-p="bossbar"></i></div></div>
      <div class="corner"><div data-p="map"></div><div class="cairns" data-p="cairns">${HILLS.map(() => CAIRN).join('')}</div></div>
      <div class="stride" data-p="stride"><p data-p="stridet"></p><div class="track"><i data-p="strideb"></i><b></b></div></div>
      <div class="say" data-p="say" role="status" aria-live="polite"></div>
      <div class="arrow" data-p="arrow" hidden>${BUS_ICON}</div>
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
    root.append(this.hud, this.layer);
    this.setTouch(this.touch);
    this.hud.hidden = true;
  }
  setTouch(on: boolean): void {
    this.touch = on;
    this.p.leap!.hidden = !on;
    this.root.classList.toggle('touch', on);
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

  begin(): void {
    this.told.clear();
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
    if (e.t === 'tumble') this.tell(`t${Math.min(2, ++this.wrong)}`, this.wrong === 1 ? 'Wrong way round! Keep the hill on your right.' : 'Hill on your right. Your short legs are on that side.', 3.5, true);
    else if (e.t === 'lap' && e.first && left > 0) {
      this.tell(`c${left}`, left === HILLS.length - 1 ? `${HILLS[e.hill]!.name} is lit! Light the other five before the bus comes.` : `${HILLS[e.hill]!.name} is lit. ${left} to go.`, 3.4, true);
    } else if (e.t === 'fulltilt') this.tell('tilt', 'Full tilt! Run right through them.', 3, true);
    else if (e.t === 'allcairns') this.tell('all', 'All six lit. The moor’s with you now.', 5, true);
    else if (e.t === 'busarrives') this.tell('bus', 'Here’s the bus. Get a hill between you and it.', 4.5, true);
    else if (e.t === 'busaim') this.tell('aim', 'It’s lining you up. Stand on a slope and jump clear.', 4);
    else if (e.t === 'beached') this.tell('beach', 'It’s stuck! It takes double while its wheels are spinning.', 3.6, true);
    else if (e.t === 'moment') {
      this.tell(e.key, { midges: 'Midges! They don’t mind hills.', party: 'A coach party, from every side. Get up to speed.', coos: 'Coos! They can’t charge uphill.' }[e.key], 3.6, true);
    }
  }

  frame(sim: Sim, dt: number, time: number, bus: { x: number; y: number; hidden: boolean } | null, thumb: { x: number; y: number; dx: number; dy: number } | null): void {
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
    this.set('clock', 'hidden', sim.bus ? '1' : '');
    this.set('boss', 'hidden', sim.bus ? '' : '1');
    if (sim.bus) this.set('bossbar', 'transform', f(sim.bus.hp / BUS.hp));

    const kit = [...sim.weapons].map(([k, v]) => k + v).join();
    if (kit !== this.kitSeen) {
      this.kitSeen = kit;
      this.p.kit!.innerHTML = [...sim.weapons]
        .map(([k, v]) => `<div role="img" aria-label="${CARDS[k as WeaponKey].name}, level ${v}">${ICONS[k]}<span>${[1, 2, 3, 4, 5].map((i) => `<u class="${i <= v ? 'on' : ''}"></u>`).join('')}</span></div>`)
        .join('');
    }
    sim.lit.forEach((on, i) => this.p.cairns!.children[i]!.classList.toggle('lit', on));

    const bad = sim.wobble > 0.12 || sim.tumble > 0;
    const full = sim.stride >= HAGGIS.ramAt;
    this.set('stride', 'class', `stride${bad ? ' bad' : full ? ' full' : ''}`);
    this.set('strideb', 'transform', f(bad ? Math.max(sim.wobble, sim.tumble > 0 ? 1 : 0) : sim.stride));
    this.set('stridet', 'text', sim.tumble > 0 ? 'Tumbling' : bad ? 'Wrong way' : full ? 'Full tilt' : sim.fit > 0.5 ? 'Good footing' : 'Stride');
    this.set('leap', '--wait', (sim.leapWait / HAGGIS.leapCooldown).toFixed(2));

    this.map.draw(sim, time);
    this.set('arrow', 'hidden', bus?.hidden && !sim.over ? '' : '1');
    if (bus?.hidden) {
      const a = Math.atan2(-bus.y * innerHeight, bus.x * innerWidth);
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
    if (sim.time > 0.4) this.tell('move', this.touch ? 'Drag anywhere to run. Make for the light on the hill.' : 'Run with WASD or the arrow keys. Make for the light on the hill.', 4.5);
    if (sim.hill >= 0 && sim.stats.laps === 0) this.tell('hill', 'Follow the arrows round. Keep the hill on your right.', 4.5);
    if (sim.lapAngle > 2.6 && sim.stats.laps === 0) this.tell('half', 'Halfway. Once right round lights the cairn.', 3.2);
    let close = 0;
    for (const e of sim.enemies) if (Math.abs(e.x - sim.x) < 3 && Math.abs(e.z - sim.z) < 3) close++;
    this.crowded = close >= 6 && sim.stride < 0.8 ? this.crowded + dt : 0;
    if (this.crowded > 0.5) this.tell('leap', this.touch ? 'Hemmed in? Leap over them.' : 'Hemmed in? Space leaps over them.', 3.2, true);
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
    const all = [...this.layer.querySelectorAll<HTMLElement>('button, input, select')];
    if (all.length) all[(all.indexOf(document.activeElement as HTMLElement) + by + all.length) % all.length]!.focus();
  }
  press(): void {
    if (this.settled) (document.activeElement as HTMLElement | null)?.click();
  }
  pickNumber(n: number): void {
    if (this.settled) this.layer.querySelectorAll<HTMLElement>('.card')[n]?.click();
  }

  title(o: { best: number; onRun: () => void; onSettings: () => void }): void {
    this.hud.hidden = true;
    const t = el('div', 'title');
    const box = el('div', 'in', `<h1>Wild Haggis</h1>
      <p class="lead">Short legs on the right, long legs on the left. Run round the hills the right way and nobody can stop you. The tour bus gets here in four minutes.</p>`);
    const row = el('div', 'row');
    const run = el('button', 'btn', 'Run');
    run.onclick = o.onRun;
    const set = el('button', 'btn plain', 'Settings');
    set.onclick = o.onSettings;
    row.append(run, set);
    box.append(row, el('p', 'keys', (this.touch ? 'Drag to run. Tap Leap to jump.' : 'WASD or arrows to run. Space to leap.') + (o.best ? ` Your fastest win: ${clock(o.best)}.` : '')));
    t.append(box);
    this.open(t, run);
  }

  offer(sim: Sim, onPick: (k: CardKey) => void): void {
    const veil = el('div', 'veil');
    const box = el('div', 'offer', `<h2>Level ${sim.level}. Take one.</h2>`);
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Choose an upgrade');
    const cards = el('div', 'cards');
    for (const k of sim.offer!) {
      const c = CARDS[k];
      const lv = sim.levelOf(k);
      const last = c.weapon && lv + 1 === c.levels.length;
      const b = el('button', `card${c.weapon ? ' weapon' : ''}`, `<div class="pic">${RINGS}${ICONS[k]}</div><strong>${c.name}</strong><em>${lv === 0 ? (c.weapon ? 'New weapon' : 'New') : last ? 'Final level' : `Level ${lv + 1}`}</em><span>${c.levels[lv]}</span>`);
      b.onclick = () => { if (this.settled) onPick(k); };
      cards.append(b);
    }
    box.append(cards);
    if (!this.touch) box.append(el('p', '', 'Press 1, 2 or 3, or click.'));
    veil.append(box);
    this.open(veil, cards.firstElementChild as HTMLElement);
  }

  settings(s: Settings, o: { paused: boolean; onChange: (s: Settings) => void; onClose: () => void; onQuit: () => void }): void {
    const veil = el('div', 'veil');
    const box = el('div', 'sheet panel', `<h2>${o.paused ? 'Paused' : 'Settings'}</h2>
      <label>Sounds <input type="range" min="0" max="1" step="0.05" name="sound" value="${s.sound}"></label>
      <label>Music <input type="range" min="0" max="1" step="0.05" name="music" value="${s.music}"></label>
      <label>Screen shake <input type="checkbox" name="shake" ${s.shake ? 'checked' : ''}></label>
      <label>Picture <select name="detail">${([['auto', 'Automatic'], ['2', 'Best'], ['1', 'Lighter'], ['0', 'Fastest']] as const).map(([v, n]) => `<option value="${v}" ${v === s.detail ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`);
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', o.paused ? 'Paused' : 'Settings');
    const get = (n: string): HTMLInputElement => box.querySelector(`[name=${n}]`)!;
    box.oninput = () => o.onChange({ sound: +get('sound').value, music: +get('music').value, shake: get('shake').checked, detail: get('detail').value as Settings['detail'] });
    const row = el('div', 'row');
    const close = el('button', 'btn', o.paused ? 'Carry on' : 'Done');
    close.onclick = o.onClose;
    row.append(close);
    if (o.paused) {
      const quit = el('button', 'btn plain', 'End run');
      quit.onclick = o.onQuit;
      row.append(quit);
    }
    box.append(row);
    veil.append(box);
    this.open(veil, close);
  }

  end(sim: Sim, o: { best: boolean; onAgain: () => void; onTitle: () => void }): void {
    const won = sim.over === 'won';
    const lit = sim.lit.filter(Boolean).length;
    const lines = won ? WON : LOST;
    const tip = won
      ? lit < HILLS.length ? 'Next time, light all six cairns before it comes.' : 'All six cairns and the bus. That’s the lot.'
      : sim.stats.laps === 0 ? 'Get up on a hill early, and go round with it on your right.'
        : sim.bus ? 'Stand on a steep slope when the bus lines up. It gets stuck.' : 'Keep going round. At full tilt they bounce off you.';
    const veil = el('div', 'veil');
    const box = el('div', 'sheet end', `<header><h2>${won ? 'You saw off the bus' : 'Doon ye go'}</h2><p>${lines[Math.floor(sim.time * 7) % lines.length]}</p></header>
      <div class="body"><dl>
        <div><dt>Time</dt><dd>${clock(sim.time)}</dd></div><div><dt>Folk seen off</dt><dd>${sim.stats.kills}</dd></div>
        <div><dt>Cairns lit</dt><dd>${lit} of ${HILLS.length}</dd></div><div><dt>Times round</dt><dd>${sim.stats.laps}</dd></div>
        <div><dt>At full tilt</dt><dd>${clock(sim.stats.tilt)}</dd></div><div><dt>Tumbles</dt><dd>${sim.stats.tumbles}</dd></div>
      </dl><p class="tip">${o.best ? 'Your fastest win yet. ' : ''}${tip}</p></div>`);
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Run over');
    const row = el('div', 'row');
    const again = el('button', 'btn', 'Again');
    again.onclick = () => { if (this.settled) o.onAgain(); };
    const home = el('button', 'btn plain', 'Title');
    home.onclick = () => { if (this.settled) o.onTitle(); };
    row.append(again, home);
    box.querySelector('.body')!.append(row);
    veil.append(box);
    this.open(veil, again);
  }

  sorry(): void {
    this.layer.replaceChildren(el('div', 'sorry', '<p>This game needs WebGL, and this browser has it switched off. Try another browser, or turn on hardware acceleration in its settings.</p>'));
  }
}
