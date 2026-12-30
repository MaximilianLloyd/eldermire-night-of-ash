import * as THREE from 'three';
import { applyPS1Material } from '../postprocess';
import { clamp, lerp, type SeededRNG } from '../rng';
import {
  NIGHT_EVENT_CONFIG as CFG,
  NIGHT_EVENT_DEFS as DEFS,
  sampleTerrainHeight,
  type NightEventTerrain,
} from './nightEventDefs';

export interface NightEventAssetPool {
  octa: THREE.OctahedronGeometry;
  sphere: THREE.SphereGeometry;
  cone: THREE.ConeGeometry;
  pillar: THREE.CylinderGeometry;
  ring: THREE.RingGeometry;
  innerRing: THREE.RingGeometry;
  disc: THREE.CircleGeometry;
  craterMat: THREE.MeshLambertMaterial;
  obeliskMat: THREE.MeshLambertMaterial;
}

export interface FloatingMote {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  angle: number;
  radius: number;
  height: number;
  speed: number;
  phase: number;
  age: number;
  maxAge: number;
}

export interface StarfallVisual {
  group: THREE.Group;
  mats: THREE.Material[];
  light: THREE.PointLight;
  cometGroup: THREE.Group;
  cometStart: THREE.Vector3;
  beaconGroup: THREE.Group;
  pillarMesh: THREE.Mesh;
  pillarMat: THREE.MeshBasicMaterial;
  crystalMesh: THREE.Mesh;
  shockMesh: THREE.Mesh;
  shockMat: THREE.MeshBasicMaterial;
  shards: FloatingMote[];
}

export interface PyreVisual {
  group: THREE.Group;
  mats: THREE.Material[];
  light: THREE.PointLight;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  progressRing: THREE.Mesh;
  columnMesh: THREE.Mesh;
  columnMat: THREE.MeshBasicMaterial;
  shockMesh: THREE.Mesh;
  shockMat: THREE.MeshBasicMaterial;
  obeliskTips: THREE.MeshBasicMaterial[];
  motes: FloatingMote[];
}

export interface WispVisual {
  group: THREE.Group;
  mats: THREE.Material[];
  light: THREE.PointLight;
  wispGroup: THREE.Group;
  haloMesh: THREE.Mesh;
  cageRing: THREE.Mesh;
  crumbs: FloatingMote[];
}

const UP_VEC = new THREE.Vector3(0, 1, 0);
const SCRATCH_DIR = new THREE.Vector3();
const SCRATCH_NORM = new THREE.Vector3();

function makeAdditiveMat(color: number, opacity: number, doubleSide = false): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
}

function alignToGround(terrain: NightEventTerrain, obj: THREE.Object3D, x: number, z: number): void {
  obj.rotation.set(-Math.PI / 2, 0, 0);
  if (typeof terrain.getNormal === 'function') {
    terrain.getNormal(x, z, SCRATCH_NORM);
    obj.quaternion.setFromUnitVectors(UP_VEC, SCRATCH_NORM);
    obj.rotateX(-Math.PI / 2);
  }
}

export function createNightEventAssets(): NightEventAssetPool {
  return {
    octa: new THREE.OctahedronGeometry(1, 0),
    sphere: new THREE.SphereGeometry(1, 8, 6),
    cone: new THREE.ConeGeometry(1, 1, 7, 1, true),
    pillar: new THREE.CylinderGeometry(0.65, 1.15, 1, 10, 1, true),
    ring: new THREE.RingGeometry(0.84, 1.0, 24),
    innerRing: new THREE.RingGeometry(0.56, 0.72, 20),
    disc: new THREE.CircleGeometry(1, 18),
    craterMat: applyPS1Material(new THREE.MeshLambertMaterial({ color: 0x161922 }), 0.5),
    obeliskMat: applyPS1Material(new THREE.MeshLambertMaterial({ color: 0x241d2e }), 0.6),
  };
}

export function disposeNightEventAssets(a: NightEventAssetPool): void {
  a.octa.dispose();
  a.sphere.dispose();
  a.cone.dispose();
  a.pillar.dispose();
  a.ring.dispose();
  a.innerRing.dispose();
  a.disc.dispose();
  a.craterMat.dispose();
  a.obeliskMat.dispose();
}

