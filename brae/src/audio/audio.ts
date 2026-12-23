/** All sound is made on the spot: an original jig that fills out as you get up to speed, and the noises. */
import type { SimEvent } from '../sim/sim.ts';

const _ = null;
// Semitones above D, six quavers to the bar. Mixolydian: the C is natural, as on the pipes.
const TUNE: readonly (readonly (number | null)[])[] = [
  [0, 4, 7, 7, 4, 7], [9, 7, 4, 7, _, _], [10, 9, 7, 9, 5, 2], [5, 4, 2, 4, 0, _],
  [0, 4, 7, 7, 4, 7], [9, 10, 12, 7, _, 4], [5, 9, 7, 5, 2, -2], [0, _, 2, 0, _, _],
  [12, _, 7, 12, 14, 12], [10, _, 7, 10, _, _], [9, _, 5, 7, 4, 0], [2, 5, 4, 2, _, 7],
  [12, _, 7, 12, 14, 16], [14, 12, 10, 7, _, 4], [5, 9, 7, 5, 2, -2], [0, _, 2, 0, _, _],
];
/** Up in the snow: the same hills in the minor, with more room in it. */
const COLD: readonly (readonly (number | null)[])[] = [
  [0, _, 3, 7, _, 5], [3, _, 2, 0, _, -2], [0, _, 3, 7, _, 10], [9, _, 7, 5, _, _],
  [0, _, 3, 7, _, 5], [3, _, 5, 7, 9, 10], [12, _, 10, 7, _, 3], [2, _, -2, 0, _, _],
  [12, _, 10, 12, 14, 15], [14, _, 12, 10, _, 7], [9, _, 10, 12, _, 7], [5, _, 3, 2, _, _],
  [12, _, 10, 12, 14, 15], [14, 12, 10, 9, _, 5], [7, _, 3, 5, _, 2], [0, _, _, 0, _, _],
];
const COLD_ROOTS = [0, -2, 0, 5, 0, 3, 0, -2, 0, -2, 5, -2, 0, 5, 3, 0];
const ROOTS = [0, 0, -2, 0, 0, 5, -2, 0, 0, -2, 5, -2, 0, -2, -2, 0];
const hz = (semi: number): number => 293.66 * Math.pow(2, semi / 12);
/** The bus brings the minor with it. */
const dark = (n: number): number => ({ 4: 3, 9: 8, 16: 15 })[n] ?? n;

export interface Mood { stride: number; crowd: number; boss: boolean; quiet: boolean; winter: boolean; wind: number }

export class Sound {
  private ctx: AudioContext | null = null;
  private music!: GainNode;
  private fx!: GainNode;
  private layers!: Record<'drone' | 'harp' | 'drum' | 'whistle', GainNode>;
  private drones: OscillatorNode[] = [];
  private noise!: AudioBuffer;
  private howl!: { gain: GainNode; tone: BiquadFilterNode };
  private next = 0;
  private beat = 0;
  private last = new Map<string, number>();
  private pitch = 0;
  private mood: Mood = { stride: 0, crowd: 0, boss: false, quiet: true, winter: false, wind: 0 };
  private vol = { music: 0.7, fx: 0.8 };

