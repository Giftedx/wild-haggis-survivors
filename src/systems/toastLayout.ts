/**
 * Pure layout helpers for the JuiceSystem toast stack.
 *
 * Which toasts show now and which wait. Where they go is in
 * `src/ui/hudSpots.ts`, because the hints share the lane.
 */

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
