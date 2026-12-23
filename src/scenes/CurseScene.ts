import * as Phaser from 'phaser';
import { COLORS, COLORS_CSS } from '../config';
import { t } from '../core/i18n';
import { audio } from '../systems/AudioSystem';
import { getSettingsManager } from '../core/SettingsManager';
import { CURSES, type CurseKey } from '../data/curses';
import { loadSave } from '../utils/save';
import { listCursesBested } from '../ui/chronicleAggregates';
import { curseTileRowLayout, tileXForIndex, resolveCurseTileBestedStyle } from './curseTileLayout';
import { createGameButton } from '../ui/gameButton';
import { brightenColor } from '../utils/brightenColor';
import { clickToScene } from './clickToScene';
import { stopAmbientWindOnShutdown } from './stopAmbientWindOnShutdown';
import { createBackButtonWithLabel } from './createBackButton';
import { addSceneFadeIn, addSceneBackdrop } from './sceneFade';
import { sceneHeaderTextStyle } from './sceneHeaderStyle';
import { textStyle } from '../ui/typography';
import { fitWidth, flowRows, flowTiles, installMenuScroll, isTightLayout, showInMenu, tileGrid, type Tile } from '../ui/smallScreen';
import {
  firstEnabledModalFocusIndex,
  moveModalFocusIndex,
  type ModalFocusEntry,
} from '../ui/modalFocus';
import { createDomFocusLayer, type DomFocusLayer } from '../ui/domFocusLayer';
import { buildCurseDomFocusActions } from './curseDomFocusActions';

/** Tile entry with the data needed to wire keyboard + gamepad focus. */
interface CurseTileFocusEntry extends ModalFocusEntry {
  readonly bg: Phaser.GameObjects.Rectangle;
  readonly accentColor: number;
  readonly idleAlpha: number;
  readonly onPick: () => void;
}

/**
 * Curse picker — interstitial between loadout and run. The player may pick
 * one curse (trading difficulty for gold) or skip with "A CLEAN RUN".
 * State is passed downstream via the GameScene init payload
 * (`scene.start('Game', { curseKey })`); GameScene.create() consumes it
 * exactly once. T303 replaced the prior module-level singleton.
 *
 * Layout: 5 tiles in a single row along the bottom half (4 curses + the
 * "clean run" escape tile at the end). At 800×600 that gives each tile
 * ~148px wide — enough room for title, description, and the "+X% gold" chip.
 *
 * Non-goals: curse stacking, random curse rolls, per-curse unlocks.
 * Everything is visible from the first run — discoverability over gating.
 */
export class CurseScene extends Phaser.Scene {
  private tileEntries: CurseTileFocusEntry[] = [];
  private focusedTileIndex = -1;
  /** What the DOM focus layer's entries after the tiles point at. */
  private footerButtons: Phaser.GameObjects.Rectangle[] = [];
  private keyHandler?: (e: KeyboardEvent) => void;
  private gamepadUpdateHandler: (() => void) | null = null;
  private prevPadBack = false;
  private prevPadForward = false;
  private prevPadConfirm = false;
  /**
   * T407 — DOM-visible focus mirror. Visually hidden (1×1 clipped div)
   * but readable by screen readers + Tab-focusable. Mirrors the Phaser
   * tile state so assistive-tech users hear what is selected and can
   * activate any tile / Back without a working mouse.
   */
  private domFocusLayer: DomFocusLayer | null = null;

  constructor() {
    super({ key: 'Curse' });
  }

