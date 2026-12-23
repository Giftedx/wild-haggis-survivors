import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { BARGAINS, BREEDS, CARDS, TWISTS } from '../sim/data.ts';
import { DEEDS } from '../sim/deeds.ts';
import { PLACES } from '../sim/terrain.ts';
import { JOBS } from './keys.ts';
import { say, speak } from './say.ts';
import { SCOTS } from './scots.ts';
import { BLAMED, BOSS, BOSS_SAYS, CHATTER, CHIEFS, FLYING, LOST, STAYED, WON } from './words.ts';

/** Lines that are the same in both, so they have no entry. Anything new that isn't here needs its Scots. */
const SAME = new Set([
  'left', '1 second', '{n} seconds', 'Level {n}', '{name}, level {n}', '{name}, made great', 'Then comes {name}', '{place}, on a dreich day', '{n} health',
  'New', 'Pause', 'Paused', 'Stride', 'Full tilt', 'Settings', 'Music', 'Picture', 'Automatic', 'Best', 'Fastest', 'Keys', 'Full screen', 'Leave full screen', 'Press a key', 'Up', 'Left',
  'Dreich day', 'Gran’s list', 'Gran’s list {n}/{of}', 'On Gran’s list: {deed}.', 'Press 1, 2 or 3, or click.', 'Swap these', 'End run', 'Cairns lit', 'Time', 'Full', 'Full, {n} times', 'Again', 'Title', 'Doon ye go', 'Lasted {time}',
  'Copy result', 'Copied', 'Link copied', 'Saved', 'Dare a pal', 'Dare them back', 'That dare’s broken', 'Try again',
  // Names, and lines that were Scots already
  'Common Haggis', 'Moor Runner', 'Iron Belly', 'Widdershins', 'Drookit Haggis', 'Ceilidh Haggis', "Gran's Knowe", 'Sheep Law', 'Auld Baldy', 'Ben Baltic', "Auld Wife's Lap", 'Meikle Drift', "Selkie's Knowe", 'Puffin Law', 'Ben Buckie',
  'Muckle Morag', 'McTavish See-It-All Tours', 'Bus due in', 'Stoor Worm in', 'Cailleach in', 'Gran', 'Walk On', 'Win on a dreich day',
  'Thistle Shot', 'Bagpipe Blast', 'Caber Toss', 'Cask Strength', "Gran's Oatcakes", 'Shorter Short Leg', 'Wee Dram', 'Roomy Sporran', 'Thick Tweed', 'Breezy Kilt', "Stag's Lungs",
  '15 less health.', 'A heavier log.', 'Heavier again.', 'Three bottles at a time.', 'A second blade.', 'She bites harder.', 'Faster again.', '12% less.',
  'Grand views. Terrible haggis.', 'Moo.', 'Moo?', 'MINE.', 'Chips?', 'HRRRNK.', 'HRRRRRRNK!', 'hrnk?',
]);
/** Up from somewhere else, and speaking English on purpose. See `words.ts`. */
const VISITORS = new Set(['tourist', 'guide', 'skier', 'jet']);

const data = [
  ...Object.values(CARDS).flatMap((c) => [c.name, ...c.levels, ...(c.great ? [c.great.name, c.great.line] : [])]),
  ...Object.values(BREEDS).flatMap((b) => [b.name, b.line]),
  ...Object.values(BARGAINS).flatMap((b) => [b.name, b.get, b.cost]),
  ...Object.values(TWISTS).flatMap((t) => [t.name, t.line]),
  ...DEEDS.flatMap((d) => [d.name, d.gives]),
  ...Object.values(PLACES).flatMap((p) => [p.name, p.line, ...p.hills.map((h) => h.name)]),
  ...Object.values(CHIEFS).flatMap((c) => [c.name, c.comes, c.goes]),
  ...Object.values(BOSS_SAYS).flatMap((b) => [b.comes, b.rages, b.soft]),
  ...Object.values(BOSS).flatMap((b) => [b.name, b.due, b.won, b.tip]),
  ...Object.entries(CHATTER).flatMap(([who, all]) => (VISITORS.has(who) ? [] : all)),
  ...Object.values(WON).flat(), ...LOST, ...STAYED, ...Object.values(BLAMED), ...Object.values(JOBS),
];
const visiting = [...FLYING, ...Object.entries(CHATTER).flatMap(([who, all]) => (VISITORS.has(who) ? all : []))];
/** Days and months come out of the browser. */
const dates = Array.from({ length: 12 }, (_, i) => new Date(2026, i, i + 1)).flatMap((d) => [d.toLocaleDateString('en-GB', { month: 'long' }), d.toLocaleDateString('en-GB', { weekday: 'long' })]);

