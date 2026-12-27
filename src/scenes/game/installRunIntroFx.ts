/**
 * installRunIntroFx — fade-in from black + controls hint toast.
 * Both are run-start ceremony: the fade softens scene starts, and the
 * hint surfaces controls for the first 30 seconds then self-fades.
 *
 * Extracted from GameScene.create(). Returns the hint's hide ticker
 * handle so the scene can cancel it if the run ends early.
 */
import { GAME_FONT } from '../../config';
import type Phaser from 'phaser';
import type { UpdateTickers, TickerHandle } from '../../utils/UpdateTickers';
import { t } from '../../core/i18n';
import { hudShape, minimapBox } from '../../ui/hudSpots';
import { getSettingsManager } from '../../core/SettingsManager';

export interface UiViewport {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Fade-in duration (ms). */
const FADE_DURATION_MS = 500;
/** Hint fade-in delay (ms) — late enough that players see the map first. */
const HINT_FADE_IN_DELAY_MS = 4000;
/** Hint fade-in duration (ms). */
const HINT_FADE_IN_MS = 500;
/** How long the hint stays visible before auto-hiding (ms). */
const HINT_VISIBLE_MS = 30_000;
/** Hint fade-out duration (ms). */
const HINT_FADE_OUT_MS = 1000;
/** Target alpha for the visible hint. */
const HINT_TARGET_ALPHA = 0.96;

export function installRunIntroFx(
  scene: Phaser.Scene,
  updateTickers: UpdateTickers,
  getUiViewport: () => UiViewport,
): TickerHandle {
  // Fade in from black.
  const { x: uiX, y: uiY, width: uiWidth, height: uiHeight } = getUiViewport();
  const fadeIn = scene.add
    .rectangle(uiX + uiWidth / 2, uiY + uiHeight / 2, uiWidth, uiHeight, 0x000000, 1)
    .setScrollFactor(0)
    .setDepth(999);
  scene.tweens.add({
    targets: fadeIn,
    alpha: 0,
    duration: FADE_DURATION_MS,
    onComplete: () => fadeIn.destroy(),
  });

  // Controls hint — show for first HINT_VISIBLE_MS, then fade out.
  // P1.8 — wrap to viewport width so the bottom-edge hint doesn't clip
  // both edges on a 390-px iPhone. align: center keeps the wrapped lines
  // visually balanced under the centred origin.
  const view = getUiViewport();
  const { x: hintX, y: hintY, width: hintW, height: hintH } = view;
  const shape = hudShape(view);
  // A phone has no keys, and any narrow viewport (<440px) shares the bottom
  // edge with the minimap on the right — keep the hint tucked cleanly to the
  // left of the minimap so it never collides with the radar or passive icons.
  const touch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true;
  const avoidMinimap = touch || shape === 'narrow';
  const room = avoidMinimap
    ? Math.max(120, minimapBox(view, getSettingsManager().load().uiScale).x - hintX - 10)
    : hintW;
  const hint = scene.add
    .text(
      hintX + (avoidMinimap ? 10 + room / 2 : room / 2),
      hintY + hintH - (avoidMinimap ? 24 : 30),
      t(touch ? 'ui.game.controls_hint_touch' : 'ui.game.controls_hint'),
      {
        fontFamily: GAME_FONT,
        fontSize: shape === 'narrow' ? '10px' : '12px',
        color: '#f2e6c8',
        backgroundColor: '#121626dd',
        padding: { x: avoidMinimap ? 6 : 10, y: 4 },
        stroke: '#0a0a0c',
        strokeThickness: 2,
        align: 'center',
        wordWrap: { width: avoidMinimap ? room - 14 : Math.max(220, hintW - 32) },
      },
    )
    .setOrigin(0.5, 1)
    .setScrollFactor(0)
    .setDepth(46)
    .setAlpha(0);
  scene.tweens.add({
    targets: hint,
    alpha: HINT_TARGET_ALPHA,
    duration: HINT_FADE_IN_MS,
    delay: HINT_FADE_IN_DELAY_MS,
  });
  return updateTickers.addOnce('raw', HINT_VISIBLE_MS, () => {
    scene.tweens.add({
      targets: hint,
      alpha: 0,
      duration: HINT_FADE_OUT_MS,
      onComplete: () => hint.destroy(),
    });
  });
}
