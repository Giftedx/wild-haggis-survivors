import { EventEmitter } from 'events';
import type Phaser from 'phaser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSettingsManagerSingletonForTests } from '../core/SettingsManager';
import { MemoryStorage } from '../test/MemoryStorage';
import { InputManager } from './input';

vi.mock('phaser', () => {
  const phaser = { Input: { Keyboard: { JustDown: () => false } } };
  return { default: phaser, ...phaser };
});

function makeArc(): unknown {
  const arc: Record<string, () => unknown> = { destroy: () => undefined };
  for (const m of ['setScrollFactor', 'setDepth', 'setVisible', 'setPosition', 'setScale']) arc[m] = () => arc;
  return arc;
}

function makeScene() {
  const thumb = { id: 1, x: 0, y: 0, isDown: false };
  const input = Object.assign(new EventEmitter(), {
    hitTestPointer: () => [],
    manager: { pointers: [{ id: 0, isDown: false }, thumb] },
  });
  const scene = {
    sys: { game: { device: { input: { touch: true } } } },
    scale: { width: 800, height: 600 },
    input,
    add: { circle: makeArc },
  } as unknown as Phaser.Scene;
  const steerRight = () => {
    Object.assign(thumb, { x: 100, y: 300, isDown: true });
    input.emit('pointerdown', thumb);
    thumb.x = 150;
    input.emit('pointermove', thumb);
  };
  return { scene, thumb, steerRight };
}

describe('InputManager touch joystick', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new MemoryStorage());
    resetSettingsManagerSingletonForTests();
  });
  afterEach(() => {
    resetSettingsManagerSingletonForTests();
    vi.unstubAllGlobals();
  });

  it('stops when the finger lifts over a scene that keeps the pointerup to itself', () => {
    const { scene, thumb, steerRight } = makeScene();
    const input = new InputManager(scene);
    steerRight();
    expect(input.getDirection()).toEqual({ x: 1, y: 0 });

    thumb.isDown = false; // no pointerup reaches this scene
    expect(input.getDirection()).toEqual({ x: 0, y: 0 });

    steerRight();
    expect(input.getDirection()).toEqual({ x: 1, y: 0 });
  });
});
