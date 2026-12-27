/**
 * Layout of the run result screen.
 *
 * How many lines each block has depends on the run, so fixed places made them
 * run into each other. Here each block goes under the one before, and each
 * panel grows to fit its text. A page that fits is centred. A taller one
 * scrolls, with the three action buttons kept at the bottom of the screen.
 */
import * as Phaser from 'phaser';
import { PALETTE } from '../../art/palettes';
import { fitWidth, flowRows, installMenuScroll, stackRows } from '../../ui/smallScreen';
import {
  paintButtonShadow,
  paintButtonTrim,
  paintHighlandPanelFrame,
  paintThistleDivider,
} from '../../ui/highlandChrome';

type Obj = Phaser.GameObjects.GameObject;
type Text = Phaser.GameObjects.Text;
type Rect = Phaser.GameObjects.Rectangle;
type Movable = Text | Rect | Phaser.GameObjects.Sprite | Phaser.GameObjects.Arc;

const isText = (o: Obj): o is Text => o.type === 'Text';
const isRect = (o: Obj): o is Rect => o.type === 'Rectangle';

/** Each call returns the objects added to the scene since the call before. */
export function trackAdded(scene: Phaser.Scene): () => Obj[] {
  let seen = new Set(scene.children.list);
  return () => {
    const added = scene.children.list.filter((o) => !seen.has(o));
    seen = new Set(scene.children.list);
    return added;
  };
}

export interface GameOverParts {
  panel: Rect;
  /** Title, subtitle, banner, insight and name lines, in reading order. */
  header: Obj[];
  variantChip: Obj[];
  curseChip: Obj[];
  /** The four boxes: stats, weapons, gold, unlocks. */
  boxes: { stats: Rect; weapons: Rect; gold: Rect; unlock: Rect };
  /** Stat cells in reading order, three to a row: label, value, optional badge. */
  statCells: Text[][];
  loadout: Obj[];
  gold: Obj[];
  /** Drawn here, as its sparkles need the final position. */
  renderUnlock: (y: number) => void;
  links: Obj[];
  buttons: Obj[];
  tale: Obj[];
  /** Optional theme accent colour for panel chrome (gold on victory, crimson on death). */
  accentColor?: number;
}

const GAP = 5;

