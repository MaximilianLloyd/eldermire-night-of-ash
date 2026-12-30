import * as THREE from 'three';
import { BIOMES, WATER_LEVEL, WORLD_HALF } from '../../config';
import type { BiomeId } from '../../types';
import {
  buildDeadWillowTrunkGeometry,
  buildFernTuftGeometry,
  buildPineCanopyTierGeometry,
  buildPineTrunkGeometry,
  buildWillowDrapeGeometry,
} from './propGeometries';
import type { WorldBuildContext } from './types';

// ---------------------------------------------------------------------------
// 5A. ~1,400 TOWERING GNARLED DARK PINE TREES
// Lifted HSL lightness (0.55-0.72) and bark (0.62-0.80) for moonlight shading
// ---------------------------------------------------------------------------

export function buildPineTrees(ctx: WorldBuildContext): void {
  const { scene, terrain, rng, mats, canPlaceProp, addCircleCollider } = ctx;
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  const PINE_TARGET = 1400;
  interface PineRecord {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    rotY: number;
    tiltX: number;
    tiltZ: number;
    biome: BiomeId;
  }

  const pines: PineRecord[] = [];
  let attempts = 0;
  while (pines.length < PINE_TARGET && attempts < PINE_TARGET * 14) {
    attempts++;
    const x = rng.range(-WORLD_HALF + 8, WORLD_HALF - 8);
    const z = rng.range(-WORLD_HALF + 8, WORLD_HALF - 8);
    if (!canPlaceProp(x, z, 0.15)) continue;
    if (terrain.isWater(x, z)) continue;

    const h = terrain.getHeight(x, z);
    if (h < WATER_LEVEL + 0.65) continue;

    const biome = terrain.getBiome(x, z);
    if (biome === 'obsidian_citadel' && rng.chance(0.88)) continue;
    if (biome === 'blackwater_marsh' && rng.chance(0.74)) continue;
    if (biome === 'briar_hollow' && rng.chance(0.45)) continue;

    const edgeDist = Math.max(Math.abs(x), Math.abs(z));
    const sy = edgeDist > 225 ? rng.range(1.15, 1.85) : rng.range(0.88, 1.68);
    const sx = sy * rng.range(0.82, 1.12);

    pines.push({
      x,
      y: h,
      z,
      sx,
      sy,
      rotY: rng.range(0, Math.PI * 2),
      tiltX: rng.range(-0.075, 0.075),
      tiltZ: rng.range(-0.075, 0.075),
      biome,
    });
  }

  const pineCount = pines.length;
  const pineTrunkInst = new THREE.InstancedMesh(buildPineTrunkGeometry(), mats.bark, pineCount);
  const pineTier1Inst = new THREE.InstancedMesh(
    buildPineCanopyTierGeometry(3.45, 5.2, 3.1, 301, 0x3b4a42, 0x8ea89a),
    mats.pineCanopyLower,
    pineCount
  );
  const pineTier2Inst = new THREE.InstancedMesh(
    buildPineCanopyTierGeometry(2.65, 4.7, 5.9, 302, 0x45584e, 0xa2bfb0),
    mats.pineCanopyMid,
    pineCount
  );
  const pineTier3Inst = new THREE.InstancedMesh(
    buildPineCanopyTierGeometry(1.75, 4.2, 8.6, 303, 0x52695e, 0xbcd8cc),
    mats.pineCanopyTop,
    pineCount
  );

  for (let i = 0; i < pineCount; i++) {
    const p = pines[i]!;
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(p.tiltX, p.rotY, p.tiltZ);
    dummy.scale.set(p.sx, p.sy, p.sx);
    dummy.updateMatrix();

    pineTrunkInst.setMatrixAt(i, dummy.matrix);
    pineTier1Inst.setMatrixAt(i, dummy.matrix);
    pineTier2Inst.setMatrixAt(i, dummy.matrix);
    pineTier3Inst.setMatrixAt(i, dummy.matrix);

    // Lifted bark luminance (0.62-0.80) so dark textures + moonlight never collapse to black
    const barkL = rng.range(0.62, 0.80);
    colorTmp.setRGB(Math.min(1, barkL * 1.1), barkL * 0.94, barkL * 0.84);
    pineTrunkInst.setColorAt(i, colorTmp);

    // Lifted biome-specific nocturnal evergreen canopy HSL lightness (0.55-0.72)
    if (p.biome === 'moonlit_barrows') {
      colorTmp.setHSL(rng.range(0.46, 0.54), rng.range(0.16, 0.28), rng.range(0.58, 0.72));
    } else if (p.biome === 'briar_hollow') {
      colorTmp.setHSL(rng.range(0.68, 0.78), rng.range(0.18, 0.32), rng.range(0.55, 0.68));
    } else if (p.biome === 'blackwater_marsh') {
      colorTmp.setHSL(rng.range(0.42, 0.48), rng.range(0.25, 0.38), rng.range(0.55, 0.66));
    } else {
      colorTmp.setHSL(rng.range(0.36, 0.44), rng.range(0.22, 0.36), rng.range(0.55, 0.72));
    }
    pineTier1Inst.setColorAt(i, colorTmp);
    colorTmp.offsetHSL(0, 0, 0.04);
    pineTier2Inst.setColorAt(i, colorTmp);
    colorTmp.offsetHSL(0.01, -0.02, 0.05);
    pineTier3Inst.setColorAt(i, colorTmp);

    if (p.sx >= 0.82) {
      addCircleCollider(p.x, p.z, 0.52 * p.sx, 'pine');
    }
  }

  for (const inst of [pineTrunkInst, pineTier1Inst, pineTier2Inst, pineTier3Inst]) {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.frustumCulled = false;
    scene.add(inst);
  }
}