export function buildStarfallVisual(
  id: string,
  pos: THREE.Vector3,
  yaw: number,
  assets: NightEventAssetPool,
  rng: SeededRNG,
  terrain: NightEventTerrain,
): StarfallVisual {
  const def = DEFS.astral_starfall;
  const group = new THREE.Group();
  group.name = id;
  const mats: THREE.Material[] = [];

  const cometGroup = new THREE.Group();
  const coreMat = makeAdditiveMat(0xe8fbff, 1.0);
  const comaMat = makeAdditiveMat(def.accentHex, 0.58);
  const tailMat = makeAdditiveMat(def.secondaryHex, 0.45, true);
  mats.push(coreMat, comaMat, tailMat);

  const cometCore = new THREE.Mesh(assets.octa, coreMat);
  cometCore.scale.setScalar(0.85);
  const cometComa = new THREE.Mesh(assets.sphere, comaMat);
  cometComa.scale.setScalar(1.65);
  const cometTail = new THREE.Mesh(assets.cone, tailMat);
  cometTail.scale.set(1.25, 13.5, 1.25);
  cometTail.position.y = 6.75;
  cometGroup.add(cometCore, cometComa, cometTail);

  const lat = yaw + rng.range(0.6, 1.4) * (rng.chance(0.5) ? 1 : -1);
  const cometStart = new THREE.Vector3(
    pos.x + Math.cos(lat) * CFG.cometLateralOffset,
    pos.y + CFG.cometStartAltitude,
    pos.z + Math.sin(lat) * CFG.cometLateralOffset,
  );
  cometGroup.position.copy(cometStart);
  SCRATCH_DIR.subVectors(cometStart, pos).normalize();
  cometGroup.quaternion.setFromUnitVectors(UP_VEC, SCRATCH_DIR);
  group.add(cometGroup);

  const beaconGroup = new THREE.Group();
  beaconGroup.position.copy(pos);
  beaconGroup.visible = false;
  group.add(beaconGroup);

  const crater = new THREE.Mesh(assets.disc, assets.craterMat);
  crater.scale.setScalar(3.3);
  crater.position.y = 0.06;
  alignToGround(terrain, crater, pos.x, pos.z);

  const rimMat = makeAdditiveMat(def.accentHex, 0.65, true);
  const pillarMat = makeAdditiveMat(def.accentHex, 0.34, true);
  const crystalMat = makeAdditiveMat(0xd6f7ff, 0.92);
  const shockMat = makeAdditiveMat(def.secondaryHex, 0.85, true);
  mats.push(rimMat, pillarMat, crystalMat, shockMat);

  const rim = new THREE.Mesh(assets.ring, rimMat);
  rim.scale.setScalar(3.4);
  rim.position.y = 0.1;
  alignToGround(terrain, rim, pos.x, pos.z);

  const pillarMesh = new THREE.Mesh(assets.pillar, pillarMat);
  pillarMesh.scale.set(1.15, 34, 1.15);
  pillarMesh.position.y = 17;

  const crystalMesh = new THREE.Mesh(assets.octa, crystalMat);
  crystalMesh.scale.set(0.75, 1.45, 0.75);
  crystalMesh.position.y = 1.6;

  const shockMesh = new THREE.Mesh(assets.ring, shockMat);
  shockMesh.position.y = 0.14;
  alignToGround(terrain, shockMesh, pos.x, pos.z);
  beaconGroup.add(crater, rim, pillarMesh, crystalMesh, shockMesh);

  const shards: FloatingMote[] = [];
  for (let i = 0; i < 5; i++) {
    const sMat = makeAdditiveMat(i % 2 === 0 ? def.accentHex : def.secondaryHex, 0.88);
    mats.push(sMat);
    const mesh = new THREE.Mesh(assets.octa, sMat);
    mesh.scale.set(0.24, 0.42, 0.24);
    beaconGroup.add(mesh);
    shards.push({
      mesh, mat: sMat, angle: (i / 5) * Math.PI * 2, radius: 1.55 + (i % 2) * 0.45,
      height: 1.2 + i * 0.26, speed: 1.35 + i * 0.18, phase: i * 1.1, age: 0, maxAge: 1,
    });
  }

  const light = new THREE.PointLight(def.accentHex, 4.5, 28, 1.5);
  light.position.copy(cometStart);
  group.add(light);

  return { group, mats, light, cometGroup, cometStart, beaconGroup, pillarMesh, pillarMat, crystalMesh, shockMesh, shockMat, shards };
}

