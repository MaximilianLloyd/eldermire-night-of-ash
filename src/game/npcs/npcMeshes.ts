import * as THREE from 'three';
import { applyPS1Material } from '../postprocess';
import { getPreloadedModel, loadOptionalModel } from '../modelLoader';
import type { NpcDefinition } from './npcData';

export interface ForgeSparkSystem {
  points: THREE.Points;
  velocities: Float32Array;
  ages: Float32Array;
  lifetimes: Float32Array;
  originAnvil: THREE.Vector3;
  originHearth: THREE.Vector3;
  burst: (count?: number) => void;
  update: (dt: number) => void;
}

export interface NpcRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  propPivot?: THREE.Group;
  light: THREE.PointLight;
  baseLightIntensity: number;
  beaconRing: THREE.Mesh;
  emissiveMaterials: THREE.MeshStandardMaterial[];
  forgeSparks?: ForgeSparkSystem;
  spectralWisps?: THREE.Mesh[];
  ghostMaterials?: THREE.MeshStandardMaterial[];
}

type V3 = readonly [number, number, number];

function ps1Mat(
  color: number,
  opts: Partial<THREE.MeshStandardMaterialParameters> = {},
  jitter = 0.85,
): THREE.MeshStandardMaterial {
  return applyPS1Material(
    new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0.12, flatShading: true, ...opts }),
    jitter,
  );
}

function part(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  pos: V3,
  rot?: V3,
  scl?: V3,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  if (scl) m.scale.set(scl[0], scl[1], scl[2]);
  parent.add(m);
  return m;
}

function pivot(parent: THREE.Object3D, pos: V3): THREE.Group {
  const g = new THREE.Group();
  g.position.set(pos[0], pos[1], pos[2]);
  parent.add(g);
  return g;
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt: number, rb: number, h: number, s = 6) => new THREE.CylinderGeometry(rt, rb, h, s);
const cone = (r: number, h: number, s = 6) => new THREE.ConeGeometry(r, h, s);
const dodec = (r: number) => new THREE.DodecahedronGeometry(r, 0);
const oct = (r: number) => new THREE.OctahedronGeometry(r, 0);

