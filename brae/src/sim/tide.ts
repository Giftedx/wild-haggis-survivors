/** The sea. In over the sand by itself, and out again when somebody runs once round a hill. */
import { TIDE } from './data.ts';
import type { Sim } from './sim.ts';

export interface Tide { mode: 'out' | 'coming' | 'in' | 'going'; t: number; y: number }

export function stepTide(sim: Sim, dt: number): void {
  if (!sim.place.tidal) return;
  const w = sim.tide;
  const worm = sim.boss?.kind === 'worm';
  w.t -= dt;
  const rate = ((TIDE.high - TIDE.low) / TIDE.turn) * dt;
  if (w.mode === 'coming') {
    w.y = Math.min(TIDE.high, w.y + rate);
    if (w.y >= TIDE.high) { w.mode = 'in'; w.t = TIDE.stays; }
  } else if (w.mode === 'going') {
    w.y = Math.max(TIDE.low, w.y - rate * 1.6);
    if (w.y <= TIDE.low) { w.mode = 'out'; w.t = worm ? TIDE.dry : TIDE.out * sim.rng.range(0.85, 1.15); }
  } else if (w.t > 0) return;
  else if (w.mode === 'out') comeIn(sim);
  // While the worm is about, only you can send it out.
  else if (!worm) goOut(sim);
}

export function comeIn(sim: Sim): void {
  if (sim.tide.mode === 'in' || sim.tide.mode === 'coming') return;
  sim.tide.mode = 'coming';
  sim.events.push({ t: 'tidein' });
}
export function goOut(sim: Sim): void {
  if (sim.tide.mode === 'out' || sim.tide.mode === 'going') return;
  sim.tide.mode = 'going';
  sim.events.push({ t: 'tideout' });
}