export function buildPyreVisual(
  id: string,
  pos: THREE.Vector3,
  assets: NightEventAssetPool,
  rng: SeededRNG,
  terrain: NightEventTerrain,
): PyreVisual {
  const def = DEFS.cursed_pyre_ambush;
  const r = CFG.pyreCircleRadius;
  const group = new THREE.Group();
  group.name = id;
  group.position.copy(pos);
  const mats: THREE.Material[] = [];

  const outerMat = makeAdditiveMat(def.accentHex, 0.78, true);
  const innerMat = makeAdditiveMat(def.secondaryHex, 0.62, true);
  const progMat = makeAdditiveMat(0xf0b8ff, 0.55, true);
  const columnMat = makeAdditiveMat(def.accentHex, 0.14, true);
  const shockMat = makeAdditiveMat(def.secondaryHex, 0.0, true);
  mats.push(outerMat, innerMat, progMat, columnMat, shockMat);

  const outerRing = new THREE.Mesh(assets.ring, outerMat);
  outerRing.scale.setScalar(r);
  outerRing.position.y = 0.1;
  alignToGround(terrain, outerRing, pos.x, pos.z);

  const innerRing = new THREE.Mesh(assets.innerRing, innerMat);
  innerRing.scale.setScalar(r * 0.76);
  innerRing.position.y = 0.12;
  alignToGround(terrain, innerRing, pos.x, pos.z);

  const progressRing = new THREE.Mesh(assets.ring, progMat);
  progressRing.scale.setScalar(0.5);
  progressRing.position.y = 0.15;
  alignToGround(terrain, progressRing, pos.x, pos.z);

  const columnMesh = new THREE.Mesh(assets.pillar, columnMat);
  columnMesh.scale.set(r * 0.55, 8, r * 0.55);
  columnMesh.position.y = 4;

  const shockMesh = new THREE.Mesh(assets.ring, shockMat);
  shockMesh.position.y = 0.18;
  alignToGround(terrain, shockMesh, pos.x, pos.z);
  group.add(outerRing, innerRing, progressRing, columnMesh, shockMesh);

  const obeliskTips: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const ox = Math.cos(a) * (r - 0.35);
    const oz = Math.sin(a) * (r - 0.35);
    const dy = sampleTerrainHeight(terrain, pos.x + ox, pos.z + oz) - pos.y;

    const spire = new THREE.Mesh(assets.cone, assets.obeliskMat);
    spire.scale.set(0.42, 2.35, 0.42);
    spire.position.set(ox, dy + 1.15, oz);
    const tipMat = makeAdditiveMat(def.accentHex, 0.7);
    mats.push(tipMat);
    obeliskTips.push(tipMat);
    const tip = new THREE.Mesh(assets.octa, tipMat);
    tip.scale.setScalar(0.24);
    tip.position.set(ox, dy + 2.55, oz);
    group.add(spire, tip);
  }

  const motes: FloatingMote[] = [];
  for (let i = 0; i < 16; i++) {
    const mMat = makeAdditiveMat(i % 3 === 0 ? def.secondaryHex : def.accentHex, 0.85);
    mats.push(mMat);
    const mesh = new THREE.Mesh(assets.octa, mMat);
    mesh.scale.setScalar(0.14);
    group.add(mesh);
    motes.push({
      mesh, mat: mMat, angle: rng.range(0, Math.PI * 2), radius: rng.range(0.8, r * 0.92),
      height: rng.range(0.2, 5.5), speed: rng.range(1.6, 3.2), phase: rng.range(0, Math.PI * 2),
      age: rng.range(0, 2.4), maxAge: rng.range(1.8, 3.0),
    });
  }

  const light = new THREE.PointLight(def.accentHex, 3.8, 22, 1.5);
  light.position.set(0, 2.4, 0);
  group.add(light);

  return { group, mats, light, outerRing, innerRing, progressRing, columnMesh, columnMat, shockMesh, shockMat, obeliskTips, motes };
}

