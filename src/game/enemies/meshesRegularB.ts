import * as THREE from 'three';
import type { TextureLibrary } from '../textures';
import type { EnemyRig } from './types';
import { GEO, makeBodyMat, makeTelegraphMat } from './meshShared';

// 5. Restless Wraith — floating hooded cyan-eyed specter
export function buildRestlessWraith(
  rig: EnemyRig,
  textures: TextureLibrary,
): void {
  const shroudMat = makeBodyMat(0x212844, rig, 0x050a18, textures.bannerCloth);
  const voidMat = makeBodyMat(0x05060c, rig);
  const clawMat = makeTelegraphMat(0x7beeff, 0x26a8cc, rig);
  const eyeMat = makeTelegraphMat(0x99ffff, 0x22eeff, rig);

  rig.bodyPivot.position.set(0, 0.9, 0);

  // Sweeping ghostly cloak torso
  const upperRobe = new THREE.Mesh(GEO.cone(0.44, 1.05, 6), shroudMat);
  upperRobe.position.set(0, 0.25, 0);
  rig.bodyPivot.add(upperRobe);

  // Trailing jagged robe tail (replaces legs)
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, -0.2, 0);
  for (let i = -1; i <= 1; i++) {
    const wisp = new THREE.Mesh(GEO.cone(0.16, 0.85, 4), shroudMat);
    wisp.rotation.x = Math.PI;
    wisp.position.set(i * 0.16, -0.42, -Math.abs(i) * 0.06);
    tailPivot.add(wisp);
  }
  rig.bodyPivot.add(tailPivot);
  rig.tailPivot = tailPivot;

  // Floating soul orb in front of chest (flares on cast!)
  const core = new THREE.Mesh(GEO.octa(0.16), eyeMat);
  core.position.set(0, 0.34, 0.38);
  rig.bodyPivot.add(core);
  rig.coreMesh = core;

  // Hollow dark hood + twin piercing cyan eyes
  rig.headPivot.position.set(0, 0.78, 0.05);
  rig.bodyPivot.add(rig.headPivot);
  const cowl = new THREE.Mesh(GEO.cone(0.32, 0.56, 6), shroudMat);
  cowl.position.set(0, 0.16, -0.04);
  cowl.rotation.x = -0.22;
  rig.headPivot.add(cowl);
  const faceVoid = new THREE.Mesh(GEO.box(0.22, 0.26, 0.2), voidMat);
  rig.headPivot.add(faceVoid);

  for (const sx of [-0.065, 0.065]) {
    const eye = new THREE.Mesh(GEO.box(0.05, 0.035, 0.03), eyeMat);
    eye.position.set(sx, 0.02, 0.11);
    rig.headPivot.add(eye);
  }

  // Draped spectral sleeves + glowing claws
  rig.rightArmPivot.position.set(-0.34, 0.55, 0.04);
  rig.leftArmPivot.position.set(0.34, 0.55, 0.04);
  rig.bodyPivot.add(rig.rightArmPivot, rig.leftArmPivot);
  for (const arm of [rig.rightArmPivot, rig.leftArmPivot]) {
    const sleeve = new THREE.Mesh(GEO.cone(0.15, 0.62, 5), shroudMat);
    sleeve.position.set(0, -0.26, 0.06);
    sleeve.rotation.x = 0.25;
    arm.add(sleeve);
    const claw = new THREE.Mesh(GEO.cone(0.08, 0.34, 4), clawMat);
    claw.rotation.x = Math.PI * 0.68;
    claw.position.set(0, -0.52, 0.24);
    arm.add(claw);
  }
}

