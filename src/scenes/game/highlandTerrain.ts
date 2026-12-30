/**
 * Builds the static Highland terrain: the moor, burn, bridges, ground
 * graphics (grass tones, heather, scree, standing stones, dirt paths,
 * world edge), decorative sprites (thistles, rocks, bushes, cones,
 * Tunnock's wrappers, Tennent's cans, plastic bags), water patches
 * with shimmer + glint tweens, and the ambient haar drift.
 */
import { GRASS_SIZE, moorGrass } from '../../art/moorGrass';
import { addMist } from '../../art/softMist';
import * as Phaser from 'phaser';
import { GAME, COLORS } from '../../config';
import { TWEEN_INFINITE_BREATHE } from '../../utils/tweenPresets';
import { StillDrawing } from '../../utils/viewCull';
import { PALETTE } from '../../art/palettes';

/** One transparent bank and water texture for all six pools. The glints still move. */
function poolTexture(scene: Phaser.Scene): string {
  const key = 'moor_pool';
  if (scene.textures.exists(key)) return key;
  const tex = scene.textures.createCanvas(key, 144, 96);
  if (!tex) return key;
  const { loch, gold, peat, stone } = PALETTE;
  const ctx = tex.getContext();
  ctx.translate(72, 48);
  const ink = (n: number) => '#' + n.toString(16).padStart(6, '0');
  for (let y = -30; y <= 30; y++) {
    const w = Math.round(Math.sqrt(900 - y * y) * 1.7);
    const x = Math.round(5 * Math.sin(y / 7) + 2 * Math.sin(y * 0.7)) - w;
    // Soft feathered peat-bank rim (no harsh stair-stepped brown ring)
    ctx.fillStyle = ink(peat.shadow);
    ctx.globalAlpha = 0.14;
    ctx.fillRect(x - 8, y, 2 * w + 16, 1);
    ctx.globalAlpha = 0.26;
    ctx.fillRect(x - 4, y, 2 * w + 8, 1);
    // Layered tarn water depth (shadow shelf → deep loch → bright south edge)
    ctx.globalAlpha = 0.88;
    ctx.fillStyle = ink(y < -14 ? 0x1a3048 : y < 12 ? loch.deep : loch.mid);
    ctx.fillRect(x, y, w * 2, 1);
    // Inner deeper pool centre
    if (Math.abs(y) < 18) {
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = ink(0x132436);
      ctx.fillRect(x + Math.round(w * 0.35), y, Math.round(w * 1.3), 1);
    }
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = ink(loch.cool);
    ctx.fillRect(x + 1, y, 2, 1);
    if (y % 4 === 0) ctx.fillRect(Math.round(w * Math.sin(y) * 0.55), y, 5 + (y & 3), 1);
  }
  ctx.globalAlpha = 0.85;
  for (let i = 0; i < 24; i++) {
    const a = i * 2.4;
    const x = Math.round(52 * Math.cos(a));
    const y = Math.round(30 * Math.sin(a));
    ctx.fillStyle = ink(peat.shadow);
    ctx.fillRect(x - 3, y, 6, 2);
    ctx.fillStyle = ink(stone.mid);
    ctx.fillRect(x - 2, y - 1, 4, 2);
    if (i % 2) continue;
    ctx.fillStyle = ink(gold.aged);
    ctx.fillRect(x, y - 7, 1, 7);
    ctx.fillRect(x + 2, y - 5, 1, 5);
    ctx.fillStyle = ink(peat.warm);
    ctx.fillRect(x, y - 9, 2, 3);
  }
  tex.refresh();
  return key;
}

