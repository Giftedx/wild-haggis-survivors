import { GAME_FONT } from '../config';
import * as Phaser from 'phaser';
import { SaveManager } from '../core/SaveManager';
import { getSettingsManager } from '../core/SettingsManager';
import { t } from '../core/i18n';
import { GamepadMenuNav, type GamepadMenuEntry } from '../utils/GamepadMenuNav';
import {
  createDomFocusLayer,
  wrapLabeledDomFocusActions,
  type DomFocusLayer,
} from '../ui/domFocusLayer';
import { bindHubMenuKeyboardNav } from '../ui/hubMenuKeyboardNav';
import { DEFAULT_VARIANT_KEY, getVariantByKey } from '../data/variants';
import { audio } from '../systems/AudioSystem';
import { loadSave } from '../utils/save';
import { formatMenuHistorySummary, formatMenuStatsStrip } from './menuStatsStrip';
import { resolveMainMenuPalette } from './mainMenuPalette';
import { addSceneBackdrop } from './sceneFade';
import { resolveSeedLinkStyle } from './seedLinkStyle';
import { resolveMenuFooterPalette } from './menuFooterPalette';
import { addMist } from '../art/softMist';
import { PALETTE } from '../art/palettes';
import { addCampfire, CAMPFIRE_HEIGHT } from './main-menu/campfire';
import { createGameButton } from '../ui/gameButton';
import {
  currentDailyDateKey,
  dailyChallengeSeed,
  encodeSeed,
  parseSeedInput,
} from '../utils/rng';
import type { GameSceneInitData } from './GameScene';
import { getCameraViewport } from '../ui/cameraViewport';
import { resolveDailyStateDisplay } from './dailyMenuState';
import { findLastSeededRun } from '../ui/chronicleAggregates';
import { TWEEN_INFINITE_BREATHE } from '../utils/tweenPresets';
import { clickToScene } from './clickToScene';
import { textStyle } from '../ui/typography';
import { showFriendChallengesPanel } from './main-menu/friendChallengesPanel';
import type { FriendChallengeRecord } from '../utils/save/friendChallenges';
import { createNewGameLink } from './main-menu/newGameLink';
import { newGameUrl } from '../utils/basePath';
import { fitWidth, installMenuScroll, isTightLayout, NARROW_SCREEN_PX, pinToScreen, stackRows } from '../ui/smallScreen';

/**
 * Entry hub after boot: shows persistent meta stats and routes into loadout (Menu).
 *
 * Cozy redesign (Phase 6 Tier B):
 *  - Parallax mountain silhouettes behind the title
 *  - Scattered heather sprites on the ground level
 *  - Slow ambient enemy drift (dim silhouettes) in the lower third
 *  - Sleeping haggis mascot above the title with a gentle sway tween
 *  - Title bob tween
 *  - Small animated campfire detail below the buttons
 *  - Compressed button cluster to close the dead vertical space
 *  - Bottom credit strip: version + "built on the moor"
 *
 * All decoration respects `reduceParticles`, `uiScale`, and `highContrastUi`.
 * Gamepad nav is unchanged (3 or 4 entries depending on suspended run).
 */
export class MainMenuScene extends Phaser.Scene {
  private saveManager = new SaveManager();
  private gamepadNav: GamepadMenuNav | null = null;
  private domFocusLayer: DomFocusLayer | null = null;
  private hubKeyboardUnbind?: () => void;
  /** All tweens attached to decoration — killed on scene shutdown. */
  private cozyTweenTargets: Phaser.GameObjects.GameObject[] = [];

  constructor() {
    super({ key: 'MainMenu' });
  }

