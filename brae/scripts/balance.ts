/**
 * Plays a stack of runs per bot and prints what happened.
 * `npm run balance -- 60` for 60 seeds each, `-- 60 corrie` for the other moor, `-- 60 corrie runner` for another haggis.
 * Add `dreich` anywhere for a hard day, and `pair` for two of them.
 * Bots run side by side, one process each.
 */
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BOTS, playRun } from '../src/sim/bots.ts';
import type { BreedId } from '../src/sim/data.ts';
import { Sim } from '../src/sim/sim.ts';
import type { PlaceId } from '../src/sim/terrain.ts';

const args = process.argv.slice(2).filter((a) => a !== 'dreich' && a !== 'pair');
const dreich = process.argv.includes('dreich');
const pair = process.argv.includes('pair');
const seeds = Number(args[0] ?? 24);
const pct = (n: number): string => `${Math.round(n * 100)}%`.padStart(5);
const mid = (v: number[]): number => [...v].sort((a, b) => a - b)[v.length >> 1]!;

const place = (args[1] ?? 'brae') as PlaceId;
const breed = (args[2] ?? 'classic') as BreedId;
const only = args[3];
if (!only) {
  console.log(`${seeds} runs each, ${breed} on ${place}${dreich ? ', dreich' : ''}${pair ? ', two of them' : ''}\n\nbot           won  met boss  median end  level  kills  laps  cairns  tumbles  biggest crowd`);
  const outs = await Promise.all(
    BOTS.map((b) => new Promise<string>((ok, no) => {
      execFile(process.execPath, [fileURLToPath(import.meta.url), String(seeds), place, breed, b, ...(dreich ? ['dreich'] : []), ...(pair ? ['pair'] : [])], (e, out) => (e ? no(e) : ok(out)));
    })),
  );
  process.stdout.write(outs.join(''));
}
for (const bot of BOTS.filter((b) => b === only)) {
  const runs = Array.from({ length: seeds }, (_, i) => {
    const sim = new Sim(1000 + i * 77, { place, breed, dreich, pair });
    playRun(sim, bot);
    return sim;
  });
  const avg = (f: (s: Sim) => number): number => runs.reduce((a, s) => a + f(s), 0) / runs.length;
  console.log(
    `${bot.padEnd(12)}${pct(avg((s) => +(s.over === 'won')))}    ${pct(avg((s) => +(s.boss !== null)))}  ${mid(runs.map((s) => s.time)).toFixed(0).padStart(9)}s` +
      `${avg((s) => s.level).toFixed(1).padStart(7)}${avg((s) => s.stats.kills).toFixed(0).padStart(7)}${avg((s) => s.stats.laps).toFixed(1).padStart(6)}` +
      `${avg((s) => s.stats.best).toFixed(1).padStart(8)}${avg((s) => s.stats.tumbles).toFixed(1).padStart(9)}${avg((s) => s.stats.crowd).toFixed(0).padStart(15)}${pair ? `  met ${avg((s) => s.stats.meets).toFixed(1)} times` : ''}`,
  );
  const total: Record<string, number> = {};
  for (const s of runs) for (const [k, v] of Object.entries(s.stats.damage)) total[k] = (total[k] ?? 0) + v;
  const sum = Object.values(total).reduce((a, b) => a + b, 0);
  console.log('   ' + Object.entries(total).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round((v / sum) * 100)}%`).join('  '));
}
