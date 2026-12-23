/**
 * The things that a run gives only once. A saved run lists the ones that the
 * player has used, so that they do not come back after a resume.
 */
export const LANDMARK_KEYS = [
  'standing_stones', 'reliquary', 'clootie_tree', 'black_clootie_tree', 'moor_mercy', 'cailleach_gauntlet',
] as const;

export type LandmarkKey = (typeof LANDMARK_KEYS)[number];

/** Read a saved list. Unknown keys are dropped. */
export function coerceUsedLandmarks(raw: unknown): LandmarkKey[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return LANDMARK_KEYS.filter((key) => raw.includes(key));
}
