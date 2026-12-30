import * as THREE from 'three';
import type { TerrainSystem } from '../terrain';
import type { PlayerCombatState, WeaponDef } from '../types';
import { buildWeaponMesh } from '../weapons';
import { buildBucklerShield } from './rigParts';
import type { SharedKnightMaterials } from './knightRig';
import {
  BASE_LANTERN_DISTANCE,
  BASE_LANTERN_INTENSITY,
  ELEMENT_COLORS,
  LANTERN_OFFSET_3P_X,
  LANTERN_OFFSET_3P_Y,
  LANTERN_OFFSET_3P_Z,
  PLATE_BASE_COLOR,
  TRIM_BASE_COLOR,
  clamp,
  clearGroupChildren,
  disposeObjectTree,
  lerp,
  smoothstep,
  type ComputedPlayerStats,
  type FirstPersonRigBundle,
  type KnightRigBundle,
} from './types';

// =============================================================================
// FIRST-PERSON VIEWMODEL, WEAPON MESH SWAP, WORLD BOUNDS & LANTERN/VFX UPDATE
// =============================================================================

const PLATE_R = ((PLATE_BASE_COLOR >> 16) & 255) / 255;
const PLATE_G = ((PLATE_BASE_COLOR >> 8) & 255) / 255;
const PLATE_B = (PLATE_BASE_COLOR & 255) / 255;
const TRIM_R = ((TRIM_BASE_COLOR >> 16) & 255) / 255;
const TRIM_G = ((TRIM_BASE_COLOR >> 8) & 255) / 255;
const TRIM_B = (TRIM_BASE_COLOR & 255) / 255;

export function buildFirstPersonRig(mats: SharedKnightMaterials): FirstPersonRigBundle {
  const fpRig = new THREE.Group();
  fpRig.visible = false;

  const fpRightArm = new THREE.Group();
  fpRightArm.position.set(0.36, -0.34, -0.56);
  fpRig.add(fpRightArm);

  const fpRightGauntlet = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.34), mats.darkIronMat);
  fpRightGauntlet.position.set(0.03, -0.05, 0.14);
  fpRightArm.add(fpRightGauntlet);

  const fpRightSigil = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.035, 0.06), mats.sigilMat);
  fpRightSigil.position.set(0.03, -0.01, 0.1);
  fpRightArm.add(fpRightSigil);

  const fpWeaponHolder = new THREE.Group();
  fpWeaponHolder.rotation.set(-0.24, 0.08, 0.12);
  fpRightArm.add(fpWeaponHolder);

  const fpWeaponAuraMat = new THREE.MeshBasicMaterial({
    color: 0xff7b2f,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fpWeaponAuraMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.072, 1.05, 6, 1, true),
    fpWeaponAuraMat
  );
  fpWeaponAuraMesh.position.set(0, 0.62, 0);
  fpWeaponAuraMesh.visible = false;
  fpWeaponHolder.add(fpWeaponAuraMesh);

  const fpLeftArm = new THREE.Group();
  fpLeftArm.position.set(-0.42, -0.4, -0.5);
  fpRig.add(fpLeftArm);

  const fpLeftGauntlet = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.3), mats.darkIronMat);
  fpLeftGauntlet.position.set(-0.02, -0.06, 0.12);
  fpLeftArm.add(fpLeftGauntlet);

  const fpShieldBuild = buildBucklerShield(
    mats.plateMat,
    mats.trimMat,
    mats.darkIronMat,
    mats.boneTrimMat
  );
  fpShieldBuild.group.scale.setScalar(0.68);
  fpShieldBuild.group.rotation.set(0.12, 0.55, -0.1);
  fpShieldBuild.group.position.set(-0.04, -0.08, -0.04);
  fpLeftArm.add(fpShieldBuild.group);

  return {
    fpRig,
    fpRightArm,
    fpWeaponHolder,
    fpWeaponAuraMesh,
    fpWeaponAuraMat,
    fpLeftArm,
    fpParryRingMesh: fpShieldBuild.parryRing,
    fpParryRingMat: fpShieldBuild.parryMat,
  };
}

export function equipWeaponVisuals(
  rig: KnightRigBundle,
  fpRig: FirstPersonRigBundle,
  weapon: WeaponDef
): void {
  clearGroupChildren(rig.weaponVisualHolder, true);
  const tpWeaponMesh = buildWeaponMesh(weapon);
  tpWeaponMesh.rotation.y = Math.PI;
  tpWeaponMesh.scale.setScalar(0.84);
  rig.weaponVisualHolder.add(tpWeaponMesh);

  for (let i = fpRig.fpWeaponHolder.children.length - 1; i >= 0; i--) {
    const child = fpRig.fpWeaponHolder.children[i]!;
    if (child !== fpRig.fpWeaponAuraMesh) {
      fpRig.fpWeaponHolder.remove(child);
      disposeObjectTree(child);
    }
  }
  const fpWeaponMesh = buildWeaponMesh(weapon);
  fpWeaponMesh.rotation.y = Math.PI;
  fpWeaponMesh.scale.setScalar(0.62);
  fpRig.fpWeaponHolder.add(fpWeaponMesh);
  if (fpRig.fpWeaponAuraMesh.parent !== fpRig.fpWeaponHolder) {
    fpRig.fpWeaponHolder.add(fpRig.fpWeaponAuraMesh);
  }

  const auraScaleY = clamp(weapon.stats.reach / 2.4, 0.72, 1.55);
  rig.weaponAuraMesh.scale.set(1, auraScaleY, 1);
  rig.weaponAuraMesh.position.y = 0.56 * auraScaleY + 0.14;
  fpRig.fpWeaponAuraMesh.scale.set(1, auraScaleY * 0.72, 1);
  fpRig.fpWeaponAuraMesh.position.y = 0.42 * auraScaleY + 0.1;
}

