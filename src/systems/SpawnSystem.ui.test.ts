import { describe, expect, it, vi } from 'vitest';

vi.mock('./AudioSystem', () => ({
  audio: { playBossArrival: vi.fn() },
}));

// Default settings mock — individual tests can override with vi.doMock + resetModules
// when they need HC mode or a non-1.0 uiScale. Without this top-level mock the first
// test would hit the real SettingsManager singleton, which has no localStorage in
// the vitest node environment.
vi.mock('../core/SettingsManager', () => ({
  getSettingsManager: () => ({
    load: () => ({
      settingsVersion: 1,
      masterVolume: 1,
      sfxVolume: 1,
      musicVolume: 1,
      screenShake: true,
      damageNumbers: true,
      reduceParticles: false,
      uiScale: 1,
      highContrastUi: false,
    }),
  }),
}));

vi.mock('../entities/Enemy', () => ({
  Enemy: class {},
}));

vi.mock('phaser', () => {
  class DummyEmitter {
    removeAllListeners() {}
  }
  class DummySprite {}
  const __m = {
      Physics: { Arcade: { Sprite: DummySprite } },
      Events: { EventEmitter: DummyEmitter },
      GameObjects: { Group: class {} },
    };
  return { default: __m, ...__m };
});

describe('SpawnSystem boss warning layout', () => {
  it('uses the UI viewport for boss warning overlays', async () => {
    const { SpawnSystem } = await import('./SpawnSystem');
    const rectangles: Array<{ x: number; y: number; width: number; height: number }> = [];
    const texts: Array<{ x: number; y: number; text: string }> = [];
    const scene: any = {
      scale: { width: 1280, height: 720 },
      cameras: { main: { zoom: 1.25 } },
      add: {
        rectangle: (x: number, y: number, width: number, height: number) => {
          rectangles.push({ x, y, width, height });
          return {
            setScrollFactor() { return this; },
            setDepth() { return this; },
            setAlpha() { return this; },
            destroy() {},
          };
        },
        text: (x: number, y: number, text: string) => {
          texts.push({ x, y, text });
          return {
            width: 1480,
            height: 44,
            setOrigin() { return this; },
            setScrollFactor() { return this; },
            setDepth() { return this; },
            setAlpha() { return this; },
            setScale() { return this; },
            destroy() {},
          };
        },
        circle: () => ({
          setScrollFactor() { return this; },
          setDepth() { return this; },
          setAlpha() { return this; },
          destroy() {},
        }),
      },
      tweens: { add: vi.fn() },
    };

    const { getSettingsManager } = await import('../core/SettingsManager');
    const ss: any = Object.create(SpawnSystem.prototype);
    ss.scene = scene;
    ss.settings = getSettingsManager();
    ss.showBossWarning('Incoming menace');

    // At scale 1280x720 with camera zoom 1.25, the visible UI viewport has:
    //   zoomOffsetX = (1280 - 1280/1.25) / 2 = 128
    //   zoomOffsetY = (720 - 720/1.25) / 2  = 72
    //   width (world units) = 1024
    //   height = 576
    // The boss warning now creates: vignette (full screen), banner (80px), two glow lines, and text.
    // The vignette is first (full viewport), the banner is second (80px tall).
    // All positioned at center: (640, 360).
    expect(rectangles[0]).toEqual({ x: 640, y: 360, width: 1024, height: 576 }); // vignette
    expect(rectangles[1]).toEqual({ x: 640, y: 360, width: 1024, height: 80 });  // banner
    expect(texts[0]).toEqual({ x: 640, y: 360, text: 'Incoming menace' });
    const entrance = scene.tweens.add.mock.calls.find(([t]: [{ scale?: number }]) => t.scale !== undefined);
    expect(entrance[0].scale * 1480).toBeLessThanOrEqual(1024 - 32);
  });

  it('scales boss warning font by uiScale and swaps palette for high contrast', async () => {
    vi.resetModules();
    vi.doMock('../core/SettingsManager', () => ({
      getSettingsManager: () => ({
        load: () => ({
          settingsVersion: 1,
          masterVolume: 1,
          sfxVolume: 1,
          musicVolume: 1,
          screenShake: true,
          damageNumbers: true,
          reduceParticles: false,
          uiScale: 1.3,
          highContrastUi: true,
        }),
      }),
    }));
    const { SpawnSystem: SS2 } = await import('./SpawnSystem');
    const textStyles: Array<Record<string, unknown>> = [];
    const scene: any = {
      scale: { width: 1280, height: 720 },
      cameras: { main: { zoom: 1 } },
      add: {
        rectangle: () => ({
          setScrollFactor() { return this; },
          setDepth() { return this; },
          setAlpha() { return this; },
          destroy() {},
        }),
        text: (_x: number, _y: number, _text: string, style: Record<string, unknown>) => {
          textStyles.push(style);
          return {
            setOrigin() { return this; },
            setScrollFactor() { return this; },
            setDepth() { return this; },
            setAlpha() { return this; },
            setScale() { return this; },
            destroy() {},
          };
        },
        circle: () => ({
          setScrollFactor() { return this; },
          setDepth() { return this; },
          setAlpha() { return this; },
          destroy() {},
        }),
      },
      tweens: { add: vi.fn() },
    };

    const { getSettingsManager: getSettings2 } = await import('../core/SettingsManager');
    const ss: any = Object.create(SS2.prototype);
    ss.scene = scene;
    ss.settings = getSettings2();
    ss.showBossWarning('Incoming menace');

    // Font size scales with uiScale (36 * 1.3 → 46 or 47 px, rounded)
    const style = textStyles[0];
    const fontSize = String(style.fontSize);
    expect(fontSize).toMatch(/4[67]px/);
    // High-contrast color should NOT be the default #ff4444
    expect(style.color).not.toBe('#ff4444');

    vi.doUnmock('../core/SettingsManager');
  });
});
