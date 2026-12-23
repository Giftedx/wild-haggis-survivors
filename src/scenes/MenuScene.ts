import * as Phaser from 'phaser';
import { fitWidth, installMenuScroll, isTightLayout, NARROW_SCREEN_PX, stackRows } from '../ui/smallScreen';
import { COLORS, COLORS_CSS } from '../config';
import { applyAudioFromUserSettings } from '../core/applyAudioFromSettings';
import { getSettingsManager } from '../core/SettingsManager';
import { SaveData, loadSave, writeSave, progressSnapshotFromSave } from '../utils/save';
import { audio } from '../systems/AudioSystem';
import { t } from '../core/i18n';
import { GamepadMenuNav, type GamepadMenuEntry } from '../utils/GamepadMenuNav';
import {
  createDomFocusLayer,
  wrapLabeledDomFocusActions,
  type DomFocusLayer,
} from '../ui/domFocusLayer';
import { bindHubMenuKeyboardNav } from '../ui/hubMenuKeyboardNav';
import {
  DEFAULT_VARIANT_KEY,
  VARIANTS,
  VariantKey,
  formatVariantModifierSummary,
  getVariantByKey,
  getVariantUnlockProgress,
  isVariantUnlocked,
} from '../data/variants';
import { computeVariantRunStats } from '../ui/chronicleAggregates';
import { formatMenuStatsStrip } from './menuStatsStrip';
import { resolveLoadoutBadgeStyle, formatVariantRequirementLine } from './loadoutBadge';
import {
  resolveVariantPanelStroke,
  resolveVariantNameColor,
  resolveVariantTallyColor,
} from './variantPanelStyle';
import { computeMenuLayout } from './menuLayout';
import { startSceneFadeOut, addSceneBackdrop, SCENE_FADE_OUT_MS } from './sceneFade';
import { TWEEN_INFINITE_BREATHE } from '../utils/tweenPresets';
import { attachButtonHoverFill } from '../ui/buttonHover';
import { createGameButton, type GameButtonResult } from '../ui/gameButton';
import { createGameToggle } from '../ui/gameToggle';
import { textStyle } from '../ui/typography';
import { installSeasonalEventBanner, type SeasonalBannerHandle } from '../ui/SeasonalEventBanner';

/**
 * MenuScene — main menu with variant loadout selection.
 */
export class MenuScene extends Phaser.Scene {
  private transitioning = false;
  private carouselIndex = 0;
  private selectedVariantKey: VariantKey = DEFAULT_VARIANT_KEY;
  private saveData!: SaveData;
  private variantPanelElements: Phaser.GameObjects.GameObject[] = [];
  private mascot: Phaser.GameObjects.Sprite | null = null;
  private loadoutBanner: Phaser.GameObjects.Text | null = null;
  private uiScale = 1;
  private highContrastUi = false;
  private gamepadNav: GamepadMenuNav | null = null;
  private domFocusLayer: DomFocusLayer | null = null;
  private hubKeyboardUnbind?: () => void;
  /** Where the variant panel sits once the rows above it are placed. */
  private panelTop = 0;
  /** Set on phones and with larger text: the variant panel lists its lines one under the other. */
  private tight = false;
  private panelBackdrop!: Phaser.GameObjects.Rectangle;
  /** Rows under the variant panel: the sound toggles and the version. */
  private footerRows: Array<Array<Phaser.GameObjects.Container | Phaser.GameObjects.Rectangle | Phaser.GameObjects.Text>> = [];
  private playHit!: Phaser.GameObjects.Rectangle;
  private upgradesHit!: Phaser.GameObjects.Rectangle;
  private sfxHit!: Phaser.GameObjects.Rectangle;
  private musicHit!: Phaser.GameObjects.Rectangle;
  private sfxToggleFire!: () => void;
  private musicToggleFire!: () => void;
  private carouselLeftHit: Phaser.GameObjects.Rectangle | null = null;
  private carouselRightHit: Phaser.GameObjects.Rectangle | null = null;
  private variantSelectHit: Phaser.GameObjects.Rectangle | null = null;
  private floatingDots: Phaser.GameObjects.Arc[] = [];
  private seasonalBanner: SeasonalBannerHandle | null = null;

  constructor() {
    super({ key: 'Menu' });
  }

