import * as Phaser from 'phaser';
import { ACTION_KEYS, type ActionKey, DEFAULT_KEYBINDINGS, DEFAULT_GAMEPAD_BINDINGS } from '../core/actions';
import { getSettingsManager } from '../core/SettingsManager';
import { audio } from '../systems/AudioSystem';
import { t } from '../core/i18n';
import { COLORS_CSS } from '../config';
import { addSceneBackdrop } from './sceneFade';
import { createGameButton } from '../ui/gameButton';
import { fitWidth, flowRows, installMenuScroll } from '../ui/smallScreen';
import { resolveSettingsPalette } from './settingsPalette';
import { formatKeyCode } from '../input/keyCodeDisplay';
import { applyKeyRebind, type RebindSlot } from '../input/applyKeyRebind';
import { applyGamepadRebind } from '../input/applyGamepadRebind';
import {
  resolveSceneReturnTarget,
  returnTargetData,
  type SceneReturnData,
  type SceneReturnTarget,
} from './returnTarget';
import { createDomFocusLayer, type DomFocusLayer } from '../ui/domFocusLayer';
import { bindHubMenuKeyboardNav } from '../ui/hubMenuKeyboardNav';
import { GamepadMenuNav, type GamepadMenuEntry } from '../utils/GamepadMenuNav';
import {
  buildCaptureModeActions,
  buildSettingsInputDomFocusActions,
  type SettingsInputActionLabels,
} from './settingsInputDomFocusActions';

type CaptureKind = 'keyboard' | 'gamepad';

/** Room for the longest action name, and for all four slots of a row, at scale 1. */
const LABEL_W = 130;
const SLOTS_W = 314;

interface CaptureTarget {
  action: ActionKey;
  slot: RebindSlot;
  kind: CaptureKind;
}

/**
 * A1 M3 — keyboard + gamepad remapping scene.
 *
 * Each row has two clickable slot chips (primary / secondary) per action.
 * Click a slot → scene enters capture mode: the next non-ESC `keydown`
 * is written to that slot via `applyKeyRebind` (pure resolver — conflict
 * detection lives there). ESC cancels capture.
 *
 * After every successful rebind the scene restarts so the row text
 * re-renders with the new bindings. Rebinds persist via
 * `SettingsManager.update` so reloading the game picks up the change
 * immediately; the next `InputMapper.refresh()` in whichever scene takes
 * focus rebuilds the Phaser Key objects.
 *
 * T407 — `GamepadMenuNav` + hub keyboard nav mirror the DOM focus layer
 * ordering from `buildSettingsInputDomFocusActions` (ghost hit rects sit
 * above chips for highlight rings without clobbering chip strokes). No
 * nav while a capture is active — the pad resolves binding capture directly.
 */
export class SettingsInputScene extends Phaser.Scene {
  private settingsManager = getSettingsManager();
  private uiScale = 1;
  private capture?: CaptureTarget;
  private statusText?: Phaser.GameObjects.Text;
  /** Button states at the moment gamepad capture entered, so we only
   *  match *new* button presses. Otherwise a held button would instantly
   *  resolve the capture. */
  private captureGamepadBaseline: boolean[] = [];
  private returnTo: SceneReturnTarget = 'MainMenu';
  /** T407 adoption #5 — DOM-visible focus mirror. Re-mounts on every
   *  scene.restart() since `create()` is the single seed point. */
  private domFocusLayer: DomFocusLayer | null = null;
  private gamepadNav: GamepadMenuNav | null = null;
  /** Same order as `buildSettingsInputDomFocusActions` — ghost rects for nav. */
  private t407Entries: GamepadMenuEntry[] = [];
  private hubKeyboardUnbind?: () => void;
  private slotScale = 1;
  /** Scroll position to go back to when a new binding draws the page again. */
  private restartScroll = 0;

  constructor() {
    super({ key: 'SettingsInput' });
  }

  init(data?: SceneReturnData): void {
    this.returnTo = resolveSceneReturnTarget(data?.returnTo);
  }

