import * as THREE from 'three';
import { PLAYER_CONSTANTS, RARITY_HEX } from './config';
import type { DamageEvent, ItemRarity, WeaponDef } from './types';
import { buildWeaponMesh } from './weapons';
import { applyPS1Material } from './postprocess';

type ParticleKind = 'additive' | 'solid';
type ParticleShape = 'cube' | 'octa' | 'tetra';

interface ActiveParticle {
  kind: ParticleKind;
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial | THREE.MeshLambertMaterial;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  drag: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  baseScaleX: number;
  baseScaleY: number;
  baseScaleZ: number;
  baseOpacity: number;
  age: number;
  maxAge: number;
  growQuickly: boolean;
}

interface ActiveSlashArc {
  pivot: THREE.Group;
  outerMesh: THREE.Mesh;
  outerMat: THREE.MeshBasicMaterial;
  coreMesh: THREE.Mesh | null;
  coreMat: THREE.MeshBasicMaterial | null;
  startAngle: number;
  endAngle: number;
  reachScale: number;
  heightScale: number;
  baseOpacity: number;
  age: number;
  duration: number;
}

interface ActiveRingWave {
  group: THREE.Group;
  primaryMesh: THREE.Mesh;
  primaryMat: THREE.MeshBasicMaterial;
  secondaryMesh: THREE.Mesh | null;
  secondaryMat: THREE.MeshBasicMaterial | null;
  startRadius: number;
  maxRadius: number;
  billboard: boolean;
  spinSpeed: number;
  baseOpacity: number;
  age: number;
  duration: number;
}

interface ActiveStarBurst {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  startScale: number;
  endScale: number;
  spinSpeed: number;
  rollAngle: number;
  age: number;
  duration: number;
}

interface ActiveSoulWisp {
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  haloMesh: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  haloMat: THREE.MeshBasicMaterial;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  color: number;
  age: number;
  homingDelay: number;
  trailTimer: number;
  swirlPhase: number;
  swirlSign: number;
}

interface ActiveProjectile {
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  auraMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  materials: THREE.Material[];
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  damage: number;
  color: number;
  radius: number;
  enemyId: string;
  enemyName: string;
  age: number;
  maxAge: number;
  trailTimer: number;
  phase: number;
}

interface TrackedLootDrop {
  group: THREE.Group;
  itemPivot: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  outerBeamMat: THREE.MeshBasicMaterial;
  coreBeamMat: THREE.MeshBasicMaterial;
  satellites: THREE.Group | null;
  ownedMaterials: THREE.Material[];
  ownedGeometries: THREE.BufferGeometry[];
  rarity: ItemRarity;
  rarityHex: number;
  hasWeapon: boolean;
  baseBeamOpacity: number;
  phase: number;
  moteTimer: number;
  moteInterval: number;
}

interface FloatingDamageItem {
  el: HTMLDivElement;
  worldPos: THREE.Vector3;
  age: number;
  duration: number;
  riseWorldSpeed: number;
  driftScreenX: number;
  peakScale: number;
  settleScale: number;
}

interface ParticleSpawnParams {
  kind: ParticleKind;
  shape: ParticleShape;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  drag: number;
  color: number;
  scaleX: number;
  scaleY?: number;
  scaleZ?: number;
  opacity?: number;
  maxAge: number;
  spin?: number;
  growQuickly?: boolean;
}

const MAX_ACTIVE_PARTICLES = 360;
const MAX_FLOATING_TEXTS = 48;
const FLOATING_TEXT_DURATION = 0.85;

const LOOT_RARITY_CONFIG: Record<
  ItemRarity,
  { beamHeight: number; beamOpacity: number; moteInterval: number; hasSatellites: boolean }
> = {
  common: { beamHeight: 3.4, beamOpacity: 0.24, moteInterval: 0.62, hasSatellites: false },
  uncommon: { beamHeight: 4.3, beamOpacity: 0.30, moteInterval: 0.48, hasSatellites: false },
  rare: { beamHeight: 5.3, beamOpacity: 0.37, moteInterval: 0.36, hasSatellites: true },
  epic: { beamHeight: 6.5, beamOpacity: 0.43, moteInterval: 0.26, hasSatellites: true },
  legendary: { beamHeight: 7.8, beamOpacity: 0.50, moteInterval: 0.18, hasSatellites: true },
};

const BLOOD_PALETTE = [0x6e0b10, 0x8f1018, 0xb01721, 0x45060a];
const BONE_PALETTE = [0xdcd2bc, 0xc2b69c, 0x9b907d, 0xede5d3];
const SPECTRAL_PALETTE = [0x68f0df, 0x9cfcf0, 0x3ec2d1];
const PARRY_PALETTE = [0xffd86b, 0xfff3c4, 0x7ef7eb, 0xb8fff8];

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function tintTowardWhite(hex: number, factor: number, out: THREE.Color): number {
  out.setHex(hex);
  out.r = out.r + (1 - out.r) * factor;
  out.g = out.g + (1 - out.g) * factor;
  out.b = out.b + (1 - out.b) * factor;
  return out.getHex();
}

