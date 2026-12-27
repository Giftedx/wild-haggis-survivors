import type * as Phaser from 'phaser';
import { addMist } from '../../art/softMist';
import { HEARTH_FRAMES } from '../../art/sprites/croft/hearth';
import { TWEEN_INFINITE_BREATHE } from '../../utils/tweenPresets';

const W = 32;
const H = 30;
const SCALE = 2;
/** Height on the screen, from the stones to the tip of the flame. */
export const CAMPFIRE_HEIGHT = H * SCALE;

const frameKey = (i: number): string => `menu_campfire_f${i}`;

/** A fire on two crossed logs in a ring of stones. The flame sways as the one in the croft does. */
function bakeFrame(scene: Phaser.Scene, i: number): void {
  const { tipX, tipY, leftLickY, rightLickY, emberGlow } = HEARTH_FRAMES[i];
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const cx = W / 2;
  const base = H - 6;
  const tip = cx + tipX * 1.5;
  const top = 4 + tipY;
  // Stones behind the fire (warm fire-lit rim facing the logs).
  g.fillStyle(0x221e28, 1);
  for (const x of [6, 12, 20, 26]) g.fillRect(x - 2, base - 1, 5, 3);
  g.fillStyle(0x523e36, 0.85);
  for (const x of [6, 12, 20, 26]) g.fillRect(x - 1, base - 1, 3, 1);
  // Flame: deep ember crimson, hearth orange, whisky gold, bright core.
  g.fillStyle(0x8a1818, 1);
  g.fillTriangle(cx - 10, base, cx + 10, base, tip, top - 1);
  g.fillTriangle(cx - 11, base, cx - 4, base, cx - 9, base - 10 + leftLickY * 2);
  g.fillTriangle(cx + 4, base, cx + 11, base, cx + 9, base - 10 + rightLickY * 2);
  g.fillStyle(0xee5a20, 1);
  g.fillTriangle(cx - 7.5, base, cx + 7.5, base, tip, top + 3);
  g.fillStyle(0xffc040, 1);
  g.fillTriangle(cx - 4.5, base, cx + 4.5, base, tip, top + 9);
  g.fillStyle(0xfff4b8, 1);
  g.fillTriangle(cx - 2.2, base, cx + 2.2, base, tip, top + 14);
  // Crossed peat logs, with glowing coal bed between them.
  g.fillStyle(0x2a1505, 1);
  g.fillRect(cx - 11, base - 1, 22, 4);
  g.fillStyle(0x5a3410, 1);
  g.fillRect(cx - 10, base - 1, 20, 1);
  g.fillStyle(0xff7830, emberGlow);
  g.fillRect(cx - 6, base, 4, 1.5);
  g.fillRect(cx + 1, base, 5, 1.5);
  g.fillStyle(0xffc860, emberGlow * 0.85);
  g.fillRect(cx - 4, base, 2, 1);
  g.fillRect(cx + 2, base, 2, 1);
  g.fillStyle(0x7a4a1c, 1);
  g.fillRect(cx - 12, base, 2, 2);
  g.fillRect(cx + 10, base, 2, 2);
  // Stones in front, lit warm on their top-inward face.
  g.fillStyle(0x28232e, 1);
  for (const x of [4, 11, 21, 28]) g.fillRect(x - 3, base + 2, 6, 3);
  g.fillStyle(0x885c40, 0.9);
  for (const x of [4, 11, 21, 28]) g.fillRect(x - 2, base + 2, 4, 1);
  g.generateTexture(frameKey(i), W, H);
  g.destroy();
}

/**
 * The campfire on the moor below the menu. `y` is where its stones stand.
 * Returns what moves, for the scene to stop.
 */
export function addCampfire(scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.GameObject[] {
  HEARTH_FRAMES.forEach((_, i) => {
    if (!scene.textures.exists(frameKey(i))) bakeFrame(scene, i);
  });
  const groundWide = addMist(scene, x, y + 4, 420, 110, 0xd85a14, 0.2).setDepth(-4);
  const ground = addMist(scene, x, y, 270, 72, 0xff7a1a, 0.34).setDepth(-3);
  const glow = addMist(scene, x, y - 26, 155, 130, 0xffc858, 0.3).setDepth(-3);
  const fire = scene.add.image(x, y, frameKey(0)).setOrigin(0.5, 1).setScale(SCALE).setDepth(-2);
  let frame = 0;
  const flicker = scene.time.addEvent({
    delay: 125,
    loop: true,
    callback: () => {
      frame = (frame + 1) % HEARTH_FRAMES.length;
      fire.setTexture(frameKey(frame));
    },
  });
  fire.once('destroy', () => flicker.remove());
  scene.tweens.add({ targets: [ground, glow], alpha: 0.46, duration: 620, ...TWEEN_INFINITE_BREATHE });
  scene.tweens.add({ targets: groundWide, alpha: 0.28, duration: 840, ...TWEEN_INFINITE_BREATHE });

  const moving: Phaser.GameObjects.GameObject[] = [groundWide, ground, glow];
  for (let i = 0; i < 3; i++) {
    const puff = addMist(scene, x, y - 50, 34, 18, 0xccbbaa, 0).setDepth(-2);
    const size = puff.scaleX;
    scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 3600,
      delay: i * 1200,
      repeat: -1,
      onUpdate: (tween) => {
        const k = tween.getValue() ?? 0;
        puff.setPosition(x + Math.sin(k * 4 + i) * 7, y - 50 - k * 34);
        puff.setScale(size * (1 + k), puff.scaleY).setAlpha(0.28 * Math.sin(k * Math.PI));
      },
    });
    moving.push(puff);
  }
  for (let i = 0; i < 6; i++) {
    const col = i % 2 === 0 ? 0xffb844 : 0xff7a28;
    const spark = scene.add.rectangle(x, y - 20, 2, 2, col, 1).setDepth(-1).setAlpha(0);
    scene.tweens.add({
      targets: spark,
      y: y - 62 - i * 8,
      x: x + [-18, 12, -8, 19, -4, 7][i],
      alpha: { from: 1, to: 0 },
      duration: 1200 + i * 240,
      delay: i * 340,
      repeat: -1,
    });
    moving.push(spark);
  }
  return moving;
}