const src = new URL('../', import.meta.url);
const code = ['main.ts', ...readdirSync(new URL('ui/', src)).filter((f) => f.endsWith('.ts') && !/^(say|scots)\.|\.test\./.test(f)).map((f) => `ui/${f}`)].map((f) => readFileSync(new URL(f, src), 'utf8')).join('\n');
/** Everything written as say('…') or say("…"). */
const said = [...code.matchAll(/(?<![.\w])say\((?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g)].map((m) => (m[1] ?? m[2])!.replace(/\\(.)/g, '$1'));

describe('the Scots', () => {
  it('has a line for everything anybody reads', () => {
    expect(said.length).toBeGreaterThan(200);
    expect([...new Set([...said, ...data])].filter((t) => !Object.hasOwn(SCOTS, t) && !SAME.has(t))).toEqual([]);
  });
  it('has nothing left over', () => {
    const used = new Set([...said, ...data, ...dates]);
    expect([...Object.keys(SCOTS), ...SAME].filter((t) => !used.has(t))).toEqual([]);
    expect(Object.entries(SCOTS).filter(([en, sco]) => en === sco || SAME.has(en))).toEqual([]);
    expect(visiting.filter((t) => Object.hasOwn(SCOTS, t))).toEqual([]);
  });
  it('has the same blanks to fill in', () => {
    const blanks = (t: string): string => (t.match(/\{\w*\}?|\}/g) ?? []).sort().join();
    expect(Object.entries(SCOTS).filter(([en, sco]) => blanks(en) !== blanks(sco))).toEqual([]);
  });
  it('fits where the English does', () => {
    expect(Object.entries(SCOTS).filter(([en, sco]) => sco.length > Math.max(en.length + 3, en.length * 1.15))).toEqual([]);
  });
  it('is only ever plain words, since some of it goes into the page as it is', () => {
    expect(Object.values(SCOTS).filter((t) => /[<>&"]/.test(t))).toEqual([]);
  });
  it('is given whole lines and never pieces glued together', () => {
    expect(code.match(/(?<![.\w])say\(\s*(?:`|[^)'"\n]*\?[^)\n]*'|'[^'\n]*'\s*\+)/g) ?? []).toEqual([]);
  });
});

describe('saying it', () => {
  const page = { documentElement: { lang: 'en' } };
  beforeAll(() => { vi.stubGlobal('document', page); });
  afterAll(async () => { await speak('en'); vi.unstubAllGlobals(); });

  it('fills in the blanks, and only the blanks', () => {
    expect(say('{name} is lit. {n} to go.', { name: 'Ben Tatty', n: 0 })).toBe('Ben Tatty is lit. 0 to go.');
    // A key can be called anything.
    expect(say('{keys} to run, {leap} to leap', { keys: '{leap}', leap: '$&' })).toBe('{leap} to run, $& to leap');
  });
  it('changes over and back, and says so on the page', async () => {
    await speak('sco');
    expect(say('{name} is lit. {n} to go.', { name: say('The Limpet'), n: 2 })).toBe('Tha Limpet is lit. 2 tae go.');
    expect(say('Nobody has written this one yet.')).toBe('Nobody has written this one yet.');
    expect(page.documentElement.lang).toBe('sco');
    await speak('en');
    expect(say('The Limpet')).toBe('The Limpet');
    expect(page.documentElement.lang).toBe('en');
  });
  it('goes with the last one asked for', async () => {
    await Promise.all([speak('sco'), speak('en')]);
    expect(say('The Limpet')).toBe('The Limpet');
  });
});
