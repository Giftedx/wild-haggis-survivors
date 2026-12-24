/** Where the arrow to something out of sight goes, so that it covers neither the words nor the haggis. */

type Box = { left: number; right: number; top: number; bottom: number };

/** Half the arrow and a bit: how near its middle may come to anything. */
const KEEP = 46;
/** The haggis is in the middle, and this is all he asks for. */
const HIM = 88;

/** `a` is which way it points. It sits out that way if there is room, and otherwise as little to one side as will do. */
export function arrowSpot(a: number, width: number, height: number, busy: readonly Box[]): { x: number; y: number } {
  const at = (b: number, k: number): { x: number; y: number } => ({ x: width / 2 + Math.cos(b) * k, y: height / 2 + Math.sin(b) * k });
  const out = (b: number): number => Math.min((width / 2 - 62) / Math.max(1e-3, Math.abs(Math.cos(b))), (height / 2 - 90) / Math.max(1e-3, Math.abs(Math.sin(b))));
  for (let turn = 0; turn <= 1.5; turn += 0.15) {
    for (const b of turn ? [a + turn, a - turn] : [a]) {
      for (let k = out(b); k >= HIM; k -= 12) {
        const p = at(b, k);
        if (!busy.some((r) => p.x > r.left - KEEP && p.x < r.right + KEEP && p.y > r.top - KEEP && p.y < r.bottom + KEEP)) return p;
      }
    }
  }
  return at(a, Math.max(HIM, out(a)));
}
