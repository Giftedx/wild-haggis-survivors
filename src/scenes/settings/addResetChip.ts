/**
 * Reset-to-defaults chip — body extracted from
 * SettingsScene.addResetChip. Quiet secondary-tier button on the BACK
 * row (right side); click clears persisted settings and restarts the
 * scene so every slider/toggle visibly snaps back.
 *
 * Owns its own y coordinate (not from ctx.takeRowY) — sits inline with
 * the BACK button rather than claiming a fresh row.
 */
import { audio } from '../../systems/AudioSystem';
import { t } from '../../core/i18n';
import { createGameButton } from '../../ui/gameButton';
import { fitWidth } from '../../ui/smallScreen';
import { performSettingsReset } from '../settingsResetAction';
import type { SettingsManager } from '../../core/SettingsManager';
import type { SettingsRowContext } from './rowContext';

export interface AddResetChipDeps {
  /** Y coordinate inline with the BACK button. */
  y: number;
  /** The bottom bar stays on screen while the rows scroll. */
  pinned: { x: number; scale: number };
  settingsManager: Pick<SettingsManager, 'reset' | 'load'>;
  /** Restart fn — called after `performSettingsReset` flushes defaults. */
  restartScene: () => void;
}

export function addResetChip(ctx: SettingsRowContext, deps: AddResetChipDeps): void {
  const narrow = ctx.isNarrowLayout();
  const chipW = narrow ? 84 : 110;
  const chipH = 32;
  const { rect: btn, label: txt } = createGameButton(ctx.scene, {
    x: deps.pinned.x,
    y: deps.y,
    width: chipW,
    height: chipH,
    label: t('ui.settings.reset_action'),
    tier: 'secondary',
    fontSize: narrow ? '11px' : '13px',
    uiScale: ctx.uiScale,
    fillOverride: 0x2a2430,
    hoverOverride: 0x3a3040,
    textColorOverride: '#c8b8d4',
  });
  btn.setStrokeStyle(1.5, 0x5a4e64, 0.9);
  btn.setScale(deps.pinned.scale).setDepth(21).setScrollFactor(0);
  fitWidth(txt.setScale(deps.pinned.scale), btn.displayWidth - 8).setDepth(22).setScrollFactor(0);

  const doReset = () => {
    audio.playClick();
    performSettingsReset({
      settingsManager: deps.settingsManager,
      restartScene: deps.restartScene,
    });
  };

  btn.on('pointerdown', doReset);
  txt.setInteractive({ useHandCursor: true });
  txt.on('pointerdown', doReset);

  const mark = ctx.scene.add
    .rectangle(btn.x, deps.y, btn.displayWidth + 10, btn.displayHeight + 6, 0x000000, 0)
    .setStrokeStyle(0)
    .setScrollFactor(0)
    .setDepth(23);
  ctx.gpRows.push({
    kind: 'toggle',
    toggle: doReset,
    mark,
  });
  const resetLabel = t('ui.settings.reset_action');
  ctx.domRowSyncs.push(() => ({
    id: 'launch-reset',
    kind: 'launch',
    label: resetLabel,
    onActivate: doReset,
  }));
}
