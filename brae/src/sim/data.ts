/** Every number worth tuning lives here. `npm run balance` plays hundreds of runs against it. */

export const TICK = 1 / 60;
export const BOSS_AT = 240;

/** Two on the one moor. */
export const PAIR = {
  /** More health between them than one has, but not twice as much. */
  hp: 40,
  /** More folk come to look at two, and it takes more to shift them. */
  folk: 1.6, tough: 1.35,
  /** And whoever is on their way has heard about them. */
  boss: 2.3,
  /** Twice the fires to thaw her with, so she freezes over again sooner. */
  thaw: 0.6,
  /** As far apart as one screen can hold, and how much further a step up it looks than a step across. */
  far: 38, deep: 1.25,
  /** Closer than this and nobody has to come from any further away. */
  near: 14,
  /** They don't have to have covered quite every last bit of the hill. */
  slack: 0.5,
} as const;
export const HAGGIS = {
  hp: 100,
  radius: 0.75,
  speed: 7.4,
  /** Extra speed at full stride. */
  strideSpeed: 0.8,
  strideGain: 0.4,
  strideFade: 0.085,
  /** Seconds of wrong-way running before the legs go. */
  wobbleTime: 0.8,
  tumbleTime: 0.85,
  tumbleSpeed: 15.5,
  tumbleDamage: 26,
  dizzyTime: 0.4,
  /** On the flat, uneven legs pull every heading sunwise by this many radians. */
  drift: 0.13,
  leapCooldown: 2.1,
  leapUp: 8.6,
  gravity: 23,
  pickup: 4.2,
  /** Stride at which running into folk hurts them instead of you. */
  ramAt: 0.86,
  ramDamage: 34,
  hurtGrace: 0.7,
} as const;

export type EnemyKind = 'tourist' | 'guide' | 'midge' | 'hunter' | 'coo' | 'walker' | 'crow' | 'skier' | 'snowman' | 'snowball' | 'bather' | 'gull' | 'jet' | 'partan';
export const ENEMY_KINDS: readonly EnemyKind[] = ['tourist', 'guide', 'midge', 'hunter', 'coo', 'walker', 'crow', 'skier', 'snowman', 'snowball', 'bather', 'gull', 'jet', 'partan'];

export interface EnemyDef {
  hp: number;
  speed: number;
  damage: number;
  radius: number;
  oats: number;
  /** 0 = flies about when hit, 1 = immovable. */
  heft: number;
  flies: boolean;
}

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  tourist: { hp: 10, speed: 3.7, damage: 8, radius: 0.6, oats: 1, heft: 0, flies: false },
  guide: { hp: 70, speed: 3.5, damage: 11, radius: 0.65, oats: 7, heft: 0.4, flies: false },
  midge: { hp: 5, speed: 6.1, damage: 4, radius: 0.45, oats: 1, heft: 0, flies: true },
  hunter: { hp: 30, speed: 3.5, damage: 12, radius: 0.6, oats: 3, heft: 0.2, flies: false },
  coo: { hp: 150, speed: 2.9, damage: 20, radius: 1.35, oats: 9, heft: 0.75, flies: false },
  walker: { hp: 13, speed: 3.8, damage: 8, radius: 0.6, oats: 1, heft: 0.05, flies: false },
  crow: { hp: 7, speed: 6.4, damage: 7, radius: 0.5, oats: 1, heft: 0, flies: true },
  skier: { hp: 20, speed: 6, damage: 11, radius: 0.65, oats: 3, heft: 0.15, flies: false },
  snowman: { hp: 170, speed: 2.4, damage: 17, radius: 1.15, oats: 6, heft: 0.8, flies: false },
  snowball: { hp: 14, speed: 5, damage: 9, radius: 0.7, oats: 1, heft: 0.1, flies: false },
  bather: { hp: 16, speed: 3.9, damage: 10, radius: 0.62, oats: 1, heft: 0, flies: false },
  gull: { hp: 8, speed: 6.6, damage: 8, radius: 0.5, oats: 1, heft: 0, flies: true },
  jet: { hp: 26, speed: 6, damage: 12, radius: 0.85, oats: 3, heft: 0.2, flies: false },
  partan: { hp: 145, speed: 3.1, damage: 18, radius: 1.3, oats: 8, heft: 0.8, flies: false },
};

export const BUS = {
  hp: 9000,
  halfLength: 4.6,
  halfWidth: 1.6,
  damage: 26,
  chargeSpeed: 25,
  cruiseSpeed: 9.5,
  aimTime: 1.15,
  chargeTime: 2.1,
  beachedTime: 3.6,
  /** Uphill grade that stops a coach dead. */
  beachGrade: 0.3,
  beachedDamage: 2,
} as const;

