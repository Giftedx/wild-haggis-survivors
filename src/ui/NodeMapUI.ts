/**
 * NodeMapUI — thin Phaser adapter for the Moor Road node-map HUD widget.
 *
 * Geometry + palette live in `nodeMapUiLayout.ts` (unit-tested); this
 * class just translates a layout into Phaser draw calls. The HUD gives it a
 * place in its right column (see `hudSpots`). It hides when no map is set
 * (between acts).
 */

import * as Phaser from 'phaser';
import { COLORS, GAME_FONT } from '../config';
import { t } from '../core/i18n';
import type { NodeMapState } from '../systems/NodeMapSystem';
import {
  NODE_ICON_CURRENT_STROKE,
  NODE_ICON_DEFAULT_STROKE,
  NODE_ICON_FILL,
  NODE_ICON_VISITED_ALPHA,
  computeNodeMapBarLayout,
  nodeMapProgressPosition,
} from './nodeMapUiLayout';
import { showRoadMap, type RoadMapPlace } from './hudSpots';

const DEPTH = 48;

export class NodeMapUI {
  private readonly scene: Phaser.Scene;
  private readonly bg: Phaser.GameObjects.Rectangle;
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private shown: { map: NodeMapState; currentIndex: number; visited: number } | null = null;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    this.bg = scene.add
      .rectangle(0, 0, 1, 1, 0x101524, 0.86)
      .setOrigin(0, 0)
      .setStrokeStyle(1.5, 0xc8a040, 0.58)
      .setScrollFactor(0)
      .setDepth(DEPTH)
      .setVisible(false);

    this.gfx = scene.add
      .graphics()
      .setScrollFactor(0)
      .setDepth(DEPTH + 1)
      .setVisible(false);

    this.label = scene.add
      .text(0, 0, '', {
        fontFamily: GAME_FONT,
        fontSize: '12px',
        color: '#d4a017',
      })
      .setOrigin(0.5, 0.5)
      .setScrollFactor(0)
      .setDepth(DEPTH + 2)
      .setVisible(false);
  }

  /**
   * What to show. Pass `null` to hide (between acts / during boss). It comes
   * each frame, so the same road again does nothing.
   */
  update(map: NodeMapState | null, currentIndex: number): void {
    if (!map || map.nodes.length === 0) {
      if (!this.shown) return;
      this.shown = null;
      showRoadMap(this.scene, null);
      this.setVisible(false);
      return;
    }
    let visited = 0;
    for (const done of map.visited) if (done) visited++;
    const { shown } = this;
    if (shown && shown.map === map && shown.currentIndex === currentIndex && shown.visited === visited) return;
    this.shown = { map, currentIndex, visited };
    // The HUD says where, so that the bar is on the screen and clear of the pause button.
    showRoadMap(this.scene, (place) => this.draw(map, currentIndex, place));
  }

  private draw(map: NodeMapState, currentIndex: number, place: RoadMapPlace): number {
    const { uiScale } = place;
    const layout = computeNodeMapBarLayout(map, currentIndex, {
      anchorX: place.right,
      anchorY: place.top,
      uiScale,
      expanded: !place.compact,
    });

    this.bg
      .setPosition(layout.bgX, layout.bgY)
      .setSize(layout.bgW, layout.bgH)
      .setVisible(true);

    const progress = nodeMapProgressPosition(currentIndex, map.nodes.length);
    this.label
      .setPosition(layout.labelCx, layout.labelCy)
      .setText(
        t('nodes.ui.progress', {
          act: String(map.act),
          current: String(progress.current),
          total: String(progress.total),
        }),
      )
      .setFontSize(Math.round(12 * uiScale))
      .setVisible(true);

    this.gfx.clear();
    this.gfx.setVisible(true);
    // Subtle connecting moor-road thread linking the node pips
    if (layout.icons.length > 1) {
      const first = layout.icons[0]!;
      const last = layout.icons[layout.icons.length - 1]!;
      this.gfx.fillStyle(0xc8a040, 0.35);
      this.gfx.fillRect(first.cx, first.cy - 0.75, last.cx - first.cx, 1.5);
    }
    for (const icon of layout.icons) {
      const fill = NODE_ICON_FILL[icon.type];
      const alpha = icon.visited ? NODE_ICON_VISITED_ALPHA : 1;
      this.gfx.fillStyle(fill, alpha);
      this.gfx.fillRect(icon.cx - icon.size / 2, icon.cy - icon.size / 2, icon.size, icon.size);

      const strokeColor = icon.current ? NODE_ICON_CURRENT_STROKE : NODE_ICON_DEFAULT_STROKE;
      const strokeAlpha = icon.current ? 1 : 0.7;
      this.gfx.lineStyle(icon.current ? 2 : 1, strokeColor, strokeAlpha);
      this.gfx.strokeRect(icon.cx - icon.size / 2, icon.cy - icon.size / 2, icon.size, icon.size);
    }
    return layout.bgH;
  }

  setVisible(visible: boolean): void {
    this.bg.setVisible(visible);
    this.gfx.setVisible(visible);
    this.label.setVisible(visible);
  }

  destroy(): void {
    if (this.shown) showRoadMap(this.scene, null);
    this.bg.destroy();
    this.gfx.destroy();
    this.label.destroy();
  }
}

// Silences an "unused import" complaint when the module is pulled in by
// tests that only use the layout helper — the COLORS constant is held
// here so future extensions (per-palette label colour) have an anchor.
void COLORS;
