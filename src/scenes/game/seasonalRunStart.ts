import type { RunModifiers } from '../../core/RunModifiers';
import { getActiveSeasonalEventKey } from '../../systems/SeasonalEventManager';
import {
  applyFirstFootingToModifiers,
  rollFirstFootingGift,
} from '../../systems/firstFooting';
import { applyBeltaneBlessing } from '../../systems/beltaneBlessing';
import { applySamhainVeil } from '../../systems/samhainVeil';
import { applyStAndrewsBlessing } from '../../systems/standrewsBlessing';
import { applyBurnsNightBlessing } from '../../systems/burnsNightBlessing';
import { applyImbolcBlessing } from '../../systems/imbolcBlessing';
import { applyLammasBlessing } from '../../systems/lammasBlessing';
import { applyBrackenTurnBlessing } from '../../systems/brackenTurnBlessing';
import { applyBannockburnBlessing } from '../../systems/bannockburnBlessing';
import { applyGloriousTwelfthBlessing } from '../../systems/gloriousTwelfthBlessing';
import { applyTartanDayBlessing } from '../../systems/tartanDayBlessing';
import { applySimmerDimBlessing } from '../../systems/simmerDimBlessing';
import { applyUpHellyAaBlessing } from '../../systems/upHellyAaBlessing';
import { applyCullodenMemorial } from '../../systems/cullodenMemorial';
import { applyHighlandGamesBlessing } from '../../systems/highlandGamesBlessing';
import type { RNG } from '../../utils/rng';

const SEASONAL_TOAST_DELAY_MS = 1500;

export interface SeasonalRunStartToast {
  readonly key: string;
  readonly color: string;
  readonly delayMs: number;
}

export interface SeasonalRunStartPlan {
  readonly seasonalEventKey: string | null;
  readonly toast: SeasonalRunStartToast | null;
  readonly extraStartingHpHeal: number;
  readonly extraXpMultiplier: number;
  readonly extraCritChance: number;
  readonly extraLifesteal: number;
  readonly extraAoeMultiplier: number;
  readonly extraPickupRadius: number;
  readonly extraCritDamageMultiplier: number;
  readonly extraDamageMultiplier: number;
  /** Additive max-HP bonus applied via Player.addMaxHp. First used by highland_games. */
  readonly extraMaxHp: number;
}

export interface SeasonalRunStartDeps {
  readonly resumeRun: boolean;
  /** The event whose blessing the saved run started with, if any. */
  readonly resumedEventKey?: string;
  readonly disableSeasonalEvents: boolean;
  readonly now: Date;
  readonly runRng: RNG;
  readonly runModifiers: RunModifiers;
}

export interface SeasonalRunStartPostSpawnDeps {
  readonly heal: (amount: number) => void;
  readonly addXpMultiplier: (amount: number) => void;
  readonly addCritChance: (amount: number) => void;
  readonly addLifesteal: (amount: number) => void;
  readonly addAoeMultiplier: (amount: number) => void;
  readonly addPickupRadius: (amount: number) => void;
  readonly addCritDamageMultiplier: (amount: number) => void;
  readonly addDamageMultiplier: (amount: number) => void;
  readonly addMaxHp: (amount: number) => void;
  readonly showToastAfter: (delayMs: number, key: string, color: string) => void;
}

function toast(key: string, color: string): SeasonalRunStartToast {
  return { key, color, delayMs: SEASONAL_TOAST_DELAY_MS };
}

function inertPlan(seasonalEventKey: string | null = null): SeasonalRunStartPlan {
  return {
    seasonalEventKey,
    toast: null,
    extraStartingHpHeal: 0,
    extraXpMultiplier: 0,
    extraCritChance: 0,
    extraLifesteal: 0,
    extraAoeMultiplier: 0,
    extraPickupRadius: 0,
    extraCritDamageMultiplier: 0,
    extraDamageMultiplier: 0,
    extraMaxHp: 0,
  };
}

/**
 * Build a seasonal plan: an inert plan (all extras 0) with the event's toast
 * and only the stat fields the event actually sets spread over the top. A
 * branch names just its live field(s); every other extra defaults to 0, so
 * there are no hand-written `extra*: 0` lines to copy-paste wrong.
 */