export function buildWispVisual(id: string, startPos: THREE.Vector3, assets: NightEventAssetPool): WispVisual {
  const def = DEFS.spectral_lantern_guide;
  const group = new THREE.Group();
  group.name = id;
  const mats: THREE.Material[] = [];

  const wispGroup = new THREE.Group();
  wispGroup.position.copy(startPos);
  group.add(wispGroup);

  const coreMat = makeAdditiveMat(0xfff9dd, 1.0);
  const haloMat = makeAdditiveMat(def.accentHex, 0.45);
  const cageMat = makeAdditiveMat(def.secondaryHex, 0.72, true);
  mats.push(coreMat, haloMat, cageMat);

  const core = new THREE.Mesh(assets.octa, coreMat);
  core.scale.set(0.28, 0.42, 0.28);
  const haloMesh = new THREE.Mesh(assets.sphere, haloMat);
  haloMesh.scale.setScalar(0.68);
  const cageRing = new THREE.Mesh(assets.ring, cageMat);
  cageRing.scale.setScalar(0.56);
  const light = new THREE.PointLight(def.accentHex, 3.4, 18, 1.5);
  wispGroup.add(core, haloMesh, cageRing, light);

  const crumbs: FloatingMote[] = [];
  for (let i = 0; i < 14; i++) {
    const cMat = makeAdditiveMat(def.accentHex, 0.0);
    mats.push(cMat);
    const mesh = new THREE.Mesh(assets.octa, cMat);
    mesh.scale.setScalar(0.14);
    mesh.visible = false;
    group.add(mesh);
    crumbs.push({
      mesh, mat: cMat, angle: 0, radius: 0, height: 0,
      speed: 0.8 + (i % 3) * 0.2, phase: i * 0.7, age: 99, maxAge: 6.2,
    });
  }

  return { group, mats, light, wispGroup, haloMesh, cageRing, crumbs };
}

export function animateStarfallIncoming(v: StarfallVisual, pos: THREE.Vector3, dt: number, t: number): boolean {
  v.cometGroup.position.lerpVectors(v.cometStart, pos, t * t * (1.2 - 0.2 * t));
  v.cometGroup.children[0]!.rotation.y += dt * 7;
  v.light.position.copy(v.cometGroup.position);
  v.light.intensity = 4.2 + t * 4.5;
  if (t >= 1) {
    v.cometGroup.visible = false;
    v.beaconGroup.visible = true;
    v.light.position.set(pos.x, pos.y + 2.6, pos.z);
    v.light.intensity = 8.5;
    return true;
  }
  return false;
}

export function animateStarfallActive(v: StarfallVisual, dt: number, age: number, shockAge: number): void {
  if (shockAge < 1.35) {
    const st = shockAge / 1.35;
    v.shockMesh.scale.setScalar(1.2 + st * 14);
    v.shockMat.opacity = (1 - st) * 0.85;
  } else {
    v.shockMesh.visible = false;
  }

  const pulse = 0.5 + 0.5 * Math.sin(age * 3.4);
  v.pillarMat.opacity = 0.22 + pulse * 0.16;
  v.pillarMesh.rotation.y += dt * 0.45;
  v.crystalMesh.rotation.y += dt * 1.9;
  v.crystalMesh.position.y = 1.65 + Math.sin(age * 2.6) * 0.26;
  v.light.intensity = lerp(v.light.intensity, 4.0 + pulse * 1.8, dt * 3);

  for (const s of v.shards) {
    s.angle += dt * s.speed;
    s.mesh.position.set(Math.cos(s.angle) * s.radius, s.height + Math.sin(age * 3 + s.phase) * 0.28, Math.sin(s.angle) * s.radius);
    s.mesh.rotation.y += dt * 2.5;
    s.mesh.rotation.x += dt * 1.4;
  }
}