  create(): void {
    const { width, height } = this.scale;
    const vp = getCameraViewport(this);
    const cx = vp.x + vp.width / 2;
    const uiTop = vp.y;
    const uiBottom = vp.y + vp.height;
    const meta = this.saveManager.load();
    const gameplay = loadSave();
    const settings = getSettingsManager().load();
    const { uiScale, highContrastUi, reduceParticles } = settings;
    this.cozyTweenTargets = [];

    const palette = resolveMainMenuPalette(highContrastUi);
    const titleColor = palette.title;
    const subduedColor = palette.subdued;
    const hintColor = palette.hint;
    const mountainDark = palette.mountainDark;
    const mountainLight = palette.mountainLight;

    // === Background — depth -100 so negative-depth decoration layers are
    // visible in front of it. The canvas also has a dark bg from main.ts,
    // so this is belt-and-braces but ensures consistent color.
    addSceneBackdrop(this, -100);

    const horizonY = height * 0.62; // full-canvas art — keeps moor edge-to-edge
    // The last light catches the high ridge and leaves the pines in shadow.
    const dusk = this.add.graphics().setDepth(-14);
    dusk.fillGradientStyle(mountainDark, mountainDark, PALETTE.heather.dark, PALETTE.loch.mid, 0.68);
    dusk.fillRect(0, 0, width, horizonY + 30);
    addMist(this, width * 0.74, horizonY - 48, width, height * 0.6, PALETTE.gold.warm, 0.35).setDepth(-13);
    const sky = this.add.graphics().setDepth(-11);
    const stars = new Phaser.Math.RandomDataGenerator(['glen_sky']);
    for (let i = 0; i < width / 13; i++) {
      const sx = stars.between(0, width);
      const sy = stars.between(0, Math.floor(horizonY * 0.76));
      if (Math.abs(sx - cx) < 168) continue;
      sky.fillStyle(PALETTE.heather.bright, stars.realInRange(0.3, 0.95));
      sky.fillRect(sx, sy, 2, 2);
      if (i % 9 === 0) {
        sky.fillRect(sx - 2, sy, 6, 1);
        sky.fillRect(sx, sy - 2, 1, 6);
      }
    }
    if (vp.width > 680) {
      const mx = vp.x + vp.width * 0.81;
      const my = horizonY * 0.46;
      const r = Math.min(36, vp.width * 0.035);
      addMist(this, mx, my, r * 7, r * 7, PALETTE.gold.warm, 0.44).setDepth(-12);
      sky.fillStyle(PALETTE.gold.warm, 0.96);
      sky.fillCircle(mx, my, r);
      sky.fillStyle(PALETTE.peat.mid, 0.15);
      sky.fillCircle(mx - r * 0.36, my + r * 0.24, r * 0.29);
      sky.fillCircle(mx - r * 0.1, my + r * 0.52, r * 0.12);
      sky.fillCircle(mx + r * 0.44, my - r * 0.3, r * 0.16);
    }
    const mtGfx = this.add.graphics().setDepth(-10);
    const rng = new Phaser.Math.RandomDataGenerator(['menu_mountains']);
    // Back ridge (darker, smaller triangles)
    mtGfx.fillStyle(mountainDark, 0.85);
    for (let i = 0; i < 16; i++) {
      const mx = (i / 15) * width + rng.between(-20, 20);
      const mh = rng.between(60, 140);
      const mw = rng.between(180, 320);
      mtGfx.fillTriangle(mx - mw / 2, horizonY, mx, horizonY - mh, mx + mw / 2, horizonY);
      mtGfx.fillStyle(PALETTE.loch.cool, 0.28);
      mtGfx.fillTriangle(mx, horizonY - mh, mx + mw * 0.12, horizonY - mh * 0.4, mx + mw / 2, horizonY);
      mtGfx.fillStyle(mountainDark, 0.85);
    }
    // Front ridge (lighter, larger, lower)
    mtGfx.fillStyle(mountainLight, 0.8);
    for (let i = 0; i < 12; i++) {
      const mx = (i / 11) * width + rng.between(-30, 30);
      const mh = rng.between(40, 90);
      const mw = rng.between(160, 300);
      mtGfx.fillTriangle(mx - mw / 2, horizonY + 30, mx, horizonY + 30 - mh, mx + mw / 2, horizonY + 30);
    }

    // The moor itself, so that the hills stand on something.
    mtGfx.fillGradientStyle(0x231d36, 0x231d36, 0x14111c, 0x14111c, 1);
    mtGfx.fillRect(0, horizonY + 30, width, height - horizonY - 30);
    mtGfx.fillStyle(mountainDark, 1);
    for (let i = 0; i < width / 20; i++) {
      const px = rng.between(0, width);
      if (Math.abs(px - cx) < 175) continue;
      const foot = horizonY + rng.between(32, 54);
      const h = rng.between(20, 86);
      mtGfx.fillRect(px - 2, foot - h * 0.4, 4, h * 0.4);
      for (let j = 0; j < 3; j++) {
        const w = h * (0.11 + j * 0.05);
        const tip = foot - h * (1 - j * 0.2);
        mtGfx.fillTriangle(px, tip, px - w, tip + h * 0.43, px + w, tip + h * 0.43);
      }
    }

    // === Layer -8: heather scatter in the foreground ===
    const heathers: Phaser.GameObjects.Image[] = [];
    const heatherRng = new Phaser.Math.RandomDataGenerator(['menu_heather']);
    for (let i = 0; i < 28; i++) {
      const hx = heatherRng.between(10, width - 10);
      const hy = heatherRng.between(Math.floor(horizonY + 40), height - 20);
      const heather = this.add
        .image(hx, hy, 'deco_heather')
        .setDepth(-8)
        .setAlpha(heatherRng.realInRange(0.4, 0.8))
        .setScale(heatherRng.realInRange(0.6, 1.1))
        .setFlipX(heatherRng.frac() > 0.5);
      heathers.push(heather);
      // Very subtle breeze sway, reduced-particles OFF only
      if (!reduceParticles) {
        this.tweens.add({
          targets: heather,
          angle: heatherRng.realInRange(-4, 4),
          duration: heatherRng.between(3200, 5600),
          ...TWEEN_INFINITE_BREATHE,
        });
        this.cozyTweenTargets.push(heather);
      }
    }

    // === Layer -6: drifting mist bands ===
    if (!reduceParticles) {
      for (let i = 0; i < 8; i++) {
        const mx = heatherRng.between(0, width);
        const my = heatherRng.between(Math.floor(horizonY - 10), Math.floor(horizonY + 40));
        const mist = addMist(
          this, mx, my,
          heatherRng.between(300, 560),
          heatherRng.between(50, 90),
          0xccddee,
          heatherRng.realInRange(0.1, 0.2)
        ).setDepth(-6);
        this.tweens.add({
          targets: mist,
          x: mx + heatherRng.between(80, 220) * (heatherRng.frac() > 0.5 ? 1 : -1),
          alpha: mist.alpha * 0.4,
          duration: heatherRng.between(9000, 15000),
          ...TWEEN_INFINITE_BREATHE,
        });
        this.cozyTweenTargets.push(mist);
      }
    }

    // === Layer -5: ambient enemy silhouettes drifting across ===
    // Lifted from MenuScene pattern. Respects reduceParticles.
    if (!reduceParticles) {
      const enemyTextures = ['tourist', 'chef', 'midge', 'highland_cow', 'eagle', 'sheep'];
      for (let i = 0; i < 6; i++) {
        const tex = enemyTextures[i % enemyTextures.length];
        const ey = Phaser.Math.Between(Math.floor(horizonY + 20), height - 30);
        const sprite = this.add
          .sprite(-30, ey, tex)
          .setAlpha(0.07)
          .setScale(1.2)
          .setDepth(-5);
        this.tweens.add({
          targets: sprite,
          x: width + 30,
          duration: Phaser.Math.Between(9000, 14500),
          delay: i * 1500,
          repeat: -1,
          onRepeat: () => {
            sprite.setY(Phaser.Math.Between(Math.floor(horizonY + 20), height - 30));
          },
        });
        this.cozyTweenTargets.push(sprite);
      }
    }

    const tight = isTightLayout(vp.width, vp.height, uiScale);
    const drop = tight ? 0 : Phaser.Math.Clamp(vp.height - 820, 0, 64);

    // === Title (bigger, bobs) ===
    const titleY = uiTop + 116 + drop;
    const titleText = this.add
      .text(cx, titleY, t('ui.menu.title'),
        textStyle('display', { color: titleColor, align: 'center' }),
      )
      .setOrigin(0.5);
    titleText.setScale(uiScale);
    fitWidth(titleText, vp.width - 16);
    if (!reduceParticles) {
      this.tweens.add({
        targets: titleText,
        y: titleY + 2,
        duration: 2400,
        ...TWEEN_INFINITE_BREATHE,
      });
      this.cozyTweenTargets.push(titleText);
    }

    // === Layer -1: Haggis mascot above the title ===
    // Faces the player with wide eyes — the game's emotional center, resting
    // between runs. Gentle sway tween (skipped on reduceParticles).
    // In a tall window it sits on top of the title. Where there is no room for
    // that it looks over the title, so its legs are left out.
    const mascotTexture = getVariantByKey(DEFAULT_VARIANT_KEY).textureKey;
    // Keep a small gap above the title letters (accounting for the 4px bob tween).
    const lettersTop = titleY - titleText.displayHeight / 2 - 6 * uiScale - uiTop;
    const mascotY = Math.min(50, Math.max(16, lettersTop * 0.56));
    const mascot = this.add
      .sprite(cx, uiTop + mascotY, mascotTexture)
      .setDepth(-1);
    const belowCenter = (drop < 48 ? 0.24 : 0.5) * mascot.height;
    const maxScaleTop = (mascotY - 4) / (mascot.height * 0.5);
    const maxScaleBottom = (lettersTop - mascotY - 4) / belowCenter;
    mascot.setScale(Math.max(0.5, Math.min(2.2 * uiScale, maxScaleTop, maxScaleBottom)));
    if (drop < 48) mascot.setCrop(0, 0, mascot.width, mascot.height * 0.74);
    if (!reduceParticles) {
      this.tweens.add({
        targets: mascot,
        y: mascot.y + 4,
        duration: 1800,
        ...TWEEN_INFINITE_BREATHE,
      });
      this.tweens.add({
        targets: mascot,
        angle: { from: -3, to: 3 },
        duration: 2600,
        ...TWEEN_INFINITE_BREATHE,
      });
      this.cozyTweenTargets.push(mascot);
    }

    // Warmer zero-state on a fresh save: "The glen stirs — yir first run awaits."
    // instead of "The glen remembers: 0 lifetime culls".
    const killCreditCopy = meta.totalKills > 0
      ? t('ui.menu.kill_credits', { count: meta.totalKills })
      : t('ui.menu.kill_credits_fresh');
    const killCreditText = this.add
      .text(cx, titleY + 88, killCreditCopy,
        textStyle('body', { fontSize: '20px', color: subduedColor, align: 'center', wordWrap: { width: Math.max(120, (vp.width - 40) / Math.max(1, uiScale)) } }),
      )
      .setOrigin(0.5);
    killCreditText.setScale(uiScale);

    const suspended = meta.activeRun != null;

    // First-ever visit (no kills yet and no suspended run) — surface the
    // Comfort panel so players discover motion / caption / readability
    // controls before they need them. After the first run the glen
    // remembers, so we stop nagging.
    const isFirstEverVisit = meta.totalKills === 0 && !suspended;
    const hintCopy = suspended
      ? t('ui.menu.hint_suspended')
      : isFirstEverVisit
        ? t('ui.menu.hint_fresh_with_comfort')
        : t('ui.menu.hint_fresh');

    const hintText = this.add
      .text(
        cx,
        titleY + 128,
        hintCopy,
        textStyle('body', { fontSize: '14px', color: hintColor, align: 'center', wordWrap: { width: Math.max(120, (vp.width - 80) / Math.max(1, uiScale)) } }),
      )
      .setOrigin(0.5);
    hintText.setScale(uiScale);

    // === Button cluster — tightened and pulled up ===
    // Previous layout had ~176px of dead space between the hint and the
    // first button. We now anchor the cluster to sit just below the hint
    // (with a ~60px cushion) and keep it compact.
    const btnW = Math.min(240, (vp.width - 24) / uiScale);
    const btnLabelW = btnW * uiScale - 12;
    const btnH = 48;
    const bx = cx;
    // Scaled step helpers — scene sets setScale(uiScale) on each button,
    // so visual heights grow with comfort scale. Hardcoded pixel offsets
    // (btnH + 14) would let neighbouring buttons overlap vertically at
    // uiScale 1.4 (48 + 14 = 62 < 48 * 1.4 = 67.2).
    const gap = Math.round(14 * uiScale);
    const gapTight = Math.round(10 * uiScale);
    const gapLink = Math.round(16 * uiScale);
    const btnHs = Math.round(btnH * uiScale);
    const btnH42 = Math.round(42 * uiScale);
    const startY = titleY + 128 + 60;
    let metaY = startY + btnHs + gap;
    let abandonBtn: Phaser.GameObjects.Rectangle | null = null;
    let abandonLabel: Phaser.GameObjects.Text | null = null;
    let goLoadoutFresh: (() => void) | null = null;

    const goPrimary = () => {
      if (suspended) {
        this.scene.start('Game');
      } else {
        this.scene.start('Menu');
      }
    };

    const { rect: startBtn, label: startTxt } = createGameButton(this, {
      x: bx, y: startY, width: btnW, height: btnH,
      label: suspended ? t('ui.menu.resume_run') : t('ui.menu.start_run'),
      tier: 'primary', fontSize: '20px', uiScale,
    });
    startBtn.setScale(uiScale);
    startTxt.setScale(uiScale);
    fitWidth(startTxt, btnLabelW);
    startBtn.on('pointerdown', goPrimary);

    startTxt.setInteractive({ useHandCursor: true });
    startTxt.on('pointerdown', goPrimary);

    if (suspended) {
      const newY = startY + btnHs + gapTight;
      metaY = newY + btnHs + gap;
      goLoadoutFresh = () => {
        this.saveManager.clearActiveRun();
        this.scene.start('Menu');
      };
      const { rect: abandonRect, label: abandonTxt } = createGameButton(this, {
        x: bx, y: newY, width: btnW, height: 42,
        label: t('ui.menu.new_run_loadout'),
        tier: 'secondary', fontSize: '16px', uiScale,
      });
      abandonBtn = abandonRect;
      abandonBtn.setScale(uiScale);
      abandonTxt.setScale(uiScale);
      fitWidth(abandonTxt, btnLabelW);
      abandonLabel = abandonTxt;
      abandonBtn.on('pointerdown', goLoadoutFresh);
      abandonTxt.setInteractive({ useHandCursor: true });
      abandonTxt.on('pointerdown', goLoadoutFresh);
    }

    // === Daily Challenge ===
    // Slotted between the primary start action and the meta shop. Shows a
    // one-line state readout (seed code + today's attempt/clear status) so
    // players can tell at a glance whether they've engaged with today's
    // challenge. Launches a seeded run that skips the loadout picker —
    // daily rules mean everyone gets the same variant.
    const dailyBtnY = metaY;
    const dailySeed = dailyChallengeSeed();
    const daily = resolveDailyStateDisplay({
      todayKey: currentDailyDateKey(),
      seed: dailySeed,
      seedCode: encodeSeed(dailySeed),
      recorded: meta.dailyChallenge,
    });
    // Daily Challenge uses a two-line layout: factory provides the rect + title,
    // subtitle is a separate text positioned below.
    const { rect: dailyBtn, label: dailyTitle } = createGameButton(this, {
      x: bx, y: dailyBtnY, width: btnW, height: btnH,
      label: t('ui.menu.daily_challenge'),
      tier: 'secondary', fontSize: '17px', uiScale,
      fillOverride: 0x8b6914, hoverOverride: 0xa87e1a, textColorOverride: '#fff3d1',
    });
    dailyBtn.setScale(uiScale);
    // Shift title up to make room for the subtitle — offsets scale with
    // uiScale so the 2-line layout still fits inside the scaled button
    // box at 1.4x (hardcoded ±8/±10 collapsed once glyphs grew).
    const dailyTitleOffset = Math.round(8 * uiScale);
    const dailySubtitleOffset = Math.round(10 * uiScale);
    dailyTitle.setY(dailyBtnY - dailyTitleOffset);
    dailyTitle.setScale(uiScale);
    fitWidth(dailyTitle, btnLabelW);
    const dailySubtitle = this.add
      .text(bx, dailyBtnY + dailySubtitleOffset, daily.subtitle,
        textStyle('small', { color: daily.completed ? '#9de6a8' : '#e2c97a' }),
      )
      .setOrigin(0.5);
    dailySubtitle.setScale(uiScale);
    fitWidth(dailySubtitle, btnLabelW);
    const startDaily = () => this.startSeededRun(daily.seed, { isDaily: true });
    dailyBtn.on('pointerdown', startDaily);
    dailyTitle.setInteractive({ useHandCursor: true });
    dailyTitle.on('pointerdown', startDaily);
    dailySubtitle.setInteractive({ useHandCursor: true });
    dailySubtitle.on('pointerdown', startDaily);

    // W27 Friend Challenges — small text link shown only when ≥1 challenge received.
    const challenges = this.saveManager.getFriendChallenges();
    let challengesLinkH = 0;
    let challengesLink: Phaser.GameObjects.Text | null = null;
    if (challenges.length > 0) {
      const seedLinkStyle = resolveSeedLinkStyle(highContrastUi, titleColor);
      const challengeLinkY = dailyBtnY + btnHs + Math.round(10 * uiScale);
      challengesLinkH = Math.round(22 * uiScale);
      const challengesTxt = this.add
        .text(bx, challengeLinkY, t('ui.menu.challenges', { n: challenges.length }), {
          fontFamily: GAME_FONT,
          fontSize: '13px',
          color: seedLinkStyle.idle.color,
          stroke: seedLinkStyle.idle.stroke,
          strokeThickness: seedLinkStyle.idle.strokeThickness,
        })
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true });
      challengesTxt.setScale(uiScale);
      challengesLink = challengesTxt;
      challengesTxt.on('pointerover', () => {
        challengesTxt.setColor(seedLinkStyle.hover.color);
        challengesTxt.setStroke(seedLinkStyle.hover.stroke, seedLinkStyle.hover.strokeThickness);
      });
      challengesTxt.on('pointerout', () => {
        challengesTxt.setColor(seedLinkStyle.idle.color);
        challengesTxt.setStroke(seedLinkStyle.idle.stroke, seedLinkStyle.idle.strokeThickness);
      });
      challengesTxt.on('pointerdown', () => {
        const { width: sw, height: sh } = this.scale;
        const dismissPanel = pinToScreen(this, () => showFriendChallengesPanel({
          scene: this,
          centerX: sw / 2,
          centerY: sh / 2,
          panelW: Math.min(420 * uiScale, sw - 40),
          panelH: Math.min(360 * uiScale, sh - 60),
          depth: 200,
          uiScale,
          saveManager: this.saveManager,
          onStartChallenge: (record: FriendChallengeRecord) => {
            this.saveManager.clearActiveRun();
            this.scene.start('Game', {
              seed: record.seed,
              forceVariantKey: record.variantKey,
              curseKey: record.curseKey,
              sharedRunMeta: {
                seed: record.seed,
                variantKey: record.variantKey,
                curseKey: record.curseKey,
                challenge: {
                  outcome: record.targetOutcome,
                  timeSurvivedSec: record.targetTimeSec,
                },
              },
            });
          },
        }));
        void dismissPanel; // returned dismiss fn — panel self-manages via overlay click
      });
    }

    const metaY2 = dailyBtnY + btnHs + challengesLinkH + gap;
    const { rect: metaBtn, label: metaTxt } = createGameButton(this, {
      x: bx, y: metaY2, width: btnW, height: btnH,
      label: t('ui.menu.meta_upgrades'),
      tier: 'secondary', fontSize: '18px', uiScale,
      fillOverride: 0x2d6a3e, hoverOverride: 0x3a8f4f,
    });
    metaBtn.setScale(uiScale);
    metaTxt.setScale(uiScale);
    fitWidth(metaTxt, btnLabelW);
    metaBtn.on('pointerdown', () => {
      this.scene.start('MetaShop');
    });
    metaTxt.setInteractive({ useHandCursor: true });
    metaTxt.on('pointerdown', () => {
      this.scene.start('MetaShop');
    });

    // === Reflection row: Chronicle | Almanac | Deeds (3-col thirds) ===
    // Three meta-reflection surfaces laid out horizontally to keep the menu
    // compact. Chronicle = runs journal; Almanac = discovery log; Deeds =
    // achievements. All three hidden on fresh saves so the first-run player
    // sees only the core ladder. Row width widened past btnW so the 3
    // labels ("CHRONICLE" / "ALMANAC" / "YIR DEEDS") fit at 13px mono
    // without cropping.
    const hasAnyRun = gameplay.totalRuns > 0;
    const reflectionY = metaY2 + btnHs + gap;
    const reflectionRowW = Math.min(300, vp.width - 16);
    const reflectionRow: Array<Phaser.GameObjects.Rectangle | Phaser.GameObjects.Text> = [];
    const reflectionGap = 10;
    const thirdBtnW = (reflectionRowW - reflectionGap * 2) / 3;
    let chronicleBtn: Phaser.GameObjects.Rectangle | null = null;
    let almanacBtn: Phaser.GameObjects.Rectangle | null = null;
    let deedsBtn: Phaser.GameObjects.Rectangle | null = null;
    const goChronicle = clickToScene(this, 'Chronicle');
    const goAlmanac = clickToScene(this, 'Almanac');
    const goDeeds = clickToScene(this, 'Deeds');
    if (hasAnyRun) {
      // Chronicle (left). The third-width reflection buttons share a row,
      // so setScale(uiScale) on each rect would grow their edges inward
      // past the 10px gap and visually merge them at 1.4x. Leave the rect
      // at its natural width; only the label scales with uiScale (via the
      // factory's internal setScale) so text stays legible at comfort
      // settings. The rect dimensions (thirdBtnW × 42) keep the tap
      // target predictable across every uiScale.
      const chronicleX = bx - thirdBtnW - reflectionGap;
      const { rect: chronicleRect, label: chronicleTxt } = createGameButton(this, {
        x: chronicleX, y: reflectionY, width: thirdBtnW, height: 42,
        label: t('ui.menu.chronicle'),
        tier: 'tertiary', fontSize: '13px', uiScale,
      });
      chronicleBtn = chronicleRect;
      chronicleBtn.on('pointerdown', goChronicle);
      fitWidth(chronicleTxt, thirdBtnW - 6);
      reflectionRow.push(chronicleRect, chronicleTxt);
      chronicleTxt.setInteractive({ useHandCursor: true });
      chronicleTxt.on('pointerdown', goChronicle);

      // Almanac (centre) — discoveries sit between runs and achievements.
      const { rect: almanacRect, label: almanacTxt } = createGameButton(this, {
        x: bx, y: reflectionY, width: thirdBtnW, height: 42,
        label: t('ui.menu.almanac'),
        tier: 'tertiary', fontSize: '13px', uiScale,
      });
      almanacBtn = almanacRect;
      almanacBtn.on('pointerdown', goAlmanac);
      fitWidth(almanacTxt, thirdBtnW - 6);
      reflectionRow.push(almanacRect, almanacTxt);
      almanacTxt.setInteractive({ useHandCursor: true });
      almanacTxt.on('pointerdown', goAlmanac);

      // Deeds (right).
      const deedsX = bx + thirdBtnW + reflectionGap;
      const { rect: deedsRect, label: deedsTxt } = createGameButton(this, {
        x: deedsX, y: reflectionY, width: thirdBtnW, height: 42,
        label: t('ui.menu.deeds'),
        tier: 'tertiary', fontSize: '13px', uiScale,
      });
      deedsBtn = deedsRect;
      deedsBtn.on('pointerdown', goDeeds);
      fitWidth(deedsTxt, thirdBtnW - 6);
      reflectionRow.push(deedsRect, deedsTxt);
      deedsTxt.setInteractive({ useHandCursor: true });
      deedsTxt.on('pointerdown', goDeeds);
    }

    const optY = (hasAnyRun ? reflectionY + btnH42 : metaY2 + btnHs) + gap;
    const { rect: optBtn, label: optTxt } = createGameButton(this, {
      x: bx, y: optY, width: btnW, height: 42,
      label: t('ui.menu.options'),
      tier: 'tertiary', fontSize: '17px', uiScale,
    });
    optBtn.setScale(uiScale);
    optTxt.setScale(uiScale);
    optBtn.on('pointerdown', () => {
      this.scene.start('Settings');
    });
    optTxt.setInteractive({ useHandCursor: true });
    optTxt.on('pointerdown', () => {
      this.scene.start('Settings');
    });

    // === Custom seed link ===
    // Secondary text-only affordance. Prompts the user for a checksummed share
    // code (or raw integer) and launches a seeded run. Uses window.prompt
    // for cross-platform simplicity — a full in-game keyboard overlay is
    // future work if mobile UX feedback demands it.
    const customSeedY = optY + btnH42 + gapLink;
    const seedLinkStyle = resolveSeedLinkStyle(highContrastUi, titleColor);
    const customSeedTxt = this.add
      .text(bx, customSeedY, t('ui.menu.enter_seed'), {
        fontFamily: GAME_FONT,
        fontSize: '14px',
        color: seedLinkStyle.idle.color,
        fontStyle: 'italic',
        stroke: seedLinkStyle.idle.stroke,
        strokeThickness: seedLinkStyle.idle.strokeThickness,
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    customSeedTxt.setScale(uiScale);
    customSeedTxt.on('pointerover', () => {
      customSeedTxt.setColor(seedLinkStyle.hover.color);
      customSeedTxt.setStroke(seedLinkStyle.hover.stroke, seedLinkStyle.hover.strokeThickness);
    });
    customSeedTxt.on('pointerout', () => {
      customSeedTxt.setColor(seedLinkStyle.idle.color);
      customSeedTxt.setStroke(seedLinkStyle.idle.stroke, seedLinkStyle.idle.strokeThickness);
    });
    customSeedTxt.on('pointerdown', () => this.promptCustomSeed());

    // === Rerun last seed link ===
    // One-tap shortcut to rerun the most recent history entry's seed +
    // variant. Hidden when history has no seeded entries (legacy saves
    // or fresh installs).
    const lastRunEntry = findLastSeededRun(gameplay.runHistory);
    let rerunLink: Phaser.GameObjects.Text | null = null;
    if (lastRunEntry) {
      const rerunLastY = customSeedY + Math.round(22 * uiScale);
      const rerunTxt = this.add
        .text(bx, rerunLastY, t('ui.menu.rerun_last'), {
          fontFamily: GAME_FONT,
          fontSize: '14px',
          color: seedLinkStyle.idle.color,
          fontStyle: 'italic',
          stroke: seedLinkStyle.idle.stroke,
          strokeThickness: seedLinkStyle.idle.strokeThickness,
        })
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true });
      rerunTxt.setScale(uiScale);
      rerunLink = rerunTxt;
      rerunTxt.on('pointerover', () => {
        rerunTxt.setColor(seedLinkStyle.hover.color);
        rerunTxt.setStroke(seedLinkStyle.hover.stroke, seedLinkStyle.hover.strokeThickness);
      });
      rerunTxt.on('pointerout', () => {
        rerunTxt.setColor(seedLinkStyle.idle.color);
        rerunTxt.setStroke(seedLinkStyle.idle.stroke, seedLinkStyle.idle.strokeThickness);
      });
      rerunTxt.on('pointerdown', () => {
        this.saveManager.clearActiveRun();
        this.scene.start('Game', {
          seed: lastRunEntry.runSeed,
          forceVariantKey: lastRunEntry.variantKey,
        });
      });
    }

    // On a phone or with larger text the lines above take more room than
    // their offsets allow for, so push down whatever would overlap.
    const menuRows = [
      [titleText],
      [killCreditText],
      [hintText],
      [startBtn, startTxt],
      abandonBtn && abandonLabel ? [abandonBtn, abandonLabel] : [],
      [dailyBtn, dailyTitle, dailySubtitle],
      challengesLink ? [challengesLink] : [],
      [metaBtn, metaTxt],
      reflectionRow,
      [optBtn, optTxt],
      [customSeedTxt],
      rerunLink ? [rerunLink] : [],
    ];
    if (!tight && rerunLink && rerunLink.getBounds().bottom > uiBottom - 80) {
      // A short window: the two text links share one line.
      const lineW = customSeedTxt.displayWidth + 28 + rerunLink.displayWidth;
      customSeedTxt.setX(bx - (lineW - customSeedTxt.displayWidth) / 2);
      rerunLink.setPosition(bx + (lineW - rerunLink.displayWidth) / 2, customSeedY);
    }
    const menuBottom = tight
      ? stackRows(menuRows, 8)
      : Math.max(...menuRows.flat().map((o) => o.getBounds().bottom));

    // === Link to the new game ===
    // Only once this game has moved out of /wild/ (see basePath.ts).
    const newGame = newGameUrl(import.meta.env.BASE_URL);
    const goNewGame = () => { if (newGame) window.location.assign(newGame); };
    const newGameBox = newGame === null ? null : createNewGameLink(this, {
      x: vp.x,
      y: uiTop,
      // The haggis fills about 80% of its sprite.
      width: vp.width / 2 - mascot.displayWidth * 0.42,
      uiScale,
      style: seedLinkStyle,
      onActivate: goNewGame,
    });

    // === Stats summary for returning players ===
    // Two lines: existing bests strip + richer history summary with win rate
    // and trend. Warm, subdued — progress, not a scoreboard.
    const footerRows: Phaser.GameObjects.Text[][] = [];
    if (gameplay.totalRuns > 0) {
      // MainMenu always shows the short strip (the full home page never has
      // room for the long variant regardless of viewport).
      const statsLine = formatMenuStatsStrip({
        bestTime: gameplay.bestTime,
        bestKills: gameplay.bestKills,
        bestCombo: gameplay.bestCombo,
        totalRuns: gameplay.totalRuns,
        victories: gameplay.victories,
        gold: gameplay.gold,
        viewWidth: 0, // < 1150 threshold → always picks the short variant
      });
      const footerPalette = resolveMenuFooterPalette(highContrastUi);
      const statsText = this.add
        .text(cx, uiBottom - 58, statsLine,
          textStyle('small', { color: footerPalette.statsStrip, align: 'center', wordWrap: { width: Math.max(160, (vp.width - 48) / Math.max(1, uiScale)) } }),
        )
        .setOrigin(0.5, 1)
        .setScale(uiScale);
      footerRows.push([statsText]);

      const runHistory = gameplay.runHistory;
      const historyLine = formatMenuHistorySummary(runHistory, gameplay.totalRuns);
      if (historyLine) {
        const historyText = this.add
          .text(cx, uiBottom - 40, historyLine,
            textStyle('subtitle', { color: footerPalette.historyStrip, align: 'center', wordWrap: { width: Math.max(160, (vp.width - 48) / Math.max(1, uiScale)) } }),
          )
          .setOrigin(0.5, 1)
          .setScale(uiScale);
        footerRows.push([historyText]);
      }
    }

    // === Bottom credit strip (inside visible viewport / safe area) ===
    const footerPalette = resolveMenuFooterPalette(highContrastUi);
    const creditX = vp.x + vp.width - Math.max(10, 14 * uiScale);
    const creditBuilt = this.add
      .text(creditX, uiBottom - 28, t('ui.menu.built_on_moor'),
        textStyle('subtitle', { color: footerPalette.creditText }),
      )
      .setOrigin(1, 1)
      .setScale(uiScale);
    const creditVer = this.add
      .text(creditX, uiBottom - 12, `v${__APP_VERSION__}`,
        textStyle('small', { color: footerPalette.creditText }),
      )
      .setOrigin(1, 1)
      .setScale(uiScale);
    if (footerPalette.creditStroke) {
      creditBuilt.setStroke(footerPalette.creditStroke.color, footerPalette.creditStroke.thickness);
      creditVer.setStroke(footerPalette.creditStroke.color, footerPalette.creditStroke.thickness);
    }

    const footerTopNow = Math.min(uiBottom, ...footerRows.map(([line]) => line!.getBounds().top));
    if (tight || menuBottom + 4 > footerTopNow) {
      // On a wide screen the credits sit beside the other footer lines. On a
      // phone those wrap, so the credits go under them.
      if (vp.width < NARROW_SCREEN_PX || uiScale > 1) footerRows.push([creditBuilt], [creditVer]);
      // Use the free space above the footer before asking the player to scroll.
      const footerTop = Math.min(...footerRows.map(([line]) => line!.getBounds().top));
      const overflow = stackRows(footerRows, 2) + 8 - uiBottom;
      const lift = Math.min(overflow, footerTop - menuBottom - 8);
      if (lift > 0) for (const [line] of footerRows) line!.y -= lift;
      const contentBottom = stackRows([...menuRows, ...footerRows], 2);
      installMenuScroll(this, { contentBottom: contentBottom + 8 });
    }

    const words = [...menuRows, ...footerRows, [creditBuilt], [creditVer]].flat().map((o) => o.getBounds());
    const lightFire = (x: number, y: number): void => {
      this.cozyTweenTargets.push(...addCampfire(this, x, y));
      words.push(new Phaser.Geom.Rectangle(x - 34, y - 100, 68, 108));
    };
    if (!reduceParticles) {
      // The campfire burns in the gap above the foot lines. In a low, wide
      // window it burns on the moor beside the buttons.
      const gapTop = Math.max(...menuRows.flat().map((o) => o.getBounds().bottom));
      const gap = Math.min(uiBottom, ...footerRows.map(([line]) => line!.getBounds().top)) - gapTop;
      if (gap >= CAMPFIRE_HEIGHT + 24) {
        lightFire(cx, gapTop + (gap + CAMPFIRE_HEIGHT) / 2);
      } else if (vp.width >= 760) {
        lightFire(cx + btnW / 2 + 110, Math.max(horizonY + 60, optBtn.y + 20));
      }
    }
    // No heather under the words, nor in the fire and its smoke.
    for (const h of heathers) {
      const b = Phaser.Geom.Rectangle.Inflate(h.getBounds(), 4, 4);
      if (words.some((w) => Phaser.Geom.Intersects.RectangleToRectangle(w, b))) h.setVisible(false);
    }

    // Ambient moor wind — cozy between storms
    if (!reduceParticles) audio.startAmbientWind();

    // === Gamepad navigation wiring + T407 DOM focus mirror ===
    // Daily Challenge sits between Start and Meta Upgrades in focus order so
    // a player with a controller can land on it without cycling through the
    // whole menu.
    type DomRow = { id: string; label: string; onActivate: () => void };
    type RowMeta = { id: string; label: string };
    const entries: GamepadMenuEntry[] = [];
    const domRows: DomRow[] = [];
    const pushMain = (rect: Phaser.GameObjects.Rectangle, row: RowMeta, activate: () => void) => {
      entries.push({ rect, activate });
      domRows.push({ id: row.id, label: row.label, onActivate: activate });
    };

    const primaryLabel = suspended ? t('ui.menu.resume_run') : t('ui.menu.start_run');
    pushMain(startBtn, { id: 'main-start', label: primaryLabel }, goPrimary);
    if (abandonBtn && goLoadoutFresh) {
      pushMain(abandonBtn, { id: 'main-abandon', label: t('ui.menu.new_run_loadout') }, goLoadoutFresh);
    }
    const dailyDomLabel = `${t('ui.menu.daily_challenge')} — ${daily.subtitle}`;
    pushMain(dailyBtn, { id: 'main-daily', label: dailyDomLabel }, startDaily);
    pushMain(metaBtn, { id: 'main-meta', label: t('ui.menu.meta_upgrades') }, () => {
      this.scene.start('MetaShop');
    });
    if (chronicleBtn) {
      pushMain(chronicleBtn, { id: 'main-chronicle', label: t('ui.menu.chronicle') }, goChronicle);
    }
    if (almanacBtn) {
      pushMain(almanacBtn, { id: 'main-almanac', label: t('ui.menu.almanac') }, goAlmanac);
    }
    if (deedsBtn) {
      pushMain(deedsBtn, { id: 'main-deeds', label: t('ui.menu.deeds') }, goDeeds);
    }
    pushMain(optBtn, { id: 'main-options', label: t('ui.menu.options') }, () => {
      this.scene.start('Settings');
    });
    // Last, so the number keys for the other rows stay the same.
    if (newGameBox) {
      pushMain(newGameBox, { id: 'main-new-game', label: t('ui.menu.new_game_link') }, goNewGame);
    }

    this.gamepadNav = new GamepadMenuNav(this, entries, {
      onHighlightChange: (i) => this.domFocusLayer?.setFocusedIndex(i),
    });
    const mainMenuFocusDescription = suspended
      ? t('ui.menu.hint_suspended')
      : isFirstEverVisit
        ? t('ui.menu.hint_fresh_with_comfort')
        : t('ui.menu.hint_fresh');
    this.installMainMenuDomLayer(domRows, mainMenuFocusDescription);
    this.installMainMenuKeyboardShortcuts();

    this.events.once('shutdown', () => {
      audio.stopAmbientWind();
      this.uninstallMainMenuKeyboardShortcuts();
      this.domFocusLayer?.destroy();
      this.domFocusLayer = null;
      // Kill every decoration tween so they don't leak across scene restarts.
      for (const target of this.cozyTweenTargets) {
        try { this.tweens.killTweensOf(target); } catch { /* ignore */ }
      }
      this.cozyTweenTargets = [];
      try { this.tweens.killAll(); } catch { /* ignore */ }
      this.gamepadNav?.destroy();
      this.gamepadNav = null;
    });
  }

  private installMainMenuDomLayer(
    rows: readonly { id: string; label: string; onActivate: () => void }[],
    description: string,
  ): void {
    this.domFocusLayer?.destroy();
    this.domFocusLayer = null;
    if (typeof document === 'undefined' || rows.length === 0) return;
    const actions = wrapLabeledDomFocusActions(rows);
    const idx = this.gamepadNav?.getIndex() ?? 0;
    const titleOneLine = t('ui.menu.title').replace(/\n/g, ' ');
    this.domFocusLayer = createDomFocusLayer({
      id: 'whs-main-menu-focus-layer',
      label: titleOneLine,
      description,
      role: 'group',
      actions,
      initialFocusIndex: idx,
      onFocusIndexChange: (index) => {
        this.gamepadNav?.syncExternalIndex(index);
      },
    });
    this.domFocusLayer.setFocusedIndex(idx);
  }

  private installMainMenuKeyboardShortcuts(): void {
    this.uninstallMainMenuKeyboardShortcuts();
    if (!this.input.keyboard) return;
    this.hubKeyboardUnbind = bindHubMenuKeyboardNav(this, () => this.gamepadNav);
  }

  private uninstallMainMenuKeyboardShortcuts(): void {
    this.hubKeyboardUnbind?.();
    this.hubKeyboardUnbind = undefined;
  }

  /**
   * Prompt for a seed share code (or raw integer) and launch a run with it.
   * Invalid input shows a best-effort message and no-ops. Uses the native
   * browser prompt so we don't need a full in-game keyboard overlay — seed
   * entry is an advanced feature; the Daily button is the main path.
   */
  private promptCustomSeed(): void {
    if (typeof window === 'undefined') return;
    const raw = window.prompt(t('ui.menu.seed_prompt'));
    if (raw == null) return; // user cancelled
    const seed = parseSeedInput(raw);
    if (seed == null) {
      if (typeof window.alert === 'function') {
        window.alert(t('ui.menu.seed_invalid'));
      }
      return;
    }
    this.startSeededRun(seed, { isDaily: false });
  }

  /** Launch GameScene with a specific seed, bypassing the loadout picker. */
  private startSeededRun(seed: number, opts: { isDaily: boolean }): void {
    // Clear any suspended run — a seeded start shouldn't collide with an
    // in-flight normal run's resume payload, and the player's persisted
    // variant choice is preserved (overridden per-run via init data).
    this.saveManager.clearActiveRun();
    const data: GameSceneInitData = {
      seed,
      isDaily: opts.isDaily,
      forceVariantKey: DEFAULT_VARIANT_KEY,
    };
    this.scene.start('Game', data);
  }
}
