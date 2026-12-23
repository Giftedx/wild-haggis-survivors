/** All sound is made on the spot: an original jig that fills out as you get up to speed, and the noises. */
import type { Sim, SimEvent } from '../sim/sim.ts';
import type { BossKind, PlaceId } from '../sim/terrain.ts';

const _ = null;
// Semitones above D, six quavers to the bar. Mixolydian: the C is natural, as on the pipes.
type Bars = readonly (readonly (number | null)[])[];
interface Tune { bars: Bars; roots: readonly number[] }
const JIG: Tune = {
  bars: [
    [0, 4, 7, 7, 4, 7], [9, 7, 4, 7, _, _], [10, 9, 7, 9, 5, 2], [5, 4, 2, 4, 0, _],
    [0, 4, 7, 7, 4, 7], [9, 10, 12, 7, _, 4], [5, 9, 7, 5, 2, -2], [0, _, 2, 0, _, _],
    [12, _, 7, 12, 14, 12], [10, _, 7, 10, _, _], [9, _, 5, 7, 4, 0], [2, 5, 4, 2, _, 7],
    [12, _, 7, 12, 14, 16], [14, 12, 10, 7, _, 4], [5, 9, 7, 5, 2, -2], [0, _, 2, 0, _, _],
  ],
  roots: [0, 0, -2, 0, 0, 5, -2, 0, 0, -2, 5, -2, 0, -2, -2, 0],
};
const COACH_PARK: Tune = {
  bars: [
    [7, _, 4, 7, 9, 7], [12, _, 9, 7, _, 4], [5, 7, 9, 10, 9, 7], [5, 4, 2, -2, _, 2],
    [7, _, 4, 7, 9, 7], [12, 14, 12, 9, 7, 4], [5, 9, 7, 5, 2, -2], [0, _, 0, 0, _, _],
    [16, _, 14, 12, 9, 12], [14, 12, 9, 7, _, 9], [10, 9, 10, 14, 12, 10], [9, 7, 5, 2, _, 4],
    [16, _, 14, 12, 14, 16], [17, 16, 14, 12, 10, 9], [7, 9, 7, 5, 2, -2], [0, _, 2, 0, _, _],
  ],
  roots: [0, 0, -2, -2, 0, 0, -2, 0, 0, 0, -2, -2, 0, -2, -2, 0],
};
const KETTLE: Tune = {
  bars: [
    [0, _, 4, 7, _, _], [9, _, 7, 4, _, _], [5, _, 9, 12, _, 10], [9, _, 7, _, _, _],
    [12, _, 9, 7, _, 4], [5, _, 4, 2, _, 0], [-2, _, 2, 5, _, 4], [2, _, 0, _, _, _],
    [7, _, 12, 12, _, 14], [16, _, 14, 12, _, _], [10, _, 14, 10, _, 7], [9, _, _, 7, _, _],
    [12, _, 9, 7, _, 4], [5, _, 9, 7, _, 4], [2, _, 5, 4, _, 2], [0, _, _, 0, _, _],
  ],
  roots: [0, 0, 5, 0, 0, 5, -2, 0, 0, 0, -2, 5, 0, 5, -2, 0],
};
/** Up in the snow: the same hills in the minor, with more room in it. */
const COLD: Tune = {
  bars: [
    [0, _, 3, 7, _, 5], [3, _, 2, 0, _, -2], [0, _, 3, 7, _, 10], [9, _, 7, 5, _, _],
    [0, _, 3, 7, _, 5], [3, _, 5, 7, 9, 10], [12, _, 10, 7, _, 3], [2, _, -2, 0, _, _],
    [12, _, 10, 12, 14, 15], [14, _, 12, 10, _, 7], [9, _, 10, 12, _, 7], [5, _, 3, 2, _, _],
    [12, _, 10, 12, 14, 15], [14, 12, 10, 9, _, 5], [7, _, 3, 5, _, 2], [0, _, _, 0, _, _],
  ],
  roots: [0, -2, 0, 5, 0, 3, 0, -2, 0, -2, 5, -2, 0, 5, 3, 0],
};
const FIRST_SNOW: Tune = {
  bars: [
    [7, _, 7, 10, _, 9], [7, _, 5, 3, _, _], [5, _, 5, 9, _, 7], [5, _, 3, 2, _, _],
    [3, _, 5, 7, _, 10], [12, _, 10, 7, _, _], [5, _, 3, 2, _, -2], [0, _, _, 0, _, _],
    [15, _, 14, 12, _, 10], [12, _, 10, 7, _, _], [14, _, 12, 10, _, 9], [7, _, 9, 10, _, _],
    [15, _, 14, 12, 10, 12], [14, _, 10, 7, _, 5], [3, _, 5, 2, _, -2], [0, _, _, 0, _, _],
  ],
  roots: [0, 0, 5, -2, 0, 0, -2, 0, 0, 0, -2, 0, 0, -2, -2, 0],
};
/** Five notes and plenty of sea air. */
const SHORE: Tune = {
  bars: [
    [4, _, 7, 9, _, 7], [12, _, 9, 7, _, _], [9, _, 7, 4, _, 2], [0, _, 2, 4, _, _],
    [4, _, 7, 9, _, 12], [14, _, 12, 9, _, _], [7, _, 9, 4, _, 2], [0, _, _, 0, _, _],
    [12, _, 14, 16, _, 14], [12, _, 9, 12, _, _], [9, _, 12, 14, _, 12], [9, _, 7, 9, _, _],
    [16, _, 14, 12, _, 9], [7, _, 9, 12, _, _], [9, _, 7, 4, _, 2], [0, _, _, 0, _, _],
  ],
  roots: [0, 5, 0, -5, 0, 5, -5, 0, 0, 5, 5, -5, 0, 5, -5, 0],
};
const PUFFINS: Tune = {
  bars: [
    [0, 2, 4, 7, 4, 2], [4, 7, 9, 12, 9, 7], [9, 12, 14, 12, 9, 7], [4, _, 2, 4, _, _],
    [0, 2, 4, 7, 4, 2], [4, 7, 9, 12, 14, 16], [14, 12, 9, 7, 4, 2], [0, _, 0, 0, _, _],
    [16, _, 16, 14, 12, 14], [12, _, 9, 7, _, 9], [12, 9, 7, 4, 7, 9], [7, _, 4, 2, _, _],
    [16, _, 16, 14, 12, 14], [12, 14, 12, 9, 7, 4], [2, 4, 7, 9, 4, 2], [0, _, 0, 0, _, _],
  ],
  roots: [0, 0, 5, -5, 0, 0, -5, 0, 0, 0, 5, -5, 0, 0, -5, 0],
};
/** Whoever has turned up brings this with them. */
const TROUBLE: Tune = {
  bars: [
    [0, 0, 12, 10, 0, 7], [0, 0, 10, 7, 5, 3], [0, 0, 12, 10, 12, 14], [15, 14, 12, 10, 7, 10],
    [0, 0, 12, 10, 0, 7], [5, 7, 10, 12, 10, 7], [3, 5, 7, 3, 2, -2], [0, _, 0, 0, _, _],
    [12, 15, 12, 14, 12, 10], [12, 10, 7, 5, 3, 5], [12, 15, 12, 14, 15, 17], [19, 17, 15, 14, 12, 10],
    [12, 15, 12, 14, 12, 10], [7, 10, 7, 5, 3, 2], [3, 5, 7, 3, 2, -2], [0, _, 0, 0, _, _],
  ],
  roots: [0, 0, 0, -2, 0, -2, -2, 0, 0, 0, 0, -2, 0, 0, -2, 0],
};
/** Each moor has its own set, and every tune goes round twice. */
const SETS: Record<PlaceId, readonly Tune[]> = { brae: [JIG, COACH_PARK, KETTLE], corrie: [COLD, FIRST_SNOW], strand: [SHORE, PUFFINS] };
const hz = (semi: number): number => 293.66 * Math.pow(2, semi / 12);
/** Trouble brings the minor with it. */
const dark = (n: number): number => ({ 4: 3, 9: 8, 16: 15 })[n] ?? n;

