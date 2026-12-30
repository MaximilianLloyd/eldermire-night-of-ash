import * as THREE from 'three';
import {
  BIOMES,
  ELDER_SEALS,
  LANDMARKS,
  RARITY_HEX,
  ROAD_SEGMENTS,
  SHRINES,
  WATER_LEVEL,
  WORLD_HALF,
  WORLD_SIZE,
} from './config';
import { getRelicById, LORE_ENTRIES } from './items';
import { applyPS1Material } from './postprocess';
import { getPreloadedModel } from './modelLoader';
import { SeededRNG } from './rng';
import type { TerrainSystem } from './terrain';
import type { TextureLibrary } from './textures';
import type {
  BiomeId,
  ElderSealInfo,
  InteractablePoint,
  ItemRarity,
  ShrineInfo,
} from './types';
import { buildWeaponMesh, getWeaponById } from './weapons';

export interface WorldBuildResult {
  interactables: InteractablePoint[];
  shrines: ShrineInfo[];
  elderSeals: ElderSealInfo[];
  waterMesh: THREE.Mesh;
  skyGroup: THREE.Group;
  update: (timeSec: number, dt: number, playerPos: THREE.Vector3) => void;
  markShrineKindled: (shrineId: string) => void;
  markSealBroken: (sealId: string) => void;
  markChestOpened: (chestId: string) => void;
  markWorldWeaponCollected: (id: string) => void;
}

interface DynamicLightSource {
  id: string;
  position: THREE.Vector3;
  color: number;
  baseIntensity: number;
  distance: number;
  flickerAmp: number;
  flickerSpeed: number;
  phase: number;
  priority: number; // higher = preferred when distances are comparable
  active: boolean;
}

interface ShrineRuntime {
  info: ShrineInfo;
  interactable: InteractablePoint;
  flameGroup: THREE.Group;
  emberMat: THREE.MeshStandardMaterial;
  lightSource: DynamicLightSource;
  phase: number;
}

interface SealRuntime {
  info: ElderSealInfo;
  interactable: InteractablePoint;
  crystalGroup: THREE.Group;
  orbitRingA: THREE.Mesh;
  orbitRingB: THREE.Mesh;
  skyBeam: THREE.Mesh;
  shardsGroup: THREE.Group;
  baseCrystalY: number;
  lightSource: DynamicLightSource;
  phase: number;
}

interface ChestRuntime {
  id: string;
  payloadId: string;
  interactable: InteractablePoint;
  lidPivot: THREE.Group;
  beacon: THREE.Mesh;
  lightSource: DynamicLightSource;
  opened: boolean;
  openProgress: number;
}

interface WorldWeaponRuntime {
  id: string;
  weaponId: string;
  interactable: InteractablePoint;
  weaponGroup: THREE.Group;
  shimmerBeam: THREE.Mesh;
  shimmerRing: THREE.Mesh;
  lightSource: DynamicLightSource;
  collected: boolean;
  baseY: number;
  phase: number;
}

interface BrazierFlameAnim {
  flameGroup: THREE.Group;
  phase: number;
  baseScale: number;
}

interface SwayPropAnim {
  object: THREE.Object3D;
  phase: number;
  ampX: number;
  ampZ: number;
  speed: number;
}

interface BannerAnim {
  mesh: THREE.Mesh;
  phase: number;
  baseRotX: number;
}

interface ExclusionCircle {
  x: number;
  z: number;
  rSq: number;
}

interface WorldMaterials {
  stone: THREE.MeshStandardMaterial;
  mossStone: THREE.MeshStandardMaterial;
  darkStone: THREE.MeshStandardMaterial;
  obsidian: THREE.MeshStandardMaterial;
  obsidianTrim: THREE.MeshStandardMaterial;
  bark: THREE.MeshStandardMaterial;
  deadWood: THREE.MeshStandardMaterial;
  woodPlank: THREE.MeshStandardMaterial;
  chestWood: THREE.MeshStandardMaterial;
  iron: THREE.MeshStandardMaterial;
  rustIron: THREE.MeshStandardMaterial;
  goldTrim: THREE.MeshStandardMaterial;
  crimsonCloth: THREE.MeshStandardMaterial;
  bannerCloth: THREE.MeshStandardMaterial;
  bone: THREE.MeshStandardMaterial;
  pineCanopyLower: THREE.MeshStandardMaterial;
  pineCanopyMid: THREE.MeshStandardMaterial;
  pineCanopyTop: THREE.MeshStandardMaterial;
  willowDrape: THREE.MeshStandardMaterial;
  fernMat: THREE.MeshStandardMaterial;
  mushroomStem: THREE.MeshStandardMaterial;
  mushroomCap: THREE.MeshStandardMaterial;
  boulderMat: THREE.MeshStandardMaterial;
  gravestoneMat: THREE.MeshStandardMaterial;
  flameOuter: THREE.MeshBasicMaterial;
  flameInner: THREE.MeshBasicMaterial;
  spectralFlame: THREE.MeshBasicMaterial;
  runeEmerald: THREE.MeshBasicMaterial;
  runeViolet: THREE.MeshBasicMaterial;
  runeMoon: THREE.MeshBasicMaterial;
  lanternGlow: THREE.MeshBasicMaterial;
  lanternHalo: THREE.MeshBasicMaterial;
  emberGlow: THREE.MeshStandardMaterial;
}

// ---------------------------------------------------------------------------
// Geometry & Texture Utilities
// ---------------------------------------------------------------------------

function mergeSimpleGeometries(geoms: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized: THREE.BufferGeometry[] = [];
  let totalVerts = 0;
  let allHaveColors = geoms.length > 0;

  for (const g of geoms) {
    const ng = g.index ? g.toNonIndexed() : g.clone();
    if (!ng.getAttribute('normal')) {
      ng.computeVertexNormals();
    }
    const pos = ng.getAttribute('position');
    totalVerts += pos.count;
    if (!ng.getAttribute('color')) {
      allHaveColors = false;
    }
    normalized.push(ng);
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = allHaveColors ? new Float32Array(totalVerts * 3) : null;

  let offset = 0;
  for (const ng of normalized) {
    const pos = ng.getAttribute('position');
    const norm = ng.getAttribute('normal');
    const uv = ng.getAttribute('uv');
    const col = allHaveColors ? ng.getAttribute('color') : null;
    const count = pos.count;

    for (let i = 0; i < count; i++) {
      const i3 = (offset + i) * 3;
      const i2 = (offset + i) * 2;
      positions[i3] = pos.getX(i);
      positions[i3 + 1] = pos.getY(i);
      positions[i3 + 2] = pos.getZ(i);

      normals[i3] = norm.getX(i);
      normals[i3 + 1] = norm.getY(i);
      normals[i3 + 2] = norm.getZ(i);

      if (uv) {
        uvs[i2] = uv.getX(i);
        uvs[i2 + 1] = uv.getY(i);
      }
      if (colors && col) {
        colors[i3] = col.getX(i);
        colors[i3 + 1] = col.getY(i);
        colors[i3 + 2] = col.getZ(i);
      }
    }
    offset += count;
    ng.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (colors) {
    merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  return merged;
}

function createRadialGlowTexture(innerHex: string, outerRgba: string): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    grad.addColorStop(0, innerHex);
    grad.addColorStop(0.35, innerHex);
    grad.addColorStop(1, outerRgba);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function jitterGeometryVertices(
  geom: THREE.BufferGeometry,
  rng: SeededRNG,
  amountX: number,
  amountY: number,
  amountZ: number,
  skipBottomY?: number
): THREE.BufferGeometry {
  const pos = geom.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (skipBottomY !== undefined && y <= skipBottomY) continue;
    pos.setXYZ(
      i,
      pos.getX(i) + rng.range(-amountX, amountX),
      y + rng.range(-amountY, amountY),
      pos.getZ(i) + rng.range(-amountZ, amountZ)
    );
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

function paintVerticalGradient(
  geom: THREE.BufferGeometry,
  bottomColor: number,
  topColor: number
): THREE.BufferGeometry {
  geom.computeBoundingBox();
  const bb = geom.boundingBox!;
  const spanY = Math.max(0.001, bb.max.y - bb.min.y);
  const pos = geom.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const cBot = new THREE.Color(bottomColor);
  const cTop = new THREE.Color(topColor);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - bb.min.y) / spanY));
    tmp.copy(cBot).lerp(cTop, t);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geom;
}

function makePS1StdMaterial(
  params: THREE.MeshStandardMaterialParameters,
  jitterScale = 0.85
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    flatShading: true,
    roughness: 0.92,
    metalness: 0.05,
    ...params,
  });
  applyPS1Material(mat, jitterScale);
  return mat;
}

function createWorldMaterials(textures: TextureLibrary): WorldMaterials {
  const glowSprite = createRadialGlowTexture('rgba(255, 195, 100, 0.95)', 'rgba(255, 120, 20, 0.0)');

  return {
    stone: makePS1StdMaterial({ color: 0xb0b8c0, map: textures.ruinBrick, roughness: 0.94 }),
    mossStone: makePS1StdMaterial({ color: 0xadbab2, map: textures.mossStone, roughness: 0.95 }),
    darkStone: makePS1StdMaterial({ color: 0x747c86, map: textures.ruinBrick, roughness: 0.92 }),
    obsidian: makePS1StdMaterial({
      color: 0x9c8e9e,
      map: textures.obsidianRune,
      emissive: 0x3b121a,
      emissiveMap: textures.obsidianRune,
      emissiveIntensity: 0.42,
      roughness: 0.56,
      metalness: 0.34,
    }),
    obsidianTrim: makePS1StdMaterial({
      color: 0x5c2b34,
      map: textures.obsidianRune,
      emissive: 0x7a1c14,
      emissiveIntensity: 0.65,
      roughness: 0.48,
      metalness: 0.4,
    }),
    bark: makePS1StdMaterial({ color: 0xffffff, map: textures.pineBark, roughness: 0.96 }),
    deadWood: makePS1StdMaterial({ color: 0xffffff, map: textures.deadBark, roughness: 0.95 }),
    woodPlank: makePS1StdMaterial({ color: 0xc8b49e, map: textures.woodPlank, roughness: 0.92 }),
    chestWood: makePS1StdMaterial({ color: 0xd8c8b6, map: textures.chestWood, roughness: 0.85 }),
    iron: makePS1StdMaterial({ color: 0x8f98a6, map: textures.cursedPlate, roughness: 0.56, metalness: 0.62 }),
    rustIron: makePS1StdMaterial({ color: 0xaa9284, map: textures.rustedIron, roughness: 0.72, metalness: 0.5 }),
    goldTrim: makePS1StdMaterial({ color: 0xc29a48, roughness: 0.45, metalness: 0.72 }),
    crimsonCloth: makePS1StdMaterial({
      color: 0xd4a4a8,
      map: textures.crimsonCloth,
      roughness: 0.9,
      side: THREE.DoubleSide,
    }),
    bannerCloth: makePS1StdMaterial({
      color: 0xe6d6d6,
      map: textures.bannerCloth,
      roughness: 0.88,
      side: THREE.DoubleSide,
    }),
    bone: makePS1StdMaterial({ color: 0xdcd2be, map: textures.bone, roughness: 0.85 }),
    // InstancedMeshes using setColorAt keep base color white (0xffffff) to avoid double-darkening!
    pineCanopyLower: makePS1StdMaterial(
      {
        color: 0xffffff,
        map: textures.pineFoliage,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        vertexColors: true,
        roughness: 0.95,
      },
      0.85
    ),
    pineCanopyMid: makePS1StdMaterial(
      {
        color: 0xffffff,
        map: textures.pineFoliage,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        vertexColors: true,
        roughness: 0.94,
      },
      0.85
    ),
    pineCanopyTop: makePS1StdMaterial(
      {
        color: 0xffffff,
        map: textures.pineFoliage,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        vertexColors: true,
        roughness: 0.92,
      },
      0.85
    ),
    willowDrape: makePS1StdMaterial(
      { color: 0xffffff, vertexColors: true, roughness: 0.96, side: THREE.DoubleSide },
      0.9
    ),
    fernMat: makePS1StdMaterial(
      { color: 0xffffff, vertexColors: true, roughness: 0.94, side: THREE.DoubleSide },
      0.75
    ),
    mushroomStem: makePS1StdMaterial({ color: 0xa4a8b8, map: textures.bone, roughness: 0.82 }, 0.7),
    mushroomCap: makePS1StdMaterial(
      {
        color: 0xffffff,
        map: textures.glowMushroom,
        emissive: 0x7acbff,
        emissiveMap: textures.glowMushroom,
        emissiveIntensity: 0.95,
        roughness: 0.45,
      },
      0.75
    ),
    boulderMat: makePS1StdMaterial({ color: 0xffffff, map: textures.mossStone, roughness: 0.96 }, 0.85),
    gravestoneMat: makePS1StdMaterial({ color: 0xffffff, map: textures.ruinBrick, roughness: 0.93 }, 0.8),
    flameOuter: new THREE.MeshBasicMaterial({
      color: 0xff6b1f,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    flameInner: new THREE.MeshBasicMaterial({
      color: 0xffe08a,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    spectralFlame: new THREE.MeshBasicMaterial({
      color: 0x6ec3ff,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    runeEmerald: new THREE.MeshBasicMaterial({
      color: 0x45ffaa,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    runeViolet: new THREE.MeshBasicMaterial({
      color: 0xd93688,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    runeMoon: new THREE.MeshBasicMaterial({
      color: 0x98c4ff,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    lanternGlow: new THREE.MeshBasicMaterial({
      color: 0xffb347,
    }),
    lanternHalo: new THREE.MeshBasicMaterial({
      map: glowSprite,
      color: 0xffa638,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    emberGlow: makePS1StdMaterial({
      color: 0x2a1410,
      emissive: 0xff4c18,
      emissiveIntensity: 1.15,
      roughness: 0.85,
    }),
  };
}

// ---------------------------------------------------------------------------
// Custom Low-Poly Procedural Geometries for Instanced Props
// ---------------------------------------------------------------------------

function buildPineTrunkGeometry(): THREE.BufferGeometry {
  const rng = new SeededRNG(101);
  const g = new THREE.CylinderGeometry(0.18, 0.58, 10.2, 6, 4);
  g.translate(0, 4.1, 0); // -1.0 below ground up to 9.2
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const x = pos.getX(i);
    const z = pos.getZ(i);
    // Subtle organic bend and flared root buttresses at the bottom
    const bendX = Math.sin(y * 0.25) * 0.14;
    const flare = y < 0.8 ? 1.0 + (0.8 - y) * 0.22 : 1.0;
    pos.setXYZ(
      i,
      x * flare + bendX + rng.range(-0.04, 0.04),
      y,
      z * flare + rng.range(-0.04, 0.04)
    );
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

function buildPineCanopyTierGeometry(
  radius: number,
  height: number,
  yOffset: number,
  seed: number,
  botShade: number,
  topShade: number
): THREE.BufferGeometry {
  const rng = new SeededRNG(seed);
  const cone = new THREE.ConeGeometry(radius, height, 7, 2);
  cone.translate(0, yOffset + height * 0.5, 0);
  const pos = cone.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const x = pos.getX(i);
    const z = pos.getZ(i);
    // Jagged hanging bough tips around the bottom rim
    const isBottom = y < yOffset + height * 0.2;
    const radialScale = isBottom ? rng.range(0.82, 1.24) : rng.range(0.92, 1.08);
    const droop = isBottom ? rng.range(-0.55, 0.12) : rng.range(-0.12, 0.12);
    pos.setXYZ(i, x * radialScale, y + droop, z * radialScale);
  }
  pos.needsUpdate = true;
  cone.computeVertexNormals();
  return paintVerticalGradient(cone, botShade, topShade);
}

function buildDeadWillowTrunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.28, 0.68, 6.2, 6, 3);
  trunk.translate(0, 2.2, 0);
  // Twist and bend trunk
  const tPos = trunk.getAttribute('position');
  for (let i = 0; i < tPos.count; i++) {
    const y = tPos.getY(i);
    const angle = y * 0.28;
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    const bend = Math.max(0, y) * 0.14;
    tPos.setXYZ(
      i,
      x * Math.cos(angle) - z * Math.sin(angle) + bend,
      y,
      x * Math.sin(angle) + z * Math.cos(angle)
    );
  }
  tPos.needsUpdate = true;
  trunk.computeVertexNormals();
  parts.push(trunk);

  // 4 crooked diverging dead boughs
  const branchSpecs = [
    { rx: 0.62, rz: 0.55, len: 4.8, y: 4.3, rTop: 0.06, rBot: 0.24 },
    { rx: -0.58, rz: -0.45, len: 4.4, y: 4.6, rTop: 0.05, rBot: 0.22 },
    { rx: 0.42, rz: -0.68, len: 4.1, y: 3.9, rTop: 0.05, rBot: 0.2 },
    { rx: -0.48, rz: 0.65, len: 3.8, y: 4.9, rTop: 0.05, rBot: 0.18 },
  ];
  for (const b of branchSpecs) {
    const br = new THREE.CylinderGeometry(b.rTop, b.rBot, b.len, 5, 2);
    br.translate(0, b.len * 0.5, 0);
    br.rotateX(b.rx);
    br.rotateZ(b.rz);
    br.translate(0.55, b.y, 0);
    parts.push(br);
  }

  return mergeSimpleGeometries(parts);
}

function buildWillowDrapeGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const count = 7;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + 0.3;
    const rad = 1.65 + (i % 2) * 0.9;
    const h = 3.2 + (i % 3) * 0.85;
    const strip = new THREE.PlaneGeometry(1.05, h, 1, 3);
    strip.translate(0, -h * 0.5, 0);
    const p = strip.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const y = p.getY(k);
      // Taper tip at bottom
      const t = 1.0 + y / h; // 1 at top, 0 at bottom
      p.setX(k, p.getX(k) * (0.25 + 0.75 * t));
      p.setZ(k, Math.sin(t * Math.PI) * 0.22);
    }
    p.needsUpdate = true;
    strip.rotateY(a);
    strip.translate(Math.cos(a) * rad + 0.55, 6.2 + (i % 2) * 0.65, Math.sin(a) * rad);
    paintVerticalGradient(strip, 0x3b4942, 0x8fa399);
    parts.push(strip);
  }
  return mergeSimpleGeometries(parts);
}

function buildBoulderGeometry(): THREE.BufferGeometry {
  const rng = new SeededRNG(202);
  const g = new THREE.DodecahedronGeometry(1.0, 0);
  jitterGeometryVertices(g, rng, 0.22, 0.18, 0.22);
  return g;
}

function buildGravestoneGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Plinth base
  const base = new THREE.BoxGeometry(1.05, 0.45, 0.55);
  base.translate(0, 0.05, 0);
  parts.push(base);
  // Main slab
  const slab = new THREE.BoxGeometry(0.82, 1.55, 0.24);
  slab.translate(0, 0.95, 0);
  parts.push(slab);
  // Gothic pointed crown cap
  const crown = new THREE.ConeGeometry(0.56, 0.55, 4);
  crown.rotateY(Math.PI * 0.25);
  crown.scale(1.0, 1.0, 0.32);
  crown.translate(0, 1.98, 0);
  parts.push(crown);
  return mergeSimpleGeometries(parts);
}

function buildMushroomStemGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.11, 0.22, 1.35, 6, 3);
  g.translate(0, 0.55, 0);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    p.setX(i, p.getX(i) + Math.sin(y * 2.1) * 0.09);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

function buildMushroomCapGeometry(): THREE.BufferGeometry {
  const top = new THREE.ConeGeometry(0.85, 0.58, 7, 2);
  top.translate(0.08, 1.35, 0);
  const p = top.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    // Slightly bell-curved rim
    if (y > 1.2 && y < 1.55) {
      p.setX(i, p.getX(i) * 1.12);
      p.setZ(i, p.getZ(i) * 1.12);
    }
  }
  p.needsUpdate = true;
  top.computeVertexNormals();
  return top;
}

function buildFernTuftGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const blades = 5;
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + (i % 2) * 0.25;
    const w = 0.34;
    const h = 0.82 + (i % 3) * 0.14;
    const blade = new THREE.PlaneGeometry(w, h, 1, 3);
    blade.translate(0, h * 0.5, 0);
    const p = blade.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const y = p.getY(k);
      const t = y / h;
      // Narrow to a sharp tip and arch outward
      p.setX(k, p.getX(k) * (1.0 - t * 0.88));
      p.setZ(k, t * t * 0.52);
    }
    p.needsUpdate = true;
    blade.rotateY(a);
    paintVerticalGradient(blade, 0x26322b, 0xa8bfa8);
    parts.push(blade);
  }
  return mergeSimpleGeometries(parts);
}

function buildLanternPostGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const plinth = new THREE.CylinderGeometry(0.22, 0.32, 0.8, 6);
  plinth.translate(0, 0.1, 0);
  parts.push(plinth);

  const pole = new THREE.CylinderGeometry(0.08, 0.12, 4.4, 6);
  pole.translate(0, 2.5, 0);
  parts.push(pole);

  const arm = new THREE.BoxGeometry(0.1, 0.1, 1.15);
  arm.translate(0, 4.65, 0.5);
  parts.push(arm);

  const brace = new THREE.BoxGeometry(0.08, 0.72, 0.08);
  brace.rotateX(Math.PI * 0.25);
  brace.translate(0, 4.35, 0.28);
  parts.push(brace);

  const cap = new THREE.ConeGeometry(0.28, 0.26, 4);
  cap.rotateY(Math.PI * 0.25);
  cap.translate(0, 4.44, 0.98);
  parts.push(cap);

  const bottomCap = new THREE.BoxGeometry(0.32, 0.08, 0.32);
  bottomCap.translate(0, 3.88, 0.98);
  parts.push(bottomCap);

  return mergeSimpleGeometries(parts);
}

// ---------------------------------------------------------------------------
// Architectural Helper Builders
// ---------------------------------------------------------------------------

function createFireFlameGroup(
  outerMat: THREE.Material,
  innerMat: THREE.Material,
  scale = 1.0
): THREE.Group {
  const group = new THREE.Group();
  const outer = new THREE.Mesh(new THREE.ConeGeometry(0.52, 1.45, 5), outerMat);
  outer.position.y = 0.68;
  group.add(outer);

  const outer2 = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.15, 5), outerMat);
  outer2.position.set(0.14, 0.55, -0.08);
  outer2.rotation.z = -0.18;
  group.add(outer2);

  const inner = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.98, 5), innerMat);
  inner.position.y = 0.48;
  group.add(inner);

  group.scale.setScalar(scale);
  return group;
}

