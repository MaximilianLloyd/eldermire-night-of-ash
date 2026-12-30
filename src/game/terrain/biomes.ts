import * as THREE from 'three';
import {
  BIOMES,
  ELDER_SEALS,
  LANDMARKS,
  SHRINES,
  WATER_LEVEL,
} from '../config';
import { clamp, fbm2D, lerp, ridged2D, smoothstep } from '../rng';
import {
  BIOME_COUNT,
  BIOME_IDS,
  BRIDGE_ELEVATION,
  type BiomeColorData,
  type BiomeId,
  type PlateauDef,
  type StoneZone,
} from './types';

/** Smoothly stretches value-noise fbm (which naturally clusters around 0.28..0.72) across [0, 1]. */
export function stretchFbm(v: number): number {
  return smoothstep(0.28, 0.72, v);
}

/** Parses a '#rrggbb' string into [r, g, b] in [0..255]. */
export function parseHexCss(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return [55, 68, 58];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/** Formats [0..255] RGB integers to '#rrggbb'. */
export function rgbToHex(r: number, g: number, b: number): string {
  const ri = clamp(Math.round(r), 0, 255);
  const gi = clamp(Math.round(g), 0, 255);
  const bi = clamp(Math.round(b), 0, 255);
  const hex = ((1 << 24) | (ri << 16) | (gi << 8) | bi).toString(16).slice(1);
  return `#${hex}`;
}

/** Precomputes linear vertex-color multipliers, atmosphere colors, and minimap RGB per biome. */
export function createBiomeColorData(): BiomeColorData[] {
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

  const result: BiomeColorData[] = [];
  for (const id of BIOME_IDS) {
    const meta = BIOMES[id];
    const hex = meta.groundTint;
    const rawR = ((hex >> 16) & 255) / 255;
    const rawG = ((hex >> 8) & 255) / 255;
    const rawB = (hex & 255) / 255;
    const maxC = Math.max(0.08, rawR, rawG, rawB);
    const [kr, kg, kb] = biomeTintScale[id];
    const [mapR, mapG, mapB] = parseHexCss(meta.mapColor);

    result.push({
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
  return result;
}

/**
 * Computes normalized RBF biome weights into `scratchWeights` (sum = 1.0).
 * Uses a subtle organic domain warp muted near the Obsidian Citadel so borders
 * look hand-sculpted without distorting the ravine or coliseum.
 */
export function computeBiomeWeights(
  x: number,
  z: number,
  biomeData: readonly BiomeColorData[],
  scratchScores: Float64Array,
  scratchWeights: Float64Array,
): number {
  const citadelMeta = BIOMES.obsidian_citadel;
  const cdx = x - citadelMeta.centerX;
  const cdz = z - citadelMeta.centerZ;
  const citadelProximity = 1 - smoothstep(45, 95, Math.hypot(cdx, cdz));
  const warpAmp = 12 * (1 - citadelProximity * 0.85);

  const wx = x + (fbm2D(x * 0.0085, z * 0.0085, 2, 2.0, 0.5, 101) - 0.5) * 2 * warpAmp;
  const wz =
    z + (fbm2D(x * 0.0085 + 31.7, z * 0.0085 - 19.3, 2, 2.0, 0.5, 137) - 0.5) * 2 * warpAmp;

  const falloffK = 2.75;
  let maxScore = -Infinity;
  let bestIdx = 0;

  for (let i = 0; i < BIOME_COUNT; i++) {
    const meta = biomeData[i]!.meta;
    const dx = wx - meta.centerX;
    const dz = wz - meta.centerZ;
    const uSq = (dx * dx + dz * dz) / (meta.radius * meta.radius);
    const score = -uSq * falloffK;
    scratchScores[i] = score;
    if (score > maxScore) {
      maxScore = score;
      bestIdx = i;
    }
  }

  let sum = 0;
  for (let i = 0; i < BIOME_COUNT; i++) {
    const w = Math.exp(scratchScores[i]! - maxScore);
    scratchWeights[i] = w;
    sum += w;
  }

  const invSum = sum > 0 ? 1 / sum : 1;
  for (let i = 0; i < BIOME_COUNT; i++) {
    scratchWeights[i] = scratchWeights[i]! * invSum;
  }

  return bestIdx;
}

/**
 * Per-biome elevation generator.
 * When `smoothForRoad` is true, sharp ridges, crags, and deep pits are damped
 * so roads carve comfortably walkable paths through every biome.
 */
export function evalBiomeHeight(
  biomeIdx: number,
  x: number,
  z: number,
  smoothForRoad: boolean,
): number {
  switch (biomeIdx) {
    case 0: {
      // lantern_clearing (center 0, 110): gentle elevated sanctuary bowl around y = 2.0
      const dist = Math.hypot(x - 0, z - 110);
      const rim = smoothstep(20, 56, dist) * 1.15;
      const undul =
        (fbm2D(x * 0.022, z * 0.022, 3, 2.0, 0.5, 201) - 0.5) * (smoothForRoad ? 0.5 : 1.0);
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
export function computeBaseBiomeHeight(
  x: number,
  z: number,
  smoothForRoad: boolean,
  biomeData: readonly BiomeColorData[],
  scratchScores: Float64Array,
  scratchWeights: Float64Array,
): number {
  computeBiomeWeights(x, z, biomeData, scratchScores, scratchWeights);
  let hSum = 0;
  let wSum = 0;
  for (let i = 0; i < BIOME_COUNT; i++) {
    const w = scratchWeights[i]!;
    if (w < 0.0025) continue;
    hSum += w * evalBiomeHeight(i, x, z, smoothForRoad);
    wSum += w;
  }
  return wSum > 0 ? hSum / wSum : 2.0;
}

/** Builds playable landmark/shrine/seal plateaus and architectural stone zones. */
export function createPlateausAndZones(
  biomeData: readonly BiomeColorData[],
  scratchScores: Float64Array,
  scratchWeights: Float64Array,
): { plateaus: PlateauDef[]; stoneZones: StoneZone[] } {
  const plateaus: PlateauDef[] = [];
  const stoneZones: StoneZone[] = [];

  for (const lm of LANDMARKS) {
    if (lm.id === 'lm_ravine_bridge' || lm.id === 'lm_ashen_coliseum') {
      if (lm.id === 'lm_ashen_coliseum') {
        stoneZones.push({ x: lm.x, z: lm.z, radiusSq: lm.radius * lm.radius });
      }
      continue;
    }

    let targetY = computeBaseBiomeHeight(
      lm.x,
      lm.z,
      false,
      biomeData,
      scratchScores,
      scratchWeights,
    );
    let flatRadius = lm.radius * 0.68;
    let blendRadius = lm.radius * 1.16;

    if (lm.id === 'lm_lantern_clearing') {
      targetY = 2.0;
      flatRadius = 18;
      blendRadius = 35;
    } else if (lm.id === 'lm_witches_circle') {
      targetY = Math.max(targetY, WATER_LEVEL + 1.05);
      flatRadius = 21;
      blendRadius = 36;
      stoneZones.push({ x: lm.x, z: lm.z, radiusSq: 20 * 20 });
    } else if (lm.id === 'lm_sunken_nave') {
      targetY = clamp(targetY, 1.8, 3.8);
      flatRadius = 24;
      blendRadius = 40;
      stoneZones.push({ x: lm.x, z: lm.z, radiusSq: 26 * 26 });
    } else if (lm.id === 'lm_hanged_chapel') {
      targetY = clamp(targetY, 2.8, 6.2);
      flatRadius = 19;
      blendRadius = 33;
      stoneZones.push({ x: lm.x, z: lm.z, radiusSq: 18 * 18 });
    } else if (lm.id === 'lm_forgotten_king_barrow') {
      targetY = clamp(targetY, 8.2, 12.2);
      flatRadius = 23;
      blendRadius = 38;
      stoneZones.push({ x: lm.x, z: lm.z, radiusSq: 24 * 24 });
    } else if (lm.id === 'lm_world_root') {
      targetY = clamp(targetY, 3.2, 6.8);
      flatRadius = 23;
      blendRadius = 38;
    }

    plateaus.push({
      x: lm.x,
      z: lm.z,
      flatRadius,
      blendRadius,
      targetY,
      strength: 0.96,
    });
  }

  for (const shrine of SHRINES) {
    stoneZones.push({ x: shrine.x, z: shrine.z, radiusSq: 7.5 * 7.5 });
    if (shrine.id === 'shrine_clearing') continue;

    if (shrine.id === 'shrine_citadel') {
      plateaus.push({
        x: shrine.x,
        z: shrine.z,
        flatRadius: 7.5,
        blendRadius: 17,
        targetY: BRIDGE_ELEVATION,
        strength: 1.0,
      });
      continue;
    }

    let targetY = computeBaseBiomeHeight(
      shrine.x,
      shrine.z,
      true,
      biomeData,
      scratchScores,
      scratchWeights,
    );
    if (shrine.biome === 'blackwater_marsh') {
      targetY = Math.max(targetY, WATER_LEVEL + 0.95);
    }

    plateaus.push({
      x: shrine.x,
      z: shrine.z,
      flatRadius: 6.5,
      blendRadius: 14,
      targetY,
      strength: 0.95,
    });
  }

  for (const seal of ELDER_SEALS) {
    stoneZones.push({ x: seal.x, z: seal.z, radiusSq: 8.0 * 8.0 });

    let coveredByPlateau = false;
    for (const p of plateaus) {
      const dx = seal.x - p.x;
      const dz = seal.z - p.z;
      if (dx * dx + dz * dz <= p.flatRadius * p.flatRadius) {
        coveredByPlateau = true;
        break;
      }
    }
    if (!coveredByPlateau) {
      let targetY = computeBaseBiomeHeight(
        seal.x,
        seal.z,
        true,
        biomeData,
        scratchScores,
        scratchWeights,
      );
      if (seal.biome === 'blackwater_marsh') {
        targetY = Math.max(targetY, WATER_LEVEL + 0.95);
      }
      plateaus.push({
        x: seal.x,
        z: seal.z,
        flatRadius: 7.0,
        blendRadius: 15,
        targetY,
        strength: 0.95,
      });
    }
  }

  return { plateaus, stoneZones };
}
