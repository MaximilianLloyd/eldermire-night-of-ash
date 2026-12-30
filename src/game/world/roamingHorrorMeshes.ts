import * as THREE from 'three';
import { applyPS1Material } from '../postprocess';
import { getPreloadedModel } from '../modelLoader';
import type { HorrorAIState, HorrorMoveDef, RoamingHorrorDef } from './roamingHorrorDefs';

export interface HorrorMeshRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftWing?: THREE.Group;
  rightWing?: THREE.Group;
  tail?: THREE.Group;
  steedLegs?: [THREE.Group, THREE.Group, THREE.Group, THREE.Group];
  weaponPivot?: THREE.Group;
  cloak?: THREE.Mesh;
  neckFlame?: THREE.Group;
  auraLight: THREE.PointLight;
  emissiveMats: THREE.MeshStandardMaterial[];
  bodyMats: THREE.MeshStandardMaterial[];
  baseEmissiveColors: number[];
}

type Spec = [THREE.Material, number, number, number, number?, number?, number?, number?, number?, number?];

const mat = (c: number, r = 0.85, m = 0.12, em = 0, emI = 0, op = 1) =>
  applyPS1Material(
    new THREE.MeshStandardMaterial({
      color: c, roughness: r, metalness: m, emissive: em, emissiveIntensity: emI,
      flatShading: true, transparent: op < 1, opacity: op,
      side: op < 1 ? THREE.DoubleSide : THREE.FrontSide,
    }),
    0.85,
  );

function grp(p: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  p.add(g);
  return g;
}

function boxes(p: THREE.Object3D, specs: Spec[]): THREE.Mesh {
  let last!: THREE.Mesh;
  for (const [m, w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0] of specs) {
    last = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    last.position.set(x, y, z);
    last.rotation.set(rx, ry, rz);
    p.add(last);
  }
  return last;
}

function cones(p: THREE.Object3D, specs: Spec[]): void {
  for (const [m, r, h, s, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0] of specs) {
    const o = new THREE.Mesh(new THREE.ConeGeometry(r, h, s), m);
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    p.add(o);
  }
}

function clawArm(
  body: THREE.Group, s: -1 | 1, px: number, py: number, pz: number,
  mA: THREE.Material, mB: THREE.Material, mC: THREE.Material, mG: THREE.Material, len: number,
): THREE.Group {
  const a = grp(body, s * px, py, pz);
  boxes(a, [
    [mA, 0.35, 0.67, 0.35, s * 0.04, -0.29, 0.05, 0.16],
    [mB, 0.29, 0.7, 0.3, s * 0.06, -0.83, 0.22, -0.24],
  ]);
  cones(a, [-1, 0, 1].map((c) => [c === 0 ? mG : mC, 0.056, len, 4, s * 0.06 + c * 0.1, -1.29, 0.39, 2.5]));
  return a;
}

function beastLeg(
  body: THREE.Group, s: -1 | 1, px: number, py: number,
  mA: THREE.Material, mB: THREE.Material, mF: THREE.Material,
): THREE.Group {
  const l = grp(body, s * px, py, -0.04);
  boxes(l, [
    [mA, 0.35, 0.56, 0.39, 0, -0.23, 0.08, -0.34],
    [mB, 0.25, 0.54, 0.27, 0, -0.63, -0.08, 0.42],
    [mF, 0.31, 0.19, 0.44, 0, -0.88, 0.12],
  ]);
  return l;
}

function finishRig(
  rig: Omit<HorrorMeshRig, 'auraLight' | 'emissiveMats' | 'bodyMats' | 'baseEmissiveColors'>,
  def: RoamingHorrorDef, lightY: number, lightDist: number,
  bodyMats: THREE.MeshStandardMaterial[], emissiveMats: THREE.MeshStandardMaterial[],
): HorrorMeshRig {
  const auraLight = new THREE.PointLight(def.accentColor, 2.2, lightDist, 1.75);
  auraLight.position.set(0, lightY, 0.45);
  rig.root.add(auraLight);
  rig.root.scale.setScalar(def.scale);
  return {
    ...rig, auraLight, bodyMats, emissiveMats,
    baseEmissiveColors: emissiveMats.map((m) => m.emissive.getHex()),
  };
}

