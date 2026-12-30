import * as THREE from 'three';
import { ELDER_SEALS, LANDMARKS, SHRINES, WORLD_HALF } from '../../config';
import { SeededRNG } from '../../rng';
import type { TerrainSystem } from '../../terrain';
import type { TextureLibrary } from '../../textures';
import type { ElderSealInfo, InteractablePoint, ShrineInfo } from '../../types';
import { buildDeadWillows, buildFernTufts, buildPineTrees } from './foliageTrees';
import { buildElderSeals, buildMonoliths, buildShrines } from './interactablesBuild';
import {
  CHEST_SPECS,
  LANDMARK_CLEAR_RADII,
  MONOLITH_COORDS,
  WORLD_WEAPON_SPECS,
} from './interactablesData';
import { buildEastLandmarks } from './landmarksEast';
import { buildNorthLandmarks } from './landmarksNorth';
import { buildSouthWestLandmarks } from './landmarksSouthWest';
import { buildWestLandmarks } from './landmarksWest';
import { buildChests, buildWorldWeapons } from './lootBuild';
import { createWorldMaterials } from './materials';
import { buildSkyAndAtmosphere } from './skyLighting';
import type {
  BannerAnim,
  BrazierFlameAnim,
  ChestRuntime,
  DynamicLightSource,
  ExclusionCircle,
  SealRuntime,
  ShrineRuntime,
  SwayPropAnim,
  WorldBuildContext,
  WorldBuildResult,
  WorldWeaponRuntime,
} from './types';
import {
  buildBoulders,
  buildGravestones,
  buildMushrooms,
  buildRoadsideLanterns,
} from './worldProps';

