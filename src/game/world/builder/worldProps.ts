import * as THREE from 'three';
import { BIOMES, ROAD_SEGMENTS, WATER_LEVEL, WORLD_HALF } from '../../config';
import type { BiomeId } from '../../types';
import { mergeSimpleGeometries } from './materials';
import {
  buildBoulderGeometry,
  buildGravestoneGeometry,
  buildLanternPostGeometry,
  buildMushroomCapGeometry,
  buildMushroomStemGeometry,
} from './propGeometries';
import type { WorldBuildContext } from './types';

// ---------------------------------------------------------------------------
// 5C. ~450 MOSSY BOULDERS & CRAGS (Lifted luminance 0.62-0.80)
// ---------------------------------------------------------------------------

export function buildBoulders(ctx: WorldBuildContext): void {
  const { scene, terrain, rng, mats, canPlaceProp, addCircleCollider } = ctx;
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  const BOULDER_TARGET = 450;
  interface BoulderRecord {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rx: number;
    ry: number;
    rz: number;
    biome: BiomeId;
  }

  const boulders: BoulderRecord[] = [];
  let attempts = 0;
  while (boulders.length < BOULDER_TARGET && attempts < BOULDER_TARGET * 14) {
    attempts++;
    const x = rng.range(-WORLD_HALF + 8, WORLD_HALF - 8);
    const z = rng.range(-WORLD_HALF + 8, WORLD_HALF - 8);
    if (!canPlaceProp(x, z, 0.14)) continue;

    const h = terrain.getHeight(x, z);
    if (h < WATER_LEVEL - 1.1) continue;

    const biome = terrain.getBiome(x, z);
    const base = rng.next() < 0.25 ? rng.range(2.2, 3.8) : rng.range(0.95, 2.2);
    const sx = base * rng.range(0.85, 1.25);
    const sy = base * rng.range(0.62, 1.08);
    const sz = base * rng.range(0.85, 1.25);

    boulders.push({
      x,
      y: h - sy * 0.25,
      z,
      sx,
      sy,
      sz,
      rx: rng.range(0, Math.PI),
      ry: rng.range(0, Math.PI * 2),
      rz: rng.range(0, Math.PI),
      biome,
    });
  }

  const boulderInst = new THREE.InstancedMesh(buildBoulderGeometry(), mats.boulderMat, boulders.length);
  for (let i = 0; i < boulders.length; i++) {
    const b = boulders[i]!;
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(b.rx, b.ry, b.rz);
    dummy.scale.set(b.sx, b.sy, b.sz);
    dummy.updateMatrix();
    boulderInst.setMatrixAt(i, dummy.matrix);

    // Lifted boulder albedo multipliers (0.62-0.80) for clean moonlight form
    if (b.biome === 'obsidian_citadel') {
      const bl = rng.range(0.62, 0.72);
      colorTmp.setRGB(bl * 0.86, bl * 0.76, bl * 0.90);
    } else if (b.biome === 'moonlit_barrows') {
      const bl = rng.range(0.66, 0.80);
      colorTmp.setRGB(bl * 0.92, bl * 0.96, Math.min(1, bl * 1.08));
    } else {
      const bl = rng.range(0.62, 0.80);
      colorTmp.setRGB(bl * 0.92, bl * 1.0, bl * 0.94);
    }
    boulderInst.setColorAt(i, colorTmp);

    const colRad = Math.max(b.sx, b.sz) * 0.78;
    if (colRad >= 1.05) {
      addCircleCollider(b.x, b.z, colRad, 'boulder');
    }
  }
  boulderInst.instanceMatrix.needsUpdate = true;
  if (boulderInst.instanceColor) boulderInst.instanceColor.needsUpdate = true;
  boulderInst.frustumCulled = false;
  scene.add(boulderInst);
}

// ---------------------------------------------------------------------------
// 5D. ~320 TILTED ANCIENT GRAVESTONES
// ---------------------------------------------------------------------------

