import * as THREE from 'three';
import { getPreloadedModel } from '../modelLoader';

// =============================================================================
// KNIGHT RIG SUB-ASSEMBLY BUILDERS (LEGS, GREATHELM, KITE-BUCKLER SHIELD)
// =============================================================================

export function buildBucklerShield(
  plateMat: THREE.MeshLambertMaterial,
  trimMat: THREE.MeshLambertMaterial,
  darkIronMat: THREE.MeshLambertMaterial,
  boneTrimMat: THREE.MeshLambertMaterial
): {
  group: THREE.Group;
  parryRing: THREE.Mesh;
  parryMat: THREE.MeshBasicMaterial;
} {
  const group = new THREE.Group();

  const scultaShield = getPreloadedModel('knight_shield', 0.8);
  if (scultaShield) {
    scultaShield.rotation.y = Math.PI;
    scultaShield.scale.setScalar(0.88);
    group.add(scultaShield);
  } else {
    const upperPlate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 0.05), plateMat);
    upperPlate.position.y = 0.06;
    group.add(upperPlate);

    const lowerTip = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.32, 4), plateMat);
    lowerTip.rotation.x = Math.PI;
    lowerTip.rotation.y = Math.PI / 4;
    lowerTip.scale.set(1.15, 1, 0.2);
    lowerTip.position.y = -0.26;
    group.add(lowerTip);

    const topRim = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.05, 0.065), trimMat);
    topRim.position.y = 0.26;
    group.add(topRim);

    for (const side of [-1, 1] as const) {
      const sideRim = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.42, 0.065), darkIronMat);
      sideRim.position.set(side * 0.21, 0.05, 0);
      group.add(sideRim);
    }

    const boss = new THREE.Mesh(new THREE.OctahedronGeometry(0.072, 0), trimMat);
    boss.scale.set(1, 1, 0.55);
    boss.position.set(0, 0.04, -0.04);
    group.add(boss);

    const crossVert = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.42, 0.018), boneTrimMat);
    crossVert.position.set(0, -0.02, -0.032);
    group.add(crossVert);

    const crossHoriz = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.042, 0.018), boneTrimMat);
    crossHoriz.position.set(0, 0.08, -0.032);
    group.add(crossHoriz);
  }

  const parryMat = new THREE.MeshBasicMaterial({
    color: 0x9ef6ff,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const parryRing = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.34, 10), parryMat);
  parryRing.position.set(0, 0.04, -0.06);
  parryRing.visible = false;
  group.add(parryRing);

  return { group, parryRing, parryMat };
}

export function buildKnightLeg(
  plateMat: THREE.MeshLambertMaterial,
  trimMat: THREE.MeshLambertMaterial,
  darkIronMat: THREE.MeshLambertMaterial
): { hip: THREE.Group; knee: THREE.Group } {
  const hip = new THREE.Group();

  const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.4, 0.18), plateMat);
  thigh.position.y = -0.2;
  hip.add(thigh);

  const kneeCop = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.12, 0.12), trimMat);
  kneeCop.position.set(0, -0.4, -0.055);
  kneeCop.rotation.x = 0.25;
  hip.add(kneeCop);

  const knee = new THREE.Group();
  knee.position.set(0, -0.41, 0);
  hip.add(knee);

  const greave = new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.066, 0.36, 6), plateMat);
  greave.position.y = -0.18;
  knee.add(greave);

  const sabaton = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.09, 0.25), darkIronMat);
  sabaton.position.set(0, -0.38, -0.045);
  knee.add(sabaton);

  return { hip, knee };
}

export function buildGreathelm(
  plateMat: THREE.MeshLambertMaterial,
  trimMat: THREE.MeshLambertMaterial,
  darkIronMat: THREE.MeshLambertMaterial,
  boneTrimMat: THREE.MeshLambertMaterial,
  eyeLeftMat: THREE.MeshBasicMaterial,
  eyeRightMat: THREE.MeshBasicMaterial
): THREE.Group {
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.6, 0);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 0.1, 7), darkIronMat);
  neck.position.y = 0.03;
  headPivot.add(neck);

  const scultaHelm = getPreloadedModel('cursed_knight_helm', 0.8);
  if (scultaHelm) {
    scultaHelm.rotation.y = Math.PI;
    scultaHelm.position.y = 0.04;
    scultaHelm.scale.setScalar(0.95);
    headPivot.add(scultaHelm);
    return headPivot;
  }

  const visorVoidMat = new THREE.MeshBasicMaterial({ color: 0x050608 });

  const helmDome = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.165, 0.27, 7), plateMat);
  helmDome.position.y = 0.18;
  headPivot.add(helmDome);

  const helmTopCap = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.11, 7), plateMat);
  helmTopCap.position.y = 0.36;
  headPivot.add(helmTopCap);

  const visorBeak = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.15, 0.15), plateMat);
  visorBeak.position.set(0, 0.15, -0.11);
  visorBeak.rotation.x = 0.14;
  headPivot.add(visorBeak);

  const browCrest = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.24, 0.22), trimMat);
  browCrest.position.set(0, 0.25, -0.08);
  headPivot.add(browCrest);

  const visorSlit = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.044, 0.04), visorVoidMat);
  visorSlit.position.set(0, 0.175, -0.172);
  headPivot.add(visorSlit);

  const eyeLeft = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.02, 0.02), eyeLeftMat);
  eyeLeft.position.set(-0.052, 0.176, -0.188);
  eyeLeft.rotation.z = -0.12;
  headPivot.add(eyeLeft);

  const eyeRight = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.02, 0.02), eyeRightMat);
  eyeRight.position.set(0.052, 0.176, -0.188);
  eyeRight.rotation.z = 0.12;
  headPivot.add(eyeRight);

  const crownBand = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.162, 0.045, 7), trimMat);
  crownBand.position.y = 0.285;
  headPivot.add(crownBand);

  for (let i = -2; i <= 2; i++) {
    const a = i * 0.48;
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.085, 4), trimMat);
    tooth.position.set(Math.sin(a) * 0.155, 0.34, -Math.cos(a) * 0.155);
    headPivot.add(tooth);
  }

  for (const side of [-1, 1] as const) {
    const hornLower = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.22, 5), darkIronMat);
    hornLower.position.set(side * 0.16, 0.31, -0.02);
    hornLower.rotation.z = -side * 0.85;
    hornLower.rotation.x = -0.35;
    headPivot.add(hornLower);

    const hornTip = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.22, 5), boneTrimMat);
    hornTip.position.set(side * 0.25, 0.42, 0.05);
    hornTip.rotation.z = -side * 0.28;
    hornTip.rotation.x = -0.42;
    headPivot.add(hornTip);
  }

  return headPivot;
}