// 6. Mire Lurker — hunched green-glowing swamp beast
export function buildMireLurker(
  rig: EnemyRig,
  textures: TextureLibrary,
): void {
  const hideMat = makeBodyMat(0x37523a, rig, 0x040b05, textures.marshMud);
  const bellyMat = makeBodyMat(0x475a3f, rig);
  const sporeMat = makeTelegraphMat(0x84ff4d, 0x3ecc18, rig);
  const clawMat = makeTelegraphMat(0x9ea882, 0x264414, rig);

  rig.bodyPivot.position.set(0, 0.72, 0);

  // Hunched bulbous amphibious torso
  const back = new THREE.Mesh(GEO.dodec(0.52), hideMat);
  back.scale.set(1.05, 0.95, 1.25);
  back.position.set(0, 0.32, 0);
  rig.bodyPivot.add(back);

  const belly = new THREE.Mesh(GEO.box(0.54, 0.44, 0.48), bellyMat);
  belly.position.set(0, 0.2, 0.12);
  rig.bodyPivot.add(belly);

  // Glowing toxic spore sacs along hunched back
  const sacCoords: Array<[number, number, number, number]> = [
    [-0.22, 0.68, -0.14, 0.13],
    [0.24, 0.64, -0.18, 0.14],
    [0.0, 0.76, -0.02, 0.15],
    [-0.14, 0.56, -0.38, 0.11],
    [0.18, 0.52, -0.36, 0.1],
  ];
  for (const [x, y, z, r] of sacCoords) {
    const sac = new THREE.Mesh(GEO.dodec(r), sporeMat);
    sac.position.set(x, y, z);
    rig.bodyPivot.add(sac);
  }

  // Wide jawed swamp head with 3 glowing green eyes
  rig.headPivot.position.set(0, 0.44, 0.48);
  rig.bodyPivot.add(rig.headPivot);
  const head = new THREE.Mesh(GEO.box(0.46, 0.28, 0.36), hideMat);
  rig.headPivot.add(head);
  const jaw = new THREE.Mesh(GEO.box(0.42, 0.12, 0.32), bellyMat);
  jaw.position.set(0, -0.16, 0.04);
  rig.headPivot.add(jaw);

  const eyeOffsets: Array<[number, number, number]> = [
    [-0.12, 0.05, 0.19],
    [0.12, 0.05, 0.19],
    [0.0, 0.11, 0.18],
  ];
  for (const [ex, ey, ez] of eyeOffsets) {
    const eye = new THREE.Mesh(GEO.box(0.06, 0.045, 0.04), sporeMat);
    eye.position.set(ex, ey, ez);
    rig.headPivot.add(eye);
  }

  // Overly long muscular claw arms
  rig.rightArmPivot.position.set(-0.48, 0.44, 0.16);
  rig.leftArmPivot.position.set(0.48, 0.44, 0.16);
  rig.bodyPivot.add(rig.rightArmPivot, rig.leftArmPivot);
  for (const arm of [rig.rightArmPivot, rig.leftArmPivot]) {
    const limb = new THREE.Mesh(GEO.box(0.18, 0.78, 0.18), hideMat);
    limb.position.set(0, -0.36, 0.06);
    arm.add(limb);
    for (const cx of [-0.06, 0, 0.06]) {
      const claw = new THREE.Mesh(GEO.cone(0.032, 0.24, 4), clawMat);
      claw.rotation.x = Math.PI * 0.78;
      claw.position.set(cx, -0.78, 0.18);
      arm.add(claw);
    }
  }

  // Crouched hind legs
  rig.rightLegPivot.position.set(-0.24, 0.7, -0.06);
  rig.leftLegPivot.position.set(0.24, 0.7, -0.06);
  rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
  for (const lp of [rig.rightLegPivot, rig.leftLegPivot]) {
    const leg = new THREE.Mesh(GEO.box(0.2, 0.7, 0.22), hideMat);
    leg.position.set(0, -0.35, 0);
    lp.add(leg);
  }
}

// 7. Drowned Knight — towering rusted plate knight with heavy greatsword
export function buildDrownedKnight(
  rig: EnemyRig,
  textures: TextureLibrary,
): void {
  const plateMat = makeBodyMat(0x3c4a4c, rig, 0x000000, textures.cursedPlate);
  const rustMat = makeBodyMat(0x5e4a40, rig, 0x000000, textures.rustedIron);
  const kelpMat = makeBodyMat(0x22382b, rig);
  const eyeMat = makeTelegraphMat(0x66ffbe, 0x22cc88, rig);
  const swordMat = makeTelegraphMat(0x768082, 0x1c2826, rig);

  rig.bodyPivot.position.set(0, 1.0, 0);
  rig.unblockableHalo.position.set(0, 1.4, 0.2);

  // Massive corroded breastplate + hanging waterlogged kelp cloak
  const chest = new THREE.Mesh(GEO.box(0.68, 0.78, 0.44), plateMat);
  chest.position.set(0, 0.34, 0);
  rig.bodyPivot.add(chest);
  const kelpCape = new THREE.Mesh(GEO.box(0.56, 0.92, 0.12), kelpMat);
  kelpCape.position.set(0, 0.12, -0.26);
  kelpCape.rotation.x = 0.12;
  rig.bodyPivot.add(kelpCape);

  // Greathelm with glowing sea-green slit visor
  rig.headPivot.position.set(0, 0.84, 0.02);
  rig.bodyPivot.add(rig.headPivot);
  const helm = new THREE.Mesh(GEO.cyl(0.2, 0.22, 0.34, 6), plateMat);
  rig.headPivot.add(helm);
  const visor = new THREE.Mesh(GEO.box(0.22, 0.045, 0.06), eyeMat);
  visor.position.set(0, 0.02, 0.19);
  rig.headPivot.add(visor);

  // Huge spiked pauldrons & gauntleted arms
  rig.rightArmPivot.position.set(-0.46, 0.62, 0);
  rig.leftArmPivot.position.set(0.46, 0.62, 0);
  rig.bodyPivot.add(rig.rightArmPivot, rig.leftArmPivot);

  for (const [arm, sign] of [
    [rig.rightArmPivot, -1],
    [rig.leftArmPivot, 1],
  ] as const) {
    const pauldron = new THREE.Mesh(GEO.dodec(0.23), rustMat);
    arm.add(pauldron);
    const spike = new THREE.Mesh(GEO.cone(0.05, 0.22, 4), rustMat);
    spike.position.set(sign * 0.16, 0.18, 0);
    spike.rotation.z = -sign * 0.6;
    arm.add(spike);
    const limb = new THREE.Mesh(GEO.box(0.2, 0.68, 0.2), plateMat);
    limb.position.set(0, -0.36, 0);
    arm.add(limb);
  }

  // Heavy rusted greatsword
  const gs = new THREE.Group();
  gs.position.set(0, -0.66, 0.1);
  gs.rotation.x = Math.PI * 0.46;
  const hilt = new THREE.Mesh(GEO.cyl(0.04, 0.04, 0.42, 5), rustMat);
  gs.add(hilt);
  const cross = new THREE.Mesh(GEO.box(0.48, 0.07, 0.09), rustMat);
  cross.position.set(0, 0.22, 0);
  gs.add(cross);
  const blade = new THREE.Mesh(GEO.box(0.16, 1.55, 0.04), swordMat);
  blade.position.set(0, 1.02, 0);
  gs.add(blade);
  rig.rightArmPivot.add(gs);

  // Armored pillar legs
  rig.rightLegPivot.position.set(-0.2, 0.98, 0);
  rig.leftLegPivot.position.set(0.2, 0.98, 0);
  rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
  for (const lp of [rig.rightLegPivot, rig.leftLegPivot]) {
    const leg = new THREE.Mesh(GEO.box(0.24, 0.96, 0.24), plateMat);
    leg.position.set(0, -0.48, 0);
    lp.add(leg);
  }
}