// ---------------------------------------------------------------------------
// 5B. ~350 TWISTED DEAD MARSH WILLOWS & ANCIENT BRIAR OAKS
// ---------------------------------------------------------------------------

export function buildDeadWillows(ctx: WorldBuildContext): void {
  const { scene, terrain, rng, mats, canPlaceProp, addCircleCollider } = ctx;
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  const WILLOW_TARGET = 350;
  interface WillowRecord {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    rotY: number;
    tiltX: number;
    tiltZ: number;
    biome: BiomeId;
  }

  const willows: WillowRecord[] = [];
  let attempts = 0;
  while (willows.length < WILLOW_TARGET && attempts < WILLOW_TARGET * 24) {
    attempts++;
    let x: number;
    let z: number;
    const mode = rng.next();
    if (mode < 0.44) {
      x = BIOMES.blackwater_marsh.centerX + rng.range(-105, 105);
      z = BIOMES.blackwater_marsh.centerZ + rng.range(-105, 105);
    } else if (mode < 0.84) {
      x = BIOMES.briar_hollow.centerX + rng.range(-105, 105);
      z = BIOMES.briar_hollow.centerZ + rng.range(-105, 105);
    } else {
      x = rng.range(-WORLD_HALF + 10, WORLD_HALF - 10);
      z = rng.range(-WORLD_HALF + 10, WORLD_HALF - 10);
    }
    if (!canPlaceProp(x, z, 0.16)) continue;

    const h = terrain.getHeight(x, z);
    if (h < WATER_LEVEL - 0.65) continue;

    const biome = terrain.getBiome(x, z);
    if (biome === 'obsidian_citadel' && rng.chance(0.8)) continue;

    const sy = rng.range(0.95, 1.85);
    willows.push({
      x,
      y: h,
      z,
      sx: sy * rng.range(0.88, 1.18),
      sy,
      rotY: rng.range(0, Math.PI * 2),
      tiltX: rng.range(-0.14, 0.14),
      tiltZ: rng.range(-0.14, 0.14),
      biome,
    });
  }

  const willowCount = willows.length;
  const willowTrunkInst = new THREE.InstancedMesh(buildDeadWillowTrunkGeometry(), mats.deadWood, willowCount);
  const willowDrapeInst = new THREE.InstancedMesh(buildWillowDrapeGeometry(), mats.willowDrape, willowCount);

  for (let i = 0; i < willowCount; i++) {
    const w = willows[i]!;
    dummy.position.set(w.x, w.y, w.z);
    dummy.rotation.set(w.tiltX, w.rotY, w.tiltZ);
    dummy.scale.set(w.sx, w.sy, w.sx);
    dummy.updateMatrix();

    willowTrunkInst.setMatrixAt(i, dummy.matrix);
    willowDrapeInst.setMatrixAt(i, dummy.matrix);

    // Lifted dead bark (0.62-0.80) and moonlit moss drapes
    if (w.biome === 'briar_hollow') {
      const wl = rng.range(0.62, 0.78);
      colorTmp.setRGB(wl * 0.96, wl * 0.84, Math.min(1, wl * 1.06));
      willowTrunkInst.setColorAt(i, colorTmp);
      colorTmp.setRGB(rng.range(0.52, 0.66), rng.range(0.42, 0.56), rng.range(0.64, 0.80));
      willowDrapeInst.setColorAt(i, colorTmp);
    } else {
      const wl = rng.range(0.62, 0.80);
      colorTmp.setRGB(wl * 0.9, wl * 0.96, wl * 0.92);
      willowTrunkInst.setColorAt(i, colorTmp);
      colorTmp.setRGB(rng.range(0.48, 0.62), rng.range(0.60, 0.74), rng.range(0.55, 0.68));
      willowDrapeInst.setColorAt(i, colorTmp);
    }

    addCircleCollider(w.x, w.z, 0.62 * w.sx, 'willow');
  }

  for (const inst of [willowTrunkInst, willowDrapeInst]) {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.frustumCulled = false;
    scene.add(inst);
  }
}

