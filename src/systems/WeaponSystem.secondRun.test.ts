/**
 * Regression: the second run froze. WeaponSystem kept the effects pool in a
 * static on Projectile, and read it before the scene had this run's pool, so
 * the first shot to land on run two drew from run one's destroyed pool and
 * threw inside the game loop.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./AudioSystem', () => ({ audio: { play: vi.fn(), playBossWarning: vi.fn() } }));
vi.mock('../core/GlobalEventBus', () => ({
  globalEventBus: { emit: vi.fn(), on: vi.fn(), off: vi.fn() },
}));
vi.mock('phaser', () => {
  class Sprite {
    active = true;
    visible = true;
    x = 0;
    y = 0;
    body = {
      enable: true,
      angularVelocity: 0,
      setCollideWorldBounds: vi.fn(),
      setBounce: vi.fn(),
    };
    constructor(public scene: unknown) {}
    setActive(v: boolean) { this.active = v; return this; }
    setVisible(v: boolean) { this.visible = v; return this; }
    setPosition(x: number, y: number) { this.x = x; this.y = y; return this; }
    setRotation() { return this; }
    setVelocity() { return this; }
  }
  class EventEmitter { on() { return this; } emit() { return true; } removeAllListeners() { return this; } }
  const m = {
    Events: { EventEmitter },
    Math: { Angle: { Between: () => 0 } },
    Physics: { Arcade: { Sprite } },
  };
  return { default: m, ...m };
});

import { WeaponSystem } from './WeaponSystem';
import { Projectile } from '../entities/Projectile';

function makePool() {
  let destroyed = false;
  return {
    acquireArc: vi.fn(() => {
      if (destroyed) throw new TypeError('arc was destroyed');
      return { setVisible: vi.fn() };
    }),
    destroy: () => { destroyed = true; },
  };
}

/** One scene object for every run, as Phaser does it. */
function makeScene() {
  const chain = { setDepth: () => chain, setVisible: () => chain, destroy: vi.fn() };
  return {
    pool: undefined as ReturnType<typeof makePool> | undefined,
    getStatusFxPool() { return this.pool; },
    add: {
      existing: vi.fn(),
      group: () => ({ add: vi.fn(), getChildren: () => [], clear: vi.fn() }),
      circle: () => chain,
      graphics: () => chain,
    },
    physics: { add: { overlap: vi.fn(), existing: vi.fn() } },
    tweens: { add: vi.fn(), killTweensOf: vi.fn() },
  };
}

function startRun(scene: ReturnType<typeof makeScene>) {
  // Same order as installCoreCombatSystems: the scene gets its pool last.
  const pool = makePool();
  const weapons = new WeaponSystem(scene as never, { getChildren: () => [] } as never);
  scene.pool = pool;
  return { pool, weapons };
}

function landAShot(scene: ReturnType<typeof makeScene>) {
  const shot = new Projectile(scene as never);
  shot.fire(0, 0, 10, 0, 100, 1);
  shot.onHitEnemy();
  return shot;
}

describe('shot effects across runs on the same scene', () => {
  let scene: ReturnType<typeof makeScene>;
  beforeEach(() => { scene = makeScene(); });

  it('shows the effect on the first run', () => {
    const { pool } = startRun(scene);
    landAShot(scene);
    expect(pool.acquireArc).toHaveBeenCalledTimes(1);
  });

  it('uses the new pool on the second run, not the destroyed one', () => {
    const first = startRun(scene);
    first.weapons.destroy();
    first.pool.destroy();

    const second = startRun(scene);
    const shot = landAShot(scene);
    expect(shot.active).toBe(false);
    expect(second.pool.acquireArc).toHaveBeenCalledTimes(1);
    expect(first.pool.acquireArc).not.toHaveBeenCalled();
  });
});
