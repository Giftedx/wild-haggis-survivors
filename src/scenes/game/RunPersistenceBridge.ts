/**
 * RunPersistenceBridge — owns the active-run save/resume surface that
 * used to live on GameScene:
 *   - snapshot scene state into IRunState (collect)
 *   - write it through SaveManager (persist) — no-op during RUN_END
 *   - hydrate scene state back out of IRunState (applyResume)
 *   - install/remove the pagehide/beforeunload auto-save listeners
 *
 * Scene state mutation is routed through the hooks surface. All reads
 * use lazy getters so the bridge can be constructed before all systems
 * exist (matches the RunLifecycle / EnemyKillHandler / PlayerHitResolver
 * pattern in this package).
 */
import type { SaveManager, IRunState } from '../../core/SaveManager';
import type { Player } from '../../entities/Player';
import type { XPSystem } from '../../systems/XPSystem';
import type { WeaponSystem } from '../../systems/WeaponSystem';
import type { SpawnSystem } from '../../systems/SpawnSystem';
import type { JuiceSystem } from '../../systems/JuiceSystem';
import type { TimeManager } from '../../systems/TimeManager';
import type { RunStatsTracker } from '../../systems/RunStatsTracker';
import type { MoorMomentScheduler } from './MoorMomentScheduler';
import type { CairnStackingScheduler } from './CairnStackingScheduler';
import { applyPassiveEffect } from './passiveEffects';
import type { VariantDef } from '../../data/variants';
import type { RunScoreState } from './RunScoreState';
import type { RunActState } from './RunActState';
import type { RunModifiers } from '../../core/RunModifiers';
import type { PickerSlot, RouteDef, RouteKey } from '../../data/routes';
import {
  getRoute,
  KIRKYARD_SPAWN_RELEASE_MS,
  STAND_YER_GROUND_XP_RELEASE_MS,
} from '../../data/routes';
import { applyRouteModifierDeltas } from '../actIntermissionResolve';
import { emitSaveFailure } from '../../utils/saveFailure';
import { getNodeDef } from '../../data/nodeBanks';
import { buildNodeMapState } from '../../systems/NodeMapSystem';
import { restoreShrineBuffs } from '../../systems/shrineBuffRegistry';
import type { TempBuffBag } from '../../systems/TempBuffBag';
import { BALANCE } from '../../core/BalanceConfig';
import type { LandmarkKey } from './usedLandmarks';
import { addBonusGrowth, bonusGrowth, type PlayerBonuses } from '../../entities/playerBonuses';

/** The parts of a saved run that say how it was set up. */
export type RunSetupSnapshot = Pick<
  IRunState,
  'runSeed' | 'curseKey' | 'sporranPicks' | 'seasonalEventKey' | 'isDaily' | 'sharedRun'
>;

export interface RunPersistenceHooks {
  // Systems (reads)
  getPlayer(): Player;
  getXPSystem(): XPSystem;
  getWeaponSystem(): WeaponSystem;
  getSpawnSystem(): SpawnSystem;
  getJuice(): JuiceSystem;
  getTimeManager(): TimeManager;
  getRunStatsTracker(): RunStatsTracker;
  getMoorMoments(): MoorMomentScheduler;
  /**
   * Optional — absent on scenes that haven't wired cairn stacking. When
   * present, `collect()` includes the stack counter in the snapshot so
   * resumed runs keep the player's partial progress.
   */
  getCairnStacking?(): CairnStackingScheduler;
  getSaveManager(): SaveManager;
  getActiveVariant(): VariantDef;

  /** Shared per-run score (kill/boss/gold counters). Read + mutated in place. */
  getRunScore(): RunScoreState;

  /** W2 Moor Road act state — read + mutated in place across the resume path. */
  getRunActState(): RunActState;

  /** Run-scoped modifier bag — read + mutated on resume to re-apply route deltas. */
  getRunModifiers(): RunModifiers;

  /** W66 Ironmoor — run-scoped flag (locked in at run start, NOT live setting). */
  isIronmoorRun(): boolean;