/** The auld woman of winter. Not a villain. She just thinks it should be winter. */
export const CAILLEACH = {
  hp: 4100,
  radius: 1.7,
  damage: 20,
  speed: 4.4,
  /** Seconds to put a cairn out once she reaches it. */
  snuffTime: 2.6,
  slamTime: 0.95,
  ringSpeed: 12.5,
  ringMax: 17,
  ringDamage: 17,
  hailTime: 1.05,
  hailRadius: 2.1,
  hailDamage: 15,
  /** Frozen through, she hardly feels a thing. A cairn's blast thaws her. */
  frozenDamage: 0.5,
  thawedDamage: 1.7,
  thawTime: 5.5,
  kneelTime: 3.2,
} as const;

/** From Orkney, and as long as the pier. It is no use at all on dry land. */
export const WORM = {
  hp: 9000,
  /** The head, then each of the humps behind it. */
  head: 1.7,
  hump: 1.15,
  humps: 12,
  gap: 1.75,
  damage: 18,
  swim: 10,
  lunge: 24,
  aimTime: 1.0,
  lungeTime: 1.25,
  /** In the water most things slide off it. */
  wetDamage: 0.5,
  dryDamage: 1.8,
} as const;

/**
 * The tide. It comes in by itself, and going once round a hill sends it back out.
 * `low` and `high` are where the water stands. The rest are seconds.
 */
export const TIDE = { low: -0.75, high: 0.72, first: 30, out: 27, dry: 8.5, turn: 3.2, stays: 24 } as const;

export const WIND = { first: 26, every: 19, warn: 1.7, blow: 4.2, force: 5.4 } as const;

export type WeaponKey = 'thistle' | 'pipes' | 'caber' | 'whisky' | 'claymore' | 'shinty' | 'collie';
export type PassiveKey = 'oatcakes' | 'boots' | 'shortleg' | 'dram' | 'sporran' | 'tweed' | 'kiltpin' | 'lungs';
export type CardKey = WeaponKey | PassiveKey;

export const WEAPON_SLOTS = 4;
export const WEAPON_MAX = 5;
export const PASSIVE_MAX = 3;
/** One past the top. A weapon gets here with the right thing in the other pocket. */
export const GREAT = WEAPON_MAX + 1;

export interface CardDef {
  name: string;
  weapon: boolean;
  /** One line per level. The last weapon level changes what the weapon does. */
  levels: readonly string[];
  /** What it turns into at full strength, and what you have to be carrying. */
  great?: { name: string; with: PassiveKey; line: string };
}

export const CARDS: Record<CardKey, CardDef> = {
  thistle: {
    name: 'Thistle Shot',
    weapon: true,
    levels: [
      'Jaggy darts at whoever is nearest.',
      'One more dart.',
      'Darts hit half again as hard.',
      'Two more darts.',
      'Darts burst into more darts when they land.',
    ],
    great: { name: 'Thistledown', with: 'kiltpin', line: 'The darts turn and go after folk.' },
  },
  pipes: {
    name: 'Bagpipe Blast',
    weapon: true,
    levels: [
      'A skirl that shoves the crowd back.',
      'Louder. It reaches further.',
      'Plays more often.',
      'Louder still, and it hurts.',
      'Three blasts to every breath.',
    ],
    great: { name: 'The Great Pibroch', with: 'lungs', line: 'Every time you land, the whole hill hears it.' },
  },
  caber: {
    name: 'Caber Toss',
    weapon: true,
    levels: [
      'A log, end over end, through everybody. Faster downhill.',
      'A heavier log.',
      'You throw more often.',
      'Heavier again.',
      'Two cabers, and they roll for ages.',
    ],
    great: { name: 'The Whole Tree', with: 'boots', line: 'You stop bothering with the sawing.' },
  },
  whisky: {
    name: 'Flaming Dram',
    weapon: true,
    levels: [
      'A burning bottle. The fire runs downhill.',
      'A bigger pool of fire.',
      'You lob more often.',
      'It burns hotter.',
      'Three bottles at a time.',
    ],
    great: { name: 'Cask Strength', with: 'dram', line: 'At full tilt, the ground burns behind you.' },
  },
  claymore: {
    name: 'Birling Claymore',
    weapon: true,
    levels: [
      'A blade that circles you. Faster the faster you go.',
      'A longer reach.',
      'A second blade.',
      'Sharper.',
      'Three blades, and a wide, wide swing.',
    ],
    great: { name: 'The Big Birl', with: 'shortleg', line: 'Longer, deeper cuts at full tilt.' },
  },
  shinty: {
    name: 'Shinty Ball',
    weapon: true,
    levels: [
      'Skelp a ball that bounces from head to head.',
      'It bounces twice more.',
      'You skelp them more often.',
      'It hits harder and bounces again.',
      'Two balls at once, and they hardly ever stop.',
    ],
    great: { name: 'The Whole Team', with: 'sporran', line: 'Two balls, and one more for every cairn you have lit.' },
  },
  collie: {
    name: 'Jess the Collie',
    weapon: true,
    levels: [
      'A good dog. She nips whoever gets close.',
      'She bites harder.',
      'She brings her brother.',
      'Faster paws, sharper teeth.',
      'Three dogs, and a bark that clears a space.',
    ],
    great: { name: 'The Whole Pack', with: 'oatcakes', line: 'Five dogs, well fed. They bring you oats.' },
  },
  oatcakes: { name: "Gran's Oatcakes", weapon: false, levels: ['+25 health, and a good feed.', '+25 more health.', '+25 more health.'] },
  boots: { name: 'Tackety Boots', weapon: false, levels: ['You can run the wrong way for longer.', 'Longer still.', 'Tumbles hit twice as hard.'] },
  shortleg: { name: 'Shorter Short Leg', weapon: false, levels: ['Stride builds a third faster.', 'Faster again.', 'And you run faster at full tilt.'] },
  dram: { name: 'Wee Dram', weapon: false, levels: ['Everything hits 18% harder.', '18% more.', '18% more.'] },
  sporran: { name: 'Roomy Sporran', weapon: false, levels: ['Oats come from further off.', 'Further still.', 'And they are worth a fifth more.'] },
  tweed: { name: 'Thick Tweed', weapon: false, levels: ['You take 12% less harm.', '12% less.', '12% less.'] },
  kiltpin: { name: 'Breezy Kilt', weapon: false, levels: ['Weapons are ready 10% sooner.', '10% sooner.', '10% sooner.'] },
  lungs: { name: "Stag's Lungs", weapon: false, levels: ['Leap more often, land harder.', 'More often, harder.', 'More often, harder.'] },
};
export const CARD_KEYS = Object.keys(CARDS) as CardKey[];

