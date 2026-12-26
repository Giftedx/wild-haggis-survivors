/**
 * BiomeRenderer — paints a soft tinted overlay for each biome region on
 * top of the existing Highland terrain. The overlay is low-alpha so the
 * handcrafted terrain underneath reads through; biomes whisper rather
 * than shout.
 *
 * All regions share one gradient texture. Lives between terrain and
 * entity shadows so it never covers gameplay-critical visuals.
 */
import type * as Phaser from 'phaser';
import { addMist } from '../art/softMist';
import { BIOMES } from '../data/biomes';
import type { BiomeManager } from './BiomeManager';
import { computeBiomeOverlayRadii } from './biomeOverlayRadius';

const OVERLAY_DEPTH = -3.5; // between terrain (-4) and deco sprites (-3)
/**
 * Tint from Voronoi **seed** sites only (same seeds as BiomeManager) — a handful of
 * large, soft ellipses that overlap at biome boundaries. Avoids any regular grid of
 * circles over the whole map.
 */
const SEED_OVERLAY_ALPHA = 0.16;

export class BiomeRenderer {
  private readonly layers: Phaser.GameObjects.Image[] = [];

  constructor(private readonly scene: Phaser.Scene, manager: BiomeManager) {
    this.render(manager);
  }

  render(manager: BiomeManager): void {
    this.destroy();

    const { seeds, worldWidth, worldHeight } = manager.getLayout();
    const radii = computeBiomeOverlayRadii(seeds, worldWidth, worldHeight);

    for (let i = 0; i < seeds.length; i++) {
      const tint = BIOMES[seeds[i].biome].tint;
      const span = radii[i] * 3;
      const layer = addMist(this.scene, seeds[i].x, seeds[i].y, span, span, tint, SEED_OVERLAY_ALPHA);
      this.layers.push(layer.setDepth(OVERLAY_DEPTH));
    }
  }

  destroy(): void {
    for (const layer of this.layers) layer.destroy();
    this.layers.length = 0;
  }
}