  /**
   * T101 follow-up — TempBuffBag accessor so the persistence bridge can
   * round-trip active shrine buffs through `IRunState.tempBuffs`. The
   * bag's serialisable snapshot covers `{ key, remainingMs }` only;
   * `apply` / `revert` route through the shrine-buff registry on
   * resume. Optional: scenes that don't yet wire it up keep the
   * legacy "buffs are dropped on resume" behaviour as a graceful fallback.
   */
  getTempBuffBag?(): TempBuffBag;

  /**
   * T101 — signal to GameScene that the next `initNodeMapForAct` call
   * should reuse the already-restored `currentActNodeMap` instead of
   * re-rolling. Optional: scenes that don't yet wire this up keep the
   * legacy re-roll-on-resume behaviour as a graceful fallback.
   */
  suppressNextNodeMapRoll?(): void;

  // Non-score run flags (still scene-owned for now).
  getRevivalAvailable(): boolean;
  getOwnedPassives(): readonly string[];
  getEvolvedWeapons(): readonly string[];
  getHeldRelicKeys?(): readonly string[];
  /**
   * U1 Runes — owned rune ids for the active-run snapshot. Optional: scenes
   * that don't wire it keep the legacy "runes dropped on resume" behaviour.
   */
  getOwnedRuneIds?(): readonly string[];
  setRevivalAvailable(v: boolean): void;
  setOwnedPassives(p: string[]): void;
  setEvolvedWeapons(e: string[]): void;
  restoreHeldRelics?(keys: readonly string[]): void;
  /**
   * U1 Runes — re-register the run's owned runes on resume. Called before
   * `setResumeHealth` so a max-HP rune's folded cap is in place when the
   * restored HP is clamped. Optional, mirroring `restoreHeldRelics`.
   */
  restoreOwnedRunes?(ids: readonly string[]): void;

  /** How this run was set up, so that resume can build it again. */
  getRunSetup(): RunSetupSnapshot;
  /** What this run gives only once and the player has used. */
  getUsedLandmarks(): readonly LandmarkKey[];
  /** `savedAt` of each fallen haggis' cairn walked over in this run. */
  getTouchedCairns(): readonly number[];
  /** Game time when the bell rang, or null before the bell. */
  getBellTimeSec(): number | null;

  // Auto-save gate (skip when scene is already torn down)
  isSceneActive(): boolean;
}

export class RunPersistenceBridge {
  private pageHideBound?: () => void;
  private hiddenBound?: () => void;
  /** Stats before the run added anything. */
  private startBonuses: PlayerBonuses | null = null;

  constructor(private readonly hooks: RunPersistenceHooks) {}

  /** Call once per run, before play or resume changes the player's stats. */
  markRunStart(): void {
    this.startBonuses = this.hooks.getPlayer().getBonuses();
  }