/** 1. Fenrir-Blight, Blood-Moon Alpha (uses Sculta boss_werewolf_head.glb if preloaded). */
function buildBloodAlphaRig(def: RoamingHorrorDef): HorrorMeshRig {
  const root = new THREE.Group();
  const body = grp(root, 0, 1.25, 0);
  const furD = mat(0x1f191d, 0.94, 0.05);
  const furA = mat(0x34282f, 0.9, 0.06);
  const claw = mat(0x161215, 0.45, 0.5, 0x3b0810, 0.35);
  const glow = mat(0xee243c, 0.3, 0.1, 0xff1e38, 1.9);
  const bone = mat(0xb8aa9a, 0.78, 0.05);

  const chest = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 0), furD);
  chest.scale.set(1.18, 1.12, 0.95);
  chest.position.set(0, 0.38, 0.14);
  body.add(chest);
  boxes(body, [
    [furA, 0.76, 0.65, 0.58, 0, -0.14, -0.05, 0.22],
    [furD, 1.38, 0.52, 0.66, 0, 0.76, 0.18, 0.28],
    [glow, 0.2, 0.18, 0.18, -0.42, 0.88, 0.05, 0.3, 0.4],
    [glow, 0.18, 0.16, 0.18, 0.44, 0.84, 0.08, -0.2, 0.5],
  ]);
  cones(body, [0, 1, 2, 3].map((i) => [
    i % 2 === 0 ? glow : furA, 0.11 - i * 0.015, 0.42 - i * 0.05, 4, 0, 0.95 - i * 0.22, -0.15 - i * 0.13, -0.65,
  ]));

  const head = grp(body, 0, 0.92, 0.56);
  const sculta = getPreloadedModel('boss_werewolf_head', 0.85);
  if (sculta) {
    sculta.scale.setScalar(0.95);
    sculta.position.set(0, 0.04, 0.12);
    head.add(sculta);
    boxes(head, [[glow, 0.08, 0.05, 0.08, -0.16, 0.14, 0.42], [glow, 0.08, 0.05, 0.08, 0.16, 0.14, 0.42]]);
  } else {
    boxes(head, [
      [furD, 0.54, 0.46, 0.56, 0, 0.04, 0.1],
      [furA, 0.34, 0.24, 0.52, 0, -0.02, 0.44, 0.08],
      [furD, 0.28, 0.13, 0.44, 0, -0.19, 0.38, 0.28],
      [glow, 0.11, 0.06, 0.06, -0.15, 0.13, 0.37, 0, 0, -0.22],
      [glow, 0.11, 0.06, 0.06, 0.15, 0.13, 0.37, 0, 0, 0.22],
    ]);
    cones(head, [
      [furD, 0.11, 0.42, 4, -0.22, 0.38, -0.02, -0.2, 0, 0.24],
      [furD, 0.11, 0.42, 4, 0.22, 0.38, -0.02, -0.2, 0, -0.24],
      [bone, 0.04, 0.16, 4, -0.11, -0.12, 0.62, Math.PI],
      [bone, 0.04, 0.16, 4, 0.11, -0.12, 0.62, Math.PI],
    ]);
  }

  const tail = grp(body, 0, -0.25, -0.36);
  cones(tail, [[furD, 0.19, 0.95, 5, 0, -0.26, -0.34, -1.15]]);
  return finishRig(
    {
      root, body, head, tail,
      leftArm: clawArm(body, -1, 0.78, 0.66, 0.22, furD, furA, claw, glow, 0.56),
      rightArm: clawArm(body, 1, 0.78, 0.66, 0.22, furD, furA, claw, glow, 0.56),
      leftLeg: beastLeg(body, -1, 0.44, -0.34, furD, furA, claw),
      rightLeg: beastLeg(body, 1, 0.44, -0.34, furD, furA, claw),
    },
    def, 1.9, 11, [furD, furA, claw, bone], [glow],
  );
}