function createBaseRig(
  def: NpcDefinition,
  headPos: V3,
  lArmPos: V3,
  rArmPos: V3,
  lightPos: V3,
  lightInt: number,
  lightDist = 14,
): NpcRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);
  const headPivot = pivot(bodyPivot, headPos);
  const leftArmPivot = pivot(bodyPivot, lArmPos);
  const rightArmPivot = pivot(bodyPivot, rArmPos);

  const light = new THREE.PointLight(def.accentColor, lightInt, lightDist, 1.5);
  light.position.set(lightPos[0], lightPos[1], lightPos[2]);
  root.add(light);

  const beaconRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.18, 0.032, 4, 16),
    new THREE.MeshBasicMaterial({
      color: def.accentColor,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  beaconRing.rotation.x = Math.PI * 0.5;
  beaconRing.position.y = 0.06;
  root.add(beaconRing);

  return {
    root,
    bodyPivot,
    headPivot,
    leftArmPivot,
    rightArmPivot,
    light,
    baseLightIntensity: lightInt,
    beaconRing,
    emissiveMaterials: [],
  };
}

function createForgeSparks(): ForgeSparkSystem {
  const count = 48;
  const pos = new Float32Array(count * 3);
  const vel = new Float32Array(count * 3);
  const ages = new Float32Array(count);
  const life = new Float32Array(count);
  const originAnvil = new THREE.Vector3(0.05, 1.02, 1.05);
  const originHearth = new THREE.Vector3(-1.32, 1.08, 0.42);

  const spawnHearth = (i: number, randAge = false) => {
    const k = i * 3;
    pos[k] = originHearth.x + (Math.random() - 0.5) * 0.62;
    pos[k + 1] = originHearth.y + Math.random() * 0.25;
    pos[k + 2] = originHearth.z + (Math.random() - 0.5) * 0.55;
    vel[k] = (Math.random() - 0.5) * 0.45;
    vel[k + 1] = 0.9 + Math.random() * 1.15;
    vel[k + 2] = (Math.random() - 0.5) * 0.45;
    life[i] = 0.9 + Math.random() * 1.1;
    ages[i] = randAge ? Math.random() * life[i]! : 0;
  };
  for (let i = 0; i < count; i++) spawnHearth(i, true);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const points = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      color: 0xffb347,
      size: 0.11,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  points.frustumCulled = false;

  let cur = 0;
  const burst = (nReq = 14) => {
    const n = Math.min(count, Math.max(4, nReq));
    for (let j = 0; j < n; j++) {
      const i = (cur + j) % count;
      const k = i * 3;
      const a = Math.random() * Math.PI * 2;
      const s = 1.1 + Math.random() * 2.4;
      pos[k] = originAnvil.x + (Math.random() - 0.5) * 0.22;
      pos[k + 1] = originAnvil.y + 0.06;
      pos[k + 2] = originAnvil.z + (Math.random() - 0.5) * 0.22;
      vel[k] = Math.cos(a) * s;
      vel[k + 1] = 1.8 + Math.random() * 2.6;
      vel[k + 2] = Math.sin(a) * s;
      life[i] = 0.45 + Math.random() * 0.5;
      ages[i] = 0;
    }
    cur = (cur + n) % count;
    geo.attributes.position!.needsUpdate = true;
  };

  const update = (dt: number) => {
    for (let i = 0; i < count; i++) {
      ages[i] = ages[i]! + dt;
      if (ages[i]! >= life[i]!) {
        spawnHearth(i, false);
        continue;
      }
      const k = i * 3;
      vel[k + 1] = vel[k + 1]! + (life[i]! < 0.96 ? -5.8 : 0.35) * dt;
      pos[k] = pos[k]! + vel[k]! * dt;
      pos[k + 1] = Math.max(0.05, pos[k + 1]! + vel[k + 1]! * dt);
      pos[k + 2] = pos[k + 2]! + vel[k + 2]! * dt;
    }
    geo.attributes.position!.needsUpdate = true;
  };

  return { points, velocities: vel, ages, lifetimes: life, originAnvil, originHearth, burst, update };
}

// 1. OLD VEYRA, THE BLIND LANTERN-KEEPER
function buildVeyraRig(def: NpcDefinition): NpcRig {
  const rig = createBaseRig(def, [0, 1.56, 0.18], [-0.32, 1.36, 0.12], [0.34, 1.36, 0.14], [0.45, 1.95, 0.72], 5.2);
  const cloak = ps1Mat(0x2c241e, { roughness: 0.95 });
  const shawl = ps1Mat(0x3e3228, { roughness: 0.92 });
  const iron = ps1Mat(0x323438, { roughness: 0.55, metalness: 0.65 });
  const glow = ps1Mat(0xffd073, { emissive: 0xffa838, emissiveIntensity: 2.2, roughness: 0.3 });

  part(rig.root, cyl(0.46, 0.58, 0.24), ps1Mat(0x3b3e3a), [0, 0.12, -0.05]);
  part(rig.root, cyl(0.11, 0.14, 0.26), ps1Mat(0x7c7060), [-0.56, 0.13, 0.35]);
  part(rig.bodyPivot, cyl(0.28, 0.54, 1.02, 7), cloak, [0, 0.54, 0]);
  part(rig.bodyPivot, cyl(0.26, 0.34, 0.56, 7), cloak, [0, 1.24, 0.08], [0.24, 0, 0]);
  part(rig.bodyPivot, cone(0.48, 0.44, 7), shawl, [0, 1.38, 0.05], [0.18, 0, 0]);

  part(rig.headPivot, dodec(0.17), ps1Mat(0x8a7968), [0, 0.02, 0.04]);
  part(rig.headPivot, box(0.32, 0.09, 0.24), ps1Mat(0xd1c5b0), [0, 0.06, 0.08]);
  part(rig.headPivot, cone(0.3, 0.46), cloak, [0, 0.12, -0.05], [-0.35, 0, 0]);

  part(rig.leftArmPivot, cyl(0.09, 0.13, 0.52, 5), shawl, [0.04, -0.22, 0.12], [0.65, 0, -0.28]);
  part(rig.rightArmPivot, cyl(0.09, 0.13, 0.52, 5), shawl, [0.03, -0.18, 0.16], [0.82, 0, 0.15]);
  part(rig.rightArmPivot, cyl(0.036, 0.046, 2.25), ps1Mat(0x3f2d1e), [0.14, -0.24, 0.36], [0.08, 0, 0]);
  part(rig.rightArmPivot, new THREE.TorusGeometry(0.18, 0.03, 5, 8, Math.PI * 1.15), iron, [0.14, 0.9, 0.46], [0, Math.PI * 0.5, 0]);

  const lanternPivot = pivot(rig.rightArmPivot, [0.14, 0.9, 0.64]);
  const procLantern = new THREE.Group();
  part(procLantern, cone(0.14, 0.12, 5), iron, [0, -0.12, 0]);
  part(procLantern, oct(0.11), glow, [0, -0.26, 0]);
  part(procLantern, cyl(0.11, 0.08, 0.07, 5), iron, [0, -0.39, 0]);
  lanternPivot.add(procLantern);

  const preLantern = getPreloadedModel('cursed_lantern', 0.8);
  if (preLantern) {
    preLantern.scale.setScalar(0.55);
    preLantern.position.y = -0.28;
    lanternPivot.remove(procLantern);
    lanternPivot.add(preLantern);
  }
  rig.propPivot = lanternPivot;
  rig.emissiveMaterials.push(glow);
  return rig;
}

// 2. MALAKOR, THE CURSED BLACKSMITH (GLOWING FORGE + SCULTA/PROCEDURAL ANVIL)
function buildMalakorRig(def: NpcDefinition): NpcRig {
  const rig = createBaseRig(def, [0, 1.76, 0.02], [-0.46, 1.52, 0.04], [0.46, 1.52, 0.06], [-0.65, 1.85, 0.85], 6.8, 16);
  const iron = ps1Mat(0x3a3d42, { roughness: 0.45, metalness: 0.72 });
  const darkIron = ps1Mat(0x232528, { roughness: 0.55, metalness: 0.65 });
  const leather = ps1Mat(0x3b2419, { roughness: 0.92 });
  const tunic = ps1Mat(0x231d1b, { roughness: 0.95 });
  const skin = ps1Mat(0x6e5b52, { roughness: 0.88 });
  const wood = ps1Mat(0x3c291b, { roughness: 0.95 });
  const stone = ps1Mat(0x343538, { roughness: 0.95 });
  const ember = ps1Mat(0xff6b22, { emissive: 0xff4c0d, emissiveIntensity: 2.3, roughness: 0.4 });
  const hotSteel = ps1Mat(0xff9b38, { emissive: 0xff6214, emissiveIntensity: 1.9, metalness: 0.5, roughness: 0.35 });

  part(rig.bodyPivot, cyl(0.14, 0.12, 0.88), tunic, [-0.2, 0.44, 0]);
  part(rig.bodyPivot, cyl(0.14, 0.12, 0.88), tunic, [0.2, 0.44, 0]);
  part(rig.bodyPivot, box(0.64, 0.84, 0.42), leather, [0, 0.78, 0.04]);
  part(rig.bodyPivot, box(0.76, 0.68, 0.44), tunic, [0, 1.36, 0]);
  part(rig.bodyPivot, box(0.56, 0.66, 0.46), leather, [0, 1.34, 0.02]);
  part(rig.bodyPivot, dodec(0.24), iron, [-0.46, 1.56, 0], undefined, [1.1, 0.8, 1]);

  part(rig.headPivot, cyl(0.2, 0.23, 0.34, 7), darkIron, [0, 0.12, 0]);
  part(rig.headPivot, box(0.08, 0.2, 0.34), iron, [0, 0.25, 0]);
  part(rig.headPivot, box(0.06, 0.035, 0.04), ember, [-0.075, 0.14, 0.21]);
  part(rig.headPivot, box(0.06, 0.035, 0.04), ember, [0.075, 0.14, 0.21]);

  part(rig.leftArmPivot, cyl(0.11, 0.1, 0.62), skin, [0.08, -0.22, 0.24], [1.05, 0, -0.24]);
  part(rig.leftArmPivot, box(0.06, 0.05, 0.56), darkIron, [0.24, -0.44, 0.68], [0, -0.35, 0]);
  part(rig.leftArmPivot, box(0.09, 0.035, 0.62), hotSteel, [0.45, -0.48, 0.98], [0, -0.35, 0]);

  part(rig.rightArmPivot, cyl(0.12, 0.11, 0.64), skin, [-0.04, -0.18, 0.26], [1.15, 0, 0.16]);
  part(rig.rightArmPivot, cyl(0.032, 0.035, 0.62, 5), wood, [-0.14, -0.24, 0.64], [Math.PI * 0.45, 0, 0]);
  part(rig.rightArmPivot, box(0.18, 0.18, 0.34), iron, [-0.14, -0.26, 0.9]);

  // Anvil Station: procedural fallback + async Sculta `prop_anvil.glb` swap
  const anvilAnchor = pivot(rig.root, [0.04, 0, 1.05]);
  const stump = part(anvilAnchor, cyl(0.42, 0.48, 0.62, 7), wood, [0, 0.31, 0]);
  const procAnvil = pivot(anvilAnchor, [0, 0.62, 0]);
  part(procAnvil, box(0.56, 0.16, 0.36), darkIron, [0, 0.08, 0]);
  part(procAnvil, box(0.36, 0.16, 0.24), darkIron, [0, 0.22, 0]);
  part(procAnvil, box(0.76, 0.16, 0.34), iron, [0, 0.36, 0]);
  part(procAnvil, cone(0.15, 0.44, 5), iron, [0.56, 0.36, 0], [0, 0, -Math.PI * 0.5]);

  void loadOptionalModel('prop_anvil', 0.8).then((glb) => {
    if (!glb) return;
    const b = new THREE.Box3().setFromObject(glb);
    const sz = b.getSize(new THREE.Vector3());
    const ctr = b.getCenter(new THREE.Vector3());
    const s = 1.05 / Math.max(sz.x, sz.y, sz.z, 0.01);
    glb.scale.setScalar(s);
    glb.position.set(-ctr.x * s, -b.min.y * s, -ctr.z * s);
    anvilAnchor.remove(stump, procAnvil);
    anvilAnchor.add(glb);
  });

  // Glowing Cinder Forge Hearth
  const forge = pivot(rig.root, [-1.32, 0, 0.42]);
  part(forge, box(1.18, 0.96, 1.05), stone, [0, 0.48, 0]);
  part(forge, box(0.78, 1.35, 0.38), stone, [0, 1.56, -0.32]);
  part(forge, dodec(0.42), ember, [0, 0.98, 0.05], undefined, [1.15, 0.45, 0.95]);

  const sparks = createForgeSparks();
  rig.root.add(sparks.points);
  rig.propPivot = anvilAnchor;
  rig.forgeSparks = sparks;
  rig.emissiveMaterials.push(ember, hotSteel);
  return rig;
}

// 3. THE MIRE CRONE — SWAMP ORACLE
function buildMireCroneRig(def: NpcDefinition): NpcRig {
  const rig = createBaseRig(def, [0, 1.48, 0.24], [-0.32, 1.28, 0.16], [0.32, 1.28, 0.18], [0.12, 1.2, 0.88], 5.4);
  const robe = ps1Mat(0x1f3028, { roughness: 0.96 });
  const shawl = ps1Mat(0x2d4236, { roughness: 0.94 });
  const bone = ps1Mat(0xb8ae95, { roughness: 0.82 });
  const bogGlow = ps1Mat(0x52e6aa, { emissive: 0x26c989, emissiveIntensity: 2.0, roughness: 0.35 });

  part(rig.bodyPivot, cyl(0.24, 0.58, 1.0, 7), robe, [0, 0.5, 0]);
  part(rig.bodyPivot, cyl(0.24, 0.3, 0.54), robe, [0, 1.18, 0.12], [0.32, 0, 0]);
  part(rig.bodyPivot, cone(0.48, 0.42, 7), shawl, [0, 1.3, 0.08], [0.25, 0, 0]);

  part(rig.headPivot, dodec(0.16), ps1Mat(0x0d1412), [0, 0, 0]);
  part(rig.headPivot, cone(0.32, 0.52), robe, [0, 0.12, -0.06], [-0.38, 0, 0]);
  for (const sx of [-1, 1]) {
    part(rig.headPivot, box(0.045, 0.032, 0.04), bogGlow, [sx * 0.065, 0.02, 0.15]);
    part(rig.headPivot, cyl(0.015, 0.032, 0.54, 5), bone, [sx * 0.22, 0.34, -0.02], [0.12, 0, -sx * 0.42]);
  }

  part(rig.leftArmPivot, cyl(0.03, 0.048, 2.05, 5), ps1Mat(0x3a2d22), [-0.14, -0.26, 0.26], [0, 0, 0.08]);
  const charmPivot = pivot(rig.leftArmPivot, [-0.22, 0.74, 0.3]);
  part(charmPivot, oct(0.12), bogGlow, [0, -0.14, 0]);

  part(rig.rightArmPivot, cyl(0.075, 0.11, 0.52, 5), shawl, [-0.04, -0.16, 0.22], [1.0, 0, -0.2]);
  const cauldronAnchor = pivot(rig.root, [0.12, 0, 0.88]);
  const procCauldron = part(cauldronAnchor, cyl(0.36, 0.28, 0.44, 7), ps1Mat(0x252d2a), [0, 0.22, 0]);
  part(cauldronAnchor, cyl(0.3, 0.3, 0.06, 7), bogGlow, [0, 0.43, 0]);

  void loadOptionalModel('prop_cauldron', 0.8).then((glb) => {
    if (!glb) return;
    const b = new THREE.Box3().setFromObject(glb);
    const sz = b.getSize(new THREE.Vector3());
    const ctr = b.getCenter(new THREE.Vector3());
    const s = 0.78 / Math.max(sz.x, sz.y, sz.z, 0.01);
    glb.scale.setScalar(s);
    glb.position.set(-ctr.x * s, -b.min.y * s, -ctr.z * s);
    cauldronAnchor.remove(procCauldron);
    cauldronAnchor.add(glb);
  });

  rig.propPivot = charmPivot;
  rig.emissiveMaterials.push(bogGlow);
  return rig;
}

// 4. SER CORVUS, SPECTRAL SENTINEL
function buildCorvusRig(def: NpcDefinition): NpcRig {
  const rig = createBaseRig(def, [0, 1.88, 0.02], [-0.38, 1.62, 0.06], [0.38, 1.62, 0.06], [0, 1.85, 0.45], 5.6, 15);
  const ghostPlate = ps1Mat(0x52dcff, {
    emissive: 0x1ba8cc,
    emissiveIntensity: 0.9,
    transparent: true,
    opacity: 0.66,
    roughness: 0.35,
    metalness: 0.45,
  });
  const ghostCape = ps1Mat(0x2d94b5, {
    emissive: 0x136a88,
    emissiveIntensity: 0.65,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ghostBright = ps1Mat(0xbdf8ff, {
    emissive: 0x5ce8ff,
    emissiveIntensity: 2.1,
    transparent: true,
    opacity: 0.85,
  });

  part(rig.root, cyl(0.72, 0.86, 0.16), ps1Mat(0x323742, { roughness: 0.95 }), [0, 0.08, 0]);
  part(rig.bodyPivot, cyl(0.11, 0.09, 0.94), ghostPlate, [-0.17, 0.62, 0]);
  part(rig.bodyPivot, cyl(0.11, 0.09, 0.94), ghostPlate, [0.17, 0.62, 0]);
  part(rig.bodyPivot, cyl(0.32, 0.24, 0.72, 7), ghostPlate, [0, 1.42, 0]);
  part(rig.bodyPivot, dodec(0.19), ghostPlate, [-0.42, 1.66, 0]);
  part(rig.bodyPivot, dodec(0.19), ghostPlate, [0.42, 1.66, 0]);
  part(rig.bodyPivot, new THREE.PlaneGeometry(0.84, 1.38, 2, 3), ghostCape, [0, 1.12, -0.26], [0.14, 0, 0]);

  part(rig.headPivot, cyl(0.17, 0.2, 0.34), ghostPlate, [0, 0.12, 0]);
  part(rig.headPivot, cone(0.12, 0.28, 4), ghostBright, [0, 0.32, -0.02]);
  part(rig.headPivot, box(0.22, 0.045, 0.05), ghostBright, [0, 0.14, 0.17]);

  part(rig.leftArmPivot, cyl(0.085, 0.075, 0.64, 5), ghostPlate, [0.18, -0.22, 0.22], [0.75, 0, 0.52]);
  part(rig.rightArmPivot, cyl(0.085, 0.075, 0.64, 5), ghostPlate, [-0.18, -0.22, 0.22], [0.75, 0, -0.52]);

  const sword = pivot(rig.bodyPivot, [0, 0.16, 0.44]);
  part(sword, box(0.12, 1.24, 0.035), ghostBright, [0, 0.62, 0]);
  part(sword, box(0.5, 0.07, 0.09), ghostPlate, [0, 1.24, 0]);
  part(sword, cyl(0.035, 0.035, 0.34, 5), ghostPlate, [0, 1.44, 0]);
  part(sword, oct(0.08), ghostBright, [0, 1.64, 0]);

  const wisps: THREE.Mesh[] = [];
  const wispGeo = oct(0.07);
  for (let i = 0; i < 4; i++) {
    const w = new THREE.Mesh(wispGeo, ghostBright);
    rig.root.add(w);
    wisps.push(w);
  }

  rig.propPivot = sword;
  rig.spectralWisps = wisps;
  rig.ghostMaterials = [ghostPlate, ghostCape, ghostBright];
  rig.emissiveMaterials.push(ghostBright);
  return rig;
}

export function buildNpcRig(def: NpcDefinition): NpcRig {
  switch (def.id) {
    case 'veyra':
      return buildVeyraRig(def);
    case 'malakor':
      return buildMalakorRig(def);
    case 'mire_crone':
      return buildMireCroneRig(def);
    case 'corvus':
      return buildCorvusRig(def);
  }
}
