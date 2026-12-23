/** Keeps the picture as good as the device can manage, and no better. */
import type { Detail } from '../render/view.ts';

/** From best to quickest: how much is drawn, and how finely. */
export const RUNGS: readonly { detail: Detail; scale: number }[] = [
  { detail: 2, scale: 1 }, { detail: 2, scale: 0.75 }, { detail: 1, scale: 1 }, { detail: 1, scale: 0.75 }, { detail: 0, scale: 1 }, { detail: 0, scale: 0.75 },
];
/** A frame longer than this, in milliseconds, is one you can feel. */
const SLOW = 21;
/** Frames to ignore after a change, while everything settles. */
const SETTLE = 40;

export class Pace {
  rung: number;
  private readonly start: number;
  private avg = 0;
  private seen = 0;
  private wait = SETTLE;
  /** How slow it was before the first step down. */
  private first = 0;
  private fixed = false;
  /** How many very long ones there have been in a row. */
  private long = 0;

  /** `before` is the rung it ended on last time. Give it one better, in case that was a bad day. */
  constructor(usual: number, before: number | null) {
    this.start = this.rung = Math.min(RUNGS.length - 1, Math.max(usual, (Number.isInteger(before) ? before! : 0) - 1));
  }

  settle(): void {
    this.wait = SETTLE;
    this.avg = this.seen = 0;
  }

  /** Tell it how long each frame took. True when the picture should change. */
  feed(ms: number): boolean {
    // A very long one is the tab waking up, not the picture. If they keep on coming, it is the picture.
    this.long = ms > 400 ? this.long + 1 : 0;
    if (this.fixed || (this.long > 0 && this.long < 4)) return false;
    if (this.wait > 0) { this.wait--; return false; }
    this.seen++;
    this.avg += (ms - this.avg) / Math.min(this.seen, 40);
    if (this.seen < 40 || this.avg < SLOW) return false;
    if (!this.first) this.first = this.avg;
    else if (this.rung >= this.start + 2 && this.avg > this.first * 0.93) {
      // Drawing far less changed nothing, so something else sets the speed: a power saver, say. Put the picture back.
      this.rung = this.start;
      this.fixed = true;
      return true;
    }
    if (this.rung === RUNGS.length - 1) return false;
    this.rung++;
    this.settle();
    return true;
  }
}