  /** Snapshot the current run into an IRunState. Read-only on scene. */
  collect(): IRunState {
    const h = this.hooks;
    const player = h.getPlayer();
    const xp = h.getXPSystem();
    const weapons = h.getWeaponSystem();
    const juice = h.getJuice();
    const score = h.getRunScore();
    const heldRelicKeys = h.getHeldRelicKeys?.() ?? [];
    const ownedRuneIds = h.getOwnedRuneIds?.() ?? [];
    const spawns = h.getSpawnSystem();
    const progress = xp.getProgressForSave();
    const bellTimeSec = h.getBellTimeSec();
    const overchargedWeaponKeys = weapons.getOverchargedKeys();
    const mods = h.getRunModifiers();
    const timeManager = h.getTimeManager();
    const ironBrewStacks = player.getIronBrewStacks();
    const usedLandmarks = h.getUsedLandmarks();
    const touchedCairns = h.getTouchedCairns();
    return {
      ...h.getRunSetup(),
      ...(bellTimeSec !== null ? { bellTimeSec } : {}),
      ...(overchargedWeaponKeys.length > 0 ? { overchargedWeaponKeys } : {}),
      ...(this.startBonuses
        ? { bonusGrowth: bonusGrowth(this.startBonuses, player.getBonuses()) }
        : {}),
      ...(ironBrewStacks > 0 ? { ironBrewStacks } : {}),
      ...(usedLandmarks.length > 0 ? { usedLandmarks: [...usedLandmarks] } : {}),
      ...(touchedCairns.length > 0 ? { touchedCairns: [...touchedCairns] } : {}),
      modifiers: {
        goldMult: mods.goldMult,
        damageTakenMult: mods.damageTakenMult,
        weaponCooldownMult: mods.weaponCooldownMult,
      },
      gameTimeSec: spawns.getGameTimeSec(),
      playerX: player.x,
      playerY: player.y,
      playerHealth: player.getHp(),
      playerMaxHp: player.getMaxHp(),
      currentXp: progress.xp,
      currentLevel: progress.level,
      acquiredWeapons: weapons.getWeapons().map((w) => ({
        key: w.config.key,
        level: w.level,
        evolved: w.evolved,
        evolutionKey: w.evolutionKey ?? '',
      })),
      selectedVariantKey: h.getActiveVariant().key,
      killCount: score.killCount,
      ownedPassives: [...h.getOwnedPassives()],
      evolvedWeaponKeys: [...h.getEvolvedWeapons()],
      bossKillCount: score.bossKillCount,
      bossGoldEarned: score.bossGoldEarned,
      coinGoldEarned: score.coinGoldEarned,
      coinGoldSpent: score.coinGoldSpent,
      revivalAvailable: h.getRevivalAvailable(),
      bestCombo: juice.getBestCombo(),
      comboCount: juice.getComboCount(),
      comboTimerMs: juice.getComboTimerRemainingMs(),
      dashCharges: player.getDashCharges(),
      dashCooldownMs: player.getDashCooldownMs(),
      weaponDamage: h.getRunStatsTracker().snapshot(),
      // Enemies are not saved. A boss still on the field must come back, or
      // the player loses its reward, and the last boss is the only way to win.
      spawnedBossKeys: spawns.getSpawnedBossKeys().filter((k) => !spawns.isBossOnField(k)),
      shieldCooldownMs: player.getShieldCooldownMs(),
      ...(heldRelicKeys.length > 0 ? { heldRelicKeys: [...heldRelicKeys] } : {}),
      ...(ownedRuneIds.length > 0 ? { ownedRuneIds: [...ownedRuneIds] } : {}),
      actState: {
        ...snapshotRunActState(h.getRunActState())!,
        ...(timeManager.has('ACT_INTERMISSION') ? { routeCardsOpen: true } : {}),
      },
      ironmoor: h.isIronmoorRun(),
      ...(() => {
        const cs = h.getCairnStacking?.();
        if (!cs) return {};
        // A blessing that is not picked yet is offered again: one more stone comes.
        const owed = timeManager.has('CAIRN_BOON') ? 1 : 0;
        return {
          cairnStackCount: cs.getStoneCount() - owed,
          cairnSpawnedCount: cs.getSpawnedCount() - owed,
          cairnNextSpawnAtSec: cs.getNextSpawnAtSec(),
        };
      })(),
      ...(() => {
        const bag = h.getTempBuffBag?.();
        if (!bag) return {};
        const entries = bag.snapshotEntries();
        return entries.length > 0 ? { tempBuffs: entries } : {};
      })(),
    };
  }

  /**
   * Persist the active run. When the run is over (death or victory), an
   * earlier snapshot goes too, or the player could resume a finished run.
   */
  persist(): void {
    const h = this.hooks;
    const timeManager = h.getTimeManager();
    if (!timeManager) return;
    try {
      if (timeManager.has('RUN_END') || timeManager.has('DEATH_SLOWMO')) {
        h.getSaveManager().clearActiveRun();
        return;
      }
      h.getSaveManager().saveActiveRun(this.collect());
    } catch (err) {
      // SaveManager.save() already emits via emitSaveFailure on its own
      // catch — this handles `JSON.stringify` failures in the snapshot
      // collect path (cyclic state, etc.). Distinct path tag.
      emitSaveFailure('active_run', err);
    }
  }

