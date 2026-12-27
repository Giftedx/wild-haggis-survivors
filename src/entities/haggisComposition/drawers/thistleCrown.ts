import type { AccessoryDrawer, AccessoryDrawCtx } from '../AccessoryDrawer';
import { drawPartyhat } from '../../../art/partyhat';

interface ThistleFrame {
  readonly y: number;
  readonly x?: number;
}

/** Keep the thistle tucked behind the paper. The base follows the same
 * 80px atlas anchor as the tam, including hops and the final tumble. */
function drawThistleCrown(g: Phaser.GameObjects.Graphics, frame: ThistleFrame): void {
  const cx = 40 + (frame.x ?? 0);
  const cy = 27 + frame.y;
  g.fillStyle(0x286638, 1);
  g.fillEllipse(cx + 4, cy - 9, 6, 4);
  g.fillStyle(0xa449c5, 1);
  g.fillEllipse(cx + 4, cy - 12, 5, 5);
  g.fillStyle(0xf18cde, 1);
  g.fillEllipse(cx + 3, cy - 13, 2, 2);
  drawPartyhat(g, cx, cy, 21);
}

function drawIdle0(g: Phaser.GameObjects.Graphics): void {
  drawThistleCrown(g, { y: 0 });
}
function drawIdle1(g: Phaser.GameObjects.Graphics): void {
  drawThistleCrown(g, { y: 0 });
}
function drawWalking0(g: Phaser.GameObjects.Graphics): void {
  drawThistleCrown(g, { y: 0 });
}
function drawWalking1(g: Phaser.GameObjects.Graphics): void {
  drawThistleCrown(g, { y: -1, x: -1 });
}
function drawWalking2(g: Phaser.GameObjects.Graphics): void {
  drawThistleCrown(g, { y: 0 });
}
function drawWalking3(g: Phaser.GameObjects.Graphics): void {
  drawThistleCrown(g, { y: -1, x: 1 });
}
function drawAttacking0(g: Phaser.GameObjects.Graphics): void {
  drawThistleCrown(g, { y: 0, x: 1 });
}
function drawAttacking1(g: Phaser.GameObjects.Graphics): void {
  drawThistleCrown(g, { y: -2, x: 2 });
}
function drawAttacking2(g: Phaser.GameObjects.Graphics): void {
  drawThistleCrown(g, { y: -1, x: 1 });
}
function drawAttacking3(g: Phaser.GameObjects.Graphics): void {
  drawThistleCrown(g, { y: 0, x: 0 });
}
function drawHurt0(g: Phaser.GameObjects.Graphics): void {
  drawThistleCrown(g, { y: 1, x: -2 });
}
function drawHurt1(g: Phaser.GameObjects.Graphics): void {
  drawThistleCrown(g, { y: 0, x: -1 });
}

// ── Celebrating frames — crown flies up with the hop (above-layer: bigger y). ──
function drawCelebrating0(g: Phaser.GameObjects.Graphics): void {
  drawThistleCrown(g, { y: +3 });
}
function drawCelebrating1(g: Phaser.GameObjects.Graphics): void {
  drawThistleCrown(g, { y: -7 });
}
function drawCelebrating2(g: Phaser.GameObjects.Graphics): void {
  drawThistleCrown(g, { y: 0, x: -1 });
}
function drawCelebrating3(g: Phaser.GameObjects.Graphics): void {
  drawThistleCrown(g, { y: 0, x: +1 });
}

// ── Dying frames — crown tumbles off the head. ──
function drawDying0(g: Phaser.GameObjects.Graphics): void {
  drawThistleCrown(g, { y: +1, x: -1 });
}
function drawDying1(g: Phaser.GameObjects.Graphics): void {
  drawThistleCrown(g, { y: +4, x: -3 });
}
function drawDying2(g: Phaser.GameObjects.Graphics): void {
  drawThistleCrown(g, { y: +7, x: -5 });
}

const FRAMES = {
  idle: [drawIdle0, drawIdle1],
  walking: [drawWalking0, drawWalking1, drawWalking2, drawWalking3],
  attacking: [drawAttacking0, drawAttacking1, drawAttacking2, drawAttacking3],
  hurt: [drawHurt0, drawHurt1],
  celebrating: [drawCelebrating0, drawCelebrating1, drawCelebrating2, drawCelebrating3],
  dying: [drawDying0, drawDying1, drawDying2],
} as const;

type AuthoredState = keyof typeof FRAMES;

export const THISTLE_CROWN_DRAWER: AccessoryDrawer = {
  id: 'thistle_crown',
  layer: 'above',
  authoredStates: ['idle', 'walking', 'attacking', 'hurt', 'celebrating', 'dying'] as const,
  draw(g: Phaser.GameObjects.Graphics, ctx: AccessoryDrawCtx): void {
    const drawers = FRAMES[ctx.state as AuthoredState];
    if (!drawers) {
      FRAMES.idle[0](g);
      return;
    }
    const drawer = drawers[ctx.frame];
    if (!drawer) {
      throw new Error(
        `thistleCrown: frame ${ctx.frame} out of range for state ${ctx.state}`,
      );
    }
    drawer(g);
  },
};
