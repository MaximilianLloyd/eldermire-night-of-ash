import * as THREE from 'three';
import { WATER_LEVEL } from '../../config';
import { LORE_ENTRIES } from '../../items';
import { getPreloadedModel } from '../../modelLoader';
import type { InteractablePoint } from '../../types';
import { MONOLITH_COORDS } from './interactablesData';
import { createBrazierAssembly, makePS1StdMaterial } from './materials';
import type { DynamicLightSource, WorldBuildContext } from './types';

// ---------------------------------------------------------------------------
// 4A. 7 SANCTUARY SHRINES
// ---------------------------------------------------------------------------

export function buildShrines(ctx: WorldBuildContext): void {
  const {
    scene,
    terrain,
    mats,
    shrines,
    interactables,
    lightSources,
    shrineRuntimes,
    addCircleCollider,
  } = ctx;

  for (let i = 0; i < shrines.length; i++) {
    const info = shrines[i]!;
    const y = terrain.getHeight(info.x, info.z);
    const { group, flameGroup, emberMat } = createBrazierAssembly(mats, 1.18, false);
    group.position.set(info.x, y, info.z);

    const dais = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.55, 0.45, 8), mats.mossStone);
    dais.position.y = 0.05;
    group.add(dais);

    if (!info.kindled) {
      flameGroup.scale.setScalar(0.24);
      emberMat.emissiveIntensity = 0.25;
    }

    scene.add(group);
    addCircleCollider(info.x, info.z, 1.15, `shrine_${info.id}`);

    const lightSource: DynamicLightSource = {
      id: `light_${info.id}`,
      position: new THREE.Vector3(info.x, y + 3.2, info.z),
      color: info.kindled ? 0xff8c36 : 0xb87a4a,
      baseIntensity: info.kindled ? 18 : 4.2,
      distance: info.kindled ? 32 : 14,
      flickerAmp: info.kindled ? 0.18 : 0.08,
      flickerSpeed: 6.0,
      phase: i * 1.37,
      priority: info.kindled ? 2.0 : 1.1,
      active: true,
    };
    lightSources.push(lightSource);

    const interactable: InteractablePoint = {
      id: info.id,
      type: 'shrine',
      label: info.name,
      sublabel: info.kindled ? 'Rest at Sanctuary Hearth' : 'Kindle Sanctuary Flame',
      position: new THREE.Vector3(info.x, y, info.z),
      radius: 3.6,
      used: false,
      biome: info.biome,
      payloadId: info.id,
      mesh: group,
    };
    interactables.push(interactable);

    shrineRuntimes.push({
      info,
      interactable,
      flameGroup,
      emberMat,
      lightSource,
      phase: i * 1.37,
    });
  }
}

// ---------------------------------------------------------------------------
// 4B. 3 ELDER SEAL OBELISKS (Cross-Map Sky-Beacons with fog: false, h = 125)
// ---------------------------------------------------------------------------