export function animatePyreActive(v: PyreVisual, dt: number, age: number, progress: number, rng: SeededRNG): void {
  const r = CFG.pyreCircleRadius;
  const spin = 0.45 + progress * 1.65;
  v.outerRing.rotateZ(dt * spin);
  v.innerRing.rotateZ(-dt * spin * 1.4);
  v.progressRing.scale.setScalar(Math.max(0.35, r * progress));
  v.columnMat.opacity = 0.1 + progress * 0.34;
  const colH = 6 + progress * 16;
  v.columnMesh.scale.set(r * (0.25 + progress * 0.45), colH, r * (0.25 + progress * 0.45));
  v.columnMesh.position.y = colH * 0.5;

  const pulse = 0.5 + 0.5 * Math.sin(age * (4 + progress * 6));
  v.light.intensity = lerp(v.light.intensity, 3.2 + progress * 3.8 + pulse * 1.2, dt * 4);
  for (const tipMat of v.obeliskTips) tipMat.opacity = 0.5 + progress * 0.48;

  for (const m of v.motes) {
    m.age += dt;
    if (m.age >= m.maxAge) {
      m.age = 0;
      m.angle = rng.range(0, Math.PI * 2);
      m.radius = rng.range(0.6, r * 0.94);
    }
    const u = m.age / m.maxAge;
    const swirl = m.angle + u * (1.2 + progress * 2.2);
    const rad = m.radius * (1 - u * 0.35 * progress);
    m.mesh.position.set(Math.cos(swirl) * rad, 0.25 + u * (5.5 + progress * 6), Math.sin(swirl) * rad);
    m.mesh.rotation.y += dt * 4;
    m.mat.opacity = Math.sin(u * Math.PI) * (0.65 + progress * 0.35);
  }
}

export function spawnWispCrumb(v: WispVisual, cursor: number, x: number, groundY: number, z: number): number {
  const c = v.crumbs[cursor]!;
  c.mesh.position.set(x, groundY + 0.48, z);
  c.mesh.visible = true;
  c.age = 0;
  c.height = groundY + 0.48;
  return (cursor + 1) % v.crumbs.length;
}

export function animateWispActive(v: WispVisual, dt: number, age: number, pos: THREE.Vector3, orbitR: number): void {
  v.wispGroup.position.set(pos.x + Math.cos(age * 2.8) * orbitR, pos.y, pos.z + Math.sin(age * 2.8) * orbitR);
  v.cageRing.rotation.y += dt * 2.2;
  v.cageRing.rotation.x = Math.sin(age * 1.9) * 0.7;
  v.haloMesh.scale.setScalar(0.62 + 0.14 * Math.sin(age * 5.2));
  v.light.intensity = 3.0 + 0.9 * Math.sin(age * 4.5);

  for (const c of v.crumbs) {
    if (!c.mesh.visible) continue;
    c.age += dt;
    if (c.age >= c.maxAge) {
      c.mesh.visible = false;
      c.mat.opacity = 0;
      continue;
    }
    const u = c.age / c.maxAge;
    c.mesh.position.y = c.height + Math.sin(age * 3 + c.phase) * 0.12 + u * 0.45;
    c.mesh.rotation.y += dt * 2.0;
    c.mat.opacity = (1 - u) * 0.85;
  }
}

export function animateStarfallComplete(v: StarfallVisual, dt: number, t: number): void {
  const fade = clamp(1 - t, 0, 1);
  v.light.intensity = fade * 9.5;
  v.shockMesh.visible = true;
  v.shockMesh.scale.setScalar(1.8 + t * 14);
  v.shockMat.opacity = fade * 0.85;
  v.crystalMesh.position.y += dt * 4.5;
  v.crystalMesh.rotation.y += dt * 8;
  v.pillarMat.opacity = fade * 0.65;
  for (const s of v.shards) {
    s.angle += dt * 6;
    s.radius += dt * 3.8;
    s.mesh.position.set(Math.cos(s.angle) * s.radius, s.height + t * 5, Math.sin(s.angle) * s.radius);
    s.mat.opacity = fade;
  }
}

export function animatePyreComplete(v: PyreVisual, dt: number, t: number): void {
  const fade = clamp(1 - t, 0, 1);
  v.light.intensity = fade * 9.5;
  v.shockMesh.scale.setScalar(2 + t * 18);
  v.shockMat.opacity = fade * 0.9;
  v.columnMat.opacity = fade * 0.55;
  for (const m of v.motes) {
    m.mesh.position.y += dt * 7.5;
    m.mat.opacity = fade;
  }
}

export function animateWispComplete(v: WispVisual, dt: number, t: number): void {
  const fade = clamp(1 - t, 0, 1);
  v.light.intensity = fade * 9.0;
  v.wispGroup.position.y += dt * 4.8;
  v.wispGroup.scale.setScalar(1 + t * 1.4);
  v.cageRing.rotation.y += dt * 9;
  for (const c of v.crumbs) c.mat.opacity *= fade;
}
