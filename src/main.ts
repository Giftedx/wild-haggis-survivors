import { registerSW } from 'virtual:pwa-register';
import * as Phaser from 'phaser';

if (import.meta.env.PROD) {
  /** Do something as soon as it does not interrupt the player. */
  const once = (ready: () => boolean, act: () => void) => {
    const timer = window.setInterval(() => {
      if (!ready()) return;
      window.clearInterval(timer);
      act();
    }, 1000);
  };
  // A new version reloads the page, so it is let in at the main menu.
  const startUpdate = registerSW({
    immediate: true,
    onNeedRefresh: () => once(() => game.scene.isActive('MainMenu'), () => void startUpdate()),
    onNeedReload: () => undefined, // `controllerchange` below does it
    onRegistered(registration) {
      if (!registration) return;
      let checking = false;
      const ping = async () => {
        if (checking || document.hidden || !navigator.onLine) return;
        checking = true;
        try {
          await registration.update();
        } catch {
          // A dropped connection leaves the installed game usable. Retry on the next check.
        } finally {
          checking = false;
        }
      };
      window.addEventListener('online', ping);
      // Tab focus: pick up new deploys without asking playtesters to hard-refresh.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') ping();
      });
      // Periodic check while the game tab stays open (`onNeedRefresh` runs when there is a new version).
      window.setInterval(ping, 5 * 60 * 1000);
    },
  });
  // It can also come in by itself, from another tab for one. The screens of this
  // version are gone then, so the page reloads when the run is over.
  if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener('controllerchange', () => once(
      () => !game.scene.isActive('Game') && !game.scene.isPaused('Game'),
      () => window.location.reload(),
    ), { once: true });
  }
}
if (import.meta.env.DEV && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  // Defensive dev cleanup: prevent stale PWA code from masking layout fixes.
  const scope = new URL(import.meta.env.BASE_URL, location.origin).href;
  navigator.serviceWorker.getRegistrations()
    .then((regs) => Promise.all(regs.filter((r) => r.scope === scope).map((r) => r.unregister())))
    .catch(() => undefined);
  if ('caches' in window) {
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('workbox-') && k.endsWith(scope)).map((k) => caches.delete(k))))
      .catch(() => undefined);
  }
}
import { installAudioActivationOnUserGesture } from './systems/audioContext';
import { GAME_CANVAS_ARIA_LABEL } from './constants/gameCanvasA11y';
import { GAME, COLORS_CSS } from './config';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { ActIntermissionScene } from './scenes/ActIntermissionScene';
import { CairnBoonPickerScene } from './scenes/CairnBoonPickerScene';
import { installLazyProductionSceneLoader } from './scenes/lazyProductionScenes';
import { installLivePads } from './utils/livePads';
import { installWholeTextHeight } from './utils/wholeTextHeight';
import { buildRenderNodesConfig } from './systems/shaders/ShaderRegistry';
import { registerAllShaders } from './systems/shaders/registerAllShaders';
import { applyColorblindFilterToCanvas } from './systems/accessibility/applyColorblindFilter';
import { getSettingsManager } from './core/SettingsManager';
import { installLazyToolSceneLoader } from './tools/lazyToolScenes';
import { followViewport } from './ui/followViewport';
import { runKeysOnce } from './input/runKeysOnce';

// Register custom render-node shaders before the Phaser.Game constructor reads
// the config map. See docs/adr/0003-shader-registry-phaser-postfx-pipeline.md.
registerAllShaders();
installLazyProductionSceneLoader();
installLivePads();
installWholeTextHeight();

/** Dev: ?export=sprites — sprite sheet. ?quickplay[&seed=n] — BootScene jumps into Game (dev build only). */

// `?export=sprites` forces the Canvas2D renderer instead of WebGL.
// Headless Chromium's WebGL framebuffer attachment limits trip
// "Framebuffer Unsupported" + ReadPixels GPU stalls when the
// SpriteExportScene composites the full sprite set onto its
// download canvas. Canvas2D bypasses the WebGL→canvas readback
// path entirely, so the export pipeline can finish. See memory
// `reference_atlas_export_phaser4_limit.md` for the failure trace.
const isSpriteExport =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).has('export');

// Chromium synchronously reads the WebGL surface to present each frame on
// SwiftShader. Phaser's Canvas renderer avoids that round trip. Keep AUTO
// when the driver is hardware accelerated or the browser hides its name.
function usesSwiftShader(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const probe = document.createElement('canvas');
    probe.width = probe.height = 1;
    const gl = probe.getContext('webgl');
    if (!gl) return false;
    try {
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      return !!info && /SwiftShader/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
    } finally {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    return false;
  }
}