/** Oats needed to go from `level` to the next. */
export function oatsFor(level: number): number {
  // The first card comes soon, so you find out what the oats are for.
  if (level === 1) return 6;
  return Math.round(5 + level * 4.2 + level * level * 1.3);
}

/** They hang back till he has been round his first hill, though not for ever: `t` counts for no more than `calm` in the meantime. */
export const MERCY = { calm: 24, until: 75, midges: 64 } as const;
/** Folk arriving per second, `t` seconds in. */
export function arrivals(t: number): number {
  return 0.8 + t * 0.02 + t * t * 0.00042;
}
export function toughness(t: number): number {
  return 1 + (t / 60) * 0.24;
}
/** The first minute forgives a lot, while you find your feet. */
export function sting(t: number): number {
  return Math.min(1, 0.55 + t / 150) + Math.max(0, t - 90) / 500;
}
export const CROWD_MAX = 300;

export type BreedId = 'classic' | 'runner' | 'belly' | 'widdershins' | 'drookit' | 'ceilidh';
export interface Breed {
  id: BreedId;
  name: string;
  /** One line for the title screen. */
  line: string;
  hp: number;
  speed: number;
  /** +1: short legs on the right, runs sunwise. -1: the other way about. */
  side: 1 | -1;
  gain: number;
  fade: number;
  ramAt: number;
  tumble: number;
  weapon: WeaponKey;
  /** Leaps before he has to touch the ground. */
  leaps: number;
  /** Water is no bother. */
  webbed: boolean;
  /** How many times as long he has to get to the next hill of a reel. */
  reel: number;
}
export const BREEDS: Record<BreedId, Breed> = {
  classic: {
    id: 'classic', name: 'Common Haggis', line: 'Good at everything, best at stew. Avoids stew.',
    hp: 100, speed: 1, side: 1, gain: 1, fade: 1, ramAt: 0.86, tumble: 1, weapon: 'thistle', leaps: 1, webbed: false, reel: 1,
  },
  runner: {
    id: 'runner', name: 'Moor Runner', line: 'All legs. Keeps its stride on the flat, but one good dunt and it’s over.',
    hp: 70, speed: 1.1, side: 1, gain: 1.15, fade: 0.35, ramAt: 0.86, tumble: 1, weapon: 'claymore', leaps: 1, webbed: false, reel: 1,
  },
  belly: {
    id: 'belly', name: 'Iron Belly', line: 'Slow to start and hard to stop. Does its best work rolling downhill.',
    hp: 150, speed: 0.9, side: 1, gain: 0.85, fade: 1, ramAt: 0.7, tumble: 2.6, weapon: 'caber', leaps: 1, webbed: false, reel: 1,
  },
  widdershins: {
    id: 'widdershins', name: 'Widdershins', line: 'Short legs on the left. Everything goes the ither wey.',
    hp: 100, speed: 1.03, side: -1, gain: 1.1, fade: 0.9, ramAt: 0.84, tumble: 1.2, weapon: 'shinty', leaps: 1, webbed: false, reel: 1,
  },
  drookit: {
    id: 'drookit', name: 'Drookit Haggis', line: 'Webbed feet and a fishy smell. Water’s no bother, and it can leap again off thin air.',
    hp: 90, speed: 1, side: 1, gain: 1, fade: 0.8, ramAt: 0.86, tumble: 1, weapon: 'pipes', leaps: 2, webbed: true, reel: 1,
  },
  ceilidh: {
    id: 'ceilidh', name: 'Ceilidh Haggis', line: 'First up and last to sit down. It has all the time in the world between hills, but it bruises like a peach.',
    hp: 80, speed: 1.05, side: 1, gain: 1.1, fade: 0.8, ramAt: 0.86, tumble: 1, weapon: 'whisky', leaps: 1, webbed: false, reel: 1.7,
  },
};
export const BREED_IDS = Object.keys(BREEDS) as BreedId[];