export function buildElderSeals(ctx: WorldBuildContext): void {
  const {
    scene,
    terrain,
    rng,
    mats,
    elderSeals,
    interactables,
    lightSources,
    sealRuntimes,
    addCircleCollider,
  } = ctx;

  for (let i = 0; i < elderSeals.length; i++) {
    const info = elderSeals[i]!;
    const y = terrain.getHeight(info.x, info.z);
    const root = new THREE.Group();
    root.position.set(info.x, y, info.z);

    // Octagonal runic altar dais
    const daisBot = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 4.1, 0.85, 8), mats.obsidian);
    daisBot.position.y = 0.25;
    root.add(daisBot);
    const daisTop = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.9, 0.75, 8), mats.darkStone);
    daisTop.position.y = 0.95;
    root.add(daisTop);

    // 4 curved obsidian containment prongs around the crystal
    for (let p = 0; p < 4; p++) {
      const pa = (p / 4) * Math.PI * 2 + Math.PI * 0.25;
      const prong = new THREE.Mesh(new THREE.ConeGeometry(0.45, 3.6, 4), mats.obsidian);
      prong.position.set(Math.cos(pa) * 2.15, 2.4, Math.sin(pa) * 2.15);
      prong.rotation.z = Math.cos(pa) * 0.25;
      prong.rotation.x = -Math.sin(pa) * 0.25;
      root.add(prong);
    }

    // Floating Towering Runic Obsidian Crystal Pillar
    const crystalGroup = new THREE.Group();
    const baseCrystalY = 4.6;
    crystalGroup.position.y = baseCrystalY;

    const crystalMat = makePS1StdMaterial({
      color: 0x35143c,
      emissive: 0xb81d66,
      emissiveIntensity: 0.95,
      roughness: 0.28,
      metalness: 0.55,
    });
    const upperCrystal = new THREE.Mesh(new THREE.ConeGeometry(1.15, 3.4, 6), crystalMat);
    upperCrystal.position.y = 1.7;
    crystalGroup.add(upperCrystal);
    const lowerCrystal = new THREE.Mesh(new THREE.ConeGeometry(1.15, 2.4, 6), crystalMat);
    lowerCrystal.rotation.x = Math.PI;
    lowerCrystal.position.y = -1.2;
    crystalGroup.add(lowerCrystal);

    const orbitRingA = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.08, 5, 16), mats.runeViolet);
    orbitRingA.rotation.x = Math.PI * 0.36;
    crystalGroup.add(orbitRingA);

    const orbitRingB = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.06, 5, 16), mats.runeViolet);
    orbitRingB.rotation.x = -Math.PI * 0.32;
    orbitRingB.rotation.y = Math.PI * 0.4;
    crystalGroup.add(orbitRingB);

    root.add(crystalGroup);

    // Towering Cross-Map Gothic Sky-Beacon (height 125, fog: false, 0.24 core + 0.08 outer halo)
    const skyBeam = new THREE.Group();
    skyBeam.position.y = 63.5;

    const coreBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 1.35, 125, 8, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xd92a7d,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      })
    );
    coreBeam.frustumCulled = false;
    skyBeam.add(coreBeam);

    const outerHalo = new THREE.Mesh(
      new THREE.CylinderGeometry(1.85, 3.6, 125, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xb82274,
        transparent: true,
        opacity: 0.08,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      })
    );
    outerHalo.frustumCulled = false;
    skyBeam.add(outerHalo);

    root.add(skyBeam);

    // Pre-built shattered crystal shards (hidden until seal is broken)
    const shardsGroup = new THREE.Group();
    shardsGroup.visible = info.broken;
    for (let s = 0; s < 8; s++) {
      const sa = (s / 8) * Math.PI * 2 + rng.range(-0.2, 0.2);
      const dist = rng.range(1.1, 2.8);
      const shard = new THREE.Mesh(
        new THREE.ConeGeometry(rng.range(0.28, 0.52), rng.range(0.9, 1.8), 4),
        mats.obsidian
      );
      shard.position.set(Math.cos(sa) * dist, 1.15, Math.sin(sa) * dist);
      shard.rotation.set(rng.range(0.6, 1.4), sa, rng.range(-0.6, 0.6));
      shardsGroup.add(shard);
    }
    root.add(shardsGroup);

    if (info.broken) {
      crystalGroup.visible = false;
      skyBeam.visible = false;
    }

    scene.add(root);
    addCircleCollider(info.x, info.z, 2.2, `seal_${info.id}`);

    const lightSource: DynamicLightSource = {
      id: `light_${info.id}`,
      position: new THREE.Vector3(info.x, y + 5.2, info.z),
      color: 0xd92a7d,
      baseIntensity: info.broken ? 2.5 : 22,
      distance: info.broken ? 12 : 36,
      flickerAmp: 0.2,
      flickerSpeed: 2.8,
      phase: i * 2.1,
      priority: info.broken ? 0.4 : 2.1,
      active: true,
    };
    lightSources.push(lightSource);

    const interactable: InteractablePoint = {
      id: info.id,
      type: 'elder_seal',
      label: info.name,
      sublabel: 'Shatter the Elder Seal',
      position: new THREE.Vector3(info.x, y, info.z),
      radius: 4.4,
      used: info.broken,
      biome: info.biome,
      payloadId: info.id,
      rarity: 'epic',
      mesh: root,
    };
    interactables.push(interactable);

    sealRuntimes.push({
      info,
      interactable,
      crystalGroup,
      orbitRingA,
      orbitRingB,
      skyBeam,
      shardsGroup,
      baseCrystalY,
      lightSource,
      phase: i * 2.1,
    });
  }
}

// ---------------------------------------------------------------------------
// 4E. 12 LORE MONOLITHS (matching lore_01..lore_12 in LORE_ENTRIES)
// ---------------------------------------------------------------------------

export function buildMonoliths(ctx: WorldBuildContext): void {
  const { scene, terrain, rng, mats, interactables, addCircleCollider } = ctx;

  for (let i = 0; i < MONOLITH_COORDS.length; i++) {
    const mc = MONOLITH_COORDS[i]!;
    const entry = LORE_ENTRIES[mc.id];
    const loreId = entry ? entry.id : mc.id;
    const y = Math.max(terrain.getHeight(mc.x, mc.z), WATER_LEVEL + 0.25);
    const biome = entry ? entry.region : terrain.getBiome(mc.x, mc.z);

    const mono = new THREE.Group();
    mono.position.set(mc.x, y, mc.z);
    mono.rotation.y = mc.rotY;

    const scultaMono = getPreloadedModel('gothic_monolith', 0.75);
    if (scultaMono) {
      scultaMono.scale.setScalar(1.35);
      mono.add(scultaMono);
    } else {
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.75, 1.35), mats.darkStone);
      base.position.y = 0.15;
      mono.add(base);

      const stele = new THREE.Mesh(new THREE.BoxGeometry(1.12, 3.2, 0.48), mats.mossStone);
      stele.position.y = 1.95;
      stele.rotation.z = rng.range(-0.06, 0.06);
      mono.add(stele);

      const apex = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.95, 4), mats.darkStone);
      apex.rotateY(Math.PI * 0.25);
      apex.scale.set(1.0, 1.0, 0.48);
      apex.position.y = 3.95;
      mono.add(apex);

      const runeFace = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 2.05), mats.runeMoon);
      runeFace.position.set(0, 2.05, 0.26);
      mono.add(runeFace);
      const runeFaceBack = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 2.05), mats.runeMoon);
      runeFaceBack.rotation.y = Math.PI;
      runeFaceBack.position.set(0, 2.05, -0.26);
      mono.add(runeFaceBack);
    }

    scene.add(mono);
    addCircleCollider(mc.x, mc.z, 0.9, `monolith_${loreId}`);

    interactables.push({
      id: `monolith_${loreId}`,
      type: 'monolith',
      label: entry ? entry.title : `Ancient Runestone ${i + 1}`,
      sublabel: 'Read Carved Inscription',
      position: new THREE.Vector3(mc.x, y, mc.z),
      radius: 3.4,
      used: false,
      biome,
      payloadId: loreId,
      mesh: mono,
    });
  }
}