export interface Mood { stride: number; crowd: number; boss: boolean; quiet: boolean; reel: number; place: PlaceId; who: BossKind | null; wind: number }

export class Sound {
  private ctx: AudioContext | null = null;
  private music!: GainNode;
  private fx!: GainNode;
  private layers!: Record<'drone' | 'harp' | 'drum' | 'whistle' | 'fiddle', GainNode>;
  private drones: OscillatorNode[] = [];
  private noise!: AudioBuffer;
  private howl!: { gain: GainNode; tone: BiquadFilterNode };
  private next = 0;
  private beat = 0;
  private asleep = false;
  /** What each layer was last told, so it is only told when that changes. */
  private readonly told = new Map<GainNode, number>();
  private last = new Map<string, number>();
  private pitch = 0;
  private mood: Mood = { stride: 0, crowd: 0, boss: false, quiet: true, reel: 0, place: 'brae', who: null, wind: 0 };
  private vol = { music: 0.7, fx: 0.8 };

  /** Browsers only allow sound after a tap or a key, so this is called from one. */
  start(): void {
    if (this.ctx) {
      this.nudge();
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
    this.layers = { drone: layer(0), harp: layer(0.5), drum: layer(0.08), whistle: layer(0.45), fiddle: layer(0.3) };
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

  /** Silence while nobody is looking. The drone and the wind would hum on by themselves. */
  sleep(on: boolean): void {
    this.asleep = on;
    if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => { /* gone already */ });
  }
  /** A phone call or an alarm can stop the sound and never start it again. The next touch does. */
  nudge(): void {
    if (this.ctx && !this.asleep && this.ctx.state !== 'running') void this.ctx.resume().catch(() => { /* next time */ });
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
    // Start whatever is next from the top.
    if (m.boss !== this.mood.boss || m.place !== this.mood.place) this.beat = 0;
    this.mood = m;
    const winter = m.place === 'corrie';
    const shore = m.place === 'strand';
    const now = c.currentTime;
    const to = (g: GainNode, v: number): void => {
      if (Math.abs((this.told.get(g) ?? -1) - v) < 0.004) return;
      this.told.set(g, v);
      g.gain.setTargetAtTime(v, now, 0.35);
    };
    const heat = Math.max(m.stride, m.crowd * 0.8, m.boss ? 0.9 : 0);
    to(this.layers.drone, m.quiet ? 0.5 : 0.75);
    to(this.layers.harp, m.quiet ? 0.5 : 0.42 + heat * 0.2);
    to(this.layers.drum, m.quiet ? 0 : Math.min(1, 0.15 + heat * 1.1));
    to(this.layers.whistle, m.quiet ? 0 : Math.max(0, Math.min(1, (heat - 0.42) * 2.4)));
    // One more hill, one more in the band.
    to(this.layers.fiddle, m.quiet || m.reel < 2 ? 0 : 0.4 + m.reel * 0.12);
    // Wind up in the corrie. At the shore it is waves, in and out.
    const wash = 0.5 + 0.5 * Math.sin(now * 0.8);
    to(this.howl.gain, winter || m.wind > 0.02 ? (m.quiet ? 0.05 : 0.07 + m.wind * 0.42) : shore ? 0.03 + wash * 0.1 : 0);
    this.howl.tone.frequency.setTargetAtTime(shore && m.wind <= 0.02 ? 480 + wash * 520 : 360 + m.wind * 420 + Math.sin(now * 1.3) * 90, now, 0.25);
    if (this.next < now - 0.3) this.next = now + 0.05;
    while (this.next < now + 0.14) {
      this.quaver(this.next, this.beat++);
      this.next += (m.boss ? 0.148 : 0.178 - m.stride * 0.012 - Math.max(0, m.reel - 1) * 0.004) * (winter ? 1.1 : shore ? 1.04 : 1);
    }
  }

  private quaver(t: number, n: number): void {
    const bar = Math.floor(n / 6) % 16;
    const i = n % 6;
    const { boss, place, quiet } = this.mood;
    const set = SETS[place];
    const { bars: tune, roots } = boss ? TROUBLE : set[Math.floor(n / 192) % set.length]!;
    const flat = boss || place === 'corrie' ? dark : (x: number): number => x;
    const root = roots[bar]!;
    const chord = [0, 7, 12, 16, 12, 7][i]!;
    this.pluck(t, hz(flat(chord) + root - 12), i % 3 === 0 ? 0.2 : 0.11, 0.7);
    if (i === 0) this.pluck(t, hz(root - 24), 0.26, 1.3);
    const lead = tune[bar]![i];
    if (lead !== null && lead !== undefined) {
      let len = 1;
      while (i + len < 6 && tune[bar]![i + len] === _) len++;
      if (!quiet) this.whistle(t, hz(lead + 12), len * 0.17);
      if (!quiet && this.mood.reel > 1) this.fiddle(t, hz(lead), len * 0.17);
      if (quiet && Math.floor(n / 96) % 2 === 1) this.pluck(t, hz(lead), 0.18, 0.9);
    }
    const hit = [1, 0, 0.35, 0.7, 0.2, 0.5][i]!;
    if (hit && !quiet) this.drum(t, hit, i === 0);
    // Four hills in and folk start clapping.
    if (!quiet && this.mood.reel > 3 && i % 3 === 0) for (const d of [0, 0.012]) this.hiss(t + d, 0.05, 0.16, 1500, this.layers.fiddle, 1.4);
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
    // There is one second of it, and a wave or a gust lasts longer.
    s.loop = true;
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
  private fiddle(t: number, f: number, len: number): void {
    const tone = this.ctx!.createBiquadFilter();
    tone.frequency.value = 2400;
    tone.connect(this.env(t, 0.075, len + 0.04, this.layers.fiddle, 0.03));
    this.osc('sawtooth', t, f, len + 0.06, tone);
    this.osc('sawtooth', t, f * 1.004, len + 0.06, tone);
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

  /** Things off to one side sound like it. */
  private from(x: number, ear: number): AudioNode {
    const side = Math.max(-0.75, Math.min(0.75, (x - ear) / 24));
    if (Math.abs(side) < 0.12) return this.fx;
    const p = this.ctx!.createStereoPanner();
    p.pan.value = side;
    p.connect(this.fx);
    return p;
  }
  /** His own voice: a wee squeak that bends. */
  private squeak(t: number, a: number, b: number, len: number, v: number): void {
    const f = this.ctx!.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 2.5;
    f.frequency.setValueAtTime(a * 2.2, t);
    f.frequency.exponentialRampToValueAtTime(b * 2.6, t + len);
    f.connect(this.env(t, v, len, this.fx, 0.012));
    this.osc('sawtooth', t, a, len, f, b);
  }

  play(e: SimEvent, sim: Sim): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const t = c.currentTime;
    const busy = e.t === 'oat' || e.t === 'dart' || (e.t === 'hit' && t - (this.last.get('hit') ?? -9) < 0.04) || (e.t === 'kill' && t - (this.last.get('kill') ?? -9) < 0.05);
    const o = !busy && 'x' in e ? this.from(e.x, sim.x) : this.fx;
    const who = sim.boss?.kind;
    const r = 0.94 + Math.random() * 0.12;
    switch (e.t) {
      case 'hit':
        if (this.often('hit', 0.04)) this.hiss(t, 0.05, e.big ? 0.22 : 0.1, 1500 * r, o, 1.4);
        break;
      case 'kill':
        if (e.kind === 'snowman' || e.kind === 'snowball') {
          if (this.often('snow', 0.06)) this.hiss(t, e.kind === 'snowman' ? 0.4 : 0.12, 0.24, 900 * r, o, 0.6, 260);
        } else if (e.kind === 'jet') {
          if (this.often('jet', 0.1)) this.osc('sawtooth', t, 190 * r, 0.4, this.env(t, 0.1, 0.4, o), 48);
        } else if (e.kind === 'partan') {
          for (let i = 0; i < 4; i++) this.osc('square', t + i * 0.05, (900 - i * 130) * r, 0.03, this.env(t + i * 0.05, 0.1, 0.04, o));
        } else if (e.kind === 'gull') {
          if (this.often('gull', 0.12)) this.osc('sawtooth', t, 1150 * r, 0.2, this.env(t, 0.05, 0.2, o, 0.02), 720);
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
        this.squeak(t + 0.02, 520 * r, 880 * r, 0.13, 0.16);
        break;
      case 'land':
        this.osc('sine', t, 120, 0.22, this.env(t, 0.42, 0.22, o), 46);
        this.hiss(t, 0.16, 0.16, 420, o, 0.7);
        break;
      case 'tumble':
        for (let i = 0; i < 5; i++) this.osc('sine', t + i * 0.14, 190 - i * 14, 0.1, this.env(t + i * 0.14, 0.26, 0.1, o), 84);
        for (let i = 0; i < 3; i++) this.squeak(t + i * 0.19, (760 - i * 90) * r, (520 - i * 60) * r, 0.1, 0.13);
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
        this.squeak(t, 980 * r, 520 * r, 0.16, 0.2);
        break;
      case 'wobble':
        [0, 0.09, 0.18].forEach((d, i) => this.osc('triangle', t + d, i % 2 ? 392 : 466, 0.08, this.env(t + d, 0.13, 0.08, o)));
        break;
      case 'fulltilt':
        [0, 7, 12].forEach((n, i) => this.osc('triangle', t + i * 0.05, hz(n + 12), 0.18, this.env(t + i * 0.05, 0.14, 0.2, o)));
        this.squeak(t + 0.05, 560 * r, 1050 * r, 0.3, 0.13);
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
        if (who === 'worm') {
          // A foghorn, if a foghorn was hungry.
          for (const [f, d] of [[61, 0], [92, 0.05], [58, 1.1]] as const) this.osc('sawtooth', t + d, f, 1.3, this.env(t + d, 0.22, 1.4, o, 0.25), f * 0.82);
          this.hiss(t, 2.6, 0.32, 500, o, 0.7, 1500);
          break;
        }
        if (who === 'cailleach') {
          for (const [f, d] of [[110, 0], [116.5, 0.1], [73.4, 0.5]] as const) this.osc('sawtooth', t + d, f, 2.2, this.env(t + d, 0.13, 2.2, o, 0.5), f * 0.94);
          this.hiss(t, 2.6, 0.3, 300, o, 3, 1300);
          break;
        }
        for (const f of [277, 349]) this.osc('square', t, f, 0.9, this.env(t, 0.1, 0.9, o, 0.02));
        break;
      case 'busaim':
        if (who === 'worm') {
          this.hiss(t, 0.8, 0.26, 1500, o, 2.5, 3400);
          break;
        }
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
        if (who === 'worm') {
          this.hiss(t, 1.2, 0.4, 700, o, 0.6, 2200);
          this.osc('sawtooth', t, 74, 0.8, this.env(t, 0.25, 0.8, o, 0.05), 52);
          break;
        }
        this.osc('sawtooth', t, 52, 1.4, this.env(t, 0.32, 1.5, o, 0.1), 130);
        break;
      case 'beached':
        this.osc('sine', t, 90, 0.7, this.env(t, 0.7, 0.7, o), 30);
        this.hiss(t, 0.6, 0.4, 1800, o, 0.6, 200);
        this.hiss(t + 0.5, 2, 0.1, 5200, o, 2);
        break;
      case 'rage':
        for (const f of who === 'bus' ? [277, 349, 440] : [55, 58.3, 82.4]) this.osc(who === 'bus' ? 'square' : 'sawtooth', t, f, 1.1, this.env(t, who === 'bus' ? 0.09 : 0.2, 1.2, o, 0.03), f * 1.22);
        this.osc('sine', t, 100, 0.7, this.env(t, 0.6, 0.7, o), 34);
        break;
      case 'chief':
        [0, 0.34, 0.68].forEach((d) => this.osc('sine', t + d, 88, 0.3, this.env(t + d, 0.6, 0.3, o), 40));
        if (e.kind === 'coo') this.osc('sawtooth', t + 0.4, 150, 1.4, this.env(t + 0.4, 0.2, 1.4, o, 0.15), 98);
        break;
      case 'chiefdown':
        this.osc('sine', t, 92, 0.9, this.env(t, 0.7, 0.9, o), 30);
        [0, 4, 7, 12, 16, 12, 16, 19].forEach((n, i) => this.osc('triangle', t + 0.1 + i * 0.08, hz(n + 5), 0.4, this.env(t + 0.1 + i * 0.08, 0.15, 0.5, o)));
        break;
      case 'gift':
        [0, 7, 12].forEach((n, i) => this.osc('triangle', t + i * 0.07, hz(n + 14), 0.4, this.env(t + i * 0.07, 0.13, 0.5, o)));
        break;
      case 'meet':
        // One note each, coming together.
        (e.whole ? [7, 12, 16, 24] : [7, 12]).forEach((n, i) => this.osc('triangle', t + i * 0.06, hz(n + 12), 0.3, this.env(t + i * 0.06, 0.14, 0.35, o)));
        break;
      case 'reel':
        for (let i = 0; i < e.n; i++) this.osc('triangle', t + 0.1 + i * 0.07, hz([0, 4, 7, 12, 16, 19][i]! + 12), 0.3, this.env(t + 0.1 + i * 0.07, 0.15, 0.35, o));
        // Heeyeuch!
        this.squeak(t + 0.1 + e.n * 0.07, 620 * r, 1250 * r, 0.24, e.full ? 0.24 : 0.12);
        if (!e.full) break;
        this.osc('sine', t, 74, 1.2, this.env(t, 0.7, 1.2, o), 30);
        [0, 4, 7, 12, 16].forEach((n) => this.osc('sawtooth', t + 0.55, hz(n), 1.3, this.env(t + 0.55, 0.05, 1.4, o, 0.04)));
        break;
      case 'reelend':
        [7, 2].forEach((n, i) => this.osc('triangle', t + i * 0.13, hz(n + 5), 0.3, this.env(t + i * 0.13, 0.08, 0.3, o)));
        break;
      case 'streak':
        for (let i = 0; i < Math.min(8, 2 + e.n / 6); i++) this.osc('triangle', t + i * 0.055, hz([0, 2, 4, 7, 9, 12, 14, 16][i]! + 12), 0.16, this.env(t + i * 0.055, 0.12, 0.18, o));
        break;
      case 'tidein':
        // The bell on the buoy, and then the sea.
        [0, 0.7].forEach((d) => { for (const [f, v] of [[660, 0.09], [1585, 0.04]] as const) this.osc('sine', t + d, f, 1.2, this.env(t + d, v, 1.3, o)); });
        this.hiss(t + 0.3, 3, 0.2, 420, o, 0.6, 1300);
        break;
      case 'tideout':
        this.hiss(t, 2.4, 0.18, 1500, o, 0.7, 320);
        break;
      case 'stayout':
        [0, 4, 7, 12, 7, 12, 16].forEach((n, i) => this.osc('triangle', t + i * 0.1, hz(n + 12), 0.4, this.env(t + i * 0.1, 0.13, 0.4, o)));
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