  create(): void {
    this.transitioning = false;
    this.clearVariantPanel();
    this.saveData = loadSave();
    this.selectedVariantKey = this.saveData.selectedVariant;
    this.carouselIndex = Math.max(0, VARIANTS.findIndex((variant) => variant.key === this.selectedVariantKey));
    const prefs = getSettingsManager().load();
    this.uiScale = prefs.uiScale;
    this.highContrastUi = prefs.highContrastUi;

    const { width, height } = this.scale;
    const layout = this.getMenuLayout(height);
    this.tight = isTightLayout(width, height, this.uiScale);

    addSceneBackdrop(this);
    // P3.4 — drop stroke alpha 0.9 → 0.35 (HC unchanged) so the title-panel
    // outline doesn't read as a debug bbox. The dim fill still anchors the
    // title without the hard rectangular outline.
    this.add
      .rectangle(width / 2, 106, width - 64, 184, COLORS.PANEL, this.highContrastUi ? 0.78 : 0.58)
      .setStrokeStyle(2, this.highContrastUi ? 0x4e6ea2 : 0x263655, this.highContrastUi ? 0.9 : 0.35);
    this.panelTop = layout.panelY - layout.panelHeight / 2;
    this.panelBackdrop = this.add
      .rectangle(width / 2, layout.panelY, width - 40, layout.panelHeight + 18, COLORS.PANEL, 0.92)
      .setStrokeStyle(2, 0x31476e, 0.95);

    this.floatingDots = [];
    for (let i = 0; i < 24; i++) {
      const dot = this.add.circle(
        Phaser.Math.Between(30, width - 30),
        Phaser.Math.Between(24, 260),
        Phaser.Math.Between(2, 5),
        COLORS.HEATHER,
        Phaser.Math.FloatBetween(0.04, 0.12)
      );
      this.tweens.add({
        targets: dot,
        y: dot.y - Phaser.Math.Between(18, 40),
        alpha: 0,
        duration: Phaser.Math.Between(2600, 5200),
        repeat: -1,
        yoyo: true,
      });
      this.floatingDots.push(dot);
    }

    this.mascot = this.add
      .sprite(width / 2, 82, getVariantByKey(this.selectedVariantKey).textureKey)
      .setScale(3.15);
    this.tweens.add({
      targets: this.mascot,
      y: this.mascot.y + 8,
      duration: 1200,
      ...TWEEN_INFINITE_BREATHE,
    });
    this.tweens.add({
      targets: this.mascot,
      angle: { from: -5, to: 5 },
      duration: 1900,
      ...TWEEN_INFINITE_BREATHE,
    });

    const title = this.add
      .text(width / 2, 146, t('ui.menu.title'),
        textStyle('display', { color: COLORS_CSS.WHISKY_GOLD, align: 'center' }),
      )
      .setOrigin(0.5)
      .setAlpha(0);
    title.setScale(this.uiScale);
    fitWidth(title, width - 16);

    this.tweens.add({
      targets: title,
      alpha: 1,
      y: { from: 150, to: 146 },
      duration: 700,
      ease: 'Power2',
    });

    // P1.5 — wrap copy to viewport width so the tagline doesn't clip both
    // edges on a 390-px iPhone screen. uiScale-divided so a 1.4× scaled
    // string still fits inside the responsive horizontal budget.
    const uiScaleClamp = Math.max(1, this.uiScale);
    const copyWrap = Math.max(220, (width - 32) / uiScaleClamp);
    const subtitle = this.add
      .text(width / 2, 214, t('ui.loadout.subtitle'), {
        fontFamily: 'monospace',
        fontSize: '18px',
        color: COLORS_CSS.TEXT_SECONDARY,
        align: 'center',
        wordWrap: { width: copyWrap },
      })
      .setOrigin(0.5)
      .setAlpha(0);
    subtitle.setScale(this.uiScale);
    this.tweens.add({ targets: subtitle, alpha: 1, duration: 500, delay: 260 });

    this.loadoutBanner = this.add
      .text(width / 2, 246, '', {
        fontFamily: 'monospace',
        fontSize: '15px',
        color: COLORS_CSS.TEXT_PRIMARY,
        fontStyle: 'bold',
        align: 'center',
        wordWrap: { width: copyWrap },
      })
      .setOrigin(0.5)
      .setAlpha(0);
    this.loadoutBanner.setScale(this.uiScale);
    this.tweens.add({ targets: this.loadoutBanner, alpha: 1, duration: 400, delay: 420 });
    this.updateLoadoutBanner();

    const statsLabel = this.saveData.totalRuns > 0
      ? formatMenuStatsStrip({
          bestTime: this.saveData.bestTime,
          bestKills: this.saveData.bestKills,
          bestCombo: this.saveData.bestCombo,
          totalRuns: this.saveData.totalRuns,
          victories: this.saveData.victories,
          gold: this.saveData.gold,
          viewWidth: width,
        })
      : t('ui.loadout.stats_hint');
    const statsText = this.add
      .text(width / 2, 274, statsLabel, {
        fontFamily: 'monospace',
        fontSize: '14px',
        color: COLORS_CSS.TEXT_SECONDARY,
        align: 'center',
        lineSpacing: 4,
        wordWrap: { width: copyWrap },
      })
      .setOrigin(0.5)
      .setAlpha(0);
    statsText.setScale(this.uiScale);
    this.tweens.add({ targets: statsText, alpha: 1, duration: 450, delay: 520 });

    // P1.5 — below 600 px (mobile) stack the two primary buttons vertically
    // so 220-px buttons don't clip both edges on a 390-wide iPhone. Above
    // breakpoint, keep the desktop side-by-side composition.
    const isMobile = width < NARROW_SCREEN_PX;
    const btnW = Math.min(220, (width - 28) / this.uiScale);
    const btnDx = isMobile ? 0 : Math.round(128 * Math.max(1, this.uiScale));
    const btnX1 = width / 2 - btnDx;
    const btnY1 = layout.buttonY;
    const btnX2 = width / 2 + btnDx;
    const btnY2 = isMobile ? layout.buttonY + 64 : layout.buttonY;
    const play = this.createButton(btnX1, btnY1, btnW, 54, t('ui.loadout.play'), COLORS.SCOTTISH_BLUE, () => {
      audio.playClick();
      // H1 T7 — primary button now routes to Gran's Croft; the
      // actual run-start commit (clearActiveRun + Curse picker) moves
      // into CroftScene's own "Start Run" action (T8).
      this.fadeToScene('Croft');
    });

    const shop = this.createButton(btnX2, btnY2, btnW, 54, t('ui.loadout.upgrades'), 0x3a4357, () => {
      audio.playClick();
      this.fadeToScene('Shop');
    }, 'secondary');
    this.playHit = play.rect;
    this.upgradesHit = shop.rect;

    // On a phone the text above wraps, so push the buttons and the variant
    // panel down instead of letting them cover each other.
    if (this.tight) {
      const rowsBottom = stackRows([
        [title],
        [subtitle],
        [this.loadoutBanner],
        [statsText],
        [play.rect, play.label],
        [shop.rect, shop.label],
      ], 8);
      this.panelTop = Math.max(this.panelTop, rowsBottom + 12);
    }
    this.slideIn(play, 560);
    this.slideIn(shop, 660);

    applyAudioFromUserSettings(prefs);
    const sfxOn = prefs.sfxVolume > 0.001;
    const musicOn = prefs.musicVolume > 0.001;

    // Pre-fix the two toggles sat at x=104 and x=218 (114 px apart). The
    // toggle label renders at -60 from container with origin (1, 0.5) and
    // "Music" at the body-label font measures ~50 px wide, so its left
    // edge crashed into the SFX track at x=84..124. Pushed Music right
    // to x=260 so the label stack clears the SFX track.
    // Both toggles must share the width of the smallest phone.
    const toggleScale = Math.min(this.uiScale, (width - 20) / 270);
    const sfxT = this.createToggle(96 * toggleScale, height - 26, toggleScale, 'ui.loadout.sfx_toggle', sfxOn, (on) => {
      getSettingsManager().update((st) => ({ ...st, sfxVolume: on ? 1 : 0 }));
      applyAudioFromUserSettings(getSettingsManager().load());
    }, 760);
    this.sfxHit = sfxT.hit;
    this.sfxToggleFire = sfxT.fire;

    const musicT = this.createToggle(260 * toggleScale, height - 26, toggleScale, 'ui.loadout.music_toggle', musicOn, (on) => {
      getSettingsManager().update((st) => ({ ...st, musicVolume: on ? 1 : 0 }));
      applyAudioFromUserSettings(getSettingsManager().load());
    }, 820);
    this.musicHit = musicT.hit;
    this.musicToggleFire = musicT.fire;

    const enemyTextures = ['tourist', 'chef', 'midge', 'highland_cow', 'eagle', 'sheep'];
    for (let i = 0; i < 7; i++) {
      const tex = enemyTextures[i % enemyTextures.length];
      const ey = Phaser.Math.Between(layout.ambientEnemyMinY, height - 18);
      const sprite = this.add.sprite(-30, ey, tex).setAlpha(0.08).setScale(1.45);
      this.tweens.add({
        targets: sprite,
        x: width + 30,
        duration: Phaser.Math.Between(7600, 12400),
        delay: i * 900,
        repeat: -1,
        onRepeat: () => {
          sprite.setY(Phaser.Math.Between(layout.ambientEnemyMinY, height - 18));
        },
      });
    }

    const version = this.add
      .text(width - 10, height - 10, `v${__APP_VERSION__}`, {
        fontFamily: 'monospace',
        fontSize: '13px',
        color: '#44506a',
      })
      .setOrigin(1, 1);
    this.footerRows = [
      [sfxT.container, sfxT.hit],
      [musicT.container, musicT.hit],
      [version],
    ];

    this.renderVariantCarousel();
    this.installMenuKeyboardShortcuts();

    // Ambient moor wind — cozy between storms
    audio.startAmbientWind();

    // E1 M4 T22 — seasonal banner on the main menu. Helper is a no-op
    // outside event windows + when `disableSeasonalEvents` is on.
    this.seasonalBanner?.destroy();
    this.seasonalBanner = installSeasonalEventBanner(this);

    this.events.once('shutdown', () => {
      audio.stopAmbientWind();
      this.uninstallMenuKeyboardShortcuts();
      this.domFocusLayer?.destroy();
      this.domFocusLayer = null;
      this.gamepadNav?.destroy();
      this.gamepadNav = null;
      this.seasonalBanner?.destroy();
      this.seasonalBanner = null;
      for (const dot of this.floatingDots) {
        try { this.tweens.killTweensOf(dot); } catch { /* ignore */ }
      }
      this.floatingDots.length = 0;
    });
  }