export function layoutGameOver(scene: Phaser.Scene, parts: GameOverParts, uiScale: number): void {
  const { width, height } = scene.scale;
  const { panel, boxes } = parts;
  const centerX = panel.x;
  const boxW = panel.width - 28;
  const textW = boxW - 18;
  const accentColor = parts.accentColor ?? PALETTE.gold.aged;

  const prepare = (text: Text, maxW = textW): Text => {
    text.setScale(uiScale).setAlign('center').setWordWrapWidth(maxW / uiScale);
    return fitWidth(text, maxW);
  };
  /** Lays `rows` out inside `box`, starting at `top`. Returns the box's bottom. */
  const fillBox = (box: Rect, top: number, rows: readonly (readonly Movable[])[]): number => {
    const bottom = flowRows(rows, top + GAP, 2) + GAP;
    box.setSize(boxW, bottom - top).setY((top + bottom) / 2);
    return bottom;
  };

  const top = 4;
  let y = top + 8;
  y = flowRows(parts.header.filter(isText).map((text) => [prepare(text)]), y, 2) + 12;
  const dividerY = y - 6;

  // Variant chip: framed brass medallion portrait on the left, name and flavour beside it.
  const chip = parts.variantChip.find(isRect);
  let chipSprite: Phaser.GameObjects.Sprite | undefined;
  if (chip) {
    const [eyebrow, ...lines] = parts.variantChip.filter(isText);
    const sprite = parts.variantChip.find((o): o is Phaser.GameObjects.Sprite => o.type === 'Sprite');
    chipSprite = sprite;
    y = flowRows([[prepare(eyebrow!)]], y, 0) + 3;
    const left = centerX - boxW / 2 + 16 + (sprite ? sprite.displayWidth + 10 : 0);
    const right = centerX + boxW / 2 - 10;
    for (const line of lines) prepare(line, right - left).setX((left + right) / 2);
    const chipY = chip.y;
    const linesBottom = fillBox(chip, y, lines.map((line) => [line]));
    const bottom = Math.max(linesBottom, y + (sprite ? sprite.displayHeight + 6 : 0));
    const slack = (bottom - linesBottom) / 2;
    for (const line of lines) line.y += slack;
    chip.setSize(boxW, bottom - y).setY((y + bottom) / 2);
    sprite?.setPosition(centerX - boxW / 2 + 14 + sprite.displayWidth / 2, chip.y);
    for (const o of parts.variantChip) {
      if (o.type === 'Arc') (o as Phaser.GameObjects.Arc).y += chip.y - chipY;
    }
    y = bottom + 4;
  }

  const curseBox = parts.curseChip.find(isRect);
  if (curseBox) y = fillBox(curseBox, y, parts.curseChip.filter(isText).map((text) => [prepare(text)])) + 4;

  const colW = boxW / 3;
  const statRows: Text[][] = [];
  parts.statCells.forEach((cell, i) => {
    const row = Math.floor(i / 3) * 3;
    cell.forEach((text, part) => {
      // Badge: normally right of the value, where a phone has no room.
      if (part === 2) text.setOrigin(0.5);
      prepare(text, colW - 6).setX(centerX + ((i % 3) - 1) * colW);
      (statRows[row + part] ??= []).push(text);
    });
  });
  y = fillBox(boxes.stats, y, statRows.filter(Boolean)) + 4;

  // The damage table is columns of text: shrink it rather than wrap it.
  const loadout = parts.loadout.filter(isText);
  loadout.forEach((text, i) => {
    if (i < loadout.length - 1) prepare(text);
    else fitWidth(text.setWordWrapWidth(null), textW);
  });
  y = fillBox(boxes.weapons, y, loadout.map((text) => [text])) + 4;
  y = fillBox(boxes.gold, y, parts.gold.filter(isText).map((text) => [prepare(text)])) + 4;

  const takeAdded = trackAdded(scene);
  parts.renderUnlock(y + GAP);
  const unlock = takeAdded();
  const unlockBottom = stackRows(unlock.filter(isText).map((text) => [prepare(text)]), 3) + GAP;
  boxes.unlock.setSize(boxW, unlockBottom - y).setY((y + unlockBottom) / 2);
  y = unlockBottom + 3;

  // Seed and share links: those on one line stay side by side.
  const linkRows = new Map<number, Text[]>();
  for (const link of parts.links.filter(isText)) {
    linkRows.set(link.y, [...(linkRows.get(link.y) ?? []), link]);
  }
  const linkPadY = width >= 600 ? 2 : 5;
  for (const row of linkRows.values()) {
    row.forEach((link, i) => {
      const slot = textW / row.length;
      link.setPadding(4, linkPadY);
      prepare(link, slot - 4).setX(centerX - textW / 2 + slot * (i + 0.5));
    });
  }
  y = flowRows([...linkRows.values()], y, 0) + 2;
  y = flowRows(parts.tale.filter(isText).map((text) => [prepare(text)]), y, 2) + GAP;

  const panelH = y - top;
  panel.setSize(panel.width, panelH).setY((top + y) / 2);

  // Paint crafted Highland chronicle framing, tartan sheen, thistle divider,
  // and variant portrait medallion in scroll-space so it moves seamlessly with the card.
  let chromeGfx: Phaser.GameObjects.Graphics | null = null;
  if (typeof scene.add.graphics === 'function') {
    chromeGfx = scene.add.graphics().setDepth(panel.depth + 0.5).setScrollFactor(1).setAlpha(0);
    const pLeft = centerX - panel.width / 2;
    paintHighlandPanelFrame(chromeGfx, pLeft, top, panel.width, panelH, accentColor, {
      tartanPrimary: PALETTE.heather.dark,
      tartanAlpha: 0.045,
      headerBandH: 88,
      cornerMarks: true,
    });
    paintThistleDivider(chromeGfx, centerX, dividerY, Math.min(280, boxW - 40), accentColor, PALETTE.heather.bright);
    if (chipSprite) {
      const r = Math.min(34, Math.max(24, chipSprite.displayWidth * 0.48));
      chromeGfx.fillStyle(0x0d1220, 0.9);
      chromeGfx.fillCircle(chipSprite.x, chipSprite.y, r);
      chromeGfx.lineStyle(1.5, PALETTE.gold.aged, 0.72);
      chromeGfx.strokeCircle(chipSprite.x, chipSprite.y, r);
    }
    scene.tweens.add({ targets: chromeGfx, alpha: 1, duration: 360, delay: 220 });
  }

  // Everything so far scrolls with the page; the buttons do not.
  const scrolling: Obj[] = [
    panel, ...Object.values(boxes), ...parts.header, ...parts.variantChip, ...parts.curseChip,
    ...parts.statCells.flat(), ...parts.loadout, ...parts.gold, ...unlock, ...parts.links, ...parts.tale,
  ];
  if (chromeGfx) scrolling.push(chromeGfx);
  for (const o of scrolling) (o as Movable).setScrollFactor(1);

  const barH = 52;
  // The camera moves the page, so what is still flying to its place stays in step.
  const spare = Math.max(0, height - (y + 4 + barH));
  scene.cameras.main.scrollY = -Math.floor(spare / 2);
  const barY = Math.min(y + 4 + barH / 2 + Math.floor(spare / 2), height - barH / 2);
  scene.add.rectangle(width / 2, barY, width, barH, 0x0e1322, 0.98)
    .setName('sticky-bar')
    .setScrollFactor(0)
    .setDepth(210)
    .setInteractive();

  let barChrome: Phaser.GameObjects.Graphics | null = null;
  let barTrim: Phaser.GameObjects.Graphics | null = null;
  if (typeof scene.add.graphics === 'function') {
    barChrome = scene.add.graphics().setScrollFactor(0).setDepth(210.5);
    barChrome.fillStyle(PALETTE.gold.aged, 0.52);
    barChrome.fillRect(0, barY - barH / 2, width, 1.5);
    barTrim = scene.add.graphics().setScrollFactor(0).setDepth(211.5).setAlpha(0);
    scene.tweens.add({ targets: barTrim, alpha: 1, duration: 260, delay: 1240 });
  }
  let btnIdx = 0;
  parts.buttons.forEach((o, i) => {
    if (isRect(o)) {
      o.setY(barY).setDepth(211);
      const label = parts.buttons[i + 1];
      if (label && isText(label)) fitWidth(label, o.width - 10).setY(barY).setDepth(212);
      if (barChrome && barTrim && typeof o.getBounds === 'function') {
        const b = o.getBounds();
        paintButtonShadow(barChrome, b, btnIdx === 0 ? 0x1a78d8 : undefined);
        paintButtonTrim(barTrim, b, {
          border: btnIdx === 0 ? PALETTE.gold.warm : btnIdx === 1 ? PALETTE.gold.bright : PALETTE.stone.highlight,
          borderAlpha: btnIdx === 0 ? 0.9 : 0.72,
          rivets: btnIdx < 2,
        });
      }
      btnIdx++;
    }
  });
  installMenuScroll(scene, { contentBottom: y + 4 + barH });
}
