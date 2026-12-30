import * as THREE from 'three';
import type { BiomeId, BiomeMeta, SurfaceType, WorldCollider } from './types';
import {
  BIOMES,
  ELDER_SEALS,
  LANDMARKS,
  ROAD_SEGMENTS,
  SHRINES,
  WATER_LEVEL,
  WORLD_SIZE,
} from './config';
import { clamp, distToSegmentSq, fbm2D, lerp, ridged2D, smoothstep } from './rng';
import type { TextureLibrary } from './textures';
import { applyPS1Material } from './postprocess';

const BIOME_IDS: readonly BiomeId[] = [
  'lantern_clearing',
  'whispering_pines',
  'moss_ruins',
  'blackwater_marsh',
  'moonlit_barrows',
  'briar_hollow',
  'obsidian_citadel',
];

const BIOME_COUNT = BIOME_IDS.length;
const CELL_SIZE = 16;
const PLAYABLE_BOUND = 236;
const CLIFF_START = 238;

// Bridge of Cinders & Obsidian Citadel geometry constants
const BRIDGE_HALF_WIDTH = 5.5;
const BRIDGE_Z_NORTH = -174;
const BRIDGE_Z_SOUTH = -142;
const BRIDGE_ELEVATION = 7.2;

const COLISEUM_X = 0;
const COLISEUM_Z = -206;
const COLISEUM_RADIUS = 34;
const COLISEUM_ELEVATION = 9.0;

const RAVINE_CENTER_Z = -158;
const RAVINE_FLOOR_Y = -9.0;
const RAVINE_BLOCK_HALF_WIDTH = 14.5;

// Classic 4x4 Bayer matrix normalized to [-0.5, +0.5] for subtle PS1 Gouraud dither
const BAYER_4X4: readonly number[] = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
].map((v) => v / 15 - 0.5);