  private renderVariantCarousel(): void {
    this.clearVariantPanel();

    const { width, height } = this.scale;
    const layout = this.getMenuLayout(height);
    const panelX = width / 2;
    const panelY = this.panelTop + layout.panelHeight / 2;
    // Clamp panel width to viewport so mobile (390 px) doesn't render an
    // off-screen 680-px panel — pre-fix the mascot frame at panelX-238
    // landed at x ≈ -43 on iPhone widths.
    const panelWidth = Math.min(this.tight ? 480 : 680, width - 24);
    const panelHeight = layout.panelHeight;
    const variant = VARIANTS[this.carouselIndex];
    // V2 followup — structural typing masks the SaveData long-field ↔
    // VariantProgressSnapshot short-field mismatch; pass a properly-
    // keyed snapshot so unlock progress above a 1-run threshold reads
    // correctly.
    const variantProgress = progressSnapshotFromSave(this.saveData);
    const unlocked = isVariantUnlocked(variant, variantProgress);
    const selected = this.selectedVariantKey === variant.key;
    const unlockProgress = getVariantUnlockProgress(variant, variantProgress);
    const requirementLine = formatVariantRequirementLine(unlocked, unlockProgress);
    const variantStats = unlocked
      ? computeVariantRunStats(this.saveData.runHistory ?? [], variant.key)
      : null;
    const badgeStyle = resolveLoadoutBadgeStyle(selected, unlocked);
    this.variantSelectHit = null;

    if (this.tight) {
      this.renderTightVariantPanel({
        panelX,
        panelWidth,
        variant,
        unlocked,
        selected,
        progressRatio: unlocked ? 1 : unlockProgress?.ratio ?? 0,
        requirementLine,
        tally: variantStats && variantStats.runs > 0 ? variantStats : null,
        badgeStyle,
      });
      return;
    }

    // Mascot frame and info column scale with panelWidth so the layout
    // collapses cleanly on smaller viewports.
    const mascotX = panelX - panelWidth / 2 + Math.min(64, panelWidth * 0.12);
    const infoX = panelX - panelWidth / 2 + Math.min(160, panelWidth * 0.28);
    // Vertical offsets scale with uiScale so the scaled variant rows
    // (name 24px → 34px, flavor 13px → 18px wrap, modifier 13px, progress
    // 12px, tally 11px) keep their row-to-row gaps and stay inside the
    // scaled panelHeight. Without this the rows collapse into each other
    // at 1.4x (flavor bottom crashes into modifier top).
    const vy = (base: number) => Math.round(base * this.uiScale);

    const panel = this.add
      .rectangle(panelX, panelY, panelWidth, panelHeight, COLORS.PANEL, 0.95)
      .setStrokeStyle(2, resolveVariantPanelStroke(unlocked), 1);
    this.variantPanelElements.push(panel);

    const header = this.add.text(panelX - panelWidth / 2 + 18, panelY - vy(68), t('ui.loadout.variant_loadout'), {
      fontFamily: 'monospace',
      fontSize: '13px',
      color: '#9bb6eb',
      fontStyle: 'bold',
      letterSpacing: 1,
    });
    const pageText = this.add
      .text(panelX + panelWidth / 2 - 18, panelY - vy(68), `${this.carouselIndex + 1} / ${VARIANTS.length}`, {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#8097c2',
      })
      .setOrigin(1, 0);
    this.variantPanelElements.push(header, pageText);

    this.createCarouselArrows(panelX, panelWidth, panelY);

    // Frame grew 118×112 → 124×128 and mascot scale dropped 3.05 → 2.7
    // so the sprite head no longer crops out the top edge (audit 03b
    // showed the mascot ears poking above the bbox stroke). mascotX is
    // panel-relative (was hardcoded panelX-238) so the frame stays inside
    // the panel on every viewport.
    const previewFrame = this.add
      .rectangle(mascotX, panelY + vy(8), 124, 128, 0x16213a, 0.95)
      .setStrokeStyle(1, unlocked ? 0x406099 : 0x374157, 1);
    const preview = this.add
      .sprite(previewFrame.x, previewFrame.y + 4, variant.textureKey)
      .setScale(2.7)
      .setAlpha(unlocked ? 1 : 0.42);
    this.variantPanelElements.push(previewFrame, preview);

    // P1.5 — wrap widths are panel-relative so the variant info column
    // doesn't run past the panel right edge on a 390-wide viewport.
    // infoX sits at panel-left + 28 % of panelWidth; reserve 132 px on the
    // right for the SELECTED badge column. The remaining wrap budget is
    // panelWidth - mascotOffset - badgeReserve.
    const badgeReserveW = Math.min(150, Math.max(110, panelWidth * 0.32));
    const infoWrap = Math.max(
      160,
      panelWidth - (infoX - (panelX - panelWidth / 2)) - badgeReserveW,
    );
    const nameText = this.add.text(infoX, panelY - vy(42), t(variant.nameKey), {
      fontFamily: 'monospace',
      fontSize: '24px',
      color: resolveVariantNameColor(unlocked),
      fontStyle: 'bold',
      wordWrap: { width: infoWrap },
    });
    const flavorText = this.add.text(infoX, panelY - vy(18), t(variant.flavorKey), {
      fontFamily: 'monospace',
      fontSize: '13px',
      color: '#95a8ca',
      wordWrap: { width: infoWrap },
    });
    const modifierText = this.add.text(infoX, panelY + vy(18), formatVariantModifierSummary(variant), {
      fontFamily: 'monospace',
      fontSize: '13px',
      color: COLORS_CSS.TEXT_BRIGHT,
      wordWrap: { width: infoWrap },
      lineSpacing: 3,
    });
    const progressLine = this.add.text(
      infoX,
      panelY + vy(46),
      requirementLine.text,
      {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: requirementLine.color,
      }
    );
    this.variantPanelElements.push(nameText, flavorText, modifierText, progressLine);

    // Lifetime tally for unlocked variants — drawn from the recent
    // runHistory window. Silent on locked tiles (the unlock progress
    // bar already owns the right-of-modifier slot for them) and on
    // unlocked tiles with zero recorded runs (fresh unlocks).
    if (variantStats && variantStats.runs > 0) {
      const tallyText = this.add.text(
        infoX,
        panelY + vy(76),
        t('ui.loadout.variant_tally', {
          wins: variantStats.wins,
          runs: variantStats.runs,
        }),
        {
          fontFamily: 'monospace',
          fontSize: '11px',
          color: resolveVariantTallyColor(variantStats.wins),
          fontStyle: 'italic',
        },
      );
      this.variantPanelElements.push(tallyText);
    }

    // P3.5 — hide the progress bar for the currently SELECTED variant.
    // For an already-unlocked & selected variant the bar shows full
    // green and adds no info; the SELECTED badge already conveys
    // status. Pre-fix the bar read as "leftover unlock-progress UI".
    if (!selected) {
      const barX = infoX;
      const barY = panelY + vy(66);
      const barWidth = Math.min(286, infoWrap);
      const progressBg = this.add.rectangle(barX, barY, barWidth, 8, 0x202839, 1).setOrigin(0, 0.5);
      const progressFill = this.add
        .rectangle(
          barX + 1,
          barY,
          Math.max(0, (barWidth - 2) * (unlocked ? 1 : unlockProgress?.ratio ?? 0)),
          6,
          unlocked ? 0x51b36d : COLORS.WHISKY_GOLD,
          1
        )
        .setOrigin(0, 0.5);
      const progressBorder = this.add.rectangle(barX + barWidth / 2, barY, barWidth, 8, 0, 0).setStrokeStyle(1, 0x46536f, 1);
      this.variantPanelElements.push(progressBg, progressFill, progressBorder);
    }

    // P1.5 — badge X is panel-relative (was `panelX + 235`, off-canvas at
    // panelWidth=366). Anchor inside panel-right with a small inset.
    const badgeW = Math.min(126, badgeReserveW - 12);
    const badgeX = panelX + panelWidth / 2 - badgeW / 2 - 12;
    const badge = this.add
      .rectangle(badgeX, panelY - vy(6), badgeW, 38, badgeStyle.fillColor, 1)
      .setStrokeStyle(1, badgeStyle.strokeColor, 1);
    const badgeLabel = this.add
      .text(badge.x, badge.y, badgeStyle.labelText, {
        fontFamily: 'monospace',
        fontSize: '15px',
        color: badgeStyle.labelColor,
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    this.variantPanelElements.push(badge, badgeLabel);

    const statusNote = this.add
      .text(badge.x, panelY + vy(30), badgeStyle.statusText, {
        fontFamily: 'monospace',
        fontSize: '11px',
        color: '#aab4c7',
        align: 'center',
        wordWrap: { width: 170 },
      })
      .setOrigin(0.5);
    this.variantPanelElements.push(statusNote);

    if (unlocked && !selected) this.makeSelectButton(badge, variant.key);
    this.refreshGamepadNav();
  }

  private makeSelectButton(badge: Phaser.GameObjects.Rectangle, key: VariantKey): void {
    this.variantSelectHit = badge;
    badge.setInteractive({ useHandCursor: true });
    attachButtonHoverFill(badge, COLORS.SCOTTISH_BLUE, 0x0077dd);
    badge.on('pointerdown', () => {
      audio.playClick();
      this.selectVariant(key);
    });
  }

  private createCarouselArrows(panelX: number, panelWidth: number, y: number): void {
    const step = (by: 1 | -1) => () => {
      audio.playClick();
      this.carouselIndex = (this.carouselIndex + by + VARIANTS.length) % VARIANTS.length;
      this.renderVariantCarousel();
    };
    const inset = 34;
    this.carouselLeftHit = this.createCarouselButton(panelX - panelWidth / 2 + inset, y, '<', step(-1));
    this.carouselRightHit = this.createCarouselButton(panelX + panelWidth / 2 - inset, y, '>', step(1));
  }

  /** Fits the backdrop, the footer and the scroll range to the tight panel's height. */
  private finishTightPanel(panelBottom: number): void {
    const { width, height } = this.scale;
    this.panelBackdrop
      .setPosition(width / 2, (this.panelTop + panelBottom) / 2)
      .setSize(width - 40, panelBottom - this.panelTop + 18);

    for (const row of this.footerRows) for (const o of row) o.y = height - (o instanceof Phaser.GameObjects.Text ? 10 : 26);
    const contentBottom = stackRows([[this.panelBackdrop], ...this.footerRows], 8);
    installMenuScroll(this, { contentBottom });
    this.refreshGamepadNav();
  }

  /**
   * Variant panel for phones and larger text: picture and badge between the arrows,
   * then every line at full width, one under the other. The panel grows to
   * fit its text.
   */
  private renderTightVariantPanel(v: {
    panelX: number;
    panelWidth: number;
    variant: (typeof VARIANTS)[number];
    unlocked: boolean;
    selected: boolean;
    progressRatio: number;
    requirementLine: { text: string; color: string };
    tally: { wins: number; runs: number } | null;
    badgeStyle: ReturnType<typeof resolveLoadoutBadgeStyle>;
  }): void {
    const { panelX, panelWidth, variant, unlocked, selected, badgeStyle } = v;
    const left = panelX - panelWidth / 2;
    const right = panelX + panelWidth / 2;
    const pad = 16;
    const wrap = { width: (panelWidth - pad * 2) / this.uiScale };
    let y = this.panelTop + 10;

    const panel = this.add
      .rectangle(panelX, this.panelTop, panelWidth, 10, COLORS.PANEL, 0.95)
      .setOrigin(0.5, 0)
      .setStrokeStyle(2, resolveVariantPanelStroke(unlocked), 1);
    this.variantPanelElements.push(panel);

    const line = (
      copy: string,
      style: Phaser.Types.GameObjects.Text.TextStyle,
      gap = 6,
    ): Phaser.GameObjects.Text => {
      const text = this.add
        .text(left + pad, y, copy, { fontFamily: 'monospace', wordWrap: wrap, ...style })
        .setScale(this.uiScale);
      y += text.displayHeight + gap;
      this.variantPanelElements.push(text);
      return text;
    };

    const header = line(t('ui.loadout.variant_loadout'), { fontSize: '13px', color: '#9bb6eb', fontStyle: 'bold' }, 8);
    const pageText = this.add
      .text(right - pad, header.y, `${this.carouselIndex + 1} / ${VARIANTS.length}`, {
        fontFamily: 'monospace', fontSize: '12px', color: '#8097c2',
      })
      .setOrigin(1, 0)
      .setScale(this.uiScale);
    fitWidth(header, panelWidth - pad * 2 - pageText.displayWidth - 8);
    this.variantPanelElements.push(pageText);

    const frameW = 84;
    const frameH = 96;
    const rowY = y + frameH / 2;
    this.createCarouselArrows(panelX, panelWidth, rowY);
    const arrowSpace = 34 + 19 * this.uiScale + 8;
    const frame = this.add
      .rectangle(left + arrowSpace + frameW / 2, rowY, frameW, frameH, 0x16213a, 0.95)
      .setStrokeStyle(1, unlocked ? 0x406099 : 0x374157, 1);
    const preview = this.add
      .sprite(frame.x, frame.y + 4, variant.textureKey)
      .setScale(1.8)
      .setAlpha(unlocked ? 1 : 0.42);
    const badgeLeft = left + arrowSpace + frameW + 6;
    const badgeW = right - arrowSpace - badgeLeft;
    const badge = this.add
      .rectangle(badgeLeft + badgeW / 2, rowY - 20, badgeW, 44, badgeStyle.fillColor, 1)
      .setStrokeStyle(1, badgeStyle.strokeColor, 1);
    const badgeLabel = fitWidth(this.add
      .text(badge.x, badge.y, badgeStyle.labelText, {
        fontFamily: 'monospace', fontSize: '13px', color: badgeStyle.labelColor, fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setScale(this.uiScale), badgeW - 8);
    const statusNote = this.add
      .text(badge.x, badge.y + 26, badgeStyle.statusText, {
        fontFamily: 'monospace', fontSize: '11px', color: '#aab4c7', align: 'center', wordWrap: { width: badgeW },
      })
      .setOrigin(0.5, 0);
    this.variantPanelElements.push(frame, preview, badge, badgeLabel, statusNote);
    y = Math.max(y + frameH, statusNote.getBounds().bottom) + 8;

    line(t(variant.nameKey), { fontSize: '18px', color: resolveVariantNameColor(unlocked), fontStyle: 'bold' });
    line(t(variant.flavorKey), { fontSize: '12px', color: '#95a8ca' });
    line(formatVariantModifierSummary(variant), { fontSize: '12px', color: COLORS_CSS.TEXT_BRIGHT });
    line(v.requirementLine.text, { fontSize: '12px', color: v.requirementLine.color });
    if (!selected) {
      const barW = panelWidth - pad * 2;
      const bar = this.add.rectangle(left + pad, y + 4, barW, 8, 0x202839, 1)
        .setOrigin(0, 0.5)
        .setStrokeStyle(1, 0x46536f, 1);
      const fill = this.add
        .rectangle(left + pad + 1, y + 4, (barW - 2) * v.progressRatio, 6, unlocked ? 0x51b36d : COLORS.WHISKY_GOLD, 1)
        .setOrigin(0, 0.5);
      this.variantPanelElements.push(bar, fill);
      y += 14;
    }
    if (v.tally) {
      line(t('ui.loadout.variant_tally', v.tally), {
        fontSize: '12px', color: resolveVariantTallyColor(v.tally.wins), fontStyle: 'italic',
      });
    }

    const panelBottom = y + 4;
    panel.setSize(panelWidth, panelBottom - this.panelTop);
    if (unlocked && !selected) this.makeSelectButton(badge, variant.key);
    this.finishTightPanel(panelBottom);
  }

  private createCarouselButton(x: number, y: number, label: string, onClick: () => void): Phaser.GameObjects.Rectangle {
    const { rect: button, label: text } = createGameButton(this, {
      x, y, width: 38, height: 38, label,
      tier: 'tertiary', fontSize: '22px', uiScale: this.uiScale,
    });
    button.setScale(this.uiScale);
    // Shift text up 1px for visual alignment of < / > glyphs
    text.setY(y - Math.round(1 * this.uiScale));
    button.on('pointerdown', onClick);

    this.variantPanelElements.push(button, text);
    return button;
  }

  private refreshGamepadNav(): void {
    this.domFocusLayer?.destroy();
    this.domFocusLayer = null;
    this.gamepadNav?.destroy();
    this.gamepadNav = null;

    type DomRow = { id: string; label: string; onActivate: () => void };
    type RowMeta = { id: string; label: string };
    const entries: GamepadMenuEntry[] = [];
    const domRows: DomRow[] = [];
    const push = (rect: Phaser.GameObjects.Rectangle | null, row: RowMeta | null, activate: () => void) => {
      if (!rect?.active || !row) return;
      entries.push({ rect, activate });
      domRows.push({ id: row.id, label: row.label, onActivate: activate });
    };

    const prefsNow = getSettingsManager().load();
    const sfxOn = prefsNow.sfxVolume > 0.001;
    const musicOn = prefsNow.musicVolume > 0.001;
    const sfxLabelStr = t('ui.loadout.sfx_toggle', { state: t(sfxOn ? 'ui.common.on' : 'ui.common.off') });
    const musicLabelStr = t('ui.loadout.music_toggle', { state: t(musicOn ? 'ui.common.on' : 'ui.common.off') });

    push(
      this.playHit,
      { id: 'loadout-play', label: t('ui.loadout.play') },
      () => {
        audio.playClick();
        // H1 T7 — gamepad-Activate on primary button matches pointer behaviour:
        // route to the croft hub, defer run-start commit to CroftScene.
        this.fadeToScene('Croft');
      },
    );
    push(
      this.upgradesHit,
      { id: 'loadout-upgrades', label: t('ui.loadout.upgrades') },
      () => {
        audio.playClick();
        this.fadeToScene('Shop');
      },
    );
    push(
      this.carouselLeftHit,
      { id: 'loadout-carousel-prev', label: t('ui.loadout.carousel_previous') },
      () => {
        audio.playClick();
        this.carouselIndex = (this.carouselIndex - 1 + VARIANTS.length) % VARIANTS.length;
        this.renderVariantCarousel();
      },
    );
    push(
      this.carouselRightHit,
      { id: 'loadout-carousel-next', label: t('ui.loadout.carousel_next') },
      () => {
        audio.playClick();
        this.carouselIndex = (this.carouselIndex + 1) % VARIANTS.length;
        this.renderVariantCarousel();
      },
    );
    push(
      this.variantSelectHit,
      { id: 'loadout-variant-select', label: t('ui.loadout.select') },
      () => {
        const v = VARIANTS[this.carouselIndex];
        if (!v || !isVariantUnlocked(v, progressSnapshotFromSave(this.saveData)) || this.selectedVariantKey === v.key) return;
        audio.playClick();
        this.selectVariant(v.key);
      },
    );
    push(this.sfxHit, { id: 'loadout-sfx', label: sfxLabelStr }, () => this.sfxToggleFire());
    push(this.musicHit, { id: 'loadout-music', label: musicLabelStr }, () => this.musicToggleFire());

    if (entries.length === 0) return;

    this.gamepadNav = new GamepadMenuNav(this, entries, {
      onHighlightChange: (i) => this.domFocusLayer?.setFocusedIndex(i),
    });
    this.installMenuDomLayer(domRows);
  }

  private installMenuDomLayer(rows: readonly { id: string; label: string; onActivate: () => void }[]): void {
    this.domFocusLayer?.destroy();
    this.domFocusLayer = null;
    if (typeof document === 'undefined' || rows.length === 0) return;
    const actions = wrapLabeledDomFocusActions(rows);
    const idx = this.gamepadNav?.getIndex() ?? 0;
    this.domFocusLayer = createDomFocusLayer({
      id: 'whs-menu-loadout-focus-layer',
      label: t('ui.loadout.variant_loadout'),
      description: t('ui.loadout.subtitle'),
      role: 'group',
      actions,
      initialFocusIndex: idx,
      onFocusIndexChange: (index) => {
        this.gamepadNav?.syncExternalIndex(index);
      },
    });
    this.domFocusLayer.setFocusedIndex(idx);
  }

  private installMenuKeyboardShortcuts(): void {
    this.uninstallMenuKeyboardShortcuts();
    if (!this.input.keyboard) return;
    this.hubKeyboardUnbind = bindHubMenuKeyboardNav(this, () => this.gamepadNav, {
      isBlocked: () => this.transitioning,
    });
  }

  private uninstallMenuKeyboardShortcuts(): void {
    this.hubKeyboardUnbind?.();
    this.hubKeyboardUnbind = undefined;
  }

  private selectVariant(key: VariantKey): void {
    if (!this.saveData.unlockedVariants.includes(key)) return;

    this.saveData.selectedVariant = key;
    this.commitSave();
    this.selectedVariantKey = this.saveData.selectedVariant;
    this.mascot?.setTexture(getVariantByKey(this.selectedVariantKey).textureKey);
    this.updateLoadoutBanner();
    this.renderVariantCarousel();
  }

  private commitSave(): void {
    this.saveData = writeSave(this.saveData);
    this.selectedVariantKey = this.saveData.selectedVariant;
  }

  private updateLoadoutBanner(): void {
    if (!this.loadoutBanner) return;
    const variant = getVariantByKey(this.selectedVariantKey);
    this.loadoutBanner.setText(t('ui.loadout.current_loadout', { name: t(variant.nameKey).toUpperCase() }));
  }

  private getMenuLayout(height: number) {
    return computeMenuLayout(height, this.uiScale);
  }

  private clearVariantPanel(): void {
    for (const element of this.variantPanelElements) {
      element.destroy();
    }
    this.variantPanelElements = [];
  }

  private fadeToScene(key: string): void {
    if (this.transitioning) return;
    this.transitioning = true;
    startSceneFadeOut(this, SCENE_FADE_OUT_MS, () => this.scene.start(key));
  }

  private createToggle(
    x: number,
    y: number,
    scale: number,
    labelKey: string,
    initialState: boolean,
    onChange: (on: boolean) => void,
    delay: number
  ): { container: Phaser.GameObjects.Container; hit: Phaser.GameObjects.Rectangle; fire: () => void } {
    // Derive a short human label from the i18n key — strip the ": {state}" template.
    const rawLabel = t(labelKey, { state: '' }).replace(/:\s*$/, '').trim();

    const result = createGameToggle(this, {
      x,
      y,
      label: rawLabel,
      initialValue: initialState,
      onChange,
    });

    result.container.setAlpha(0).setScale(scale);
    this.tweens.add({ targets: result.container, alpha: 1, delay, duration: 320 });

    // Transparent hit rect for GamepadMenuNav. Two 230px boxes would
    // overlap in the tight layout, so there it hugs the toggle.
    const hit = this.tight
      ? this.add.rectangle(x - 42 * scale, y, 134 * scale, 34 * scale, 0x000000, 0)
      : this.add.rectangle(x, y, 230, 34, 0x000000, 0);
    hit.setStrokeStyle(0);

    // fire() toggles the value programmatically (gamepad confirm path).
    let on = initialState;
    const fire = () => {
      on = !on;
      result.setValue(on);
      onChange(on);
    };

    return { container: result.container, hit, fire };
  }

  private createButton(
    x: number,
    y: number,
    width: number,
    height: number,
    label: string,
    color: number,
    onClick: () => void,
    tier: import('../ui/gameButton').ButtonTier = 'primary',
  ): GameButtonResult {
    const button = createGameButton(this, {
      x, y, width, height, label, tier,
      fillOverride: color === COLORS.SCOTTISH_BLUE ? undefined : color,
      fontSize: '26px', uiScale: this.uiScale,
    });
    button.rect.setScale(this.uiScale);
    button.label.setScale(this.uiScale);
    if (this.tight) fitWidth(button.label, button.rect.displayWidth - 12);
    button.rect.on('pointerdown', onClick);
    return button;
  }

  /** Fades a button up into the place it already has. */
  private slideIn({ rect, label }: GameButtonResult, delay: number): void {
    const y = rect.y;
    this.tweens.add({
      targets: [rect, label],
      alpha: { from: 0, to: 1 },
      y: { from: y + 24, to: y },
      delay,
      duration: 420,
      ease: 'Power2',
    });
    for (const o of [rect, label]) o.setAlpha(0).setY(y + 24);
  }
}
