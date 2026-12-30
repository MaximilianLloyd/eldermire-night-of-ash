import { WATER_LEVEL } from '../config';
import { distToSegmentSq } from '../rng';
import type { BoardwalkSegmentFlat } from './types';

/** Walkable half-width of the Blackwater Marsh wooden boardwalks (planks are 3.35m wide). */
export const BOARDWALK_HALF_WIDTH = 1.75;
export const BOARDWALK_HALF_WIDTH_SQ = BOARDWALK_HALF_WIDTH * BOARDWALK_HALF_WIDTH;

/** Minimum elevation above WATER_LEVEL enforced across Blackwater Marsh boardwalk decks. */
export const BOARDWALK_HEIGHT_OFFSET = 0.45;
export const BOARDWALK_MIN_Y = WATER_LEVEL + BOARDWALK_HEIGHT_OFFSET;

/**
 * Exact Blackwater Marsh wooden boardwalk segments matching `landmarksWest.ts`:
 * - Main causeway: (-92, -126) -> (-108, -140) -> (-120, -150)
 * - Waterlogged Chest spur: (-108, -140) -> (-112, -148)
 * - Western sunken bog spur: (-104, -124) -> (-132, -122) -> (-153, -120)
 */
export const BOARDWALK_RAW_SEGMENTS: ReadonlyArray<
  readonly [ax: number, az: number, bx: number, bz: number]
> = [
  [-92, -126, -108, -140],
  [-108, -140, -120, -150],
  [-108, -140, -112, -148],
  [-104, -124, -132, -122],
  [-132, -122, -153, -120],
];

/** Precomputes flat segment metadata (identical structure to roadSegments) for fast queries. */
export function buildBoardwalkSegments(
  rawSegments: ReadonlyArray<readonly [number, number, number, number]>,
): BoardwalkSegmentFlat[] {
  const result: BoardwalkSegmentFlat[] = [];
  for (let i = 0; i < rawSegments.length; i++) {
    const [ax, az, bx, bz] = rawSegments[i]!;
    const abx = bx - ax;
    const abz = bz - az;
    result.push({
      ax,
      az,
      bx,
      bz,
      abx,
      abz,
      abLenSq: abx * abx + abz * abz,
      minX: Math.min(ax, bx),
      maxX: Math.max(ax, bx),
      minZ: Math.min(az, bz),
      maxZ: Math.max(az, bz),
    });
  }
  return result;
}

export const MARSH_BOARDWALK_SEGMENTS: readonly BoardwalkSegmentFlat[] =
  buildBoardwalkSegments(BOARDWALK_RAW_SEGMENTS);

// Global AABB across all registered boardwalks for O(1) fast rejection outside Blackwater Marsh
const MARSH_BOUNDS = MARSH_BOARDWALK_SEGMENTS.reduce(
  (acc, seg) => ({
    minX: Math.min(acc.minX, seg.minX),
    maxX: Math.max(acc.maxX, seg.maxX),
    minZ: Math.min(acc.minZ, seg.minZ),
    maxZ: Math.max(acc.maxZ, seg.maxZ),
  }),
  { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity },
);

/**
 * Returns true when world point (x, z) lies within `halfWidth` (default 1.75m)
 * of any registered Blackwater Marsh wooden boardwalk segment.
 */
export function isPointOnBoardwalk(
  x: number,
  z: number,
  segments: readonly BoardwalkSegmentFlat[] = MARSH_BOARDWALK_SEGMENTS,
  halfWidth = BOARDWALK_HALF_WIDTH,
): boolean {
  if (segments === MARSH_BOARDWALK_SEGMENTS) {
    if (
      x < MARSH_BOUNDS.minX - halfWidth ||
      x > MARSH_BOUNDS.maxX + halfWidth ||
      z < MARSH_BOUNDS.minZ - halfWidth ||
      z > MARSH_BOUNDS.maxZ + halfWidth
    ) {
      return false;
    }
  }

  const halfWidthSq = halfWidth === BOARDWALK_HALF_WIDTH ? BOARDWALK_HALF_WIDTH_SQ : halfWidth * halfWidth;

  for (let i = 0; i < segments.length; i++) {
    const s = segments[i]!;
    if (
      x < s.minX - halfWidth ||
      x > s.maxX + halfWidth ||
      z < s.minZ - halfWidth ||
      z > s.maxZ + halfWidth
    ) {
      continue;
    }
    if (distToSegmentSq(x, z, s.ax, s.az, s.bx, s.bz) <= halfWidthSq) {
      return true;
    }
  }

  return false;
}

/**
 * Applies the Blackwater Marsh boardwalk deck height floor:
 * returns `Math.max(rawHeight, WATER_LEVEL + 0.45)` when (x, z) is on a boardwalk.
 */
export function applyBoardwalkHeight(
  x: number,
  z: number,
  rawHeight: number,
  segments: readonly BoardwalkSegmentFlat[] = MARSH_BOARDWALK_SEGMENTS,
): number {
  if (isPointOnBoardwalk(x, z, segments)) {
    return Math.max(rawHeight, BOARDWALK_MIN_Y);
  }
  return rawHeight;
}
