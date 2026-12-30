import { ROAD_SEGMENTS, WATER_LEVEL } from '../config';
import { clamp, distToSegmentSq, fbm2D, lerp, ridged2D, smoothstep } from '../rng';
import { computeBaseBiomeHeight } from './biomes';
import {
  BRIDGE_ELEVATION,
  BRIDGE_HALF_WIDTH,
  BRIDGE_Z_NORTH,
  BRIDGE_Z_SOUTH,
  CLIFF_START,
  COLISEUM_ELEVATION,
  COLISEUM_RADIUS,
  COLISEUM_X,
  COLISEUM_Z,
  RAVINE_CENTER_Z,
  RAVINE_FLOOR_Y,
  type BiomeColorData,
  type NearestRoadResult,
  type PlateauDef,
  type RavineFrame,
  type RoadSegmentFlat,
} from './types';

/** Flattens ROAD_SEGMENTS polylines into AABB-indexed segments for fast road distance queries. */
export function createRoadSegments(): RoadSegmentFlat[] {
  const segments: RoadSegmentFlat[] = [];
  for (const polyline of ROAD_SEGMENTS) {
    for (let i = 0; i < polyline.length - 1; i++) {
      const a = polyline[i]!;
      const b = polyline[i + 1]!;
      const ax = a[0];
      const az = a[1];
      const bx = b[0];
      const bz = b[1];
      const abx = bx - ax;
      const abz = bz - az;
      segments.push({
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
  }
  return segments;
}

/** Ravine centerline z(x) curving north along Coliseum flanks into northern cliffs. */
export function getRavineCenterZ(x: number): number {
  const ax = Math.abs(x);
  return RAVINE_CENTER_Z - smoothstep(38, 76, ax) * 88;
}

/** Perpendicular signed distance & outward normal to the curving Citadel ravine centerline. */
export function getRavineFrame(x: number, z: number): RavineFrame {
  const zc = getRavineCenterZ(x);
  const dzdx = getRavineCenterZ(x + 0.5) - getRavineCenterZ(x - 0.5);
  const invLen = 1 / Math.hypot(dzdx, 1);
  const nx = -dzdx * invLen;
  const nz = invLen;
  const perpDist = (z - zc) * invLen;
  const fadeX = 1 - smoothstep(76, 92, Math.abs(x));
  return { perpDist, nx, nz, fadeX };
}

/** Finds nearest point and squared distance across all ROAD_SEGMENTS. */
export function findNearestRoad(
  x: number,
  z: number,
  maxSearchDist: number,
  roadSegments: readonly RoadSegmentFlat[],
): NearestRoadResult {
  let bestDistSq = Infinity;
  let bestCx = x;
  let bestCz = z;

  for (let i = 0; i < roadSegments.length; i++) {
    const s = roadSegments[i]!;
    if (
      x < s.minX - maxSearchDist ||
      x > s.maxX + maxSearchDist ||
      z < s.minZ - maxSearchDist ||
      z > s.maxZ + maxSearchDist
    ) {
      continue;
    }

    const dSq = distToSegmentSq(x, z, s.ax, s.az, s.bx, s.bz);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      if (s.abLenSq > 0) {
        const t = clamp(((x - s.ax) * s.abx + (z - s.az) * s.abz) / s.abLenSq, 0, 1);
        bestCx = s.ax + s.abx * t;
        bestCz = s.az + s.abz * t;
      } else {
        bestCx = s.ax;
        bestCz = s.az;
      }
    }
  }

  return { distSq: bestDistSq, cx: bestCx, cz: bestCz };
}

/** Returns true when (x, z) lies on the Bridge of Cinders deck strip. */
export function isPointOnBridge(x: number, z: number): boolean {
  return Math.abs(x) <= BRIDGE_HALF_WIDTH && z >= BRIDGE_Z_NORTH && z <= BRIDGE_Z_SOUTH;
}

/** Returns 0..1 road proximity (1 on road center within ~3.8u half-width). */
export function computeRoadFactor(
  x: number,
  z: number,
  roadSegments: readonly RoadSegmentFlat[],
): number {
  const { distSq } = findNearestRoad(x, z, 6.0, roadSegments);
  if (distSq >= 27.04) return 0; // 5.2^2
  const d = Math.sqrt(distSq);
  return 1 - smoothstep(2.4, 5.2, d);
}

export interface HeightEvalContext {
  readonly biomeData: readonly BiomeColorData[];
  readonly roadSegments: readonly RoadSegmentFlat[];
  readonly plateaus: readonly PlateauDef[];
  readonly scratchScores: Float64Array;
  readonly scratchWeights: Float64Array;
}

/** Deterministic world ground heightmap query (excluding marsh boardwalk deck override). */
export function computeRawTerrainHeight(x: number, z: number, ctx: HeightEvalContext): number {
  // 1. Exact flat deck elevation on the Bridge of Cinders
  if (isPointOnBridge(x, z)) {
    return BRIDGE_ELEVATION;
  }

  // 2. Smoothly blended 7-biome elevation
  let h = computeBaseBiomeHeight(
    x,
    z,
    false,
    ctx.biomeData,
    ctx.scratchScores,
    ctx.scratchWeights,
  );

  // 3. Road bed smoothing & dry causeway floor (>= WATER_LEVEL + 0.55)
  const roadSearch = findNearestRoad(x, z, 11.5, ctx.roadSegments);
  if (roadSearch.distSq < 121) {
    const d = Math.sqrt(roadSearch.distSq);
    const corridorBlend = 1 - smoothstep(3.0, 10.5, d);
    const roadCore = 1 - smoothstep(2.4, 5.4, d);
    const smoothRoadY = Math.max(
      WATER_LEVEL + 0.65,
      computeBaseBiomeHeight(
        roadSearch.cx,
        roadSearch.cz,
        true,
        ctx.biomeData,
        ctx.scratchScores,
        ctx.scratchWeights,
      ),
    );
    h = lerp(h, smoothRoadY, corridorBlend * 0.88);
    if (roadCore > 0) {
      h = lerp(h, Math.max(h, WATER_LEVEL + 0.60), smoothstep(0.0, 0.25, roadCore));
    }
  }

  // 4. Shrine, Elder Seal, and Landmark playable plateaus
  for (let i = 0; i < ctx.plateaus.length; i++) {
    const p = ctx.plateaus[i]!;
    const dx = x - p.x;
    const dz = z - p.z;
    const rSq = dx * dx + dz * dz;
    const brSq = p.blendRadius * p.blendRadius;
    if (rSq < brSq) {
      const dist = Math.sqrt(rSq);
      const t = 1 - smoothstep(p.flatRadius, p.blendRadius, dist);
      h = lerp(h, p.targetY, t * p.strength);
    }
  }

  // 5. Obsidian Citadel South Bridgehead Ramp (smooth rise from z=-106 up to 7.2 at z=-142)
  if (z <= -104 && z >= -145 && Math.abs(x) < 34) {
    const xMask = 1 - smoothstep(9, 32, Math.abs(x));
    const zRise = smoothstep(-106, -135, z);
    const approachMask = xMask * zRise;
    if (approachMask > 0) {
      const targetBridgeApproach = lerp(h, BRIDGE_ELEVATION, approachMask);
      h = Math.max(h, targetBridgeApproach);
      const abutment = (1 - smoothstep(5.5, 13.5, Math.abs(x))) * smoothstep(-132, -141, z);
      h = lerp(h, BRIDGE_ELEVATION, abutment);
    }
  }

  // 6. Grand Ashen Sovereign Coliseum Plateau (x=0, z=-206, flat y=9.0, radius 34)
  const colDist = Math.hypot(x - COLISEUM_X, z - COLISEUM_Z);
  if (colDist < 52) {
    const colMask = 1 - smoothstep(COLISEUM_RADIUS, 49, colDist);
    h = lerp(h, COLISEUM_ELEVATION, colMask);

    if (z >= -184 && z <= -173 && Math.abs(x) < 10.5) {
      const rampX = 1 - smoothstep(5.5, 10.0, Math.abs(x));
      const rampZ = smoothstep(-184, -174, z);
      const rampY = lerp(COLISEUM_ELEVATION, BRIDGE_ELEVATION, rampZ);
      h = lerp(h, rampY, rampX);
    }
  }

  // 7. Dramatic Obsidian Citadel Ravine (dips to y = -9 around z ≈ -158 and Citadel flanks)
  if (Math.abs(x) < 92 && z < -134) {
    const { perpDist, fadeX } = getRavineFrame(x, z);
    const absPerp = Math.abs(perpDist);
    if (absPerp < 17.5 && fadeX > 0) {
      const colProtect = smoothstep(COLISEUM_RADIUS - 0.5, COLISEUM_RADIUS + 4.5, colDist);
      let ravineCut = (1 - smoothstep(7.2, 16.0, absPerp)) * fadeX * colProtect;

      if (z >= BRIDGE_Z_NORTH && z <= BRIDGE_Z_SOUTH && Math.abs(x) < 9.5) {
        const bridgeWall = smoothstep(BRIDGE_HALF_WIDTH, 9.2, Math.abs(x));
        const chasmY =
          RAVINE_FLOOR_Y + (fbm2D(x * 0.09, z * 0.09, 2, 2.0, 0.5, 881) - 0.5) * 0.8;
        const viaductY = lerp(BRIDGE_ELEVATION, chasmY, bridgeWall);
        h = lerp(h, viaductY, 1 - smoothstep(7.0, 9.5, Math.abs(x)));
        ravineCut *= bridgeWall;
      }

      const floorDetail = (fbm2D(x * 0.08, z * 0.08, 2, 2.0, 0.5, 887) - 0.5) * 0.7;
      h = lerp(h, RAVINE_FLOOR_Y + floorDetail, ravineCut);
    }
  }

  // 8. Steep impenetrable dark cliff borders near world edges (|x| > 238 or |z| > 238)
  const edgeDist = Math.max(Math.abs(x), Math.abs(z));
  if (edgeDist > CLIFF_START) {
    const cliffT = smoothstep(CLIFF_START, 259, edgeDist);
    const crag =
      ridged2D(x * 0.045, z * 0.045, 3, 909) * 11.0 +
      fbm2D(x * 0.025, z * 0.025, 2, 2.0, 0.5, 919) * 6.0;
    const cliffHeight = 28.0 + crag;
    h = Math.max(h + cliffT * cliffHeight, lerp(h, cliffHeight, cliffT));
  }

  return h;
}