export function buildGravestones(ctx: WorldBuildContext): void {
  const { scene, terrain, rng, mats, canPlaceProp, addCircleCollider } = ctx;
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  const GRAVE_TARGET = 320;
  interface GraveRecord {
    x: number;
    y: number;
    z: number;
    scale: number;
    rotY: number;
    tiltX: number;
    tiltZ: number;
  }

  const graves: GraveRecord[] = [];
  let attempts = 0;
  while (graves.length < GRAVE_TARGET && attempts < GRAVE_TARGET * 24) {
    attempts++;
    let x: number;
    let z: number;
    const zone = rng.next();
    if (zone < 0.54) {
      x = BIOMES.moonlit_barrows.centerX + rng.range(-88, 88);
      z = BIOMES.moonlit_barrows.centerZ + rng.range(-88, 88);
    } else if (zone < 0.84) {
      x = -132 + rng.range(-64, 68);
      z = 152 + rng.range(-54, 54);
    } else {
      x = BIOMES.moss_ruins.centerX + rng.range(-72, 72);
      z = BIOMES.moss_ruins.centerZ + rng.range(-72, 72);
    }
    if (!canPlaceProp(x, z, 0.14)) continue;
    if (terrain.isWater(x, z)) continue;

    const h = terrain.getHeight(x, z);
    if (h < WATER_LEVEL + 0.5) continue;

    graves.push({
      x,
      y: h,
      z,
      scale: rng.range(0.75, 1.48),
      rotY: rng.range(0, Math.PI * 2),
      tiltX: rng.range(-0.26, 0.26),
      tiltZ: rng.range(-0.28, 0.28),
    });
  }

  const graveInst = new THREE.InstancedMesh(buildGravestoneGeometry(), mats.gravestoneMat, graves.length);
  for (let i = 0; i < graves.length; i++) {
    const g = graves[i]!;
    dummy.position.set(g.x, g.y - 0.15, g.z);
    dummy.rotation.set(g.tiltX, g.rotY, g.tiltZ);
    dummy.scale.setScalar(g.scale);
    dummy.updateMatrix();
    graveInst.setMatrixAt(i, dummy.matrix);

    const shade = rng.range(0.60, 0.82);
    colorTmp.setRGB(shade * 0.94, shade * 0.98, Math.min(1, shade * 1.05));
    graveInst.setColorAt(i, colorTmp);

    if (g.scale > 1.08) {
      addCircleCollider(g.x, g.z, 0.52 * g.scale, 'gravestone');
    }
  }
  graveInst.instanceMatrix.needsUpdate = true;
  if (graveInst.instanceColor) graveInst.instanceColor.needsUpdate = true;
  graveInst.frustumCulled = false;
  scene.add(graveInst);
}

// ---------------------------------------------------------------------------
// 5E. ~260 BIOLUMINESCENT GIANT & SMALL MUSHROOMS
// ---------------------------------------------------------------------------

export function buildMushrooms(ctx: WorldBuildContext): void {
  const { scene, terrain, rng, mats, canPlaceProp, addCircleCollider } = ctx;
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  const MUSH_TARGET = 260;
  interface MushroomRecord {
    x: number;
    y: number;
    z: number;
    scale: number;
    rotY: number;
    tiltX: number;
    tiltZ: number;
    biome: BiomeId;
  }

  const mushrooms: MushroomRecord[] = [];
  let attempts = 0;
  while (mushrooms.length < MUSH_TARGET && attempts < MUSH_TARGET * 26) {
    attempts++;
    let x: number;
    let z: number;
    const zone = rng.next();
    if (zone < 0.56) {
      x = BIOMES.briar_hollow.centerX + rng.range(-95, 95);
      z = BIOMES.briar_hollow.centerZ + rng.range(-95, 95);
    } else if (zone < 0.9) {
      x = BIOMES.blackwater_marsh.centerX + rng.range(-92, 92);
      z = BIOMES.blackwater_marsh.centerZ + rng.range(-92, 92);
    } else {
      x = BIOMES.moss_ruins.centerX + rng.range(-65, 65);
      z = BIOMES.moss_ruins.centerZ + rng.range(-65, 65);
    }
    if (!canPlaceProp(x, z, 0.18)) continue;

    const h = terrain.getHeight(x, z);
    if (h < WATER_LEVEL - 0.15) continue;

    const biome = terrain.getBiome(x, z);
    const isGiant = rng.next() < 0.24;
    const scale = isGiant ? rng.range(1.75, 3.25) : rng.range(0.45, 1.35);

    mushrooms.push({
      x,
      y: h,
      z,
      scale,
      rotY: rng.range(0, Math.PI * 2),
      tiltX: rng.range(-0.14, 0.14),
      tiltZ: rng.range(-0.14, 0.14),
      biome,
    });
  }

  const mushStemInst = new THREE.InstancedMesh(buildMushroomStemGeometry(), mats.mushroomStem, mushrooms.length);
  const mushCapInst = new THREE.InstancedMesh(buildMushroomCapGeometry(), mats.mushroomCap, mushrooms.length);

  for (let i = 0; i < mushrooms.length; i++) {
    const m = mushrooms[i]!;
    dummy.position.set(m.x, m.y - 0.1, m.z);
    dummy.rotation.set(m.tiltX, m.rotY, m.tiltZ);
    dummy.scale.set(m.scale, m.scale * rng.range(0.88, 1.2), m.scale);
    dummy.updateMatrix();

    mushStemInst.setMatrixAt(i, dummy.matrix);
    mushCapInst.setMatrixAt(i, dummy.matrix);

    if (m.biome === 'blackwater_marsh') {
      colorTmp.setHex(rng.chance(0.55) ? 0x4bffa5 : 0x48e8ff);
    } else if (m.biome === 'briar_hollow') {
      colorTmp.setHex(rng.chance(0.55) ? 0xb86bff : 0x56d8ff);
    } else {
      colorTmp.setHex(0x64f0cc);
    }
    mushCapInst.setColorAt(i, colorTmp);

    if (m.scale >= 1.75) {
      addCircleCollider(m.x, m.z, 0.35 * m.scale, 'giant_mushroom');
    }
  }

  for (const inst of [mushStemInst, mushCapInst]) {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.frustumCulled = false;
    scene.add(inst);
  }
}