function createBrazierAssembly(
  mats: WorldMaterials,
  scale = 1.0,
  spectral = false
): { group: THREE.Group; flameGroup: THREE.Group; emberMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();

  const emberMat = makePS1StdMaterial({
    color: 0x261614,
    emissive: spectral ? 0x3b8cff : 0xff5a1a,
    emissiveIntensity: 1.25,
    roughness: 0.85,
  });

  const scultaShrine = getPreloadedModel('gothic_shrine', 0.75);
  if (scultaShrine) {
    scultaShrine.scale.setScalar(1.12);
    group.add(scultaShrine);
  } else {
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.96, 1.15, 8), mats.darkStone);
    ped.position.y = 0.15;
    group.add(ped);

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.52, 0.72, 7), mats.iron);
    stem.position.y = 0.95;
    group.add(stem);

    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.48, 0.56, 8), mats.iron);
    bowl.position.y = 1.48;
    group.add(bowl);

    const coals = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.64, 0.18, 7), emberMat);
    coals.position.y = 1.72;
    group.add(coals);

    // 4 wrought-iron spikes around bowl rim
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.45, 4), mats.iron);
      spike.position.set(Math.cos(a) * 0.88, 1.88, Math.sin(a) * 0.88);
      spike.rotation.z = -Math.cos(a) * 0.3;
      spike.rotation.x = Math.sin(a) * 0.3;
      group.add(spike);
    }
  }

  const flameGroup = createFireFlameGroup(
    spectral ? mats.spectralFlame : mats.flameOuter,
    spectral ? mats.runeMoon : mats.flameInner,
    1.0
  );
  flameGroup.position.y = 1.76;
  group.add(flameGroup);

  group.scale.setScalar(scale);
  return { group, flameGroup, emberMat };
}

function createBrokenPillar(
  mats: WorldMaterials,
  height: number,
  radius: number,
  rng: SeededRNG,
  obsidian = false
): THREE.Group {
  const g = new THREE.Group();
  const mat = obsidian ? mats.obsidian : rng.chance(0.55) ? mats.mossStone : mats.stone;

  const base = new THREE.Mesh(new THREE.BoxGeometry(radius * 2.5, 1.2, radius * 2.5), mat);
  base.position.y = -0.2;
  g.add(base);

  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.92, radius, height + 1.0, 8),
    mat
  );
  shaft.position.y = height * 0.5 - 0.5;
  g.add(shaft);

  // Jagged fractured crown
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.55, radius * 0.94, 0.85, 6), mat);
  cap.position.y = height + 0.35;
  cap.rotation.set(rng.range(-0.28, 0.28), rng.range(0, Math.PI), rng.range(-0.28, 0.28));
  g.add(cap);

  return g;
}

function createGothicArch(
  mats: WorldMaterials,
  span: number,
  height: number,
  brokenRight = false,
  obsidian = false
): THREE.Group {
  const g = new THREE.Group();
  const mat = obsidian ? mats.obsidian : mats.mossStone;
  const trimMat = obsidian ? mats.obsidianTrim : mats.darkStone;
  const half = span * 0.5;

  // Left pier
  const leftPier = new THREE.Mesh(new THREE.BoxGeometry(1.45, height + 2.0, 1.45), mat);
  leftPier.position.set(-half, height * 0.5 - 1.0, 0);
  g.add(leftPier);

  const leftCap = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.55, 1.85), trimMat);
  leftCap.position.set(-half, height, 0);
  g.add(leftCap);

  // Right pier (shorter if broken)
  const rightH = brokenRight ? height * 0.62 : height;
  const rightPier = new THREE.Mesh(new THREE.BoxGeometry(1.45, rightH + 2.0, 1.45), mat);
  rightPier.position.set(half, rightH * 0.5 - 1.0, 0);
  g.add(rightPier);

  if (!brokenRight) {
    const rightCap = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.55, 1.85), trimMat);
    rightCap.position.set(half, height, 0);
    g.add(rightCap);

    // Pointed gothic arch shoulders meeting at apex
    const beamLen = Math.hypot(half + 0.4, 2.2);
    const angle = Math.atan2(2.2, half);

    const leftRib = new THREE.Mesh(new THREE.BoxGeometry(beamLen, 0.95, 1.25), mat);
    leftRib.position.set(-half * 0.5, height + 1.15, 0);
    leftRib.rotation.z = angle;
    g.add(leftRib);

    const rightRib = new THREE.Mesh(new THREE.BoxGeometry(beamLen, 0.95, 1.25), mat);
    rightRib.position.set(half * 0.5, height + 1.15, 0);
    rightRib.rotation.z = -angle;
    g.add(rightRib);

    const keystone = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.45, 4), trimMat);
    keystone.rotateY(Math.PI * 0.25);
    keystone.position.set(0, height + 2.55, 0);
    g.add(keystone);
  } else {
    // Partially cantilevered broken left arch stub
    const stub = new THREE.Mesh(new THREE.BoxGeometry(half * 0.95, 0.95, 1.2), mat);
    stub.position.set(-half * 0.58, height + 0.95, 0);
    stub.rotation.z = 0.36;
    g.add(stub);

    // Fallen rubble blocks beside the right pier
    const rubble1 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.85, 1.15), mat);
    rubble1.position.set(half - 0.8, 0.3, 1.3);
    rubble1.rotation.set(0.18, 0.5, 0.26);
    g.add(rubble1);

    const rubble2 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.65, 0.95), trimMat);
    rubble2.position.set(half + 1.1, 0.22, -0.7);
    rubble2.rotation.set(-0.22, -0.8, 0.14);
    g.add(rubble2);
  }

  return g;
}

// ---------------------------------------------------------------------------
// Main World Builder
// ---------------------------------------------------------------------------

