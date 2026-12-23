import { describe, expect, it } from 'vitest';
import { addBonusGrowth, bonusGrowth, coerceBonusGrowth, type PlayerBonuses } from './playerBonuses';

const start: PlayerBonuses = {
  speed: 5, maxHp: 10, pickupRadius: 0, damage: 1, aoe: 1, attackSpeed: 1, critChance: 0,
  critDamage: 2, armor: 0, hpRegen: 0, xp: 1, lifesteal: 0, projectileSpeed: 1,
  knockback: 1, bossHeal: 0, luck: 0, driftLeft: 0.5, cooldownLeft: 1,
};

describe('playerBonuses', () => {
  it('puts what the run added back on top of the start stats', () => {
    const now = { ...start, maxHp: 50, damage: 1.5, driftLeft: 0.25, cooldownLeft: 0.8 };
    const growth = bonusGrowth(start, now);
    expect(addBonusGrowth(start, growth)).toEqual(now);
    // The start can change between visits: the player can buy an upgrade.
    const better = addBonusGrowth({ ...start, maxHp: 30, cooldownLeft: 0.9 }, growth);
    expect(better.maxHp).toBe(70);
    expect(better.cooldownLeft).toBeCloseTo(0.72);
  });

  it('reads damaged numbers as "no change"', () => {
    const none = bonusGrowth(start, start);
    expect(coerceBonusGrowth({ maxHp: 'x', damage: null, driftLeft: -1, armor: 3 })).toEqual({ ...none, armor: 3 });
    expect(coerceBonusGrowth(null)).toBeUndefined();
    expect(coerceBonusGrowth(7)).toBeUndefined();
  });
});