/** 2. The Pale Rider of Gallows Road — headless horseman on skeletal war-steed. */
function buildPaleRiderRig(def: RoamingHorrorDef): HorrorMeshRig {
  const root = new THREE.Group();
  const body = grp(root, 0, 1.28, 0);
  const bone = mat(0xbec2c9, 0.72, 0.08, 0x102833, 0.25);
  const armor = mat(0x1b222c, 0.46, 0.72);
  const cloth = mat(0x151d29, 0.92, 0.04, 0x0b1f29, 0.2, 0.88);
  const cyan = mat(0x4bf4ff, 0.22, 0.15, 0x2ce8ff, 2.1, 0.92);

  const ry = 0.92;
  boxes(body, [
    [bone, 0.78, 0.66, 1.86, 0, 0.04, 0.05],
    [cyan, 0.46, 0.42, 1.25, 0, 0.04, 0.08],
    [cloth, 0.92, 0.6, 1.05, 0, -0.04, -0.04],
    [armor, 0.72, 0.88, 0.46, 0, ry, -0.08],
    [armor, 1.06, 0.28, 0.52, 0, ry + 0.36, -0.06],
    ...([-2, -1, 0, 1, 2].map((i): Spec => [bone, 0.9, 0.09, 0.11, 0, -0.05, i * 0.3])),
  ]);
  cones(body, [
    [armor, 0.18, 0.4, 4, -0.56, ry + 0.54, -0.06, 0, 0, 0.45],
    [armor, 0.18, 0.4, 4, 0.56, ry + 0.54, -0.06, 0, 0, -0.45],
  ]);
  const cloak = boxes(body, [[cloth, 0.82, 1.28, 0.1, 0, ry - 0.16, -0.38, 0.24]]);

  const head = grp(body, 0, 0.45, 0.95);
  boxes(head, [
    [bone, 0.3, 0.78, 0.34, 0, 0.32, 0.14, 0.38],
    [bone, 0.34, 0.34, 0.78, 0, 0.66, 0.42, 0.22],
    [cyan, 0.09, 0.08, 0.08, -0.16, 0.72, 0.56],
    [cyan, 0.09, 0.08, 0.08, 0.16, 0.72, 0.56],
  ]);
  cones(head, [
    [cyan, 0.07, 0.45, 4, -0.14, 0.95, 0.22, -0.35, 0, 0.22],
    [cyan, 0.07, 0.45, 4, 0.14, 0.95, 0.22, -0.35, 0, -0.22],
  ]);

  const mkLeg = (x: number, z: number) => {
    const l = grp(body, x, -0.22, z);
    boxes(l, [[bone, 0.16, 0.6, 0.18, 0, -0.28, 0], [bone, 0.12, 0.58, 0.14, 0, -0.78, -0.04], [cyan, 0.2, 0.16, 0.22, 0, -1.04, 0.02]]);
    return l;
  };
  const steedLegs: [THREE.Group, THREE.Group, THREE.Group, THREE.Group] = [
    mkLeg(-0.38, 0.76), mkLeg(0.38, 0.76), mkLeg(-0.38, -0.74), mkLeg(0.38, -0.74),
  ];

  const tail = grp(body, 0, 0.14, -0.94);
  cones(tail, [[cyan, 0.15, 0.9, 5, 0, -0.36, -0.18, -0.45]]);

  const neckFlame = grp(body, 0, ry + 0.52, -0.04);
  boxes(neckFlame, [[armor, 0.36, 0.14, 0.34]]);
  cones(neckFlame, [
    [cyan, 0.17, 0.58, 5, 0, 0.28, 0],
    [cyan, 0.11, 0.42, 4, 0.08, 0.24, 0.06, 0.15, 0, -0.2],
    [cyan, 0.1, 0.38, 4, -0.09, 0.22, -0.04, -0.1, 0, 0.22],
  ]);

  const leftArm = grp(body, -0.56, ry + 0.3, -0.04);
  boxes(leftArm, [[armor, 0.22, 0.72, 0.22, 0, -0.3, 0.18, -0.55]]);
  const skull = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), cyan);
  skull.position.set(-0.04, -0.62, 0.42);
  leftArm.add(skull);

  const rightArm = grp(body, 0.58, ry + 0.3, -0.02);
  boxes(rightArm, [[armor, 0.24, 0.74, 0.24, 0, -0.3, 0.16, -0.5]]);
  const weaponPivot = grp(rightArm, 0.06, -0.56, 0.34);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 3.3, 6), armor);
  shaft.rotation.x = Math.PI * 0.5;
  shaft.position.z = 1.15;
  weaponPivot.add(shaft);
  cones(weaponPivot, [
    [armor, 0.26, 0.48, 6, 0, 0, 0.42, Math.PI * 0.5],
    [cyan, 0.16, 1.45, 5, 0, 0, 3.1, Math.PI * 0.5],
  ]);
  boxes(weaponPivot, [[cyan, 0.44, 0.07, 0.32, 0, 0, 2.35]]);

  return finishRig(
    { root, body, head, leftArm, rightArm, leftLeg: steedLegs[0], rightLeg: steedLegs[1], tail, steedLegs, weaponPivot, cloak, neckFlame },
    def, 2.6, 14, [bone, armor, cloth], [cyan],
  );
}