export function buildWorld(
  scene: THREE.Scene,
  terrain: TerrainSystem,
  textures: TextureLibrary
): WorldBuildResult {
  const rng = new SeededRNG(907731);
  const mats = createWorldMaterials(textures);

  const interactables: InteractablePoint[] = [];
  const shrines: ShrineInfo[] = SHRINES.map((s) => ({ ...s }));
  const elderSeals: ElderSealInfo[] = ELDER_SEALS.map((e) => ({ ...e }));

  const lightSources: DynamicLightSource[] = [];
  const shrineRuntimes: ShrineRuntime[] = [];
  const sealRuntimes: SealRuntime[] = [];
  const chestRuntimes: ChestRuntime[] = [];
  const weaponRuntimes: WorldWeaponRuntime[] = [];
  const brazierAnims: BrazierFlameAnim[] = [];
  const swayAnims: SwayPropAnim[] = [];
  const bannerAnims: BannerAnim[] = [];
  const exclusions: ExclusionCircle[] = [];

  let colliderCounter = 0;
  const addCircleCollider = (x: number, z: number, radius: number, tag = 'prop') => {
    if (radius <= 0.1) return;
    terrain.addCollider({
      id: `${tag}_${++colliderCounter}`,
      kind: 'circle',
      x,
      z,
      radius,
    });
  };
  const addBoxCollider = (x: number, z: number, halfW: number, halfD: number, tag = 'wall') => {
    terrain.addCollider({
      id: `${tag}_${++colliderCounter}`,
      kind: 'box',
      x,
      z,
      halfW,
      halfD,
    });
  };
  const addExclusion = (x: number, z: number, radius: number) => {
    exclusions.push({ x, z, rSq: radius * radius });
  };
  const isExcluded = (x: number, z: number): boolean => {
    for (let i = 0; i < exclusions.length; i++) {
      const ex = exclusions[i]!;
      const dx = x - ex.x;
      const dz = z - ex.z;
      if (dx * dx + dz * dz < ex.rSq) return true;
    }
    return false;
  };
  const isOnRavineBridgeZone = (x: number, z: number): boolean =>
    Math.abs(x) < 18 && z < -134 && z > -182;

  const canPlaceProp = (x: number, z: number, roadLimit = 0.16): boolean => {
    if (Math.abs(x) > WORLD_HALF - 7 || Math.abs(z) > WORLD_HALF - 7) return false;
    if (terrain.isOnBridge(x, z) || isOnRavineBridgeZone(x, z)) return false;
    if (terrain.getRoadFactor(x, z) > roadLimit) return false;
    if (isExcluded(x, z)) return false;
    return true;
  };

  const ctx: WorldBuildContext = {
    scene,
    terrain,
    textures,
    rng,
    mats,
    interactables,
    shrines,
    elderSeals,
    lightSources,
    shrineRuntimes,
    sealRuntimes,
    chestRuntimes,
    weaponRuntimes,
    brazierAnims,
    swayAnims,
    bannerAnims,
    addCircleCollider,
    addBoxCollider,
    addExclusion,
    isExcluded,
    isOnRavineBridgeZone,
    canPlaceProp,
  };

  // Register core landmark, shrine, seal, and interactable exclusions
  for (const lm of LANDMARKS) {
    addExclusion(lm.x, lm.z, LANDMARK_CLEAR_RADII[lm.id] ?? lm.radius);
  }
  for (const s of shrines) addExclusion(s.x, s.z, 9.5);
  for (const e of elderSeals) addExclusion(e.x, e.z, 10.5);
  for (const w of WORLD_WEAPON_SPECS) addExclusion(w.x, w.z, 4.2);
  for (const c of CHEST_SPECS) addExclusion(c.x, c.z, 4.2);
  for (const m of MONOLITH_COORDS) addExclusion(m.x, m.z, 4.4);

  // 1. Terrain, Lighting, Skybox, Water, & Motes
  const { waterMesh, skyGroup, updateAtmosphere } = buildSkyAndAtmosphere(ctx);

  // 2. Handcrafted Architectural Landmarks across all 7 regions + Spectral Ward Gate
  const landmarksGroup = new THREE.Group();
  scene.add(landmarksGroup);
  buildSouthWestLandmarks(ctx, landmarksGroup);
  buildWestLandmarks(ctx, landmarksGroup);
  buildEastLandmarks(ctx, landmarksGroup);
  const wardGate = buildNorthLandmarks(ctx, landmarksGroup);

  // 3. Interactive World Objects (Shrines, Elder Seals, Chests, World Weapons, Lore Monoliths)
  buildShrines(ctx);
  buildElderSeals(ctx);
  buildChests(ctx);
  buildWorldWeapons(ctx);
  buildMonoliths(ctx);

  // 4. Instanced Forest & World Props (deterministic order)
  buildPineTrees(ctx);
  buildDeadWillows(ctx);
  buildBoulders(ctx);
  buildGravestones(ctx);
  buildMushrooms(ctx);
  buildFernTufts(ctx);
  buildRoadsideLanterns(ctx);

  // 5. Dynamic PointLight Pool (Strict 8 active PointLights -> Locked 60 FPS)
  const POOL_SIZE = 8;
  const lightPool: THREE.PointLight[] = [];
  for (let i = 0; i < POOL_SIZE; i++) {
    const pl = new THREE.PointLight(0xff9b42, 0, 24, 1.35);
    pl.position.set(0, -100, 0);
    scene.add(pl);
    lightPool.push(pl);
  }
  const bestIndices = new Int32Array(POOL_SIZE);
  const bestScores = new Float32Array(POOL_SIZE);

  // 6. State Mutation Callbacks
  const markShrineKindled = (shrineId: string) => {
    for (const sr of shrineRuntimes) {
      if (sr.info.id === shrineId) {
        sr.info.kindled = true;
        sr.interactable.sublabel = 'Rest at Sanctuary Hearth';
        sr.flameGroup.scale.setScalar(1.0);
        sr.emberMat.emissiveIntensity = 1.35;
        sr.lightSource.color = 0xff8c36;
        sr.lightSource.baseIntensity = 18;
        sr.lightSource.distance = 32;
        sr.lightSource.flickerAmp = 0.18;
        sr.lightSource.priority = 2.0;
        break;
      }
    }
  };

  const markSealBroken = (sealId: string) => {
    for (const sr of sealRuntimes) {
      if (sr.info.id === sealId) {
        sr.info.broken = true;
        sr.interactable.used = true;
        sr.interactable.sublabel = 'Seal Shattered';
        sr.crystalGroup.visible = false;
        sr.skyBeam.visible = false;
        sr.shardsGroup.visible = true;
        sr.lightSource.baseIntensity = 2.5;
        sr.lightSource.distance = 12;
        sr.lightSource.priority = 0.4;
        break;
      }
    }
    wardGate.shatterChain(sealId);
  };

  const markChestOpened = (chestId: string) => {
    for (const cr of chestRuntimes) {
      if (cr.id === chestId || cr.payloadId === chestId) {
        cr.opened = true;
        cr.interactable.used = true;
        cr.interactable.sublabel = 'Opened';
        cr.beacon.visible = false;
        cr.lightSource.active = false;
        break;
      }
    }
  };

  const markWorldWeaponCollected = (id: string) => {
    for (const wr of weaponRuntimes) {
      if (wr.id === id || wr.weaponId === id) {
        wr.collected = true;
        wr.interactable.used = true;
        wr.weaponGroup.visible = false;
        wr.shimmerBeam.visible = false;
        wr.shimmerRing.visible = false;
        wr.lightSource.active = false;
        break;
      }
    }
  };

  // New Game Reset Support: restores every interactable, Ward Gate, and clears ground loot drops
  const resetAllInteractables = (onRemoveLootDrop?: (mesh: THREE.Object3D) => void) => {
    for (const cr of chestRuntimes) {
      cr.opened = false;
      cr.openProgress = 0;
      cr.lidPivot.rotation.x = 0;
      cr.interactable.used = false;
      cr.interactable.sublabel = 'Open Chest';
      cr.beacon.visible = true;
      cr.lightSource.active = true;
    }

    for (const wr of weaponRuntimes) {
      wr.collected = false;
      wr.interactable.used = false;
      wr.weaponGroup.visible = true;
      wr.weaponGroup.position.y = wr.baseY;
      wr.shimmerBeam.visible = true;
      wr.shimmerRing.visible = true;
      wr.lightSource.active = true;
    }

    for (const sr of shrineRuntimes) {
      const isStart = sr.info.id === 'shrine_clearing';
      sr.info.kindled = isStart;
      sr.interactable.used = false;
      sr.interactable.sublabel = isStart ? 'Rest at Sanctuary Hearth' : 'Kindle Sanctuary Flame';
      sr.flameGroup.scale.setScalar(isStart ? 1.0 : 0.24);
      sr.emberMat.emissiveIntensity = isStart ? 1.25 : 0.25;
      sr.lightSource.color = isStart ? 0xff8c36 : 0xb87a4a;
      sr.lightSource.baseIntensity = isStart ? 18 : 4.2;
      sr.lightSource.distance = isStart ? 32 : 14;
      sr.lightSource.flickerAmp = isStart ? 0.18 : 0.08;
      sr.lightSource.priority = isStart ? 2.0 : 1.1;
      sr.lightSource.active = true;
    }

    for (const sr of sealRuntimes) {
      sr.info.broken = false;
      sr.interactable.used = false;
      sr.interactable.sublabel = 'Shatter the Elder Seal';
      sr.crystalGroup.visible = true;
      sr.crystalGroup.position.y = sr.baseCrystalY;
      sr.skyBeam.visible = true;
      sr.shardsGroup.visible = false;
      sr.lightSource.baseIntensity = 22;
      sr.lightSource.distance = 36;
      sr.lightSource.priority = 2.1;
      sr.lightSource.active = true;
    }

    wardGate.reset();

    for (let i = interactables.length - 1; i >= 0; i--) {
      const item = interactables[i]!;
      if (item.type === 'monolith') {
        item.used = false;
        item.sublabel = 'Read Carved Inscription';
      } else if (item.type === 'loot_drop') {
        if (item.mesh) {
          if (onRemoveLootDrop) {
            onRemoveLootDrop(item.mesh);
          } else if (item.mesh.parent) {
            item.mesh.parent.remove(item.mesh);
          } else {
            scene.remove(item.mesh);
          }
        }
        interactables.splice(i, 1);
      }
    }
  };

  // 7. Per-Frame World Update (Zero-Allocation Hot Loop)
  const update = (timeSec: number, dt: number, playerPos: THREE.Vector3) => {
    const clampedDt = Math.min(dt, 0.1);
    const px = playerPos.x;
    const pz = playerPos.z;

    updateAtmosphere(timeSec, clampedDt, playerPos);
    wardGate.update(timeSec, clampedDt);

    // Shrine flames flicker
    for (let i = 0; i < shrineRuntimes.length; i++) {
      const sr = shrineRuntimes[i]!;
      const base = sr.info.kindled ? 1.0 : 0.24;
      const flick =
        1.0 + Math.sin(timeSec * 9.5 + sr.phase) * 0.14 + Math.cos(timeSec * 15.2 + sr.phase) * 0.08;
      sr.flameGroup.scale.set(
        base * (0.94 + flick * 0.06),
        base * flick,
        base * (0.94 + flick * 0.06)
      );
      sr.flameGroup.rotation.y = timeSec * 1.2 + sr.phase;
    }

    // Landmark brazier flames flicker
    for (let i = 0; i < brazierAnims.length; i++) {
      const b = brazierAnims[i]!;
      const flick = 1.0 + Math.sin(timeSec * 8.6 + b.phase) * 0.15;
      b.flameGroup.scale.set(0.95, flick, 0.95);
      b.flameGroup.rotation.y = timeSec * 1.1 + b.phase;
    }

    // Elder Seal floating crystals, counter-rotating runic rings, & subtle sky-beacon spin
    for (let i = 0; i < sealRuntimes.length; i++) {
      const sr = sealRuntimes[i]!;
      if (sr.info.broken) continue;
      sr.crystalGroup.position.y = sr.baseCrystalY + Math.sin(timeSec * 1.45 + sr.phase) * 0.42;
      sr.crystalGroup.rotation.y = timeSec * 0.52 + sr.phase;
      sr.orbitRingA.rotation.z = timeSec * 0.9;
      sr.orbitRingB.rotation.z = -timeSec * 0.72;
      sr.skyBeam.rotation.y = timeSec * 0.18 + sr.phase;
    }

    // World-placed weapon gentle shimmer & ring pulse
    for (let i = 0; i < weaponRuntimes.length; i++) {
      const wr = weaponRuntimes[i]!;
      if (wr.collected) continue;
      const pulse = 0.88 + Math.sin(timeSec * 2.4 + wr.phase) * 0.14;
      wr.shimmerRing.scale.setScalar(pulse);
      wr.shimmerRing.rotation.z = timeSec * 0.65 + wr.phase;
      wr.weaponGroup.position.y = wr.baseY + Math.sin(timeSec * 1.8 + wr.phase) * 0.04;
    }

    // Smoothly hinge opened chest lids
    for (let i = 0; i < chestRuntimes.length; i++) {
      const cr = chestRuntimes[i]!;
      if (cr.opened && cr.openProgress < 1) {
        cr.openProgress = Math.min(1, cr.openProgress + clampedDt * 3.4);
        const eased = 1 - Math.pow(1 - cr.openProgress, 3);
        cr.lidPivot.rotation.x = -eased * Math.PI * 0.62;
      }
    }

    // Swaying gallows gibbet cages & billowing crimson coliseum banners
    for (let i = 0; i < swayAnims.length; i++) {
      const sw = swayAnims[i]!;
      sw.object.rotation.x = Math.sin(timeSec * sw.speed + sw.phase) * sw.ampX;
      sw.object.rotation.z = Math.cos(timeSec * (sw.speed * 0.82) + sw.phase) * sw.ampZ;
    }
    for (let i = 0; i < bannerAnims.length; i++) {
      const bn = bannerAnims[i]!;
      bn.mesh.rotation.x = bn.baseRotX + Math.sin(timeSec * 1.9 + bn.phase) * 0.09;
    }

    // Subtle bioluminescent mushroom pulse
    mats.mushroomCap.emissiveIntensity = 0.72 + Math.sin(timeSec * 1.55) * 0.18;

    // Dynamic PointLight Pool: select closest 8 weighted active light sources to playerPos
    for (let k = 0; k < POOL_SIZE; k++) {
      bestIndices[k] = -1;
      bestScores[k] = Infinity;
    }

    for (let i = 0; i < lightSources.length; i++) {
      const src = lightSources[i]!;
      if (!src.active) continue;
      const dx = src.position.x - px;
      const dz = src.position.z - pz;
      const distSq = dx * dx + dz * dz;
      const maxRange = src.distance + 46;
      if (distSq > maxRange * maxRange) continue;

      const score = distSq / (src.priority * src.priority);
      if (score >= bestScores[POOL_SIZE - 1]!) continue;

      let slot = POOL_SIZE - 1;
      while (slot > 0 && score < bestScores[slot - 1]!) {
        bestScores[slot] = bestScores[slot - 1]!;
        bestIndices[slot] = bestIndices[slot - 1]!;
        slot--;
      }
      bestScores[slot] = score;
      bestIndices[slot] = i;
    }

    for (let k = 0; k < POOL_SIZE; k++) {
      const pl = lightPool[k]!;
      const idx = bestIndices[k]!;
      if (idx === -1) {
        pl.intensity = 0;
        continue;
      }
      const src = lightSources[idx]!;
      const flick =
        1.0 +
        Math.sin(timeSec * src.flickerSpeed + src.phase) * src.flickerAmp +
        Math.cos(timeSec * (src.flickerSpeed * 1.63) + src.phase) * (src.flickerAmp * 0.45);
      pl.position.copy(src.position);
      pl.color.setHex(src.color);
      pl.distance = src.distance;
      pl.intensity = Math.max(0, src.baseIntensity * flick);
    }
  };

  return {
    interactables,
    shrines,
    elderSeals,
    waterMesh,
    skyGroup,
    update,
    markShrineKindled,
    markSealBroken,
    markChestOpened,
    markWorldWeaponCollected,
    resetAllInteractables,
  };
}