export function computeKnightWorldBounds(
  rig: KnightRigBundle,
  terrain: TerrainSystem
): {
  minY: number;
  maxY: number;
  groundY: number;
  penetration: number;
  pos: [number, number, number];
  scale: [number, number, number];
  rollPivotY: number;
  rollRotX: number;
  rollRotZ: number;
} {
  rig.root.updateWorldMatrix(true, true);
  const box = new THREE.Box3();
  const wasAuraVis = rig.weaponAuraMesh.visible;
  const wasParryVis = rig.parryRingMesh.visible;
  const wasRollVis = rig.rollPivot.visible;

  rig.rollPivot.visible = true;
  rig.weaponAuraMesh.visible = false;
  rig.parryRingMesh.visible = false;
  box.setFromObject(rig.rollPivot);

  rig.rollPivot.visible = wasRollVis;
  rig.weaponAuraMesh.visible = wasAuraVis;
  rig.parryRingMesh.visible = wasParryVis;

  const pos = rig.root.position;
  const groundY = terrain.getHeight(pos.x, pos.z);
  const minY = Number.isFinite(box.min.y) ? box.min.y : pos.y;
  const maxY = Number.isFinite(box.max.y) ? box.max.y : pos.y + 1.85;

  return {
    minY,
    maxY,
    groundY,
    penetration: Math.max(0, groundY - minY),
    pos: [pos.x, pos.y, pos.z],
    scale: [rig.rollPivot.scale.x, rig.rollPivot.scale.y, rig.rollPivot.scale.z],
    rollPivotY: rig.rollPivot.position.y,
    rollRotX: rig.rollPivot.rotation.x,
    rollRotZ: rig.rollPivot.rotation.z,
  };
}

export interface LanternVfxParams {
  elapsedTime: number;
  state: PlayerCombatState;
  stats: ComputedPlayerStats;
  activeWeapon: WeaponDef;
  deathAnimTimer: number;
  levelUpGlowTimer: number;
  parryFlashTimer: number;
  hitFlashTimer: number;
}