  /**
   * Hydrate a previously-saved IRunState back onto the scene. Replays
   * level-ups for stat growth, restores passives, and rebuilds the
   * weapon roster. Counter state is pushed back through setter hooks.
   */
  applyResume(run: IRunState): void {
    const h = this.hooks;
    const xp = h.getXPSystem();
    const player = h.getPlayer();
    const weapons = h.getWeaponSystem();
    const score = h.getRunScore();

    xp.hydrateRunState(run.currentLevel, run.currentXp);
    for (let lv = 2; lv <= run.currentLevel; lv++) {
      player.onLevelUp(lv);
    }
    const passives = [...run.ownedPassives];
    // Starter passives are on the player already. A second dose would, for
    // one, give a second extra dash.
    const startPassives = h.getOwnedPassives();
    const missingPassives = passives.filter((p) => !startPassives.includes(p));
    h.setOwnedPassives(passives);
    h.setEvolvedWeapons([...run.evolvedWeaponKeys]);
    for (const p of missingPassives) {
      applyPassiveEffect(player, p);
    }
    // U1 Runes — re-register the run's owned runes so a save-and-quit no longer
    // drops them. Only rune *identity* is persisted: condition-gated effects
    // (the multipliers/additives/thresholds) re-derive on the first post-resume
    // tick of the rune condition system from live state. Accrued/latched runtime
    // state is intentionally NOT restored and re-accumulates from live play —
    // the Ceilidh persistent max-HP latch (hpMaxMultPersistent) re-earns on its
    // next pickup-chain, cascade kill-stacks restart at zero, timed windows
    // re-arm on their next trigger. Done before setResumeHealth so ownership
    // precedes the HP restore (HP itself clamps to the saved folded cap inside
    // setResumeHealth, which is tick-independent).
    if (run.ownedRuneIds && run.ownedRuneIds.length > 0) {
      h.restoreOwnedRunes?.(run.ownedRuneIds);
    }
    player.setResumeHealth(run.playerHealth, run.playerMaxHp);
    player.setResumeShieldCooldown(run.shieldCooldownMs);
    player.setResumeDashState(run.dashCharges, run.dashCooldownMs);
    weapons.replaceWeaponsFromRun(run.acquiredWeapons);
    for (const key of run.overchargedWeaponKeys ?? []) weapons.applyOvercharge(key);
    // WeaponSystem can re-derive evolved state from the imported roster —
    // overwrite our transient copy so it matches what's actually equipped.
    h.setEvolvedWeapons(
      weapons
        .getWeapons()
        .filter((w) => w.evolved)
        .map((w) => w.config.key),
    );
    let bossKeys = run.spawnedBossKeys;
    if (run.gameTimeSec >= BALANCE.run.RUN_WIN_TIME_SEC) {
      // The last boss is dead only when the bell has rung. Older saves can say
      // that it has spawned when nothing is left to fight.
      const finalBoss = BALANCE.run.FINAL_BOSS_KEY;
      bossKeys = (bossKeys ?? []).filter((k) => k !== finalBoss);
      if (run.bellTimeSec !== undefined) bossKeys.push(finalBoss);
    }
    h.getSpawnSystem().applyResumeTime(run.gameTimeSec, bossKeys);
    score.killCount = run.killCount;
    score.bossKillCount = Math.max(0, run.bossKillCount ?? 0);
    score.bossGoldEarned = Math.max(0, run.bossGoldEarned ?? 0);
    score.coinGoldEarned = Math.max(0, run.coinGoldEarned ?? 0);
    score.coinGoldSpent = Math.max(0, run.coinGoldSpent ?? 0);
    if (run.revivalAvailable !== undefined) {
      h.setRevivalAvailable(run.revivalAvailable);
    }
    if (run.heldRelicKeys) {
      h.restoreHeldRelics?.(run.heldRelicKeys);
    }
    h.getRunStatsTracker().restore(run.weaponDamage);
    h.getMoorMoments().pushAfterResume(run.gameTimeSec);
    const restoredNodeMap = restoreRunActStateAndModifiers(
      run.actState,
      h.getRunActState(),
      h.getRunModifiers(),
      h.getSpawnSystem(),
      h.getWeaponSystem(),
      h.getXPSystem(),
      h.getTimeManager(),
      run.gameTimeSec,
    );
    if (restoredNodeMap) {
      h.suppressNextNodeMapRoll?.();
    }
    // T101 follow-up — re-attach active shrine buffs after the player is
    // built and the act state is restored. Each entry's remainingMs
    // survives through the bag's tick loop; the registry's apply/revert
    // run against the live Player.
    if (run.tempBuffs && run.tempBuffs.length > 0) {
      const bag = h.getTempBuffBag?.();
      if (bag) {
        restoreShrineBuffs(bag, run.tempBuffs, { player });
      }
    }
    // The saved change holds every bonus, passives and shrine buffs included,
    // so it replaces what the steps above added.
    if (run.bonusGrowth && this.startBonuses) {
      player.setResumeBonuses(addBonusGrowth(this.startBonuses, run.bonusGrowth));
      player.setResumeIronBrewStacks(run.ironBrewStacks ?? 0);
    }
    if (run.modifiers) {
      Object.assign(h.getRunModifiers(), run.modifiers);
      weapons.setCurseCooldownMul(run.modifiers.weaponCooldownMult);
    }
  }

