/**
 * BiomeRenderer — paints a soft tinted overlay for each biome region on
 * top of the existing Highland terrain. The overlay is low-alpha so the
 * handcrafted terrain underneath reads through; biomes whisper rather
 * than shout.
 *
 * All regions share one gradient texture. Lives between terrain and
 * entity shadows so it never covers gameplay-critical visuals.
 */
import * as Phaser from 'phaser';
import { memoryCanvas } from '../art/memoryCanvas';
import { addMist, createMistCanvas } from '../art/softMist';
import { BIOMES } from '../data/biomes';
import type { BiomeLayout, BiomeManager } from './BiomeManager';
import { computeBiomeOverlayRadii } from './biomeOverlayRadius';

const OVERLAY_DEPTH = -3.5; // between terrain (-4) and deco sprites (-3)
/**
 * Tint from Voronoi **seed** sites only (same seeds as BiomeManager) — a handful of
 * large, soft ellipses that overlap at biome boundaries. Avoids any regular grid of
 * circles over the whole map.
 */
const SEED_OVERLAY_ALPHA = 0.16;
const CANVAS_KEY = 'biome_mist';

export class BiomeRenderer {
  private readonly layers: Phaser.GameObjects.Image[] = [];
  private baked: Phaser.Textures.Texture | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    manager: BiomeManager,
    private readonly drawGround?: (ctx: CanvasRenderingContext2D) => void,
  ) {
    this.render(manager);
  }

  render(manager: BiomeManager): void {
    this.destroy();

    const layout = manager.getLayout();
    const { seeds, worldWidth, worldHeight } = layout;
    const radii = computeBiomeOverlayRadii(seeds, worldWidth, worldHeight);

    if (this.scene.game.renderer.type === Phaser.CANVAS && this.bakeMist(layout, radii)) return;

    for (let i = 0; i < seeds.length; i++) {
      const tint = BIOMES[seeds[i].biome].tint;
      const span = radii[i] * 3;
      const layer = addMist(this.scene, seeds[i].x, seeds[i].y, span, span, tint, SEED_OVERLAY_ALPHA);
      this.layers.push(layer.setDepth(OVERLAY_DEPTH));
    }
  }

  // Phaser Canvas ignores sprite tint. Composite its white gradients once per
  // layout instead of scaling and blending five or six over every frame.
  private bakeMist({ seeds, worldWidth, worldHeight }: BiomeLayout, radii: number[]): boolean {
    // A 64px gradient spans at least 1890 world units. Sampling every four
    // units keeps the falloff smooth and limits the map to 750 x 750 texels.
    const ctx = memoryCanvas(Math.ceil(worldWidth / 4), Math.ceil(worldHeight / 4));
    ctx.scale(ctx.canvas.width / worldWidth, ctx.canvas.height / worldHeight);
    ctx.globalAlpha = SEED_OVERLAY_ALPHA;
    const mist = createMistCanvas();
    seeds.forEach(({ x, y }, i) => {
      const span = radii[i] * 3;
      ctx.drawImage(mist, x - span / 2, y - span / 2, span, span);
    });
    if (this.drawGround) {
      // Keep a single surface. CanvasTexture would also retain a CPU pixel
      // copy for getPixel, which this static layer never needs.
      const map = memoryCanvas(worldWidth, worldHeight);
      this.baked = this.scene.textures.create(CANVAS_KEY, map.canvas, worldWidth, worldHeight);
      if (!this.baked) return false;
      this.baked.add('__BASE', 0, 0, 0, worldWidth, worldHeight);
      this.drawGround(map);
      map.imageSmoothingEnabled = true;
      map.drawImage(ctx.canvas, 0, 0, worldWidth, worldHeight);
    } else {
      this.baked = this.scene.textures.addCanvas(CANVAS_KEY, ctx.canvas);
    }
    if (!this.baked) return false;
    this.baked.setFilter(this.drawGround ? Phaser.Textures.FilterMode.NEAREST : Phaser.Textures.FilterMode.LINEAR);
    const layer = this.scene.add.image(0, 0, CANVAS_KEY).setOrigin(0).setDisplaySize(worldWidth, worldHeight);
    this.layers.push(layer.setDepth(OVERLAY_DEPTH));
    return true;
  }

  destroy(): void {
    for (const layer of this.layers) layer.destroy();
    this.layers.length = 0;
    if (this.baked) {
      this.scene.textures.remove(this.baked);
      this.baked = null;
    }
  }
}
