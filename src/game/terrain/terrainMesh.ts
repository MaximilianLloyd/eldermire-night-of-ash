import * as THREE from 'three';
import { WATER_LEVEL, WORLD_SIZE } from '../config';
import { applyPS1Material } from '../postprocess';
import { clamp, fbm2D, lerp, ridged2D, smoothstep } from '../rng';
import type { TextureLibrary } from '../textures';
import {
  BAYER_4X4,
  BIOME_COUNT,
  BIOME_IDS,
  CLIFF_START,
  type BiomeColorData,
} from './types';

export interface TerrainMeshSampler {
  readonly biomeData: readonly BiomeColorData[];
  readonly scratchWeights: Float64Array;
  getMeshHeight(x: number, z: number): number;
  computeWeights(x: number, z: number): number;
  isOnBridge(x: number, z: number): boolean;
  getRoadFactor(x: number, z: number): number;
}

/**
 * Builds the 168x168 terrain mesh with Gouraud-lit MeshLambertMaterial,
 * rich biome/road/marsh/obsidian/dithered vertex colors, tiled dirt texture,
 * and PS1 vertex-snap material enhancement.
 */
export function buildTerrainMesh(
  textures: TextureLibrary,
  sampler: TerrainMeshSampler,
): THREE.Mesh {
  const segments = 168;
  const geom = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position as THREE.BufferAttribute;
  const count = pos.count;

  // 1. Displace every vertex via deterministic heightmap (marsh floor stays sunken under boardwalks)
  for (let i = 0; i < count; i++) {
    const vx = pos.getX(i);
    const vz = pos.getZ(i);
    pos.setY(i, sampler.getMeshHeight(vx, vz));
  }
  pos.needsUpdate = true;

  // 2. Compute smooth vertex normals
  geom.computeVertexNormals();
  const norm = geom.attributes.normal as THREE.BufferAttribute;

  // 3. Paint rich PS1/PS2 linear vertex-color multipliers calibrated for textures.forestDirt
  const colors = new Float32Array(count * 3);
  const rowStride = segments + 1;
  const citadelIdx = BIOME_IDS.indexOf('obsidian_citadel');
  const { biomeData, scratchWeights } = sampler;

  for (let i = 0; i < count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const ny = norm.getY(i);

    // Blend biome base ground tones
    sampler.computeWeights(vx, vz);
    let lr = 0;
    let lg = 0;
    let lb = 0;
    for (let b = 0; b < BIOME_COUNT; b++) {
      const w = scratchWeights[b]!;
      if (w <= 0) continue;
      const bd = biomeData[b]!;
      lr += bd.groundLinR * w;
      lg += bd.groundLinG * w;
      lb += bd.groundLinB * w;
    }

    const onBridge = sampler.isOnBridge(vx, vz);
    const citadelW = citadelIdx >= 0 ? scratchWeights[citadelIdx]! : 0;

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
    const road = sampler.getRoadFactor(vx, vz);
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
