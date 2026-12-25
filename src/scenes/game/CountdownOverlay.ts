import * as Phaser from 'phaser';
import { COLORS_CSS, GAME_FONT } from '../../config';
import { audio } from '../../systems/AudioSystem';
import type { TimeManager } from '../../systems/TimeManager';
import type { UpdateTickers } from '../../utils/UpdateTickers';
import { t } from '../../core/i18n';

interface Viewport {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Run-start 3-2-1-Go countdown. Owns the COUNTDOWN time lock — releases it
 * once the final step fades. Countdown steps are scheduled on raw-time
 * update tickers (not scene.time.delayedCall) so they also fire if the
 * caller uses the same raw/scaled split this scene uses everywhere.
 *
 * `onComplete` runs after the final step's fade-out — used by GameScene
 * to defer the FTUE paused overlay until the countdown text has cleared
 * (otherwise depth-1000 countdown sits on top of depth-600 FTUE banner
 * and the tutorial copy is unreadable on first run).
 */
export function showCountdown(
  scene: Phaser.Scene,
  timeManager: TimeManager,
  updateTickers: UpdateTickers,
  getUiViewport: () => Viewport,
  onComplete?: () => void,
): void {
  const { x, y, width, height } = getUiViewport();
  const steps = ['3', '2', '1', t('ui.game.countdown_go')];
  let i = 0;

  const showNext = () => {
    if (i >= steps.length) {
      timeManager.release('COUNTDOWN');
      onComplete?.();
      return;
    }

    const label = steps[i];
    const isFinal = i === steps.length - 1;
    const text = scene.add.text(x + width / 2, y + height / 2, label, {
      fontFamily: GAME_FONT,
      fontSize: isFinal ? '40px' : '64px',
      color: isFinal ? COLORS_CSS.WHISKY_GOLD : COLORS_CSS.WHITE,
      fontStyle: 'bold',
      stroke: '#000',
      strokeThickness: 6,
    }).setOrigin(0.5).setScrollFactor(0).setDepth(1000).setScale(0.5).setAlpha(0);
    // The words swell to 1.5 times their size, and a phone is narrower than that.
    const fit = Math.min(1, (width - 16) / (text.width * 1.5));
    text.setScale(0.5 * fit);

    scene.tweens.add({
      targets: text,
      scale: (isFinal ? 1.2 : 1) * fit,
      alpha: 1,
      duration: 200,
      ease: 'Back.easeOut',
      onComplete: () => {
        scene.tweens.add({
          targets: text,
          alpha: 0,
          scale: 1.5 * fit,
          duration: isFinal ? 400 : 250,
          delay: isFinal ? 300 : 200,
          onComplete: () => {
            text.destroy();
            i++;
            showNext();
          },
        });
      },
    });

    audio.playClick();
  };

  updateTickers.addOnce('raw', 300, showNext);
}