export function buildWorld(
  scene: THREE.Scene,
  terrain: TerrainSystem,
  textures: TextureLibrary
): WorldBuildResult {
  const rng = new SeededRNG(907731);
  const mats = createWorldMaterials(textures);

  const interactables: InteractablePoint[] = [];
  const shrines: ShrineInfo[] = SHRINES.map((s) => ({ ...s }));
  const elderSeals: ElderSealInfo[] = ELDER_SEALS.map((e) => ({ ...e }));

  const lightSources: DynamicLightSource[] = [];
  const shrineRuntimes: ShrineRuntime[] = [];
  const sealRuntimes: SealRuntime[] = [];
  const chestRuntimes: ChestRuntime[] = [];
  const weaponRuntimes: WorldWeaponRuntime[] = [];
  const brazierAnims: BrazierFlameAnim[] = [];
  const swayAnims: SwayPropAnim[] = [];
  const bannerAnims: BannerAnim[] = [];
  const exclusions: ExclusionCircle[] = [];

  let colliderCounter = 0;
  const addCircleCollider = (x: number, z: number, radius: number, tag = 'prop') => {
    if (radius <= 0.1) return;
    terrain.addCollider({
      id: `${tag}_${++colliderCounter}`,
      kind: 'circle',
      x,
      z,
      radius,
    });
  };
  const addBoxCollider = (x: number, z: number, halfW: number, halfD: number, tag = 'wall') => {
    terrain.addCollider({
      id: `${tag}_${++colliderCounter}`,
      kind: 'box',
      x,
      z,
      halfW,
      halfD,
    });
  };
  const addExclusion = (x: number, z: number, radius: number) => {
    exclusions.push({ x, z, rSq: radius * radius });
  };
  const isExcluded = (x: number, z: number): boolean => {
    for (let i = 0; i < exclusions.length; i++) {
      const ex = exclusions[i]!;
      const dx = x - ex.x;
      const dz = z - ex.z;
      if (dx * dx + dz * dz < ex.rSq) return true;
    }
    return false;
  };
  const isOnRavineBridgeZone = (x: number, z: number): boolean =>
    Math.abs(x) < 18 && z < -134 && z > -182;

  // Register core landmark/shrine/seal exclusions first so forest never invades plazas or boss arenas
  const landmarkClearRadii: Record<string, number> = {
    lm_lantern_clearing: 23,
    lm_hanged_chapel: 28,
    lm_sunken_nave: 35,
    lm_witches_circle: 30,
    lm_forgotten_king_barrow: 35,
    lm_world_root: 34,
    lm_ravine_bridge: 20,
    lm_ashen_coliseum: 43,
  };
  for (const lm of LANDMARKS) {
    addExclusion(lm.x, lm.z, landmarkClearRadii[lm.id] ?? lm.radius);
  }
  for (const s of shrines) {
    addExclusion(s.x, s.z, 9.5);
  }
  for (const e of elderSeals) {
    addExclusion(e.x, e.z, 10.5);
  }

  // -------------------------------------------------------------------------
  // 1. TERRAIN, LIGHTING, NOCTURNAL SKYBOX, WATER, & FLOATING MOTES
  // -------------------------------------------------------------------------

  const terrainMesh = terrain.buildTerrainMesh(textures);
  scene.add(terrainMesh);

  // Nocturnal Hemisphere + Pale Silver Moonlight + subtle cool rim fill
  const hemiLight = new THREE.HemisphereLight(0x637fb5, 0x1e2a23, 0.98);
  scene.add(hemiLight);

  const moonLight = new THREE.DirectionalLight(0xc8dcfb, 1.35);
  moonLight.position.set(22, 118, -165);
  scene.add(moonLight);

  const rimLight = new THREE.DirectionalLight(0x4b638c, 0.45);
  rimLight.position.set(-75, 42, 115);
  scene.add(rimLight);

  // Dramatic Sky Group (moves with player XZ in update so it feels infinite)
  const skyGroup = new THREE.Group();

  // Starfield Dome
  const starTex = textures.skyStars;
  starTex.wrapS = THREE.RepeatWrapping;
  starTex.wrapT = THREE.RepeatWrapping;
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(288, 24, 16),
    new THREE.MeshBasicMaterial({
      map: starTex,
      color: 0x9ab0db,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    })
  );
  skyDome.frustumCulled = false;
  skyDome.renderOrder = -10;
  skyGroup.add(skyDome);

  // Dark nocturnal horizon band to seamlessly hide terrain horizon seam
  const horizonBand = new THREE.Mesh(
    new THREE.CylinderGeometry(278, 278, 72, 24, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x090e16,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.72,
    })
  );
  horizonBand.position.y = -6;
  horizonBand.frustumCulled = false;
  horizonBand.renderOrder = -9;
  skyGroup.add(horizonBand);

  // Giant Glowing Pale Blood-Silver Moon towering over the Obsidian Citadel (North: -Z)
  const moonGroup = new THREE.Group();
  moonGroup.position.set(14, 112, -238);
  moonGroup.lookAt(0, 14, 0);

  const moonGlowTex = createRadialGlowTexture('rgba(245, 200, 205, 0.75)', 'rgba(130, 50, 75, 0.0)');
  const moonHalo = new THREE.Mesh(
    new THREE.PlaneGeometry(142, 142),
    new THREE.MeshBasicMaterial({
      map: moonGlowTex,
      color: 0xd99ca8,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      fog: false,
      depthWrite: false,
    })
  );
  moonHalo.position.z = -1.5;
  moonHalo.frustumCulled = false;
  moonHalo.renderOrder = -8;
  moonGroup.add(moonHalo);

  const moonDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(66, 66),
    new THREE.MeshBasicMaterial({
      map: textures.bloodMoon,
      color: 0xf4dfe3,
      transparent: true,
      opacity: 0.96,
      fog: false,
      depthWrite: false,
    })
  );
  moonDisc.frustumCulled = false;
  moonDisc.renderOrder = -7;
  moonGroup.add(moonDisc);
  skyGroup.add(moonGroup);

  // Drifting Low-Poly Dark Cloud Strips (two counter-drifting altitude rings)
  const cloudRingA = new THREE.Group();
  const cloudRingB = new THREE.Group();
  const cloudMatDark = new THREE.MeshBasicMaterial({
    color: 0x101624,
    transparent: true,
    opacity: 0.56,
    fog: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const cloudMatMist = new THREE.MeshBasicMaterial({
    color: 0x1b2336,
    transparent: true,
    opacity: 0.36,
    fog: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const buildCloudStrip = (w: number, h: number): THREE.BufferGeometry => {
    const g = new THREE.PlaneGeometry(w, h, 4, 1);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const edgeFade = 1 - Math.min(1, Math.abs(x) / (w * 0.52));
      p.setY(i, y * (0.3 + edgeFade * 0.95) + rng.range(-1.6, 1.6));
    }
    p.needsUpdate = true;
    return g;
  };

  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rng.range(-0.18, 0.18);
    const rad = rng.range(188, 224);
    const y = rng.range(54, 98);
    const strip = new THREE.Mesh(
      buildCloudStrip(rng.range(48, 86), rng.range(9, 17)),
      i % 2 === 0 ? cloudMatDark : cloudMatMist
    );
    strip.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
    strip.lookAt(0, y - 16, 0);
    strip.frustumCulled = false;
    strip.renderOrder = -6;
    cloudRingA.add(strip);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rng.range(-0.22, 0.22);
    const rad = rng.range(164, 198);
    const y = rng.range(78, 122);
    const strip = new THREE.Mesh(buildCloudStrip(rng.range(42, 72), rng.range(7, 13)), cloudMatMist);
    strip.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
    strip.lookAt(0, y - 14, 0);
    strip.frustumCulled = false;
    strip.renderOrder = -5;
    cloudRingB.add(strip);
  }
  skyGroup.add(cloudRingA, cloudRingB);
  scene.add(skyGroup);

  // Dark Reflective Water Plane at WATER_LEVEL
  const waterTex = textures.waterTex;
  waterTex.wrapS = THREE.RepeatWrapping;
  waterTex.wrapT = THREE.RepeatWrapping;
  waterTex.repeat.set(52, 52);

  const waterMat = new THREE.MeshStandardMaterial({
    map: waterTex,
    color: 0x224143,
    emissive: 0x091d20,
    emissiveIntensity: 0.42,
    roughness: 0.22,
    metalness: 0.46,
    transparent: true,
    opacity: 0.84,
  });
  const waterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD_SIZE + 48, WORLD_SIZE + 48, 28, 28),
    waterMat
  );
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = WATER_LEVEL;
  waterMesh.receiveShadow = false;
  scene.add(waterMesh);

  // Nocturnal Firefly / Ash Mote Particles (~900 motes toroidally wrapped around player)
  const MOTE_COUNT = 900;
  const MOTE_BOX = 114;
  const MOTE_HALF = MOTE_BOX * 0.5;
  const motePositions = new Float32Array(MOTE_COUNT * 3);
  const moteColors = new Float32Array(MOTE_COUNT * 3);
  const moteBaseX = new Float32Array(MOTE_COUNT);
  const moteBaseZ = new Float32Array(MOTE_COUNT);
  const moteHeightOff = new Float32Array(MOTE_COUNT);
  const moteGroundY = new Float32Array(MOTE_COUNT);
  const motePhase = new Float32Array(MOTE_COUNT);
  const moteSpeed = new Float32Array(MOTE_COUNT);

  const motePalette = [
    new THREE.Color(0xffbe55), // warm amber firefly
    new THREE.Color(0x7be6ff), // pale spectral cyan
    new THREE.Color(0x5ef5a8), // marsh emerald wisp
    new THREE.Color(0xb67cff), // fungal hollow spore
    new THREE.Color(0xff7240), // drifting citadel ash ember
  ];

  for (let i = 0; i < MOTE_COUNT; i++) {
    const wx = rng.range(-MOTE_HALF, MOTE_HALF);
    const wz = 110 + rng.range(-MOTE_HALF, MOTE_HALF);
    const gy = Math.max(terrain.getHeight(wx, wz), WATER_LEVEL);
    const hOff = rng.range(0.6, 9.5);
    moteBaseX[i] = wx;
    moteBaseZ[i] = wz;
    moteHeightOff[i] = hOff;
    moteGroundY[i] = gy;
    motePhase[i] = rng.range(0, Math.PI * 2);
    moteSpeed[i] = rng.range(0.55, 1.45);

    motePositions[i * 3] = wx;
    motePositions[i * 3 + 1] = gy + hOff;
    motePositions[i * 3 + 2] = wz;

    // Weight palette heavily toward amber, cyan, and emerald
    const r = rng.next();
    const col =
      r < 0.36
        ? motePalette[0]!
        : r < 0.64
          ? motePalette[1]!
          : r < 0.84
            ? motePalette[2]!
            : r < 0.94
              ? motePalette[3]!
              : motePalette[4]!;
    moteColors[i * 3] = col.r;
    moteColors[i * 3 + 1] = col.g;
    moteColors[i * 3 + 2] = col.b;
  }

  const moteGeom = new THREE.BufferGeometry();
  moteGeom.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  moteGeom.setAttribute('color', new THREE.BufferAttribute(moteColors, 3));
  const moteSpriteTex = createRadialGlowTexture('rgba(255, 255, 255, 1.0)', 'rgba(255, 255, 255, 0.0)');
  const moteMat = new THREE.PointsMaterial({
    size: 0.14,
    map: moteSpriteTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const motePoints = new THREE.Points(moteGeom, moteMat);
  motePoints.frustumCulled = false;
  scene.add(motePoints);

  // -------------------------------------------------------------------------
  // 2. INTERACTIVE WORLD OBJECT DEFINITIONS & EXCLUSIONS
  // -------------------------------------------------------------------------

  interface WorldWeaponSpec {
    weaponId: string;
    x: number;
    z: number;
    propStyle: 'chopping_block' | 'wagon' | 'waystone' | 'altar' | 'ritual_plinth' | 'sarcophagus' | 'bog_stump' | 'memorial' | 'war_monolith';
    tiltX?: number;
    tiltZ?: number;
  }

  const WORLD_WEAPON_SPECS: WorldWeaponSpec[] = [
    { weaponId: 'woodsmans_hatchet', x: 14, z: 126, propStyle: 'chopping_block', tiltX: 0.25, tiltZ: 0.35 },
    { weaponId: 'bone_kris', x: -76, z: 134, propStyle: 'wagon', tiltX: -0.2, tiltZ: 0.4 },
    { weaponId: 'watchmans_halberd', x: -12, z: 24, propStyle: 'waystone', tiltX: 0.14, tiltZ: -0.18 },
    { weaponId: 'chapel_silver_blade', x: -154, z: 166, propStyle: 'altar', tiltX: 0.05, tiltZ: 0.08 },
    { weaponId: 'mire_fang_spear', x: -138, z: -172, propStyle: 'ritual_plinth', tiltX: 0.15, tiltZ: 0.2 },
    { weaponId: 'drowned_claymore', x: -168, z: -14, propStyle: 'sarcophagus', tiltX: 0.1, tiltZ: -0.1 },
    { weaponId: 'witch_iron_scythe', x: -155, z: -120, propStyle: 'bog_stump', tiltX: -0.15, tiltZ: 0.22 },
    { weaponId: 'pale_crescent_katana', x: 156, z: 86, propStyle: 'memorial', tiltX: 0.12, tiltZ: 0.15 },
    { weaponId: 'obsidian_warhammer', x: -22, z: -142, propStyle: 'war_monolith', tiltX: -0.12, tiltZ: 0.25 },
  ];

  interface ChestSpec {
    id: string;
    label: string;
    x: number;
    z: number;
    rotY: number;
    biome: BiomeId;
    lootKind: 'relic' | 'weapon' | 'consumable';
    payloadId: string;
    count?: number;
    rarity: ItemRarity;
  }

  // 16 Curated Treasure Chests across all 7 regions (every non-boss relic & weapon + supply caches!)
  const CHEST_SPECS: ChestSpec[] = [
    { id: 'chest_clearing_wall', label: 'Ironbound Chest', x: -18, z: 124, rotY: 0.6, biome: 'lantern_clearing', lootKind: 'relic', payloadId: 'moss_stone_charm', rarity: 'common' },
    { id: 'chest_east_road', label: 'Pilgrim Coffer', x: 66, z: 98, rotY: -1.1, biome: 'lantern_clearing', lootKind: 'relic', payloadId: 'lantern_piercing_sight', rarity: 'uncommon' },
    { id: 'chest_pines_ravine', label: 'Weathered Chest', x: -54, z: 156, rotY: -0.4, biome: 'whispering_pines', lootKind: 'consumable', payloadId: 'moondew_tonic', count: 2, rarity: 'uncommon' },
    { id: 'chest_chapel_belltower', label: 'Chapel Reliquary', x: -161, z: 153, rotY: 1.2, biome: 'whispering_pines', lootKind: 'relic', payloadId: 'soul_harvester_signet', rarity: 'rare' },
    { id: 'chest_forest_crossroads', label: 'Watchman Strongbox', x: -58, z: 38, rotY: -0.9, biome: 'whispering_pines', lootKind: 'weapon', payloadId: 'hunters_falchion', rarity: 'uncommon' },
    { id: 'chest_ruins_colonnade', label: 'Mossy Reliquary', x: -146, z: -34, rotY: 0.3, biome: 'moss_ruins', lootKind: 'relic', payloadId: 'iron_oath_seal', rarity: 'rare' },
    { id: 'chest_ruins_crypt', label: 'Crypt Sarcophagus Chest', x: -182, z: -10, rotY: 1.6, biome: 'moss_ruins', lootKind: 'weapon', payloadId: 'gravekeepers_cleaver', rarity: 'uncommon' },
    { id: 'chest_marsh_boardwalk', label: 'Waterlogged Chest', x: -112, z: -148, rotY: 0.8, biome: 'blackwater_marsh', lootKind: 'relic', payloadId: 'vampiric_fang', rarity: 'rare' },
    { id: 'chest_marsh_wreck', label: 'Drowned Captain Chest', x: -154, z: -176, rotY: -0.6, biome: 'blackwater_marsh', lootKind: 'weapon', payloadId: 'iron_flanged_mace', rarity: 'uncommon' },
    { id: 'chest_marsh_fen', label: 'Bog-Iron Coffer', x: -64, z: -158, rotY: 2.2, biome: 'blackwater_marsh', lootKind: 'consumable', payloadId: 'soul_frost_oil', count: 2, rarity: 'rare' },
    { id: 'chest_barrows_mausoleum', label: 'Mausoleum Coffer', x: 136, z: 94, rotY: -0.5, biome: 'moonlit_barrows', lootKind: 'relic', payloadId: 'ring_pale_moon', rarity: 'uncommon' },
    { id: 'chest_barrows_crypt', label: 'Royal Barrow Chest', x: 182, z: 52, rotY: 2.6, biome: 'moonlit_barrows', lootKind: 'relic', payloadId: 'crow_feather_anklet', rarity: 'rare' },
    { id: 'chest_briar_grotto', label: 'Spore-Crusted Chest', x: 146, z: -68, rotY: 1.9, biome: 'briar_hollow', lootKind: 'weapon', payloadId: 'wraith_soul_edge', rarity: 'epic' },
    { id: 'chest_briar_roots', label: 'World-Root Reliquary', x: 136, z: -158, rotY: 0.4, biome: 'briar_hollow', lootKind: 'consumable', payloadId: 'cracked_soul_vessel', count: 2, rarity: 'rare' },
    { id: 'chest_citadel_approach', label: 'Ashen Vanguard Chest', x: 26, z: -144, rotY: -1.3, biome: 'obsidian_citadel', lootKind: 'consumable', payloadId: 'ember_resin', count: 3, rarity: 'rare' },
    { id: 'chest_citadel_armory', label: 'Obsidian Vault Chest', x: -32, z: -218, rotY: 0.9, biome: 'obsidian_citadel', lootKind: 'weapon', payloadId: 'abyssal_stiletto', rarity: 'epic' },
  ];

  // 12 Lore Monolith coordinates matched verbatim to lore_01..lore_12 regions & narratives
  const MONOLITH_COORDS: Array<{ id: string; x: number; z: number; rotY: number }> = [
    { id: 'lore_01', x: 11, z: 102, rotY: -0.45 },     // Vigil of the Cursed Knight (Lantern Clearing)
    { id: 'lore_02', x: -9, z: 91, rotY: 0.35 },       // Pact of Three Elder Seals (North Arch exit)
    { id: 'lore_03', x: -62, z: 126, rotY: 0.55 },     // Edict of the Gallows Road (Whispering Pines)
    { id: 'lore_04', x: -134, z: 170, rotY: 2.2 },     // Confession of the Hanged Chapel (Whispering Pines)
    { id: 'lore_05', x: -124, z: -10, rotY: 0.8 },     // Fall of the First Order (Moss-Drowned Ruins)
    { id: 'lore_06', x: -180, z: -30, rotY: 1.5 },     // Rite of the Seal of Stone (Moss-Drowned Ruins)
    { id: 'lore_07', x: -104, z: -118, rotY: -0.35 },  // March of the Drowned Legion (Blackwater Marsh)
    { id: 'lore_08', x: -120, z: -180, rotY: 2.6 },    // Litany of the Witches' Circle (Blackwater Marsh)
    { id: 'lore_09', x: 104, z: 72, rotY: -0.95 },     // Elegy of the Moonlit Kings (Moonlit Barrows)
    { id: 'lore_10', x: 164, z: 10, rotY: 2.9 },       // Oath of the Seal of Bone (Moonlit Barrows)
    { id: 'lore_11', x: 128, z: -126, rotY: -0.75 },   // Gospel of the Dreaming Rot (Briar Hollow)
    { id: 'lore_12', x: 14, z: -135, rotY: -0.3 },     // The Night of Ash (Obsidian Citadel Bridgehead)
  ];

  for (const w of WORLD_WEAPON_SPECS) addExclusion(w.x, w.z, 4.2);
  for (const c of CHEST_SPECS) addExclusion(c.x, c.z, 4.2);
  for (const m of MONOLITH_COORDS) addExclusion(m.x, m.z, 4.4);

  // -------------------------------------------------------------------------
  // 3. HANDCRAFTED ARCHITECTURAL LANDMARKS ACROSS ALL 7 REGIONS
  // -------------------------------------------------------------------------

  const landmarksGroup = new THREE.Group();
  scene.add(landmarksGroup);

  // === LANDMARK 1: THE LANTERN CLEARING (0, 110) ===
  {
    const cx = 0;
    const cz = 110;

    // Circular mossy flagstone sanctuary plaza
    const ringCount = 24;
    const flagGeom = new THREE.BoxGeometry(3.4, 0.36, 2.2);
    for (let ring = 1; ring <= 3; ring++) {
      const rad = ring * 4.4;
      const segs = ring === 1 ? 10 : ring === 2 ? 16 : ringCount;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2 + ring * 0.2;
        const px = cx + Math.cos(a) * rad;
        const pz = cz + Math.sin(a) * rad;
        const py = terrain.getHeight(px, pz);
        const stone = new THREE.Mesh(flagGeom, i % 3 === 0 ? mats.stone : mats.mossStone);
        stone.position.set(px, py - 0.12, pz);
        stone.rotation.y = -a + rng.range(-0.08, 0.08);
        landmarksGroup.add(stone);
      }
    }

    // Broken Gothic Stone Entry Arch on the North Road exit (0, 94)
    const archY = terrain.getHeight(0, 94);
    const northArch = createGothicArch(mats, 8.6, 6.8, true, false);
    northArch.position.set(0, archY, 94);
    landmarksGroup.add(northArch);
    addCircleCollider(-4.3, 94, 0.95, 'clearing_arch_l');
    addCircleCollider(4.3, 94, 0.95, 'clearing_arch_r');

    // Low ruined curved sanctuary wall arcs framing the clearing (gaps left for N/E/W roads)
    const wallAngles = [
      // South-west arc
      1.85, 2.08, 2.31,
      // South-east arc
      0.72, 0.95, 1.18,
      // North-east arc
      -0.88, -0.62,
      // North-west arc
      -2.45, -2.18,
    ];
    for (const a of wallAngles) {
      const wx = cx + Math.cos(a) * 16.5;
      const wz = cz + Math.sin(a) * 16.5;
      const wy = terrain.getHeight(wx, wz);
      const h = rng.range(1.4, 2.6);
      const seg = new THREE.Mesh(new THREE.BoxGeometry(3.8, h + 1.2, 1.05), mats.mossStone);
      seg.position.set(wx, wy + h * 0.5 - 0.6, wz);
      seg.rotation.y = -a + Math.PI * 0.5;
      landmarksGroup.add(seg);
      addCircleCollider(wx, wz, 1.35, 'clearing_wall');
    }

    // Ruined low corner wall hiding the starter Woodsman's Hatchet near (14, 126)
    const hwx = 16.8;
    const hwz = 127.6;
    const hwy = terrain.getHeight(hwx, hwz);
    const hideWallA = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.3, 0.95), mats.mossStone);
    hideWallA.position.set(hwx, hwy + 0.65, hwz);
    hideWallA.rotation.y = -0.55;
    landmarksGroup.add(hideWallA);
    addCircleCollider(hwx, hwz, 1.5, 'hatchet_wall');

    // Broken Knight Statue at (-11, 104) facing the Lantern Hearth
    const sx = -11;
    const sz = 104;
    const sy = terrain.getHeight(sx, sz);
    const statue = new THREE.Group();
    statue.position.set(sx, sy, sz);
    statue.lookAt(0, sy, 112);

    const scultaStatue = getPreloadedModel('knight_statue', 0.7);
    if (scultaStatue) {
      // Sculta knight_statue sword faces +Z, matching statue.lookAt(+Z)
      scultaStatue.scale.setScalar(1.22);
      statue.add(scultaStatue);
    } else {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.5, 2.6), mats.darkStone);
      plinth.position.y = 0.25;
      statue.add(plinth);
      const legs = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.15, 1.1), mats.mossStone);
      legs.position.y = 1.55;
      statue.add(legs);
      const torso = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.55, 0.85), mats.mossStone);
      torso.position.set(0, 2.75, 0.05);
      torso.rotation.x = 0.14;
      statue.add(torso);
      const pauldronL = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), mats.stone);
      pauldronL.position.set(-0.78, 3.25, 0.05);
      statue.add(pauldronL);
      const pauldronR = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), mats.stone);
      pauldronR.position.set(0.78, 3.22, 0.05);
      statue.add(pauldronR);
      const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.65, 6), mats.stone);
      helm.position.set(-0.04, 3.85, 0.12);
      helm.rotation.set(0.28, 0.2, 0.12);
      statue.add(helm);
      const brokenBlade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.35, 0.1), mats.darkStone);
      brokenBlade.position.set(0, 2.05, 0.66);
      statue.add(brokenBlade);
      const crossguard = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.16, 0.18), mats.darkStone);
      crossguard.position.set(0, 2.95, 0.66);
      statue.add(crossguard);
    }
    landmarksGroup.add(statue);
    addCircleCollider(sx, sz, 1.65, 'knight_statue');
  }

  // === LANDMARK 2: THE HANGED CHAPEL (-148, 158) & GALLOWS ROAD ===
  {
    // Overturned Gallows Road Wagon near (-76, 134)
    const wx = -76;
    const wz = 137.4;
    const wy = terrain.getHeight(wx, wz);
    const wagon = new THREE.Group();
    wagon.position.set(wx, wy, wz);
    wagon.rotation.set(0.24, 0.42, -0.34);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.32, 2.1), mats.woodPlank);
    bed.position.y = 0.85;
    wagon.add(bed);
    const side1 = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.85, 0.16), mats.woodPlank);
    side1.position.set(0, 1.35, 0.98);
    wagon.add(side1);
    const side2 = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.72, 0.16), mats.woodPlank);
    side2.position.set(0.1, 1.28, -0.98);
    side2.rotation.z = 0.08;
    wagon.add(side2);
    const wheel1 = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.1, 5, 10), mats.rustIron);
    wheel1.position.set(-1.1, 0.68, 1.15);
    wagon.add(wheel1);
    const wheel2 = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.1, 5, 10), mats.rustIron);
    wheel2.position.set(1.25, 0.25, -1.65);
    wheel2.rotation.x = Math.PI * 0.44;
    wagon.add(wheel2);
    landmarksGroup.add(wagon);
    addCircleCollider(wx, wz, 2.0, 'gallows_wagon');

    // Wooden Gallows & Swaying Hanging Iron Cages along the approach road
    const gallowsPositions: Array<[number, number, number]> = [
      [-98, 139, 0.35],
      [-114, 154, -2.5],
      [-129, 141, 0.7],
      [-136, 166, -1.8],
    ];
    for (let i = 0; i < gallowsPositions.length; i++) {
      const [gx, gz, rot] = gallowsPositions[i]!;
      const gy = terrain.getHeight(gx, gz);
      const gal = new THREE.Group();
      gal.position.set(gx, gy, gz);
      gal.rotation.y = rot;

      const post = new THREE.Mesh(new THREE.BoxGeometry(0.36, 6.4, 0.36), mats.woodPlank);
      post.position.y = 2.6;
      gal.add(post);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.3, 0.3), mats.woodPlank);
      arm.position.set(1.1, 5.55, 0);
      gal.add(arm);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.22, 0.22), mats.woodPlank);
      brace.position.set(0.55, 4.95, 0);
      brace.rotation.z = 0.78;
      gal.add(brace);

      // Hanging rope + iron gibbet cage pivot
      const cagePivot = new THREE.Group();
      cagePivot.position.set(2.1, 5.4, 0);
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.55, 5), mats.bone);
      rope.position.y = -0.78;
      cagePivot.add(rope);
      const topRing = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.05, 5, 8), mats.rustIron);
      topRing.rotation.x = Math.PI * 0.5;
      topRing.position.y = -1.65;
      cagePivot.add(topRing);
      const botRing = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.05, 5, 8), mats.rustIron);
      botRing.rotation.x = Math.PI * 0.5;
      botRing.position.y = -2.85;
      cagePivot.add(botRing);
      for (let b = 0; b < 4; b++) {
        const ba = (b / 4) * Math.PI * 2;
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.25, 4), mats.rustIron);
        bar.position.set(Math.cos(ba) * 0.45, -2.25, Math.sin(ba) * 0.45);
        cagePivot.add(bar);
      }
      gal.add(cagePivot);
      swayAnims.push({
        object: cagePivot,
        phase: i * 1.7,
        ampX: 0.05,
        ampZ: 0.08,
        speed: 1.25 + i * 0.12,
      });

      landmarksGroup.add(gal);
      addCircleCollider(gx, gz, 0.55, 'gallows_post');
    }

    // Crumbling Gothic Stone Nave centered around (-148, 158)
    const chX = -148;
    const chZ = 158;
    const chRot = -0.26; // opens east/southeast toward approach road
    const chapel = new THREE.Group();
    const chY = terrain.getHeight(chX, chZ);
    chapel.position.set(chX, chY, chZ);
    chapel.rotation.y = chRot;

    // Flagstone nave floor
    const naveFloor = new THREE.Mesh(new THREE.BoxGeometry(20, 0.6, 13), mats.darkStone);
    naveFloor.position.set(-1, -0.22, 0);
    chapel.add(naveFloor);

    // North & South crumbling gothic walls with pointed lancet openings
    for (const side of [-1, 1]) {
      const wz = side * 6.8;
      for (let seg = 0; seg < 4; seg++) {
        const sx = -8.5 + seg * 5.2;
        const h = seg === 0 ? 7.2 : seg === 3 ? 4.4 : 6.1;
        const pier = new THREE.Mesh(new THREE.BoxGeometry(1.5, h + 1.8, 1.15), mats.mossStone);
        pier.position.set(sx, h * 0.5 - 0.9, wz);
        chapel.add(pier);

        if (seg < 3) {
          // Low sill + lintel creating gothic window opening
          const sill = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.2, 0.95), mats.stone);
          sill.position.set(sx + 2.6, 0.5, wz);
          chapel.add(sill);

          if (seg < 2 || side === -1) {
            const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.9, 1.1, 1.0), mats.darkStone);
            lintel.position.set(sx + 2.6, h - 0.65, wz);
            chapel.add(lintel);
          }
        }

        // Transform pier position to world for collider
        const cosR = Math.cos(chRot);
        const sinR = Math.sin(chRot);
        const wpx = chX + sx * cosR + wz * sinR;
        const wpz = chZ - sx * sinR + wz * cosR;
        addCircleCollider(wpx, wpz, 1.15, 'chapel_wall');
      }
    }

    // West Apse Back Wall behind altar
    const apseWall = new THREE.Mesh(new THREE.BoxGeometry(1.3, 8.6, 13.8), mats.mossStone);
    apseWall.position.set(-10.5, 3.6, 0);
    chapel.add(apseWall);
    // Pointed gable triangle peak
    const gable = new THREE.Mesh(new THREE.ConeGeometry(7.2, 4.8, 4), mats.darkStone);
    gable.rotateY(Math.PI * 0.25);
    gable.scale.set(0.18, 1.0, 1.0);
    gable.position.set(-10.5, 9.5, 0);
    chapel.add(gable);

    // Collapsed wooden roof rafters angled into the sky
    for (let r = 0; r < 3; r++) {
      const rx = -7.5 + r * 5.2;
      const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 11.2), mats.woodPlank);
      rafter.position.set(rx, 6.4 - r * 0.5, r === 1 ? -1.4 : 0.8);
      rafter.rotation.x = r === 1 ? 0.34 : -0.22;
      chapel.add(rafter);
    }

    // Broken Steeple Spire rising ~21m on NW corner
    const spire = new THREE.Group();
    spire.position.set(-12.2, 0, -5.8);
    const towerBase = new THREE.Mesh(new THREE.BoxGeometry(5.2, 13.5, 5.2), mats.darkStone);
    towerBase.position.y = 5.8;
    spire.add(towerBase);
    const belfry = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.6, 4.4), mats.mossStone);
    belfry.position.y = 14.1;
    spire.add(belfry);
    const steepleCone = new THREE.Mesh(new THREE.ConeGeometry(3.1, 7.6, 4), mats.obsidian);
    steepleCone.rotateY(Math.PI * 0.25);
    steepleCone.position.set(0.15, 19.2, 0);
    steepleCone.rotation.z = -0.09;
    spire.add(steepleCone);
    // Crooked iron cross atop spire
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.8, 0.22), mats.rustIron);
    crossV.position.set(0.45, 23.4, 0);
    crossV.rotation.z = -0.18;
    spire.add(crossV);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.2, 0.2), mats.rustIron);
    crossH.position.set(0.55, 23.8, 0);
    crossH.rotation.z = -0.18;
    spire.add(crossH);
    chapel.add(spire);
    addCircleCollider(chX - 10.2, chZ - 8.5, 3.0, 'chapel_spire');
    addCircleCollider(chX - 10.2, chZ + 2.6, 2.0, 'chapel_apse');

    landmarksGroup.add(chapel);

    // Subtle candlelight glow at the Hanged Chapel Altar (-154, 166)
    const altarY = terrain.getHeight(-154, 166);
    lightSources.push({
      id: 'light_chapel_altar',
      position: new THREE.Vector3(-154, altarY + 2.4, 166),
      color: 0xd8c89c,
      baseIntensity: 10.5,
      distance: 24,
      flickerAmp: 0.14,
      flickerSpeed: 5.8,
      phase: 1.2,
      priority: 1.1,
      active: true,
    });
  }

  // === LANDMARK 3: MOSS-DROWNED RUINS & SUNKEN COLONNADE (-162, -24) ===
  {
    const rcX = -162;
    const rcZ = -24;

    // Two parallel colonnade rows leading southwest from (-136, -4) into (-162, -24)
    const dirX = -0.79;
    const dirZ = -0.61;
    const perpX = -dirZ;
    const perpZ = dirX;
    for (let i = 0; i < 6; i++) {
      const dist = i * 6.8;
      const cx = -134 + dirX * dist;
      const cz = -2 + dirZ * dist;
      for (const side of [-1, 1]) {
        const px = cx + perpX * side * 6.4;
        const pz = cz + perpZ * side * 6.4;
        const py = terrain.getHeight(px, pz);
        const h = i % 2 === 0 ? rng.range(8.5, 12.2) : rng.range(4.2, 7.6);
        const pillar = createBrokenPillar(mats, h, 0.92, rng, false);
        pillar.position.set(px, py, pz);
        landmarksGroup.add(pillar);
        addCircleCollider(px, pz, 1.25, 'colonnade_pillar');
      }

      // Intact stone architrave beam spanning pairs 0 and 2
      if (i === 0 || i === 2) {
        const leftY = terrain.getHeight(cx + perpX * 6.4, cz + perpZ * 6.4);
        const rightY = terrain.getHeight(cx - perpX * 6.4, cz - perpZ * 6.4);
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.25, 14.2), mats.mossStone);
        lintel.position.set(cx, Math.min(leftY, rightY) + 9.2, cz);
        lintel.rotation.y = Math.atan2(perpX, perpZ);
        landmarksGroup.add(lintel);
      }
    }

    // Fallen cylindrical column drums & rubble across the courtyard
    const fallenDrums: Array<[number, number, number]> = [
      [-150, -28, 0.4],
      [-158, -14, -0.9],
      [-145, -18, 1.2],
    ];
    for (const [fx, fz, rot] of fallenDrums) {
      const fy = terrain.getHeight(fx, fz);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.88, 3.6, 8), mats.mossStone);
      drum.rotation.z = Math.PI * 0.5;
      drum.rotation.y = rot;
      drum.position.set(fx, fy + 0.58, fz);
      landmarksGroup.add(drum);
      addCircleCollider(fx, fz, 1.45, 'fallen_drum');
    }

    // Sunken Amphitheater Steps curving around SW rim of (-162, -24)
    for (let tier = 0; tier < 3; tier++) {
      const rad = 18.5 + tier * 2.8;
      const steps = 11;
      for (let s = 0; s < steps; s++) {
        const a = Math.PI * 0.55 + (s / (steps - 1)) * Math.PI * 1.1;
        const sx = rcX + Math.cos(a) * rad;
        const sz = rcZ + Math.sin(a) * rad;
        const sy = terrain.getHeight(sx, sz);
        const bench = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.1 + tier * 0.65, 2.2), mats.mossStone);
        bench.position.set(sx, sy + tier * 0.32 - 0.1, sz);
        bench.rotation.y = -a + Math.PI * 0.5;
        landmarksGroup.add(bench);
      }
    }

    // Crypt Gatehouse & Portcullis Arch framing the Drowned Claymore at (-168, -14)
    const gx = -168;
    const gz = -14;
    const gy = terrain.getHeight(gx, gz);
    const gatehouse = new THREE.Group();
    gatehouse.position.set(gx, gy, gz);
    gatehouse.rotation.y = 0.65;
    const gateArch = createGothicArch(mats, 6.2, 5.4, false, false);
    gateArch.position.z = 2.4;
    gatehouse.add(gateArch);
    // Rusted iron portcullis teeth hanging from arch top
    for (let p = -2; p <= 2; p++) {
      const tooth = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.03, 1.85, 5), mats.rustIron);
      tooth.position.set(p * 0.95, 4.9, 2.4);
      gatehouse.add(tooth);
    }
    // Recessed crypt hood walls behind the sarcophagus
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(7.2, 5.8, 1.1), mats.darkStone);
    backWall.position.set(0, 2.4, -2.8);
    gatehouse.add(backWall);
    const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.9, 5.8), mats.mossStone);
    roofSlab.position.set(0, 5.6, -0.2);
    gatehouse.add(roofSlab);
    landmarksGroup.add(gatehouse);
    addCircleCollider(gx - 2.6, gz - 2.4, 2.2, 'crypt_back');

    lightSources.push({
      id: 'light_ruins_crypt',
      position: new THREE.Vector3(gx, gy + 2.8, gz),
      color: 0x62d9cc,
      baseIntensity: 11,
      distance: 24,
      flickerAmp: 0.12,
      flickerSpeed: 2.3,
      phase: 2.8,
      priority: 1.0,
      active: true,
    });
  }

  // === LANDMARK 4: BLACKWATER MARSH & WITCHES' STONE CIRCLE (-132, -162) ===
  {
    const buildBoardwalkSegment = (ax: number, az: number, bx: number, bz: number) => {
      const dist = Math.hypot(bx - ax, bz - az);
      const plankStep = 1.65;
      const steps = Math.max(2, Math.floor(dist / plankStep));
      const angle = Math.atan2(bx - ax, bz - az);
      const perpX = Math.cos(angle);
      const perpZ = -Math.sin(angle);

      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const px = ax + (bx - ax) * t;
        const pz = az + (bz - az) * t;
        const deckY = Math.max(terrain.getHeight(px, pz), WATER_LEVEL) + 0.36;

        const plank = new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.18, 1.48), mats.woodPlank);
        plank.position.set(px, deckY, pz);
        plank.rotation.y = angle + rng.range(-0.04, 0.04);
        plank.rotation.z = rng.range(-0.03, 0.03);
        landmarksGroup.add(plank);

        // Timber support pilings every 3 planks
        if (i % 3 === 0) {
          for (const side of [-1.45, 1.45]) {
            const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 3.8, 5), mats.woodPlank);
            pile.position.set(px + perpX * side, deckY - 1.25, pz + perpZ * side);
            landmarksGroup.add(pile);
          }
        }
      }
    };

    // Main weathered wooden boardwalk from Bog-Watch Lantern (-92, -126) toward Witches' Circle (-132, -162)
    buildBoardwalkSegment(-92, -126, -108, -140);
    buildBoardwalkSegment(-108, -140, -120, -150);
    // Side pier to boardwalk chest (-112, -148)
    buildBoardwalkSegment(-108, -140, -112, -148);
    // Western marsh boardwalk spur toward Witch Iron Scythe (-155, -120)
    buildBoardwalkSegment(-104, -124, -132, -122);
    buildBoardwalkSegment(-132, -122, -153, -120);

    // Half-submerged weathered marsh skiff near (-150, -173)
    const skiff = new THREE.Group();
    skiff.position.set(-150, WATER_LEVEL + 0.05, -173);
    skiff.rotation.set(0.16, 0.85, -0.22);
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.55, 4.4), mats.woodPlank);
    skiff.add(hull);
    const bow = new THREE.Mesh(new THREE.ConeGeometry(1.1, 1.4, 4), mats.woodPlank);
    bow.rotation.x = Math.PI * 0.5;
    bow.rotation.y = Math.PI * 0.25;
    bow.position.z = 2.6;
    skiff.add(bow);
    landmarksGroup.add(skiff);

    // Witches' Stone Circle (-132, -162): 9 towering rune-carved monoliths + trilithon lintels
    const wcX = -132;
    const wcZ = -162;
    const stoneCount = 9;
    const circleRadius = 19.5;
    const stoneTops: THREE.Vector3[] = [];

    for (let i = 0; i < stoneCount; i++) {
      const a = (i / stoneCount) * Math.PI * 2 + 0.25;
      const sx = wcX + Math.cos(a) * circleRadius;
      const sz = wcZ + Math.sin(a) * circleRadius;
      const sy = Math.max(terrain.getHeight(sx, sz), WATER_LEVEL - 0.3);
      const h = rng.range(5.8, 9.2);

      const mono = new THREE.Group();
      mono.position.set(sx, sy, sz);
      mono.rotation.y = -a + Math.PI * 0.5;
      mono.rotation.z = rng.range(-0.14, 0.14);

      const rock = new THREE.Mesh(new THREE.BoxGeometry(2.1, h + 1.8, 1.15), mats.darkStone);
      rock.position.y = h * 0.5 - 0.9;
      mono.add(rock);

      const tip = new THREE.Mesh(new THREE.ConeGeometry(1.25, 1.8, 4), mats.darkStone);
      tip.rotateY(Math.PI * 0.25);
      tip.scale.set(1.0, 1.0, 0.55);
      tip.position.y = h + 0.75;
      mono.add(tip);

      // Glowing etched emerald rune bands facing the circle center
      const runeStrip = new THREE.Mesh(new THREE.PlaneGeometry(0.95, h * 0.58), mats.runeEmerald);
      runeStrip.position.set(0, h * 0.48, 0.6);
      mono.add(runeStrip);

      landmarksGroup.add(mono);
      addCircleCollider(sx, sz, 1.4, 'witch_monolith');
      stoneTops.push(new THREE.Vector3(sx, sy + h, sz));
    }

    // Add 2 eerie trilithon capstone slabs linking adjacent pairs (skipping entrance side)
    for (const pairIdx of [2, 5]) {
      const pA = stoneTops[pairIdx]!;
      const pB = stoneTops[(pairIdx + 1) % stoneCount]!;
      const mid = pA.clone().add(pB).multiplyScalar(0.5);
      const span = pA.distanceTo(pB);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(span + 1.2, 1.2, 1.65), mats.darkStone);
      lintel.position.set(mid.x, Math.min(pA.y, pB.y) + 0.2, mid.z);
      lintel.lookAt(pB.x, lintel.position.y, pB.z);
      lintel.rotateY(Math.PI * 0.5);
      landmarksGroup.add(lintel);
    }

    // Central ritual stone slab + glowing emerald runic ring
    const wcY = Math.max(terrain.getHeight(wcX, wcZ), WATER_LEVEL + 0.1);
    const altarSlab = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 0.55, 8), mats.darkStone);
    altarSlab.position.set(wcX, wcY + 0.15, wcZ);
    landmarksGroup.add(altarSlab);

    const runeRing = new THREE.Mesh(new THREE.RingGeometry(4.2, 4.75, 24), mats.runeEmerald);
    runeRing.rotation.x = -Math.PI * 0.5;
    runeRing.position.set(wcX, wcY + 0.16, wcZ);
    landmarksGroup.add(runeRing);

    lightSources.push({
      id: 'light_witches_circle',
      position: new THREE.Vector3(wcX, wcY + 3.2, wcZ),
      color: 0x3eff9e,
      baseIntensity: 18,
      distance: 34,
      flickerAmp: 0.18,
      flickerSpeed: 2.6,
      phase: 0.5,
      priority: 1.5,
      active: true,
    });
  }

  // === LANDMARK 5: BARROW OF THE FORGOTTEN KING (168, 32) ===
  {
    const bx = 168;
    const bz = 32;

    // Stone-walled terraced graveyard ridge climbing from shrine_barrows (118, 62) toward (168, 32)
    const terracePoints: Array<[number, number, number]> = [
      [130, 56, -0.52],
      [138, 50, -0.52],
      [146, 44, -0.45],
      [132, 66, -0.52],
      [142, 60, -0.52],
    ];
    for (const [tx, tz, rot] of terracePoints) {
      const ty = terrain.getHeight(tx, tz);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.6, 1.15), mats.stone);
      wall.position.set(tx, ty + 0.65, tz);
      wall.rotation.y = rot;
      landmarksGroup.add(wall);
      addCircleCollider(tx, tz, 1.6, 'barrow_terrace');
    }

    // Small ruined hill mausoleum near (136, 94) for Chest #11
    const mx = 136;
    const mz = 97.5;
    const my = terrain.getHeight(mx, mz);
    const maus = new THREE.Group();
    maus.position.set(mx, my, mz);
    maus.rotation.y = -0.45;
    const mausBody = new THREE.Mesh(new THREE.BoxGeometry(5.6, 4.2, 5.2), mats.stone);
    mausBody.position.y = 1.6;
    maus.add(mausBody);
    const mausRoof = new THREE.Mesh(new THREE.ConeGeometry(4.4, 2.6, 4), mats.darkStone);
    mausRoof.rotateY(Math.PI * 0.25);
    mausRoof.position.y = 4.95;
    maus.add(mausRoof);
    landmarksGroup.add(maus);
    addCircleCollider(mx, mz, 3.0, 'barrows_mausoleum');

    // Twin Iron Crypt Obelisks at (152, 42) and (156, 22) crowned with spectral blue braziers
    const obeliskCoords: Array<[number, number]> = [
      [152, 42],
      [156, 22],
    ];
    for (let i = 0; i < obeliskCoords.length; i++) {
      const [ox, oz] = obeliskCoords[i]!;
      const oy = terrain.getHeight(ox, oz);
      const ob = new THREE.Group();
      ob.position.set(ox, oy, oz);

      const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.0, 3.2), mats.darkStone);
      base.position.y = 0.5;
      ob.add(base);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 1.15, 10.5, 4), mats.iron);
      shaft.rotateY(Math.PI * 0.25);
      shaft.position.y = 6.2;
      ob.add(shaft);
      const brazier = createBrazierAssembly(mats, 1.05, true);
      brazier.group.position.y = 11.2;
      ob.add(brazier.group);
      brazierAnims.push({ flameGroup: brazier.flameGroup, phase: i * 2.1, baseScale: 1.0 });

      landmarksGroup.add(ob);
      addCircleCollider(ox, oz, 1.8, 'barrow_obelisk');

      lightSources.push({
        id: `light_barrow_obelisk_${i}`,
        position: new THREE.Vector3(ox, oy + 12.6, oz),
        color: 0x6eaaff,
        baseIntensity: 14,
        distance: 28,
        flickerAmp: 0.16,
        flickerSpeed: 4.1,
        phase: i * 1.9,
        priority: 1.25,
        active: true,
      });
    }

    // Grand Stone Burial Mound Tomb Entrance at (187, 32) facing west into the circular arena (168, 32)
    const tombX = 187;
    const tombZ = 32;
    const tombY = terrain.getHeight(tombX, tombZ);
    const tomb = new THREE.Group();
    tomb.position.set(tombX, tombY, tombZ);
    tomb.rotation.y = -Math.PI * 0.5; // faces -X toward (168, 32)

    // Colossal burial mound dome behind facade
    const mound = new THREE.Mesh(new THREE.SphereGeometry(14, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.52), mats.mossStone);
    mound.scale.set(1.25, 0.88, 1.1);
    mound.position.set(0, -1.2, -9.2);
    tomb.add(mound);

    // Megalithic stone facade lintel & flanking guardian piers
    const facadeArch = createGothicArch(mats, 9.4, 8.2, false, false);
    tomb.add(facadeArch);

    // Recessed Iron Tomb Doors with giant Crown Sigil
    const door = new THREE.Mesh(new THREE.BoxGeometry(7.8, 7.8, 0.85), mats.iron);
    door.position.set(0, 3.6, -1.2);
    tomb.add(door);
    const crownBand = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.18, 5, 8), mats.goldTrim);
    crownBand.position.set(0, 4.4, -0.72);
    tomb.add(crownBand);
    for (let s = -2; s <= 2; s++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.85, 4), mats.goldTrim);
      spike.position.set(s * 0.42, 5.75, -0.72);
      tomb.add(spike);
    }
    landmarksGroup.add(tomb);
    addBoxCollider(tombX + 2.5, tombZ, 5.5, 9.5, 'barrow_tomb');

    // Low broken stone ring edging the circular fighting terrace at (168, 32)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      // Leave generous openings on west approach (PI) and east tomb (0)
      if (Math.abs(a - Math.PI) < 0.55 || a < 0.48 || a > Math.PI * 2 - 0.48) continue;
      const rx = bx + Math.cos(a) * 20.5;
      const rz = bz + Math.sin(a) * 20.5;
      const ry = terrain.getHeight(rx, rz);
      const curb = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.5, 0.9), mats.stone);
      curb.position.set(rx, ry + 0.3, rz);
      curb.rotation.y = -a + Math.PI * 0.5;
      landmarksGroup.add(curb);
      addCircleCollider(rx, rz, 1.25, 'barrow_ring');
    }
  }

  // === LANDMARK 6: THE WORLD-ROOT SHRINE (154, -142) ===
  {
    // Colossal Gnarled Petrified Ancient Tree rising at (170, -158) with 6 gigantic arching buttress roots cathedral-vaulting over (154, -142)!
    const rootCoreX = 170;
    const rootCoreZ = -158;
    const rootCoreY = terrain.getHeight(rootCoreX, rootCoreZ);
    const petrifiedMat = makePS1StdMaterial(
      { color: 0x7b6e86, map: textures.deadBark, roughness: 0.92 },
      0.85
    );

    const worldTree = new THREE.Group();
    worldTree.position.set(rootCoreX, rootCoreY, rootCoreZ);

    // Massive gnarled heartwood trunk (30m tall shattered ancient trunk)
    const heartTrunk = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 6.2, 30, 8, 5), petrifiedMat);
    jitterGeometryVertices(heartTrunk.geometry, rng, 0.48, 0.25, 0.48);
    heartTrunk.position.y = 13.5;
    worldTree.add(heartTrunk);

    // Shattered high crown boughs silhouette against the moonlit sky
    for (let b = 0; b < 5; b++) {
      const ba = (b / 5) * Math.PI * 2 + 0.4;
      const bough = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.65, 14.5, 6), petrifiedMat);
      bough.position.set(Math.cos(ba) * 4.5, 25.5, Math.sin(ba) * 4.5);
      bough.rotation.z = -Math.cos(ba) * 0.88;
      bough.rotation.x = Math.sin(ba) * 0.88;
      worldTree.add(bough);
    }
    landmarksGroup.add(worldTree);
    addCircleCollider(rootCoreX, rootCoreZ, 5.4, 'world_root_trunk');

    // 6 Giant Cathedral Buttress Root Arches sweeping across the (154, -142) arena and plunging into the ground outside the fight space!
    const rootEndPoints: Array<[number, number, number]> = [
      [130, -138, 13.5], // sweeping west-northwest arch
      [136, -158, 12.2], // sweeping west-southwest arch
      [148, -118, 14.2], // sweeping north arch
      [164, -116, 11.8], // sweeping northeast arch
      [182, -136, 11.0], // sweeping east arch
      [152, -172, 12.5], // sweeping south arch
    ];

    const sporeCapViolet = makePS1StdMaterial({
      color: 0xd19eff,
      map: textures.glowMushroom,
      emissive: 0x8e4aff,
      emissiveMap: textures.glowMushroom,
      emissiveIntensity: 1.05,
      roughness: 0.4,
    });
    const sporeCapCyan = makePS1StdMaterial({
      color: 0x84f6ff,
      map: textures.glowMushroom,
      emissive: 0x32c8f5,
      emissiveMap: textures.glowMushroom,
      emissiveIntensity: 1.02,
      roughness: 0.4,
    });

    for (let r = 0; r < rootEndPoints.length; r++) {
      const [ex, ez, apexH] = rootEndPoints[r]!;
      const ey = terrain.getHeight(ex, ez);
      const p0 = new THREE.Vector3(rootCoreX, rootCoreY + 9.5, rootCoreZ);
      const p1 = new THREE.Vector3(
        (rootCoreX + ex) * 0.5 + rng.range(-3, 3),
        Math.max(rootCoreY, ey) + apexH,
        (rootCoreZ + ez) * 0.5 + rng.range(-3, 3)
      );
      const p2 = new THREE.Vector3(ex, ey - 1.5, ez);
      const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
      const tubeGeom = new THREE.TubeGeometry(curve, 14, 1.35, 6, false);
      const rootMesh = new THREE.Mesh(tubeGeom, petrifiedMat);
      landmarksGroup.add(rootMesh);
      addCircleCollider(ex, ez, 1.75, 'world_root_foot');

      // Clusters of glowing purple/blue shelf spore mushrooms clinging to each root foot
      for (let m = 0; m < 4; m++) {
        const t = 0.72 + m * 0.06;
        const pt = curve.getPoint(t);
        const cap = new THREE.Mesh(
          new THREE.ConeGeometry(rng.range(0.75, 1.45), rng.range(0.45, 0.85), 7),
          (r + m) % 2 === 0 ? sporeCapViolet : sporeCapCyan
        );
        cap.position.set(
          pt.x + rng.range(-1.4, 1.4),
          Math.max(terrain.getHeight(pt.x, pt.z) + 0.5, pt.y + rng.range(-0.6, 0.4)),
          pt.z + rng.range(-1.4, 1.4)
        );
        landmarksGroup.add(cap);
      }
    }

    const wrY = terrain.getHeight(154, -142);
    lightSources.push({
      id: 'light_world_root',
      position: new THREE.Vector3(154, wrY + 4.5, -142),
      color: 0x9b5eff,
      baseIntensity: 18,
      distance: 36,
      flickerAmp: 0.14,
      flickerSpeed: 1.8,
      phase: 3.1,
      priority: 1.5,
      active: true,
    });
  }

  // === LANDMARK 7: BRIDGE OF CINDERS (0, -158) & OBSIDIAN CITADEL (0, -206) ===
  {
    // Citadel Approach Ruined Basalt Archway at (0, -130)
    const appY = terrain.getHeight(0, -130);
    const appArch = createGothicArch(mats, 10.2, 8.4, false, true);
    appArch.position.set(0, appY, -130);
    landmarksGroup.add(appArch);
    addCircleCollider(-5.1, -130, 1.2, 'citadel_entry_l');
    addCircleCollider(5.1, -130, 1.2, 'citadel_entry_r');

    // BRIDGE OF CINDERS spanning z = -142 to z = -174 at x = 0 (aligned to terrain.ts BRIDGE_HALF_WIDTH = 5.5)
    const bridgeStartZ = -142;
    const bridgeEndZ = -174;
    const bridgeSpan = Math.abs(bridgeEndZ - bridgeStartZ);
    const deckSegs = 12;
    const bridgeHalfW = 5.55;

    for (let i = 0; i < deckSegs; i++) {
      const z0 = bridgeStartZ - (i / deckSegs) * bridgeSpan;
      const z1 = bridgeStartZ - ((i + 1) / deckSegs) * bridgeSpan;
      const zMid = (z0 + z1) * 0.5;
      const segLen = Math.abs(z1 - z0) + 0.15;
      const deckY = terrain.getHeight(0, zMid);

      // Stone viaduct roadway deck seated flush with terrain.getHeight(0, zMid)
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(bridgeHalfW * 2, 1.4, segLen),
        mats.obsidian
      );
      deck.position.set(0, deckY - 0.74, zMid);
      landmarksGroup.add(deck);

      // Left & right low battlement parapets
      for (const side of [-1, 1]) {
        const para = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.45, segLen), mats.obsidian);
        para.position.set(side * (bridgeHalfW + 0.4), deckY + 0.45, zMid);
        landmarksGroup.add(para);
      }
    }

    // Continuous safety box colliders along the bridge parapets so player cannot clip into ravine
    addBoxCollider(-(bridgeHalfW + 0.45), -158, 0.5, 16.4, 'bridge_parapet_l');
    addBoxCollider(bridgeHalfW + 0.45, -158, 0.5, 16.4, 'bridge_parapet_r');

    // 4 Massive Stone Support Piers descending deep into the ravine water + 8 roaring Torch Braziers!
    const pierZs = [-144.5, -153.5, -162.5, -171.5];
    for (let p = 0; p < pierZs.length; p++) {
      const pz = pierZs[p]!;
      const deckY = terrain.getHeight(0, pz);

      // Deep masonry support pillar beneath roadway
      const subPier = new THREE.Mesh(new THREE.BoxGeometry(bridgeHalfW * 2 + 1.4, 18, 2.4), mats.darkStone);
      subPier.position.set(0, deckY - 9.8, pz);
      landmarksGroup.add(subPier);

      // Tall gothic torch-lit parapet piers on both sides
      for (const side of [-1, 1]) {
        const px = side * (bridgeHalfW + 0.45);
        const post = new THREE.Mesh(new THREE.BoxGeometry(1.35, 3.6, 1.35), mats.obsidian);
        post.position.set(px, deckY + 1.4, pz);
        landmarksGroup.add(post);

        const brazier = createBrazierAssembly(mats, 0.72, false);
        brazier.group.position.set(px, deckY + 3.1, pz);
        landmarksGroup.add(brazier.group);
        brazierAnims.push({
          flameGroup: brazier.flameGroup,
          phase: p * 1.4 + (side > 0 ? 0.7 : 0),
          baseScale: 0.72,
        });
      }
    }

    const bridgeMidY = terrain.getHeight(0, -159);
    lightSources.push({
      id: 'light_bridge_cinders',
      position: new THREE.Vector3(0, bridgeMidY + 4.8, -159),
      color: 0xff6a24,
      baseIntensity: 18,
      distance: 36,
      flickerAmp: 0.2,
      flickerSpeed: 6.2,
      phase: 0.9,
      priority: 1.5,
      active: true,
    });

    // GRAND CIRCULAR OBSIDIAN COLISEUM (0, -206, radius 36)
    const colX = 0;
    const colZ = -206;
    const colY = terrain.getHeight(colX, colZ);
    const colRadius = 35.5;

    // Monumental ash-streaked basalt arena ring pavers
    const arenaRing = new THREE.Mesh(
      new THREE.RingGeometry(12, colRadius, 28),
      makePS1StdMaterial({ color: 0x292128, roughness: 0.88 })
    );
    arenaRing.rotation.x = -Math.PI * 0.5;
    arenaRing.position.set(colX, colY + 0.08, colZ);
    landmarksGroup.add(arenaRing);

    const innerSealDisk = new THREE.Mesh(
      new THREE.CylinderGeometry(11.8, 12.2, 0.22, 16),
      mats.obsidian
    );
    innerSealDisk.position.set(colX, colY + 0.02, colZ);
    landmarksGroup.add(innerSealDisk);

    // Ring of 12 Towering Jagged Ruined Obsidian Spires, perimeter wall segments, crimson banners, and 6 roaring Cinder Braziers!
    const spireCount = 12;
    for (let i = 0; i < spireCount; i++) {
      const a = (i / spireCount) * Math.PI * 2;
      // Leave wide south gateway opening facing the Bridge of Cinders (angle = +PI/2 in cos/sin => x=0, z=+colRadius)
      const sx = colX + Math.cos(a) * colRadius;
      const sz = colZ + Math.sin(a) * colRadius;
      const isSouthEntrance = sz > colZ + colRadius * 0.82 && Math.abs(sx) < 12;
      if (isSouthEntrance) continue;

      const sy = terrain.getHeight(sx, sz);
      const spireH = rng.range(16.5, 27.5);
      const spire = new THREE.Group();
      spire.position.set(sx, sy, sz);
      spire.lookAt(colX, sy, colZ);

      // Jagged tapering basalt obelisk spire
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 2.5, spireH, 6), mats.obsidian);
      shaft.position.y = spireH * 0.5 - 1.0;
      spire.add(shaft);

      // Glowing ember crack vein trim facing arena interior
      const vein = new THREE.Mesh(new THREE.BoxGeometry(0.42, spireH * 0.62, 0.25), mats.obsidianTrim);
      vein.position.set(0, spireH * 0.44, 1.55);
      spire.add(vein);

      // Ruined curtain wall flanking each spire
      const wall = new THREE.Mesh(new THREE.BoxGeometry(10.5, rng.range(4.2, 6.8), 1.65), mats.obsidian);
      wall.position.set(0, 2.4, -0.6);
      spire.add(wall);

      // Tattered Crimson Banner hanging on inner arena side of every spire!
      const bannerPivot = new THREE.Group();
      bannerPivot.position.set(0, 10.5, 1.9);
      const crossbar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 0.16), mats.iron);
      bannerPivot.add(crossbar);
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 6.6, 2, 4), mats.bannerCloth);
      cloth.position.y = -3.3;
      bannerPivot.add(cloth);
      spire.add(bannerPivot);
      bannerAnims.push({ mesh: cloth, phase: i * 0.9, baseRotX: 0.08 });

      landmarksGroup.add(spire);
      addCircleCollider(sx, sz, 2.6, 'coliseum_spire');

      // Roaring Cinder Brazier in front of every second spire
      if (i % 2 === 0) {
        const bx = colX + Math.cos(a) * (colRadius - 5.2);
        const bz = colZ + Math.sin(a) * (colRadius - 5.2);
        const by = terrain.getHeight(bx, bz);
        const cb = createBrazierAssembly(mats, 1.45, false);
        cb.group.position.set(bx, by, bz);
        landmarksGroup.add(cb.group);
        addCircleCollider(bx, bz, 1.4, 'coliseum_brazier');
        brazierAnims.push({ flameGroup: cb.flameGroup, phase: i * 1.15, baseScale: 1.45 });
      }
    }

    // THE ASHEN THRONE at the North Apex (0, -238) directly silhouetted under the Blood-Silver Moon!
    const throneZ = -236;
    const throneY = terrain.getHeight(0, throneZ);
    const throne = new THREE.Group();
    throne.position.set(0, throneY, throneZ);

    const dais1 = new THREE.Mesh(new THREE.BoxGeometry(11.5, 1.4, 8.2), mats.obsidian);
    dais1.position.y = 0.2;
    throne.add(dais1);
    const dais2 = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.1, 5.6), mats.obsidian);
    dais2.position.set(0, 1.35, -0.6);
    throne.add(dais2);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.0, 2.8), mats.iron);
    seat.position.set(0, 2.8, -1.2);
    throne.add(seat);
    // Jagged towering spiked throne backrest
    for (let s = -3; s <= 3; s++) {
      const h = 8.4 - Math.abs(s) * 1.15;
      const spine = new THREE.Mesh(new THREE.ConeGeometry(0.42, h, 4), mats.obsidian);
      spine.position.set(s * 0.65, 3.6 + h * 0.45, -2.5);
      spine.rotation.z = -s * 0.06;
      throne.add(spine);
    }
    landmarksGroup.add(throne);
    addBoxCollider(0, throneZ - 0.8, 5.5, 4.0, 'ashen_throne');

    // 3 pooled dynamic fire lights for the Coliseum ring
    const colLights: Array<[number, number]> = [
      [-24, -196],
      [24, -196],
      [0, -232],
    ];
    for (let i = 0; i < colLights.length; i++) {
      const [lx, lz] = colLights[i]!;
      const ly = terrain.getHeight(lx, lz);
      lightSources.push({
        id: `light_coliseum_${i}`,
        position: new THREE.Vector3(lx, ly + 4.4, lz),
        color: 0xff5222,
        baseIntensity: 20,
        distance: 38,
        flickerAmp: 0.22,
        flickerSpeed: 5.5 + i * 0.7,
        phase: i * 2.3,
        priority: 1.6,
        active: true,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 4. INTERACTIVE WORLD OBJECTS (SHRINES, ELDER SEALS, CHESTS, WEAPONS, MONOLITHS)
  // -------------------------------------------------------------------------

  // 4A. 7 SANCTUARY SHRINES
  for (let i = 0; i < shrines.length; i++) {
    const info = shrines[i]!;
    const y = terrain.getHeight(info.x, info.z);
    const { group, flameGroup, emberMat } = createBrazierAssembly(mats, 1.18, false);
    group.position.set(info.x, y, info.z);

    // Stepped stone sanctuary ring underneath each shrine
    const dais = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.55, 0.45, 8), mats.mossStone);
    dais.position.y = 0.05;
    group.add(dais);

    if (!info.kindled) {
      flameGroup.scale.setScalar(0.24);
      emberMat.emissiveIntensity = 0.25;
    }

    scene.add(group);
    addCircleCollider(info.x, info.z, 1.15, `shrine_${info.id}`);

    const lightSource: DynamicLightSource = {
      id: `light_${info.id}`,
      position: new THREE.Vector3(info.x, y + 3.2, info.z),
      color: info.kindled ? 0xff8c36 : 0xb87a4a,
      baseIntensity: info.kindled ? 18 : 4.2,
      distance: info.kindled ? 32 : 14,
      flickerAmp: info.kindled ? 0.18 : 0.08,
      flickerSpeed: 6.0,
      phase: i * 1.37,
      priority: info.kindled ? 2.0 : 1.1,
      active: true,
    };
    lightSources.push(lightSource);

    const interactable: InteractablePoint = {
      id: info.id,
      type: 'shrine',
      label: info.name,
      sublabel: info.kindled ? 'Rest at Sanctuary Hearth' : 'Kindle Sanctuary Flame',
      position: new THREE.Vector3(info.x, y, info.z),
      radius: 3.6,
      used: false,
      biome: info.biome,
      payloadId: info.id,
      mesh: group,
    };
    interactables.push(interactable);

    shrineRuntimes.push({
      info,
      interactable,
      flameGroup,
      emberMat,
      lightSource,
      phase: i * 1.37,
    });
  }

  // 4B. 3 ELDER SEAL OBELISKS
  for (let i = 0; i < elderSeals.length; i++) {
    const info = elderSeals[i]!;
    const y = terrain.getHeight(info.x, info.z);
    const root = new THREE.Group();
    root.position.set(info.x, y, info.z);

    // Octagonal runic altar dais
    const daisBot = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 4.1, 0.85, 8), mats.obsidian);
    daisBot.position.y = 0.25;
    root.add(daisBot);
    const daisTop = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.9, 0.75, 8), mats.darkStone);
    daisTop.position.y = 0.95;
    root.add(daisTop);

    // 4 curved obsidian containment prongs around the crystal
    for (let p = 0; p < 4; p++) {
      const pa = (p / 4) * Math.PI * 2 + Math.PI * 0.25;
      const prong = new THREE.Mesh(new THREE.ConeGeometry(0.45, 3.6, 4), mats.obsidian);
      prong.position.set(Math.cos(pa) * 2.15, 2.4, Math.sin(pa) * 2.15);
      prong.rotation.z = Math.cos(pa) * 0.25;
      prong.rotation.x = -Math.sin(pa) * 0.25;
      root.add(prong);
    }

    // Floating Towering Runic Obsidian Crystal Pillar
    const crystalGroup = new THREE.Group();
    const baseCrystalY = 4.6;
    crystalGroup.position.y = baseCrystalY;

    const crystalMat = makePS1StdMaterial({
      color: 0x35143c,
      emissive: 0xb81d66,
      emissiveIntensity: 0.95,
      roughness: 0.28,
      metalness: 0.55,
    });
    const upperCrystal = new THREE.Mesh(new THREE.ConeGeometry(1.15, 3.4, 6), crystalMat);
    upperCrystal.position.y = 1.7;
    crystalGroup.add(upperCrystal);
    const lowerCrystal = new THREE.Mesh(new THREE.ConeGeometry(1.15, 2.4, 6), crystalMat);
    lowerCrystal.rotation.x = Math.PI;
    lowerCrystal.position.y = -1.2;
    crystalGroup.add(lowerCrystal);

    const orbitRingA = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.08, 5, 16), mats.runeViolet);
    orbitRingA.rotation.x = Math.PI * 0.36;
    crystalGroup.add(orbitRingA);

    const orbitRingB = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.06, 5, 16), mats.runeViolet);
    orbitRingB.rotation.x = -Math.PI * 0.32;
    orbitRingB.rotation.y = Math.PI * 0.4;
    crystalGroup.add(orbitRingB);

    root.add(crystalGroup);

    // Towering Translucent Curse Sky-Beam visible across the dark forest
    const skyBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 1.35, 58, 8, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xd12676,
        transparent: true,
        opacity: 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    skyBeam.position.y = 30;
    root.add(skyBeam);

    // Pre-built shattered crystal shards (hidden until seal is broken!)
    const shardsGroup = new THREE.Group();
    shardsGroup.visible = info.broken;
    for (let s = 0; s < 8; s++) {
      const sa = (s / 8) * Math.PI * 2 + rng.range(-0.2, 0.2);
      const dist = rng.range(1.1, 2.8);
      const shard = new THREE.Mesh(
        new THREE.ConeGeometry(rng.range(0.28, 0.52), rng.range(0.9, 1.8), 4),
        mats.obsidian
      );
      shard.position.set(Math.cos(sa) * dist, 1.15, Math.sin(sa) * dist);
      shard.rotation.set(rng.range(0.6, 1.4), sa, rng.range(-0.6, 0.6));
      shardsGroup.add(shard);
    }
    root.add(shardsGroup);

    if (info.broken) {
      crystalGroup.visible = false;
      skyBeam.visible = false;
    }

    scene.add(root);
    addCircleCollider(info.x, info.z, 2.2, `seal_${info.id}`);

    const lightSource: DynamicLightSource = {
      id: `light_${info.id}`,
      position: new THREE.Vector3(info.x, y + 5.2, info.z),
      color: 0xd92a7d,
      baseIntensity: info.broken ? 2.5 : 22,
      distance: info.broken ? 12 : 36,
      flickerAmp: 0.2,
      flickerSpeed: 2.8,
      phase: i * 2.1,
      priority: info.broken ? 0.4 : 2.1,
      active: true,
    };
    lightSources.push(lightSource);

    const interactable: InteractablePoint = {
      id: info.id,
      type: 'elder_seal',
      label: info.name,
      sublabel: 'Shatter the Elder Seal',
      position: new THREE.Vector3(info.x, y, info.z),
      radius: 4.4,
      used: info.broken,
      biome: info.biome,
      payloadId: info.id,
      rarity: 'epic',
      mesh: root,
    };
    interactables.push(interactable);

    sealRuntimes.push({
      info,
      interactable,
      crystalGroup,
      orbitRingA,
      orbitRingB,
      skyBeam,
      shardsGroup,
      baseCrystalY,
      lightSource,
      phase: i * 2.1,
    });
  }

  // 4C. 16 TREASURE CHESTS
  for (let i = 0; i < CHEST_SPECS.length; i++) {
    const spec = CHEST_SPECS[i]!;
    const y = Math.max(terrain.getHeight(spec.x, spec.z), WATER_LEVEL + 0.35);
    const rarityColor = RARITY_HEX[spec.rarity] ?? 0xffb84d;

    const chestGroup = new THREE.Group();
    chestGroup.position.set(spec.x, y, spec.z);
    chestGroup.rotation.y = spec.rotY;

    // Stone resting pad so chest never looks sunken on rough slopes
    const pad = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.35, 1.25), mats.darkStone);
    pad.position.y = 0.05;
    chestGroup.add(pad);

    // Wood & iron-banded chest body (textured with bespoke PS1 chestWood!)
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.68, 0.86), mats.chestWood);
    body.position.y = 0.56;
    chestGroup.add(body);

    for (const bx of [-0.52, 0.52]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 0.9), mats.iron);
      band.position.set(bx, 0.56, 0);
      chestGroup.add(band);
    }
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.12), mats.goldTrim);
    clasp.position.set(0, 0.72, 0.45);
    chestGroup.add(clasp);

    // Hinged Lid Pivot (back edge at z = -0.43, y = 0.9)
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.9, -0.43);
    const lidMain = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.26, 0.88), mats.chestWood);
    lidMain.position.set(0, 0.13, 0.43);
    lidPivot.add(lidMain);
    const lidDome = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 1.38, 6, 1, false, 0, Math.PI),
      mats.chestWood
    );
    lidDome.rotation.z = Math.PI * 0.5;
    lidDome.position.set(0, 0.24, 0.43);
    lidPivot.add(lidDome);
    for (const bx of [-0.52, 0.52]) {
      const lidBand = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.34, 0.92), mats.iron);
      lidBand.position.set(bx, 0.22, 0.43);
      lidPivot.add(lidBand);
    }
    chestGroup.add(lidPivot);

    // Subtle vertical rarity glint beacon
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.36, 2.8, 6, 1, true),
      new THREE.MeshBasicMaterial({
        color: rarityColor,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    beacon.position.y = 1.9;
    chestGroup.add(beacon);

    scene.add(chestGroup);
    addCircleCollider(spec.x, spec.z, 0.85, `chest_${spec.id}`);

    const lightSource: DynamicLightSource = {
      id: `light_${spec.id}`,
      position: new THREE.Vector3(spec.x, y + 1.5, spec.z),
      color: rarityColor,
      baseIntensity: 4.5,
      distance: 10,
      flickerAmp: 0.15,
      flickerSpeed: 2.5,
      phase: i * 0.9,
      priority: 0.55,
      active: true,
    };
    lightSources.push(lightSource);

    const interactable: InteractablePoint = {
      id: spec.id,
      type: 'chest',
      label: spec.label,
      sublabel: 'Open Chest',
      position: new THREE.Vector3(spec.x, y, spec.z),
      radius: 3.1,
      used: false,
      biome: spec.biome,
      payloadId: spec.payloadId,
      rarity: spec.rarity,
      mesh: chestGroup,
      ...(spec.lootKind === 'weapon' ? { droppedWeapon: getWeaponById(spec.payloadId) } : {}),
      ...(spec.lootKind === 'relic' ? { droppedRelic: getRelicById(spec.payloadId) } : {}),
      ...(spec.lootKind === 'consumable'
        ? { droppedConsumableId: spec.payloadId, droppedConsumableCount: spec.count ?? 2 }
        : {}),
    };
    interactables.push(interactable);

    chestRuntimes.push({
      id: spec.id,
      payloadId: spec.payloadId,
      interactable,
      lidPivot,
      beacon,
      lightSource,
      opened: false,
      openProgress: 0,
    });
  }

  // 4D. 9 WORLD-PLACED WEAPONS (using actual buildWeaponMesh(getWeaponById(...)))
  for (let i = 0; i < WORLD_WEAPON_SPECS.length; i++) {
    const spec = WORLD_WEAPON_SPECS[i]!;
    const weaponDef = getWeaponById(spec.weaponId);
    const y = Math.max(terrain.getHeight(spec.x, spec.z), WATER_LEVEL + 0.35);
    const biome = terrain.getBiome(spec.x, spec.z);

    const pedestalGroup = new THREE.Group();
    pedestalGroup.position.set(spec.x, y, spec.z);

    // Contextual resting prop (chopping block, altar, sarcophagus, waystone, etc.)
    let weaponMountY = 1.05;
    switch (spec.propStyle) {
      case 'chopping_block': {
        const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.66, 0.95, 7), mats.woodPlank);
        stump.position.y = 0.35;
        pedestalGroup.add(stump);
        weaponMountY = 0.92;
        break;
      }
      case 'wagon': {
        const crate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.72, 0.95), mats.woodPlank);
        crate.position.y = 0.32;
        crate.rotation.y = 0.35;
        pedestalGroup.add(crate);
        weaponMountY = 0.85;
        break;
      }
      case 'waystone': {
        const waystone = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.3, 0.65), mats.mossStone);
        waystone.position.set(-0.45, 1.0, -0.35);
        waystone.rotation.z = 0.08;
        pedestalGroup.add(waystone);
        const helm = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), mats.rustIron);
        helm.position.set(0.35, 0.24, 0.25);
        pedestalGroup.add(helm);
        weaponMountY = 1.15;
        break;
      }
      case 'altar': {
        const step = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.45, 2.2), mats.stone);
        step.position.y = 0.15;
        pedestalGroup.add(step);
        const table = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.15, 1.3), mats.darkStone);
        table.position.y = 0.85;
        pedestalGroup.add(table);
        const cloth = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 1.45), mats.crimsonCloth);
        cloth.position.y = 1.44;
        pedestalGroup.add(cloth);
        weaponMountY = 1.68;
        break;
      }
      case 'sarcophagus': {
        const bier = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.05, 2.7), mats.mossStone);
        bier.position.y = 0.48;
        pedestalGroup.add(bier);
        weaponMountY = 1.2;
        break;
      }
      case 'bog_stump': {
        const bogStone = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.45, 1.1, 7), mats.mossStone);
        bogStone.position.y = 0.25;
        pedestalGroup.add(bogStone);
        weaponMountY = 0.98;
        break;
      }
      case 'memorial': {
        const slab = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.75, 1.3), mats.stone);
        slab.position.y = 0.3;
        pedestalGroup.add(slab);
        const bannerPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 3.6, 5), mats.iron);
        bannerPole.position.set(-0.75, 1.8, -0.35);
        bannerPole.rotation.z = 0.18;
        pedestalGroup.add(bannerPole);
        weaponMountY = 1.05;
        break;
      }
      case 'war_monolith': {
        const mono = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 0), mats.obsidian);
        mono.scale.set(1.1, 0.85, 1.0);
        mono.position.y = 0.45;
        pedestalGroup.add(mono);
        weaponMountY = 1.05;
        break;
      }
      default: {
        const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.1, 0.95, 6), mats.darkStone);
        plinth.position.y = 0.35;
        pedestalGroup.add(plinth);
        weaponMountY = 0.98;
        break;
      }
    }

    // Actual 3D weapon mesh planted visibly into the stone/altar
    const weaponGroup = new THREE.Group();
    weaponGroup.position.y = weaponMountY;
    const weaponMesh = weaponDef ? buildWeaponMesh(weaponDef) : new THREE.Group();
    weaponMesh.scale.setScalar(1.38);
    weaponMesh.rotation.set(
      Math.PI + (spec.tiltX ?? 0.12),
      i * 0.85,
      spec.tiltZ ?? 0.18
    );
    weaponGroup.add(weaponMesh);
    pedestalGroup.add(weaponGroup);

    const accentHex = weaponDef ? weaponDef.accentColor : 0x9ecbff;
    const rarity: ItemRarity = weaponDef ? weaponDef.rarity : 'uncommon';

    // Soft vertical moonlight shimmer pillar & ring
    const shimmerBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.55, 6.2, 7, 1, true),
      new THREE.MeshBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    shimmerBeam.position.y = 3.2;
    pedestalGroup.add(shimmerBeam);

    const shimmerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.75, 0.04, 5, 14),
      new THREE.MeshBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    shimmerRing.rotation.x = Math.PI * 0.5;
    shimmerRing.position.y = weaponMountY + 0.3;
    pedestalGroup.add(shimmerRing);

    scene.add(pedestalGroup);
    addCircleCollider(spec.x, spec.z, 0.72, `wweapon_${spec.weaponId}`);

    const lightSource: DynamicLightSource = {
      id: `light_weapon_${spec.weaponId}`,
      position: new THREE.Vector3(spec.x, y + 2.1, spec.z),
      color: accentHex,
      baseIntensity: 6.5,
      distance: 13,
      flickerAmp: 0.14,
      flickerSpeed: 2.2,
      phase: i * 1.1,
      priority: 0.85,
      active: true,
    };
    lightSources.push(lightSource);

    const interactId = `world_weapon_${spec.weaponId}`;
    const interactable: InteractablePoint = {
      id: interactId,
      type: 'world_weapon',
      label: weaponDef ? weaponDef.name : spec.weaponId,
      sublabel: 'Claim Relic Armament',
      position: new THREE.Vector3(spec.x, y, spec.z),
      radius: 3.3,
      used: false,
      biome,
      payloadId: spec.weaponId,
      rarity,
      mesh: pedestalGroup,
    };
    interactables.push(interactable);

    weaponRuntimes.push({
      id: interactId,
      weaponId: spec.weaponId,
      interactable,
      weaponGroup,
      shimmerBeam,
      shimmerRing,
      lightSource,
      collected: false,
      baseY: weaponMountY,
      phase: i * 1.1,
    });
  }

  // 4E. 12 LORE MONOLITHS (matching lore_01..lore_12 in LORE_ENTRIES)
  for (let i = 0; i < MONOLITH_COORDS.length; i++) {
    const mc = MONOLITH_COORDS[i]!;
    const entry = LORE_ENTRIES[mc.id];
    const loreId = entry ? entry.id : mc.id;
    const y = Math.max(terrain.getHeight(mc.x, mc.z), WATER_LEVEL + 0.25);
    const biome = entry ? entry.region : terrain.getBiome(mc.x, mc.z);

    const mono = new THREE.Group();
    mono.position.set(mc.x, y, mc.z);
    mono.rotation.y = mc.rotY;

    const scultaMono = getPreloadedModel('gothic_monolith', 0.75);
    if (scultaMono) {
      scultaMono.scale.setScalar(1.35);
      mono.add(scultaMono);
    } else {
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.75, 1.35), mats.darkStone);
      base.position.y = 0.15;
      mono.add(base);

      const stele = new THREE.Mesh(new THREE.BoxGeometry(1.12, 3.2, 0.48), mats.mossStone);
      stele.position.y = 1.95;
      stele.rotation.z = rng.range(-0.06, 0.06);
      mono.add(stele);

      const apex = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.95, 4), mats.darkStone);
      apex.rotateY(Math.PI * 0.25);
      apex.scale.set(1.0, 1.0, 0.48);
      apex.position.y = 3.95;
      mono.add(apex);

      // Glowing etched runic inscription face
      const runeFace = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 2.05), mats.runeMoon);
      runeFace.position.set(0, 2.05, 0.26);
      mono.add(runeFace);
      const runeFaceBack = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 2.05), mats.runeMoon);
      runeFaceBack.rotation.y = Math.PI;
      runeFaceBack.position.set(0, 2.05, -0.26);
      mono.add(runeFaceBack);
    }

    scene.add(mono);
    addCircleCollider(mc.x, mc.z, 0.9, `monolith_${loreId}`);

    interactables.push({
      id: `monolith_${loreId}`,
      type: 'monolith',
      label: entry ? entry.title : `Ancient Runestone ${i + 1}`,
      sublabel: 'Read Carved Inscription',
      position: new THREE.Vector3(mc.x, y, mc.z),
      radius: 3.4,
      used: false,
      biome,
      payloadId: loreId,
      mesh: mono,
    });
  }

  // -------------------------------------------------------------------------
  // 5. DENSE SPRAWLING INSTANCED FOREST & WORLD PROPS (60 FPS InstancedMesh!)
  // -------------------------------------------------------------------------

  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  // Helper to test general placement safety
  const canPlaceProp = (x: number, z: number, roadLimit = 0.16): boolean => {
    if (Math.abs(x) > WORLD_HALF - 7 || Math.abs(z) > WORLD_HALF - 7) return false;
    if (terrain.isOnBridge(x, z) || isOnRavineBridgeZone(x, z)) return false;
    if (terrain.getRoadFactor(x, z) > roadLimit) return false;
    if (isExcluded(x, z)) return false;
    return true;
  };

  // === 5A. ~1,400 TOWERING GNARLED DARK PINE TREES ===
  const PINE_TARGET = 1400;
  interface PineRecord {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    rotY: number;
    tiltX: number;
    tiltZ: number;
    biome: BiomeId;
  }
  const pines: PineRecord[] = [];
  let attempts = 0;
  while (pines.length < PINE_TARGET && attempts < PINE_TARGET * 14) {
    attempts++;
    const x = rng.range(-WORLD_HALF + 8, WORLD_HALF - 8);
    const z = rng.range(-WORLD_HALF + 8, WORLD_HALF - 8);
    if (!canPlaceProp(x, z, 0.15)) continue;
    if (terrain.isWater(x, z)) continue;

    const h = terrain.getHeight(x, z);
    if (h < WATER_LEVEL + 0.65) continue;

    const biome = terrain.getBiome(x, z);
    // Keep Obsidian Citadel volcanic wastes stark, and favor dead willows/mushrooms in Marsh & Briar Hollow
    if (biome === 'obsidian_citadel' && rng.chance(0.88)) continue;
    if (biome === 'blackwater_marsh' && rng.chance(0.74)) continue;
    if (biome === 'briar_hollow' && rng.chance(0.45)) continue;

    // Slight world-border thickening so edges feel like an impenetrable ancient wood
    const edgeDist = Math.max(Math.abs(x), Math.abs(z));
    const sy = edgeDist > 225 ? rng.range(1.15, 1.85) : rng.range(0.88, 1.68);
    const sx = sy * rng.range(0.82, 1.12);

    pines.push({
      x,
      y: h,
      z,
      sx,
      sy,
      rotY: rng.range(0, Math.PI * 2),
      tiltX: rng.range(-0.075, 0.075),
      tiltZ: rng.range(-0.075, 0.075),
      biome,
    });
  }

  const pineCount = pines.length;
  const pineTrunkInst = new THREE.InstancedMesh(buildPineTrunkGeometry(), mats.bark, pineCount);
  const pineTier1Inst = new THREE.InstancedMesh(
    buildPineCanopyTierGeometry(3.45, 5.2, 3.1, 301, 0x3b4a42, 0x8ea89a),
    mats.pineCanopyLower,
    pineCount
  );
  const pineTier2Inst = new THREE.InstancedMesh(
    buildPineCanopyTierGeometry(2.65, 4.7, 5.9, 302, 0x45584e, 0xa2bfb0),
    mats.pineCanopyMid,
    pineCount
  );
  const pineTier3Inst = new THREE.InstancedMesh(
    buildPineCanopyTierGeometry(1.75, 4.2, 8.6, 303, 0x52695e, 0xbcd8cc),
    mats.pineCanopyTop,
    pineCount
  );

  for (let i = 0; i < pineCount; i++) {
    const p = pines[i]!;
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(p.tiltX, p.rotY, p.tiltZ);
    dummy.scale.set(p.sx, p.sy, p.sx);
    dummy.updateMatrix();

    pineTrunkInst.setMatrixAt(i, dummy.matrix);
    pineTier1Inst.setMatrixAt(i, dummy.matrix);
    pineTier2Inst.setMatrixAt(i, dummy.matrix);
    pineTier3Inst.setMatrixAt(i, dummy.matrix);

    // Bark color variation
    const barkL = rng.range(0.24, 0.36);
    colorTmp.setRGB(barkL * 1.15, barkL * 0.92, barkL * 0.8);
    pineTrunkInst.setColorAt(i, colorTmp);

    // Biome-specific nocturnal evergreen canopy tinting
    if (p.biome === 'moonlit_barrows') {
      colorTmp.setHSL(rng.range(0.46, 0.54), rng.range(0.16, 0.28), rng.range(0.24, 0.34));
    } else if (p.biome === 'briar_hollow') {
      colorTmp.setHSL(rng.range(0.68, 0.78), rng.range(0.18, 0.32), rng.range(0.22, 0.3));
    } else if (p.biome === 'blackwater_marsh') {
      colorTmp.setHSL(rng.range(0.42, 0.48), rng.range(0.25, 0.38), rng.range(0.2, 0.28));
    } else {
      colorTmp.setHSL(rng.range(0.36, 0.44), rng.range(0.22, 0.36), rng.range(0.22, 0.32));
    }
    pineTier1Inst.setColorAt(i, colorTmp);
    colorTmp.offsetHSL(0, 0, 0.03);
    pineTier2Inst.setColorAt(i, colorTmp);
    colorTmp.offsetHSL(0.01, -0.02, 0.04);
    pineTier3Inst.setColorAt(i, colorTmp);

    // Register trunk collider for large trees
    if (p.sx >= 0.82) {
      addCircleCollider(p.x, p.z, 0.52 * p.sx, 'pine');
    }
  }
  for (const inst of [pineTrunkInst, pineTier1Inst, pineTier2Inst, pineTier3Inst]) {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.frustumCulled = false;
    scene.add(inst);
  }

  // === 5B. ~350 TWISTED DEAD MARSH WILLOWS & ANCIENT BRIAR OAKS ===
  const WILLOW_TARGET = 350;
  interface WillowRecord {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    rotY: number;
    tiltX: number;
    tiltZ: number;
    biome: BiomeId;
  }
  const willows: WillowRecord[] = [];
  attempts = 0;
  while (willows.length < WILLOW_TARGET && attempts < WILLOW_TARGET * 24) {
    attempts++;
    // Strongly bias sampling toward Blackwater Marsh & Briar Hollow, with eerie specimens elsewhere
    let x: number;
    let z: number;
    const mode = rng.next();
    if (mode < 0.44) {
      x = BIOMES.blackwater_marsh.centerX + rng.range(-105, 105);
      z = BIOMES.blackwater_marsh.centerZ + rng.range(-105, 105);
    } else if (mode < 0.84) {
      x = BIOMES.briar_hollow.centerX + rng.range(-105, 105);
      z = BIOMES.briar_hollow.centerZ + rng.range(-105, 105);
    } else {
      x = rng.range(-WORLD_HALF + 10, WORLD_HALF - 10);
      z = rng.range(-WORLD_HALF + 10, WORLD_HALF - 10);
    }
    if (!canPlaceProp(x, z, 0.16)) continue;

    const h = terrain.getHeight(x, z);
    // Willows can stand ankle-deep in marsh shallows!
    if (h < WATER_LEVEL - 0.65) continue;

    const biome = terrain.getBiome(x, z);
    if (biome === 'obsidian_citadel' && rng.chance(0.8)) continue;

    const sy = rng.range(0.95, 1.85);
    willows.push({
      x,
      y: h,
      z,
      sx: sy * rng.range(0.88, 1.18),
      sy,
      rotY: rng.range(0, Math.PI * 2),
      tiltX: rng.range(-0.14, 0.14),
      tiltZ: rng.range(-0.14, 0.14),
      biome,
    });
  }

  const willowCount = willows.length;
  const willowTrunkInst = new THREE.InstancedMesh(buildDeadWillowTrunkGeometry(), mats.deadWood, willowCount);
  const willowDrapeInst = new THREE.InstancedMesh(buildWillowDrapeGeometry(), mats.willowDrape, willowCount);

  for (let i = 0; i < willowCount; i++) {
    const w = willows[i]!;
    dummy.position.set(w.x, w.y, w.z);
    dummy.rotation.set(w.tiltX, w.rotY, w.tiltZ);
    dummy.scale.set(w.sx, w.sy, w.sx);
    dummy.updateMatrix();

    willowTrunkInst.setMatrixAt(i, dummy.matrix);
    willowDrapeInst.setMatrixAt(i, dummy.matrix);

    if (w.biome === 'briar_hollow') {
      colorTmp.setRGB(rng.range(0.28, 0.38), rng.range(0.22, 0.3), rng.range(0.32, 0.42));
      willowTrunkInst.setColorAt(i, colorTmp);
      colorTmp.setRGB(rng.range(0.28, 0.42), rng.range(0.2, 0.32), rng.range(0.45, 0.62));
      willowDrapeInst.setColorAt(i, colorTmp);
    } else {
      colorTmp.setRGB(rng.range(0.25, 0.35), rng.range(0.28, 0.36), rng.range(0.26, 0.34));
      willowTrunkInst.setColorAt(i, colorTmp);
      colorTmp.setRGB(rng.range(0.22, 0.34), rng.range(0.38, 0.5), rng.range(0.34, 0.45));
      willowDrapeInst.setColorAt(i, colorTmp);
    }

    addCircleCollider(w.x, w.z, 0.62 * w.sx, 'willow');
  }
  for (const inst of [willowTrunkInst, willowDrapeInst]) {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.frustumCulled = false;
    scene.add(inst);
  }

  // === 5C. ~450 MOSSY BOULDERS & CRAGS ===
  const BOULDER_TARGET = 450;
  interface BoulderRecord {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rx: number;
    ry: number;
    rz: number;
    biome: BiomeId;
  }
  const boulders: BoulderRecord[] = [];
  attempts = 0;
  while (boulders.length < BOULDER_TARGET && attempts < BOULDER_TARGET * 14) {
    attempts++;
    const x = rng.range(-WORLD_HALF + 8, WORLD_HALF - 8);
    const z = rng.range(-WORLD_HALF + 8, WORLD_HALF - 8);
    if (!canPlaceProp(x, z, 0.14)) continue;

    const h = terrain.getHeight(x, z);
    if (h < WATER_LEVEL - 1.1) continue;

    const biome = terrain.getBiome(x, z);
    const base = rng.next() < 0.25 ? rng.range(2.2, 3.8) : rng.range(0.95, 2.2);
    const sx = base * rng.range(0.85, 1.25);
    const sy = base * rng.range(0.62, 1.08);
    const sz = base * rng.range(0.85, 1.25);

    boulders.push({
      x,
      y: h - sy * 0.25,
      z,
      sx,
      sy,
      sz,
      rx: rng.range(0, Math.PI),
      ry: rng.range(0, Math.PI * 2),
      rz: rng.range(0, Math.PI),
      biome,
    });
  }

  const boulderInst = new THREE.InstancedMesh(buildBoulderGeometry(), mats.boulderMat, boulders.length);
  for (let i = 0; i < boulders.length; i++) {
    const b = boulders[i]!;
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(b.rx, b.ry, b.rz);
    dummy.scale.set(b.sx, b.sy, b.sz);
    dummy.updateMatrix();
    boulderInst.setMatrixAt(i, dummy.matrix);

    if (b.biome === 'obsidian_citadel') {
      colorTmp.setRGB(rng.range(0.18, 0.28), rng.range(0.15, 0.22), rng.range(0.2, 0.28));
    } else if (b.biome === 'moonlit_barrows') {
      colorTmp.setRGB(rng.range(0.36, 0.48), rng.range(0.4, 0.52), rng.range(0.48, 0.6));
    } else {
      colorTmp.setRGB(rng.range(0.3, 0.44), rng.range(0.36, 0.48), rng.range(0.34, 0.44));
    }
    boulderInst.setColorAt(i, colorTmp);

    const colRad = Math.max(b.sx, b.sz) * 0.78;
    if (colRad >= 1.05) {
      addCircleCollider(b.x, b.z, colRad, 'boulder');
    }
  }
  boulderInst.instanceMatrix.needsUpdate = true;
  if (boulderInst.instanceColor) boulderInst.instanceColor.needsUpdate = true;
  boulderInst.frustumCulled = false;
  scene.add(boulderInst);

  // === 5D. ~320 TILTED ANCIENT GRAVESTONES (Moonlit Barrows, Hanged Chapel, Moss Ruins) ===
  const GRAVE_TARGET = 320;
  interface GraveRecord {
    x: number;
    y: number;
    z: number;
    scale: number;
    rotY: number;
    tiltX: number;
    tiltZ: number;
  }
  const graves: GraveRecord[] = [];
  attempts = 0;
  while (graves.length < GRAVE_TARGET && attempts < GRAVE_TARGET * 24) {
    attempts++;
    let x: number;
    let z: number;
    const zone = rng.next();
    if (zone < 0.54) {
      // Dense Moonlit Barrows cemetery slopes
      x = BIOMES.moonlit_barrows.centerX + rng.range(-88, 88);
      z = BIOMES.moonlit_barrows.centerZ + rng.range(-88, 88);
    } else if (zone < 0.84) {
      // Hanged Chapel graveyard & Gallows Road
      x = -132 + rng.range(-64, 68);
      z = 152 + rng.range(-54, 54);
    } else {
      // Moss-Drowned Ruins burial yard
      x = BIOMES.moss_ruins.centerX + rng.range(-72, 72);
      z = BIOMES.moss_ruins.centerZ + rng.range(-72, 72);
    }
    if (!canPlaceProp(x, z, 0.14)) continue;
    if (terrain.isWater(x, z)) continue;

    const h = terrain.getHeight(x, z);
    if (h < WATER_LEVEL + 0.5) continue;

    graves.push({
      x,
      y: h,
      z,
      scale: rng.range(0.75, 1.48),
      rotY: rng.range(0, Math.PI * 2),
      tiltX: rng.range(-0.26, 0.26),
      tiltZ: rng.range(-0.28, 0.28),
    });
  }

  const graveInst = new THREE.InstancedMesh(buildGravestoneGeometry(), mats.gravestoneMat, graves.length);
  for (let i = 0; i < graves.length; i++) {
    const g = graves[i]!;
    dummy.position.set(g.x, g.y - 0.15, g.z);
    dummy.rotation.set(g.tiltX, g.rotY, g.tiltZ);
    dummy.scale.setScalar(g.scale);
    dummy.updateMatrix();
    graveInst.setMatrixAt(i, dummy.matrix);

    const shade = rng.range(0.42, 0.68);
    colorTmp.setRGB(shade * 0.94, shade * 0.98, shade * 1.05);
    graveInst.setColorAt(i, colorTmp);

    if (g.scale > 1.08) {
      addCircleCollider(g.x, g.z, 0.52 * g.scale, 'gravestone');
    }
  }
  graveInst.instanceMatrix.needsUpdate = true;
  if (graveInst.instanceColor) graveInst.instanceColor.needsUpdate = true;
  graveInst.frustumCulled = false;
  scene.add(graveInst);

  // === 5E. ~260 BIOLUMINESCENT GIANT & SMALL MUSHROOMS (Briar Hollow & Blackwater Marsh) ===
  const MUSH_TARGET = 260;
  interface MushroomRecord {
    x: number;
    y: number;
    z: number;
    scale: number;
    rotY: number;
    tiltX: number;
    tiltZ: number;
    biome: BiomeId;
  }
  const mushrooms: MushroomRecord[] = [];
  attempts = 0;
  while (mushrooms.length < MUSH_TARGET && attempts < MUSH_TARGET * 26) {
    attempts++;
    let x: number;
    let z: number;
    const zone = rng.next();
    if (zone < 0.56) {
      x = BIOMES.briar_hollow.centerX + rng.range(-95, 95);
      z = BIOMES.briar_hollow.centerZ + rng.range(-95, 95);
    } else if (zone < 0.9) {
      x = BIOMES.blackwater_marsh.centerX + rng.range(-92, 92);
      z = BIOMES.blackwater_marsh.centerZ + rng.range(-92, 92);
    } else {
      x = BIOMES.moss_ruins.centerX + rng.range(-65, 65);
      z = BIOMES.moss_ruins.centerZ + rng.range(-65, 65);
    }
    if (!canPlaceProp(x, z, 0.18)) continue;

    const h = terrain.getHeight(x, z);
    if (h < WATER_LEVEL - 0.15) continue;

    const biome = terrain.getBiome(x, z);
    const isGiant = rng.next() < 0.24;
    const scale = isGiant ? rng.range(1.75, 3.25) : rng.range(0.45, 1.35);

    mushrooms.push({
      x,
      y: h,
      z,
      scale,
      rotY: rng.range(0, Math.PI * 2),
      tiltX: rng.range(-0.14, 0.14),
      tiltZ: rng.range(-0.14, 0.14),
      biome,
    });
  }

  const mushStemInst = new THREE.InstancedMesh(buildMushroomStemGeometry(), mats.mushroomStem, mushrooms.length);
  const mushCapInst = new THREE.InstancedMesh(buildMushroomCapGeometry(), mats.mushroomCap, mushrooms.length);

  for (let i = 0; i < mushrooms.length; i++) {
    const m = mushrooms[i]!;
    dummy.position.set(m.x, m.y - 0.1, m.z);
    dummy.rotation.set(m.tiltX, m.rotY, m.tiltZ);
    dummy.scale.set(m.scale, m.scale * rng.range(0.88, 1.2), m.scale);
    dummy.updateMatrix();

    mushStemInst.setMatrixAt(i, dummy.matrix);
    mushCapInst.setMatrixAt(i, dummy.matrix);

    if (m.biome === 'blackwater_marsh') {
      colorTmp.setHex(rng.chance(0.55) ? 0x4bffa5 : 0x48e8ff);
    } else if (m.biome === 'briar_hollow') {
      colorTmp.setHex(rng.chance(0.55) ? 0xb86bff : 0x56d8ff);
    } else {
      colorTmp.setHex(0x64f0cc);
    }
    mushCapInst.setColorAt(i, colorTmp);

    if (m.scale >= 1.75) {
      addCircleCollider(m.x, m.z, 0.35 * m.scale, 'giant_mushroom');
    }
  }
  for (const inst of [mushStemInst, mushCapInst]) {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.frustumCulled = false;
    scene.add(inst);
  }

  // === 5F. ~900 DARK GRASS / FERN TUFTS ===
  const FERN_TARGET = 900;
  interface FernRecord {
    x: number;
    y: number;
    z: number;
    scale: number;
    rotY: number;
    biome: BiomeId;
  }
  const ferns: FernRecord[] = [];
  attempts = 0;
  while (ferns.length < FERN_TARGET && attempts < FERN_TARGET * 10) {
    attempts++;
    const x = rng.range(-WORLD_HALF + 8, WORLD_HALF - 8);
    const z = rng.range(-WORLD_HALF + 8, WORLD_HALF - 8);
    if (Math.abs(x) > WORLD_HALF - 8 || Math.abs(z) > WORLD_HALF - 8) continue;
    if (terrain.isOnBridge(x, z) || isOnRavineBridgeZone(x, z)) continue;
    if (terrain.getRoadFactor(x, z) > 0.24) continue;
    if (terrain.isWater(x, z)) continue;

    const h = terrain.getHeight(x, z);
    if (h < WATER_LEVEL + 0.2) continue;

    const biome = terrain.getBiome(x, z);
    if (biome === 'obsidian_citadel' && rng.chance(0.75)) continue;

    ferns.push({
      x,
      y: h - 0.06,
      z,
      scale: rng.range(0.72, 1.55),
      rotY: rng.range(0, Math.PI * 2),
      biome,
    });
  }

  const fernInst = new THREE.InstancedMesh(buildFernTuftGeometry(), mats.fernMat, ferns.length);
  for (let i = 0; i < ferns.length; i++) {
    const f = ferns[i]!;
    dummy.position.set(f.x, f.y, f.z);
    dummy.rotation.set(0, f.rotY, 0);
    dummy.scale.set(f.scale, f.scale * rng.range(0.85, 1.25), f.scale);
    dummy.updateMatrix();
    fernInst.setMatrixAt(i, dummy.matrix);

    if (f.biome === 'briar_hollow') {
      colorTmp.setRGB(rng.range(0.32, 0.46), rng.range(0.28, 0.4), rng.range(0.42, 0.56));
    } else if (f.biome === 'blackwater_marsh') {
      colorTmp.setRGB(rng.range(0.24, 0.36), rng.range(0.44, 0.58), rng.range(0.38, 0.5));
    } else if (f.biome === 'moonlit_barrows') {
      colorTmp.setRGB(rng.range(0.36, 0.48), rng.range(0.44, 0.54), rng.range(0.46, 0.56));
    } else if (f.biome === 'obsidian_citadel') {
      colorTmp.setRGB(rng.range(0.32, 0.42), rng.range(0.24, 0.32), rng.range(0.22, 0.28));
    } else {
      colorTmp.setRGB(rng.range(0.28, 0.42), rng.range(0.42, 0.58), rng.range(0.3, 0.42));
    }
    fernInst.setColorAt(i, colorTmp);
  }
  fernInst.instanceMatrix.needsUpdate = true;
  if (fernInst.instanceColor) fernInst.instanceColor.needsUpdate = true;
  fernInst.frustumCulled = false;
  scene.add(fernInst);

  // === 5G. ~55 ROADSIDE IRON LANTERN POSTS SPACED ALONG ROAD_SEGMENTS ===
  interface LanternPos {
    x: number;
    y: number;
    z: number;
    rotY: number;
  }
  const lanternPositions: LanternPos[] = [];
  const lanternSpacing = 33;
  const minLanternDistSq = 18 * 18;
  let sideToggle = 1;

  for (const seg of ROAD_SEGMENTS) {
    let distCarry = 14;
    for (let i = 0; i < seg.length - 1; i++) {
      const [ax, az] = seg[i]!;
      const [bx, bz] = seg[i + 1]!;
      const segLen = Math.hypot(bx - ax, bz - az);
      if (segLen < 1) continue;
      const dx = (bx - ax) / segLen;
      const dz = (bz - az) / segLen;
      // Normal perpendicular to road
      const nx = -dz;
      const nz = dx;

      let cursor = distCarry;
      while (cursor <= segLen) {
        const rx = ax + dx * cursor;
        const rz = az + dz * cursor;
        const px = rx + nx * sideToggle * 4.35;
        const pz = rz + nz * sideToggle * 4.35;
        sideToggle = -sideToggle;
        cursor += lanternSpacing;

        if (Math.abs(px) > WORLD_HALF - 10 || Math.abs(pz) > WORLD_HALF - 10) continue;
        if (terrain.isOnBridge(px, pz) || isOnRavineBridgeZone(px, pz)) continue;
        if (isExcluded(px, pz)) continue;

        const h = terrain.getHeight(px, pz);
        if (h < WATER_LEVEL - 0.1) continue;

        // Avoid stacking lanterns at road forks
        let tooClose = false;
        for (const existing of lanternPositions) {
          const exDx = px - existing.x;
          const exDz = pz - existing.z;
          if (exDx * exDx + exDz * exDz < minLanternDistSq) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;

        // Face the hanging lantern arm inward toward the road!
        const rotY = Math.atan2(rx - px, rz - pz);
        lanternPositions.push({ x: px, y: h, z: pz, rotY });
      }
      distCarry = cursor - segLen;
    }
  }

  const lanternCount = lanternPositions.length;
  const lanternPostInst = new THREE.InstancedMesh(buildLanternPostGeometry(), mats.iron, lanternCount);
  const lanternCoreGeom = new THREE.BoxGeometry(0.28, 0.44, 0.28);
  lanternCoreGeom.translate(0, 4.12, 0.98);
  const lanternCoreInst = new THREE.InstancedMesh(lanternCoreGeom, mats.lanternGlow, lanternCount);

  // Crossed billboard glow halo so roadside lantern glow reads softly from any viewing angle!
  const haloA = new THREE.PlaneGeometry(2.35, 2.35);
  const haloB = new THREE.PlaneGeometry(2.35, 2.35);
  haloB.rotateY(Math.PI * 0.5);
  const lanternHaloGeom = mergeSimpleGeometries([haloA, haloB]);
  lanternHaloGeom.translate(0, 4.12, 0.98);
  const lanternHaloInst = new THREE.InstancedMesh(lanternHaloGeom, mats.lanternHalo, lanternCount);

  for (let i = 0; i < lanternCount; i++) {
    const l = lanternPositions[i]!;
    dummy.position.set(l.x, l.y, l.z);
    dummy.rotation.set(0, l.rotY, 0);
    dummy.scale.setScalar(1.0);
    dummy.updateMatrix();

    lanternPostInst.setMatrixAt(i, dummy.matrix);
    lanternCoreInst.setMatrixAt(i, dummy.matrix);
    lanternHaloInst.setMatrixAt(i, dummy.matrix);
    addCircleCollider(l.x, l.z, 0.28, 'lantern_post');

    // Add every 2nd roadside lantern as a low-priority dynamic light source so nearby roads glow warmly!
    if (i % 2 === 0) {
      lightSources.push({
        id: `light_road_lantern_${i}`,
        position: new THREE.Vector3(
          l.x + Math.sin(l.rotY) * 0.98,
          l.y + 4.1,
          l.z + Math.cos(l.rotY) * 0.98
        ),
        color: 0xffa43c,
        baseIntensity: 7.5,
        distance: 18,
        flickerAmp: 0.09,
        flickerSpeed: 4.5,
        phase: i * 0.85,
        priority: 0.65,
        active: true,
      });
    }
  }
  for (const inst of [lanternPostInst, lanternCoreInst, lanternHaloInst]) {
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    scene.add(inst);
  }

  // -------------------------------------------------------------------------
  // 6. DYNAMIC POINTLIGHT POOL (Strict 8 active PointLights -> Locked 60 FPS!)
  // -------------------------------------------------------------------------

  const POOL_SIZE = 8;
  const lightPool: THREE.PointLight[] = [];
  for (let i = 0; i < POOL_SIZE; i++) {
    const pl = new THREE.PointLight(0xff9b42, 0, 24, 1.35);
    pl.position.set(0, -100, 0);
    scene.add(pl);
    lightPool.push(pl);
  }
  const bestIndices = new Int32Array(POOL_SIZE);
  const bestScores = new Float32Array(POOL_SIZE);

  // -------------------------------------------------------------------------
  // 7. STATE MUTATION CALLBACKS
  // -------------------------------------------------------------------------

  const markShrineKindled = (shrineId: string) => {
    for (const sr of shrineRuntimes) {
      if (sr.info.id === shrineId) {
        sr.info.kindled = true;
        sr.interactable.sublabel = 'Rest at Sanctuary Hearth';
        sr.flameGroup.scale.setScalar(1.0);
        sr.emberMat.emissiveIntensity = 1.35;
        sr.lightSource.color = 0xff8c36;
        sr.lightSource.baseIntensity = 18;
        sr.lightSource.distance = 32;
        sr.lightSource.flickerAmp = 0.18;
        sr.lightSource.priority = 2.0;
        break;
      }
    }
  };

  const markSealBroken = (sealId: string) => {
    for (const sr of sealRuntimes) {
      if (sr.info.id === sealId) {
        sr.info.broken = true;
        sr.interactable.used = true;
        sr.interactable.sublabel = 'Seal Shattered';
        sr.crystalGroup.visible = false;
        sr.skyBeam.visible = false;
        sr.shardsGroup.visible = true;
        sr.lightSource.baseIntensity = 2.5;
        sr.lightSource.distance = 12;
        sr.lightSource.priority = 0.4;
        break;
      }
    }
  };

  const markChestOpened = (chestId: string) => {
    for (const cr of chestRuntimes) {
      if (cr.id === chestId || cr.payloadId === chestId) {
        cr.opened = true;
        cr.interactable.used = true;
        cr.interactable.sublabel = 'Opened';
        cr.beacon.visible = false;
        cr.lightSource.active = false;
        break;
      }
    }
  };

  const markWorldWeaponCollected = (id: string) => {
    for (const wr of weaponRuntimes) {
      if (wr.id === id || wr.weaponId === id) {
        wr.collected = true;
        wr.interactable.used = true;
        wr.weaponGroup.visible = false;
        wr.shimmerBeam.visible = false;
        wr.shimmerRing.visible = false;
        wr.lightSource.active = false;
        break;
      }
    }
  };

  // -------------------------------------------------------------------------
  // 8. PER-FRAME WORLD UPDATE (Zero-Allocation Hot Loop)
  // -------------------------------------------------------------------------

  const update = (timeSec: number, dt: number, playerPos: THREE.Vector3) => {
    const clampedDt = Math.min(dt, 0.1);

    // 1. Skybox tracks player XZ & dark cloud strips drift across the Blood-Silver Moon
    skyGroup.position.set(playerPos.x, 0, playerPos.z);
    cloudRingA.rotation.y += clampedDt * 0.0085;
    cloudRingB.rotation.y -= clampedDt * 0.0055;

    // 2. Animated water UV scroll & subtle marsh tide
    waterTex.offset.x = (timeSec * 0.017) % 1;
    waterTex.offset.y = (timeSec * 0.011 + Math.sin(timeSec * 0.28) * 0.015) % 1;
    waterMesh.position.y = WATER_LEVEL + Math.sin(timeSec * 0.85) * 0.032;

    // 3. Toroidal nocturnal firefly & ash mote drift around playerPos
    const mPos = moteGeom.getAttribute('position') as THREE.BufferAttribute;
    const arr = mPos.array as Float32Array;
    const px = playerPos.x;
    const pz = playerPos.z;
    for (let i = 0; i < MOTE_COUNT; i++) {
      let mx = moteBaseX[i]! + clampedDt * Math.sin(timeSec * 0.35 + motePhase[i]!) * 0.55;
      let mz = moteBaseZ[i]! + clampedDt * Math.cos(timeSec * 0.28 + motePhase[i]!) * 0.55;
      let wrapped = false;

      if (mx - px > MOTE_HALF) {
        mx -= MOTE_BOX;
        wrapped = true;
      } else if (mx - px < -MOTE_HALF) {
        mx += MOTE_BOX;
        wrapped = true;
      }
      if (mz - pz > MOTE_HALF) {
        mz -= MOTE_BOX;
        wrapped = true;
      } else if (mz - pz < -MOTE_HALF) {
        mz += MOTE_BOX;
        wrapped = true;
      }

      moteBaseX[i] = mx;
      moteBaseZ[i] = mz;
      if (wrapped) {
        moteGroundY[i] = Math.max(terrain.getHeight(mx, mz), WATER_LEVEL);
      }

      const ph = motePhase[i]!;
      const spd = moteSpeed[i]!;
      const bob = Math.sin(timeSec * spd + ph) * 0.65;
      const swayX = Math.cos(timeSec * (spd * 0.7) + ph) * 0.45;
      const swayZ = Math.sin(timeSec * (spd * 0.6) + ph * 1.3) * 0.45;

      const idx = i * 3;
      arr[idx] = mx + swayX;
      arr[idx + 1] = moteGroundY[i]! + moteHeightOff[i]! + bob;
      arr[idx + 2] = mz + swayZ;
    }
    mPos.needsUpdate = true;

    // 4. Shrine flames flicker
    for (let i = 0; i < shrineRuntimes.length; i++) {
      const sr = shrineRuntimes[i]!;
      const base = sr.info.kindled ? 1.0 : 0.24;
      const flick = 1.0 + Math.sin(timeSec * 9.5 + sr.phase) * 0.14 + Math.cos(timeSec * 15.2 + sr.phase) * 0.08;
      sr.flameGroup.scale.set(base * (0.94 + flick * 0.06), base * flick, base * (0.94 + flick * 0.06));
      sr.flameGroup.rotation.y = timeSec * 1.2 + sr.phase;
    }

    // 5. Landmark brazier flames flicker
    for (let i = 0; i < brazierAnims.length; i++) {
      const b = brazierAnims[i]!;
      const flick = 1.0 + Math.sin(timeSec * 8.6 + b.phase) * 0.15;
      b.flameGroup.scale.set(0.95, flick, 0.95);
      b.flameGroup.rotation.y = timeSec * 1.1 + b.phase;
    }

    // 6. Elder Seal floating crystals & counter-rotating runic rings
    for (let i = 0; i < sealRuntimes.length; i++) {
      const sr = sealRuntimes[i]!;
      if (sr.info.broken) continue;
      sr.crystalGroup.position.y = sr.baseCrystalY + Math.sin(timeSec * 1.45 + sr.phase) * 0.42;
      sr.crystalGroup.rotation.y = timeSec * 0.52 + sr.phase;
      sr.orbitRingA.rotation.z = timeSec * 0.9;
      sr.orbitRingB.rotation.z = -timeSec * 0.72;
    }

    // 7. World-placed weapon gentle shimmer & ring pulse
    for (let i = 0; i < weaponRuntimes.length; i++) {
      const wr = weaponRuntimes[i]!;
      if (wr.collected) continue;
      const pulse = 0.88 + Math.sin(timeSec * 2.4 + wr.phase) * 0.14;
      wr.shimmerRing.scale.setScalar(pulse);
      wr.shimmerRing.rotation.z = timeSec * 0.65 + wr.phase;
      wr.weaponGroup.position.y = wr.baseY + Math.sin(timeSec * 1.8 + wr.phase) * 0.04;
    }

    // 8. Smoothly hinge opened chest lids
    for (let i = 0; i < chestRuntimes.length; i++) {
      const cr = chestRuntimes[i]!;
      if (cr.opened && cr.openProgress < 1) {
        cr.openProgress = Math.min(1, cr.openProgress + clampedDt * 3.4);
        const eased = 1 - Math.pow(1 - cr.openProgress, 3);
        cr.lidPivot.rotation.x = -eased * Math.PI * 0.62;
      }
    }

    // 9. Swaying gallows gibbet cages & billowing crimson coliseum banners
    for (let i = 0; i < swayAnims.length; i++) {
      const sw = swayAnims[i]!;
      sw.object.rotation.x = Math.sin(timeSec * sw.speed + sw.phase) * sw.ampX;
      sw.object.rotation.z = Math.cos(timeSec * (sw.speed * 0.82) + sw.phase) * sw.ampZ;
    }
    for (let i = 0; i < bannerAnims.length; i++) {
      const bn = bannerAnims[i]!;
      bn.mesh.rotation.x = bn.baseRotX + Math.sin(timeSec * 1.9 + bn.phase) * 0.09;
    }

    // 10. Subtle bioluminescent mushroom pulse
    mats.mushroomCap.emissiveIntensity = 0.72 + Math.sin(timeSec * 1.55) * 0.18;

    // 11. Dynamic PointLight Pool: select closest 8 weighted active light sources to playerPos
    for (let k = 0; k < POOL_SIZE; k++) {
      bestIndices[k] = -1;
      bestScores[k] = Infinity;
    }

    for (let i = 0; i < lightSources.length; i++) {
      const src = lightSources[i]!;
      if (!src.active) continue;
      const dx = src.position.x - px;
      const dz = src.position.z - pz;
      const distSq = dx * dx + dz * dz;
      const maxRange = src.distance + 46;
      if (distSq > maxRange * maxRange) continue;

      const score = distSq / (src.priority * src.priority);
      if (score >= bestScores[POOL_SIZE - 1]!) continue;

      // Insert into sorted top-8 array
      let slot = POOL_SIZE - 1;
      while (slot > 0 && score < bestScores[slot - 1]!) {
        bestScores[slot] = bestScores[slot - 1]!;
        bestIndices[slot] = bestIndices[slot - 1]!;
        slot--;
      }
      bestScores[slot] = score;
      bestIndices[slot] = i;
    }

    for (let k = 0; k < POOL_SIZE; k++) {
      const pl = lightPool[k]!;
      const idx = bestIndices[k]!;
      if (idx === -1) {
        pl.intensity = 0;
        continue;
      }
      const src = lightSources[idx]!;
      const flick =
        1.0 +
        Math.sin(timeSec * src.flickerSpeed + src.phase) * src.flickerAmp +
        Math.cos(timeSec * (src.flickerSpeed * 1.63) + src.phase) * (src.flickerAmp * 0.45);
      pl.position.copy(src.position);
      pl.color.setHex(src.color);
      pl.distance = src.distance;
      pl.intensity = Math.max(0, src.baseIntensity * flick);
    }
  };

  return {
    interactables,
    shrines,
    elderSeals,
    waterMesh,
    skyGroup,
    update,
    markShrineKindled,
    markSealBroken,
    markChestOpened,
    markWorldWeaponCollected,
  };
}
