import * as THREE from 'three';
import type { TextureLibrary } from '../textures';
import type { ArchetypeConfig, EnemyRig } from './types';
import {
  GEO,
  makeBodyMat,
  makeTelegraphMat,
  tryAttachWeaponMesh,
} from './meshShared';

// Boss 1: Vaelor, the Gallows Butcher
export function buildBossGallowsButcher(
  rig: EnemyRig,
  config: ArchetypeConfig,
  textures: TextureLibrary,
): void {
  const hoodMat = makeBodyMat(0x1d191d, rig, 0x000000, textures.bannerCloth);
  const apronMat = makeBodyMat(0x552224, rig, 0x0a0202, textures.crimsonCloth);
  const fleshMat = makeBodyMat(0x61564f, rig);
  const ironMat = makeBodyMat(0x504c50, rig, 0x000000, textures.rustedIron);
  const eyeMat = makeTelegraphMat(0xff6633, 0xff2808, rig);
  const bladeMat = makeTelegraphMat(0x9a8c88, 0x42140c, rig);

  rig.bodyPivot.position.set(0, 1.0, 0);
  rig.unblockableHalo.position.set(0, 1.35, 0.15);

  // Broad executioner torso + blood-stained butcher apron + iron chain harness
  const chest = new THREE.Mesh(GEO.box(0.76, 0.84, 0.46), fleshMat);
  chest.position.set(0, 0.36, 0);
  rig.bodyPivot.add(chest);
  const apron = new THREE.Mesh(GEO.box(0.58, 1.15, 0.49), apronMat);
  apron.position.set(0, 0.04, 0.02);
  rig.bodyPivot.add(apron);

  // Iron gallows cage collar
  const collar = new THREE.Mesh(GEO.torus(0.34, 0.055, 5, 8), ironMat);
  collar.rotation.x = Math.PI * 0.5;
  collar.position.set(0, 0.8, 0);
  rig.bodyPivot.add(collar);

  // Pointed executioner's cowl + furious crimson eyes
  rig.headPivot.position.set(0, 0.9, 0.04);
  rig.bodyPivot.add(rig.headPivot);
  const head = new THREE.Mesh(GEO.box(0.3, 0.34, 0.3), hoodMat);
  rig.headPivot.add(head);
  const peak = new THREE.Mesh(GEO.cone(0.24, 0.52, 5), hoodMat);
  peak.position.set(0, 0.32, -0.06);
  peak.rotation.x = -0.28;
  rig.headPivot.add(peak);

  for (const sx of [-0.08, 0.08]) {
    const eye = new THREE.Mesh(GEO.box(0.065, 0.036, 0.04), eyeMat);
    eye.position.set(sx, 0.02, 0.155);
    rig.headPivot.add(eye);
  }

  // Massive arms + Gallows Greataxe
  rig.rightArmPivot.position.set(-0.5, 0.66, 0);
  rig.leftArmPivot.position.set(0.5, 0.66, 0);
  rig.bodyPivot.add(rig.rightArmPivot, rig.leftArmPivot);

  const rArm = new THREE.Mesh(GEO.box(0.24, 0.74, 0.24), fleshMat);
  rArm.position.set(0, -0.34, 0);
  rig.rightArmPivot.add(rArm);

  const wepPivot = new THREE.Group();
  wepPivot.position.set(0, -0.68, 0.14);
  wepPivot.rotation.x = Math.PI * 0.45;
  rig.rightArmPivot.add(wepPivot);
  rig.weaponPivot = wepPivot;

  if (!tryAttachWeaponMesh(config.weaponMeshId, wepPivot, rig, 1.3)) {
    const haft = new THREE.Mesh(GEO.cyl(0.045, 0.055, 2.05, 5), ironMat);
    haft.position.set(0, 0.7, 0);
    wepPivot.add(haft);
    const axe = new THREE.Mesh(GEO.box(0.08, 0.62, 0.64), bladeMat);
    axe.position.set(0, 1.48, 0.22);
    wepPivot.add(axe);
  }

  // Left arm with heavy iron meat-hook
  const lArm = new THREE.Mesh(GEO.box(0.24, 0.72, 0.24), fleshMat);
  lArm.position.set(0, -0.34, 0);
  rig.leftArmPivot.add(lArm);
  const hook = new THREE.Mesh(GEO.torus(0.16, 0.035, 4, 8), bladeMat);
  hook.position.set(0, -0.78, 0.12);
  rig.leftArmPivot.add(hook);

  // Legs
  rig.rightLegPivot.position.set(-0.22, 0.98, 0);
  rig.leftLegPivot.position.set(0.22, 0.98, 0);
  rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
  for (const lp of [rig.rightLegPivot, rig.leftLegPivot]) {
    const leg = new THREE.Mesh(GEO.box(0.26, 0.98, 0.26), hoodMat);
    leg.position.set(0, -0.49, 0);
    lp.add(leg);
  }

  const light = new THREE.PointLight(0xff4422, 2.4, 15, 1.6);
  light.position.set(0, 1.7, 0.3);
  rig.root.add(light);
  rig.bossLight = light;
  rig.baseLightIntensity = 2.4;
}