function blessingPlan(
  seasonalEventKey: string,
  toastKey: string,
  color: string,
  extra: Partial<SeasonalRunStartPlan>,
): SeasonalRunStartPlan {
  return { ...inertPlan(seasonalEventKey), toast: toast(toastKey, color), ...extra };
}

/**
 * Builds the run-start seasonal plan and applies any run-modifier
 * deltas immediately, before systems cache the modifier bag.
 */
export function buildSeasonalRunStartPlan(deps: SeasonalRunStartDeps): SeasonalRunStartPlan {
  const plan = buildPlan(deps);
  // A resumed run keeps its blessing, without a second heal or welcome.
  return deps.resumeRun ? { ...plan, extraStartingHpHeal: 0, toast: null } : plan;
}

function buildPlan(deps: SeasonalRunStartDeps): SeasonalRunStartPlan {
  const seasonalEventKey = deps.resumeRun
    ? deps.resumedEventKey ?? null
    : getActiveSeasonalEventKey(deps.now, deps.disableSeasonalEvents);

  if (seasonalEventKey === null) return inertPlan();

  const firstFootingGift = rollFirstFootingGift(deps.runRng, seasonalEventKey);
  const firstFootingResult = applyFirstFootingToModifiers(
    firstFootingGift,
    deps.runModifiers,
  );
  if (firstFootingResult.gift) {
    return blessingPlan(seasonalEventKey, `ui.firstFooting.toast.${firstFootingResult.gift}`, '#f0d090', {
      extraStartingHpHeal: firstFootingResult.extraStartingHpHeal,
    });
  }

  const beltaneResult = applyBeltaneBlessing(seasonalEventKey, deps.runModifiers);
  if (beltaneResult.applied) {
    return blessingPlan(seasonalEventKey, 'ui.beltane.blessing_toast', '#f0a060', {
      extraStartingHpHeal: beltaneResult.extraStartingHpHeal,
    });
  }

  const samhainResult = applySamhainVeil(seasonalEventKey, deps.runModifiers);
  if (samhainResult.applied) {
    return blessingPlan(seasonalEventKey, 'ui.samhain.blessing_toast', '#a060c0', {
      extraStartingHpHeal: samhainResult.extraStartingHpHeal,
    });
  }

  const standrewsResult = applyStAndrewsBlessing(seasonalEventKey, deps.runModifiers);
  if (standrewsResult.applied) {
    return blessingPlan(seasonalEventKey, 'ui.standrews.blessing_toast', '#5a8acc', {
      extraStartingHpHeal: standrewsResult.extraStartingHpHeal,
    });
  }

  const burnsResult = applyBurnsNightBlessing(seasonalEventKey, deps.runModifiers);
  if (burnsResult.applied) {
    return blessingPlan(seasonalEventKey, 'ui.burnsNight.blessing_toast', '#c89060', {
      extraStartingHpHeal: burnsResult.extraStartingHpHeal,
    });
  }

  const imbolcResult = applyImbolcBlessing(seasonalEventKey, deps.runModifiers);
  if (imbolcResult.applied) {
    return blessingPlan(seasonalEventKey, 'ui.imbolc.blessing_toast', '#f5e7b8', {
      extraStartingHpHeal: imbolcResult.extraStartingHpHeal,
    });
  }

  const lammasResult = applyLammasBlessing(seasonalEventKey, deps.runModifiers);
  if (lammasResult.applied) {
    return blessingPlan(seasonalEventKey, 'ui.lammas.blessing_toast', '#d4a040', {
      extraStartingHpHeal: lammasResult.extraStartingHpHeal,
      extraXpMultiplier: lammasResult.extraXpMultiplier,
    });
  }

  const brackenResult = applyBrackenTurnBlessing(seasonalEventKey, deps.runModifiers);
  if (brackenResult.applied) {
    return blessingPlan(seasonalEventKey, 'ui.brackenTurn.blessing_toast', '#b87038', {
      extraStartingHpHeal: brackenResult.extraStartingHpHeal,
      extraCritChance: brackenResult.extraCritChance,
    });
  }

  const bannockburnResult = applyBannockburnBlessing(seasonalEventKey, deps.runModifiers);
  if (bannockburnResult.applied) {
    return blessingPlan(seasonalEventKey, 'ui.bannockburn.blessing_toast', '#a8c0d0', {
      extraStartingHpHeal: bannockburnResult.extraStartingHpHeal,
      extraLifesteal: bannockburnResult.extraLifesteal,
    });
  }

  const gloriousTwelfthResult = applyGloriousTwelfthBlessing(seasonalEventKey, deps.runModifiers);
  if (gloriousTwelfthResult.applied) {
    return blessingPlan(seasonalEventKey, 'ui.gloriousTwelfth.blessing_toast', '#9c8838', {
      extraStartingHpHeal: gloriousTwelfthResult.extraStartingHpHeal,
      extraAoeMultiplier: gloriousTwelfthResult.extraAoeMultiplier,
    });
  }

  const tartanDayResult = applyTartanDayBlessing(seasonalEventKey, deps.runModifiers);
  if (tartanDayResult.applied) {
    return blessingPlan(seasonalEventKey, 'ui.tartanDay.blessing_toast', '#b04050', {
      extraStartingHpHeal: tartanDayResult.extraStartingHpHeal,
      extraPickupRadius: tartanDayResult.extraPickupRadius,
    });
  }

  const simmerDimResult = applySimmerDimBlessing(seasonalEventKey, deps.runModifiers);
  if (simmerDimResult.applied) {
    return blessingPlan(seasonalEventKey, 'ui.simmerDim.blessing_toast', '#9080c0', {
      extraStartingHpHeal: simmerDimResult.extraStartingHpHeal,
      extraCritDamageMultiplier: simmerDimResult.extraCritDamageMultiplier,
    });
  }

  const upHellyAaResult = applyUpHellyAaBlessing(seasonalEventKey, deps.runModifiers);
  if (upHellyAaResult.applied) {
    return blessingPlan(seasonalEventKey, 'ui.upHellyAa.blessing_toast', '#e07840', {
      extraStartingHpHeal: upHellyAaResult.extraStartingHpHeal,
      extraDamageMultiplier: upHellyAaResult.extraDamageMultiplier,
    });
  }

  const cullodenResult = applyCullodenMemorial(seasonalEventKey, deps.runModifiers);
  if (cullodenResult.applied) {
    // Slate-grey toast — grave register, no buff, no fanfare.
    return blessingPlan(seasonalEventKey, 'ui.culloden.memorial_toast', '#708090', {});
  }

  const highlandGamesResult = applyHighlandGamesBlessing(seasonalEventKey, deps.runModifiers);
  if (highlandGamesResult.applied) {
    return blessingPlan(seasonalEventKey, 'ui.highlandGames.blessing_toast', '#d4a820', {
      extraStartingHpHeal: highlandGamesResult.extraStartingHpHeal,
      extraMaxHp: highlandGamesResult.extraMaxHp,
    });
  }

  return inertPlan(seasonalEventKey);
}