interface RoadSegmentFlat {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  abx: number;
  abz: number;
  abLenSq: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface PlateauDef {
  x: number;
  z: number;
  flatRadius: number;
  blendRadius: number;
  targetY: number;
  strength: number;
}

interface IndexedCollider {
  collider: WorldCollider;
  stamp: number;
}

interface BiomeColorData {
  id: BiomeId;
  meta: BiomeMeta;
  fogColor: THREE.Color;
  ambientColor: THREE.Color;
  // Linear vertex-color multiplier derived from biome groundTint, calibrated for textures.forestDirt
  groundLinR: number;
  groundLinG: number;
  groundLinB: number;
  // Parsed minimap base sRGB [0..255]
  mapR: number;
  mapG: number;
  mapB: number;
}

interface StoneZone {
  x: number;
  z: number;
  radiusSq: number;
}

/** Smoothly stretches value-noise fbm (which naturally clusters around 0.28..0.72) across [0, 1]. */
function stretchFbm(v: number): number {
  return smoothstep(0.28, 0.72, v);
}

/** Parses a '#rrggbb' string into [r, g, b] in [0..255]. */
function parseHexCss(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return [55, 68, 58];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/** Formats [0..255] RGB integers to '#rrggbb'. */
function rgbToHex(r: number, g: number, b: number): string {
  const ri = clamp(Math.round(r), 0, 255);
  const gi = clamp(Math.round(g), 0, 255);
  const bi = clamp(Math.round(b), 0, 255);
  const hex = ((1 << 24) | (ri << 16) | (gi << 8) | bi).toString(16).slice(1);
  return `#${hex}`;
}

export class TerrainSystem {
  private readonly roadSegments: RoadSegmentFlat[] = [];
  private readonly plateaus: PlateauDef[] = [];
  private readonly stoneZones: StoneZone[] = [];
  private readonly biomeData: BiomeColorData[] = [];

  // Spatial hash collision registry (16-unit grid cells)
  private readonly spatialGrid = new Map<number, IndexedCollider[]>();
  private queryStamp = 0;

  // Scratch buffers for hot-path internal weight evaluation (never leaked to callers)
  private readonly scratchScores = new Float64Array(BIOME_COUNT);
  private readonly scratchWeights = new Float64Array(BIOME_COUNT);

  constructor() {
    this.initBiomeData();
    this.initRoadSegments();
    this.initPlateausAndZones();
  }

  private initBiomeData(): void {
    // textures.forestDirt is dark woodland loam (~[52, 40, 29] sRGB, warm-biased).
    // Normalize each biome's groundTint hue into linear vertex-color multipliers so all 7 biomes
    // stay moody and dark-fantasy while preserving unmistakable biome color identity under night lighting.
    const biomeTintScale: Record<BiomeId, [number, number, number]> = {
      lantern_clearing: [0.95, 1.18, 0.98],
      whispering_pines: [0.76, 1.02, 0.86],
      moss_ruins: [0.98, 1.14, 1.16],
      blackwater_marsh: [0.64, 1.02, 0.96],
      moonlit_barrows: [0.88, 1.00, 1.52],
      briar_hollow: [1.02, 0.72, 1.62],
      obsidian_citadel: [0.94, 0.56, 0.72],
    };

    for (const id of BIOME_IDS) {
      const meta = BIOMES[id];
      const hex = meta.groundTint;
      const rawR = ((hex >> 16) & 255) / 255;
      const rawG = ((hex >> 8) & 255) / 255;
      const rawB = (hex & 255) / 255;
      const maxC = Math.max(0.08, rawR, rawG, rawB);
      const [kr, kg, kb] = biomeTintScale[id];
      const [mapR, mapG, mapB] = parseHexCss(meta.mapColor);

      this.biomeData.push({
        id,
        meta,
        fogColor: new THREE.Color(meta.fogColor),
        ambientColor: new THREE.Color(meta.ambientColor),
        groundLinR: (rawR / maxC) * kr,
        groundLinG: (rawG / maxC) * kg,
        groundLinB: (rawB / maxC) * kb,
        mapR,
        mapG,
        mapB,
      });
    }
  }

  private initRoadSegments(): void {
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
        this.roadSegments.push({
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
  }

  private initPlateausAndZones(): void {
    // 1. Landmarks (skip lm_ravine_bridge & lm_ashen_coliseum which have dedicated macro geometry)
    for (const lm of LANDMARKS) {
      if (lm.id === 'lm_ravine_bridge' || lm.id === 'lm_ashen_coliseum') {
        if (lm.id === 'lm_ashen_coliseum') {
          this.stoneZones.push({ x: lm.x, z: lm.z, radiusSq: lm.radius * lm.radius });
        }
        continue;
      }

      let targetY = this.computeBaseBiomeHeight(lm.x, lm.z, false);
      let flatRadius = lm.radius * 0.68;
      let blendRadius = lm.radius * 1.16;

      if (lm.id === 'lm_lantern_clearing') {
        targetY = 2.0;
        flatRadius = 18;
        blendRadius = 35;
      } else if (lm.id === 'lm_witches_circle') {
        // Keep the ritual stone circle dry & above the dark bog water
        targetY = Math.max(targetY, WATER_LEVEL + 1.05);
        flatRadius = 21;
        blendRadius = 36;
        this.stoneZones.push({ x: lm.x, z: lm.z, radiusSq: 20 * 20 });
      } else if (lm.id === 'lm_sunken_nave') {
        targetY = clamp(targetY, 1.8, 3.8);
        flatRadius = 24;
        blendRadius = 40;
        this.stoneZones.push({ x: lm.x, z: lm.z, radiusSq: 26 * 26 });
      } else if (lm.id === 'lm_hanged_chapel') {
        targetY = clamp(targetY, 2.8, 6.2);
        flatRadius = 19;
        blendRadius = 33;
        this.stoneZones.push({ x: lm.x, z: lm.z, radiusSq: 18 * 18 });
      } else if (lm.id === 'lm_forgotten_king_barrow') {
        targetY = clamp(targetY, 8.2, 12.2);
        flatRadius = 23;
        blendRadius = 38;
        this.stoneZones.push({ x: lm.x, z: lm.z, radiusSq: 24 * 24 });
      } else if (lm.id === 'lm_world_root') {
        targetY = clamp(targetY, 3.2, 6.8);
        flatRadius = 23;
        blendRadius = 38;
      }

      this.plateaus.push({
        x: lm.x,
        z: lm.z,
        flatRadius,
        blendRadius,
        targetY,
        strength: 0.96,
      });
    }

    // 2. Shrines
    for (const shrine of SHRINES) {
      this.stoneZones.push({ x: shrine.x, z: shrine.z, radiusSq: 7.5 * 7.5 });

      // Skip shrine_clearing (already inside lm_lantern_clearing flat sanctuary)
      if (shrine.id === 'shrine_clearing') continue;

      // Citadel Bridge Brazier sits on the south bridgehead terrace matching bridge height
      if (shrine.id === 'shrine_citadel') {
        this.plateaus.push({
          x: shrine.x,
          z: shrine.z,
          flatRadius: 7.5,
          blendRadius: 17,
          targetY: BRIDGE_ELEVATION,
          strength: 1.0,
        });
        continue;
      }

      let targetY = this.computeBaseBiomeHeight(shrine.x, shrine.z, true);
      if (shrine.biome === 'blackwater_marsh') {
        targetY = Math.max(targetY, WATER_LEVEL + 0.95);
      }

      this.plateaus.push({
        x: shrine.x,
        z: shrine.z,
        flatRadius: 6.5,
        blendRadius: 14,
        targetY,
        strength: 0.95,
      });
    }

    // 3. Elder Seals (only add dedicated pads if not already inside an existing landmark's flat floor)
    for (const seal of ELDER_SEALS) {
      this.stoneZones.push({ x: seal.x, z: seal.z, radiusSq: 8.0 * 8.0 });

      let coveredByPlateau = false;
      for (const p of this.plateaus) {
        const dx = seal.x - p.x;
        const dz = seal.z - p.z;
        if (dx * dx + dz * dz <= p.flatRadius * p.flatRadius) {
          coveredByPlateau = true;
          break;
        }
      }
      if (!coveredByPlateau) {
        let targetY = this.computeBaseBiomeHeight(seal.x, seal.z, true);
        if (seal.biome === 'blackwater_marsh') {
          targetY = Math.max(targetY, WATER_LEVEL + 0.95);
        }
        this.plateaus.push({
          x: seal.x,
          z: seal.z,
          flatRadius: 7.0,
          blendRadius: 15,
          targetY,
          strength: 0.95,
        });
      }
    }
  }

  /**
   * Computes normalized RBF biome weights into `this.scratchWeights` (sum = 1.0).
   * Uses a subtle organic domain warp muted near the Obsidian Citadel so borders
   * look hand-sculpted without distorting the ravine or coliseum.
   */
  private computeBiomeWeightsIntoScratch(x: number, z: number): number {
    // Mute domain warp near the Citadel ravine/coliseum
    const citadelMeta = BIOMES.obsidian_citadel;
    const cdx = x - citadelMeta.centerX;
    const cdz = z - citadelMeta.centerZ;
    const citadelProximity = 1 - smoothstep(45, 95, Math.hypot(cdx, cdz));
    const warpAmp = 12 * (1 - citadelProximity * 0.85);

    const wx = x + (fbm2D(x * 0.0085, z * 0.0085, 2, 2.0, 0.5, 101) - 0.5) * 2 * warpAmp;
    const wz = z + (fbm2D(x * 0.0085 + 31.7, z * 0.0085 - 19.3, 2, 2.0, 0.5, 137) - 0.5) * 2 * warpAmp;

    const falloffK = 2.75;
    let maxScore = -Infinity;
    let bestIdx = 0;

    for (let i = 0; i < BIOME_COUNT; i++) {
      const meta = this.biomeData[i]!.meta;
      const dx = wx - meta.centerX;
      const dz = wz - meta.centerZ;
      const uSq = (dx * dx + dz * dz) / (meta.radius * meta.radius);
      const score = -uSq * falloffK;
      this.scratchScores[i] = score;
      if (score > maxScore) {
        maxScore = score;
        bestIdx = i;
      }
    }

    // Log-sum-exp shift prevents underflow at any distance
    let sum = 0;
    for (let i = 0; i < BIOME_COUNT; i++) {
      const w = Math.exp(this.scratchScores[i]! - maxScore);
      this.scratchWeights[i] = w;
      sum += w;
    }

    const invSum = sum > 0 ? 1 / sum : 1;
    for (let i = 0; i < BIOME_COUNT; i++) {
      this.scratchWeights[i] = this.scratchWeights[i]! * invSum;
    }

    return bestIdx;
  }

  /**
   * Per-biome elevation generator.
   * When `smoothForRoad` is true, sharp ridges, crags, and deep pits are damped
   * so roads carve comfortably walkable paths through every biome.
   */
  private evalBiomeHeight(biomeIdx: number, x: number, z: number, smoothForRoad: boolean): number {
    switch (biomeIdx) {
      case 0: {
        // lantern_clearing (center 0, 110): gentle elevated sanctuary bowl around y = 2.0
        const dist = Math.hypot(x - 0, z - 110);
        const rim = smoothstep(20, 56, dist) * 1.15;
        const undul = (fbm2D(x * 0.022, z * 0.022, 3, 2.0, 0.5, 201) - 0.5) * (smoothForRoad ? 0.5 : 1.0);
        return 2.0 + rim + undul;
      }
      case 1: {
        // whispering_pines (-105, 135): rolling dark pine hills (y = 1.5..8)
        const broad = stretchFbm(fbm2D(x * 0.015, z * 0.015, 3, 2.0, 0.5, 307));
        if (smoothForRoad) {
          return 1.8 + broad * 5.2;
        }
        const detail = (fbm2D(x * 0.042, z * 0.042, 2, 2.0, 0.5, 317) - 0.5) * 1.4;
        return clamp(1.5 + broad * 6.2 + detail, 1.5, 8.0);
      }
      case 2: {
        // moss_ruins (-145, -10): tiered mossy valley with terraced plateaus (y = 1..5)
        const raw = 1.0 + stretchFbm(fbm2D(x * 0.018, z * 0.018, 3, 2.0, 0.5, 401)) * 4.0;
        if (smoothForRoad) {
          return raw;
        }
        const stepSize = 1.25;
        const scaled = raw / stepSize;
        const level = Math.floor(scaled);
        const frac = scaled - level;
        const terraced = (level + smoothstep(0.28, 0.72, frac)) * stepSize;
        const micro = (fbm2D(x * 0.055, z * 0.055, 2, 2.0, 0.5, 419) - 0.5) * 0.35;
        return clamp(lerp(raw, terraced, 0.76) + micro, 1.0, 5.1);
      }
      case 3: {
        // blackwater_marsh (-105, -145): low sunken bog (y = -2.2..-0.3, dipping below WATER_LEVEL = -1.6)
        if (smoothForRoad) {
          const gentle = stretchFbm(fbm2D(x * 0.02, z * 0.02, 2, 2.0, 0.5, 503));
          return lerp(-1.02, -0.45, gentle);
        }
        const bog = fbm2D(x * 0.031, z * 0.031, 3, 2.05, 0.5, 503);
        const hummocks = fbm2D(x * 0.072, z * 0.072, 2, 2.0, 0.5, 521);
        const s = smoothstep(0.42, 0.68, bog * 0.78 + hummocks * 0.22);
        return lerp(-2.24, -0.30, s);
      }
      case 4: {
        // moonlit_barrows (135, 50): sweeping elevated cemetery ridges & terraced hills (y = 4..14)
        const broad = stretchFbm(fbm2D(x * 0.015, z * 0.015, 3, 2.0, 0.5, 601));
        const ridge = smoothstep(0.10, 0.68, ridged2D(x * 0.019, z * 0.019, 3, 617));
        if (smoothForRoad) {
          return 4.4 + broad * 5.4 + ridge * 1.4;
        }
        const raw = 4.0 + broad * 6.0 + ridge * 4.0;
        const stepSize = 2.4;
        const scaled = raw / stepSize;
        const level = Math.floor(scaled);
        const frac = scaled - level;
        const terraced = (level + smoothstep(0.25, 0.75, frac)) * stepSize;
        return clamp(lerp(raw, terraced, 0.42), 4.0, 14.0);
      }
      case 5: {
        // briar_hollow (130, -115): dramatic ridged roots, crags, and fungal depressions (y = 1..11)
        const hollow = stretchFbm(fbm2D(x * 0.018, z * 0.018, 3, 2.0, 0.5, 701));
        if (smoothForRoad) {
          return 2.0 + hollow * 4.2;
        }
        const cragRaw = smoothstep(0.08, 0.66, ridged2D(x * 0.026, z * 0.026, 4, 719));
        const rootRidges = Math.pow(cragRaw, 1.15);
        const detail = (fbm2D(x * 0.058, z * 0.058, 2, 2.0, 0.5, 733) - 0.5) * 0.9;
        return clamp(1.0 + hollow * 4.2 + rootRidges * 5.8 + detail, 1.0, 11.1);
      }
      case 6:
      default: {
        // obsidian_citadel (0, -195): elevated dark volcanic approaches & basalt shelves
        const crag = clamp(ridged2D(x * 0.024, z * 0.024, 3, 809) * 1.2, 0, 1);
        const shelf = stretchFbm(fbm2D(x * 0.016, z * 0.016, 3, 2.0, 0.5, 823));
        if (smoothForRoad) {
          return 4.6 + shelf * 2.4;
        }
        return 3.8 + shelf * 3.4 + crag * 2.6;
      }
    }
  }

  /** Blends biome heights at (x, z), skipping negligible-weight biomes for performance. */
  private computeBaseBiomeHeight(x: number, z: number, smoothForRoad: boolean): number {
    this.computeBiomeWeightsIntoScratch(x, z);
    let hSum = 0;
    let wSum = 0;
    for (let i = 0; i < BIOME_COUNT; i++) {
      const w = this.scratchWeights[i]!;
      if (w < 0.0025) continue;
      hSum += w * this.evalBiomeHeight(i, x, z, smoothForRoad);
      wSum += w;
    }
    return wSum > 0 ? hSum / wSum : 2.0;
  }

  /**
   * Ravine centerline z(x): runs east-west at z = -158 in front of the Citadel,
   * then sweeps northward along both flanks of the Coliseum into the northern cliff border
   * so the Bridge of Cinders is the sole crossing onto the Ashen Sovereign plateau.
   */
  private getRavineCenterZ(x: number): number {
    const ax = Math.abs(x);
    return RAVINE_CENTER_Z - smoothstep(38, 76, ax) * 88;
  }

  /**
   * Perpendicular signed distance from (x, z) to the curving Citadel ravine centerline,
   * plus unit normal pointing south/outward away from the Coliseum.
   */
  private getRavineFrame(x: number, z: number): {
    perpDist: number;
    nx: number;
    nz: number;
    fadeX: number;
  } {
    const zc = this.getRavineCenterZ(x);
    const dzdx = this.getRavineCenterZ(x + 0.5) - this.getRavineCenterZ(x - 0.5);
    const invLen = 1 / Math.hypot(dzdx, 1);
    const nx = -dzdx * invLen;
    const nz = invLen;
    const perpDist = (z - zc) * invLen;
    const fadeX = 1 - smoothstep(76, 92, Math.abs(x));
    return { perpDist, nx, nz, fadeX };
  }

  /** Finds nearest point and squared distance to all ROAD_SEGMENTS. */
  private findNearestRoad(x: number, z: number, maxSearchDist: number): {
    distSq: number;
    cx: number;
    cz: number;
  } {
    let bestDistSq = Infinity;
    let bestCx = x;
    let bestCz = z;
    const segs = this.roadSegments;

    for (let i = 0; i < segs.length; i++) {
      const s = segs[i]!;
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
  isOnBridge(x: number, z: number): boolean {
    return Math.abs(x) <= BRIDGE_HALF_WIDTH && z >= BRIDGE_Z_NORTH && z <= BRIDGE_Z_SOUTH;
  }

  /** Returns 0..1 road proximity (1 on road center within ~3.8u half-width). */
  getRoadFactor(x: number, z: number): number {
    const { distSq } = this.findNearestRoad(x, z, 6.0);
    if (distSq >= 27.04) return 0; // 5.2^2
    const d = Math.sqrt(distSq);
    return 1 - smoothstep(2.4, 5.2, d);
  }

  /** Deterministic world heightmap query for any (x, z). */
  getHeight(x: number, z: number): number {
    // 1. Exact flat deck elevation on the Bridge of Cinders
    if (this.isOnBridge(x, z)) {
      return BRIDGE_ELEVATION;
    }

    // 2. Smoothly blended 7-biome elevation
    let h = this.computeBaseBiomeHeight(x, z, false);

    // 3. Road bed smoothing & dry causeway floor (>= WATER_LEVEL + 0.55)
    const roadSearch = this.findNearestRoad(x, z, 11.5);
    if (roadSearch.distSq < 121) {
      const d = Math.sqrt(roadSearch.distSq);
      const corridorBlend = 1 - smoothstep(3.0, 10.5, d);
      const roadCore = 1 - smoothstep(2.4, 5.4, d);
      const smoothRoadY = Math.max(
        WATER_LEVEL + 0.65,
        this.computeBaseBiomeHeight(roadSearch.cx, roadSearch.cz, true),
      );
      h = lerp(h, smoothRoadY, corridorBlend * 0.88);
      if (roadCore > 0) {
        h = lerp(h, Math.max(h, WATER_LEVEL + 0.60), smoothstep(0.0, 0.25, roadCore));
      }
    }

    // 4. Shrine, Elder Seal, and Landmark playable plateaus
    for (let i = 0; i < this.plateaus.length; i++) {
      const p = this.plateaus[i]!;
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
        // Tight bridge abutment apron right before the south deck edge
        const abutment = (1 - smoothstep(5.5, 13.5, Math.abs(x))) * smoothstep(-132, -141, z);
        h = lerp(h, BRIDGE_ELEVATION, abutment);
      }
    }

    // 6. Grand Ashen Sovereign Coliseum Plateau (x=0, z=-206, flat y=9.0, radius 34)
    const colDist = Math.hypot(x - COLISEUM_X, z - COLISEUM_Z);
    if (colDist < 52) {
      const colMask = 1 - smoothstep(COLISEUM_RADIUS, 49, colDist);
      h = lerp(h, COLISEUM_ELEVATION, colMask);

      // Seamless entry ramp connecting north end of Bridge of Cinders (z=-174, y=7.2)
      // up to the flat Coliseum floor (z=-184, y=9.0)
      if (z >= -184 && z <= -173 && Math.abs(x) < 10.5) {
        const rampX = 1 - smoothstep(5.5, 10.0, Math.abs(x));
        const rampZ = smoothstep(-184, -174, z); // 0 at -184 (Coliseum), 1 at -174 (Bridge)
        const rampY = lerp(COLISEUM_ELEVATION, BRIDGE_ELEVATION, rampZ);
        h = lerp(h, rampY, rampX);
      }
    }

    // 7. Dramatic Obsidian Citadel Ravine (dips to y = -9 around z ≈ -158 and Citadel flanks)
    if (Math.abs(x) < 92 && z < -134) {
      const { perpDist, fadeX } = this.getRavineFrame(x, z);
      const absPerp = Math.abs(perpDist);
      if (absPerp < 17.5 && fadeX > 0) {
        // Keep the Coliseum's inner flat plateau intact
        const colProtect = smoothstep(COLISEUM_RADIUS - 0.5, COLISEUM_RADIUS + 4.5, colDist);
        let ravineCut = (1 - smoothstep(7.2, 16.0, absPerp)) * fadeX * colProtect;

        // Steep clean viaduct taper right beside the Bridge of Cinders deck (|x| in 5.5..9.2)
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

  /** Computes the smooth surface normal at (x, z) via central finite differences. */
  getNormal(x: number, z: number, out?: THREE.Vector3): THREE.Vector3 {
    const target = out ?? new THREE.Vector3();
    if (this.isOnBridge(x, z)) {
      return target.set(0, 1, 0);
    }
    const eps = 0.45;
    const hL = this.getHeight(x - eps, z);
    const hR = this.getHeight(x + eps, z);
    const hD = this.getHeight(x, z - eps);
    const hU = this.getHeight(x, z + eps);
    return target.set(hL - hR, 2 * eps, hD - hU).normalize();
  }

  /** Returns the dominant biome at (x, z). */
  getBiome(x: number, z: number): BiomeId {
    const bestIdx = this.computeBiomeWeightsIntoScratch(x, z);
    return BIOME_IDS[bestIdx]!;
  }

  /** Returns normalized biome blend weights across all 7 biomes (sum = 1.0). */
  getBiomeWeights(x: number, z: number): Record<BiomeId, number> {
    this.computeBiomeWeightsIntoScratch(x, z);
    return {
      lantern_clearing: this.scratchWeights[0]!,
      whispering_pines: this.scratchWeights[1]!,
      moss_ruins: this.scratchWeights[2]!,
      blackwater_marsh: this.scratchWeights[3]!,
      moonlit_barrows: this.scratchWeights[4]!,
      briar_hollow: this.scratchWeights[5]!,
      obsidian_citadel: this.scratchWeights[6]!,
    };
  }

  /** Returns true if (x, z) is submerged in bog water (and not on the Bridge of Cinders). */
  isWater(x: number, z: number): boolean {
    return this.getHeight(x, z) < WATER_LEVEL + 0.08 && !this.isOnBridge(x, z);
  }

  /** Returns the ground material surface type for footsteps and VFX. */
  getSurfaceType(x: number, z: number): SurfaceType {
    if (this.isOnBridge(x, z)) return 'stone';
    if (this.isWater(x, z)) return 'water';

    const biome = this.getBiome(x, z);
    if (biome === 'obsidian_citadel') return 'stone';

    const road = this.getRoadFactor(x, z);
    if (road > 0.45) {
      if (
        biome === 'lantern_clearing' ||
        biome === 'moss_ruins' ||
        biome === 'moonlit_barrows'
      ) {
        return 'stone';
      }
      return 'dirt';
    }

    // Architectural stone plazas around shrines, elder seals, and stone landmarks
    for (let i = 0; i < this.stoneZones.length; i++) {
      const sz = this.stoneZones[i]!;
      const dx = x - sz.x;
      const dz = z - sz.z;
      if (dx * dx + dz * dz <= sz.radiusSq) {
        return 'stone';
      }
    }

    const h = this.getHeight(x, z);
    switch (biome) {
      case 'blackwater_marsh':
        return 'dirt';
      case 'briar_hollow':
        // Giant elevated petrified briar root ridges
        return h > 6.8 ? 'wood' : 'dirt';
      case 'moss_ruins':
        return fbm2D(x * 0.09, z * 0.09, 2, 2.0, 0.5, 443) > 0.56 ? 'stone' : 'grass';
      case 'moonlit_barrows':
        return h > 9.6 ? 'stone' : 'grass';
      case 'lantern_clearing':
        return 'grass';
      case 'whispering_pines': {
        const slopeCheck = Math.abs(this.getHeight(x + 0.6, z) - h) + Math.abs(this.getHeight(x, z + 0.6) - h);
        return slopeCheck > 0.42 ? 'dirt' : 'grass';
      }
    }
  }

  /** Smoothly blends fog color, fog density, and ambient color across surrounding biomes. */
  getBlendedAtmosphere(x: number, z: number): {
    fogColor: THREE.Color;
    fogDensity: number;
    ambientColor: THREE.Color;
  } {
    this.computeBiomeWeightsIntoScratch(x, z);

    let fr = 0;
    let fg = 0;
    let fb = 0;
    let ar = 0;
    let ag = 0;
    let ab = 0;
    let fogDensity = 0;

    for (let i = 0; i < BIOME_COUNT; i++) {
      const w = this.scratchWeights[i]!;
      if (w <= 0) continue;
      const bd = this.biomeData[i]!;
      fr += bd.fogColor.r * w;
      fg += bd.fogColor.g * w;
      fb += bd.fogColor.b * w;
      ar += bd.ambientColor.r * w;
      ag += bd.ambientColor.g * w;
      ab += bd.ambientColor.b * w;
      fogDensity += bd.meta.fogDensity * w;
    }

    return {
      fogColor: new THREE.Color(fr, fg, fb),
      fogDensity,
      ambientColor: new THREE.Color(ar, ag, ab),
    };
  }

  /** Returns a stylized dark-fantasy CSS hex color for the minimap at world (x, z). */
  getMinimapElevationColor(x: number, z: number): string {
    if (this.isOnBridge(x, z)) {
      return '#8f8274';
    }

    if (Math.max(Math.abs(x), Math.abs(z)) > CLIFF_START) {
      return '#13151b';
    }

    const h = this.getHeight(x, z);
    if (h < -3.2) {
      // Deep Obsidian Citadel chasm
      return '#0b070c';
    }

    if (h < WATER_LEVEL + 0.08) {
      // Dark Blackwater Marsh pools (deeper water slightly darker)
      const depth = clamp((WATER_LEVEL + 0.08 - h) / 0.8, 0, 1);
      return rgbToHex(lerp(24, 13, depth), lerp(48, 32, depth), lerp(50, 38, depth));
    }

    this.computeBiomeWeightsIntoScratch(x, z);
    let r = 0;
    let g = 0;
    let b = 0;
    for (let i = 0; i < BIOME_COUNT; i++) {
      const w = this.scratchWeights[i]!;
      if (w <= 0) continue;
      const bd = this.biomeData[i]!;
      r += bd.mapR * w;
      g += bd.mapG * w;
      b += bd.mapB * w;
    }

    // Subtle elevation & NW hillshade relief for cartographic clarity
    const hNW = this.getHeight(x - 2.0, z - 2.0);
    const hillshade = clamp((h - hNW) * 0.14, -0.22, 0.24);
    const elevFactor = clamp(0.84 + h * 0.028 + hillshade, 0.58, 1.38);
    r *= elevFactor;
    g *= elevFactor;
    b *= elevFactor;

    // Highlight roads cleanly on the map
    const road = this.getRoadFactor(x, z);
    if (road > 0.15) {
      const rt = smoothstep(0.15, 0.85, road) * 0.65;
      r = lerp(r, 128, rt);
      g = lerp(g, 121, rt);
      b = lerp(b, 104, rt);
    }

    return rgbToHex(r, g, b);
  }

  /** Spatial hash cell key for integer grid coordinates (cx, cz). */
  private cellKey(cx: number, cz: number): number {
    return (cx + 2048) * 4096 + (cz + 2048);
  }

  /** Indexes a circle or AABB collider into the 16-unit spatial hash grid for O(1) queries. */
  addCollider(c: WorldCollider): void {
    let halfX: number;
    let halfZ: number;
    if (c.kind === 'circle') {
      const r = c.radius ?? 0.5;
      halfX = r;
      halfZ = r;
    } else {
      halfX = c.halfW ?? 0.5;
      halfZ = c.halfD ?? 0.5;
    }

    const minCX = Math.floor((c.x - halfX) / CELL_SIZE);
    const maxCX = Math.floor((c.x + halfX) / CELL_SIZE);
    const minCZ = Math.floor((c.z - halfZ) / CELL_SIZE);
    const maxCZ = Math.floor((c.z + halfZ) / CELL_SIZE);

    const entry: IndexedCollider = { collider: c, stamp: 0 };

    for (let cx = minCX; cx <= maxCX; cx++) {
      for (let cz = minCZ; cz <= maxCZ; cz++) {
        const key = this.cellKey(cx, cz);
        let bucket = this.spatialGrid.get(key);
        if (!bucket) {
          bucket = [];
          this.spatialGrid.set(key, bucket);
        }
        bucket.push(entry);
      }
    }
  }

  /**
   * Resolves circle-vs-circle and circle-vs-AABB collisions with smooth wall sliding,
   * enforces the outer cliff boundary [-236, 236], and prevents falling into the
   * Obsidian Citadel ravine except safely across the Bridge of Cinders.
   */
  resolveCollision(
    x: number,
    z: number,
    radius: number,
  ): { x: number; z: number; collided: boolean } {
    let px = x;
    let pz = z;
    let collided = false;
    const safeRadius = Math.max(0.05, radius);

    // 3 relaxation passes resolve tight wall corners and tree clusters smoothly without jitter
    for (let iter = 0; iter < 3; iter++) {
      const stamp = ++this.queryStamp;

      const minCX = Math.floor((px - safeRadius) / CELL_SIZE);
      const maxCX = Math.floor((px + safeRadius) / CELL_SIZE);
      const minCZ = Math.floor((pz - safeRadius) / CELL_SIZE);
      const maxCZ = Math.floor((pz + safeRadius) / CELL_SIZE);

      let entityY: number | null = null;

      for (let cx = minCX; cx <= maxCX; cx++) {
        for (let cz = minCZ; cz <= maxCZ; cz++) {
          const bucket = this.spatialGrid.get(this.cellKey(cx, cz));
          if (!bucket) continue;

          for (let i = 0; i < bucket.length; i++) {
            const item = bucket[i]!;
            if (item.stamp === stamp) continue;
            item.stamp = stamp;

            const c = item.collider;

            // Optional vertical span check (e.g. archways/overpasses)
            if (c.minY !== undefined || c.maxY !== undefined) {
              if (entityY === null) {
                entityY = this.getHeight(px, pz);
              }
              if (c.maxY !== undefined && entityY > c.maxY) continue;
              if (c.minY !== undefined && entityY + 2.0 < c.minY) continue;
            }

            if (c.kind === 'circle') {
              const cr = c.radius ?? 0.5;
              const minDist = safeRadius + cr;
              const dx = px - c.x;
              const dz = pz - c.z;
              const distSq = dx * dx + dz * dz;
              if (distSq < minDist * minDist) {
                if (distSq > 1e-8) {
                  const dist = Math.sqrt(distSq);
                  const push = minDist - dist;
                  px += (dx / dist) * push;
                  pz += (dz / dist) * push;
                } else {
                  px += minDist;
                }
                collided = true;
              }
            } else {
              const hw = c.halfW ?? 0.5;
              const hd = c.halfD ?? 0.5;
              const minX = c.x - hw;
              const maxX = c.x + hw;
              const minZ = c.z - hd;
              const maxZ = c.z + hd;

              const closestX = clamp(px, minX, maxX);
              const closestZ = clamp(pz, minZ, maxZ);
              const dx = px - closestX;
              const dz = pz - closestZ;
              const distSq = dx * dx + dz * dz;

              if (distSq > 1e-8 && distSq < safeRadius * safeRadius) {
                const dist = Math.sqrt(distSq);
                const push = safeRadius - dist;
                px += (dx / dist) * push;
                pz += (dz / dist) * push;
                collided = true;
              } else if (distSq <= 1e-8) {
                // Center lies inside or on the AABB face: push out along minimum penetration axis
                const penLeft = px - minX + safeRadius;
                const penRight = maxX - px + safeRadius;
                const penNorth = pz - minZ + safeRadius;
                const penSouth = maxZ - pz + safeRadius;

                const minPen = Math.min(penLeft, penRight, penNorth, penSouth);
                if (minPen === penLeft) {
                  px = minX - safeRadius;
                } else if (minPen === penRight) {
                  px = maxX + safeRadius;
                } else if (minPen === penNorth) {
                  pz = minZ - safeRadius;
                } else {
                  pz = maxZ + safeRadius;
                }
                collided = true;
              }
            }
          }
        }
      }

      // Guard the Obsidian Citadel Ravine & Bridge of Cinders parapets
      if (Math.abs(px) < 86 && pz < -136) {
        const { perpDist, nx, nz, fadeX } = this.getRavineFrame(px, pz);
        const blockDist = RAVINE_BLOCK_HALF_WIDTH + safeRadius;

        if (fadeX > 0.15 && Math.abs(perpDist) < blockDist) {
          // On or smoothly entering the Bridge of Cinders: slide cleanly along bridge rails
          if (Math.abs(px) <= 6.8 && pz >= BRIDGE_Z_NORTH - 0.5 && pz <= BRIDGE_Z_SOUTH + 0.5) {
            const maxBridgeX = Math.max(1.2, BRIDGE_HALF_WIDTH - safeRadius);
            if (px > maxBridgeX) {
              px = maxBridgeX;
              collided = true;
            } else if (px < -maxBridgeX) {
              px = -maxBridgeX;
              collided = true;
            }
          } else {
            // Prevent stepping off the south/north/flank ravine rims into the chasm
            const sign = perpDist >= 0 ? 1 : -1;
            const push = sign * blockDist - perpDist;
            px += nx * push;
            pz += nz * push;
            collided = true;
          }
        }
      }

      // Enforce outer playable valley boundary [-236, 236]
      if (px < -PLAYABLE_BOUND) {
        px = -PLAYABLE_BOUND;
        collided = true;
      } else if (px > PLAYABLE_BOUND) {
        px = PLAYABLE_BOUND;
        collided = true;
      }
      if (pz < -PLAYABLE_BOUND) {
        pz = -PLAYABLE_BOUND;
        collided = true;
      } else if (pz > PLAYABLE_BOUND) {
        pz = PLAYABLE_BOUND;
        collided = true;
      }
    }

    return { x: px, z: pz, collided };
  }

  /**
   * Builds the 168x168 terrain mesh with Gouraud-lit MeshLambertMaterial,
   * rich biome/road/marsh/obsidian/dithered vertex colors, tiled dirt texture,
   * and PS1 vertex-snap material enhancement.
   */
  buildTerrainMesh(textures: TextureLibrary): THREE.Mesh {
    const segments = 168;
    const geom = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments);
    geom.rotateX(-Math.PI / 2);

    const pos = geom.attributes.position as THREE.BufferAttribute;
    const count = pos.count;

    // 1. Displace every vertex via deterministic heightmap
    for (let i = 0; i < count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      pos.setY(i, this.getHeight(vx, vz));
    }
    pos.needsUpdate = true;

    // 2. Compute smooth vertex normals
    geom.computeVertexNormals();
    const norm = geom.attributes.normal as THREE.BufferAttribute;

    // 3. Paint rich PS1/PS2 linear vertex-color multipliers calibrated for textures.forestDirt
    const colors = new Float32Array(count * 3);
    const rowStride = segments + 1;
    const citadelIdx = BIOME_IDS.indexOf('obsidian_citadel');

    for (let i = 0; i < count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const ny = norm.getY(i);

      // Blend biome base ground tones
      this.computeBiomeWeightsIntoScratch(vx, vz);
      let lr = 0;
      let lg = 0;
      let lb = 0;
      for (let b = 0; b < BIOME_COUNT; b++) {
        const w = this.scratchWeights[b]!;
        if (w <= 0) continue;
        const bd = this.biomeData[b]!;
        lr += bd.groundLinR * w;
        lg += bd.groundLinG * w;
        lb += bd.groundLinB * w;
      }

      const onBridge = this.isOnBridge(vx, vz);
      const citadelW = citadelIdx >= 0 ? this.scratchWeights[citadelIdx]! : 0;

      // Subtle low-frequency organic ground variation + classic 4x4 Bayer ordered vertex dither
      const patchNoise = fbm2D(vx * 0.042, vz * 0.042, 3, 2.0, 0.5, 761);
      const warmNoise = fbm2D(vx * 0.075 + 41.2, vz * 0.075 - 17.8, 2, 2.0, 0.5, 773);
      const ix = i % rowStride;
      const iz = Math.floor(i / rowStride);
      const bayer = BAYER_4X4[((iz & 3) << 2) | (ix & 3)]!;

      const shadeMult = 0.80 + patchNoise * 0.42 + bayer * 0.09;
      lr *= shadeMult + (warmNoise - 0.5) * 0.12;
      lg *= shadeMult + (0.5 - Math.abs(warmNoise - 0.5)) * 0.08;
      lb *= shadeMult - (warmNoise - 0.5) * 0.10;

      // Lighter mossy cobblestones along roads (clearly legible against dark forest floor)
      const road = this.getRoadFactor(vx, vz);
      if (road > 0.02) {
        const mossPatch = smoothstep(0.35, 0.7, fbm2D(vx * 0.14, vz * 0.14, 2, 2.0, 0.5, 787));
        const cobbleR = lerp(1.52, 1.08, mossPatch);
        const cobbleG = lerp(1.58, 1.44, mossPatch);
        const cobbleB = lerp(1.56, 1.18, mossPatch);
        const roadStrength = road * 0.82;
        lr = lerp(lr, cobbleR, roadStrength);
        lg = lerp(lg, cobbleG, roadStrength);
        lb = lerp(lb, cobbleB, roadStrength);
      }

      // Dark crimson-charcoal obsidian rock in the Citadel, Coliseum, and Ravine
      if (citadelW > 0.18 || vy < -3.2 || onBridge) {
        const obsFactor = onBridge ? 0.85 : clamp(citadelW * 1.15, 0, 1);
        const vein = ridged2D(vx * 0.085, vz * 0.085, 2, 853);
        const obsR = lerp(0.56, 0.96, vein * 0.70);
        const obsG = lerp(0.34, 0.42, vein * 0.45);
        const obsB = lerp(0.42, 0.52, vein * 0.45);
        lr = lerp(lr, obsR, obsFactor * 0.78);
        lg = lerp(lg, obsG, obsFactor * 0.78);
        lb = lerp(lb, obsB, obsFactor * 0.78);

        if (onBridge) {
          // Weathered ash-stone causeway deck
          lr = lerp(lr, 1.38, 0.72);
          lg = lerp(lg, 1.24, 0.72);
          lb = lerp(lb, 1.22, 0.72);
        } else if (vy < -3.5) {
          // Deep chasm walls darkening into smoldering cinder-crimson abyss
          const chasmT = smoothstep(-3.5, -8.5, vy);
          const emberSeam = smoothstep(0.58, 0.88, vein) * chasmT;
          lr = lerp(lr, 0.24, chasmT * 0.78) + emberSeam * 1.15;
          lg = lerp(lg, 0.14, chasmT * 0.85) + emberSeam * 0.22;
          lb = lerp(lb, 0.18, chasmT * 0.82) + emberSeam * 0.12;
        }
      }

      // Dark glossy bog mud near & beneath water level (excluding bridge & deep chasm)
      if (!onBridge && vy >= -3.2 && vy < WATER_LEVEL + 0.65) {
        const mudT = 1 - smoothstep(WATER_LEVEL - 0.35, WATER_LEVEL + 0.65, vy);
        const wetTint = 1 - smoothstep(WATER_LEVEL - 0.5, WATER_LEVEL + 0.12, vy);
        const mudR = lerp(0.42, 0.22, wetTint);
        const mudG = lerp(0.58, 0.36, wetTint);
        const mudB = lerp(0.54, 0.36, wetTint);
        lr = lerp(lr, mudR, mudT * 0.85);
        lg = lerp(lg, mudG, mudT * 0.85);
        lb = lerp(lb, mudB, mudT * 0.85);
      }

      // Steep slopes & outer perimeter cliffs: cold dark basalt/slate rock
      const edgeDist = Math.max(Math.abs(vx), Math.abs(vz));
      const cliffMask = smoothstep(CLIFF_START - 2, CLIFF_START + 12, edgeDist);
      const slopeMask = 1 - smoothstep(0.62, 0.86, ny);
      const rockMask = clamp(Math.max(slopeMask * 0.82, cliffMask * 0.92), 0, 1);
      if (rockMask > 0.01 && !onBridge) {
        const rockR = lerp(0.52, 0.36, cliffMask);
        const rockG = lerp(0.56, 0.38, cliffMask);
        const rockB = lerp(0.68, 0.50, cliffMask);
        lr = lerp(lr, rockR, rockMask);
        lg = lerp(lg, rockG, rockMask);
        lb = lerp(lb, rockB, rockMask);
      }

      colors[i * 3] = clamp(lr, 0.04, 2.0);
      colors[i * 3 + 1] = clamp(lg, 0.04, 2.0);
      colors[i * 3 + 2] = clamp(lb, 0.04, 2.0);
    }

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    // Clone texture wrapper so 72x72 tiling doesn't mutate shared textures.forestDirt
    const dirtTex = textures.forestDirt.clone();
    dirtTex.wrapS = THREE.RepeatWrapping;
    dirtTex.wrapT = THREE.RepeatWrapping;
    dirtTex.repeat.set(72, 72);
    dirtTex.needsUpdate = true;

    const mat = new THREE.MeshLambertMaterial({
      map: dirtTex,
      vertexColors: true,
    });
    applyPS1Material(mat, 0.55);

    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = 'eldermire_terrain';
    mesh.receiveShadow = true;
    mesh.castShadow = false;

    return mesh;
  }
}
