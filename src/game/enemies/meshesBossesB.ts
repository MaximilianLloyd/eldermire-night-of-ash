import * as THREE from 'three';
import type { TextureLibrary } from '../textures';
import { getPreloadedModel } from '../modelLoader';
import type { ArchetypeConfig, EnemyRig } from './types';
import {
  GEO,
  makeBodyMat,
  makeTelegraphMat,
  tryAttachWeaponMesh,
} from './meshShared';

// Boss 4: Briar-Heart Ancient
export function buildBossBriarAncient(
  rig: EnemyRig,
  config: ArchetypeConfig,
  textures: TextureLibrary,
): void {
  const barkMat = makeBodyMat(0x3c2c3c, rig, 0x06030a, textures.deadBark);
  const mossMat = makeBodyMat(0x324b3a, rig, 0x000000, textures.mossStone);
  const heartMat = makeTelegraphMat(0xea88ff, 0xc03eff, rig);

  rig.bodyPivot.position.set(0, 1.02, 0);
  rig.unblockableHalo.position.set(0, 1.35, 0.2);

  // Split gnarled trunk enclosing a luminous rotating Briar Heart crystal
  const leftTrunk = new THREE.Mesh(GEO.cyl(0.26, 0.34, 1.15, 6), barkMat);
  leftTrunk.position.set(-0.28, 0.45, 0);
  leftTrunk.rotation.z = 0.14;
  rig.bodyPivot.add(leftTrunk);

  const rightTrunk = new THREE.Mesh(GEO.cyl(0.26, 0.34, 1.15, 6), barkMat);
  rightTrunk.position.set(0.28, 0.45, 0);
  rightTrunk.rotation.z = -0.14;
  rig.bodyPivot.add(rightTrunk);

  const shoulders = new THREE.Mesh(GEO.box(1.1, 0.36, 0.56), barkMat);
  shoulders.position.set(0, 0.96, 0);
  rig.bodyPivot.add(shoulders);

  const heart = new THREE.Mesh(GEO.octa(0.28), heartMat);
  heart.position.set(0, 0.5, 0.18);
  rig.bodyPivot.add(heart);
  rig.coreMesh = heart;

  // Towering bough-antler crown with glowing violet fungal caps
  rig.headPivot.position.set(0, 1.16, 0.08);
  rig.bodyPivot.add(rig.headPivot);
  const mask = new THREE.Mesh(GEO.dodec(0.28), barkMat);
  rig.headPivot.add(mask);

  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(GEO.box(0.065, 0.045, 0.04), heartMat);
    eye.position.set(sx * 0.09, 0.04, 0.24);
    rig.headPivot.add(eye);

    const bough = new THREE.Mesh(GEO.cyl(0.04, 0.09, 0.85, 5), barkMat);
    bough.position.set(sx * 0.36, 0.42, -0.05);
    bough.rotation.z = -sx * 0.52;
    rig.headPivot.add(bough);

    const cap = new THREE.Mesh(GEO.cone(0.16, 0.12, 6), heartMat);
    cap.position.set(sx * 0.58, 0.78, -0.05);
    rig.headPivot.add(cap);
  }

  // Arms + colossal Briar-Root Greatclub
  rig.rightArmPivot.position.set(-0.68, 0.84, 0);
  rig.leftArmPivot.position.set(0.68, 0.84, 0);
  rig.bodyPivot.add(rig.rightArmPivot, rig.leftArmPivot);
  for (const arm of [rig.rightArmPivot, rig.leftArmPivot]) {
    const shoulderMoss = new THREE.Mesh(GEO.dodec(0.26), mossMat);
    arm.add(shoulderMoss);
    const limb = new THREE.Mesh(GEO.cyl(0.15, 0.19, 0.86, 5), barkMat);
    limb.position.set(0, -0.44, 0);
    arm.add(limb);
  }

  const wepPivot = new THREE.Group();
  wepPivot.position.set(0, -0.82, 0.14);
  wepPivot.rotation.x = Math.PI * 0.45;
  rig.rightArmPivot.add(wepPivot);
  rig.weaponPivot = wepPivot;

  if (!tryAttachWeaponMesh(config.weaponMeshId, wepPivot, rig, 1.35)) {
    const club = new THREE.Mesh(GEO.cyl(0.22, 0.08, 2.05, 6), barkMat);
    club.position.set(0, 0.85, 0);
    wepPivot.add(club);
    const knot = new THREE.Mesh(GEO.dodec(0.28), heartMat);
    knot.position.set(0, 1.72, 0);
    wepPivot.add(knot);
  }

  // Root-pillar legs
  rig.rightLegPivot.position.set(-0.3, 1.0, 0);
  rig.leftLegPivot.position.set(0.3, 1.0, 0);
  rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
  for (const lp of [rig.rightLegPivot, rig.leftLegPivot]) {
    const leg = new THREE.Mesh(GEO.cyl(0.18, 0.26, 1.0, 6), barkMat);
    leg.position.set(0, -0.5, 0);
    lp.add(leg);
  }

  const light = new THREE.PointLight(0xc055ff, 2.9, 18, 1.6);
  light.position.set(0, 2.0, 0.35);
  rig.root.add(light);
  rig.bossLight = light;
  rig.baseLightIntensity = 2.9;
}

