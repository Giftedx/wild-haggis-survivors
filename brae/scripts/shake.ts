/**
 * Plays runs nobody sane would play, and stops at the first number that makes no sense.
 * `npm run shake -- 60` for 60 seconds of it, on every core but one.
 */
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { rough } from '../src/sim/rough.ts';

const secs = Number(process.argv[2] ?? 30);
if (process.argv[3] === undefined) {
  const hands = Math.max(1, availableParallelism() - 1);
  let runs = 0;
  let bad = 0;
  await Promise.all(Array.from({ length: hands }, (_, i) => new Promise<void>((ok) => {
    const p = fork(fileURLToPath(import.meta.url), [String(secs), String(i)]);
    p.on('message', (m: { runs: number; wrong: string[] }) => { runs += m.runs; for (const w of m.wrong) { bad++; console.log(`FAIL ${w}`); } });
    p.on('exit', (code) => { if (code) { bad++; console.log(`FAIL one of them fell over (${code})`); } ok(); });
  })));
  console.log(`${bad ? 'FAIL' : 'ok  '} ${runs} rough runs, ${bad} gone wrong`);
  process.exit(bad ? 1 : 0);
}
const until = performance.now() + secs * 1000;
const wrong: string[] = [];
let runs = 0;
for (let seed = 1 + Number(process.argv[3]) * 1e6; performance.now() < until && wrong.length < 5; seed++, runs++) {
  const w = rough(seed);
  if (w) wrong.push(`seed ${seed}: ${w}`);
}
process.send!({ runs, wrong });