// Boss 2: Mire-Lord Gorgath
export function buildBossMireLord(
  rig: EnemyRig,
  config: ArchetypeConfig,
  textures: TextureLibrary,
): void {
  const scaleMat = makeBodyMat(0x334938, rig, 0x040a05, textures.marshMud);
  const cloakMat = makeBodyMat(0x1e3024, rig, 0x000000, textures.bannerCloth);
  const boneMat = makeBodyMat(0xcac2a8, rig, 0x000000, textures.bone);
  const venomMat = makeTelegraphMat(0x70ff44, 0x33dd18, rig);

  rig.bodyPivot.position.set(0, 1.02, 0);
  rig.unblockableHalo.position.set(0, 1.35, 0.2);

  // Towering fen-king trunk + glowing toxic rib-core
  const chest = new THREE.Mesh(GEO.box(0.76, 0.88, 0.48), scaleMat);
  chest.position.set(0, 0.38, 0);
  rig.bodyPivot.add(chest);
  const cloak = new THREE.Mesh(GEO.box(0.68, 1.25, 0.14), cloakMat);
  cloak.position.set(0, 0.15, -0.3);
  cloak.rotation.x = 0.14;
  rig.bodyPivot.add(cloak);

  const core = new THREE.Mesh(GEO.octa(0.2), venomMat);
  core.position.set(0, 0.42, 0.28);
  rig.bodyPivot.add(core);
  rig.coreMesh = core;

  // Antlered skull-stag crown + blazing toxic eyes
  rig.headPivot.position.set(0, 0.94, 0.06);
  rig.bodyPivot.add(rig.headPivot);
  const skull = new THREE.Mesh(GEO.box(0.32, 0.36, 0.34), boneMat);
  rig.headPivot.add(skull);

  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(GEO.box(0.065, 0.04, 0.04), venomMat);
    eye.position.set(sx * 0.09, 0.04, 0.18);
    rig.headPivot.add(eye);

    // Sweeping jagged swamp antlers
    const antler1 = new THREE.Mesh(GEO.cyl(0.035, 0.055, 0.65, 5), boneMat);
    antler1.position.set(sx * 0.26, 0.38, -0.02);
    antler1.rotation.z = -sx * 0.62;
    rig.headPivot.add(antler1);

    const antler2 = new THREE.Mesh(GEO.cyl(0.025, 0.04, 0.46, 4), boneMat);
    antler2.position.set(sx * 0.52, 0.66, 0.02);
    antler2.rotation.z = -sx * 0.22;
    rig.headPivot.add(antler2);
  }

  // Arms + Mire-Lord Glaive
  rig.rightArmPivot.position.set(-0.5, 0.68, 0);
  rig.leftArmPivot.position.set(0.5, 0.68, 0);
  rig.bodyPivot.add(rig.rightArmPivot, rig.leftArmPivot);
  for (const arm of [rig.rightArmPivot, rig.leftArmPivot]) {
    const pauldron = new THREE.Mesh(GEO.dodec(0.24), scaleMat);
    arm.add(pauldron);
    const limb = new THREE.Mesh(GEO.box(0.22, 0.76, 0.22), scaleMat);
    limb.position.set(0, -0.36, 0);
    arm.add(limb);
  }

  const wepPivot = new THREE.Group();
  wepPivot.position.set(0, -0.7, 0.14);
  wepPivot.rotation.x = Math.PI * 0.45;
  rig.rightArmPivot.add(wepPivot);
  rig.weaponPivot = wepPivot;

  if (!tryAttachWeaponMesh(config.weaponMeshId, wepPivot, rig, 1.35)) {
    const pole = new THREE.Mesh(GEO.cyl(0.04, 0.048, 2.65, 5), cloakMat);
    pole.position.set(0, 0.9, 0);
    wepPivot.add(pole);
    const glaive = new THREE.Mesh(GEO.box(0.06, 0.85, 0.34), venomMat);
    glaive.position.set(0, 2.1, 0.1);
    wepPivot.add(glaive);
  }

  // Legs
  rig.rightLegPivot.position.set(-0.22, 1.0, 0);
  rig.leftLegPivot.position.set(0.22, 1.0, 0);
  rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
  for (const lp of [rig.rightLegPivot, rig.leftLegPivot]) {
    const leg = new THREE.Mesh(GEO.box(0.25, 1.0, 0.26), scaleMat);
    leg.position.set(0, -0.5, 0);
    lp.add(leg);
  }

  const light = new THREE.PointLight(0x44ff44, 2.6, 16, 1.6);
  light.position.set(0, 1.8, 0.3);
  rig.root.add(light);
  rig.bossLight = light;
  rig.baseLightIntensity = 2.6;
}

