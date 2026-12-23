/**
 * Pure layout helpers for the JuiceSystem toast stack.
 *
 * Toasts slide in from the right edge and stack vertically; a fresh
 * toast takes the highest place that no live toast covers, and
 * computes its wrap width based on the viewport.
 *
 * Extracted so the magic numbers (130px top pad, 8px gap) and the wrap
 * clamp (160..420) have a single source of truth with tests.
 */

/** Distance from the UI viewport top to the first toast's baseline. */
export const TOAST_TOP_OFFSET_PX = 130;
/** Clear space between stacked toasts. */
export const TOAST_GAP_PX = 8;
/** Lower bound on the word-wrap width — don't render a pencil-thin column. */
export const TOAST_MIN_WRAP_WIDTH = 160;
/** Upper bound — don't let toasts stretch across the whole viewport. */
export const TOAST_MAX_WRAP_WIDTH = 420;
/** Horizontal padding subtracted from viewport width before the wrap clamp. */
export const TOAST_HORIZONTAL_PADDING = 24;

/**
 * P2.6 toast lane consolidation — at most this many toasts are
 * SIMULTANEOUSLY visible. Excess goes through the pending queue.
 * Two slots cover the "level-up + heal" or "biome change + kill
 * combo" double-beat without producing the 4-stack mid-combat
 * cluster the audit flagged.
 */
export const MAX_VISIBLE_TOASTS = 2;
/**
 * Hard cap on pending (not-yet-visible) toasts. Flurry overflows
 * past this drop the OLDEST pending entry — late-arriving signals
 * tend to be the more relevant "now" beats; preserving the front of
 * a backed-up queue would just show stale events to the player.
 */
export const MAX_PENDING_TOASTS = 3;

/**
 * Top of a new toast of the given height: the highest place clear of the
 * live ones. Counting them is not enough — a wrapped toast is taller, and
 * when the upper of two leaves, the lower one stays where it is.
 */
export function toastY(
  viewportY: number,
  height: number,
  live: readonly { readonly y: number; readonly height: number }[],
): number {
  let y = viewportY + TOAST_TOP_OFFSET_PX;
  for (const toast of [...live].sort((a, b) => a.y - b.y)) {
    if (y + height + TOAST_GAP_PX <= toast.y) break;
    y = Math.max(y, toast.y + toast.height + TOAST_GAP_PX);
  }
  return y;
}

/**
 * Wrap width for toast text. Viewport width minus padding, clamped
 * between the min/max so toasts are legible on both narrow (mobile)
 * and ultra-wide screens.
 */
export function toastWrapWidth(viewportWidth: number): number {
  const inset = viewportWidth - TOAST_HORIZONTAL_PADDING;
  return Math.max(TOAST_MIN_WRAP_WIDTH, Math.min(TOAST_MAX_WRAP_WIDTH, inset));
}

// ── Toast queue policy ──────────────────────────────────────────────
//
// Pure helpers so the JuiceSystem queue logic has a unit-testable
// surface independent of Phaser. The system tracks two collections:
//
//   - `liveCount`    — toasts currently rendered (≤ MAX_VISIBLE).
//   - `pendingQueue` — toasts waiting their turn (FIFO, capped).
//
// `decideEnqueue` answers "should this new arrival render now, queue,
// or be discarded?" `applyOverflow` enforces the pending cap by
// dropping the OLDEST entry — late signals matter more than stale
// ones once a backlog forms.

export type ToastEnqueueDecision =
  | { kind: 'spawn-now' }
  | { kind: 'queue' }
  | { kind: 'queue-with-drop'; droppedIndex: number };

export function decideEnqueue(
  liveCount: number,
  pendingLength: number,
  maxVisible: number = MAX_VISIBLE_TOASTS,
  maxPending: number = MAX_PENDING_TOASTS,
): ToastEnqueueDecision {
  if (liveCount < maxVisible) return { kind: 'spawn-now' };
  if (pendingLength < maxPending) return { kind: 'queue' };
  return { kind: 'queue-with-drop', droppedIndex: 0 };
}
