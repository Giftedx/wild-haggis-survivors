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
  // A phone has no keys. (A laptop with a touch screen does.) This goes over the side you steer with;
  // the dash side has a label of its own.
  const touch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true;
  // On a phone it has the room left of the map. On one line it is clear of the item icons over it.
  const room = touch ? minimapBox(view, getSettingsManager().load().uiScale).x - hintX : hintW;
  const hint = scene.add
    .text(hintX + room / 2, hintY + hintH - 36, t(touch ? 'ui.game.controls_hint_touch' : 'ui.game.controls_hint'), {
      fontFamily: GAME_FONT,
      fontSize: hudShape(view) === 'narrow' ? '12px' : '13px',
      color: '#fff5db',
      backgroundColor: '#181627',
      padding: { x: 4, y: 3 },
      stroke: '#0a0a0c',
      strokeThickness: 3,
      align: 'center',
      wordWrap: { width: touch ? room - 16 : Math.max(220, hintW - 32) },
    })
    .setOrigin(0.5, 1)
    .setScrollFactor(0)
    .setDepth(60)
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