  /**
   * Install window-level auto-save hooks so an unexpected page close
   * still lands a last snapshot. No-op on non-browser hosts (Vitest /
   * headless tests).
   */
  registerMidRunHooks(): void {
    if (typeof window === 'undefined') return;
    // Defensive: idempotent re-entry — avoid orphan listeners if create()
    // ever double-installs (abnormal) before shutdown.
    this.unregisterMidRunHooks();
    this.pageHideBound = () => {
      try {
        if (!this.hooks.isSceneActive()) return;
        this.persist();
      } catch {
        /* ignore */
      }
    };
    this.hiddenBound = () => {
      if (document.visibilityState === 'hidden') this.pageHideBound?.();
    };
    window.addEventListener('pagehide', this.pageHideBound);
    window.addEventListener('beforeunload', this.pageHideBound);
    // A phone can close a hidden tab without any other event.
    document.addEventListener('visibilitychange', this.hiddenBound);
  }

  /** Remove the listeners registered by registerMidRunHooks (idempotent). */
  unregisterMidRunHooks(): void {
    if (typeof window === 'undefined' || !this.pageHideBound) return;
    if (this.hiddenBound) document.removeEventListener('visibilitychange', this.hiddenBound);
    this.hiddenBound = undefined;
    window.removeEventListener('pagehide', this.pageHideBound);
    window.removeEventListener('beforeunload', this.pageHideBound);
    this.pageHideBound = undefined;
  }
}

/**
 * Flatten the live `RunActState` instance into the plain serialisable
 * shape expected by `IRunState.actState`. Exported as a named module
 * function so the `applyResume` path and future tests can share the
 * round-trip helpers.
 */
