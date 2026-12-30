import * as THREE from 'three';
import { ROLL_PIVOT_Y } from '../playerAnimations';
import { applyPS1Material } from '../postprocess';
import type { TextureLibrary } from '../textures';
import { buildBucklerShield, buildGreathelm, buildKnightLeg } from './rigParts';
import {
  BASE_LANTERN_DISTANCE,
  BASE_LANTERN_INTENSITY,
  CAPE_CLOTH_COLOR,
  LANTERN_DECAY,
  LANTERN_OFFSET_3P_X,
  LANTERN_OFFSET_3P_Y,
  LANTERN_OFFSET_3P_Z,
  PLATE_BASE_COLOR,
  PLATE_EMISSIVE_COLOR,
  TRIM_BASE_COLOR,
  type KnightRigBundle,
} from './types';

// =============================================================================
// ARTICULATED 3RD-PERSON ANCIENT CURSED KNIGHT RIG BUILDER
// =============================================================================

export interface SharedKnightMaterials {
  plateMat: THREE.MeshLambertMaterial;
  trimMat: THREE.MeshLambertMaterial;
  darkIronMat: THREE.MeshLambertMaterial;
  clothMat: THREE.MeshLambertMaterial;
  boneTrimMat: THREE.MeshLambertMaterial;
  sigilMat: THREE.MeshBasicMaterial;
  eyeLeftMat: THREE.MeshBasicMaterial;
  eyeRightMat: THREE.MeshBasicMaterial;
}

