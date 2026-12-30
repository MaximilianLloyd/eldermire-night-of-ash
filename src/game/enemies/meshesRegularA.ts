import * as THREE from 'three';
import type { TextureLibrary } from '../textures';
import type { EnemyRig } from './types';
import { GEO, makeBodyMat, makeTelegraphMat } from './meshShared';

// 1. Hollow Woodsman — shambling tattered axe-wielder
export function buildHollowWoodsman(
  rig: EnemyRig,
  textures: TextureLibrary,
): void {
  const ragMat = makeBodyMat(0x52493f, rig, 0x050403, textures.pineBark);
  const cloakMat = makeBodyMat(0x2d2824, rig, 0x000000, textures.bannerCloth);
  const skinMat = makeBodyMat(0x706c62, rig);
  const woodMat = makeBodyMat(0x593d27, rig, 0x000000, textures.woodPlank);
  const eyeMat = makeTelegraphMat(0xffd066, 0xc88822, rig);
  const bladeMat = makeTelegraphMat(0x88817a, 0x241410, rig);

  rig.bodyPivot.position.set(0, 0.92, 0);

  // Hunched torso & tattered shawl
  const torso = new THREE.Mesh(GEO.box(0.56, 0.68, 0.34), ragMat);
  torso.position.set(0, 0.25, 0.04);
  torso.rotation.x = 0.16;
  rig.bodyPivot.add(torso);

  const cloak = new THREE.Mesh(GEO.cone(0.42, 0.56, 6), cloakMat);
  cloak.position.set(0, 0.38, -0.02);
  rig.bodyPivot.add(cloak);

  // Head + pointed burlap hood + dim amber eyes
  rig.headPivot.position.set(0, 0.66, 0.1);
  rig.bodyPivot.add(rig.headPivot);

  const face = new THREE.Mesh(GEO.box(0.26, 0.28, 0.24), skinMat);
  rig.headPivot.add(face);
  const hood = new THREE.Mesh(GEO.cone(0.26, 0.38, 5), cloakMat);
  hood.position.set(0, 0.14, -0.05);
  hood.rotation.x = -0.25;
  rig.headPivot.add(hood);

  for (const sx of [-0.06, 0.06]) {
    const eye = new THREE.Mesh(GEO.box(0.045, 0.025, 0.03), eyeMat);
    eye.position.set(sx, 0.02, 0.125);
    rig.headPivot.add(eye);
  }

  // Arms
  rig.rightArmPivot.position.set(-0.34, 0.5, 0.05);
  rig.bodyPivot.add(rig.rightArmPivot);
  const rArm = new THREE.Mesh(GEO.box(0.14, 0.62, 0.14), ragMat);
  rArm.position.set(0, -0.26, 0);
  rig.rightArmPivot.add(rArm);

  // Woodcutter's rusted axe
  const axe = new THREE.Group();
  axe.position.set(0, -0.54, 0.12);
  axe.rotation.x = Math.PI * 0.45;
  const haft = new THREE.Mesh(GEO.cyl(0.035, 0.04, 1.15, 5), woodMat);
  haft.position.set(0, 0.35, 0);
  axe.add(haft);
  const axeHead = new THREE.Mesh(GEO.box(0.06, 0.34, 0.38), bladeMat);
  axeHead.position.set(0, 0.82, 0.15);
  axe.add(axeHead);
  rig.rightArmPivot.add(axe);

  rig.leftArmPivot.position.set(0.34, 0.5, 0.05);
  rig.bodyPivot.add(rig.leftArmPivot);
  const lArm = new THREE.Mesh(GEO.box(0.14, 0.58, 0.14), ragMat);
  lArm.position.set(0, -0.24, 0);
  rig.leftArmPivot.add(lArm);

  // Legs
  rig.rightLegPivot.position.set(-0.16, 0.88, 0);
  rig.leftLegPivot.position.set(0.16, 0.88, 0);
  rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
  const legGeo = GEO.box(0.16, 0.86, 0.16);
  const rLeg = new THREE.Mesh(legGeo, cloakMat);
  rLeg.position.set(0, -0.43, 0);
  rig.rightLegPivot.add(rLeg);
  const lLeg = new THREE.Mesh(legGeo, cloakMat);
  lLeg.position.set(0, -0.43, 0);
  rig.leftLegPivot.add(lLeg);
}