/** Main Phaser configuration — responsive, WebGL-first with Canvas fallback */
const config: Phaser.Types.Core.GameConfig = {
  type: isSpriteExport || usesSwiftShader() ? Phaser.CANVAS : Phaser.AUTO,
  parent: document.body,
  width: GAME.WIDTH,
  height: GAME.HEIGHT,
  backgroundColor: COLORS_CSS.BG_DARK,
  scale: {
    mode: Phaser.Scale.RESIZE,
    // RESIZE already tracks window size; centering can introduce offsets
    // on some DPI/browser combinations and push fixed UI out of view.
    autoCenter: Phaser.Scale.NO_CENTER,
  },
  // The game has its own AudioContext (systems/audioContext.ts). Phaser would start a second one
  // that nothing plays through, and the page waits while the browser opens it.
  audio: { noAudio: true },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 0 },
      debug: GAME.PHYSICS_DEBUG,
      // T1 Phase 3 — fixed-step integration decouples physics from RAF
      // jitter. With `fixedStep: true`, Arcade advances in constant
      // 1/fps increments regardless of the raw delta scenes receive.
      // Necessary for byte-accurate replay playback (ADR-0002 Phase 3).
      fps: 60,
      fixedStep: true,
    },
  },
  scene: [BootScene, GameScene, ActIntermissionScene, CairnBoonPickerScene],
  render: {
    pixelArt: true,
    antialias: false,
    roundPixels: true,
    // F1 — custom shader render nodes. Map is populated by
    // `registerAllShaders()` above. Phaser's `RenderNodesConfig` type claims
    // values are `{key?, function?}` wrappers, but the runtime
    // (`RenderNodeManager.js` ~line 234) calls `addNodeConstructor(name, entry[1])`
    // directly — wrappers crash with `_nodeConstructors[name] is not a constructor`
    // at first render. Bare constructors are correct; cast to bypass the wrong type.
    renderNodes: buildRenderNodesConfig() as unknown as Record<string, Phaser.Types.Core.RenderNodesConfig>,
  },
  input: {
    keyboard: true,
    mouse: true,
    touch: true,
    // Phaser follows one finger unless told otherwise: a dash tap while the
    // other thumb steers would be dropped. Third is for a resting palm.
    activePointers: 3,
    gamepad: true,
  },
  // Canvas a11y must run via postBoot: if the document is already interactive,
  // Phaser can emit `ready` during `new Phaser.Game()` before any code after
  // the constructor runs — so `game.events.once('ready', …)` may never fire.
  callbacks: {
    postBoot: (game: Phaser.Game) => {
      const canvas = game.canvas ?? document.querySelector('canvas');
      if (!canvas) return;
      canvas.setAttribute('role', 'application');
      canvas.setAttribute('aria-label', GAME_CANVAS_ARIA_LABEL);
      // A1 M2 — apply the persisted colorblind filter mode to the
      // canvas on boot. SettingsScene also calls this on change.
      try {
        applyColorblindFilterToCanvas(
          canvas as HTMLCanvasElement,
          getSettingsManager().load().colorblindMode,
        );
      } catch {
        /* non-DOM environments (tests) skip silently */
      }
    },
  },
};

if (typeof window !== 'undefined') {
  installAudioActivationOnUserGesture(window);
}

const game = new Phaser.Game(config);
followViewport(game);
runKeysOnce(game);

type WhsBrowserWindow = Window & {
  game?: Phaser.Game;
  __WHS_COMFORT_PROBE?: () => { reduceFlashing: boolean };
};

if (typeof window !== 'undefined') {
  // Exposed unconditionally so Playwright E2E can drive scene transitions
  // (see e2e/resume.spec.ts). Dev convenience still works identically.
  const browserWindow = window as WhsBrowserWindow;
  browserWindow.game = game;
  browserWindow.__WHS_COMFORT_PROBE = () => ({
    reduceFlashing: getSettingsManager().load().reduceFlashing,
  });
  const params = new URLSearchParams(window.location.search);
  if (import.meta.env.DEV || params.has('devScenes')) {
    installLazyToolSceneLoader(game);
  }
}
if (import.meta.env.DEV && typeof window !== 'undefined') {
  // Stress-test console hooks: startStressTest() / stopStressTest().
  void import('./dev/StressTest').then((m) => m.installStressTestConsoleHooks());
  // Live tuning panel for WEAPON_DEFS / ENEMY_TYPES (Tweakpane).
  // Pair with `?quickplay&seed=N` for fast iterate-by-restart loops.
  void import('./dev/TuningPanel').then((m) => m.installTuningPanel());
}

// Canvas role + aria-label are applied in `config.callbacks.postBoot` (see above).
