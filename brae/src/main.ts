import './ui/style.css';
import { Sound } from './audio/audio.ts';
import { View } from './render/view.ts';
import { softwareDisplay } from './render/present.ts';
import type { Detail } from './render/view.ts';
import type { BotKind } from './sim/bots.ts';
import { circle, pick, think } from './sim/bots.ts';
import { TICK, WIND } from './sim/data.ts';
import { daily, dayOf } from './sim/daily.ts';
import type { Daily } from './sim/daily.ts';
import { DEEDS, unlocked } from './sim/deeds.ts';
import type { Deed, DeedId } from './sim/deeds.ts';
import { ghostAt, sameAgain, Trail, unpack } from './sim/ghost.ts';
import type { Ghost } from './sim/ghost.ts';
import { Sim } from './sim/sim.ts';
import type { RunOptions, SimEvent } from './sim/sim.ts';
import { LIVE, oldRun } from './ui/hub.ts';
import { Controls } from './ui/input.ts';
import { KEYS, mend } from './ui/keys.ts';
import { Pace, RUNGS } from './ui/pace.ts';
import { postcard, SHOT } from './ui/postcard.ts';
import { fetchScots, say, speak } from './ui/say.ts';
import type { Words } from './ui/say.ts';
import { Ui } from './ui/ui.ts';
import type { Choice, Settings, Today } from './ui/ui.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#moor')!;
const ui = new Ui(document.querySelector<HTMLElement>('#ui')!);

const TEST = /^#test\b/.test(location.hash);

/** Set when something saved stopped the game starting, and the player chose to go on without it. Nothing is read or written till the tab is shut. */
const fresh = ((): boolean => { try { return sessionStorage.getItem('brae.fresh') === '1'; } catch { return false; } })();
/** Storage can be off limits inside a frame. The game never depends on it. */
const store = {
  get<T>(k: string, or: T): T {
    if (fresh) return or;
    try {
      const v = localStorage.getItem(`brae.${k}`);
      return v ? (JSON.parse(v) as T) : or;
    } catch {
      return or;
    }
  },
  set(k: string, v: unknown): void {
    if (fresh) return;
    try {
      localStorage.setItem(`brae.${k}`, JSON.stringify(v));
    } catch { /* carry on without it */ }
  },
};

/** Whatever was saved, by whichever version, only believe the parts that make sense. */
const tidy = (or: Settings, got: unknown): Settings => {
  const s = { ...or, ...(got && typeof got === 'object' ? (got as Partial<Settings>) : {}) };
  const level = (v: unknown, usual: number): number => (typeof v === 'number' && v >= 0 && v <= 1 ? v : usual);
  return { ...s, sound: level(s.sound, or.sound), music: level(s.music, or.music), detail: ['auto', '0', '1', '2'].includes(s.detail) ? s.detail : 'auto', keys: mend(s.keys), words: ['en', 'sco'].includes(s.words) ? s.words : or.words };
};
/** The old game had Scots as well. Whoever chose it there should find it here, until they say otherwise. Only ever read. */
const oldWords = (): Words => {
  if (fresh) return 'en';
  try {
    return (JSON.parse(localStorage.getItem('whs_game_settings') ?? 'null') as { localeKey?: unknown } | null)?.localeKey === 'scs' ? 'sco' : 'en';
  } catch {
    return 'en';
  }
};
const readDeeds = (): DeedId[] => {
  const got: unknown = store.get('deeds', []);
  return Array.isArray(got) ? DEEDS.map((d) => d.id).filter((id) => got.includes(id)) : [];
};

/** What it says under the picture on the postcard. */
function sayWon(sim: Sim): string {
  // It is "an" before a vowel in Scots as well.
  const a = (name: string): string => `a${/^[AEIOU]/.test(name) ? 'n' : ''} ${name}`;
  const one = a(say(sim.breed.name)).replace('a', 'A');
  const did = { one, n: sim.stats.kills, time: `${Math.floor(sim.time / 60)}:${String(Math.floor(sim.time % 60)).padStart(2, '0')}` };
  return sim.pal ? say('{one} and {two} saw off {n} folk and were home by {time}.', { ...did, two: a(say(sim.pal.breed.name)) }) : say('{one} saw off {n} folk and was home by {time}.', did);
}