// 2. Blighted Hound — four-legged dark hound with glowing yellow eyes
export function buildBlightedHound(rig: EnemyRig): void {
  const furMat = makeBodyMat(0x241f1e, rig);
  const ridgeMat = makeBodyMat(0x52483e, rig);
  const eyeMat = makeTelegraphMat(0xffee44, 0xffd010, rig);
  const fangMat = makeTelegraphMat(0xd6ccb8, 0x332010, rig);

  rig.bodyPivot.position.set(0, 0.64, 0);
  rig.unblockableHalo.position.set(0, 1.15, 0.55);

  // Gaunt arched quadruped trunk
  const chest = new THREE.Mesh(GEO.box(0.42, 0.38, 0.64), furMat);
  chest.position.set(0, 0.04, 0.22);
  rig.bodyPivot.add(chest);

  const flank = new THREE.Mesh(GEO.box(0.32, 0.3, 0.58), furMat);
  flank.position.set(0, 0.0, -0.26);
  rig.bodyPivot.add(flank);

  // Jagged dorsal bone ridges
  for (let i = 0; i < 4; i++) {
    const spike = new THREE.Mesh(GEO.cone(0.06, 0.18, 4), ridgeMat);
    spike.position.set(0, 0.26, 0.38 - i * 0.24);
    spike.rotation.x = -0.35;
    rig.bodyPivot.add(spike);
  }

  // Snarling head, muzzle, ears, fangs, yellow eyes
  rig.headPivot.position.set(0, 0.18, 0.62);
  rig.bodyPivot.add(rig.headPivot);

  const cranium = new THREE.Mesh(GEO.box(0.28, 0.24, 0.3), furMat);
  rig.headPivot.add(cranium);
  const muzzle = new THREE.Mesh(GEO.box(0.18, 0.15, 0.34), furMat);
  muzzle.position.set(0, -0.04, 0.25);
  rig.headPivot.add(muzzle);

  for (const sx of [-0.09, 0.09]) {
    const ear = new THREE.Mesh(GEO.cone(0.05, 0.22, 4), furMat);
    ear.position.set(sx, 0.19, -0.02);
    ear.rotation.x = -0.35;
    rig.headPivot.add(ear);

    const eye = new THREE.Mesh(GEO.box(0.055, 0.04, 0.04), eyeMat);
    eye.position.set(sx * 0.85, 0.05, 0.15);
    rig.headPivot.add(eye);

    const fang = new THREE.Mesh(GEO.cone(0.025, 0.1, 4), fangMat);
    fang.position.set(sx * 0.6, -0.14, 0.34);
    fang.rotation.x = Math.PI;
    rig.headPivot.add(fang);
  }

  // Whip tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.1, -0.55);
  const tail = new THREE.Mesh(GEO.cyl(0.02, 0.045, 0.56, 5), furMat);
  tail.rotation.x = -1.1;
  tail.position.set(0, 0.12, -0.22);
  tailPivot.add(tail);
  rig.bodyPivot.add(tailPivot);
  rig.tailPivot = tailPivot;

  // 4 Articulated Legs (front = arms, back = legs)
  const legGeo = GEO.box(0.11, 0.62, 0.12);
  rig.rightArmPivot.position.set(-0.2, 0.0, 0.42);
  rig.leftArmPivot.position.set(0.2, 0.0, 0.42);
  rig.rightLegPivot.position.set(-0.18, 0.0, -0.42);
  rig.leftLegPivot.position.set(0.18, 0.0, -0.42);
  rig.bodyPivot.add(
    rig.rightArmPivot,
    rig.leftArmPivot,
    rig.rightLegPivot,
    rig.leftLegPivot,
  );

  for (const p of [
    rig.rightArmPivot,
    rig.leftArmPivot,
    rig.rightLegPivot,
    rig.leftLegPivot,
  ]) {
    const m = new THREE.Mesh(legGeo, furMat);
    m.position.set(0, -0.31, 0);
    p.add(m);
  }
}