// ---------------------------------------------------------------------------
// 5F. ~900 DARK GRASS / FERN TUFTS
// ---------------------------------------------------------------------------

export function buildFernTufts(ctx: WorldBuildContext): void {
  const { scene, terrain, rng, mats, isOnRavineBridgeZone } = ctx;
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  const FERN_TARGET = 900;
  interface FernRecord {
    x: number;
    y: number;
    z: number;
    scale: number;
    rotY: number;
    biome: BiomeId;
  }

  const ferns: FernRecord[] = [];
  let attempts = 0;
  while (ferns.length < FERN_TARGET && attempts < FERN_TARGET * 10) {
    attempts++;
    const x = rng.range(-WORLD_HALF + 8, WORLD_HALF - 8);
    const z = rng.range(-WORLD_HALF + 8, WORLD_HALF - 8);
    if (Math.abs(x) > WORLD_HALF - 8 || Math.abs(z) > WORLD_HALF - 8) continue;
    if (terrain.isOnBridge(x, z) || isOnRavineBridgeZone(x, z)) continue;
    if (terrain.getRoadFactor(x, z) > 0.24) continue;
    if (terrain.isWater(x, z)) continue;

    const h = terrain.getHeight(x, z);
    if (h < WATER_LEVEL + 0.2) continue;

    const biome = terrain.getBiome(x, z);
    if (biome === 'obsidian_citadel' && rng.chance(0.75)) continue;

    ferns.push({
      x,
      y: h - 0.06,
      z,
      scale: rng.range(0.72, 1.55),
      rotY: rng.range(0, Math.PI * 2),
      biome,
    });
  }

  const fernInst = new THREE.InstancedMesh(buildFernTuftGeometry(), mats.fernMat, ferns.length);
  for (let i = 0; i < ferns.length; i++) {
    const f = ferns[i]!;
    dummy.position.set(f.x, f.y, f.z);
    dummy.rotation.set(0, f.rotY, 0);
    dummy.scale.set(f.scale, f.scale * rng.range(0.85, 1.25), f.scale);
    dummy.updateMatrix();
    fernInst.setMatrixAt(i, dummy.matrix);

    if (f.biome === 'briar_hollow') {
      colorTmp.setRGB(rng.range(0.44, 0.58), rng.range(0.38, 0.52), rng.range(0.56, 0.72));
    } else if (f.biome === 'blackwater_marsh') {
      colorTmp.setRGB(rng.range(0.36, 0.50), rng.range(0.56, 0.70), rng.range(0.48, 0.62));
    } else if (f.biome === 'moonlit_barrows') {
      colorTmp.setRGB(rng.range(0.48, 0.62), rng.range(0.56, 0.68), rng.range(0.60, 0.72));
    } else if (f.biome === 'obsidian_citadel') {
      colorTmp.setRGB(rng.range(0.44, 0.56), rng.range(0.34, 0.44), rng.range(0.32, 0.40));
    } else {
      colorTmp.setRGB(rng.range(0.40, 0.54), rng.range(0.56, 0.70), rng.range(0.42, 0.54));
    }
    fernInst.setColorAt(i, colorTmp);
  }
  fernInst.instanceMatrix.needsUpdate = true;
  if (fernInst.instanceColor) fernInst.instanceColor.needsUpdate = true;
  fernInst.frustumCulled = false;
  scene.add(fernInst);
}