  create(): void {
    const { width } = this.scale;
    const { uiScale, highContrastUi } = this.settingsManager.load();
    this.uiScale = uiScale;
    this.hubKeyboardUnbind?.();
    this.hubKeyboardUnbind = undefined;
    this.gamepadNav?.destroy();
    this.gamepadNav = null;
    this.domFocusLayer?.destroy();
    this.domFocusLayer = null;
    this.t407Entries = [];
    const palette = resolveSettingsPalette(highContrastUi);

    addSceneBackdrop(this);

    const wrap = { width: (width - 24) / uiScale };
    const title = this.add
      .text(width / 2, 0, t('ui.inputRebind.title'), {
        fontFamily: 'monospace',
        fontSize: '22px',
        color: palette.titleColor,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0)
      .setScale(uiScale);

    const subtitle = this.add
      .text(width / 2, 0, t('ui.inputRebind.subtitle'), {
        fontFamily: 'monospace',
        fontSize: '13px',
        color: palette.subtitleColor,
        align: 'center',
        wordWrap: wrap,
      })
      .setOrigin(0.5, 0)
      .setScale(uiScale);

    const hint = this.add
      .text(width / 2, 0, t('ui.inputRebind.skill_hint'), {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: palette.subtitleColor,
        align: 'center',
        wordWrap: wrap,
      })
      .setOrigin(0.5, 0)
      .setScale(uiScale);
    const headerBottom = flowRows([[title], [subtitle], [hint]], 28, 7);

    // Status line — shows capture prompt / conflict warning. Starts empty.
    // It stays on the screen, and the rows scroll under it.
    this.statusText = this.add
      .text(width / 2, headerBottom + 6, '', {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#ffd08a',
        align: 'center',
        wordWrap: wrap,
      })
      .setOrigin(0.5, 0)
      .setScale(uiScale)
      .setBackgroundColor(COLORS_CSS.BLACK)
      .setScrollFactor(0)
      .setDepth(30);

    // Where a label and its slots do not fit side by side, the slots go under it.
    const slotX = Math.round(width * 0.4);
    const stacked = slotX - 41 * uiScale < 40 + LABEL_W * uiScale || slotX + 278 * uiScale > width - 8;
    this.slotScale = stacked ? Math.min(uiScale, (width - 32) / SLOTS_W) : uiScale;
    let y = headerBottom + 6 + Math.round(24 * uiScale);
    for (const action of ACTION_KEYS) {
      this.renderActionRow(action, y, stacked, palette);
      y += stacked ? Math.round(24 * uiScale + 40 * this.slotScale) : Math.round(48 * uiScale);
    }

    // The reset button sits beside BACK, or over it where they would touch.
    const besideBack = width / 2 + 110 * uiScale + 8 < width - 150 - 65 * uiScale;
    const resetY = y + Math.round(21 * uiScale) + 7;
    const backY = besideBack ? resetY : resetY + Math.round(48 * uiScale);
    this.renderResetChip(besideBack ? width - 150 : width / 2, resetY);
    this.renderBackButton(backY, uiScale);
    installMenuScroll(this, { contentBottom: backY + 21 * uiScale + 12, start: this.restartScroll });
    this.restartScroll = 0;

    // Global keyboard capture for rebinds.
    this.input.keyboard?.on('keydown', this.onKeydown);

    // T407 — DOM focus mirror + gamepad / hub keyboard nav.
    this.mountT407FocusStack();

    this.events.off(Phaser.Scenes.Events.SHUTDOWN, this.handleSettingsInputShutdown, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleSettingsInputShutdown, this);
  }

  /** Draws the page again with the new bindings, at the place the player had scrolled to. */
  private restartInPlace(): void {
    this.restartScroll = this.cameras.main.scrollY;
    this.scene.restart(returnTargetData(this.returnTo));
  }

  private readonly handleSettingsInputShutdown = (): void => {
    this.hubKeyboardUnbind?.();
    this.hubKeyboardUnbind = undefined;
    this.gamepadNav?.destroy();
    this.gamepadNav = null;
    this.domFocusLayer?.destroy();
    this.domFocusLayer = null;
  };

  private renderActionRow(
    action: ActionKey,
    y: number,
    stacked: boolean,
    palette: ReturnType<typeof resolveSettingsPalette>,
  ): void {
    const { width } = this.scale;
    const { keyBindings, gamepadBindings } = this.settingsManager.load();
    const key = keyBindings[action];
    const pad = gamepadBindings[action];

    const s = this.slotScale;
    const slotX = stacked ? 16 + 41 * s : Math.round(width * 0.4);
    const labelX = stacked ? 16 : 40;
    const label = this.add
      .text(labelX, y, t(`ui.inputRebind.action.${action}`), {
        fontFamily: 'monospace',
        fontSize: '14px',
        color: palette.labelColor,
      })
      .setScale(this.uiScale);
    fitWidth(label, stacked ? width - 32 : slotX - 41 * s - 8 - labelX);

    const slotY = stacked ? y + 22 * this.uiScale + 13 * s : y + 10 * this.uiScale;
    this.renderKeySlotChip(action, 'primary', key.primary, slotX, slotY);
    this.renderKeySlotChip(action, 'secondary', key.secondary ?? '', slotX + 90 * s, slotY);

    // Gamepad chips only render for actions with a default gamepad
    // binding (dash + pause). Movement actions rely on sticks / D-pad.
    if (pad) {
      this.renderGamepadSlotChip(action, 'primary', pad.primary, slotX + 185 * s, slotY);
      this.renderGamepadSlotChip(
        action,
        'secondary',
        pad.secondary ?? null,
        slotX + 245 * s,
        slotY,
      );
    }
  }

  private renderKeySlotChip(
    action: ActionKey,
    slot: RebindSlot,
    code: string,
    x: number,
    y: number,
  ): void {
    const capturing =
      this.capture?.action === action
      && this.capture.slot === slot
      && this.capture.kind === 'keyboard';
    const label = capturing
      ? '…'
      : code
        ? formatKeyCode(code)
        : t('ui.inputRebind.unbound');
    this.drawSlotChip(x, y, 82, label, capturing, () => this.beginCapture(action, slot, 'keyboard'));
  }

  private renderGamepadSlotChip(
    action: ActionKey,
    slot: RebindSlot,
    button: number | null,
    x: number,
    y: number,
  ): void {
    const capturing =
      this.capture?.action === action
      && this.capture.slot === slot
      && this.capture.kind === 'gamepad';
    const label = capturing
      ? '…'
      : button != null
        ? `${t('ui.inputRebind.gamepadPrefix')} ${button}`
        : t('ui.inputRebind.unbound');
    this.drawSlotChip(x, y, 56, label, capturing, () => this.beginCapture(action, slot, 'gamepad'));
  }

  private drawSlotChip(
    cx: number,
    cy: number,
    w: number,
    label: string,
    capturing: boolean,
    onClick: () => void,
  ): void {
    const chipH = 26;
    const chip = this.add
      .rectangle(cx, cy, w, chipH, capturing ? 0x6a4a2a : 0x2d3e5a, 1)
      .setStrokeStyle(1.5, capturing ? 0xffaa55 : 0x4a6a8a, 0.9)
      .setInteractive({ useHandCursor: true })
      .setDepth(1);
    chip.setScale(this.slotScale);

    const txt = this.add
      .text(cx, cy, label, {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: capturing ? '#ffd08a' : '#c8d4ea',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setScale(this.slotScale)
      .setDepth(4);
    fitWidth(txt, (w - 6) * this.slotScale);

    chip.on('pointerdown', onClick);
    txt.setInteractive({ useHandCursor: true });
    txt.on('pointerdown', onClick);

    const ring = 3;
    const ghost = this.add
      .rectangle(cx, cy, w + ring * 2, chipH + ring * 2, 0x000000, 0.0001)
      .setStrokeStyle(0)
      .setDepth(2);
    ghost.setScale(this.slotScale);
    this.t407Entries.push({ rect: ghost, activate: onClick });
  }

  private beginCapture(action: ActionKey, slot: RebindSlot, kind: CaptureKind): void {
    if (this.capture) return;
    audio.playClick();
    this.capture = { action, slot, kind };
    if (kind === 'gamepad') {
      const pad = this.input.gamepad?.pad1;
      this.captureGamepadBaseline = pad?.buttons.map((b) => b.pressed) ?? [];
    }
    this.statusText?.setText(t('ui.inputRebind.rebind_hint'));
    this.mountT407FocusStack();
  }

  private renderResetChip(cx: number, y: number): void {
    // P3.6 — drop the custom fill / text-colour overrides so the RESET
    // chip inherits the standard 'secondary' tier styling (matches BACK
    // pill). Pre-fix the chip looked borderless / tacked on next to the
    // framed BACK button.
    const { rect, label } = createGameButton(this, {
      x: cx,
      y,
      width: 130,
      height: 34,
      label: t('ui.inputRebind.reset_defaults'),
      tier: 'secondary',
      fontSize: '12px',
      uiScale: this.uiScale,
    });
    rect.setScale(this.uiScale);
    label.setScale(this.uiScale);
    rect.on('pointerdown', () => this.activateReset());

    const ring = 3;
    const ghost = this.add
      .rectangle(rect.x, rect.y, rect.displayWidth + ring * 2, rect.displayHeight + ring * 2, 0x000000, 0.0001)
      .setStrokeStyle(0)
      .setDepth(rect.depth + 3);
    this.t407Entries.push({ rect: ghost, activate: () => this.activateReset() });
  }

  private renderBackButton(y: number, uiScale: number): void {
    const { width } = this.scale;
    const { rect: back, label: backLabel } = createGameButton(this, {
      x: width / 2,
      y,
      width: 220,
      height: 42,
      label: t('ui.settings.back'),
      tier: 'tertiary',
      fontSize: '16px',
      uiScale,
    });
    back.setScale(uiScale);
    backLabel.setScale(uiScale);
    back.on('pointerdown', () => this.activateBack());

    const ring = 3;
    const ghost = this.add
      .rectangle(back.x, back.y, back.displayWidth + ring * 2, back.displayHeight + ring * 2, 0x000000, 0.0001)
      .setStrokeStyle(0)
      .setDepth(back.depth + 3);
    this.t407Entries.push({ rect: ghost, activate: () => this.activateBack() });
  }

  /** Reset action shared by visible chip + DOM focus mirror. */
  private activateReset(): void {
    audio.playClick();
    this.resetToDefaults();
    this.scene.restart(returnTargetData(this.returnTo));
  }

  /** Back action shared by visible button + DOM focus mirror. */
  private activateBack(): void {
    audio.playClick();
    this.scene.start('Settings', returnTargetData(this.returnTo));
  }

  private onKeydown = (e: KeyboardEvent): void => {
    if (!this.capture) return;
    if (e.code === 'Escape') {
      this.capture = undefined;
      this.statusText?.setText('');
      this.restartInPlace();
      return;
    }
    // ESC cancels all captures; keyboard events only drive keyboard captures.
    if (this.capture.kind !== 'keyboard') return;
    const { keyBindings } = this.settingsManager.load();
    const result = applyKeyRebind(keyBindings, this.capture.action, this.capture.slot, e.code);
    if (result.conflict) {
      const conflictAction = t(`ui.inputRebind.action.${result.conflict}`);
      this.statusText?.setText(`${t('ui.inputRebind.conflict_warning')} (${conflictAction})`);
      this.capture = undefined;
      this.mountT407FocusStack();
      return;
    }
    this.settingsManager.update((cur) => ({ ...cur, keyBindings: result.bindings }));
    audio.playClick();
    this.capture = undefined;
    this.statusText?.setText('');
    this.restartInPlace();
  };

  update(): void {
    if (!this.capture || this.capture.kind !== 'gamepad') return;
    const pad = this.input.gamepad?.pad1;
    if (!pad?.connected) return;
    for (let i = 0; i < pad.buttons.length; i++) {
      const pressed = pad.buttons[i].pressed;
      const wasPressed = this.captureGamepadBaseline[i] === true;
      if (pressed && !wasPressed) {
        this.resolveGamepadCapture(i);
        return;
      }
    }
  }

  private resolveGamepadCapture(button: number): void {
    if (!this.capture) return;
    const { gamepadBindings } = this.settingsManager.load();
    const result = applyGamepadRebind(
      gamepadBindings,
      this.capture.action,
      this.capture.slot,
      button,
    );
    if (result.conflict) {
      const conflictAction = t(`ui.inputRebind.action.${result.conflict}`);
      this.statusText?.setText(`${t('ui.inputRebind.conflict_warning')} (${conflictAction})`);
      this.capture = undefined;
      this.mountT407FocusStack();
      return;
    }
    this.settingsManager.update((cur) => ({ ...cur, gamepadBindings: result.bindings }));
    audio.playClick();
    this.capture = undefined;
    this.statusText?.setText('');
    this.restartInPlace();
  }

  /** Reset all bindings to defaults. Exposed for tests + UI chip. */
  resetToDefaults(): void {
    this.settingsManager.update((cur) => ({
      ...cur,
      keyBindings: structuredClone(DEFAULT_KEYBINDINGS),
      gamepadBindings: structuredClone(DEFAULT_GAMEPAD_BINDINGS),
    }));
  }

  /**
   * T407 adoption #5 — resolve the i18n chrome strings the helper needs
   * once per render. Kept private so the helper can stay Phaser-free.
   */
  private resolveChromeLabels(): SettingsInputActionLabels {
    return {
      action: t('ui.inputRebind.title'),
      primary: t('ui.inputRebind.a11y.slot_primary'),
      secondary: t('ui.inputRebind.a11y.slot_secondary'),
      keyboard: t('ui.inputRebind.a11y.kind_keyboard'),
      gamepad: t('ui.inputRebind.a11y.kind_gamepad'),
      unbound: t('ui.inputRebind.unbound_a11y'),
      gamepadPrefix: t('ui.inputRebind.gamepadPrefix'),
      reset: t('ui.inputRebind.reset_defaults'),
      back: t('ui.settings.back'),
      captureKeyboard: t('ui.inputRebind.a11y.capture_keyboard'),
      captureGamepad: t('ui.inputRebind.a11y.capture_gamepad'),
    };
  }

  private resolveActionLabels(): Record<ActionKey, string> {
    const out = {} as Record<ActionKey, string>;
    for (const action of ACTION_KEYS) {
      out[action] = t(`ui.inputRebind.action.${action}`);
    }
    return out;
  }

  /**
   * T407 — mount DOM focus mirror + `GamepadMenuNav` + hub keyboard nav.
   * Capture mode mounts DOM announcement only (no menu nav — pad resolves
   * binding capture in `update()`).
   */
  private mountT407FocusStack(): void {
    this.hubKeyboardUnbind?.();
    this.hubKeyboardUnbind = undefined;
    this.gamepadNav?.destroy();
    this.gamepadNav = null;
    this.domFocusLayer?.destroy();
    this.domFocusLayer = null;

    const chrome = this.resolveChromeLabels();
    const labels = this.resolveActionLabels();

    if (this.capture) {
      const cap = this.capture;
      if (typeof document !== 'undefined') {
        this.domFocusLayer = createDomFocusLayer({
          id: 'whs-settings-input-focus-layer',
          label: t('ui.inputRebind.title'),
          description: t('ui.inputRebind.subtitle'),
          role: 'group',
          actions: buildCaptureModeActions({
            action: cap.action,
            slot: cap.slot,
            kind: cap.kind,
            actionLabel: labels[cap.action],
            chrome,
          }),
        });
      }
      return;
    }

    const { keyBindings, gamepadBindings } = this.settingsManager.load();
    const actions = buildSettingsInputDomFocusActions({
      actions: ACTION_KEYS,
      keyBindings,
      gamepadBindings,
      labels,
      chrome,
      formatKeyCode,
      onActivateSlot: (action, slot, kind) => {
        this.beginCapture(action, slot, kind);
      },
      onActivateReset: () => this.activateReset(),
      onActivateBack: () => this.activateBack(),
    });

    if (typeof document !== 'undefined') {
      this.domFocusLayer = createDomFocusLayer({
        id: 'whs-settings-input-focus-layer',
        label: t('ui.inputRebind.title'),
        description: t('ui.inputRebind.subtitle'),
        role: 'group',
        actions,
        initialFocusIndex: 0,
        onFocusIndexChange: (index) => {
          this.gamepadNav?.syncExternalIndex(index);
        },
      });
    }

    const entries = this.t407Entries.filter((e) => e.rect.active);
    this.gamepadNav = new GamepadMenuNav(this, entries, {
      onHighlightChange: (i) => {
        this.domFocusLayer?.setFocusedIndex(i);
      },
    });
    this.domFocusLayer?.setFocusedIndex(this.gamepadNav.getIndex());

    this.hubKeyboardUnbind = bindHubMenuKeyboardNav(this, () => this.gamepadNav);
  }
}