/** The same blows, felt through a phone or a gamepad. */
function feel(e: SimEvent, controls: Controls): void {
  const [ms, hard] = e.t === 'hurt' ? [45, 0.7] : e.t === 'lap' ? [60, 0.8] : e.t === 'tumble' ? [90, 0.6] : e.t === 'win' ? [260, 1] : e.t === 'land' && e.v > 0.7 ? [18, 0.3] : e.t === 'rage' || e.t === 'slam' || e.t === 'beached' || e.t === 'chiefdown' ? [80, 0.8] : [0, 0];
  if (ms) controls.buzz(ms, hard);
}

async function start(): Promise<void> {
  const sound = new Sound();
  let screen = canvas;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let settings = tidy({ sound: 0.8, music: 0.8, shake: !calm, calm: true, gentle: false, big: false, keys: KEYS, detail: 'auto', open: false, words: oldWords() }, store.get('settings', {}));
  /** Has the old game been played in this browser? */
  const before = ['whs_meta_save', 'whs_save'].some((k) => { try { return localStorage.getItem(k) !== null; } catch { return false; } });
  let state: 'title' | 'play' | 'offer' | 'paused' | 'over' = 'title';
  let done = readDeeds();
  let earned: Deed[] = [];
  /** Set while playing today's run. */
  let today: Daily | null = null;
  /** Somebody else's run to beat, or yours from earlier today. */
  let dare: Ghost | null = null;
  let mine: Ghost | null = null;
  let trail: Trail | null = null;
  /** A dare that came in on the link and hasn't been answered yet. */
  let sent = '';
  const listen = (): void => {
    const got = new URLSearchParams(location.hash.slice(1)).get('dare');
    if (got === null) return;
    sent = got || '?';
    // Gone from the address, so opening the page again doesn't ask again.
    history.replaceState(null, '', location.pathname + location.search);
  };
  const have = (): ReturnType<typeof unlocked> => unlocked(settings.open ? DEEDS.map((d) => d.id) : done);
  let choice: Choice = { breed: 'classic', place: 'brae', dreich: false, ...store.get<Partial<Choice>>('choice', {}) };
  /** Never start as someone, or somewhere, still to be found. */
  const allow = (): void => {
    const { breeds, places, dreich } = have();
    if (!breeds.includes(choice.breed)) choice.breed = 'classic';
    if (!places.includes(choice.place)) choice.place = 'brae';
    choice.dreich &&= dreich;
  };
  allow();
  /** Puts everything that is always there into the right words. The rest follows as it is shown. */
  const speakUp = async (): Promise<void> => {
    await speak(settings.words);
    ui.reword();
    screen.setAttribute('aria-label', say('The moor'));
  };
  await speakUp();
  let view: View;
  try {
    view = await View.open(canvas, choice.place, import.meta.env.DEV || TEST);
  } catch {
    ui.sorry();
    return;
  }
  const display = softwareDisplay(canvas);
  if (display) view.autoPixelBudget = 230400;
  screen = display?.screen ?? canvas;
  const controls = new Controls(screen);
  /** Who is running about behind the title, and where. */
  let demo: Partial<RunOptions> = choice;
  let sim = new Sim(5, demo);
  /** Fastest wins are kept for each moor, fair weather and dreich. */
  const bestKey = (): string => `best${choice.place === 'brae' ? '' : `.${choice.place}`}${choice.dreich ? '.dreich' : ''}`;
  const quickest = (): number => Number(store.get(bestKey(), 0)) || 0;
  let owed = 0;
  let last = performance.now();
  let lastPicture = last;
  let pendingTime = 0;
  let hold = 0;
  let endIn = 0;
  /** A picture of the moment he won. */
  let card: HTMLCanvasElement | null = null;
  let clock = 0;
  let autopilot: BotKind | null = null;
  /** The graphics card has gone away, so there is nothing to see. */
  let blank = false;

  // --- picture quality: start where the device probably belongs, and step down if it struggles
  // SwiftShader can take seconds per frame at desktop resolution. Start on
  // the quick shaders instead of waiting for several hundred slow pictures.
  const pace = new Pace(display ? RUNGS.findIndex(r => r.detail === 0) : matchMedia('(pointer: coarse)').matches ? 2 : 0, store.get<number | null>('pace', null));
  /** Frames still to draw while nothing moves. A paused picture only needs drawing when something about it changes. */
  let stale = 2;
  let changing = 0;
  /** Set once frames are being drawn. */
  let going = false;
  const apply = (): void => {
    sound.setVolume(settings.music, settings.sound);
    view.shakeAmount = settings.shake ? 1 : 0;
    view.setCalm(settings.calm);
    sim.gentle = settings.gentle;
    controls.set(settings.keys, sim.pal !== null);
    ui.setLook(settings.big, settings.keys);
    stale = 2;
    const auto = settings.detail === 'auto';
    const { detail, scale } = auto ? RUNGS[pace.rung]! : { detail: Number(settings.detail) as Detail, scale: 1 };
    const go = (): void => { view.setDetail(detail, scale, auto); pace.settle(); stale = 2; };
    const turn = ++changing;
    // The quickest picture is drawn by different shaders. Have them ready before changing over.
    if (going && detail >= 1 !== view.detail >= 1) void view.warm(detail).then(() => { if (turn === changing) { go(); void view.warmBoss(); } });
    else go();
  };
  const watch = (ms: number): void => {
    if (settings.detail !== 'auto' || !pace.feed(ms)) return;
    // A software session should not lower the next hardware session's quality.
    if (!display) store.set('pace', pace.rung);
    apply();
  };

  const bestToday = (day: string): Today | null => {
    const t = store.get<Today | null>('today', null);
    return t?.day === day && Number.isFinite(t.time) && Number.isFinite(t.best) ? t : null;
  };
  const openToday = (): void => {
    const d = daily(dayOf(new Date()));
    // Show where it is, and have it ready, behind the sheet. Left open past midnight, it isn't today's any more.
    sim = new Sim(5, (demo = d));
    view.setRun(sim, have());
    void view.warmBoss();
    ui.today(d, bestToday(d.day), { have: have(), onRun: () => (dayOf(new Date()) === d.day ? run(d) : openToday()), onClose: () => title('today') });
  };
  const openDare = (): void => {
    const g = unpack(sent);
    sent = '';
    if (g) {
      sim = new Sim(5, (demo = g));
      view.setRun(sim, have());
      void view.warmBoss();
    }
    ui.dared(g, { have: have(), onRun: () => run(null, g), onClose: () => title() });
  };
  const openPair = (): void => {
    ui.pair(settings.keys, { have: have(), choice, onRun: () => run(null, null, true), onClose: () => title('pair') });
  };
  const title = (focus?: string): void => {
    state = 'title';
    today = dare = mine = null;
    controls.live = false;
    controls.setPair(false);
    allow();
    sim = new Sim(5, (demo = choice));
    view.setRun(sim, have());
    if (going) void view.warmBoss();
    ui.title({
      best: quickest(), done, have: have(), before, choice, onRun: () => run(),
      onToday: done.length || settings.open ? openToday : null,
      onPair: openPair,
      onSettings: () => open(false),
      onList: () => ui.list(done, () => title('list')),
      onChoose: (c) => {
        const key = c.breed !== choice.breed ? c.breed : c.place !== choice.place ? c.place : c.dreich !== choice.dreich ? 'dreich' : c.breed;
        choice = c;
        store.set('choice', c);
        title(key);
      },
    }, focus);
    if (sent) openDare();
  };
  /** Tick off anything on the list this run has just managed. */
  const tally = (): void => {
    for (const d of DEEDS) {
      if (done.includes(d.id) || d.done(sim) < 1) continue;
      // Another tab may have ticked something off since this one last looked.
      done = [...new Set([...readDeeds(), ...done, d.id])];
      earned.push(d);
      store.set('deeds', done);
      ui.deed(d);
    }
  };
  const run = (d: Daily | null = null, g: Ghost | null = null, pair = false): void => {
    sound.start();
    today = d;
    dare = g;
    const old = d && store.get<{ day: string; ghost: string } | null>('today.ghost', null);
    mine = old && old.day === d.day ? unpack(String(old.ghost)) : null;
    const { locked, swaps, piece } = have();
    // Today's run gives everybody the same start, whatever is ticked off their list.
    const { seed, options } = g ? sameAgain(g)
      : d ? { seed: d.seed, options: { breed: d.breed, place: d.place, twist: d.twist } }
        : { seed: (Date.now() ^ (Math.random() * 1e9)) >>> 0, options: { ...choice, locked, swaps, piece, pair } };
    sim = new Sim(seed, options);
    // A ghost is one haggis, so there is no racing two.
    trail = pair ? null : new Trail(sim, seed, options);
    controls.setPair(pair);
    owed = hold = 0;
    earned = [];
    sim.gentle = settings.gentle;
    card = null;
    view.setRun(sim, have());
    void view.warmBoss();
    controls.rest();
    controls.live = true;
    ui.begin(sim, !done.length);
    const them = dare ?? mine;
    if (them) ui.ghost(them, !dare, false);
    state = 'play';
  };
  const open = (paused: boolean, focus?: string): void => {
    sound.start();
    controls.live = false;
    ui.settings(settings, {
      paused, sim,
      onChange: (s) => {
        const other = s.words !== settings.words;
        const { sheet } = ui;
        settings = s;
        store.set('settings', s);
        apply();
        // Say it all again in the new words, unless the sheet was shut while they were coming.
        if (other) void speakUp().then(() => { stale = 2; if (ui.sheet === sheet) open(paused, 'words'); });
      },
      onClose: () => (paused ? resume() : title('settings')),
      onQuit: () => title(),
      onKeys: () => ui.keySheet(settings.keys, {
        onChange: (keys) => { settings = { ...settings, keys }; store.set('settings', settings); apply(); },
        onClose: () => open(paused),
      }),
    }, focus);
  };
  const pause = (): void => {
    // Once it's over, let it finish. Stopping here would lose the result.
    if (state !== 'play' || sim.over) return;
    state = 'paused';
    controls.rest();
    open(true);
  };
  const resume = (): void => {
    // A reward can be accepted from its HTML sheet after the context was lost.
    // Keep the reward, but require an explicit resume once the moor is visible.
    if (blank || document.hidden) {
      if (state !== 'paused') {
        state = 'play';
        pause();
      }
      return;
    }
    sound.start();
    ui.clear();
    controls.rest();
    controls.live = true;
    state = 'play';
  };
  const again = (): void => {
    // Past midnight, today's run is another one.
    if (!today || dayOf(new Date()) === today.day) return run(today, dare, sim.pal !== null);
    title();
    openToday();
  };
  const finish = (): void => {
    state = 'over';
    controls.live = false;
    let day: { d: Daily; best: Today; better: boolean } | null = null;
    if (today) {
      const was = bestToday(today.day);
      const now: Today = { day: today.day, won: sim.over === 'won', time: sim.time, best: sim.stats.best };
      // A win beats a loss. Then it's the quickest win, or the longest go.
      const better = !was || (now.won !== was.won ? now.won : now.won ? now.time < was.time : now.time > was.time);
      if (better) {
        store.set('today', now);
        store.set('today.ghost', { day: today.day, ghost: trail!.pack(sim) });
      }
      day = { d: today, best: better ? now : was, better };
    }
    const best = today || dare || !trail ? 0 : quickest();
    const fastest = trail && !today && !dare && sim.over === 'won' && sim.beaten === 1 && !trail.gentle && (!best || sim.time < best);
    if (fastest) store.set(bestKey(), sim.time);
    // Only a first day can be sent. After that everybody's moor is different. And a link needs a page to go to.
    const first = sim.beaten === (sim.over === 'won' ? 1 : 0);
    const link = trail && first && location.protocol.startsWith('http') && !('claude' in window) && self === top ? `${location.origin}${location.pathname}#dare=${trail.pack(sim)}` : null;
    ui.end(sim, { dare, link, best: !!fastest && best > 0, earned, done, today: day, card: sim.over === 'won' ? card : null, onAgain: again, onTitle: () => title(),
      onStay: sim.over === 'won' && !today && !dare ? () => {
        sim.stayOut();
        earned = [];
        card = null;
        void view.warmBoss(sim.next);
        drain();
        resume();
      } : null,
    });
  };

  ui.onPause = pause;
  ui.onLeap = () => controls.leap();
  controls.onTouch = () => { if (!ui.touch) ui.setTouch(true); };
  controls.him = () => view.where(sim.x, sim.y + 0.8, sim.z);
  controls.onHands = () => { ui.pad = controls.hands === 'pad'; };
  controls.onPad = (b) => {
    if (b === 'start') state === 'paused' ? resume() : pause();
    else if (state === 'play') return;
    else if (b === 'a') ui.press();
    else if (b === 'b') ui.back?.();
    else {
      const by = b === 'left' || b === 'up' ? -1 : 1;
      if (b === 'up' || b === 'down' || !ui.nudge(by)) ui.step(by);
    }
  };
  // It has run out of puff, or somebody has pulled the lead out.
  addEventListener('gamepaddisconnected', pause);
  addEventListener('storage', (e) => {
    if (e.key === 'brae.deeds') done = [...new Set([...readDeeds(), ...done])];
    if (e.key === 'brae.settings') { settings = tidy(settings, store.get('settings', {})); apply(); void speakUp(); }
  });
  addEventListener('keydown', (e) => {
    // Held down, it would stop and start him thirty times a second.
    if (e.repeat && (e.code === 'Escape' || controls.pauses(e.code))) return;
    if (e.code === 'Escape' && ui.back) ui.back();
    else if (controls.pauses(e.code)) state === 'paused' ? resume() : pause();
    else if (state === 'offer') {
      const n = /^(?:Digit|Numpad)([123])$/.exec(e.code)?.[1];
      const by = e.code === 'ArrowRight' || e.code === 'ArrowDown' ? 1 : e.code === 'ArrowLeft' || e.code === 'ArrowUp' ? -1 : 0;
      if (!n && !by) return;
      e.preventDefault();
      // Held down since he was running, or since the last lot of cards, it isn't meant for these.
      if (e.repeat) return;
      if (n) ui.pickNumber(Number(n) - 1);
      else ui.step(by);
    }
  });
  addEventListener('blur', pause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); sound.sleep(document.hidden); stale = 2; });
  for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => sound.nudge());
  // Nobody should be flattened while the screen is blank.
  canvas.addEventListener('webglcontextlost', () => {
    blank = true;
    pause();
  });
  canvas.addEventListener('webglcontextrestored', () => { blank = false; stale = 2; });
  const fit = (): void => { view.resize(innerWidth, innerHeight); stale = 2; };
  addEventListener('resize', fit);
  // Dragged to a sharper screen, the window is the same size and nothing else says so.
  const sharpness = (): void => matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => { fit(); sharpness(); }, { once: true });
  sharpness();
  fit();
  apply();

  const drain = (): void => {
    for (const e of sim.events) {
      view.onEvent(e, sim);
      if (state === 'title') continue;
      sound.play(e, sim);
      if (settings.shake) feel(e, controls);
      ui.onEvent(e, sim);
      // A few frames of stillness make a big blow land.
      if (e.t === 'lap') hold = 0.07;
      else if (e.t === 'beached' || e.t === 'win' || e.t === 'thaw' || e.t === 'rage' || e.t === 'chiefdown') hold = 0.14;
      else if (e.t === 'hurt' || (e.t === 'meet' && e.whole)) hold = 0.05;
    }
    if (sim.events.some((e) => e.t === 'dead')) endIn = 1.5;
    if (sim.events.some((e) => e.t === 'win')) endIn = 3.6;
    if (state !== 'title') tally();
    sim.events.length = 0;
  };

  /** The way to the next hill of a reel. And for somebody who has never been round one, the way to the first. */
  const signpost = (): { x: number; y: number; hidden: boolean; hill: true } | null => {
    const { hills } = sim.reel;
    if (state === 'title' || sim.over || (sim.hill >= 0 && !hills.includes(sim.hill)) || (!hills.length && (done.length || sim.pal || sim.stats.laps))) return null;
    const near = sim.hills.filter((_, i) => !hills.includes(i)).sort((a, b) => Math.hypot(a.x - sim.x, a.z - sim.z) - Math.hypot(b.x - sim.x, b.z - sim.z))[0]!;
    return { ...view.toward(near.x, sim.ground.height(near.x, near.z) + 2, near.z), hill: true };
  };
  const look = (x: number, y: number, z: number): { x: number; y: number } | null => view.where(x, y, z);
  const frame = (now: number): void => {
    requestAnimationFrame(frame);
    const ms = now - last;
    last = now;
    // Do not advance the title, run or end sequence while WebGL cannot draw.
    if (blank || document.hidden) {
      pause();
      return;
    }
    // A slow picture must not swallow a gamepad press or release. Poll and
    // simulate between pictures, but never queue a second frame behind one.
    const ready = !display || display.ready();
    if (!ready && !display.shown) return;
    const still = state === 'paused' || state === 'offer';
    const skip = !ready || (still && stale <= 0);
    if (!still) stale = 2;
    else if (!skip) stale--;
    if (ready) {
      if (!still) watch(now - lastPicture);
      lastPicture = now;
    }
    const dt = Math.min(0.1, ms / 1000);
    clock += dt;
    controls.poll();
    const running = state === 'play' || state === 'title';
    let drawn = state === 'over' ? dt : 0;
    let snapNow = false;
    if (running) {
      hold -= dt;
      if (hold <= 0) {
        drawn = dt;
        owed += dt;
        while (owed >= TICK) {
          owed -= TICK;
          if (state === 'title') {
            sim.hp = sim.maxHp;
            if (sim.offer) sim.choose(pick(sim));
            sim.step(circle(sim, 0));
          } else {
            sim.step(autopilot ? think(sim, autopilot) : controls.read(), sim.pal ? (autopilot ? sim.asPal(() => think(sim, autopilot!)) : controls.read(1)) : undefined);
            trail?.feed(sim);
          }
          if (sim.offer || sim.bargain || sim.over) break;
        }
        drain();
      }
      if (state === 'title' && sim.time > 200) { sim = new Sim(5, demo); view.newRun(); }
      if (state === 'play' && sim.offer) {
        state = 'offer';
        controls.live = false;
        controls.rest();
        const show = (): void => ui.offer(sim, (k) => { sim.choose(k); drain(); if (sim.offer) { state = 'play'; } else resume(); }, () => { sim.swap(); show(); });
        show();
      } else if (state === 'play' && sim.bargain) {
        state = 'offer';
        controls.live = false;
        controls.rest();
        ui.bargain(sim, (k) => { sim.strike(k); drain(); if (sim.offer) { state = 'play'; } else resume(); });
      }
      if (state === 'play' && sim.over) {
        drawn = dt;
        endIn -= dt;
        snapNow = sim.over === 'won' && !card && endIn < 1.7;
        if (endIn <= 0) finish();
      }
    }
    const them = state === 'title' ? null : dare ?? mine;
    if (them) {
      view.rival = ui.rival = ghostAt(them, sim.place.start, sim.time);
      // On a very long run the ghost gives out before they did.
      if (!view.rival && !sim.over && sim.time > them.time) ui.ghost(them, !dare, true);
    }
    if (state === 'title' && innerWidth <= 720 && innerWidth <= innerHeight) {
      // The number of lines changes with the breed, language and unlocked moors.
      const menu = ui.sheet?.querySelector<HTMLElement>('.title .in');
      if (menu) view.titleEdge = menu.getBoundingClientRect().top;
    }
    if (skip) pendingTime = Math.min(0.1, pendingTime + drawn);
    else {
      drawn = Math.min(0.1, drawn + pendingTime);
      pendingTime = 0;
      view.draw(sim, Math.min(1, owed / TICK), drawn, state === 'title' ? 'title' : 'play');
      display?.send();
    }
    if (snapNow && !skip) card = postcard(view.snap(...SHOT, screen), sim, sayWon(sim));
    if (!skip && state !== 'title') ui.frame(sim, drawn, clock, view.bossOnScreen(sim) ?? signpost(), state === 'play' ? controls.thumbs : [], look);
    sound.tick({ stride: Math.max(sim.stride, sim.pal?.stride ?? 0), crowd: Math.min(1, sim.enemies.length / 160), boss: sim.boss !== null && !sim.over, reel: sim.over ? 0 : sim.reel.hills.length, place: sim.place.id, who: sim.over ? null : sim.boss?.kind ?? null,
      wind: Math.min(1, Math.hypot(sim.wind.x, sim.wind.z) / WIND.force), quiet: state !== 'play' || sim.over !== '' });
  };
  listen();
  addEventListener('hashchange', () => { listen(); if (sent && state === 'title') openDare(); });
  title();
  await view.warm(view.detail);
  going = true;
  lastPicture = last = performance.now();
  requestAnimationFrame((t) => {
    frame(t);
    if (!display) screen.classList.add('on');
    setTimeout(() => { void view.warmBoss(); void fetchScots(); }, 600);
  });

  // For the playtest script: look at a run, or let a bot play up to some point in it.
  if (TEST) {
    const skip = (until: number, bot: BotKind): void => {
      while (sim.time < until && !sim.over) {
        if (sim.offer) sim.choose(pick(sim));
        if (sim.bargain) sim.strike(sim.bargain[0]!);
        sim.step(think(sim, bot), sim.pal ? sim.asPal(() => think(sim, bot)) : undefined);
        trail?.feed(sim);
        sim.events.length = 0;
      }
      view.newRun();
    };
    /** A few ticks at a time, keeping what happened, for taking pictures. */
    const steps = (n: number, bot: BotKind, seen: SimEvent[]): void => {
      for (let i = 0; i < n && !sim.over; i++) {
        if (sim.offer) sim.choose(pick(sim));
        if (sim.bargain) sim.strike(sim.bargain[0]!);
        sim.step(think(sim, bot), sim.pal ? sim.asPal(() => think(sim, bot)) : undefined);
        trail?.feed(sim);
        for (const e of sim.events) { seen.push(e); ui.onEvent(e, sim); }
        sim.events.length = 0;
      }
    };
    const hud = (dt = 1 / 15): void => ui.frame(sim, dt, sim.time, view.bossOnScreen(sim), [], look);
    Object.assign(window, { brae: { steps, hud, get settled() { return ui.settled; }, stillReady: () => !blank && stale <= 0 && (display?.ready() ?? true), pictureReady: () => display?.ready() ?? true, get sim() { return sim; }, get state() { return state; }, view, skip, run, title, today: openToday, choose(c: Partial<Choice>) { choice = { ...choice, ...c }; title(); }, set autopilot(b: BotKind) { autopilot = b; } } });
  }
}

const go = (): void => {
  start().catch((e: unknown) => {
    console.error(e);
    ui.stuck(() => {
      try { sessionStorage.setItem('brae.fresh', '1'); } catch { /* then there was nothing saved either */ }
      location.reload();
    });
  });
};
const elsewhere = oldRun(location.search);
if (elsewhere) location.replace(elsewhere);
// Let the name on the page show before the heavy lifting starts.
else if (document.hidden) go();
else requestAnimationFrame(() => setTimeout(go));
// Keeps a copy for playing with no signal, and takes over from the one the old game left behind.
if (LIVE && import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => { navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' }).catch(() => { /* plays fine without */ }); });
}
