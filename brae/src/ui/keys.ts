/** Which key does what. Each job has one key of the player's choosing, plus a spare or two that work until they are given another job. */
import { say } from './say.ts';

export type Job = 'up' | 'left' | 'down' | 'right' | 'leap' | 'pause';
/** The key's place on the board, and what is printed on it. */
export type Keys = Record<Job, readonly [code: string, label: string]>;

export const JOBS: Record<Job, string> = { up: 'Up', left: 'Left', down: 'Down', right: 'Right', leap: 'Leap', pause: 'Pause' };
export const KEYS: Keys = { up: ['KeyW', 'W'], left: ['KeyA', 'A'], down: ['KeyS', 'S'], right: ['KeyD', 'D'], leap: ['Space', 'Space'], pause: ['KeyP', 'P'] };
const SPARE: Record<string, Job> = {
  ArrowUp: 'up', ArrowLeft: 'left', ArrowDown: 'down', ArrowRight: 'right', ShiftLeft: 'leap', ShiftRight: 'leap', Escape: 'pause',
};
/** These have to go on working the menus, or the browser: Control and W together would shut the game. */
const KEEP = new Set([
  'Escape', 'Tab', 'Enter', 'NumpadEnter', 'MetaLeft', 'MetaRight', 'ContextMenu', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight',
  ...[1, 2, 3].flatMap((n) => [`Digit${n}`, `Numpad${n}`]), ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`),
]);

export const jobsOf = (keys: Keys): Record<string, Job> => ({
  ...SPARE,
  ...Object.fromEntries((Object.keys(JOBS) as Job[]).map((j) => [keys[j][0], j])),
});

/** Two at the one keyboard: his keys are his, and his pal has the arrows, or WASD if the arrows are taken. */
export function pairOf(keys: Keys): { mine: Record<string, Job>; pals: Record<string, Job>; mineSay: string; palsSay: string } {
  const mine: Record<string, Job> = Object.fromEntries((Object.keys(JOBS) as Job[]).map((j) => [keys[j][0], j]));
  const arrows = { move: { ArrowUp: 'up', ArrowLeft: 'left', ArrowDown: 'down', ArrowRight: 'right' }, leap: ['Enter', 'ShiftRight'], tell: say('Arrow keys to run, Enter to leap') };
  const letters = { move: { KeyW: 'up', KeyA: 'left', KeyS: 'down', KeyD: 'right' }, leap: ['ShiftLeft', 'KeyQ'], tell: say('WASD to run, left Shift to leap') };
  const free = (s: typeof arrows | typeof letters): boolean => Object.keys(s.move).every((k) => !mine[k]);
  const set = free(arrows) || !free(letters) ? arrows : letters;
  const pals: Record<string, Job> = { ...(set.move as Record<string, Job>), ...Object.fromEntries(set.leap.map((k) => [k, 'leap' as const])) };
  for (const k of Object.keys(mine)) delete pals[k];
  if (set === arrows) mine.ShiftLeft ??= 'leap';
  mine.Escape = 'pause';
  const four = [keys.up, keys.left, keys.down, keys.right].map(([, l]) => l);
  return { mine, pals, mineSay: say('{keys} to run, {leap} to leap', { keys: four.join(four.every((l) => l.length === 1) ? '' : ', '), leap: keys.leap[1] }), palsSay: set.tell };
}

/** Gives a job a new key. If another job had it, the two swap. Null if the key can't be used. */
export function rebind(keys: Keys, job: Job, code: string, key: string): Keys | null {
  if (!code || KEEP.has(code)) return null;
  const label = code === 'Space' ? 'Space' : key.length === 1 ? key.toUpperCase() : code.replace(/^(Arrow|Key|Digit)/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
  const had = (Object.keys(JOBS) as Job[]).find((j) => keys[j][0] === code);
  return { ...keys, ...(had ? { [had]: keys[job] } : {}), [job]: [code, label] };
}

/** Whatever was saved, make it whole. */
export function mend(saved: unknown): Keys {
  const got = (saved ?? {}) as Partial<Record<Job, unknown>>;
  const out = { ...KEYS };
  for (const j of Object.keys(JOBS) as Job[]) {
    const v = got[j];
    if (Array.isArray(v) && typeof v[0] === 'string' && typeof v[1] === 'string' && !KEEP.has(v[0])) out[j] = [v[0], v[1]];
  }
  return new Set(Object.values(out).map(([c]) => c)).size === Object.keys(JOBS).length ? out : KEYS;
}

/** How to say it: "WASD or the arrow keys". Only if the arrows haven't been given something else to do. */
export const moveKeys = (k: Keys): string => {
  const four = [k.up, k.left, k.down, k.right].map(([, l]) => l);
  const jobs = jobsOf(k);
  const arrows = (['up', 'left', 'down', 'right'] as const).every((j) => jobs[`Arrow${j[0]!.toUpperCase()}${j.slice(1)}`] === j);
  const keys = four.join(four.every((l) => l.length === 1) ? '' : ', ');
  return arrows ? say('{keys} or the arrow keys', { keys }) : keys;
};