// 8. Thorn Golem — colossal mossy root-and-stone giant
export function buildThornGolem(
  rig: EnemyRig,
  textures: TextureLibrary,
): void {
  const stoneMat = makeBodyMat(0x5a6266, rig, 0x050508, textures.mossStone);
  const mossMat = makeBodyMat(0x324f35, rig, 0x000000, textures.mossStone);
  const rootMat = makeBodyMat(0x3c2845, rig, 0x000000, textures.deadBark);
  const coreMat = makeTelegraphMat(0xd488ff, 0x9938ff, rig);

  rig.bodyPivot.position.set(0, 0.96, 0);
  rig.unblockableHalo.position.set(0, 1.35, 0.2);

  // Hulking fractured stone monolith torso
  const torso = new THREE.Mesh(GEO.dodec(0.68), stoneMat);
  torso.scale.set(1.15, 1.15, 0.9);
  torso.position.set(0, 0.45, 0);
  rig.bodyPivot.add(torso);

  const mossCap = new THREE.Mesh(GEO.box(0.84, 0.26, 0.62), mossMat);
  mossCap.position.set(0, 0.95, -0.05);
  rig.bodyPivot.add(mossCap);

  // Glowing violet runic heart core recessed in chest
  const core = new THREE.Mesh(GEO.octa(0.22), coreMat);
  core.position.set(0, 0.48, 0.48);
  rig.bodyPivot.add(core);
  rig.coreMesh = core;

  // Small craggy stone head with twin glowing violet eyes & briar horns
  rig.headPivot.position.set(0, 1.06, 0.14);
  rig.bodyPivot.add(rig.headPivot);
  const head = new THREE.Mesh(GEO.dodec(0.26), stoneMat);
  rig.headPivot.add(head);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(GEO.box(0.06, 0.04, 0.04), coreMat);
    eye.position.set(sx * 0.09, 0.02, 0.22);
    rig.headPivot.add(eye);

    const branch = new THREE.Mesh(GEO.cone(0.07, 0.52, 4), rootMat);
    branch.position.set(sx * 0.56, -0.06, -0.14);
    branch.rotation.z = -sx * 0.55;
    rig.headPivot.add(branch);
  }

  // Colossal boulder fists bound in thorny roots
  rig.rightArmPivot.position.set(-0.74, 0.7, 0.04);
  rig.leftArmPivot.position.set(0.74, 0.7, 0.04);
  rig.bodyPivot.add(rig.rightArmPivot, rig.leftArmPivot);
  for (const arm of [rig.rightArmPivot, rig.leftArmPivot]) {
    const upper = new THREE.Mesh(GEO.cyl(0.18, 0.2, 0.55, 5), rootMat);
    upper.position.set(0, -0.26, 0);
    arm.add(upper);
    const fist = new THREE.Mesh(GEO.dodec(0.32), stoneMat);
    fist.position.set(0, -0.74, 0.06);
    arm.add(fist);
    const glow = new THREE.Mesh(GEO.octa(0.11), coreMat);
    glow.position.set(0, -0.76, 0.3);
    arm.add(glow);
  }

  // Heavy stone pillar legs
  rig.rightLegPivot.position.set(-0.34, 0.94, 0);
  rig.leftLegPivot.position.set(0.34, 0.94, 0);
  rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
  for (const lp of [rig.rightLegPivot, rig.leftLegPivot]) {
    const leg = new THREE.Mesh(GEO.box(0.34, 0.94, 0.36), stoneMat);
    leg.position.set(0, -0.47, 0);
    lp.add(leg);
  }
}
