/** Every number worth tuning lives here. `npm run balance` plays hundreds of runs against it. */

export const TICK = 1 / 60;
export const BOSS_AT = 240;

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

export type EnemyKind = 'tourist' | 'guide' | 'midge' | 'hunter' | 'coo';
export const ENEMY_KINDS: readonly EnemyKind[] = ['tourist', 'guide', 'midge', 'hunter', 'coo'];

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
};

export const BUS = {
  hp: 7500,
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

export type WeaponKey = 'thistle' | 'pipes' | 'caber' | 'whisky' | 'claymore';
export type PassiveKey = 'oatcakes' | 'boots' | 'shortleg' | 'dram' | 'sporran' | 'tweed' | 'kiltpin' | 'lungs';
export type CardKey = WeaponKey | PassiveKey;

export const WEAPON_SLOTS = 4;
export const WEAPON_MAX = 5;
export const PASSIVE_MAX = 3;

export interface CardDef {
  name: string;
  weapon: boolean;
  /** One line per level. The last weapon level changes what the weapon does. */
  levels: readonly string[];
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
  return Math.round(5 + level * 4.2 + level * level * 1.1);
}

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