export function updateLanternAndVfx(
  rig: KnightRigBundle,
  fpRig: FirstPersonRigBundle,
  p: LanternVfxParams
): void {
  const t = p.elapsedTime;
  const { state, stats } = p;

  // 1. Dynamic flickering Hip Lantern PointLight (upgraded visibility + forward-left offset)
  const flicker =
    Math.sin(t * 7.3) * 0.28 + Math.sin(t * 16.9) * 0.16 + Math.cos(t * 3.1) * 0.14;
  const deathDim = state.isDead
    ? Math.max(0.18, 1 - smoothstep(0, 1.4, p.deathAnimTimer) * 0.82)
    : 1;
  const levelBoost = p.levelUpGlowTimer > 0 ? 1 + (p.levelUpGlowTimer / 1.6) * 0.65 : 1;

  rig.lanternLight.distance = BASE_LANTERN_DISTANCE * stats.lanternRadiusMult;
  rig.lanternLight.intensity =
    (BASE_LANTERN_INTENSITY * (0.9 + 0.1 * stats.lanternRadiusMult) + flicker) *
    deathDim *
    levelBoost;

  if (state.firstPerson) {
    rig.lanternLight.position.set(-0.24, 1.44, -0.38);
  } else {
    rig.lanternLight.position.set(
      LANTERN_OFFSET_3P_X + Math.sin(t * 5.1) * 0.02,
      LANTERN_OFFSET_3P_Y + Math.cos(t * 6.4) * 0.02,
      LANTERN_OFFSET_3P_Z
    );
  }

  const flameScale = (0.94 + flicker * 0.24) * deathDim;
  rig.lanternFlameMesh.scale.set(flameScale, flameScale * 1.25, flameScale);
  rig.lanternFlameMat.color.setHex(p.levelUpGlowTimer > 0 ? 0xfff0b5 : 0xffe09a);

  // 2. Spectral Eye Slits & Cape/Armor Curse Sigil Pulse
  if (state.isDead) {
    rig.eyeLeftMat.color.setHex(0x1a262c);
    rig.eyeRightMat.color.setHex(0x1a262c);
    rig.sigilMat.opacity = 0.12;
  } else if (p.parryFlashTimer > 0 || state.isParryWindow) {
    rig.eyeLeftMat.color.setHex(0xe2ffff);
    rig.eyeRightMat.color.setHex(0xe2ffff);
    rig.sigilMat.color.setHex(0xb8fbff);
    rig.sigilMat.opacity = 0.96;
  } else if (p.levelUpGlowTimer > 0) {
    rig.eyeLeftMat.color.setHex(0xffe79c);
    rig.eyeRightMat.color.setHex(0xffe79c);
    rig.sigilMat.color.setHex(0xffd27a);
    rig.sigilMat.opacity = 0.96;
  } else {
    const pulse = 0.72 + Math.sin(t * 3.1) * 0.2;
    rig.eyeLeftMat.color.setHex(0x8cf4ff);
    rig.eyeRightMat.color.setHex(0x8cf4ff);
    rig.sigilMat.color.setHex(0x74d8ff);
    rig.sigilMat.opacity = pulse;
  }

  // 3. Direct Hit Crimson Flash on Armor (restoring brightened 0xc4cddb plate albedo)
  if (p.hitFlashTimer > 0) {
    const flash = clamp(p.hitFlashTimer / 0.24, 0, 1);
    rig.plateMat.color.setRGB(
      lerp(PLATE_R, 1.0, flash),
      lerp(PLATE_G, 0.28, flash),
      lerp(PLATE_B, 0.28, flash)
    );
    rig.trimMat.color.setRGB(
      lerp(TRIM_R, 1.0, flash),
      lerp(TRIM_G, 0.25, flash),
      lerp(TRIM_B, 0.25, flash)
    );
  } else {
    rig.plateMat.color.setHex(PLATE_BASE_COLOR);
    rig.trimMat.color.setHex(TRIM_BASE_COLOR);
  }

  // 4. Parry Shield Ring VFX (both 3P & 1P)
  const parryAlpha =
    p.parryFlashTimer > 0
      ? clamp(p.parryFlashTimer / 0.42, 0, 1) * 0.95
      : state.isParryWindow
        ? 0.48
        : 0;
  const parryScale =
    p.parryFlashTimer > 0 ? 1.0 + (1 - p.parryFlashTimer / 0.42) * 0.95 : 1.0;

  if (parryAlpha > 0.01) {
    const colorHex = p.parryFlashTimer > 0 ? 0xfff0a6 : 0x9ef6ff;
    rig.parryRingMesh.visible = true;
    rig.parryRingMat.opacity = parryAlpha;
    rig.parryRingMat.color.setHex(colorHex);
    rig.parryRingMesh.scale.setScalar(parryScale);

    fpRig.fpParryRingMesh.visible = true;
    fpRig.fpParryRingMat.opacity = parryAlpha;
    fpRig.fpParryRingMat.color.setHex(colorHex);
    fpRig.fpParryRingMesh.scale.setScalar(parryScale);
  } else {
    rig.parryRingMesh.visible = false;
    fpRig.fpParryRingMesh.visible = false;
  }

  // 5. Weapon Buff Glow Aura (Ember Resin / Pale Frost Oil / Innate Element)
  const weaponBuff = state.buffs.find(
    (b) => b.type === 'weapon_ember' || b.type === 'weapon_frost'
  );
  const innateElement = p.activeWeapon.stats.element;

  if (weaponBuff) {
    const auraColor = weaponBuff.type === 'weapon_ember' ? 0xff7024 : 0x76dcff;
    const pulse = 0.36 + Math.sin(t * 11.5) * 0.14;
    const radialPulse = 1 + Math.sin(t * 14) * 0.14;

    rig.weaponAuraMesh.visible = true;
    rig.weaponAuraMat.color.setHex(auraColor);
    rig.weaponAuraMat.opacity = pulse;
    rig.weaponAuraMesh.rotation.y = t * 4.5;
    rig.weaponAuraMesh.scale.x = radialPulse;
    rig.weaponAuraMesh.scale.z = radialPulse;

    fpRig.fpWeaponAuraMesh.visible = true;
    fpRig.fpWeaponAuraMat.color.setHex(auraColor);
    fpRig.fpWeaponAuraMat.opacity = pulse * 0.9;
    fpRig.fpWeaponAuraMesh.rotation.y = t * 4.5;
    fpRig.fpWeaponAuraMesh.scale.x = radialPulse;
    fpRig.fpWeaponAuraMesh.scale.z = radialPulse;
  } else if (innateElement !== 'none') {
    const auraColor = ELEMENT_COLORS[innateElement];
    const subtlePulse = 0.12 + Math.sin(t * 4.5) * 0.05;

    rig.weaponAuraMesh.visible = true;
    rig.weaponAuraMat.color.setHex(auraColor);
    rig.weaponAuraMat.opacity = subtlePulse;
    rig.weaponAuraMesh.rotation.y = t * 1.8;

    fpRig.fpWeaponAuraMesh.visible = true;
    fpRig.fpWeaponAuraMat.color.setHex(auraColor);
    fpRig.fpWeaponAuraMat.opacity = subtlePulse * 0.85;
    fpRig.fpWeaponAuraMesh.rotation.y = t * 1.8;
  } else {
    rig.weaponAuraMesh.visible = false;
    fpRig.fpWeaponAuraMesh.visible = false;
  }
}