// 3. Skeleton Swordsman — bone warrior with rusted blade & iron shield
export function buildSkeletonSwordsman(
  rig: EnemyRig,
  textures: TextureLibrary,
): void {
  const boneMat = makeBodyMat(0xd4cab4, rig, 0x000000, textures.bone);
  const rustMat = makeBodyMat(0x635550, rig, 0x000000, textures.rustedIron);
  const clothMat = makeBodyMat(0x2c2b30, rig, 0x000000, textures.bannerCloth);
  const eyeMat = makeTelegraphMat(0xbbeeff, 0x55bbff, rig);
  const bladeMat = makeTelegraphMat(0x888480, 0x221818, rig);

  rig.bodyPivot.position.set(0, 0.94, 0);

  // Spine + segmented ribcage + pelvis
  const spine = new THREE.Mesh(GEO.cyl(0.055, 0.055, 0.68, 5), boneMat);
  spine.position.set(0, 0.28, -0.02);
  rig.bodyPivot.add(spine);

  for (let i = 0; i < 3; i++) {
    const rib = new THREE.Mesh(GEO.box(0.42 - i * 0.04, 0.07, 0.24), boneMat);
    rib.position.set(0, 0.5 - i * 0.13, 0.02);
    rig.bodyPivot.add(rib);
  }
  const pelvis = new THREE.Mesh(GEO.box(0.36, 0.14, 0.2), boneMat);
  pelvis.position.set(0, 0.02, 0);
  rig.bodyPivot.add(pelvis);

  const loincloth = new THREE.Mesh(GEO.box(0.28, 0.36, 0.22), clothMat);
  loincloth.position.set(0, -0.14, 0.02);
  rig.bodyPivot.add(loincloth);

  // Skull + ice eyes
  rig.headPivot.position.set(0, 0.72, 0.02);
  rig.bodyPivot.add(rig.headPivot);
  const skull = new THREE.Mesh(GEO.dodec(0.18), boneMat);
  rig.headPivot.add(skull);
  const jaw = new THREE.Mesh(GEO.box(0.16, 0.1, 0.16), boneMat);
  jaw.position.set(0, -0.13, 0.04);
  rig.headPivot.add(jaw);

  for (const sx of [-0.06, 0.06]) {
    const eye = new THREE.Mesh(GEO.box(0.045, 0.035, 0.03), eyeMat);
    eye.position.set(sx, 0.01, 0.155);
    rig.headPivot.add(eye);
  }

  // Right arm + rusted iron broadsword
  rig.rightArmPivot.position.set(-0.3, 0.56, 0);
  rig.bodyPivot.add(rig.rightArmPivot);
  const rPauldron = new THREE.Mesh(GEO.box(0.19, 0.16, 0.2), rustMat);
  rig.rightArmPivot.add(rPauldron);
  const rBone = new THREE.Mesh(GEO.cyl(0.045, 0.04, 0.58, 5), boneMat);
  rBone.position.set(0, -0.3, 0);
  rig.rightArmPivot.add(rBone);

  const sword = new THREE.Group();
  sword.position.set(0, -0.58, 0.08);
  sword.rotation.x = Math.PI * 0.48;
  const hilt = new THREE.Mesh(GEO.cyl(0.03, 0.03, 0.26, 5), rustMat);
  sword.add(hilt);
  const guard = new THREE.Mesh(GEO.box(0.28, 0.05, 0.07), rustMat);
  guard.position.set(0, 0.14, 0);
  sword.add(guard);
  const blade = new THREE.Mesh(GEO.box(0.08, 1.05, 0.025), bladeMat);
  blade.position.set(0, 0.68, 0);
  sword.add(blade);
  rig.rightArmPivot.add(sword);

  // Left arm + battered iron shield
  rig.leftArmPivot.position.set(0.3, 0.56, 0);
  rig.bodyPivot.add(rig.leftArmPivot);
  const lBone = new THREE.Mesh(GEO.cyl(0.045, 0.04, 0.56, 5), boneMat);
  lBone.position.set(0, -0.28, 0);
  rig.leftArmPivot.add(lBone);
  const shield = new THREE.Mesh(GEO.cyl(0.36, 0.32, 0.07, 7), rustMat);
  shield.rotation.z = Math.PI * 0.5;
  shield.position.set(0.14, -0.38, 0.14);
  rig.leftArmPivot.add(shield);

  // Skeletal legs
  rig.rightLegPivot.position.set(-0.14, 0.92, 0);
  rig.leftLegPivot.position.set(0.14, 0.92, 0);
  rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
  const legBone = GEO.cyl(0.05, 0.042, 0.9, 5);
  const rl = new THREE.Mesh(legBone, boneMat);
  rl.position.set(0, -0.45, 0);
  rig.rightLegPivot.add(rl);
  const ll = new THREE.Mesh(legBone, boneMat);
  ll.position.set(0, -0.45, 0);
  rig.leftLegPivot.add(ll);
}