function snapshotRunActState(actState: RunActState): IRunState['actState'] {
  const out: NonNullable<IRunState['actState']> = {
    currentAct: actState.currentAct,
    actStartTimeSec: actState.actStartTimeSec,
    pickerHistory: actState.pickerHistory.map((p) => ({
      slot: p.slot,
      routeKey: p.routeKey,
      atGameTimeSec: p.atGameTimeSec,
      defaultedBySetting: p.defaultedBySetting,
    })),
  };
  if (actState.currentNodeIndex > 0) out.currentNodeIndex = actState.currentNodeIndex;
  if (actState.nodeOutcomes.length > 0) {
    out.nodeOutcomes = actState.nodeOutcomes.map((o) => ({
      nodeKey: o.nodeKey,
      ...(o.chosenRewardKey ? { chosenRewardKey: o.chosenRewardKey } : {}),
      visitedAtGameTimeSec: o.visitedAtGameTimeSec,
    }));
  }
  // T101 — freeze the rolled per-act node map so resume rebuilds the
  // exact path the player saw, including which nodes they've cleared.
  // Empty when the active map hasn't been generated yet (the resume
  // path then falls back to the legacy re-roll behaviour).
  const map = actState.currentActNodeMap;
  if (map && map.nodes.length > 0) {
    out.nodeMap = {
      act: map.act,
      nodeKeys: map.nodes.map((n) => n.key),
      worldPositions: map.worldPositions.map((p) => ({ x: p.x, y: p.y })),
      visited: map.visited.slice(),
    };
  }
  return out;
}

/**
 * Rehydrate the act state + re-apply modifier deltas so resumed runs
 * don't re-fire a picker the player already resolved AND keep their
 * route-granted multipliers live. Silent no-op when `snapshot` is
 * absent (pre-W2 payloads or fresh-act-1 state).
 */
function restoreRunActStateAndModifiers(
  snapshot: IRunState['actState'] | undefined,
  actState: RunActState,
  runModifiers: RunModifiers,
  spawnSystem: {
    setSpawnIntervalMult(mult: number): void;
    setEliteWeightMultiplier?(mult: number): void;
    setEnemyHpMultiplier?(mult: number): void;
  },
  weaponSystem: { setCurseCooldownMul(mul: number): void },
  xpSystem: { setDropValueMultiplier?(mult: number): void },
  timeManager: { scheduleRealTime?(ms: number, cb: () => void): unknown },
  gameTimeSec: number,
): boolean {
  if (!snapshot) return false;
  actState.advanceToAct(snapshot.currentAct, snapshot.actStartTimeSec);
  // Restore append-only log + cursor BEFORE GameScene re-rolls the act's
  // node-map. The freshly-generated map's `visited[]` is not yet
  // reconstructed (run RNG state is not serialised — tracked as a plan
  // exception). Cursor + log restoration keeps Chronicle breadcrumbs and
  // replay node-cursor counts coherent on resume.
  if (snapshot.currentNodeIndex !== undefined) {
    actState.currentNodeIndex = Math.max(0, Math.floor(snapshot.currentNodeIndex));
  }
  if (snapshot.nodeOutcomes) {
    for (const o of snapshot.nodeOutcomes) {
      actState.recordNodeOutcome({
        nodeKey: o.nodeKey,
        ...(o.chosenRewardKey ? { chosenRewardKey: o.chosenRewardKey } : {}),
        visitedAtGameTimeSec: o.visitedAtGameTimeSec,
      });
    }
  }
  for (const p of snapshot.pickerHistory) {
    const route = safeGetRoute(p.routeKey);
    if (!route) continue;
    actState.recordPick({
      slot: p.slot as PickerSlot,
      routeKey: p.routeKey as RouteKey,
      atGameTimeSec: p.atGameTimeSec,
      defaultedBySetting: p.defaultedBySetting,
    });
    runModifiers.routePicks.push({
      slot: p.slot as PickerSlot,
      routeKey: p.routeKey as RouteKey,
      atGameTimeSec: p.atGameTimeSec,
      defaultedBySetting: p.defaultedBySetting,
    });
    restoreRouteRuntimeState(
      p,
      route,
      gameTimeSec,
      runModifiers,
      spawnSystem,
      xpSystem,
      timeManager,
    );
  }
  // Resync cached multipliers — the same pair the onResolve resolver
  // touches after every live pick.
  spawnSystem.setSpawnIntervalMult(runModifiers.spawnIntervalMult);
  weaponSystem.setCurseCooldownMul(runModifiers.weaponCooldownMult);
  // T101 — restore the rolled node-map last so visited[] survives
  // resume. Returns whether a map was actually restored so the caller
  // can signal GameScene to skip its own re-roll.
  return restoreNodeMapFromSnapshot(snapshot, actState);
}

