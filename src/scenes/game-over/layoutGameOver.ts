/**
 * Layout of the run result screen.
 *
 * How many lines each block has depends on the run, so fixed places made them
 * run into each other. Here each block goes under the one before, and each
 * panel grows to fit its text. A page that fits is centred. A taller one
 * scrolls, with the three action buttons kept at the bottom of the screen.
 */
import * as Phaser from 'phaser';
import { COLORS } from '../../config';
import { fitWidth, flowRows, installMenuScroll, stackRows } from '../../ui/smallScreen';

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
}

const GAP = 8;

export function layoutGameOver(scene: Phaser.Scene, parts: GameOverParts, uiScale: number): void {
  const { width, height } = scene.scale;
  const { panel, boxes } = parts;
  const centerX = panel.x;
  const boxW = panel.width - 24;
  const textW = boxW - 16;

  const prepare = (text: Text, maxW = textW): Text => {
    text.setScale(uiScale).setAlign('center').setWordWrapWidth(maxW / uiScale);
    return fitWidth(text, maxW);
  };
  /** Lays `rows` out inside `box`, starting at `top`. Returns the box's bottom. */
  const fillBox = (box: Rect, top: number, rows: readonly (readonly Movable[])[]): number => {
    const bottom = flowRows(rows, top + GAP, 4) + GAP;
    box.setSize(boxW, bottom - top).setY((top + bottom) / 2);
    return bottom;
  };

  const top = 8;
  let y = top + 12;
  y = flowRows(parts.header.filter(isText).map((text) => [prepare(text)]), y, 4) + GAP;

  // Variant chip: picture on the left, name and flavour beside it.
  const chip = parts.variantChip.find(isRect);
  if (chip) {
    const [eyebrow, ...lines] = parts.variantChip.filter(isText);
    const sprite = parts.variantChip.find((o): o is Phaser.GameObjects.Sprite => o.type === 'Sprite');
    y = flowRows([[prepare(eyebrow!)]], y, 0) + 4;
    const left = centerX - boxW / 2 + 10 + (sprite ? sprite.displayWidth + 8 : 0);
    const right = centerX + boxW / 2 - 8;
    for (const line of lines) prepare(line, right - left).setX((left + right) / 2);
    const chipY = chip.y;
    const linesBottom = fillBox(chip, y, lines.map((line) => [line]));
    const bottom = Math.max(linesBottom, y + (sprite ? sprite.displayHeight + 4 : 0));
    const slack = (bottom - linesBottom) / 2;
    for (const line of lines) line.y += slack;
    chip.setSize(boxW, bottom - y).setY((y + bottom) / 2);
    sprite?.setPosition(centerX - boxW / 2 + 10 + sprite.displayWidth / 2, chip.y);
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
  const unlockBottom = stackRows(unlock.filter(isText).map((text) => [prepare(text)]), 4) + GAP;
  boxes.unlock.setSize(boxW, unlockBottom - y).setY((y + unlockBottom) / 2);
  y = unlockBottom + 4;

  // Seed and share links: those on one line stay side by side.
  const linkRows = new Map<number, Text[]>();
  for (const link of parts.links.filter(isText)) {
    linkRows.set(link.y, [...(linkRows.get(link.y) ?? []), link]);
  }
  for (const row of linkRows.values()) {
    row.forEach((link, i) => {
      const slot = textW / row.length;
      link.setPadding(4, 7);
      prepare(link, slot - 4).setX(centerX - textW / 2 + slot * (i + 0.5));
    });
  }
  y = flowRows([...linkRows.values()], y, 0) + 4;
  y = flowRows(parts.tale.filter(isText).map((text) => [prepare(text)]), y, 4) + GAP;

  panel.setSize(panel.width, y - top).setY((top + y) / 2);

  // Everything so far scrolls with the page; the buttons do not.
  const scrolling = [
    panel, ...Object.values(boxes), ...parts.header, ...parts.variantChip, ...parts.curseChip,
    ...parts.statCells.flat(), ...parts.loadout, ...parts.gold, ...unlock, ...parts.links, ...parts.tale,
  ];
  for (const o of scrolling) (o as Movable).setScrollFactor(1);

  const barH = 62;
  // The camera moves the page, so what is still flying to its place stays in step.
  const spare = Math.max(0, height - (y + 4 + barH));
  scene.cameras.main.scrollY = -Math.floor(spare / 2);
  const barY = Math.min(y + 4 + barH / 2 + Math.floor(spare / 2), height - barH / 2);
  scene.add.rectangle(width / 2, barY, width, barH, COLORS.BG_DARK, 1)
    .setName('sticky-bar')
    .setScrollFactor(0)
    .setDepth(210)
    .setInteractive();
  parts.buttons.forEach((o, i) => {
    if (isRect(o)) {
      o.setY(barY).setDepth(211);
      const label = parts.buttons[i + 1];
      if (label && isText(label)) fitWidth(label, o.width - 10).setY(barY).setDepth(212);
    }
  });
  installMenuScroll(scene, { contentBottom: y + 4 + barH });
}