export function buildKnightRig(textures: TextureLibrary): {
  rig: KnightRigBundle;
  materials: SharedKnightMaterials;
} {
  // Brightened cursed plate with subtle cool emissive so silhouette reads crisply in dark fog
  const plateMat = new THREE.MeshLambertMaterial({
    map: textures.cursedPlate,
    color: PLATE_BASE_COLOR,
    emissive: PLATE_EMISSIVE_COLOR,
  });
  applyPS1Material(plateMat);

  const trimMat = new THREE.MeshLambertMaterial({
    map: textures.rustedIron,
    color: TRIM_BASE_COLOR,
  });
  applyPS1Material(trimMat);

  const darkIronMat = new THREE.MeshLambertMaterial({
    map: textures.rustedIron,
    color: 0x3b4048,
  });
  applyPS1Material(darkIronMat);

  // Brightened crimson cape cloth
  const clothMat = new THREE.MeshLambertMaterial({
    map: textures.crimsonCloth,
    color: CAPE_CLOTH_COLOR,
    side: THREE.DoubleSide,
  });
  applyPS1Material(clothMat);

  const boneTrimMat = new THREE.MeshLambertMaterial({
    map: textures.bone,
    color: 0xc8bfa6,
  });
  applyPS1Material(boneTrimMat);

  const eyeLeftMat = new THREE.MeshBasicMaterial({ color: 0x8cf4ff });
  const eyeRightMat = new THREE.MeshBasicMaterial({ color: 0x8cf4ff });
  const sigilMat = new THREE.MeshBasicMaterial({
    color: 0x74d8ff,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
  });

  const root = new THREE.Group();
  root.name = 'CursedKnightRoot';

  const rollPivot = new THREE.Group();
  rollPivot.name = 'KnightRollPivot';
  rollPivot.position.set(0, ROLL_PIVOT_Y, 0);
  root.add(rollPivot);

  const rigOffsetGroup = new THREE.Group();
  rigOffsetGroup.name = 'KnightRigOffset';
  rigOffsetGroup.position.set(0, -ROLL_PIVOT_Y, 0);
  rollPivot.add(rigOffsetGroup);

  const modelRoot = rigOffsetGroup;

  // --- Pelvis / Hips & Tassets ---
  const pelvisGroup = new THREE.Group();
  pelvisGroup.position.set(0, 0.88, 0);
  modelRoot.add(pelvisGroup);

  pelvisGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.28), plateMat));

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.085, 0.32), darkIronMat);
  belt.position.y = 0.04;
  pelvisGroup.add(belt);

  const beltBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.095, 0.04), trimMat);
  beltBuckle.position.set(0, 0.04, -0.165);
  pelvisGroup.add(beltBuckle);

  for (const side of [-1, 1] as const) {
    const tasset = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.26, 0.26), plateMat);
    tasset.position.set(side * 0.23, -0.1, 0);
    tasset.rotation.z = side * 0.18;
    pelvisGroup.add(tasset);

    const tassetRim = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.04, 0.27), trimMat);
    tassetRim.position.set(side * 0.24, -0.21, 0);
    tassetRim.rotation.z = side * 0.18;
    pelvisGroup.add(tassetRim);
  }

  const tabard = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.44), clothMat);
  tabard.position.set(0, -0.22, -0.165);
  tabard.rotation.x = -0.06;
  pelvisGroup.add(tabard);

  // --- Hanging Wrought-Iron Hip Lantern ---
  const lanternPivot = new THREE.Group();
  lanternPivot.position.set(-0.27, 0.01, 0.12);
  pelvisGroup.add(lanternPivot);

  const lanternHook = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.09, 5), darkIronMat);
  lanternHook.position.y = -0.045;
  lanternPivot.add(lanternHook);

  const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.06, 6), darkIronMat);
  lanternCap.position.y = -0.1;
  lanternPivot.add(lanternCap);

  const lanternGlassMat = new THREE.MeshBasicMaterial({
    color: 0xffa844,
    transparent: true,
    opacity: 0.78,
  });
  const lanternGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.046, 0.14, 6),
    lanternGlassMat
  );
  lanternGlass.position.y = -0.19;
  lanternPivot.add(lanternGlass);

  const lanternFlameMat = new THREE.MeshBasicMaterial({ color: 0xffe09a });
  const lanternFlameMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.038, 0), lanternFlameMat);
  lanternFlameMesh.position.y = -0.19;
  lanternPivot.add(lanternFlameMesh);

  const lanternBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.062, 0.072, 0.038, 6),
    darkIronMat
  );
  lanternBase.position.y = -0.27;
  lanternPivot.add(lanternBase);

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.16, 0.014), darkIronMat);
    strut.position.set(Math.cos(a) * 0.056, -0.19, Math.sin(a) * 0.056);
    lanternPivot.add(strut);
  }

  // Upgraded warm lantern PointLight (intensity 9.5, distance 26, decay 1.25, forward-left offset)
  const lanternLight = new THREE.PointLight(
    0xff9f45,
    BASE_LANTERN_INTENSITY,
    BASE_LANTERN_DISTANCE,
    LANTERN_DECAY
  );
  lanternLight.position.set(LANTERN_OFFSET_3P_X, LANTERN_OFFSET_3P_Y, LANTERN_OFFSET_3P_Z);
  root.add(lanternLight);

  // --- Articulated Armored Legs & Greaves ---
  const leftLeg = buildKnightLeg(plateMat, trimMat, darkIronMat);
  leftLeg.hip.position.set(-0.14, 0.84, 0);
  modelRoot.add(leftLeg.hip);

  const rightLeg = buildKnightLeg(plateMat, trimMat, darkIronMat);
  rightLeg.hip.position.set(0.14, 0.84, 0);
  modelRoot.add(rightLeg.hip);

  // --- Torso / Cuirass / Pauldrons / Sigils ---
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.92, 0);
  modelRoot.add(torsoPivot);

  const abdomen = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.22, 0.26), darkIronMat);
  abdomen.position.y = 0.1;
  torsoPivot.add(abdomen);

  const cuirass = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.42, 0.32), plateMat);
  cuirass.position.y = 0.34;
  torsoPivot.add(cuirass);

  const chestRidge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.36, 0.07), plateMat);
  chestRidge.position.set(0, 0.34, -0.16);
  torsoPivot.add(chestRidge);

  const gorget = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.21, 0.11, 7), trimMat);
  gorget.position.set(0, 0.56, 0);
  torsoPivot.add(gorget);

  for (const side of [-1, 1] as const) {
    const chestTrim = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.38, 0.34), trimMat);
    chestTrim.position.set(side * 0.16, 0.35, 0);
    chestTrim.rotation.z = side * 0.18;
    torsoPivot.add(chestTrim);
  }

  const chestSigil = new THREE.Mesh(new THREE.OctahedronGeometry(0.058, 0), sigilMat);
  chestSigil.scale.set(0.8, 1.35, 0.25);
  chestSigil.position.set(0, 0.36, -0.198);
  torsoPivot.add(chestSigil);

  const backSigil = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), sigilMat);
  backSigil.scale.set(0.75, 1.4, 0.22);
  backSigil.position.set(0, 0.36, 0.168);
  torsoPivot.add(backSigil);

  for (const side of [-1, 1] as const) {
    const pauldronGroup = new THREE.Group();
    pauldronGroup.position.set(side * 0.33, 0.47, 0);

    const mainPlate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.28), plateMat);
    mainPlate.rotation.z = -side * 0.28;
    pauldronGroup.add(mainPlate);

    const upperLame = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.24), trimMat);
    upperLame.position.set(side * 0.03, 0.09, 0);
    upperLame.rotation.z = -side * 0.42;
    pauldronGroup.add(upperLame);

    const jaggedSpike = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 4), darkIronMat);
    jaggedSpike.position.set(side * 0.12, 0.14, 0);
    jaggedSpike.rotation.z = -side * 0.62;
    pauldronGroup.add(jaggedSpike);

    torsoPivot.add(pauldronGroup);
  }

  // --- Horned / Crowned Gothic Greathelm ---
  const headPivot = buildGreathelm(
    plateMat,
    trimMat,
    darkIronMat,
    boneTrimMat,
    eyeLeftMat,
    eyeRightMat
  );
  torsoPivot.add(headPivot);

  // --- Tattered Multi-Segment Crimson Cape + Glowing Spectral Back Curse Sigil ---
  const capeSegments: THREE.Group[] = [];
  const capeSpecs = [
    { width: 0.56, height: 0.24, yOffset: 0.49, zOffset: 0.17 },
    { width: 0.54, height: 0.28, yOffset: -0.23, zOffset: 0.01 },
    { width: 0.58, height: 0.3, yOffset: -0.27, zOffset: 0.01 },
    { width: 0.62, height: 0.26, yOffset: -0.29, zOffset: 0.01 },
  ];
  let capeParent: THREE.Object3D = torsoPivot;
  for (let i = 0; i < capeSpecs.length; i++) {
    const spec = capeSpecs[i]!;
    const seg = new THREE.Group();
    seg.position.set(0, spec.yOffset, spec.zOffset);

    const panel = new THREE.Mesh(new THREE.PlaneGeometry(spec.width, spec.height), clothMat);
    panel.position.y = -spec.height * 0.5;
    seg.add(panel);

    // Glowing spectral curse sigil visibly mounted on back of capeSegments[0] (z = 0.02)
    if (i === 0) {
      const capeSigilGroup = new THREE.Group();
      capeSigilGroup.position.set(0, -0.14, 0.02);

      const diamondCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), sigilMat);
      diamondCore.scale.set(0.82, 1.45, 0.18);
      capeSigilGroup.add(diamondCore);

      const spineBar = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.24, 0.012), sigilMat);
      capeSigilGroup.add(spineBar);

      const crossBar = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.024, 0.012), sigilMat);
      crossBar.position.y = 0.025;
      capeSigilGroup.add(crossBar);

      seg.add(capeSigilGroup);
    }

    if (i === capeSpecs.length - 1) {
      const tailOffsets = [-0.22, -0.06, 0.1, 0.23];
      const tailHeights = [0.22, 0.16, 0.25, 0.18];
      for (let t = 0; t < tailOffsets.length; t++) {
        const tail = new THREE.Mesh(new THREE.PlaneGeometry(0.11, tailHeights[t]!), clothMat);
        tail.position.set(tailOffsets[t]!, -spec.height - tailHeights[t]! * 0.46, 0);
        seg.add(tail);
      }
    }

    capeParent.add(seg);
    capeSegments.push(seg);
    capeParent = seg;
  }

  // --- Left Arm + Weathered Iron Kite-Buckler Shield ---
  const leftShoulderPivot = new THREE.Group();
  leftShoulderPivot.position.set(-0.34, 0.45, 0);
  torsoPivot.add(leftShoulderPivot);

  const leftUpperArm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.28, 0.14), plateMat);
  leftUpperArm.position.y = -0.14;
  leftShoulderPivot.add(leftUpperArm);

  const leftElbowPivot = new THREE.Group();
  leftElbowPivot.position.set(0, -0.27, 0);
  leftShoulderPivot.add(leftElbowPivot);

  const leftForearm = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.27, 0.135), darkIronMat);
  leftForearm.position.y = -0.13;
  leftElbowPivot.add(leftForearm);

  const leftCurseBand = new THREE.Mesh(new THREE.BoxGeometry(0.138, 0.04, 0.145), sigilMat);
  leftCurseBand.position.y = -0.18;
  leftElbowPivot.add(leftCurseBand);

  const shieldBuild = buildBucklerShield(plateMat, trimMat, darkIronMat, boneTrimMat);
  shieldBuild.group.position.set(-0.09, -0.16, -0.06);
  shieldBuild.group.rotation.set(0.1, -Math.PI * 0.42, 0.08);
  leftElbowPivot.add(shieldBuild.group);

  // --- Right Arm + Dynamic Weapon Mount + Weapon Buff Glow Aura ---
  const rightShoulderPivot = new THREE.Group();
  rightShoulderPivot.position.set(0.34, 0.45, 0);
  torsoPivot.add(rightShoulderPivot);

  const rightUpperArm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.28, 0.14), plateMat);
  rightUpperArm.position.y = -0.14;
  rightShoulderPivot.add(rightUpperArm);

  const rightElbowPivot = new THREE.Group();
  rightElbowPivot.position.set(0, -0.27, 0);
  rightShoulderPivot.add(rightElbowPivot);

  const rightForearm = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.27, 0.135), darkIronMat);
  rightForearm.position.y = -0.13;
  rightElbowPivot.add(rightForearm);

  const rightCurseBand = new THREE.Mesh(new THREE.BoxGeometry(0.138, 0.04, 0.145), sigilMat);
  rightCurseBand.position.y = -0.18;
  rightElbowPivot.add(rightCurseBand);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0.02, -0.26, -0.06);
  weaponMount.rotation.set(-Math.PI * 0.42, 0, 0);
  rightElbowPivot.add(weaponMount);

  const weaponVisualHolder = new THREE.Group();
  weaponMount.add(weaponVisualHolder);

  const weaponAuraMat = new THREE.MeshBasicMaterial({
    color: 0xff7b2f,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const weaponAuraMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.085, 1.15, 6, 1, true),
    weaponAuraMat
  );
  weaponAuraMesh.position.set(0, 0.68, 0);
  weaponAuraMesh.visible = false;
  weaponMount.add(weaponAuraMesh);

  return {
    rig: {
      root,
      rollPivot,
      rigOffsetGroup,
      modelRoot,
      pelvisGroup,
      torsoPivot,
      headPivot,
      leftHipPivot: leftLeg.hip,
      rightHipPivot: rightLeg.hip,
      leftKneePivot: leftLeg.knee,
      rightKneePivot: rightLeg.knee,
      leftShoulderPivot,
      leftElbowPivot,
      rightShoulderPivot,
      rightElbowPivot,
      shieldGroup: shieldBuild.group,
      weaponMount,
      weaponVisualHolder,
      weaponAuraMesh,
      weaponAuraMat,
      lanternPivot,
      lanternFlameMesh,
      lanternFlameMat,
      lanternLight,
      capeSegments,
      eyeLeftMat,
      eyeRightMat,
      sigilMat,
      parryRingMesh: shieldBuild.parryRing,
      parryRingMat: shieldBuild.parryMat,
      plateMat,
      trimMat,
    },
    materials: {
      plateMat,
      trimMat,
      darkIronMat,
      clothMat,
      boneTrimMat,
      sigilMat,
      eyeLeftMat,
      eyeRightMat,
    },
  };
}