// 4. Skeleton Halberdier — tall armored bone sentinel with long sweeping polearm
export function buildSkeletonHalberdier(
  rig: EnemyRig,
  textures: TextureLibrary,
): void {
  const boneMat = makeBodyMat(0xcbc0a8, rig, 0x000000, textures.bone);
  const armorMat = makeBodyMat(0x4c525c, rig, 0x000000, textures.cursedPlate);
  const tabardMat = makeBodyMat(0x6b282c, rig, 0x000000, textures.crimsonCloth);
  const shaftMat = makeBodyMat(0x4c3626, rig, 0x000000, textures.woodPlank);
  const eyeMat = makeTelegraphMat(0xffc066, 0xe87b22, rig);
  const bladeMat = makeTelegraphMat(0x969aa0, 0x261a14, rig);

  rig.bodyPivot.position.set(0, 1.02, 0);

  // Armored cuirass + burgundy surcoat
  const cuirass = new THREE.Mesh(GEO.box(0.56, 0.72, 0.36), armorMat);
  cuirass.position.set(0, 0.3, 0);
  rig.bodyPivot.add(cuirass);
  const tabard = new THREE.Mesh(GEO.box(0.34, 0.76, 0.39), tabardMat);
  tabard.position.set(0, 0.04, 0);
  rig.bodyPivot.add(tabard);

  // Horned helm over skull
  rig.headPivot.position.set(0, 0.78, 0.02);
  rig.bodyPivot.add(rig.headPivot);
  const skull = new THREE.Mesh(GEO.box(0.24, 0.28, 0.24), boneMat);
  rig.headPivot.add(skull);
  const helm = new THREE.Mesh(GEO.cyl(0.16, 0.2, 0.22, 6), armorMat);
  helm.position.set(0, 0.12, 0);
  rig.headPivot.add(helm);
  for (const sx of [-1, 1]) {
    const horn = new THREE.Mesh(GEO.cone(0.045, 0.26, 4), armorMat);
    horn.position.set(sx * 0.18, 0.24, 0);
    horn.rotation.z = -sx * 0.55;
    rig.headPivot.add(horn);

    const eye = new THREE.Mesh(GEO.box(0.05, 0.032, 0.03), eyeMat);
    eye.position.set(sx * 0.06, 0.0, 0.125);
    rig.headPivot.add(eye);
  }

  // Arms + towering halberd
  rig.rightArmPivot.position.set(-0.37, 0.58, 0);
  rig.bodyPivot.add(rig.rightArmPivot);
  const rPauldron = new THREE.Mesh(GEO.dodec(0.17), armorMat);
  rig.rightArmPivot.add(rPauldron);
  const rArm = new THREE.Mesh(GEO.cyl(0.06, 0.05, 0.64, 5), boneMat);
  rArm.position.set(0, -0.32, 0);
  rig.rightArmPivot.add(rArm);

  const halberd = new THREE.Group();
  halberd.position.set(0, -0.6, 0.12);
  halberd.rotation.x = Math.PI * 0.44;
  const shaft = new THREE.Mesh(GEO.cyl(0.035, 0.038, 2.55, 5), shaftMat);
  shaft.position.set(0, 0.85, 0);
  halberd.add(shaft);
  const axeBlade = new THREE.Mesh(GEO.box(0.05, 0.48, 0.42), bladeMat);
  axeBlade.position.set(0, 1.88, 0.18);
  halberd.add(axeBlade);
  const spearTip = new THREE.Mesh(GEO.cone(0.075, 0.42, 4), bladeMat);
  spearTip.position.set(0, 2.28, 0);
  halberd.add(spearTip);
  rig.rightArmPivot.add(halberd);

  rig.leftArmPivot.position.set(0.37, 0.58, 0);
  rig.bodyPivot.add(rig.leftArmPivot);
  const lPauldron = new THREE.Mesh(GEO.dodec(0.17), armorMat);
  rig.leftArmPivot.add(lPauldron);
  const lArm = new THREE.Mesh(GEO.cyl(0.06, 0.05, 0.64, 5), boneMat);
  lArm.position.set(0, -0.32, 0);
  rig.leftArmPivot.add(lArm);

  // Armored greave legs
  rig.rightLegPivot.position.set(-0.16, 1.0, 0);
  rig.leftLegPivot.position.set(0.16, 1.0, 0);
  rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
  for (const lp of [rig.rightLegPivot, rig.leftLegPivot]) {
    const upper = new THREE.Mesh(GEO.cyl(0.06, 0.05, 0.5, 5), boneMat);
    upper.position.set(0, -0.25, 0);
    lp.add(upper);
    const greave = new THREE.Mesh(GEO.cyl(0.085, 0.07, 0.52, 5), armorMat);
    greave.position.set(0, -0.72, 0);
    lp.add(greave);
  }
}