export function applySeasonalRunStartPostSpawn(
  plan: SeasonalRunStartPlan,
  deps: SeasonalRunStartPostSpawnDeps,
): void {
  if (plan.extraStartingHpHeal > 0) {
    deps.heal(plan.extraStartingHpHeal);
  }
  if (plan.extraXpMultiplier > 0) {
    deps.addXpMultiplier(plan.extraXpMultiplier);
  }
  if (plan.extraCritChance > 0) {
    deps.addCritChance(plan.extraCritChance);
  }
  if (plan.extraLifesteal > 0) {
    deps.addLifesteal(plan.extraLifesteal);
  }
  if (plan.extraAoeMultiplier > 0) {
    deps.addAoeMultiplier(plan.extraAoeMultiplier);
  }
  if (plan.extraPickupRadius > 0) {
    deps.addPickupRadius(plan.extraPickupRadius);
  }
  if (plan.extraCritDamageMultiplier > 0) {
    deps.addCritDamageMultiplier(plan.extraCritDamageMultiplier);
  }
  if (plan.extraDamageMultiplier > 0) {
    deps.addDamageMultiplier(plan.extraDamageMultiplier);
  }
  if (plan.extraMaxHp > 0) {
    deps.addMaxHp(plan.extraMaxHp);
  }
  if (plan.toast) {
    deps.showToastAfter(plan.toast.delayMs, plan.toast.key, plan.toast.color);
  }
}
