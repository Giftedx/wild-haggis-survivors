/**
 * What a run has added to the player's stats, as plain numbers.
 *
 * A saved run stores the difference between the stats at the start of the
 * run and the stats now. That covers every source: stat cards, echoes,
 * passives, cairns, standing stones, the Clootie tree. No Phaser here.
 */

/** Bonuses that add up. */
const ADDED = [
  'speed', 'maxHp', 'pickupRadius', 'damage', 'aoe', 'attackSpeed', 'critChance',
  'critDamage', 'armor', 'hpRegen', 'xp', 'lifesteal', 'projectileSpeed',
  'knockback', 'bossHeal', 'luck',
] as const;

/** Fractions left after stacked reductions. These multiply. */
const MULTIPLIED = ['driftLeft', 'cooldownLeft'] as const;

export type PlayerBonusKey = (typeof ADDED)[number] | (typeof MULTIPLIED)[number];
export type PlayerBonuses = Record<PlayerBonusKey, number>;

const isMultiplied = (key: string): boolean => (MULTIPLIED as readonly string[]).includes(key);
const ALL: readonly PlayerBonusKey[] = [...ADDED, ...MULTIPLIED];

/** The change from `start` to `now`. */
export function bonusGrowth(start: PlayerBonuses, now: PlayerBonuses): PlayerBonuses {
  const out = {} as PlayerBonuses;
  for (const key of ALL) {
    out[key] = isMultiplied(key)
      ? (start[key] === 0 ? 1 : now[key] / start[key])
      : now[key] - start[key];
  }
  return out;
}

/** Put a saved change on top of `start`. */
export function addBonusGrowth(start: PlayerBonuses, growth: PlayerBonuses): PlayerBonuses {
  const out = {} as PlayerBonuses;
  for (const key of ALL) {
    out[key] = isMultiplied(key) ? start[key] * growth[key] : start[key] + growth[key];
  }
  return out;
}

/** Read a saved change. A missing or damaged number means "no change". */
export function coerceBonusGrowth(raw: unknown): PlayerBonuses | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const o = raw as Record<string, unknown>;
  const out = {} as PlayerBonuses;
  for (const key of ALL) {
    const v = o[key];
    const valid = typeof v === 'number' && Number.isFinite(v) && (!isMultiplied(key) || v >= 0);
    out[key] = valid ? v : (isMultiplied(key) ? 1 : 0);
  }
  return out;
}