function buildSlashCrescentGeometry(
  arcSpan: number,
  bandWidth: number,
  ridgeY: number,
  segments = 16
): THREE.BufferGeometry {
  const sliceCount = segments + 1;
  const positions = new Float32Array(sliceCount * 3 * 3);
  const colors = new Float32Array(sliceCount * 3 * 3);
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const theta = (u - 0.5) * arcSpan;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    const arch = Math.max(0, Math.sin(u * Math.PI));
    const widthFactor = Math.pow(arch, 0.62);
    const tipFade = Math.pow(arch, 0.35);

    const rOuter = 0.91 + 0.09 * Math.sqrt(arch);
    const rInner = Math.max(0.18, rOuter - bandWidth * widthFactor);
    const rMid = rInner + (rOuter - rInner) * 0.64;

    const baseVert = i * 3;
    const pOff = baseVert * 3;

    // Inner trailing edge
    positions[pOff] = sinT * rInner;
    positions[pOff + 1] = 0;
    positions[pOff + 2] = cosT * rInner;
    const innerLum = 0.12 * tipFade;
    colors[pOff] = innerLum;
    colors[pOff + 1] = innerLum;
    colors[pOff + 2] = innerLum;

    // Raised mid ridge (keeps silhouette readable from shallow angles)
    positions[pOff + 3] = sinT * rMid;
    positions[pOff + 4] = ridgeY * widthFactor;
    positions[pOff + 5] = cosT * rMid;
    const midLum = 0.85 * tipFade;
    colors[pOff + 3] = midLum;
    colors[pOff + 4] = midLum;
    colors[pOff + 5] = midLum;

    // Razor outer edge
    positions[pOff + 6] = sinT * rOuter;
    positions[pOff + 7] = 0;
    positions[pOff + 8] = cosT * rOuter;
    const outerLum = 1.0 * tipFade;
    colors[pOff + 6] = outerLum;
    colors[pOff + 7] = outerLum;
    colors[pOff + 8] = outerLum;

    if (i < segments) {
      const a = baseVert;
      const b = baseVert + 3;
      indices.push(a, a + 1, b + 1, a, b + 1, b);
      indices.push(a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildStarBurstGeometry(): THREE.BufferGeometry {
  const rays = 8;
  const outerCount = rays * 2; // alternating tips and valleys
  const positions = new Float32Array((outerCount + 1) * 3);
  const colors = new Float32Array((outerCount + 1) * 3);
  const indices: number[] = [];

  // Center vertex
  positions[0] = 0;
  positions[1] = 0;
  positions[2] = 0;
  colors[0] = 1;
  colors[1] = 1;
  colors[2] = 1;

  for (let k = 0; k < outerCount; k++) {
    const angle = (k / outerCount) * Math.PI * 2;
    const isTip = k % 2 === 0;
    const isPrimary = k % 4 === 0;
    const radius = isTip ? (isPrimary ? 1.0 : 0.64) : 0.12;
    const lum = isTip ? 0.28 : 0.9;

    const vIdx = k + 1;
    positions[vIdx * 3] = Math.cos(angle) * radius;
    positions[vIdx * 3 + 1] = Math.sin(angle) * radius;
    positions[vIdx * 3 + 2] = 0;

    colors[vIdx * 3] = lum;
    colors[vIdx * 3 + 1] = lum;
    colors[vIdx * 3 + 2] = lum;

    const nextIdx = k === outerCount - 1 ? 1 : vIdx + 1;
    indices.push(0, vIdx, nextIdx);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildFadedCylinderGeometry(
  topRadius: number,
  bottomRadius: number,
  radialSegments: number,
  heightSegments: number
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(
    topRadius,
    bottomRadius,
    1.0,
    radialSegments,
    heightSegments,
    true
  );
  geo.translate(0, 0.5, 0);

  const posAttr = geo.getAttribute('position');
  const colors = new Float32Array(posAttr.count * 3);
  for (let i = 0; i < posAttr.count; i++) {
    const y = clamp(posAttr.getY(i), 0, 1);
    const fade = Math.pow(1 - y, 1.65);
    colors[i * 3] = fade;
    colors[i * 3 + 1] = fade;
    colors[i * 3 + 2] = fade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

export class VfxSystem {
  private readonly scene: THREE.Scene;
  private readonly overlayContainer: HTMLElement;
  private readonly vfxRoot: THREE.Group;

  // Shared cached unit geometries (zero per-effect geometry GC)
  private readonly geoCube: THREE.BoxGeometry;
  private readonly geoOcta: THREE.OctahedronGeometry;
  private readonly geoTetra: THREE.TetrahedronGeometry;
  private readonly geoRing: THREE.RingGeometry;
  private readonly geoRuneOctagon: THREE.RingGeometry;
  private readonly geoDisc: THREE.CircleGeometry;
  private readonly geoTorusFlat: THREE.TorusGeometry;
  private readonly geoTorusBillboard: THREE.TorusGeometry;
  private readonly geoStarBurst: THREE.BufferGeometry;
  private readonly geoBeamOuter: THREE.BufferGeometry;
  private readonly geoBeamCore: THREE.BufferGeometry;
  private readonly geoSlashLight: THREE.BufferGeometry;
  private readonly geoSlashHeavy: THREE.BufferGeometry;
  private readonly sharedGeometries: THREE.BufferGeometry[];

  // Pooled combat particles
  private readonly activeParticles: ActiveParticle[] = [];
  private readonly freeAdditiveParticles: ActiveParticle[] = [];
  private readonly freeSolidParticles: ActiveParticle[] = [];

  // Active combat effects
  private readonly slashArcs: ActiveSlashArc[] = [];
  private readonly ringWaves: ActiveRingWave[] = [];
  private readonly starBursts: ActiveStarBurst[] = [];
  private readonly soulWisps: ActiveSoulWisp[] = [];
  private readonly projectiles: ActiveProjectile[] = [];
  private readonly lootDrops: TrackedLootDrop[] = [];
  private readonly floatingTexts: FloatingDamageItem[] = [];

  // Single pre-attached flash light (avoids shader recompiles when parries/shockwaves fire)
  private readonly flashLight: THREE.PointLight;
  private flashTimer = 0;
  private flashDuration = 0.2;
  private flashPeakIntensity = 0;

  // Reusable scratch math objects (zero allocations in update loop)
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();
  private readonly tmpBox = new THREE.Box3();

  constructor(scene: THREE.Scene, overlayContainer: HTMLElement) {
    this.scene = scene;
    this.overlayContainer = overlayContainer;

    this.vfxRoot = new THREE.Group();
    this.vfxRoot.name = 'vfx-system-root';
    this.scene.add(this.vfxRoot);

    // Build shared cached geometries
    this.geoCube = new THREE.BoxGeometry(1, 1, 1);
    this.geoOcta = new THREE.OctahedronGeometry(0.55, 0);
    this.geoTetra = new THREE.TetrahedronGeometry(0.56, 0);

    this.geoRing = new THREE.RingGeometry(0.75, 1.0, 20);
    this.geoRing.rotateX(-Math.PI / 2);

    this.geoRuneOctagon = new THREE.RingGeometry(0.46, 0.57, 8);
    this.geoRuneOctagon.rotateX(-Math.PI / 2);

    this.geoDisc = new THREE.CircleGeometry(0.66, 10);
    this.geoDisc.rotateX(-Math.PI / 2);

    this.geoTorusFlat = new THREE.TorusGeometry(1.0, 0.085, 6, 22);
    this.geoTorusFlat.rotateX(Math.PI / 2);

    this.geoTorusBillboard = new THREE.TorusGeometry(1.0, 0.068, 6, 20);

    this.geoStarBurst = buildStarBurstGeometry();
    this.geoBeamOuter = buildFadedCylinderGeometry(0.16, 0.34, 8, 4);
    this.geoBeamCore = buildFadedCylinderGeometry(0.05, 0.14, 6, 3);
    this.geoSlashLight = buildSlashCrescentGeometry(Math.PI * 0.88, 0.38, 0.028, 16);
    this.geoSlashHeavy = buildSlashCrescentGeometry(Math.PI * 1.14, 0.52, 0.045, 18);

    this.sharedGeometries = [
      this.geoCube,
      this.geoOcta,
      this.geoTetra,
      this.geoRing,
      this.geoRuneOctagon,
      this.geoDisc,
      this.geoTorusFlat,
      this.geoTorusBillboard,
      this.geoStarBurst,
      this.geoBeamOuter,
      this.geoBeamCore,
      this.geoSlashLight,
      this.geoSlashHeavy,
    ];

    this.flashLight = new THREE.PointLight(0xfff0c0, 0, 15, 2);
    this.flashLight.position.set(0, -100, 0);
    this.vfxRoot.add(this.flashLight);
  }

  public spawnSlashArc(
    origin: THREE.Vector3,
    forward: THREE.Vector3,
    reach: number,
    color: number,
    isHeavy: boolean,
    comboIndex: number
  ): void {
    const safeReach = Math.max(0.85, reach);
    const fx = forward.lengthSq() > 1e-6 ? forward.x : 0;
    const fz = forward.lengthSq() > 1e-6 ? forward.z : -1;
    const yaw = Math.atan2(fx, fz);

    const step = ((comboIndex % 3) + 3) % 3;
    let roll = -0.34;
    let pitch = 0.08;
    let sweepDir = 1;
    let comboReachBoost = 1.0;

    if (step === 1) {
      roll = 0.44;
      pitch = -0.07;
      sweepDir = -1;
    } else if (step === 2) {
      roll = -1.08;
      pitch = 0.12;
      sweepDir = 1;
      comboReachBoost = 1.12;
    }

    if (isHeavy) {
      roll *= 0.85;
      comboReachBoost *= 1.14;
    }

    const pivot = new THREE.Group();
    pivot.position.copy(origin);
    pivot.rotation.order = 'YXZ';
    pivot.rotation.set(pitch, yaw, roll);

    const outerMat = new THREE.MeshBasicMaterial({
      color,
      vertexColors: true,
      transparent: true,
      opacity: isHeavy ? 0.96 : 0.82,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    applyPS1Material(outerMat, 0.55);

    const outerGeo = isHeavy ? this.geoSlashHeavy : this.geoSlashLight;
    const outerMesh = new THREE.Mesh(outerGeo, outerMat);
    outerMesh.renderOrder = 10;
    pivot.add(outerMesh);

    let coreMesh: THREE.Mesh | null = null;
    let coreMat: THREE.MeshBasicMaterial | null = null;
    if (isHeavy) {
      const brightHex = tintTowardWhite(color, 0.62, this.tmpColor);
      coreMat = new THREE.MeshBasicMaterial({
        color: brightHex,
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      applyPS1Material(coreMat, 0.55);
      coreMesh = new THREE.Mesh(this.geoSlashLight, coreMat);
      coreMesh.position.y = 0.015;
      coreMesh.scale.set(1.03, 1.0, 1.03);
      coreMesh.renderOrder = 11;
      pivot.add(coreMesh);
    }

    const sweepHalf = isHeavy ? 0.72 : 0.56;
    const startAngle = -sweepHalf * sweepDir;
    const endAngle = sweepHalf * sweepDir;
    outerMesh.rotation.y = startAngle;
    if (coreMesh) {
      coreMesh.rotation.y = startAngle;
    }

    const reachScale = safeReach * comboReachBoost;
    const heightScale = isHeavy ? 1.55 : 1.0;
    outerMesh.scale.set(reachScale * 0.75, heightScale, reachScale * 0.75);
    if (coreMesh) {
      coreMesh.scale.set(reachScale * 0.78, heightScale, reachScale * 0.78);
    }

    this.vfxRoot.add(pivot);

    this.slashArcs.push({
      pivot,
      outerMesh,
      outerMat,
      coreMesh,
      coreMat,
      startAngle,
      endAngle,
      reachScale,
      heightScale,
      baseOpacity: isHeavy ? 0.96 : 0.82,
      age: 0,
      duration: isHeavy ? 0.22 : 0.17,
    });

    // Heavy slashes kick off bright ember/steel sparks along the arc edge
    if (isHeavy) {
      const sparkCount = 8;
      const brightSpark = tintTowardWhite(color, 0.45, this.tmpColor);
      for (let i = 0; i < sparkCount; i++) {
        const u = (i + 0.5) / sparkCount;
        const arcAngle = yaw + (u - 0.5) * 1.6;
        const sx = origin.x + Math.sin(arcAngle) * safeReach * 0.92;
        const sz = origin.z + Math.cos(arcAngle) * safeReach * 0.92;
        const sy = origin.y + randRange(-0.22, 0.3);
        const outSpeed = randRange(2.4, 5.2);
        this.spawnParticle({
          kind: 'additive',
          shape: i % 2 === 0 ? 'octa' : 'cube',
          x: sx,
          y: sy,
          z: sz,
          vx: Math.sin(arcAngle) * outSpeed + randRange(-0.8, 0.8),
          vy: randRange(0.8, 2.8),
          vz: Math.cos(arcAngle) * outSpeed + randRange(-0.8, 0.8),
          gravity: -10.5,
          drag: 3.4,
          color: i % 3 === 0 ? brightSpark : color,
          scaleX: randRange(0.06, 0.11),
          maxAge: randRange(0.18, 0.34),
          spin: 9,
        });
      }
    }
  }

  public spawnHitSparks(pos: THREE.Vector3, color: number, count = 14): void {
    const safeCount = Math.max(0, Math.min(count, 48));
    const hotHex = tintTowardWhite(color, 0.58, this.tmpColor);

    // Quick impact core flash
    this.spawnParticle({
      kind: 'additive',
      shape: 'octa',
      x: pos.x,
      y: pos.y,
      z: pos.z,
      vx: 0,
      vy: 0.3,
      vz: 0,
      gravity: 0,
      drag: 0,
      color: hotHex,
      scaleX: 0.34,
      opacity: 0.95,
      maxAge: 0.09,
      spin: 12,
      growQuickly: true,
    });

    for (let i = 0; i < safeCount; i++) {
      const azimuth = Math.random() * Math.PI * 2;
      const elev = randRange(-0.25, 0.95);
      const speed = randRange(3.4, 9.6);
      const horiz = Math.cos(elev) * speed;
      const size = randRange(0.055, 0.13);
      const isHot = Math.random() < 0.36;

      this.spawnParticle({
        kind: 'additive',
        shape: i % 2 === 0 ? 'octa' : 'cube',
        x: pos.x + randRange(-0.1, 0.1),
        y: pos.y + randRange(-0.1, 0.1),
        z: pos.z + randRange(-0.1, 0.1),
        vx: Math.cos(azimuth) * horiz,
        vy: Math.sin(elev) * speed + randRange(1.2, 3.0),
        vz: Math.sin(azimuth) * horiz,
        gravity: -14.5,
        drag: 3.1,
        color: isHot ? hotHex : color,
        scaleX: size,
        scaleY: size * (i % 3 === 0 ? 1.7 : 1.0),
        scaleZ: size,
        opacity: 0.95,
        maxAge: randRange(0.22, 0.46),
        spin: 11,
      });
    }
  }

  public spawnBloodBurst(pos: THREE.Vector3, isUndead = false): void {
    if (!isUndead) {
      const dropletCount = 16;
      for (let i = 0; i < dropletCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = randRange(1.8, 6.2);
        const shade = BLOOD_PALETTE[i % BLOOD_PALETTE.length];
        const size = randRange(0.065, 0.145);

        this.spawnParticle({
          kind: 'solid',
          shape: i % 3 === 0 ? 'tetra' : 'cube',
          x: pos.x + randRange(-0.14, 0.14),
          y: pos.y + randRange(-0.12, 0.16),
          z: pos.z + randRange(-0.14, 0.14),
          vx: Math.cos(angle) * speed,
          vy: randRange(1.4, 4.6),
          vz: Math.sin(angle) * speed,
          gravity: -17.0,
          drag: 1.8,
          color: shade,
          scaleX: size,
          scaleY: size * randRange(0.8, 1.5),
          scaleZ: size,
          opacity: 0.96,
          maxAge: randRange(0.36, 0.68),
          spin: 8,
        });
      }
      return;
    }

    // Undead hit: pale splintering bone shards + rising spectral cyan wisps
    const boneCount = 10;
    for (let i = 0; i < boneCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = randRange(2.4, 6.8);
      const boneHex = BONE_PALETTE[i % BONE_PALETTE.length];
      const w = randRange(0.05, 0.095);

      this.spawnParticle({
        kind: 'solid',
        shape: i % 2 === 0 ? 'tetra' : 'cube',
        x: pos.x + randRange(-0.15, 0.15),
        y: pos.y + randRange(-0.1, 0.18),
        z: pos.z + randRange(-0.15, 0.15),
        vx: Math.cos(angle) * speed,
        vy: randRange(2.0, 5.0),
        vz: Math.sin(angle) * speed,
        gravity: -15.8,
        drag: 1.6,
        color: boneHex,
        scaleX: w,
        scaleY: w * randRange(1.6, 2.5),
        scaleZ: w,
        opacity: 0.98,
        maxAge: randRange(0.4, 0.72),
        spin: 13,
      });
    }

    const wispCount = 9;
    for (let i = 0; i < wispCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = randRange(1.1, 3.4);
      const cyanHex = SPECTRAL_PALETTE[i % SPECTRAL_PALETTE.length];
      const size = randRange(0.09, 0.17);

      this.spawnParticle({
        kind: 'additive',
        shape: 'octa',
        x: pos.x + randRange(-0.18, 0.18),
        y: pos.y + randRange(-0.08, 0.2),
        z: pos.z + randRange(-0.18, 0.18),
        vx: Math.cos(angle) * speed,
        vy: randRange(0.9, 2.6),
        vz: Math.sin(angle) * speed,
        gravity: 2.3, // buoyant eerie upward drift
        drag: 2.6,
        color: cyanHex,
        scaleX: size,
        opacity: 0.85,
        maxAge: randRange(0.45, 0.84),
        spin: 5,
      });
    }
  }

  public spawnParryFlash(pos: THREE.Vector3): void {
    // 1. Billboarded 8-point PS1/PS2 parry starburst
    const starMat = new THREE.MeshBasicMaterial({
      color: 0xfff3c4,
      vertexColors: true,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    applyPS1Material(starMat);
    const starMesh = new THREE.Mesh(this.geoStarBurst, starMat);
    starMesh.position.copy(pos);
    starMesh.scale.setScalar(0.28);
    starMesh.renderOrder = 14;
    this.vfxRoot.add(starMesh);

    this.starBursts.push({
      mesh: starMesh,
      material: starMat,
      startScale: 0.28,
      endScale: 2.55,
      spinSpeed: 5.5,
      rollAngle: randRange(-0.3, 0.3),
      age: 0,
      duration: 0.28,
    });

    // 2. Camera-facing cyan-gold parry shock ring
    const parryGroup = new THREE.Group();
    parryGroup.position.copy(pos);

    const innerMat = new THREE.MeshBasicMaterial({
      color: 0x9cfcf5,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    applyPS1Material(innerMat);
    const innerMesh = new THREE.Mesh(this.geoTorusBillboard, innerMat);
    innerMesh.renderOrder = 13;
    parryGroup.add(innerMesh);

    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xffd15c,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    applyPS1Material(outerMat);
    const outerMesh = new THREE.Mesh(this.geoTorusBillboard, outerMat);
    outerMesh.scale.setScalar(1.22);
    outerMesh.renderOrder = 12;
    parryGroup.add(outerMesh);

    this.vfxRoot.add(parryGroup);
    this.ringWaves.push({
      group: parryGroup,
      primaryMesh: innerMesh,
      primaryMat: innerMat,
      secondaryMesh: outerMesh,
      secondaryMat: outerMat,
      startRadius: 0.22,
      maxRadius: 2.35,
      billboard: true,
      spinSpeed: 3.4,
      baseOpacity: 0.96,
      age: 0,
      duration: 0.3,
    });

    // 3. Bright cyan-gold radial spark burst
    for (let i = 0; i < 26; i++) {
      const azimuth = Math.random() * Math.PI * 2;
      const elev = randRange(-0.45, 0.95);
      const speed = randRange(5.2, 13.5);
      const horiz = Math.cos(elev) * speed;
      const sparkHex = PARRY_PALETTE[i % PARRY_PALETTE.length];
      const size = randRange(0.075, 0.16);

      this.spawnParticle({
        kind: 'additive',
        shape: i % 3 === 0 ? 'cube' : 'octa',
        x: pos.x + randRange(-0.08, 0.08),
        y: pos.y + randRange(-0.08, 0.08),
        z: pos.z + randRange(-0.08, 0.08),
        vx: Math.cos(azimuth) * horiz,
        vy: Math.sin(elev) * speed + randRange(0.8, 2.6),
        vz: Math.sin(azimuth) * horiz,
        gravity: -8.5,
        drag: 3.4,
        color: sparkHex,
        scaleX: size,
        scaleY: size * (i % 2 === 0 ? 1.85 : 1.0),
        scaleZ: size,
        opacity: 1.0,
        maxAge: randRange(0.28, 0.6),
        spin: 14,
      });
    }

    // 4. Momentary bright flash light in the dark forest
    this.triggerFlashLight(pos, 0xffe49c, 7.0, 0.24);
  }

  public spawnShockwave(pos: THREE.Vector3, maxRadius: number, color: number): void {
    const safeRadius = Math.max(0.8, maxRadius);
    const waveGroup = new THREE.Group();
    waveGroup.position.set(pos.x, pos.y + 0.09, pos.z);

    const torusMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    applyPS1Material(torusMat);
    const torusMesh = new THREE.Mesh(this.geoTorusFlat, torusMat);
    torusMesh.renderOrder = 9;
    waveGroup.add(torusMesh);

    const wakeHex = tintTowardWhite(color, 0.42, this.tmpColor);
    const wakeMat = new THREE.MeshBasicMaterial({
      color: wakeHex,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    applyPS1Material(wakeMat);
    const wakeMesh = new THREE.Mesh(this.geoRing, wakeMat);
    wakeMesh.position.y = -0.02;
    wakeMesh.scale.setScalar(1.06);
    wakeMesh.renderOrder = 8;
    waveGroup.add(wakeMesh);

    this.vfxRoot.add(waveGroup);

    this.ringWaves.push({
      group: waveGroup,
      primaryMesh: torusMesh,
      primaryMat: torusMat,
      secondaryMesh: wakeMesh,
      secondaryMat: wakeMat,
      startRadius: 0.24,
      maxRadius: safeRadius,
      billboard: false,
      spinSpeed: 1.1,
      baseOpacity: 0.94,
      age: 0,
      duration: clamp(0.32 + safeRadius * 0.028, 0.36, 0.62),
    });

    // Ground-skimming shock sparks
    const rimSparks = Math.min(18, Math.max(8, Math.round(safeRadius * 2.5)));
    for (let i = 0; i < rimSparks; i++) {
      const angle = (i / rimSparks) * Math.PI * 2 + randRange(-0.14, 0.14);
      const speed = randRange(safeRadius * 1.35, safeRadius * 2.3);
      const size = randRange(0.06, 0.12);
      this.spawnParticle({
        kind: 'additive',
        shape: i % 2 === 0 ? 'octa' : 'cube',
        x: pos.x + Math.cos(angle) * 0.35,
        y: pos.y + 0.14,
        z: pos.z + Math.sin(angle) * 0.35,
        vx: Math.cos(angle) * speed,
        vy: randRange(1.0, 2.8),
        vz: Math.sin(angle) * speed,
        gravity: -11.0,
        drag: 3.0,
        color: i % 3 === 0 ? wakeHex : color,
        scaleX: size,
        opacity: 0.9,
        maxAge: randRange(0.24, 0.45),
        spin: 9,
      });
    }

    this.triggerFlashLight(pos, color, 4.2, 0.26);
  }

  public spawnSoulWisps(fromPos: THREE.Vector3, count: number, color = 0x79f2d8): void {
    const safeCount = Math.min(24, Math.max(0, Math.round(count)));
    if (safeCount === 0) return;

    const coreHex = tintTowardWhite(color, 0.72, this.tmpColor);

    for (let i = 0; i < safeCount; i++) {
      const group = new THREE.Group();
      const startX = fromPos.x + randRange(-0.35, 0.35);
      const startY = fromPos.y + randRange(0.4, 1.1);
      const startZ = fromPos.z + randRange(-0.35, 0.35);
      group.position.set(startX, startY, startZ);

      const coreMat = new THREE.MeshBasicMaterial({
        color: coreHex,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      applyPS1Material(coreMat);
      const coreMesh = new THREE.Mesh(this.geoOcta, coreMat);
      const baseSize = randRange(0.14, 0.22);
      coreMesh.scale.setScalar(baseSize);
      group.add(coreMesh);

      const haloMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      applyPS1Material(haloMat);
      const haloMesh = new THREE.Mesh(this.geoOcta, haloMat);
      haloMesh.scale.setScalar(baseSize * 1.95);
      group.add(haloMesh);

      this.vfxRoot.add(group);

      const angle = (i / safeCount) * Math.PI * 2 + randRange(-0.35, 0.35);
      const burstHoriz = randRange(1.4, 3.6);
      this.soulWisps.push({
        group,
        coreMesh,
        haloMesh,
        coreMat,
        haloMat,
        pos: new THREE.Vector3(startX, startY, startZ),
        vel: new THREE.Vector3(
          Math.cos(angle) * burstHoriz,
          randRange(2.8, 5.4),
          Math.sin(angle) * burstHoriz
        ),
        color,
        age: 0,
        homingDelay: randRange(0.24, 0.56),
        trailTimer: randRange(0, 0.04),
        swirlPhase: Math.random() * Math.PI * 2,
        swirlSign: i % 2 === 0 ? 1 : -1,
      });
    }
  }

  public spawnProjectile(
    origin: THREE.Vector3,
    velocity: THREE.Vector3,
    damage: number,
    color: number,
    radius: number,
    enemyId: string,
    enemyName: string
  ): void {
    const safeRadius = Math.max(0.14, radius);
    const group = new THREE.Group();
    group.position.copy(origin);

    const coreHex = tintTowardWhite(color, 0.55, this.tmpColor);
    const coreMat = new THREE.MeshBasicMaterial({
      color: coreHex,
    });
    applyPS1Material(coreMat);
    const coreMesh = new THREE.Mesh(this.geoOcta, coreMat);
    coreMesh.scale.setScalar(safeRadius * 1.55);
    group.add(coreMesh);

    const auraMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    applyPS1Material(auraMat);
    const auraMesh = new THREE.Mesh(this.geoOcta, auraMat);
    auraMesh.scale.setScalar(safeRadius * 2.45);
    group.add(auraMesh);

    const ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    applyPS1Material(ringMat);
    const ringMesh = new THREE.Mesh(this.geoTorusBillboard, ringMat);
    ringMesh.scale.setScalar(safeRadius * 1.35);
    ringMesh.rotation.set(0.6, 0.4, 0);
    group.add(ringMesh);

    this.vfxRoot.add(group);

    this.projectiles.push({
      group,
      coreMesh,
      auraMesh,
      ringMesh,
      materials: [coreMat, auraMat, ringMat],
      pos: origin.clone(),
      vel: velocity.clone(),
      damage,
      color,
      radius: safeRadius,
      enemyId,
      enemyName,
      age: 0,
      maxAge: 6.0,
      trailTimer: 0,
      phase: Math.random() * Math.PI * 2,
    });
  }

  public spawnLootDropMesh(
    pos: THREE.Vector3,
    rarity: ItemRarity,
    weapon?: WeaponDef
  ): THREE.Group {
    const rarityHex = RARITY_HEX[rarity] ?? RARITY_HEX.common;
    const brightHex = tintTowardWhite(rarityHex, 0.52, this.tmpColor);
    const cfg = LOOT_RARITY_CONFIG[rarity] ?? LOOT_RARITY_CONFIG.common;

    const group = new THREE.Group();
    group.name = `loot-drop-${rarity}`;
    group.position.copy(pos);

    const ownedMaterials: THREE.Material[] = [];
    const ownedGeometries: THREE.BufferGeometry[] = [];

    // 1. Vertical translucent rarity light beam (outer + inner bright core)
    const outerBeamMat = new THREE.MeshBasicMaterial({
      color: rarityHex,
      vertexColors: true,
      transparent: true,
      opacity: cfg.beamOpacity,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    applyPS1Material(outerBeamMat, 0.5);
    ownedMaterials.push(outerBeamMat);

    const outerBeam = new THREE.Mesh(this.geoBeamOuter, outerBeamMat);
    outerBeam.scale.set(1.0, cfg.beamHeight, 1.0);
    outerBeam.renderOrder = 6;
    group.add(outerBeam);

    const coreBeamMat = new THREE.MeshBasicMaterial({
      color: brightHex,
      vertexColors: true,
      transparent: true,
      opacity: cfg.beamOpacity * 0.85,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    applyPS1Material(coreBeamMat, 0.5);
    ownedMaterials.push(coreBeamMat);

    const coreBeam = new THREE.Mesh(this.geoBeamCore, coreBeamMat);
    coreBeam.scale.set(1.0, cfg.beamHeight * 0.78, 1.0);
    coreBeam.renderOrder = 7;
    group.add(coreBeam);

    // 2. Glowing ground rune ring + counter-rotating octagon rune + ground aura disc
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: rarityHex,
      transparent: true,
      opacity: 0.74,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    applyPS1Material(outerRingMat);
    ownedMaterials.push(outerRingMat);

    const outerRing = new THREE.Mesh(this.geoRing, outerRingMat);
    outerRing.position.y = 0.06;
    outerRing.scale.setScalar(0.86);
    outerRing.renderOrder = 5;
    group.add(outerRing);

    const innerRingMat = new THREE.MeshBasicMaterial({
      color: brightHex,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    applyPS1Material(innerRingMat);
    ownedMaterials.push(innerRingMat);

    const innerRing = new THREE.Mesh(this.geoRuneOctagon, innerRingMat);
    innerRing.position.y = 0.08;
    innerRing.renderOrder = 5;
    group.add(innerRing);

    const discMat = new THREE.MeshBasicMaterial({
      color: rarityHex,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    applyPS1Material(discMat);
    ownedMaterials.push(discMat);

    const discMesh = new THREE.Mesh(this.geoDisc, discMat);
    discMesh.position.y = 0.04;
    group.add(discMesh);

    // 3. Floating rotating centerpiece (Weapon mesh OR faceted Relic Crystal)
    const itemPivot = new THREE.Group();
    itemPivot.position.y = 1.08;
    group.add(itemPivot);

    let satellites: THREE.Group | null = null;

    if (weapon) {
      const weaponHolder = new THREE.Group();
      const weaponObj = buildWeaponMesh(weapon);

      // Track fresh weapon geometries & materials so removeLootDropMesh disposes cleanly
      const seenGeos = new Set<THREE.BufferGeometry>();
      const seenMats = new Set<THREE.Material>();
      weaponObj.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          if (mesh.geometry && !seenGeos.has(mesh.geometry)) {
            seenGeos.add(mesh.geometry);
            ownedGeometries.push(mesh.geometry);
          }
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (m && !seenMats.has(m)) {
              seenMats.add(m);
              ownedMaterials.push(m);
            }
          }
        }
      });

      // Center weapon cleanly around its bounding box so every class spins gracefully
      weaponObj.updateMatrixWorld(true);
      this.tmpBox.setFromObject(weaponObj);
      if (!this.tmpBox.isEmpty()) {
        this.tmpBox.getCenter(this.tmpVecA);
        this.tmpBox.getSize(this.tmpVecB);
        weaponObj.position.sub(this.tmpVecA);
        const maxDim = Math.max(this.tmpVecB.x, this.tmpVecB.y, this.tmpVecB.z);
        if (maxDim > 1.85) {
          weaponHolder.scale.setScalar(1.85 / maxDim);
        } else if (maxDim > 0 && maxDim < 0.75) {
          weaponHolder.scale.setScalar(0.85 / maxDim);
        }
      }

      weaponHolder.rotation.set(0.18, 0, -0.48);
      weaponHolder.add(weaponObj);
      itemPivot.add(weaponHolder);

      // Subtle glowing backing core so dark steel weapons silhouette against fog
      const weaponHaloMat = new THREE.MeshBasicMaterial({
        color: rarityHex,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      applyPS1Material(weaponHaloMat);
      ownedMaterials.push(weaponHaloMat);
      const weaponHalo = new THREE.Mesh(this.geoOcta, weaponHaloMat);
      weaponHalo.scale.set(0.55, 0.85, 0.55);
      itemPivot.add(weaponHalo);
    } else {
      // Faceted low-poly relic crystal
      const crystalMat = new THREE.MeshStandardMaterial({
        color: rarityHex,
        emissive: rarityHex,
        emissiveIntensity: 0.68,
        roughness: 0.24,
        metalness: 0.35,
        flatShading: true,
      });
      applyPS1Material(crystalMat);
      ownedMaterials.push(crystalMat);

      const crystalMesh = new THREE.Mesh(this.geoOcta, crystalMat);
      crystalMesh.scale.set(0.42, 0.82, 0.42);
      itemPivot.add(crystalMesh);

      const crystalShellMat = new THREE.MeshBasicMaterial({
        color: brightHex,
        transparent: true,
        opacity: 0.32,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      applyPS1Material(crystalShellMat);
      ownedMaterials.push(crystalShellMat);

      const crystalShell = new THREE.Mesh(this.geoOcta, crystalShellMat);
      crystalShell.scale.set(0.58, 1.06, 0.58);
      itemPivot.add(crystalShell);
    }

    if (cfg.hasSatellites) {
      satellites = new THREE.Group();
      const shardMat = new THREE.MeshBasicMaterial({
        color: brightHex,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      applyPS1Material(shardMat);
      ownedMaterials.push(shardMat);

      const shardCount = rarity === 'legendary' ? 3 : 2;
      for (let i = 0; i < shardCount; i++) {
        const a = (i / shardCount) * Math.PI * 2;
        const shard = new THREE.Mesh(this.geoTetra, shardMat);
        shard.scale.setScalar(0.14);
        shard.position.set(Math.cos(a) * 0.52, (i - 0.5) * 0.14, Math.sin(a) * 0.52);
        satellites.add(shard);
      }
      itemPivot.add(satellites);
    }

    this.scene.add(group);

    this.lootDrops.push({
      group,
      itemPivot,
      outerRing,
      innerRing,
      outerBeamMat,
      coreBeamMat,
      satellites,
      ownedMaterials,
      ownedGeometries,
      rarity,
      rarityHex,
      hasWeapon: Boolean(weapon),
      baseBeamOpacity: cfg.beamOpacity,
      phase: Math.random() * Math.PI * 2,
      moteTimer: randRange(0, cfg.moteInterval),
      moteInterval: cfg.moteInterval,
    });

    return group;
  }

  public removeLootDropMesh(group: THREE.Object3D): void {
    if (group.parent) {
      group.parent.remove(group);
    } else {
      this.scene.remove(group);
    }

    for (let i = this.lootDrops.length - 1; i >= 0; i--) {
      if (this.lootDrops[i].group === group) {
        const entry = this.lootDrops[i];
        for (const mat of entry.ownedMaterials) {
          mat.dispose();
        }
        for (const geo of entry.ownedGeometries) {
          geo.dispose();
        }
        this.lootDrops.splice(i, 1);
        break;
      }
    }
  }

  public spawnFloatingText(event: DamageEvent): void {
    // Keep DOM lightweight under extreme multi-hit bursts
    if (this.floatingTexts.length >= MAX_FLOATING_TEXTS) {
      const oldest = this.floatingTexts.shift();
      oldest?.el.remove();
    }

    const el = document.createElement('div');
    el.classList.add('dmg-float');
    if (event.isCrit) el.classList.add('dmg-crit');
    if (event.isParry) el.classList.add('dmg-parry');
    if (event.isPlayerHit) el.classList.add('dmg-player');

    const rounded = Math.max(0, Math.round(event.amount));
    if (event.label && event.label.length > 0) {
      el.textContent = event.label;
    } else if (event.isParry) {
      el.textContent = rounded > 0 ? `PARRY ${rounded}!` : 'PARRY!';
    } else if (event.isPlayerHit) {
      el.textContent = `-${rounded}`;
    } else if (event.isCrit) {
      el.textContent = `${rounded}!`;
    } else {
      el.textContent = `${rounded}`;
    }

    if (event.color) {
      el.style.color = event.color;
    }

    // Start hidden offscreen until first camera projection in update() prevents (0,0) flicker
    el.style.position = 'absolute';
    el.style.left = '0px';
    el.style.top = '0px';
    el.style.pointerEvents = 'none';
    el.style.userSelect = 'none';
    el.style.willChange = 'transform, opacity';
    el.style.opacity = '0';
    el.style.transform = 'translate3d(-9999px, -9999px, 0)';

    this.overlayContainer.appendChild(el);

    const worldPos = event.worldPos.clone();
    worldPos.x += randRange(-0.22, 0.22);
    worldPos.y += randRange(0.05, 0.22);
    worldPos.z += randRange(-0.22, 0.22);

    const emphasized = Boolean(event.isCrit || event.isParry);

    this.floatingTexts.push({
      el,
      worldPos,
      age: 0,
      duration: FLOATING_TEXT_DURATION,
      riseWorldSpeed: emphasized ? 1.55 : 1.15,
      driftScreenX: randRange(-18, 18),
      peakScale: emphasized ? 1.38 : 1.16,
      settleScale: emphasized ? 1.08 : 0.96,
    });
  }

  public clearProjectiles(): void {
    for (let i = 0; i < this.projectiles.length; i++) {
      this.disposeProjectile(this.projectiles[i]);
    }
    this.projectiles.length = 0;
  }

  public update(
    dt: number,
    timeSec: number,
    camera: THREE.Camera,
    playerPos: THREE.Vector3,
    onProjectileHitPlayer: (damage: number, pos: THREE.Vector3, enemyName: string) => void
  ): void {
    const step = clamp(dt, 0, 0.1);

    this.updateFlashLight(step);
    this.updateSlashArcs(step);
    this.updateRingWaves(step, camera);
    this.updateStarBursts(step, camera);
    this.updateParticles(step);
    this.updateSoulWisps(step, timeSec, playerPos);
    this.updateProjectiles(step, timeSec, playerPos, onProjectileHitPlayer);
    this.updateLootDrops(step, timeSec, playerPos);
    this.updateFloatingTexts(step, camera);
  }

  public dispose(): void {
    this.clearProjectiles();

    for (const s of this.slashArcs) {
      this.vfxRoot.remove(s.pivot);
      s.outerMat.dispose();
      s.coreMat?.dispose();
    }
    this.slashArcs.length = 0;

    for (const r of this.ringWaves) {
      this.vfxRoot.remove(r.group);
      r.primaryMat.dispose();
      r.secondaryMat?.dispose();
    }
    this.ringWaves.length = 0;

    for (const sb of this.starBursts) {
      this.vfxRoot.remove(sb.mesh);
      sb.material.dispose();
    }
    this.starBursts.length = 0;

    for (const w of this.soulWisps) {
      this.vfxRoot.remove(w.group);
      w.coreMat.dispose();
      w.haloMat.dispose();
    }
    this.soulWisps.length = 0;

    const allParticles = [
      ...this.activeParticles,
      ...this.freeAdditiveParticles,
      ...this.freeSolidParticles,
    ];
    for (const p of allParticles) {
      this.vfxRoot.remove(p.mesh);
      p.material.dispose();
    }
    this.activeParticles.length = 0;
    this.freeAdditiveParticles.length = 0;
    this.freeSolidParticles.length = 0;

    for (let i = this.lootDrops.length - 1; i >= 0; i--) {
      this.removeLootDropMesh(this.lootDrops[i].group);
    }

    for (const item of this.floatingTexts) {
      item.el.remove();
    }
    this.floatingTexts.length = 0;

    this.scene.remove(this.vfxRoot);
    for (const geo of this.sharedGeometries) {
      geo.dispose();
    }
  }

  private spawnParticle(params: ParticleSpawnParams): void {
    let p = this.acquireParticle(params.kind);
    if (!p) {
      // Recycle oldest active particle of matching kind if at cap
      for (let i = 0; i < this.activeParticles.length; i++) {
        if (this.activeParticles[i].kind === params.kind) {
          p = this.activeParticles.splice(i, 1)[0];
          break;
        }
      }
      if (!p) return;
    }

    p.mesh.geometry =
      params.shape === 'octa'
        ? this.geoOcta
        : params.shape === 'tetra'
          ? this.geoTetra
          : this.geoCube;

    p.mesh.position.set(params.x, params.y, params.z);
    p.mesh.rotation.set(
      Math.random() * Math.PI * 2,
      Math.random() * Math.PI * 2,
      Math.random() * Math.PI * 2
    );

    const sx = params.scaleX;
    const sy = params.scaleY ?? sx;
    const sz = params.scaleZ ?? sx;
    p.baseScaleX = sx;
    p.baseScaleY = sy;
    p.baseScaleZ = sz;
    p.mesh.scale.set(sx, sy, sz);

    p.material.color.setHex(params.color);
    if (p.material instanceof THREE.MeshLambertMaterial) {
      p.material.emissive.setHex(params.color);
      p.material.emissiveIntensity = 0.34;
    }
    p.baseOpacity = params.opacity ?? 1.0;
    p.material.opacity = p.baseOpacity;
    p.mesh.visible = true;

    p.vx = params.vx;
    p.vy = params.vy;
    p.vz = params.vz;
    p.gravity = params.gravity;
    p.drag = params.drag;

    const spinMag = params.spin ?? 8;
    p.spinX = randRange(-spinMag, spinMag);
    p.spinY = randRange(-spinMag, spinMag);
    p.spinZ = randRange(-spinMag, spinMag);
    p.age = 0;
    p.maxAge = Math.max(0.04, params.maxAge);
    p.growQuickly = Boolean(params.growQuickly);

    this.activeParticles.push(p);
  }

  private acquireParticle(kind: ParticleKind): ActiveParticle | null {
    const freeList =
      kind === 'additive' ? this.freeAdditiveParticles : this.freeSolidParticles;
    const pooled = freeList.pop();
    if (pooled) {
      return pooled;
    }

    if (this.activeParticles.length >= MAX_ACTIVE_PARTICLES) {
      return null;
    }

    let material: THREE.MeshBasicMaterial | THREE.MeshLambertMaterial;
    if (kind === 'additive') {
      material = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
    } else {
      material = new THREE.MeshLambertMaterial({
        color: 0xffffff,
        emissive: 0x000000,
        emissiveIntensity: 0.34,
        transparent: true,
        opacity: 1,
        flatShading: true,
      });
    }
    applyPS1Material(material);

    const mesh = new THREE.Mesh(this.geoOcta, material);
    mesh.visible = false;
    mesh.frustumCulled = false;
    this.vfxRoot.add(mesh);

    return {
      kind,
      mesh,
      material,
      vx: 0,
      vy: 0,
      vz: 0,
      gravity: 0,
      drag: 0,
      spinX: 0,
      spinY: 0,
      spinZ: 0,
      baseScaleX: 0.1,
      baseScaleY: 0.1,
      baseScaleZ: 0.1,
      baseOpacity: 1,
      age: 0,
      maxAge: 0.3,
      growQuickly: false,
    };
  }

  private releaseParticle(p: ActiveParticle): void {
    p.mesh.visible = false;
    if (p.kind === 'additive') {
      this.freeAdditiveParticles.push(p);
    } else {
      this.freeSolidParticles.push(p);
    }
  }

  private triggerFlashLight(
    pos: THREE.Vector3,
    color: number,
    intensity: number,
    duration: number
  ): void {
    if (this.flashLight.intensity > intensity * 0.9 && this.flashTimer < this.flashDuration * 0.5) {
      return;
    }
    this.flashLight.position.set(pos.x, pos.y + 0.5, pos.z);
    this.flashLight.color.setHex(color);
    this.flashLight.intensity = intensity;
    this.flashPeakIntensity = intensity;
    this.flashDuration = duration;
    this.flashTimer = 0;
  }

  private updateFlashLight(dt: number): void {
    if (this.flashLight.intensity <= 0) return;
    this.flashTimer += dt;
    const t = clamp(this.flashTimer / this.flashDuration, 0, 1);
    const remain = 1 - t;
    this.flashLight.intensity = this.flashPeakIntensity * remain * remain;
    if (t >= 1) {
      this.flashLight.intensity = 0;
    }
  }

  private updateSlashArcs(dt: number): void {
    for (let i = this.slashArcs.length - 1; i >= 0; i--) {
      const s = this.slashArcs[i];
      s.age += dt;
      const t = s.age / s.duration;
      if (t >= 1) {
        this.vfxRoot.remove(s.pivot);
        s.outerMat.dispose();
        s.coreMat?.dispose();
        this.slashArcs.splice(i, 1);
        continue;
      }

      // Snappy ease-out sweep across the arc plane
      const sweepEase = 1 - Math.pow(1 - t, 3);
      const angle = s.startAngle + (s.endAngle - s.startAngle) * sweepEase;
      s.outerMesh.rotation.y = angle;
      if (s.coreMesh) {
        s.coreMesh.rotation.y = angle;
      }

      const scaleMult = t < 0.22 ? 0.76 + (t / 0.22) * 0.3 : 1.06 + (t - 0.22) * 0.1;
      const rScale = s.reachScale * scaleMult;
      s.outerMesh.scale.set(rScale, s.heightScale, rScale);
      if (s.coreMesh) {
        s.coreMesh.scale.set(rScale * 1.03, s.heightScale, rScale * 1.03);
      }

      const fade = Math.pow(1 - t, 1.55);
      s.outerMat.opacity = s.baseOpacity * fade;
      if (s.coreMat) {
        s.coreMat.opacity = 0.92 * Math.pow(1 - t, 1.8);
      }
    }
  }

  private updateRingWaves(dt: number, camera: THREE.Camera): void {
    for (let i = this.ringWaves.length - 1; i >= 0; i--) {
      const r = this.ringWaves[i];
      r.age += dt;
      const t = r.age / r.duration;
      if (t >= 1) {
        this.vfxRoot.remove(r.group);
        r.primaryMat.dispose();
        r.secondaryMat?.dispose();
        this.ringWaves.splice(i, 1);
        continue;
      }

      const ease = 1 - Math.pow(1 - t, 2.5);
      const radius = r.startRadius + (r.maxRadius - r.startRadius) * ease;

      if (r.billboard) {
        r.group.quaternion.copy(camera.quaternion);
        r.primaryMesh.rotation.z += dt * r.spinSpeed;
        r.primaryMesh.scale.setScalar(radius);
        if (r.secondaryMesh) {
          r.secondaryMesh.rotation.z -= dt * r.spinSpeed * 0.8;
          r.secondaryMesh.scale.setScalar(radius * 1.24);
        }
      } else {
        r.primaryMesh.rotation.y += dt * r.spinSpeed;
        const thicknessScale = Math.max(0.28, 1 - t * 0.72);
        r.primaryMesh.scale.set(radius, thicknessScale, radius);
        if (r.secondaryMesh) {
          r.secondaryMesh.rotation.y -= dt * r.spinSpeed * 1.3;
          r.secondaryMesh.scale.set(radius * 1.06, 1, radius * 1.06);
        }
      }

      const fade = Math.pow(1 - t, 1.45);
      r.primaryMat.opacity = r.baseOpacity * fade;
      if (r.secondaryMat) {
        r.secondaryMat.opacity = r.baseOpacity * 0.58 * Math.pow(1 - t, 1.7);
      }
    }
  }

  private updateStarBursts(dt: number, camera: THREE.Camera): void {
    for (let i = this.starBursts.length - 1; i >= 0; i--) {
      const sb = this.starBursts[i];
      sb.age += dt;
      const t = sb.age / sb.duration;
      if (t >= 1) {
        this.vfxRoot.remove(sb.mesh);
        sb.material.dispose();
        this.starBursts.splice(i, 1);
        continue;
      }

      sb.rollAngle += dt * sb.spinSpeed;
      sb.mesh.quaternion.copy(camera.quaternion);
      sb.mesh.rotateZ(sb.rollAngle);

      const pop = 1 - Math.pow(1 - t, 3.2);
      const scale = sb.startScale + (sb.endScale - sb.startScale) * pop;
      sb.mesh.scale.setScalar(scale);
      sb.material.opacity = Math.pow(1 - t, 1.6);
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.activeParticles.length - 1; i >= 0; i--) {
      const p = this.activeParticles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.releaseParticle(p);
        this.activeParticles.splice(i, 1);
        continue;
      }

      const t = p.age / p.maxAge;
      const dragFactor = p.drag > 0 ? Math.exp(-p.drag * dt) : 1;

      p.vx *= dragFactor;
      p.vz *= dragFactor;
      p.vy = p.vy * dragFactor + p.gravity * dt;

      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;

      p.mesh.rotation.x += p.spinX * dt;
      p.mesh.rotation.y += p.spinY * dt;
      p.mesh.rotation.z += p.spinZ * dt;

      if (p.growQuickly) {
        const s = 0.65 + t * 1.45;
        p.mesh.scale.set(p.baseScaleX * s, p.baseScaleY * s, p.baseScaleZ * s);
        p.material.opacity = p.baseOpacity * (1 - t);
      } else {
        const shrink = Math.max(0.05, 1 - t * 0.85);
        p.mesh.scale.set(
          p.baseScaleX * shrink,
          p.baseScaleY * shrink,
          p.baseScaleZ * shrink
        );
        const fade = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;
        p.material.opacity = p.baseOpacity * fade;
      }
    }
  }

  private updateSoulWisps(dt: number, timeSec: number, playerPos: THREE.Vector3): void {
    if (this.soulWisps.length === 0) return;

    this.tmpVecA.set(playerPos.x, playerPos.y + 1.15, playerPos.z);

    for (let i = this.soulWisps.length - 1; i >= 0; i--) {
      const w = this.soulWisps[i];
      w.age += dt;

      this.tmpVecB.subVectors(this.tmpVecA, w.pos);
      const dist = this.tmpVecB.length();

      if (dist < 0.58 || w.age >= 4.2) {
        // Subtle soul absorption sparkle on arrival
        for (let k = 0; k < 3; k++) {
          this.spawnParticle({
            kind: 'additive',
            shape: 'octa',
            x: this.tmpVecA.x + randRange(-0.22, 0.22),
            y: this.tmpVecA.y + randRange(-0.18, 0.25),
            z: this.tmpVecA.z + randRange(-0.22, 0.22),
            vx: randRange(-1.4, 1.4),
            vy: randRange(0.8, 2.4),
            vz: randRange(-1.4, 1.4),
            gravity: 0.6,
            drag: 3.5,
            color: w.color,
            scaleX: randRange(0.06, 0.11),
            opacity: 0.85,
            maxAge: randRange(0.18, 0.34),
            spin: 6,
          });
        }
        this.vfxRoot.remove(w.group);
        w.coreMat.dispose();
        w.haloMat.dispose();
        this.soulWisps.splice(i, 1);
        continue;
      }

      if (w.age < w.homingDelay) {
        // Phase 1: float upward & scatter
        const damp = Math.exp(-2.1 * dt);
        w.vel.x *= damp;
        w.vel.z *= damp;
        w.vel.y = w.vel.y * damp + 0.8 * dt;
      } else {
        // Phase 2: accelerate & curve smoothly into the player
        const homingTime = w.age - w.homingDelay;
        const desiredSpeed = Math.min(22, 7.5 + homingTime * 11.5);
        this.tmpVecB.divideScalar(dist); // unit vector toward player

        // Gentle orbital swirl that fades out close to the player
        const swirlAmt = Math.min(1, dist / 3.0) * 0.42;
        const perpX = -this.tmpVecB.z * w.swirlSign * swirlAmt;
        const perpZ = this.tmpVecB.x * w.swirlSign * swirlAmt;

        const targetVx = (this.tmpVecB.x + perpX) * desiredSpeed;
        const targetVy =
          (this.tmpVecB.y + Math.sin(timeSec * 6 + w.swirlPhase) * 0.15 * swirlAmt) *
          desiredSpeed;
        const targetVz = (this.tmpVecB.z + perpZ) * desiredSpeed;

        const steer = 1 - Math.exp(-(6.5 + homingTime * 5.0) * dt);
        w.vel.x += (targetVx - w.vel.x) * steer;
        w.vel.y += (targetVy - w.vel.y) * steer;
        w.vel.z += (targetVz - w.vel.z) * steer;
      }

      w.pos.addScaledVector(w.vel, dt);
      w.group.position.copy(w.pos);

      w.coreMesh.rotation.y += dt * 4.5;
      w.coreMesh.rotation.x += dt * 3.1;
      const pulse = 1 + 0.18 * Math.sin(timeSec * 10 + w.swirlPhase);
      w.haloMesh.scale.setScalar(w.coreMesh.scale.x * 1.95 * pulse);

      w.trailTimer -= dt;
      if (w.trailTimer <= 0) {
        w.trailTimer = 0.05;
        this.spawnParticle({
          kind: 'additive',
          shape: 'octa',
          x: w.pos.x + randRange(-0.04, 0.04),
          y: w.pos.y + randRange(-0.04, 0.04),
          z: w.pos.z + randRange(-0.04, 0.04),
          vx: -w.vel.x * 0.08 + randRange(-0.25, 0.25),
          vy: randRange(0.1, 0.5),
          vz: -w.vel.z * 0.08 + randRange(-0.25, 0.25),
          gravity: 0.4,
          drag: 3.2,
          color: w.color,
          scaleX: randRange(0.05, 0.085),
          opacity: 0.65,
          maxAge: randRange(0.18, 0.3),
          spin: 5,
        });
      }
    }
  }

  private updateProjectiles(
    dt: number,
    timeSec: number,
    playerPos: THREE.Vector3,
    onProjectileHitPlayer: (damage: number, pos: THREE.Vector3, enemyName: string) => void
  ): void {
    const playerHitRadius = PLAYER_CONSTANTS.playerRadius;

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      proj.age += dt;
      if (proj.age >= proj.maxAge) {
        this.disposeProjectile(proj);
        this.projectiles.splice(i, 1);
        continue;
      }

      proj.pos.addScaledVector(proj.vel, dt);
      proj.group.position.copy(proj.pos);

      proj.coreMesh.rotation.y += dt * 7.5;
      proj.coreMesh.rotation.x += dt * 5.2;
      proj.ringMesh.rotation.x += dt * 6.0;
      proj.ringMesh.rotation.y -= dt * 4.5;

      const pulse = 1 + 0.16 * Math.sin(timeSec * 14 + proj.phase);
      proj.auraMesh.scale.setScalar(proj.radius * 2.45 * pulse);

      proj.trailTimer -= dt;
      if (proj.trailTimer <= 0) {
        proj.trailTimer = 0.032;
        this.spawnParticle({
          kind: 'additive',
          shape: Math.random() < 0.5 ? 'octa' : 'cube',
          x: proj.pos.x + randRange(-0.08, 0.08),
          y: proj.pos.y + randRange(-0.08, 0.08),
          z: proj.pos.z + randRange(-0.08, 0.08),
          vx: -proj.vel.x * 0.14 + randRange(-0.9, 0.9),
          vy: -proj.vel.y * 0.14 + randRange(-0.4, 0.9),
          vz: -proj.vel.z * 0.14 + randRange(-0.9, 0.9),
          gravity: -2.2,
          drag: 3.0,
          color: proj.color,
          scaleX: clamp(proj.radius * 0.34, 0.06, 0.16),
          opacity: 0.82,
          maxAge: randRange(0.2, 0.34),
          spin: 9,
        });
      }

      // Vertical capsule distance check against player torso [playerPos.y + 0.15 .. playerPos.y + 1.75]
      const closestY = clamp(proj.pos.y, playerPos.y + 0.15, playerPos.y + 1.75);
      const dx = proj.pos.x - playerPos.x;
      const dy = proj.pos.y - closestY;
      const dz = proj.pos.z - playerPos.z;
      const hitDist = proj.radius + playerHitRadius;

      if (dx * dx + dy * dy + dz * dz <= hitDist * hitDist) {
        const hitPos = proj.pos.clone();
        const damage = proj.damage;
        const enemyName = proj.enemyName;
        const color = proj.color;
        const radius = proj.radius;

        // Remove & dispose BEFORE invoking callback (safe if callback calls clearProjectiles)
        this.disposeProjectile(proj);
        this.projectiles.splice(i, 1);

        this.spawnHitSparks(hitPos, color, 14);
        this.spawnShockwave(hitPos, Math.max(1.25, radius * 3.4), color);
        onProjectileHitPlayer(damage, hitPos, enemyName);

        // Guard loop index if callback cleared remaining projectiles
        if (i > this.projectiles.length) {
          i = this.projectiles.length;
        }
      }
    }
  }

  private disposeProjectile(proj: ActiveProjectile): void {
    this.vfxRoot.remove(proj.group);
    for (const mat of proj.materials) {
      mat.dispose();
    }
  }

  private updateLootDrops(dt: number, timeSec: number, playerPos: THREE.Vector3): void {
    const moteRangeSq = 44 * 44;

    for (let i = 0; i < this.lootDrops.length; i++) {
      const loot = this.lootDrops[i];
      if (!loot.group.visible) continue;

      const wave = Math.sin(timeSec * 2.4 + loot.phase);
      loot.itemPivot.position.y = 1.08 + wave * 0.14;
      loot.itemPivot.rotation.y += dt * (loot.hasWeapon ? 1.15 : 1.55);

      loot.outerRing.rotation.y += dt * 0.58;
      loot.innerRing.rotation.y -= dt * 0.96;

      const pulse = 0.86 + 0.14 * Math.sin(timeSec * 3.1 + loot.phase);
      loot.outerBeamMat.opacity = loot.baseBeamOpacity * pulse;
      loot.coreBeamMat.opacity = loot.baseBeamOpacity * 0.85 * pulse;

      if (loot.satellites) {
        loot.satellites.rotation.y -= dt * 2.35;
        loot.satellites.rotation.z = Math.sin(timeSec * 1.8 + loot.phase) * 0.25;
      }

      // Emit delicate rising rarity sparkles when near the player
      const dx = loot.group.position.x - playerPos.x;
      const dz = loot.group.position.z - playerPos.z;
      if (dx * dx + dz * dz <= moteRangeSq) {
        loot.moteTimer -= dt;
        if (loot.moteTimer <= 0) {
          loot.moteTimer = loot.moteInterval * randRange(0.75, 1.3);
          const angle = Math.random() * Math.PI * 2;
          const r = randRange(0.08, 0.52);
          this.spawnParticle({
            kind: 'additive',
            shape: 'octa',
            x: loot.group.position.x + Math.cos(angle) * r,
            y: loot.group.position.y + randRange(0.15, 0.7),
            z: loot.group.position.z + Math.sin(angle) * r,
            vx: randRange(-0.18, 0.18),
            vy: randRange(1.0, 1.9),
            vz: randRange(-0.18, 0.18),
            gravity: 0.35,
            drag: 0.8,
            color: loot.rarityHex,
            scaleX: randRange(0.045, 0.085),
            opacity: 0.82,
            maxAge: randRange(0.75, 1.35),
            spin: 4,
          });
        }
      }
    }
  }

  private updateFloatingTexts(dt: number, camera: THREE.Camera): void {
    if (this.floatingTexts.length === 0) return;

    const width = this.overlayContainer.clientWidth || window.innerWidth;
    const height = this.overlayContainer.clientHeight || window.innerHeight;

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const item = this.floatingTexts[i];
      item.age += dt;
      const t = item.age / item.duration;

      if (t >= 1) {
        item.el.remove();
        this.floatingTexts.splice(i, 1);
        continue;
      }

      // Gently decelerate rise over lifetime
      const riseFactor = Math.max(0.2, 1 - t * 0.7);
      item.worldPos.y += item.riseWorldSpeed * riseFactor * dt;

      this.tmpVecA.copy(item.worldPos).project(camera);

      // Hide when behind the camera or outside clip depth
      if (this.tmpVecA.z > 1 || this.tmpVecA.z < -1) {
        item.el.style.opacity = '0';
        continue;
      }

      const sx = (this.tmpVecA.x * 0.5 + 0.5) * width + item.driftScreenX * t;
      const sy = (-this.tmpVecA.y * 0.5 + 0.5) * height - t * 24;

      let scale: number;
      if (t < 0.14) {
        const p = t / 0.14;
        scale = 0.62 + (item.peakScale - 0.62) * p;
      } else if (t < 0.34) {
        const p = (t - 0.14) / 0.2;
        scale = item.peakScale + (item.settleScale - item.peakScale) * p;
      } else {
        scale = item.settleScale;
      }

      const opacity = t < 0.55 ? 1 : clamp(1 - (t - 0.55) / 0.45, 0, 1);

      item.el.style.opacity = opacity.toFixed(3);
      item.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(3)})`;
    }
  }
}