// Boss 5: The Ashen Sovereign (Multi-Phase + Elder Seal Ward Ring!)
export function buildBossAshenSovereign(
  rig: EnemyRig,
  config: ArchetypeConfig,
  textures: TextureLibrary,
): void {
  const obsidianMat = makeBodyMat(
    0x2b242b,
    rig,
    0x0a0405,
    textures.obsidianRune,
  );
  const ashCapeMat = makeBodyMat(
    0x441a1e,
    rig,
    0x090202,
    textures.crimsonCloth,
  );
  const emberMat = makeTelegraphMat(0xff9944, 0xff4c12, rig);
  const wardLambert = makeBodyMat(0xff3822, rig, 0xbb1808);

  rig.bodyPivot.position.set(0, 1.08, 0);
  rig.unblockableHalo.position.set(0, 1.35, 0.2);

  // Towering obsidian plate torso veined with glowing ember cracks
  const chest = new THREE.Mesh(GEO.box(0.76, 0.9, 0.48), obsidianMat);
  chest.position.set(0, 0.42, 0);
  rig.bodyPivot.add(chest);

  const fissure = new THREE.Mesh(GEO.box(0.14, 0.68, 0.5), emberMat);
  fissure.position.set(0, 0.44, 0);
  rig.bodyPivot.add(fissure);
  const crossFissure = new THREE.Mesh(GEO.box(0.56, 0.1, 0.5), emberMat);
  crossFissure.position.set(0, 0.54, 0);
  rig.bodyPivot.add(crossFissure);

  // Scorched imperial ash cape
  const cape = new THREE.Mesh(GEO.box(0.78, 1.5, 0.12), ashCapeMat);
  cape.position.set(0, 0.14, -0.3);
  cape.rotation.x = 0.15;
  rig.bodyPivot.add(cape);

  // Faceless obsidian sovereign helm + towering molten crown + furnace eyes
  rig.headPivot.position.set(0, 1.0, 0.02);
  rig.bodyPivot.add(rig.headPivot);
  const scultaCrownHelm = getPreloadedModel('boss_sovereign_helm', 0.8);
  if (scultaCrownHelm) {
    // Sculta helm ember_eyes face +Z, matching enemy rig forward (+Z)
    scultaCrownHelm.position.set(0, -0.16, 0);
    rig.headPivot.add(scultaCrownHelm);
  } else {
    const helm = new THREE.Mesh(GEO.cyl(0.2, 0.22, 0.36, 6), obsidianMat);
    rig.headPivot.add(helm);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(GEO.cone(0.045, 0.36, 4), obsidianMat);
      spike.position.set(Math.sin(a) * 0.17, 0.32, Math.cos(a) * 0.17);
      rig.headPivot.add(spike);
    }
    const crownEmber = new THREE.Mesh(GEO.torus(0.19, 0.032, 5, 10), emberMat);
    crownEmber.rotation.x = Math.PI * 0.5;
    crownEmber.position.set(0, 0.18, 0);
    rig.headPivot.add(crownEmber);

    for (const sx of [-0.075, 0.075]) {
      const eye = new THREE.Mesh(GEO.box(0.065, 0.038, 0.04), emberMat);
      eye.position.set(sx, 0.03, 0.2);
      rig.headPivot.add(eye);
    }
  }

  // Spiked imperial pauldrons + Ashen Sovereign Greatsword
  rig.rightArmPivot.position.set(-0.52, 0.74, 0);
  rig.leftArmPivot.position.set(0.52, 0.74, 0);
  rig.bodyPivot.add(rig.rightArmPivot, rig.leftArmPivot);
  for (const [arm, sign] of [
    [rig.rightArmPivot, -1],
    [rig.leftArmPivot, 1],
  ] as const) {
    const pauldron = new THREE.Mesh(GEO.dodec(0.26), obsidianMat);
    arm.add(pauldron);
    const ridge = new THREE.Mesh(GEO.cone(0.06, 0.34, 4), emberMat);
    ridge.position.set(sign * 0.16, 0.24, 0);
    ridge.rotation.z = -sign * 0.5;
    arm.add(ridge);
    const limb = new THREE.Mesh(GEO.box(0.22, 0.78, 0.22), obsidianMat);
    limb.position.set(0, -0.38, 0);
    arm.add(limb);
  }

  const wepPivot = new THREE.Group();
  wepPivot.position.set(0, -0.74, 0.14);
  wepPivot.rotation.x = Math.PI * 0.46;
  rig.rightArmPivot.add(wepPivot);
  rig.weaponPivot = wepPivot;

  if (!tryAttachWeaponMesh(config.weaponMeshId, wepPivot, rig, 1.4)) {
    const hilt = new THREE.Mesh(GEO.cyl(0.045, 0.045, 0.48, 5), obsidianMat);
    wepPivot.add(hilt);
    const guard = new THREE.Mesh(GEO.box(0.62, 0.09, 0.1), obsidianMat);
    guard.position.set(0, 0.25, 0);
    wepPivot.add(guard);
    const blade = new THREE.Mesh(GEO.box(0.18, 1.9, 0.05), obsidianMat);
    blade.position.set(0, 1.24, 0);
    wepPivot.add(blade);
    const runeCore = new THREE.Mesh(GEO.box(0.06, 1.72, 0.065), emberMat);
    runeCore.position.set(0, 1.22, 0);
    wepPivot.add(runeCore);
  }

  // Armored sovereign legs
  rig.rightLegPivot.position.set(-0.22, 1.06, 0);
  rig.leftLegPivot.position.set(0.22, 1.06, 0);
  rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
  for (const lp of [rig.rightLegPivot, rig.leftLegPivot]) {
    const leg = new THREE.Mesh(GEO.box(0.25, 1.06, 0.26), obsidianMat);
    leg.position.set(0, -0.53, 0);
    lp.add(leg);
  }

  // Elder Seal Ward Visual: 3 orbiting crimson ward shards representing unbroken seals
  const wardRingGroup = new THREE.Group();
  wardRingGroup.position.set(0, 1.35, 0);
  const wardShards: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const shard = new THREE.Mesh(GEO.octa(0.16), wardLambert);
    shard.position.set(Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95);
    wardRingGroup.add(shard);
    wardShards.push(shard);
  }
  rig.root.add(wardRingGroup);
  rig.wardRingGroup = wardRingGroup;
  rig.wardShards = wardShards;

  // Phase 2 Blazing Ember Aura (hidden until < 50% HP!)
  const phase2AuraGroup = new THREE.Group();
  phase2AuraGroup.position.set(0, 1.45, 0);
  phase2AuraGroup.visible = false;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const cinder = new THREE.Mesh(GEO.octa(0.13), emberMat);
    cinder.position.set(
      Math.cos(a) * 1.08,
      i % 2 === 0 ? 0.28 : -0.22,
      Math.sin(a) * 1.08,
    );
    phase2AuraGroup.add(cinder);
  }
  rig.root.add(phase2AuraGroup);
  rig.phase2AuraGroup = phase2AuraGroup;

  const light = new THREE.PointLight(0xff5522, 3.2, 20, 1.5);
  light.position.set(0, 2.0, 0.4);
  rig.root.add(light);
  rig.bossLight = light;
  rig.baseLightIntensity = 3.2;
}
