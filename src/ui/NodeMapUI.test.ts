import { describe, expect, it, vi } from 'vitest';
import type { NodeMapState } from '../systems/NodeMapSystem';
import { roadMapOf } from './hudSpots';
import { NodeMapUI } from './NodeMapUI';

function createScene() {
  const part = () => {
    const self: Record<string, unknown> = { visible: true, draws: 0 };
    for (const name of [
      'setOrigin', 'setStrokeStyle', 'setScrollFactor', 'setDepth', 'setPosition', 'setSize', 'setText',
      'setFontSize', 'fillStyle', 'fillRect', 'lineStyle', 'strokeRect', 'destroy',
    ]) self[name] = vi.fn(() => self);
    self.clear = vi.fn(() => self);
    self.setVisible = vi.fn((v: boolean) => { self.visible = v; return self; });
    return self as Record<string, ReturnType<typeof vi.fn>> & { visible: boolean };
  };
  const bg = part();
  const gfx = part();
  const label = part();
  return { bg, gfx, label, scene: { add: { rectangle: () => bg, graphics: () => gfx, text: () => label } } as never };
}

const road = (): NodeMapState => ({
  act: 1,
  nodes: [{ type: 'shrine' }, { type: 'rest' }, { type: 'elite' }],
  visited: [false, false, false],
} as unknown as NodeMapState);

describe('NodeMapUI', () => {
  it('waits for a place from the HUD and draws inside it', () => {
    const { bg, gfx, scene } = createScene();
    const ui = new NodeMapUI(scene);
    ui.update(road(), 0);
    expect(gfx.clear).not.toHaveBeenCalled();

    const height = roadMapOf(scene)!({ right: 600, top: 90, uiScale: 1, compact: false });
    const [x, y] = bg.setPosition.mock.lastCall as [number, number];
    const [w, h] = bg.setSize.mock.lastCall as [number, number];
    expect(x + w).toBe(600);
    expect(y).toBe(90);
    expect(h).toBe(height);
    expect(gfx.strokeRect).toHaveBeenCalledTimes(3);
    expect(bg.visible).toBe(true);
  });

  it('does nothing for the same road, and asks for a new drawing when a stop is done', () => {
    const { scene } = createScene();
    const ui = new NodeMapUI(scene);
    const map = road();
    ui.update(map, 0);
    const first = roadMapOf(scene);
    ui.update(map, 0);
    expect(roadMapOf(scene)).toBe(first);
    (map.visited as boolean[])[0] = true;
    ui.update(map, 1);
    expect(roadMapOf(scene)).not.toBe(first);
  });

  it('leaves the display between acts and at the end', () => {
    const { bg, scene } = createScene();
    const ui = new NodeMapUI(scene);
    ui.update(road(), 0);
    ui.update(null, 0);
    expect(roadMapOf(scene)).toBeNull();
    expect(bg.visible).toBe(false);
    ui.update(road(), 0);
    ui.destroy();
    expect(roadMapOf(scene)).toBeNull();
  });
});
