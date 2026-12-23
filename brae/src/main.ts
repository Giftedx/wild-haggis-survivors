import './ui/style.css';
import { Sound } from './audio/audio.ts';
import { View } from './render/view.ts';
import type { Detail } from './render/view.ts';
import type { BotKind } from './sim/bots.ts';
import { circle, pick, think } from './sim/bots.ts';
import { TICK } from './sim/data.ts';
import { Sim } from './sim/sim.ts';
import { Controls } from './ui/input.ts';
import { Ui } from './ui/ui.ts';
import type { Settings } from './ui/ui.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#moor')!;
const ui = new Ui(document.querySelector<HTMLElement>('#ui')!);

/** Storage can be off limits inside a frame. The game never depends on it. */
const store = {
  get<T>(k: string, or: T): T {
    try {
      const v = localStorage.getItem(`brae.${k}`);
      return v ? (JSON.parse(v) as T) : or;
    } catch {
      return or;
    }
  },
  set(k: string, v: unknown): void {
    try {
      localStorage.setItem(`brae.${k}`, JSON.stringify(v));
    } catch { /* carry on without it */ }
  },
};

function start(view: View): void {
  const sound = new Sound();
  const controls = new Controls(canvas);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let settings: Settings = { sound: 0.8, music: 0.8, shake: !calm, detail: 'auto', ...store.get<Partial<Settings>>('settings', {}) };
  let state: 'title' | 'play' | 'offer' | 'paused' | 'over' = 'title';
  let sim = new Sim(1);
  let owed = 0;
  let last = performance.now();
  let hold = 0;
  let endIn = 0;
  let clock = 0;
  let autopilot: BotKind | null = null;

  // --- picture quality: start where the device probably belongs, and step down if it struggles
  let auto: Detail = matchMedia('(pointer: coarse)').matches ? 1 : 2;
  let slow = 0;
  let settling = 40;
  const apply = (): void => {
    sound.setVolume(settings.music, settings.sound);
    view.shakeAmount = settings.shake ? 1 : 0;
    const want = settings.detail === 'auto' ? auto : (Number(settings.detail) as Detail);
    if (want !== view.detail) {
      view.setDetail(want);
      settling = 40;
    }
  };
  const watch = (ms: number): void => {
    if (settling > 0) { settling--; return; }
    if (settings.detail !== 'auto' || auto === 0 || ms > 400) return;
    slow = slow * 0.97 + ms * 0.03;
    if (slow > 23) {
      auto = (auto - 1) as Detail;
      slow = 0;
      apply();
    }
  };

  const title = (): void => {
    state = 'title';
    controls.live = false;
    sim = new Sim(5);
    view.newRun();
    ui.title({ best: store.get('best', 0), onRun: run, onSettings: () => open(false) });
  };
  const run = (): void => {
    sound.start();
    sim = new Sim((Date.now() ^ (Math.random() * 1e9)) >>> 0);
    owed = hold = 0;
    view.newRun();
    controls.clear();
    controls.live = true;
    ui.begin();
    state = 'play';
  };
  const open = (paused: boolean): void => {
    sound.start();
    controls.live = false;
    ui.settings(settings, {
      paused,
      onChange: (s) => { settings = s; store.set('settings', s); apply(); },
      onClose: () => (paused ? resume() : title()),
      onQuit: title,
    });
  };
  const pause = (): void => {
    if (state !== 'play') return;
    state = 'paused';
    controls.clear();
    open(true);
  };
  const resume = (): void => {
    sound.start();
    ui.clear();
    controls.clear();
    controls.live = true;
    state = 'play';
  };
  const finish = (): void => {
    state = 'over';
    controls.live = false;
    const best = store.get('best', 0);
    const fastest = sim.over === 'won' && (!best || sim.time < best);
    if (fastest) store.set('best', sim.time);
    ui.end(sim, { best: fastest && best > 0, onAgain: run, onTitle: title });
  };

  ui.onPause = pause;
  ui.onLeap = () => controls.leap();
  controls.onTouch = () => { if (!ui.touch) ui.setTouch(true); };
  controls.onPad = (b) => {
    if (b === 'start') state === 'paused' ? resume() : pause();
    else if (state !== 'play') b === 'a' ? ui.press() : ui.step(b === 'left' ? -1 : 1);
  };
  addEventListener('keydown', (e) => {
    if (e.code === 'Escape' || e.code === 'KeyP') state === 'paused' ? resume() : pause();
    else if (state === 'offer') {
      if (/^(Digit|Numpad)[123]$/.test(e.code)) ui.pickNumber(Number(e.code.slice(-1)) - 1);
      else if (e.code === 'ArrowRight' || e.code === 'ArrowDown') ui.step(1);
      else if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') ui.step(-1);
      else return;
      e.preventDefault();
    }
  });
  addEventListener('blur', pause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  const fit = (): void => view.resize(innerWidth, innerHeight);
  addEventListener('resize', fit);
  fit();
  apply();

  const drain = (): void => {
    for (const e of sim.events) {
      view.onEvent(e, sim);
      if (state === 'title') continue;
      sound.play(e);
      ui.onEvent(e, sim);
      // A few frames of stillness make a big blow land.
      if (e.t === 'lap') hold = 0.07;
      else if (e.t === 'beached' || e.t === 'win') hold = 0.14;
      else if (e.t === 'hurt') hold = 0.05;
    }
    if (sim.events.some((e) => e.t === 'dead')) endIn = 1.5;
    if (sim.events.some((e) => e.t === 'win')) endIn = 3.6;
    sim.events.length = 0;
  };

  const frame = (now: number): void => {
    requestAnimationFrame(frame);
    const ms = now - last;
    last = now;
    watch(ms);
    const dt = Math.min(0.1, ms / 1000);
    clock += dt;
    controls.poll();
    const running = state === 'play' || state === 'title';
    let drawn = state === 'over' ? dt : 0;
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
          } else sim.step(autopilot ? think(sim, autopilot) : controls.read());
          if (sim.offer || sim.over) break;
        }
        drain();
      }
      if (state === 'title' && sim.time > 200) { sim = new Sim(5); view.newRun(); }
      if (state === 'play' && sim.offer) {
        state = 'offer';
        controls.live = false;
        controls.clear();
        ui.offer(sim, (k) => { sim.choose(k); if (sim.offer) { state = 'play'; } else resume(); });
      }
      if (state === 'play' && sim.over) {
        drawn = dt;
        endIn -= dt;
        if (endIn <= 0) finish();
      }
    }
    view.draw(sim, Math.min(1, owed / TICK), drawn, state === 'title' ? 'title' : 'play');
    if (state !== 'title') ui.frame(sim, drawn, clock, view.busOnScreen(sim), state === 'play' ? controls.thumb : null);
    sound.tick({ stride: sim.stride, crowd: Math.min(1, sim.enemies.length / 160), boss: sim.bus !== null && !sim.over, quiet: state !== 'play' || sim.over !== '' });
  };
  title();
  requestAnimationFrame(frame);

  // For the playtest script: look at a run, or let a bot play up to some point in it.
  if (location.hash.includes('test')) {
    const skip = (until: number, bot: BotKind): void => {
      while (sim.time < until && !sim.over) {
        if (sim.offer) sim.choose(pick(sim));
        sim.step(think(sim, bot));
        sim.events.length = 0;
      }
      view.newRun();
    };
    Object.assign(window, { brae: { get sim() { return sim; }, get state() { return state; }, view, skip, set autopilot(b: BotKind) { autopilot = b; } } });
  }
}

let view: View | null = null;
try {
  view = new View(canvas);
} catch {
  ui.sorry();
}
if (view) start(view);