export function createHighlandTerrain(scene: Phaser.Scene): ((ctx: CanvasRenderingContext2D) => void) | undefined {
  // The camera stays inside the opaque grass tiles. Draw no layers beneath them.
  //  -4.5 turf, -4 terrain graphics, -3 deco sprites,
  //  -2 entity shadows, 0+ entities & projectiles, HUD at 50+
  const W = GAME.WORLD_WIDTH;
  const H = GAME.WORLD_HEIGHT;
  // A full map uses 36 MB at native resolution. Keep the tiled path on
  // phones, small screens and WebGL, where a single blend is cheap.
  const bake = scene.game.renderer.type === Phaser.CANVAS && scene.scale.width >= 960
    && !matchMedia('(pointer: coarse)').matches && W * H <= 9_000_000;
  const shapes = scene.add.graphics().setDepth(-4);
  const gfx = bake ? shapes : new StillDrawing(shapes);
  const tiles: Phaser.GameObjects.Image[] = [];

  // A cached texture replaces hundreds of shapes tessellated each frame.
  const key = 'moor_grass';
  if (!scene.textures.exists(key)) {
    const tex = scene.textures.createCanvas(key, GRASS_SIZE, GRASS_SIZE);
    if (tex) {
      tex.getContext().putImageData(new ImageData(moorGrass(), GRASS_SIZE, GRASS_SIZE), 0, 0);
      tex.refresh();
    }
  }
  if (scene.textures.exists(key)) {
    const span = GRASS_SIZE * 2;
    for (let y = 0; y < H; y += span) {
      for (let x = 0; x < W; x += span) {
        tiles.push(scene.add.image(x, y, key).setOrigin(0).setScale(2).setDepth(-4.5));
      }
    }
  } else {
    gfx.fillStyle(COLORS.GRASS, 1);
    gfx.fillRect(0, 0, W, H);
  }
  const rng = new Phaser.Math.RandomDataGenerator(['highlands']);

  // ── Stone scree patches ──
  for (let i = 0; i < 60; i++) {
    const x = rng.between(0, W);
    const y = rng.between(0, H);
    gfx.fillStyle(COLORS.STONE, rng.realInRange(0.15, 0.3));
    gfx.fillCircle(x, y, rng.between(3, 10));
  }
  gfx.fillStyle(0x8a7e6d, 0.12);
  for (let i = 0; i < 100; i++) {
    gfx.fillCircle(rng.between(0, W), rng.between(0, H), rng.between(1, 3));
  }

  // ── Standing stones ──
  for (let i = 0; i < 15; i++) {
    const x = rng.between(100, W - 100);
    const y = rng.between(100, H - 100);
    const w = rng.between(6, 12);
    const h = rng.between(20, 40);

    gfx.fillStyle(0x000000, 0.12);
    gfx.fillEllipse(x + 3, y + 2, w + 8, 6);
    gfx.fillStyle(0x444444, 0.7);
    gfx.fillRect(x - w / 2 - 1, y - 3, w + 2, 4);
    gfx.fillStyle(0x555555, 0.6);
    gfx.fillRect(x - w / 2, y - h, w, h);
    gfx.fillStyle(0x777777, 0.4);
    gfx.fillRect(x - w / 2, y - h, Math.floor(w / 2), h);
    gfx.fillStyle(0x666666, 0.6);
    gfx.fillEllipse(x, y - h, w + 2, 4);
    gfx.fillStyle(0x88a844, rng.realInRange(0.2, 0.4));
    gfx.fillCircle(x - w / 4, y - h * 0.6, rng.between(2, 4));
    gfx.fillCircle(x + w / 4, y - h * 0.3, rng.between(1, 3));
    gfx.fillStyle(0x2a5522, 0.3);
    gfx.fillCircle(x, y - 2, w / 2 + 2);
  }

  // ── Dirt paths ──
  for (let p = 0; p < 4; p++) {
    let px = rng.between(0, W);
    let py = rng.between(0, H);
    gfx.lineStyle(rng.between(14, 22), 0x4a3a20, 0.08);
    gfx.beginPath();
    gfx.moveTo(px, py);
    const points: number[][] = [];
    for (let s = 0; s < 20; s++) {
      px += rng.between(-80, 80);
      py += rng.between(50, 150);
      points.push([px, py]);
      gfx.lineTo(px, py);
    }
    gfx.strokePath();
    gfx.lineStyle(rng.between(6, 10), 0x5a4a30, 0.18);
    gfx.beginPath();
    gfx.moveTo(points[0][0], points[0][1]);
    for (let s = 1; s < points.length; s++) {
      gfx.lineTo(points[s][0], points[s][1]);
    }
    gfx.strokePath();
  }

  // ── World edge ──
  gfx.fillStyle(0x1a1a0a, 0.15);
  gfx.fillRect(0, 0, W, 20);
  gfx.fillRect(0, H - 20, W, 20);
  gfx.fillRect(0, 0, 20, H);
  gfx.fillRect(W - 20, 0, 20, H);
  gfx.lineStyle(3, 0x3a2a10, 0.4);
  gfx.strokeRect(0, 0, W, H);

  // === Decorative terrain sprites ===
  const rngDeco = new Phaser.Math.RandomDataGenerator(['decorations']);
  // Thistle patches — 120 scattered
  for (let i = 0; i < 120; i++) {
    const x = rngDeco.between(60, W - 60);
    const y = rngDeco.between(60, H - 60);
    scene.add.image(x, y, 'deco_thistle')
      .setDepth(-3)
      .setScale(rngDeco.realInRange(0.7, 1.2))
      .setAlpha(rngDeco.realInRange(0.7, 1.0));
  }
  // Rocks — 60 scattered
  for (let i = 0; i < 60; i++) {
    const x = rngDeco.between(60, W - 60);
    const y = rngDeco.between(60, H - 60);
    const rockKeys = ['deco_rock', 'deco_rock_2', 'deco_rock_3'];
    scene.add.image(x, y, rockKeys[rngDeco.between(0, 2)])
      .setDepth(-3)
      .setScale(rngDeco.realInRange(0.6, 1.4))
      .setFlipX(rngDeco.frac() > 0.5)
      .setAlpha(rngDeco.realInRange(0.75, 1.0));
  }
  // Heather bushes — 80 scattered
  for (let i = 0; i < 80; i++) {
    const x = rngDeco.between(60, W - 60);
    const y = rngDeco.between(60, H - 60);
    scene.add.image(x, y, 'deco_heather')
      .setDepth(-3)
      .setScale(rngDeco.realInRange(0.8, 1.3))
      .setAlpha(rngDeco.realInRange(0.75, 1.0));
  }

  // === Glaswegian cultural litter ===
  // Traffic cones — 15 scattered (Duke of Wellington would be proud)
  for (let i = 0; i < 15; i++) {
    const x = rngDeco.between(80, W - 80);
    const y = rngDeco.between(80, H - 80);
    scene.add.image(x, y, 'deco_cone')
      .setDepth(-3)
      .setScale(rngDeco.realInRange(0.8, 1.1))
      .setAlpha(rngDeco.realInRange(0.8, 1.0));
  }
  // Tunnock's wrappers — 20 scattered
  for (let i = 0; i < 20; i++) {
    const x = rngDeco.between(60, W - 60);
    const y = rngDeco.between(60, H - 60);
    scene.add.image(x, y, 'deco_tunnock')
      .setDepth(-3)
      .setScale(rngDeco.realInRange(0.7, 1.0))
      .setAngle(rngDeco.between(0, 360))
      .setAlpha(rngDeco.realInRange(0.6, 0.9));
  }
  // Abandoned Tennent's pints — 12 scattered
  for (let i = 0; i < 12; i++) {
    const x = rngDeco.between(80, W - 80);
    const y = rngDeco.between(80, H - 80);
    scene.add.image(x, y, 'deco_tennents')
      .setDepth(-3)
      .setScale(rngDeco.realInRange(0.8, 1.1))
      .setAlpha(rngDeco.realInRange(0.7, 0.95));
  }
  // Glasgow kites (plastic bags) — 10 scattered, semi-transparent
  for (let i = 0; i < 10; i++) {
    const x = rngDeco.between(60, W - 60);
    const y = rngDeco.between(60, H - 60);
    scene.add.image(x, y, 'deco_glasgow_kite')
      .setDepth(-3)
      .setScale(rngDeco.realInRange(0.8, 1.2))
      .setAngle(rngDeco.between(0, 360))
      .setAlpha(rngDeco.realInRange(0.3, 0.5));
  }

  const pool = poolTexture(scene);
  for (let i = 0; i < 6; i++) {
    const wx = rng.between(200, W - 200);
    const wy = rng.between(200, H - 200);
    const wr = rng.between(30, 60);

    if (scene.textures.exists(pool)) {
      scene.add.image(wx, wy, pool).setDisplaySize(wr * 2.8, wr * 1.86).setFlipX(i % 2 === 0).setDepth(-2);
    } else {
      scene.add.ellipse(wx, wy, wr * 2, wr * 1.2, 0x1a2a3a, 0.55).setDepth(-2);
    }
    const shimmer = scene.add.ellipse(wx - 5, wy - 3, wr * 1.4, wr * 0.8, 0x2a5a7a, 0.15).setDepth(-1);
    scene.tweens.add({
      targets: shimmer,
      alpha: { from: 0.1, to: 0.25 },
      x: wx + 5,
      duration: 3000 + rng.between(0, 2000),
      ...TWEEN_INFINITE_BREATHE,
    });
    const glint = scene.add.circle(wx + rng.between(-10, 10), wy - wr * 0.3, 2, 0x88bbdd, 0.3).setDepth(-1);
    scene.tweens.add({
      targets: glint,
      x: glint.x + rng.between(-15, 15),
      alpha: { from: 0.15, to: 0.4 },
      duration: 2000 + rng.between(0, 1500),
      yoyo: true,
      repeat: -1,
    });
  }

  // === Ambient haar (highland mist) ===
  for (let i = 0; i < 15; i++) {
    const mx = rng.between(0, W);
    const my = rng.between(0, H);
    const haar = addMist(scene, mx, my,
      rng.between(80, 200) * 2, rng.between(20, 40) * 2,
      0xccccbb, rng.realInRange(0.04, 0.1) * 1.4,
    ).setDepth(-3);
    scene.tweens.add({
      targets: haar,
      x: haar.x + rng.between(-300, 300),
      y: haar.y + rng.between(-40, 40),
      alpha: { from: haar.alpha, to: haar.alpha * 0.2 },
      duration: rng.between(10000, 20000),
      ...TWEEN_INFINITE_BREATHE,
    });
  }
  for (let i = 0; i < 10; i++) {
    const mx = rng.between(0, W);
    const my = rng.between(0, H);
    const wisp = addMist(scene, mx, my,
      rng.between(40, 80) * 2, rng.between(10, 20) * 2,
      0xccddee, rng.realInRange(0.03, 0.07) * 1.4,
    ).setDepth(-3);
    scene.tweens.add({
      targets: wisp,
      x: wisp.x + rng.between(-200, 200),
      alpha: { from: wisp.alpha, to: wisp.alpha * 0.3 },
      duration: rng.between(6000, 12000),
      ...TWEEN_INFINITE_BREATHE,
    });
  }

  if (!bake) return;
  return (ctx) => {
    ctx.imageSmoothingEnabled = false;
    for (const tile of tiles) {
      ctx.drawImage(tile.texture.getSourceImage() as HTMLCanvasElement, tile.x, tile.y, tile.displayWidth, tile.displayHeight);
      tile.setVisible(false);
    }
    shapes.generateTexture(ctx.canvas, W, H);
    shapes.setVisible(false);
  };
}