  create(): void {
    this.tileEntries = [];
    this.focusedTileIndex = -1;
    this.prevPadBack = this.prevPadForward = this.prevPadConfirm = false;

    const { width, height } = this.scale;
    const { uiScale, highContrastUi } = getSettingsManager().load();

    const tight = isTightLayout(width, height, uiScale);

    addSceneBackdrop(this);
    // Purple-wine wash at the top — curses have a darker tone than the amber Chronicle.
    this.add.rectangle(width / 2, 30, width, 60, 0x5a2a4a, 0.08);

    audio.startAmbientWind();
    addSceneFadeIn(this);

    // ── Header ──
    const title = this.add
      .text(width / 2, 40, t('ui.curseScene.title'),
        sceneHeaderTextStyle(highContrastUi ? '#ffbadc' : '#e8a0c6'))
      .setOrigin(0.5)
      .setScale(uiScale);

    const subtitle = this.add
      .text(width / 2, 76, t('ui.curseScene.subtitle'),
        textStyle('subtitle', {
          color: COLORS_CSS.CURSE_MAUVE,
          align: 'center',
          ...(tight ? { wordWrap: { width: (width - 24) / uiScale } } : {}),
        }),
      )
      .setOrigin(0.5)
      .setScale(uiScale);

    // ── Tile grid: N curses + 1 "clean run" tile in one row ──
    // A phone wraps the row into as many readable columns as fit.
    const row = curseTileRowLayout(width, CURSES.length);
    const grid = tight ? tileGrid(width, row.tilesInRow, 240 * uiScale, 14, 10) : null;
    const { tileH, tileY } = row;
    const tileW = grid?.tileW ?? row.tileW;
    const tileX = (i: number): number => grid?.centerXs[i] ?? tileXForIndex(row.startX, i, tileW);
    const tiles: Tile[] = [];

    // BESTED markers — surface curse-roster progress at the point of
    // choice so players can see at-a-glance which curses they've yet
    // to beat. Reads gameplay save's runHistory (capped FIFO window).
    const besteredKeys = listCursesBested(loadSave().runHistory);

    CURSES.forEach((curse, i) => {
      const entry = this.drawCurseTile(tileX(i), tileY, tileW, tileH, uiScale, {
        titleKey: curse.nameKey,
        descKey: curse.descKey,
        goldPct: curse.goldBonusPct,
        pickLabelKey: 'ui.curseScene.pick',
        accentColor: 0xb35287,
        bested: besteredKeys.has(curse.key),
        onPick: () => this.commitCurse(curse.key),
      });
      this.registerTileEntry(entry, i);
      tiles.push(entry);
    });

    // Clean-run tile — last in the row, distinct tint so it reads as the
    // opt-out rather than one-of-the-curses.
    const cleanEntry = this.drawCurseTile(tileX(CURSES.length), tileY, tileW, tileH, uiScale, {
      titleKey: 'ui.curseScene.none_title',
      descKey: 'ui.curseScene.none_desc',
      goldPct: null,
      pickLabelKey: 'ui.curseScene.pick_none',
      accentColor: 0x4a6a9e,
      bested: false,
      onPick: () => this.commitCurse(null),
    });
    this.registerTileEntry(cleanEntry, CURSES.length);
    tiles.push(cleanEntry);

    this.focusedTileIndex = firstEnabledModalFocusIndex(this.tileEntries);
    this.applyTileFocus();
    this.installKeyboardShortcuts();
    this.installGamepadShortcuts();

    // ── Sporran Deck opt-in ──
    // S1 Phase 1 — the Sporran picker is a parallel pre-run path: the
    // player draws 7 cards and keeps 3 instead of picking a single
    // curse. Surfaced here as a quiet secondary-tier link so first-run
    // players see the existing curse flow first, with the deck as an
    // adjacent option rather than a competing modal.
    const sporranLinkY = height - 70;
    const { rect: sporranBtn, label: sporranLabel } = createGameButton(this, {
      x: width / 2, y: sporranLinkY, width: Math.min(280, (width - 24) / uiScale), height: 36,
      label: t('sporran.draw_link'), tier: 'secondary', fontSize: '15px', uiScale,
    });
    sporranBtn.setScale(uiScale);
    sporranLabel.setScale(uiScale);
    const goSporran = (): void => {
      audio.playClick();
      this.scene.start('Sporran');
    };
    sporranBtn.on('pointerdown', goSporran);
    // Sub-line under the link explaining what the deck does. Quiet,
    // hearth-warm — this is an *option*, not a CTA.
    const sporranDesc = this.add
      .text(width / 2, sporranLinkY + Math.round(24 * uiScale), t('sporran.draw_link_desc'),
        textStyle('small', {
          color: COLORS_CSS.COOL_GREY,
          align: 'center',
          ...(tight ? { wordWrap: { width: (width - 24) / uiScale } } : {}),
        }),
      )
      .setOrigin(0.5)
      .setScale(uiScale);

    // ── Back ──
    const backY = height - 22;
    const { rect: backBtn, label: backLabel } = createBackButtonWithLabel(this, {
      x: width / 2, y: backY, width: 180, height: 30,
      label: t('ui.curseScene.back'), fontSize: '14px', uiScale,
    });
    const goBack = clickToScene(this, 'Menu');
    backBtn.on('pointerdown', goBack);

    this.input.keyboard?.on('keydown-ESC', goBack);

    this.footerButtons = [backBtn];
    if (grid) {
      fitWidth(title, width - 16);
      fitWidth(sporranLabel, sporranBtn.displayWidth - 12);
      const headerBottom = flowRows([[title], [subtitle]], 16, 6);
      const tilesBottom = flowTiles(tiles, grid.cols, headerBottom + 12, 10);
      const footer = [[sporranBtn, sporranLabel], [sporranDesc], [backBtn, backLabel]];
      installMenuScroll(this, { contentBottom: flowRows(footer, tilesBottom + 16, 10) + 12 });
    }

    // T407 — install the DOM-visible focus mirror after all tile entries
    // and the Back action exist. The mirror is read-only from Phaser's
    // perspective: when the user navigates via DOM (screen-reader Tab,
    // arrow keys inside the layer), `onFocusChange` mirrors the index
    // back into `focusedTileIndex` so the visible Phaser stroke moves
    // with assistive-tech focus.
    this.installDomFocusLayer({ goBack });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.uninstallKeyboardShortcuts();
      this.uninstallGamepadShortcuts();
      this.uninstallDomFocusLayer();
    });

    stopAmbientWindOnShutdown(this);
  }

  private registerTileEntry(
    entry: CurseTileFocusEntry,
    index: number,
  ): void {
    this.tileEntries.push(entry);
    entry.bg.on('pointerover', () => {
      this.focusedTileIndex = index;
      this.applyTileFocus();
    });
    entry.bg.on('pointerout', () => this.applyTileFocus());
  }

  private installKeyboardShortcuts(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) return;
    this.keyHandler = (e: KeyboardEvent) => {
      const digit = parseInt(e.key, 10);
      if (Number.isFinite(digit) && digit >= 1 && digit <= this.tileEntries.length) {
        const entry = this.tileEntries[digit - 1];
        if (entry && !entry.disabled) {
          e.preventDefault();
          this.focusedTileIndex = digit - 1;
          this.applyTileFocus();
          entry.onPick();
        }
        return;
      }
      if (
        e.key === 'ArrowLeft' || e.key === 'ArrowUp'
        || (e.key === 'Tab' && e.shiftKey)
      ) {
        e.preventDefault();
        this.moveTileFocus(-1);
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'Tab') {
        e.preventDefault();
        this.moveTileFocus(1);
        return;
      }
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      this.activateFocusedTile();
    };
    keyboard.on('keydown', this.keyHandler);
  }

  private uninstallKeyboardShortcuts(): void {
    if (!this.keyHandler) return;
    this.input.keyboard?.off('keydown', this.keyHandler);
    this.keyHandler = undefined;
  }

  private installGamepadShortcuts(): void {
    this.uninstallGamepadShortcuts();
    this.gamepadUpdateHandler = () => {
      const pad = this.input.gamepad?.pad1;
      if (!pad?.connected) {
        this.prevPadBack = this.prevPadForward = this.prevPadConfirm = false;
        return;
      }
      const back = pad.left || pad.up || pad.leftStick.x < -0.5 || pad.leftStick.y < -0.5;
      const forward = pad.right || pad.down || pad.leftStick.x > 0.5 || pad.leftStick.y > 0.5;
      const confirm = pad.buttons[0]?.pressed === true || pad.buttons[9]?.pressed === true;
      if (back && !this.prevPadBack) this.moveTileFocus(-1);
      if (forward && !this.prevPadForward) this.moveTileFocus(1);
      if (confirm && !this.prevPadConfirm) this.activateFocusedTile();
      this.prevPadBack = back;
      this.prevPadForward = forward;
      this.prevPadConfirm = confirm;
    };
    this.events.on('update', this.gamepadUpdateHandler);
  }

  private uninstallGamepadShortcuts(): void {
    if (!this.gamepadUpdateHandler) return;
    this.events.off('update', this.gamepadUpdateHandler);
    this.gamepadUpdateHandler = null;
  }

  private moveTileFocus(direction: -1 | 1): void {
    this.focusedTileIndex = moveModalFocusIndex(
      this.tileEntries,
      this.focusedTileIndex,
      direction,
    );
    this.applyTileFocus();
    this.showFocused(this.focusedTileIndex);
  }

  private showFocused(index: number): void {
    const target = this.tileEntries[index]?.bg ?? this.footerButtons[index - this.tileEntries.length];
    if (target) showInMenu(this, target);
  }

  private activateFocusedTile(): void {
    const entry = this.tileEntries[this.focusedTileIndex];
    if (!entry || entry.disabled) return;
    entry.onPick();
  }

  private applyTileFocus(): void {
    for (let i = 0; i < this.tileEntries.length; i++) {
      const entry = this.tileEntries[i]!;
      if (i === this.focusedTileIndex) {
        entry.bg.setStrokeStyle(3, 0xffe080, 1);
      } else {
        entry.bg.setStrokeStyle(2, entry.accentColor, entry.idleAlpha);
      }
    }
    // Keep the DOM focus mirror in lockstep with the visible Phaser
    // cursor so assistive tech announces the same row the user sees.
    // Indices < tileEntries.length map to the matching DOM tile button;
    // the trailing Back DOM action is reached by Tab past the tiles.
    if (this.domFocusLayer && this.focusedTileIndex >= 0 && this.focusedTileIndex < this.tileEntries.length) {
      this.domFocusLayer.setFocusedIndex(this.focusedTileIndex);
    }
  }

  private installDomFocusLayer(callbacks: { goBack: () => void }): void {
    if (typeof document === 'undefined') return;
    const actions = buildCurseDomFocusActions({
      onPickCurse: (key) => this.commitCurse(key),
      onPickClean: () => this.commitCurse(null),
      onBack: callbacks.goBack,
      onFocusChange: (index) => {
        if (index < 0 || index >= this.tileEntries.length) return;
        const entry = this.tileEntries[index];
        if (!entry || entry.disabled) return;
        this.focusedTileIndex = index;
        // applyTileFocus would re-call setFocusedIndex on the layer
        // (stable since the index is already current); re-render the
        // Phaser strokes only.
        for (let i = 0; i < this.tileEntries.length; i++) {
          const e = this.tileEntries[i]!;
          e.bg.setStrokeStyle(
            i === this.focusedTileIndex ? 3 : 2,
            i === this.focusedTileIndex ? 0xffe080 : e.accentColor,
            i === this.focusedTileIndex ? 1 : e.idleAlpha,
          );
        }
      },
    });
    this.domFocusLayer = createDomFocusLayer({
      id: 'whs-curse-focus-layer',
      label: t('ui.curseScene.title'),
      description: t('ui.curseScene.subtitle'),
      role: 'group',
      actions,
      initialFocusIndex: this.focusedTileIndex >= 0 ? this.focusedTileIndex : 0,
      onFocusIndexChange: (index) => {
        // Forward the index into our actions handler so onFocusChange
        // (defined in the actions builder above) updates Phaser state.
        const action = actions[index];
        if (!action) return;
        // The action's onFocus is a no-op by design — onFocusIndexChange
        // is the canonical channel for index sync.
        if (index < this.tileEntries.length) {
          this.focusedTileIndex = index;
        }
        this.showFocused(index);
      },
    });
  }

  private uninstallDomFocusLayer(): void {
    this.domFocusLayer?.destroy();
    this.domFocusLayer = null;
  }

  /**
   * Curse selection rides the GameScene init payload directly so a stale
   * pick can't survive an abandoned Curse→Menu→Curse cycle (T303 — the
   * pre-existing module singleton was a known cross-run bleed seam).
   */
  private commitCurse(key: CurseKey | null): void {
    audio.playClick();
    this.scene.start('Game', { curseKey: key });
  }

  private drawCurseTile(
    cx: number,
    cy: number,
    w: number,
    h: number,
    uiScale: number,
    opts: {
      titleKey: string;
      descKey: string;
      /** null means "no gold chip" — used by the clean-run tile. */
      goldPct: number | null;
      pickLabelKey: string;
      accentColor: number;
      /** True when the player has already won at least one run with this curse. */
      bested: boolean;
      onPick: () => void;
    },
  ): CurseTileFocusEntry & Tile {
    // Tile background — bested tiles get a slightly warmer fill + brighter
    // border so the conquered ones read as a settled "trophy" state.
    const bestedStyle = resolveCurseTileBestedStyle(opts.bested);
    const bg = this.add
      .rectangle(cx, cy, w, h, bestedStyle.fillColor, 0.92)
      .setStrokeStyle(2, opts.accentColor, bestedStyle.borderAlpha)
      .setInteractive({ useHandCursor: true });
    // Whole-tile click — convenient hit target outside the inner PICK button.
    bg.on('pointerdown', opts.onPick);

    // BESTED ribbon — top-right corner, only on tiles the player has won.
    const heading: Phaser.GameObjects.Text[] = [];
    if (opts.bested) {
      const badgeX = cx + w / 2 - 6;
      const badgeY = cy - h / 2 + 6;
      heading.push(this.add
        .text(badgeX, badgeY, t('ui.curseScene.bested_badge'), {
          ...textStyle('small', { color: COLORS_CSS.WHISKY_GOLD }),
          backgroundColor: '#3a2c14',
          padding: { left: 4, right: 4, top: 2, bottom: 2 },
        })
        .setOrigin(1, 0)
        .setScale(uiScale)
        .setDepth(2));
    }

    // Title — wrap divided by uiScale so scaled text respects tile edges
    // at high comfort settings (1.4x would otherwise render ~2x past the
    // tile width since setScale multiplies the pre-wrapped bounds). Top-
    // edge Y also scales so the scaled 2-line title doesn't overlap the
    // gold chip (16px * 1.4 * 2 lines = 45px height at 1.4x, which at the
    // old +26 offset crashed into the chip sitting 50px below).
    const title = this.add
      .text(cx, cy - h / 2 + Math.round(26 * uiScale), t(opts.titleKey),
        textStyle('label', { color: COLORS_CSS.WARM_TAN, align: 'center', wordWrap: { width: (w - 16) / Math.max(1, uiScale) } }),
      )
      .setOrigin(0.5, 0)
      .setScale(uiScale);

    // Gold chip (curse tiles only) — Y scaled from top edge so it tracks
    // the scaled title below it.
    const chip: Array<Phaser.GameObjects.Rectangle | Phaser.GameObjects.Text> = [];
    if (opts.goldPct !== null) {
      const chipY = cy - h / 2 + Math.round(76 * uiScale);
      chip.push(this.add
        .rectangle(cx, chipY, w - 24, 22, 0x3a2c14, 1)
        .setStrokeStyle(1, COLORS.WHISKY_GOLD, 0.9));
      chip.push(this.add
        .text(cx, chipY, t('ui.curseScene.gold_chip', { pct: opts.goldPct }),
          textStyle('small', { color: COLORS_CSS.WHISKY_GOLD }),
        )
        .setOrigin(0.5)
        .setScale(uiScale));
    }

    // Description — wraps within the tile; positioned in the middle so it
    // reads under the title/chip without crowding the pick button. Y offset
    // from cy stays proportional to uiScale so the scaled desc block sits
    // with the same visual weight relative to tile center.
    const descY = cy - Math.round(12 * uiScale);
    const desc = this.add
      .text(cx, descY, t(opts.descKey),
        textStyle('small', { color: COLORS_CSS.COOL_GREY, align: 'center', wordWrap: { width: (w - 18) / Math.max(1, uiScale) } }),
      )
      .setOrigin(0.5)
      .setScale(uiScale);

    // Pick button (bottom of tile) — bottom-edge offset scales so the
    // button doesn't float too high or clip the tile floor at 1.4x.
    const btnY = cy + h / 2 - Math.round(26 * uiScale);
    const { rect: btn, label: btnLabel } = createGameButton(this, {
      x: cx, y: btnY, width: w - 24, height: 32,
      label: t(opts.pickLabelKey), tier: 'primary',
      fontSize: '12px',
      fillOverride: opts.accentColor,
      hoverOverride: brightenColor(opts.accentColor, 15),
    });
    btnLabel.setScale(uiScale);
    btn.on('pointerdown', opts.onPick);

    return {
      bg,
      accentColor: opts.accentColor,
      idleAlpha: bestedStyle.borderAlpha,
      onPick: opts.onPick,
      rows: [heading, [title], chip, [desc], [btn, btnLabel]],
    };
  }
}