// ---------------------------------------------------------------------------
// 5G. ~55 ROADSIDE IRON LANTERN POSTS SPACED ALONG ROAD_SEGMENTS
// ---------------------------------------------------------------------------

export function buildRoadsideLanterns(ctx: WorldBuildContext): void {
  const {
    scene,
    terrain,
    mats,
    lightSources,
    isExcluded,
    isOnRavineBridgeZone,
    addCircleCollider,
  } = ctx;
  const dummy = new THREE.Object3D();

  interface LanternPos {
    x: number;
    y: number;
    z: number;
    rotY: number;
  }

  const lanternPositions: LanternPos[] = [];
  const lanternSpacing = 33;
  const minLanternDistSq = 18 * 18;
  let sideToggle = 1;

  for (const seg of ROAD_SEGMENTS) {
    let distCarry = 14;
    for (let i = 0; i < seg.length - 1; i++) {
      const [ax, az] = seg[i]!;
      const [bx, bz] = seg[i + 1]!;
      const segLen = Math.hypot(bx - ax, bz - az);
      if (segLen < 1) continue;
      const dx = (bx - ax) / segLen;
      const dz = (bz - az) / segLen;
      const nx = -dz;
      const nz = dx;

      let cursor = distCarry;
      while (cursor <= segLen) {
        const rx = ax + dx * cursor;
        const rz = az + dz * cursor;
        const px = rx + nx * sideToggle * 4.35;
        const pz = rz + nz * sideToggle * 4.35;
        sideToggle = -sideToggle;
        cursor += lanternSpacing;

        if (Math.abs(px) > WORLD_HALF - 10 || Math.abs(pz) > WORLD_HALF - 10) continue;
        if (terrain.isOnBridge(px, pz) || isOnRavineBridgeZone(px, pz)) continue;
        if (isExcluded(px, pz)) continue;

        const h = terrain.getHeight(px, pz);
        if (h < WATER_LEVEL - 0.1) continue;

        let tooClose = false;
        for (const existing of lanternPositions) {
          const exDx = px - existing.x;
          const exDz = pz - existing.z;
          if (exDx * exDx + exDz * exDz < minLanternDistSq) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;

        const rotY = Math.atan2(rx - px, rz - pz);
        lanternPositions.push({ x: px, y: h, z: pz, rotY });
      }
      distCarry = cursor - segLen;
    }
  }

  const lanternCount = lanternPositions.length;
  const lanternPostInst = new THREE.InstancedMesh(buildLanternPostGeometry(), mats.iron, lanternCount);
  const lanternCoreGeom = new THREE.BoxGeometry(0.28, 0.44, 0.28);
  lanternCoreGeom.translate(0, 4.12, 0.98);
  const lanternCoreInst = new THREE.InstancedMesh(lanternCoreGeom, mats.lanternGlow, lanternCount);

  const haloA = new THREE.PlaneGeometry(2.35, 2.35);
  const haloB = new THREE.PlaneGeometry(2.35, 2.35);
  haloB.rotateY(Math.PI * 0.5);
  const lanternHaloGeom = mergeSimpleGeometries([haloA, haloB]);
  lanternHaloGeom.translate(0, 4.12, 0.98);
  const lanternHaloInst = new THREE.InstancedMesh(lanternHaloGeom, mats.lanternHalo, lanternCount);

  for (let i = 0; i < lanternCount; i++) {
    const l = lanternPositions[i]!;
    dummy.position.set(l.x, l.y, l.z);
    dummy.rotation.set(0, l.rotY, 0);
    dummy.scale.setScalar(1.0);
    dummy.updateMatrix();

    lanternPostInst.setMatrixAt(i, dummy.matrix);
    lanternCoreInst.setMatrixAt(i, dummy.matrix);
    lanternHaloInst.setMatrixAt(i, dummy.matrix);
    addCircleCollider(l.x, l.z, 0.28, 'lantern_post');

    if (i % 2 === 0) {
      lightSources.push({
        id: `light_road_lantern_${i}`,
        position: new THREE.Vector3(
          l.x + Math.sin(l.rotY) * 0.98,
          l.y + 4.1,
          l.z + Math.cos(l.rotY) * 0.98
        ),
        color: 0xffa43c,
        baseIntensity: 7.5,
        distance: 18,
        flickerAmp: 0.09,
        flickerSpeed: 4.5,
        phase: i * 0.85,
        priority: 0.65,
        active: true,
      });
    }
  }

  for (const inst of [lanternPostInst, lanternCoreInst, lanternHaloInst]) {
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    scene.add(inst);
  }
}
