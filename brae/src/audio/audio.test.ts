import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Sim } from '../sim/sim.ts';
import type { SimEvent } from '../sim/sim.ts';
import { Sound } from './audio.ts';

const dial = (): object => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} });
/** Enough of any part of the browser's audio for the sound code to plug together. */
const part = (): object => ({
  ...Object.fromEntries(['gain', 'frequency', 'detune', 'Q', 'pan', 'delayTime', 'threshold', 'ratio'].map((k) => [k, dial()])), connect: (to: unknown) => to, start() {}, stop() {},
});

/** Every burst of noise that was asked for: how long for, and whether the second of noise there is goes round again. */
let bursts: { from: number; long: number; loop: boolean }[] = [];
let made: { state: string }[] = [];
class Ctx {
  state = 'running';
  currentTime = 1;
  sampleRate = 100;
  constructor() { made.push(this); }
  async resume(): Promise<void> { this.state = 'running'; }
  async suspend(): Promise<void> { this.state = 'suspended'; }
  createBuffer(_: number, n: number): object { return { getChannelData: () => new Float32Array(n) }; }
  createBufferSource(): object {
    const s = { ...part(), loop: false, start: (_?: number, from = 0, long = 0) => { if (long) bursts.push({ from, long, loop: s.loop }); } };
    return s;
  }
  createGain = part; createOscillator = part; createBiquadFilter = part; createDelay = part; createDynamicsCompressor = part; createStereoPanner = part;
}
beforeEach(() => { bursts = []; made = []; vi.stubGlobal('AudioContext', Ctx); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('sound', () => {
  it('stays off while nobody is looking, whoever asks for it', async () => {
    const sound = new Sound();
    sound.start();
    sound.sleep(true);
    expect(made[0]!.state).toBe('suspended');
    // A sheet that opens by itself asks for sound as well.
    sound.start();
    sound.nudge();
    expect(made[0]!.state).toBe('suspended');
    sound.sleep(false);
    expect(made[0]!.state).toBe('running');
    expect(made).toHaveLength(1);
  });
  it('has enough noise for the whole of a long wave or gust', () => {
    const sound = new Sound();
    sound.start();
    const sim = new Sim(1);
    for (const t of ['tidein', 'tideout', 'gustwarn', 'snuffing', 'win', 'dead', 'thaw'] as const) sound.play({ t } as SimEvent, sim);
    expect(Math.max(...bursts.map((b) => b.long))).toBeGreaterThan(2.5);
    for (const b of bursts) expect(b.loop || b.from + b.long <= 1, `${b.long.toFixed(1)} s from ${b.from.toFixed(1)}`).toBe(true);
  });
});