/** 3. Obsidian Gargoyle Sentinel — winged basalt guardian with molten runes. */
function buildGargoyleRig(def: RoamingHorrorDef): HorrorMeshRig {
  const root = new THREE.Group();
  const body = grp(root, 0, 1.32, 0);
  const basalt = mat(0x21232b, 0.78, 0.28);
  const obsidian = mat(0x13151c, 0.42, 0.58);
  const wingMem = mat(0x1a1721, 0.85, 0.22, 0x260c08, 0.25, 0.94);
  const ember = mat(0xff7426, 0.28, 0.15, 0xff4e14, 2.0);

  boxes(body, [
    [basalt, 0.98, 0.94, 0.64, 0, 0.36, 0.06, 0.18],
    [obsidian, 0.66, 0.56, 0.5, 0, -0.22, -0.02],
    [ember, 0.42, 0.46, 0.68, 0, 0.42, 0.08],
    [obsidian, 1.24, 0.34, 0.58, 0, 0.82, 0.06, 0.12],
  ]);

  const head = grp(body, 0, 1.06, 0.28);
  boxes(head, [
    [basalt, 0.48, 0.46, 0.52, 0, 0.04, 0.06],
    [obsidian, 0.34, 0.24, 0.36, 0, -0.1, 0.28],
    [ember, 0.11, 0.06, 0.06, -0.13, 0.1, 0.34, 0, 0, -0.2],
    [ember, 0.11, 0.06, 0.06, 0.13, 0.1, 0.34, 0, 0, 0.2],
  ]);
  cones(head, [
    [obsidian, 0.11, 0.66, 5, -0.24, 0.34, -0.14, -0.75, 0, 0.48],
    [obsidian, 0.11, 0.66, 5, 0.24, 0.34, -0.14, -0.75, 0, -0.48],
  ]);

  const mkWing = (s: -1 | 1) => {
    const w = grp(body, s * 0.42, 0.72, -0.24);
    boxes(w, [
      [obsidian, 1.15, 0.15, 0.14, s * 0.56, 0.42, -0.1, 0, -s * 0.22, s * 0.55],
      [obsidian, 1.35, 0.12, 0.12, s * 1.48, 0.48, -0.24, 0, -s * 0.3, -s * 0.32],
      [wingMem, 1.15, 0.88, 0.05, s * 0.62, 0.02, -0.18, 0, -s * 0.2, s * 0.2],
      [wingMem, 1.22, 0.96, 0.05, s * 1.52, -0.02, -0.32, 0, -s * 0.32, -s * 0.22],
    ]);
    cones(w, [[ember, 0.08, 0.38, 4, s * 1.02, 0.88, -0.15, 0, 0, -s * 0.25]]);
    return w;
  };
  const tail = grp(body, 0, -0.3, -0.34);
  cones(tail, [[obsidian, 0.14, 1.35, 5, 0, -0.28, -0.56, -1.25], [ember, 0.14, 0.32, 4, 0, -0.42, -1.18, -1.25]]);

  return finishRig(
    {
      root, body, head, tail,
      leftWing: mkWing(-1), rightWing: mkWing(1),
      leftArm: clawArm(body, -1, 0.72, 0.68, 0.14, basalt, obsidian, obsidian, ember, 0.48),
      rightArm: clawArm(body, 1, 0.72, 0.68, 0.14, basalt, obsidian, obsidian, ember, 0.48),
      leftLeg: beastLeg(body, -1, 0.4, -0.36, basalt, obsidian, obsidian),
      rightLeg: beastLeg(body, 1, 0.4, -0.36, basalt, obsidian, obsidian),
    },
    def, 2.1, 12, [basalt, obsidian, wingMem], [ember],
  );
}

