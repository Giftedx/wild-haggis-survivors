/** Gran's list: things worth doing, and what each one gets you. */
import type { BreedId, CardKey } from './data.ts';
import type { Sim } from './sim.ts';
import type { PlaceId } from './terrain.ts';

export type DeedId = 'cairn' | 'six' | 'tilt' | 'roll' | 'bus' | 'cailleach' | 'dreich' | 'great' | 'stones';
export interface Deed {
  id: DeedId;
  name: string;
  gives: string;
  card?: CardKey;
  breed?: BreedId;
  place?: PlaceId;
  /** How far along a run is, 0 to 1. */
  done: (sim: Sim) => number;
}

const part = (n: number, of: number): number => Math.min(1, n / of);
const won = (sim: Sim): boolean => sim.over === 'won';

export const DEEDS: readonly Deed[] = [
  { id: 'cairn', name: 'Light three cairns in one run', gives: 'Shinty Ball joins the cards', card: 'shinty', done: (s) => part(s.stats.best, 3) },
  { id: 'six', name: 'Have all six cairns lit at once', gives: 'Jess the Collie joins the cards', card: 'collie', done: (s) => part(s.stats.best, 6) },
  { id: 'tilt', name: 'Spend 90 seconds at full tilt in one run', gives: 'Moor Runner', breed: 'runner', done: (s) => part(s.stats.tilt, 90) },
  { id: 'roll', name: 'Flatten 25 folk by tumbling into them in one run', gives: 'Iron Belly', breed: 'belly', done: (s) => part(s.stats.tumbled, 25) },
  { id: 'great', name: 'Make a weapon great', gives: 'Swap the cards for new ones, once a run', done: (s) => part(s.stats.greats, 1) },
  { id: 'stones', name: 'Strike a bargain at the standing stones', gives: 'A piece in your pocket for when you’re nearly done for', done: (s) => part(s.stats.bargains, 1) },
  { id: 'bus', name: 'See off the tour bus', gives: 'The Cauld Corrie, and Widdershins', place: 'corrie', breed: 'widdershins', done: (s) => +(won(s) && s.place.boss === 'bus') },
  { id: 'cailleach', name: 'Send the Cailleach home', gives: 'Dreich days: more folk, and hardier', done: (s) => +(won(s) && s.place.boss === 'cailleach') },
  { id: 'dreich', name: 'Win on a dreich day', gives: 'A golden toorie for every bonnet', done: (s) => +(won(s) && s.dreich) },
];

/** What a player with these deeds behind them can use. */
export function unlocked(done: readonly DeedId[]): { cards: CardKey[]; breeds: BreedId[]; places: PlaceId[]; dreich: boolean; gold: boolean; locked: CardKey[]; swaps: number; piece: boolean } {
  const got = DEEDS.filter((d) => done.includes(d.id));
  const breeds: BreedId[] = ['classic', ...got.flatMap((d) => d.breed ?? [])];
  const cards = got.flatMap((d) => d.card ?? []);
  return {
    cards, breeds, places: ['brae', ...got.flatMap((d) => d.place ?? [])], dreich: done.includes('cailleach'), gold: done.includes('dreich'), swaps: done.includes('great') ? 1 : 0, piece: done.includes('stones'),
    locked: DEEDS.flatMap((d) => (d.card && !cards.includes(d.card) ? [d.card] : [])),
  };
}
export function deedFor(what: BreedId | PlaceId): Deed | undefined {
  return DEEDS.find((d) => d.breed === what || d.place === what);
}