/** A dreich day: more folk, and hardier. */
export const DREICH = { arrivals: 1.15, toughness: 1.2, sting: 1.15, boss: 1.2 } as const;

/** Gran leaves a pie out. The first is ready at `first` seconds, and another `every` so often after you eat one. */
export const PIE = { first: 45, every: 70, heals: 0.45, reach: 8, broom: 13 } as const;

/** Every fire burning makes him this much stronger. */
export const FIRE_MIGHT = 0.07;
/** Health and Safety: now and then a guide goes to put one of your fires out. */
export const WARDEN = { first: 88, every: 52, from: 25, douse: 4, reach: 2.6, friends: 5 } as const;

/** Go once round the standing stones and they make you an offer. Once a run. */
export const STONES = { inner: 4, outer: 13, path: 9.2 } as const;
export type BargainKey = 'stone' | 'fey' | 'wind' | 'hunt' | 'leave';
export const BARGAINS: Record<BargainKey, { name: string; get: string; cost: string }> = {
  stone: { name: 'A Heart of Stone', get: '60 more health, and you’re mended.', cost: 'You run a bit slower.' },
  fey: { name: 'Fey Blood', get: 'You hit 50% harder.', cost: 'They hit you 25% harder.' },
  wind: { name: 'Legs Like the Wind', get: 'Stride comes faster and hardly fades.', cost: '15 less health.' },
  hunt: { name: 'The Wild Hunt', get: 'Oats are worth half again, for good.', cost: 'Twice the folk for a minute.' },
  leave: { name: 'Walk On', get: 'Nothing gained.', cost: 'Nothing owed.' },
};
export const HUNT_TIME = 60;

/** The big one, half way through. See it off and you get a card for nothing. */
export const CHIEF = { at: 150, later: 35, hp: 6, size: 1.75 } as const;
export type ChiefKind = 'coo' | 'snowman' | 'partan';

/** Staying out after you have won: how long till the next one turns up, and how much worse it all is for each you have beaten. `worst` and `wrath` are the most a crowd's and a boss's blows can grow. */
export const LATE = { every: 100, worse: 0.75, tough: 0.8, sting: 0.7, worst: 3, wrath: 2.2 } as const;

/**
 * The reel: once round one hill, then straight on to another. Each hill counts once, and all six is a full reel.
 * He has `time` seconds to get his feet on a new hill, and one more for every `pace` metres to the nearest. Each one adds `more` to the blast and `wide` metres to its reach.
 * `blast` is what every cairn does together at the end of a full one, and `heals` is what it does for him.
 */
export const REEL = { time: 4.5, pace: 6, more: 0.2, wide: 1.2, blast: 55, heals: 30 } as const;

/** Bowl over this many in one go and folk will talk. */
export const STREAK = 12;

/** The piece in your pocket: eaten the first time you are nearly done for. */
export const PIECE = { at: 0.25, heals: 35 } as const;

/** What is odd about today. Only today's run has one. */
export type TwistKey = 'midges' | 'coos' | 'gale' | 'harvest' | 'loaded';
export const TWISTS: Record<TwistKey, { name: string; line: string }> = {
  midges: { name: 'Midge warning', line: 'They’re early, and they’ve brought everybody.' },
  coos: { name: 'Heavy going', line: 'Three times as many of the big ones.' },
  gale: { name: 'Gale warning', line: 'Gusts all day long, wherever you are.' },
  harvest: { name: 'Good harvest', line: 'Oats are worth a third more, and folk have heard.' },
  loaded: { name: 'Full pockets', line: 'You start with three weapons. Everybody else is hardier for it.' },
};
export const TWIST_KEYS = Object.keys(TWISTS) as TwistKey[];