export function buildRoamingHorrorMesh(def: RoamingHorrorDef): HorrorMeshRig {
  if (def.id === 'horror_blood_alpha') return buildBloodAlphaRig(def);
  if (def.id === 'horror_pale_rider') return buildPaleRiderRig(def);
  return buildGargoyleRig(def);
}

export function animateRoamingHorrorRig(
  rig: HorrorMeshRig, def: RoamingHorrorDef, state: HorrorAIState,
  stateTimer: number, stateDuration: number, move: HorrorMoveDef | null,
  moveSpeed: number, timeSec: number, hoverHeight: number, phase: 1 | 2, hitFlash: number,
): void {
  const t = stateDuration > 1e-4 ? Math.min(1, stateTimer / stateDuration) : 0;
  const amp = Math.min(1, moveSpeed / Math.max(1, def.chaseSpeed));
  const cyc = timeSec * (def.id === 'horror_pale_rider' ? 9.5 : 8.0);

  rig.body.rotation.set(0, 0, 0);
  rig.body.position.y = def.id === 'horror_gargoyle' ? 1.32 : 1.25;
  rig.head.rotation.set(0, 0, 0);
  rig.leftArm.rotation.set(0, 0, 0);
  rig.rightArm.rotation.set(0, 0, 0);
  rig.leftLeg.rotation.set(0, 0, 0);
  rig.rightLeg.rotation.set(0, 0, 0);

  if (state === 'dying' || state === 'dead') {
    const f = Math.min(1, stateTimer / 1.35);
    rig.body.rotation.set(f * f * 1.42, 0, f * f * 0.45);
    rig.body.position.y = 1.25 * (1 - f * f * 0.72);
    rig.auraLight.intensity = Math.max(0, 2.2 * (1 - f));
    for (const m of rig.emissiveMats) m.emissiveIntensity = Math.max(0.05, 1.8 * (1 - f));
    return;
  }

  if (rig.steedLegs) {
    const s = 0.65 * amp;
    [0, 0.7, Math.PI, Math.PI + 0.7].forEach((ph, i) => { rig.steedLegs![i]!.rotation.x = Math.sin(cyc + ph) * s; });
    rig.body.position.y += Math.abs(Math.sin(cyc)) * 0.16 * amp;
    rig.body.rotation.x = Math.sin(cyc) * 0.08 * amp;
    rig.head.rotation.x = Math.sin(cyc - 0.5) * 0.15 * amp;
    if (rig.cloak) rig.cloak.rotation.x = 0.24 + amp * 0.52 + Math.sin(timeSec * 7) * 0.14;
    if (rig.neckFlame) rig.neckFlame.scale.set(1, 1 + Math.sin(timeSec * 14) * 0.16, 1);
    if (rig.weaponPivot) rig.weaponPivot.rotation.set(0.18, 0, 0);
  } else {
    const l = 0.68 * amp;
    rig.leftLeg.rotation.x = Math.sin(cyc) * l;
    rig.rightLeg.rotation.x = -Math.sin(cyc) * l;
    rig.leftArm.rotation.x = -Math.sin(cyc) * l * 0.7;
    rig.rightArm.rotation.x = Math.sin(cyc) * l * 0.7;
    rig.body.position.y += Math.abs(Math.cos(cyc)) * 0.1 * amp;
    rig.body.rotation.x = 0.14 * amp;
  }

  if (rig.tail) rig.tail.rotation.y = Math.sin(timeSec * 4.2) * 0.34;
  if (rig.leftWing && rig.rightWing) {
    const fly = hoverHeight > 0.35;
    const fl = Math.sin(timeSec * (fly ? 6.8 : 2.1)) * (fly ? 0.62 : 0.12);
    const ba = (fly ? 0.18 : 0.55) + fl;
    rig.leftWing.rotation.set(0, ba, fly ? -fl * 0.45 : -0.25);
    rig.rightWing.rotation.set(0, -ba, fly ? fl * 0.45 : 0.25);
  }

  if (state === 'stagger') {
    rig.body.rotation.x = -0.35 + Math.sin(timeSec * 16) * 0.14;
    rig.head.rotation.x = -0.35;
    rig.leftArm.rotation.set(-0.6, 0, -0.5);
    rig.rightArm.rotation.set(-0.6, 0, 0.5);
  } else if ((state === 'windup' || state === 'active' || state === 'recovery') && move) {
    const s = move.animStyle;
    const w = state === 'windup';
    if (s === 'claw_combo' || s === 'claw_sweep') {
      if (w) {
        rig.body.rotation.y = -0.45 * t;
        rig.rightArm.rotation.set(-1.9 * t, 0, 0.65 * t);
        rig.leftArm.rotation.set(-1.1 * t, 0, -0.45 * t);
      } else if (state === 'active') {
        const sw = Math.sin(t * Math.PI * (move.comboHits === 2 ? 2 : 1));
        rig.body.rotation.y = sw * 0.65;
        rig.rightArm.rotation.set(-1.6 + t * 2.7, 0, 0.3 - sw * 0.7);
        rig.leftArm.rotation.set(-0.4 - sw * 1.4, 0, -0.4);
      }
    } else if (s === 'leap_slam') {
      rig.body.rotation.x = w ? 0.45 * t : -0.35 + t * 1.1;
      rig.body.position.y -= w ? 0.36 * t : 0;
      rig.leftArm.rotation.x = rig.rightArm.rotation.x = w ? -1.6 * t : -2.1 + t * 2.8;
    } else if (s === 'lance_charge') {
      rig.body.rotation.x = w ? -0.22 * t : 0.2;
      rig.rightArm.rotation.set(w ? -0.65 * t : -1.18, 0, w ? 0.25 * t : 0);
      if (rig.weaponPivot) rig.weaponPivot.rotation.x = w ? -0.35 * t : 0.45;
    } else if (s === 'sweeping_cleave') {
      rig.body.rotation.y = w ? -0.6 * t : -0.6 + t * 1.45;
      rig.rightArm.rotation.set(-0.8 * (w ? t : 1), w ? -0.9 * t : -0.9 + t * 2.2, w ? 0.7 * t : 0.4);
    } else if (s === 'steed_rear') {
      const r = w ? t : state === 'active' ? 1 - t : 0;
      rig.body.rotation.x = -0.58 * r;
      rig.body.position.y += 0.45 * r;
      if (rig.steedLegs) { rig.steedLegs[0].rotation.x = -1.25 * r; rig.steedLegs[1].rotation.x = -1.05 * r; }
    } else if (s === 'wing_slam' || s === 'dive_rend') {
      rig.body.rotation.x = w ? -0.28 * t : 0.52;
      rig.leftArm.rotation.set(w ? -1.7 * t : 0.85, 0, w ? -0.5 * t : -0.35);
      rig.rightArm.rotation.set(w ? -1.7 * t : 0.85, 0, w ? 0.5 * t : 0.35);
      if (rig.leftWing && rig.rightWing) {
        rig.leftWing.rotation.set(0, w ? -0.45 * t : 0.95, w ? 0.65 * t : -0.55);
        rig.rightWing.rotation.set(0, w ? 0.45 * t : -0.95, w ? -0.65 * t : 0.55);
      }
    }
  }

  const warn = state === 'windup' && move?.unblockable;
  const flash = hitFlash > 0;
  const pulse = 0.85 + Math.sin(timeSec * (phase === 2 ? 11 : 5)) * 0.25;
  for (const m of rig.bodyMats) {
    m.emissive.setHex(flash ? 0xffffff : warn ? 0xff2a14 : phase === 2 ? def.accentColor : 0);
    m.emissiveIntensity = flash ? 0.65 : warn ? 0.35 * (0.5 + 0.5 * Math.sin(timeSec * 24)) : phase === 2 ? 0.14 * pulse : 0;
  }
  for (let i = 0; i < rig.emissiveMats.length; i++) {
    const m = rig.emissiveMats[i]!;
    m.emissive.setHex(flash ? 0xffffff : warn ? 0xff3322 : rig.baseEmissiveColors[i]!);
    m.emissiveIntensity = flash ? 3.0 : warn ? 3.2 : (phase === 2 ? 2.6 : 1.9) * pulse;
  }
  rig.auraLight.intensity = warn ? 4.2 : (phase === 2 ? 3.2 : 2.2) * pulse;
}

export function disposeHorrorRig(rig: HorrorMeshRig, scene: THREE.Scene): void {
  scene.remove(rig.root);
  rig.root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
      else mesh.material?.dispose();
    }
  });
}