// Boss 3: Ser Aldric, the Barrow King
export function buildBossBarrowKing(
  rig: EnemyRig,
  config: ArchetypeConfig,
  textures: TextureLibrary,
): void {
  const plateMat = makeBodyMat(0x4c5870, rig, 0x050812, textures.cursedPlate);
  const goldMat = makeBodyMat(0xa18d58, rig, 0x000000, textures.rustedIron);
  const capeMat = makeBodyMat(0x242e52, rig, 0x000000, textures.bannerCloth);
  const boneMat = makeBodyMat(0xd6cebc, rig, 0x000000, textures.bone);
  const frostMat = makeTelegraphMat(0x99e6ff, 0x3eb8ff, rig);

  rig.bodyPivot.position.set(0, 1.04, 0);
  rig.unblockableHalo.position.set(0, 1.35, 0.15);

  // Regal fluted royal plate + golden chest trim + billowing midnight cape
  const cuirass = new THREE.Mesh(GEO.box(0.66, 0.84, 0.42), plateMat);
  cuirass.position.set(0, 0.38, 0);
  rig.bodyPivot.add(cuirass);
  const sash = new THREE.Mesh(GEO.box(0.68, 0.16, 0.45), goldMat);
  sash.position.set(0, 0.12, 0);
  rig.bodyPivot.add(sash);
  const cape = new THREE.Mesh(GEO.box(0.68, 1.38, 0.1), capeMat);
  cape.position.set(0, 0.12, -0.27);
  cape.rotation.x = 0.14;
  rig.bodyPivot.add(cape);

  // Royal skeletal head + 5-spired ancient crown + spectral blue eyes
  rig.headPivot.position.set(0, 0.92, 0.02);
  rig.bodyPivot.add(rig.headPivot);
  const skull = new THREE.Mesh(GEO.box(0.26, 0.32, 0.26), boneMat);
  rig.headPivot.add(skull);

  const crownBand = new THREE.Mesh(GEO.cyl(0.18, 0.17, 0.1, 6), goldMat);
  crownBand.position.set(0, 0.17, 0);
  rig.headPivot.add(crownBand);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spire = new THREE.Mesh(GEO.cone(0.035, 0.24, 4), goldMat);
    spire.position.set(Math.sin(a) * 0.15, 0.32, Math.cos(a) * 0.15);
    rig.headPivot.add(spire);
  }
  for (const sx of [-0.07, 0.07]) {
    const eye = new THREE.Mesh(GEO.box(0.055, 0.035, 0.04), frostMat);
    eye.position.set(sx, 0.02, 0.14);
    rig.headPivot.add(eye);
  }

  // Arms + Barrow King Broadsword
  rig.rightArmPivot.position.set(-0.44, 0.68, 0);
  rig.leftArmPivot.position.set(0.44, 0.68, 0);
  rig.bodyPivot.add(rig.rightArmPivot, rig.leftArmPivot);
  for (const arm of [rig.rightArmPivot, rig.leftArmPivot]) {
    const pauldron = new THREE.Mesh(GEO.dodec(0.2), goldMat);
    arm.add(pauldron);
    const limb = new THREE.Mesh(GEO.box(0.18, 0.72, 0.18), plateMat);
    limb.position.set(0, -0.36, 0);
    arm.add(limb);
  }

  const wepPivot = new THREE.Group();
  wepPivot.position.set(0, -0.68, 0.12);
  wepPivot.rotation.x = Math.PI * 0.48;
  rig.rightArmPivot.add(wepPivot);
  rig.weaponPivot = wepPivot;

  if (!tryAttachWeaponMesh(config.weaponMeshId, wepPivot, rig, 1.32)) {
    const hilt = new THREE.Mesh(GEO.cyl(0.038, 0.038, 0.42, 5), goldMat);
    wepPivot.add(hilt);
    const guard = new THREE.Mesh(GEO.box(0.46, 0.06, 0.08), goldMat);
    guard.position.set(0, 0.22, 0);
    wepPivot.add(guard);
    const blade = new THREE.Mesh(GEO.box(0.14, 1.65, 0.04), frostMat);
    blade.position.set(0, 1.08, 0);
    wepPivot.add(blade);
  }

  // Legs
  rig.rightLegPivot.position.set(-0.18, 1.02, 0);
  rig.leftLegPivot.position.set(0.18, 1.02, 0);
  rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
  for (const lp of [rig.rightLegPivot, rig.leftLegPivot]) {
    const leg = new THREE.Mesh(GEO.box(0.22, 1.02, 0.22), plateMat);
    leg.position.set(0, -0.51, 0);
    lp.add(leg);
  }

  const light = new THREE.PointLight(0x66ccff, 2.8, 17, 1.6);
  light.position.set(0, 1.9, 0.35);
  rig.root.add(light);
  rig.bossLight = light;
  rig.baseLightIntensity = 2.8;
}