function restoreNodeMapFromSnapshot(
  snapshot: NonNullable<IRunState['actState']>,
  actState: RunActState,
): boolean {
  const nm = snapshot.nodeMap;
  if (!nm) return false;
  if (nm.nodeKeys.length !== nm.worldPositions.length) return false;
  if (nm.visited.length !== nm.nodeKeys.length) return false;
  // A drifted node-bank between save + load (build with a renamed key
  // would fail this lookup) silently falls back to a fresh re-roll
  // rather than crashing the resume; the save-version coercion already
  // dropped malformed entries upstream.
  const nodes: Array<NonNullable<ReturnType<typeof getNodeDef>>> = [];
  for (const key of nm.nodeKeys) {
    const def = getNodeDef(key);
    if (!def) return false;
    nodes.push(def);
  }
  const restored = buildNodeMapState(
    nm.act,
    nodes,
    nm.worldPositions.map((p) => ({ x: p.x, y: p.y })),
  );
  for (let i = 0; i < nm.visited.length; i++) {
    restored.visited[i] = nm.visited[i];
  }
  actState.currentActNodeMap = restored;
  return true;
}

function restoreRouteRuntimeState(
  pick: NonNullable<IRunState['actState']>['pickerHistory'][number],
  route: RouteDef,
  gameTimeSec: number,
  runModifiers: RunModifiers,
  spawnSystem: {
    setSpawnIntervalMult(mult: number): void;
    setEliteWeightMultiplier?(mult: number): void;
    setEnemyHpMultiplier?(mult: number): void;
  },
  xpSystem: { setDropValueMultiplier?(mult: number): void },
  timeManager: { scheduleRealTime?(ms: number, cb: () => void): unknown },
): void {
  switch (route.key) {
    case 'up_the_brae':
      applyRouteModifierDeltas(runModifiers, route);
      spawnSystem.setEliteWeightMultiplier?.(1.5);
      return;
    case 'through_the_kirkyard': {
      const remainingMs = remainingRouteMs(
        pick.atGameTimeSec,
        gameTimeSec,
        KIRKYARD_SPAWN_RELEASE_MS,
      );
      if (remainingMs <= 0) return;
      applyRouteModifierDeltas(runModifiers, route);
      const routeSpawnIntervalMult = route.modifierDeltas.spawnIntervalMult ?? 1;
      timeManager.scheduleRealTime?.(remainingMs, () => {
        runModifiers.spawnIntervalMult /= routeSpawnIntervalMult;
        spawnSystem.setSpawnIntervalMult(runModifiers.spawnIntervalMult);
      });
      return;
    }
    case 'stand_yer_ground': {
      const remainingMs = remainingRouteMs(
        pick.atGameTimeSec,
        gameTimeSec,
        STAND_YER_GROUND_XP_RELEASE_MS,
      );
      if (remainingMs <= 0) return;
      xpSystem.setDropValueMultiplier?.(2);
      timeManager.scheduleRealTime?.(remainingMs, () => xpSystem.setDropValueMultiplier?.(1));
      return;
    }
    case 'run_for_the_hills':
      applyRouteModifierDeltas(runModifiers, route);
      return;
    case 'buckie_pitstop':
      applyRouteModifierDeltas(runModifiers, route);
      spawnSystem.setEnemyHpMultiplier?.(1.10);
      return;
    case 'round_the_loch':
      applyRouteModifierDeltas(runModifiers, route);
      return;
  }
}

function remainingRouteMs(
  pickedAtGameTimeSec: number,
  resumeGameTimeSec: number,
  totalMs: number,
): number {
  const elapsedMs = Math.max(0, resumeGameTimeSec - pickedAtGameTimeSec) * 1000;
  return Math.max(0, Math.round(totalMs - elapsedMs));
}

function safeGetRoute(key: string) {
  try {
    return getRoute(key as RouteKey);
  } catch {
    return null;
  }
}