  /** Browsers only allow sound after a tap or a key, so this is called from one. */
  start(): void {
    if (this.ctx) {
      if (this.ctx.state !== 'running') void this.ctx.resume();
      return;
    }
    let ctx: AudioContext;
    try {
      ctx = new AudioContext();
    } catch {
      return;
    }
    this.ctx = ctx;
    const press = ctx.createDynamicsCompressor();
    press.threshold.value = -16;
    press.ratio.value = 5;
    press.connect(ctx.destination);
    const gain = (v: number, to: AudioNode): GainNode => {
      const g = ctx.createGain();
      g.gain.value = v;
      g.connect(to);
      return g;
    };
    this.music = gain(this.vol.music, press);
    this.fx = gain(this.vol.fx, press);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // A short echo off the hills.
    const echo = ctx.createDelay(1);
    echo.delayTime.value = 0.29;
    const back = gain(0.32, echo);
    const soft = ctx.createBiquadFilter();
    soft.frequency.value = 1900;
    echo.connect(soft).connect(back);
    soft.connect(gain(0.35, this.music));
    const layer = (wet: number): GainNode => {
      const g = gain(0, this.music);
      if (wet) g.connect(gain(wet, echo));
      return g;
    };
    this.layers = { drone: layer(0), harp: layer(0.5), drum: layer(0.08), whistle: layer(0.45) };
    const low = ctx.createBiquadFilter();
    low.frequency.value = 420;
    low.Q.value = 1.2;
    low.connect(this.layers.drone);
    for (const [f, t] of [[73.42, 0], [73.42, 6], [110, -4], [146.83, 3]] as const) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = t;
      o.connect(gain(f > 140 ? 0.03 : 0.06, low));
      o.start();
      this.drones.push(o);
    }
    // The wind is always there. Mostly you can't hear it.
    const air = ctx.createBufferSource();
    air.buffer = this.noise;
    air.loop = true;
    const tone = ctx.createBiquadFilter();
    tone.type = 'bandpass';
    tone.frequency.value = 380;
    tone.Q.value = 2.2;
    this.howl = { gain: gain(0, this.fx), tone };
    air.connect(tone).connect(this.howl.gain);
    air.start();
    this.next = ctx.currentTime + 0.1;
  }

  setVolume(music: number, fx: number): void {
    this.vol = { music, fx };
    if (!this.ctx) return;
    this.music.gain.setTargetAtTime(music, this.ctx.currentTime, 0.05);
    this.fx.gain.setTargetAtTime(fx, this.ctx.currentTime, 0.05);
  }

  /** Call every frame. Notes are booked a little ahead so a slow frame never drops one. */
  tick(m: Mood): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    this.mood = m;
    const now = c.currentTime;
    const to = (g: GainNode, v: number): void => { g.gain.setTargetAtTime(v, now, 0.35); };
    const heat = Math.max(m.stride, m.crowd * 0.8, m.boss ? 0.9 : 0);
    to(this.layers.drone, m.quiet ? 0.5 : 0.75);
    to(this.layers.harp, m.quiet ? 0.5 : 0.42 + heat * 0.2);
    to(this.layers.drum, m.quiet ? 0 : Math.min(1, 0.15 + heat * 1.1));
    to(this.layers.whistle, m.quiet ? 0 : Math.max(0, Math.min(1, (heat - 0.42) * 2.4)));
    to(this.howl.gain, m.winter || m.wind > 0.02 ? (m.quiet ? 0.05 : 0.07 + m.wind * 0.42) : 0);
    this.howl.tone.frequency.setTargetAtTime(360 + m.wind * 420 + Math.sin(now * 1.3) * 90, now, 0.25);
    if (this.next < now - 0.3) this.next = now + 0.05;
    while (this.next < now + 0.14) {
      this.quaver(this.next, this.beat++);
      this.next += (m.boss ? 0.148 : 0.178 - m.stride * 0.012) * (m.winter ? 1.1 : 1);
    }
  }

  private quaver(t: number, n: number): void {
    const bar = Math.floor(n / 6) % 16;
    const i = n % 6;
    const cold = this.mood.winter;
    const flat = this.mood.boss || cold ? dark : (x: number): number => x;
    const root = (cold ? COLD_ROOTS : ROOTS)[bar]!;
    const tune = cold ? COLD : TUNE;
    const chord = [0, 7, 12, 16, 12, 7][i]!;
    this.pluck(t, hz(flat(chord) + root - 12), i % 3 === 0 ? 0.2 : 0.11, 0.7);
    if (i === 0) this.pluck(t, hz(root - 24), 0.26, 1.3);
    const lead = tune[bar]![i];
    if (lead !== null && lead !== undefined) {
      let len = 1;
      while (i + len < 6 && tune[bar]![i + len] === _) len++;
      this.whistle(t, hz((cold ? lead : flat(lead)) + 12), len * 0.17);
      if (this.mood.quiet && Math.floor(n / 96) % 2 === 1) this.pluck(t, hz((cold ? lead : flat(lead))), 0.18, 0.9);
    }
    const hit = [1, 0, 0.35, 0.7, 0.2, 0.5][i]!;
    if (hit) this.drum(t, hit, i === 0);
  }
  private env(t: number, peak: number, len: number, to: AudioNode, attack = 0.004): GainNode {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + len);
    g.connect(to);
    return g;
  }
  private osc(type: OscillatorType, t: number, f: number, len: number, to: AudioNode, end?: number): OscillatorNode {
    const o = this.ctx!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (end) o.frequency.exponentialRampToValueAtTime(end, t + len);
    o.connect(to);
    o.start(t);
    o.stop(t + len + 0.05);
    return o;
  }
  private hiss(t: number, len: number, peak: number, freq: number, to: AudioNode, q = 1, end?: number): void {
    const s = this.ctx!.createBufferSource();
    s.buffer = this.noise;
    const f = this.ctx!.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (end) f.frequency.exponentialRampToValueAtTime(end, t + len);
    s.connect(f).connect(this.env(t, peak, len, to));
    s.start(t, Math.random() * 0.5, len + 0.1);
  }
  private pluck(t: number, f: number, v: number, len: number): void {
    this.osc('triangle', t, f, len, this.env(t, v, len, this.layers.harp));
    this.osc('sine', t, f * 2, len * 0.5, this.env(t, v * 0.35, len * 0.4, this.layers.harp));
  }
  private whistle(t: number, f: number, len: number): void {
    const g = this.env(t, 0.085, len + 0.06, this.layers.whistle, 0.022);
    const o = this.osc('sine', t, f, len + 0.08, g);
    o.frequency.setValueAtTime(f * 1.06, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.03);
    this.osc('triangle', t, f * 2, len + 0.08, this.env(t, 0.014, len, this.layers.whistle, 0.02));
    this.hiss(t, 0.05, 0.02, f * 2, this.layers.whistle, 3);
  }
  private drum(t: number, v: number, deep: boolean): void {
    this.osc('sine', t, deep ? 128 : 172, 0.16, this.env(t, v * 0.5, 0.17, this.layers.drum), deep ? 58 : 96);
    this.hiss(t, 0.045, v * 0.13, 900, this.layers.drum, 0.8);
  }

  private often(key: string, gap: number): boolean {
    const now = this.ctx!.currentTime;
    if (now - (this.last.get(key) ?? -9) < gap) return false;
    this.last.set(key, now);
    return true;
  }

  play(e: SimEvent): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const t = c.currentTime;
    const o = this.fx;
    const r = 0.94 + Math.random() * 0.12;
    switch (e.t) {
      case 'hit':
        if (this.often('hit', 0.04)) this.hiss(t, 0.05, e.big ? 0.22 : 0.1, 1500 * r, o, 1.4);
        break;
      case 'kill':
        if (e.kind === 'snowman' || e.kind === 'snowball') {
          if (this.often('snow', 0.06)) this.hiss(t, e.kind === 'snowman' ? 0.4 : 0.12, 0.24, 900 * r, o, 0.6, 260);
        } else if (e.kind === 'crow') {
          if (this.often('crow', 0.09)) this.osc('sawtooth', t, 620 * r, 0.13, this.env(t, 0.08, 0.12, o), 330);
        } else if (e.kind === 'coo') {
          const g = this.env(t, 0.24, 0.6, o, 0.05);
          this.osc('sawtooth', t, 165 * r, 0.6, g, 92);
        } else if (this.often('kill', 0.05)) this.osc('triangle', t, 520 * r, 0.11, this.env(t, 0.14, 0.1, o), 190);
        break;
      case 'oat': {
        if (e.food) {
          [0, 4, 7].forEach((n, i) => this.osc('triangle', t + i * 0.06, hz(n + 12), 0.2, this.env(t + i * 0.06, 0.16, 0.2, o)));
          break;
        }
        if (!this.often('oat', 0.035)) break;
        this.pitch = t - (this.last.get('oatrun') ?? -9) < 0.4 ? Math.min(14, this.pitch + 1) : 0;
        this.last.set('oatrun', t);
        const scale = [0, 2, 4, 5, 7, 9, 10];
        this.osc('sine', t, hz(24 + scale[this.pitch % 7]! + 12 * Math.floor(this.pitch / 7)) / 2, 0.09, this.env(t, 0.06, 0.09, o));
        break;
      }
      case 'dart':
        if (this.often('dart', 0.08)) this.hiss(t, 0.07, 0.07, 3200 * r, o, 2, 1400);
        break;
      case 'pipes':
        for (const [n, v] of [[0, 0.09], [7, 0.07], [12, 0.05]] as const) {
          const f = c.createBiquadFilter();
          f.frequency.value = 1700;
          f.connect(this.env(t, v, 0.34, o, 0.03));
          this.osc('sawtooth', t, hz(n) * 0.985, 0.36, f, hz(n));
        }
        break;
      case 'caber':
        this.hiss(t, 0.28, 0.2, 300, o, 1, 700);
        this.osc('sine', t + 0.16, 110, 0.2, this.env(t + 0.16, 0.3, 0.2, o), 60);
        break;
      case 'lob':
        this.hiss(t, 0.2, 0.08, 600, o, 2, 1500);
        break;
      case 'smash':
        this.hiss(t, 0.12, 0.22, 4200 * r, o, 1.2);
        this.hiss(t, 0.5, 0.2, 500, o, 0.6, 160);
        break;
      case 'leap':
        this.osc('sine', t, 210, 0.2, this.env(t, 0.2, 0.2, o), 470);
        break;
      case 'land':
        this.osc('sine', t, 120, 0.22, this.env(t, 0.42, 0.22, o), 46);
        this.hiss(t, 0.16, 0.16, 420, o, 0.7);
        break;
      case 'tumble':
        for (let i = 0; i < 5; i++) this.osc('sine', t + i * 0.14, 190 - i * 14, 0.1, this.env(t + i * 0.14, 0.26, 0.1, o), 84);
        break;
      case 'ram':
        if (this.often('ram', 0.05)) {
          this.osc('square', t, 150 * r, 0.09, this.env(t, 0.13, 0.09, o), 60);
          this.hiss(t, 0.08, 0.2, 1000, o, 1);
        }
        break;
      case 'net':
        this.osc('square', t, 330, 0.12, this.env(t, 0.08, 0.12, o), 130);
        break;
      case 'hurt':
        this.osc('sawtooth', t, 330 * r, 0.24, this.env(t, 0.24, 0.22, o), 130);
        this.hiss(t, 0.12, 0.2, 700, o, 1);
        break;
      case 'wobble':
        [0, 0.09, 0.18].forEach((d, i) => this.osc('triangle', t + d, i % 2 ? 392 : 466, 0.08, this.env(t + d, 0.13, 0.08, o)));
        break;
      case 'fulltilt':
        [0, 7, 12].forEach((n, i) => this.osc('triangle', t + i * 0.05, hz(n + 12), 0.18, this.env(t + i * 0.05, 0.14, 0.2, o)));
        break;
      case 'level':
        [0, 4, 7, 12, 16].forEach((n, i) => this.osc('triangle', t + i * 0.07, hz(n + 12), 0.4, this.env(t + i * 0.07, 0.15, 0.4, o)));
        break;
      case 'lap': {
        this.osc('sine', t, 98, 0.8, this.env(t, 0.6, 0.8, o), 36);
        this.hiss(t, 0.9, 0.34, 700, o, 0.5, 140);
        const tune = e.first ? [0, 7, 12, 16, 19] : [7, 12];
        tune.forEach((n, i) => {
          const f = c.createBiquadFilter();
          f.frequency.value = 2200;
          f.connect(this.env(t + i * 0.09, 0.11, 0.55, o, 0.02));
          this.osc('sawtooth', t + i * 0.09, hz(n), 0.6, f);
        });
        break;
      }
      case 'allcairns':
        [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => this.osc('sawtooth', t + i * 0.1, hz(n), 0.9, this.env(t + i * 0.1, 0.07, 1, o, 0.02)));
        break;
      case 'great':
        [0, 7, 12, 16, 19, 24].forEach((n, i) => {
          const f = c.createBiquadFilter();
          f.frequency.value = 2600;
          f.connect(this.env(t + i * 0.08, 0.1, 0.9, o, 0.02));
          this.osc('sawtooth', t + i * 0.08, hz(n), 1, f);
        });
        this.osc('sine', t, 82, 0.9, this.env(t, 0.5, 0.9, o), 34);
        break;
      case 'pie':
        // A spoon on the window.
        [0, 0.13, 0.26].forEach((d) => this.osc('sine', t + d, 1760, 0.18, this.env(t + d, 0.07, 0.2, o)));
        break;
      case 'gran':
      case 'piece':
        [0, 4, 7, 12].forEach((n, i) => this.osc('triangle', t + i * 0.08, hz(n + 5), 0.35, this.env(t + i * 0.08, 0.17, 0.4, o)));
        this.hiss(t, 0.3, 0.16, 1600, o, 0.8, 500);
        break;
      case 'stones':
        for (const [n, d] of [[-12, 0], [-5, 0.18], [2, 0.36], [9, 0.54]] as const) this.osc('sine', t + d, hz(n), 1.8, this.env(t + d, 0.13, 1.9, o, 0.2));
        break;
      case 'bargain':
        this.osc('sine', t, 62, 1.4, this.env(t, 0.6, 1.4, o), 38);
        [0, 6, 11].forEach((n, i) => this.osc('triangle', t + i * 0.1, hz(n), 1, this.env(t + i * 0.1, 0.1, 1.1, o)));
        break;
      case 'warden':
        // A whistle, the kind with a pea in it.
        [0, 0.3].forEach((d) => { for (let i = 0; i < 5; i++) this.osc('square', t + d + i * 0.04, i % 2 ? 2090 : 2250, 0.04, this.env(t + d + i * 0.04, 0.03, 0.04, o)); });
        break;
      case 'doused':
        this.hiss(t, 1.1, 0.26, 4200, o, 0.7, 240);
        [7, 3, 0].forEach((n, i) => this.osc('triangle', t + i * 0.12, hz(n), 0.35, this.env(t + i * 0.12, 0.13, 0.4, o)));
        break;
      case 'saved':
        [7, 12].forEach((n, i) => this.osc('triangle', t + i * 0.09, hz(n + 5), 0.3, this.env(t + i * 0.09, 0.14, 0.3, o)));
        break;
      case 'moment':
        [0, 0.24].forEach((d) => this.osc('sawtooth', t + d, 220, 0.2, this.env(t + d, 0.13, 0.22, o, 0.02), 233));
        break;
      case 'arrives':
        if (this.mood.winter) {
          for (const [f, d] of [[110, 0], [116.5, 0.1], [73.4, 0.5]] as const) this.osc('sawtooth', t + d, f, 2.2, this.env(t + d, 0.13, 2.2, o, 0.5), f * 0.94);
          this.hiss(t, 2.6, 0.3, 300, o, 3, 1300);
          break;
        }
        for (const f of [277, 349]) this.osc('square', t, f, 0.9, this.env(t, 0.1, 0.9, o, 0.02));
        break;
      case 'busaim':
        for (const f of [277, 349]) this.osc('square', t, f, 0.42, this.env(t, 0.1, 0.42, o, 0.02));
        break;
      case 'skelp':
        this.osc('square', t, 880 * r, 0.05, this.env(t, 0.1, 0.05, o), 420);
        this.hiss(t, 0.05, 0.16, 2400, o, 1.5);
        break;
      case 'bark':
        if (this.often('bark', 0.16)) {
          for (const d of [0, 0.03]) this.osc('sawtooth', t + d, 430 * r, 0.09, this.env(t + d, 0.09, 0.09, o, 0.008), 210);
          this.hiss(t, 0.07, 0.1, 900, o, 1.6);
        }
        break;
      case 'gustwarn':
        this.hiss(t, 1.8, 0.16, 420, o, 4, 1100);
        break;
      case 'slam':
        this.osc('sine', t, 105, 0.7, this.env(t, 0.65, 0.7, o), 34);
        this.hiss(t, 0.8, 0.26, 3600, o, 1.2, 900);
        break;
      case 'hail':
        for (let i = 0; i < 4; i++) this.osc('sine', t + i * 0.08, 1900 - i * 190, 0.4, this.env(t + i * 0.08, 0.035, 0.4, o), 700);
        break;
      case 'hailhit':
        if (this.often('hail', 0.05)) {
          this.hiss(t, 0.16, 0.24, 2900 * r, o, 1);
          this.osc('triangle', t, 1250 * r, 0.08, this.env(t, 0.08, 0.1, o), 500);
        }
        break;
      case 'snuffing':
        this.hiss(t, 2.4, 0.13, 2600, o, 3, 700);
        break;
      case 'snuff':
        this.hiss(t, 1.1, 0.3, 4200, o, 0.7, 240);
        [12, 7, 3].forEach((n, i) => this.osc('triangle', t + i * 0.12, hz(n), 0.4, this.env(t + i * 0.12, 0.15, 0.4, o)));
        break;
      case 'thaw':
        [0, 5, 9, 12, 17].forEach((n, i) => this.osc('triangle', t + i * 0.06, hz(n + 12), 0.5, this.env(t + i * 0.06, 0.13, 0.6, o)));
        this.hiss(t, 1.2, 0.22, 5200, o, 1.2, 1500);
        break;
      case 'buscharge':
        this.osc('sawtooth', t, 52, 1.4, this.env(t, 0.32, 1.5, o, 0.1), 130);
        break;
      case 'beached':
        this.osc('sine', t, 90, 0.7, this.env(t, 0.7, 0.7, o), 30);
        this.hiss(t, 0.6, 0.4, 1800, o, 0.6, 200);
        this.hiss(t + 0.5, 2, 0.1, 5200, o, 2);
        break;
      case 'win':
        this.osc('sine', t, 80, 1.6, this.env(t, 0.8, 1.6, o), 26);
        this.hiss(t, 1.8, 0.5, 1100, o, 0.4, 110);
        [0, 7, 12, 16, 19, 24].forEach((n, i) => this.osc('triangle', t + 0.4 + i * 0.12, hz(n + 12), 1, this.env(t + 0.4 + i * 0.12, 0.16, 1.2, o)));
        break;
      case 'dead':
        [12, 10, 7, 5, 0].forEach((n, i) => this.osc('triangle', t + i * 0.2, hz(n), 0.5, this.env(t + i * 0.2, 0.2, 0.6, o)));
        break;
    }
  }
}
