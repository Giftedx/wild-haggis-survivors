import * as Phaser from 'phaser';
import type { ISceneContext } from '../core/ISceneContext';

/**
 * Projectile — poolable sprite that travels in a direction and damages enemies.
 * Deactivated after hitting an enemy or traveling beyond max range.
 */
export class Projectile extends Phaser.Physics.Arcade.Sprite {
  private damage: number = 0;
  private critFlag: boolean = false;
  private pierceCount: number = 0;
  private weaponKey: string = '';
  private maxRange: number = 600;
  private spawnX: number = 0;
  private spawnY: number = 0;
  private isBouncing: boolean = false;
  /** Time-to-live in ms for bouncing projectiles (range check is unreliable with bounces) */
  private bouncingTTL: number = 0;
  /**
   * Stamped at fire-time so projectile-flight desync no longer punishes
   * rhythm play (DESIGN_IDEAS §1 Pibroch Crescendo, on-fire stamping).
   * Reset to false on every fire() so a recycled pool slot can't carry
   * a stale "yes" flag from the previous shot.
   */
  private pibrochAlignedAtFire: boolean = false;
  /** Tracks enemies already hit by this projectile (prevents per-frame multi-hits on one enemy for both piercing and bouncing projectiles). */
  private hitTargets = new WeakSet<Phaser.GameObjects.GameObject>();
  /** How many distinct enemies this projectile has hit so far (reset on fire). Used by hagstone second-hit bonus. */
  private hitCount: number = 0;
  /** Optional callback fired when this projectile deactivates (used by Highland Games explosion) */
  onDeactivateCallback: (() => void) | null = null;

  constructor(scene: Phaser.Scene) {
    super(scene, 0, 0, 'thistle');
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setActive(false);
    this.setVisible(false);
    (this.body as Phaser.Physics.Arcade.Body).enable = false;
  }

  /** Fire this projectile from a position toward a target */
  fire(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    speed: number,
    damage: number,
    pierce: number = 0,
    maxRange: number = 600,
    isCrit: boolean = false
  ): void {
    this.setPosition(fromX, fromY);
    this.setActive(true);
    this.setVisible(true);
    this.spawnX = fromX;
    this.spawnY = fromY;
    this.damage = damage;
    this.critFlag = isCrit;
    this.pierceCount = pierce;
    this.maxRange = maxRange;
    this.isBouncing = false;
    this.pibrochAlignedAtFire = false;
    this.hitTargets = new WeakSet();
    this.hitCount = 0;
    this.onDeactivateCallback = null; // Clear any prior override
    // Clear weapon key — non-projectile fire paths (bouncing, homing,
    // exploding, rapid bounce) don't set it, so a stale 'caber_toss' key
    // from a previous run of this pool slot would incorrectly trigger
    // burn application in onProjectileHitEnemy.
    this.weaponKey = '';

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.enable = true;
    body.setCollideWorldBounds(false);
    body.setBounce(0, 0);

    const angle = Phaser.Math.Angle.Between(fromX, fromY, toX, toY);
    this.setRotation(angle);
    this.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
  }

  update(delta: number = 16): void {
    if (!this.active) return;

    // Bouncing projectiles use a TTL instead of distance (bounces make distance unreliable)
    if (this.isBouncing) {
      this.bouncingTTL -= delta;
      if (this.bouncingTTL <= 0) {
        this.deactivate();
      }
      return;
    }

    // Deactivate if beyond max range. Squared compare lets every active
    // projectile skip the per-frame sqrt — at 200 in-flight projectiles
    // running at 60fps, that's 12,000 sqrts/sec the runtime never has to do.
    const dx = this.x - this.spawnX;
    const dy = this.y - this.spawnY;
    if (dx * dx + dy * dy > this.maxRange * this.maxRange) {
      this.deactivate();
    }
  }

  /**
   * Guard against per-frame repeat-hits on the same enemy. Phaser's overlap
   * callback fires every physics frame while bodies intersect, so without
   * this a single piercing caber "hits" the same enemy 3-10 times per pass
   * and burns through its pierce count on one target. Also prevents bouncing
   * projectiles from re-damaging enemies they already passed through.
   *
   * Pooled enemy note: if the same pool slot is recycled into a fresh enemy
   * mid-projectile-flight, that new enemy gets a free pass-through. Acceptable
   * because (a) projectile lifetimes are short (≤5s for bouncing, ≤1s for
   * piercing) and (b) WeaponSystem already early-outs on dead enemies before
   * calling here, so the recycled-stale-ref window is tiny.
   */
  shouldSkipHit(enemy: Phaser.GameObjects.GameObject): boolean {
    if (this.hitTargets.has(enemy)) return true;
    this.hitTargets.add(enemy);
    this.hitCount++;
    return false;
  }

  /** How many distinct enemies this projectile has hit so far (includes the current hit). */
  getHitCount(): number { return this.hitCount; }

  /** Called when this projectile hits an enemy. Returns true if projectile should die. */
  onHitEnemy(): boolean {
    // Bouncing projectiles pass through enemies — they live until range expires
    if (this.isBouncing) return false;

    if (this.pierceCount > 0) {
      this.pierceCount--;
      return false;
    }
    this.deactivate();
    return true;
  }

  /** Mark this projectile as a bouncing type (survives enemy hits, uses TTL) */
  setBouncing(ttlMs: number = 5000): void {
    this.isBouncing = true;
    this.bouncingTTL = ttlMs;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setCollideWorldBounds(true);
    body.setBounce(1, 1);
  }

  deactivate(): void {
    if (!this.active) return;

    // Fire optional callback (e.g., Highland Games explosion)
    if (this.onDeactivateCallback) {
      const cb = this.onDeactivateCallback;
      this.onDeactivateCallback = null;
      try { cb(); } catch { /* ensure deactivate completes */ }
    }

    // Small pop effect so projectiles don't just vanish
    if (this.scene && this.visible) {
      // Ask the scene each time. A kept reference can outlive its run.
      const pool = (this.scene as Phaser.Scene & Partial<ISceneContext>).getStatusFxPool?.();
      if (pool) {
        const pop = pool.acquireArc(this.x, this.y, 3, 0xffffff, 0.5);
        this.scene.tweens.add({
          targets: pop, scaleX: 2.5, scaleY: 2.5, alpha: 0, duration: 120,
          ease: 'Cubic.easeOut',
          onComplete: () => { pop.setVisible(false); },
        });
      }
    }

    this.setActive(false);
    this.setVisible(false);
    this.setVelocity(0, 0);
    // Reset visual motion applied by applyProjectileVisual
    this.rotation = 0;
    this.scaleX = 1;
    this.scaleY = 1;
    if (this.scene) this.scene.tweens.killTweensOf(this);
    this.hitTargets = new WeakSet(); // Prevent stale refs leaking into next pool cycle
    const body = this.body as Phaser.Physics.Arcade.Body;
    if (body.angularVelocity) body.angularVelocity = 0;
    body.enable = false;
  }

  getDamage(): number { return this.damage; }
  isCrit(): boolean { return this.critFlag; }
  getWeaponKey(): string { return this.weaponKey; }
  setWeaponKey(key: string): void { this.weaponKey = key; }
  setPibrochAligned(aligned: boolean): void { this.pibrochAlignedAtFire = aligned; }
  isPibrochAlignedAtFire(): boolean { return this.pibrochAlignedAtFire; }
}
