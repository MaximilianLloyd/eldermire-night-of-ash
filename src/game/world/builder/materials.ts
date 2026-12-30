import * as THREE from 'three';
import { getPreloadedModel } from '../../modelLoader';
import { applyPS1Material } from '../../postprocess';
import type { SeededRNG } from '../../rng';
import type { TextureLibrary } from '../../textures';
import type { WorldMaterials } from './types';

// ---------------------------------------------------------------------------
// Geometry & Texture Utilities
// ---------------------------------------------------------------------------

export function mergeSimpleGeometries(geoms: THREE.BufferGeometry[]): THREE.BufferGeometry {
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

export function createRadialGlowTexture(innerHex: string, outerRgba: string): THREE.CanvasTexture {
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

export function jitterGeometryVertices(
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

export function paintVerticalGradient(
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

export function makePS1StdMaterial(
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

export function createWorldMaterials(textures: TextureLibrary): WorldMaterials {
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
    // InstancedMeshes using setColorAt keep base color white (0xffffff) to avoid double-darkening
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
// Architectural Helper Builders
// ---------------------------------------------------------------------------

export function createFireFlameGroup(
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

export function createBrazierAssembly(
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

export function createBrokenPillar(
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

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.55, radius * 0.94, 0.85, 6), mat);
  cap.position.y = height + 0.35;
  cap.rotation.set(rng.range(-0.28, 0.28), rng.range(0, Math.PI), rng.range(-0.28, 0.28));
  g.add(cap);

  return g;
}

export function createGothicArch(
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

  const leftPier = new THREE.Mesh(new THREE.BoxGeometry(1.45, height + 2.0, 1.45), mat);
  leftPier.position.set(-half, height * 0.5 - 1.0, 0);
  g.add(leftPier);

  const leftCap = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.55, 1.85), trimMat);
  leftCap.position.set(-half, height, 0);
  g.add(leftCap);

  const rightH = brokenRight ? height * 0.62 : height;
  const rightPier = new THREE.Mesh(new THREE.BoxGeometry(1.45, rightH + 2.0, 1.45), mat);
  rightPier.position.set(half, rightH * 0.5 - 1.0, 0);
  g.add(rightPier);

  if (!brokenRight) {
    const rightCap = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.55, 1.85), trimMat);
    rightCap.position.set(half, height, 0);
    g.add(rightCap);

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
    const stub = new THREE.Mesh(new THREE.BoxGeometry(half * 0.95, 0.95, 1.2), mat);
    stub.position.set(-half * 0.58, height + 0.95, 0);
    stub.rotation.z = 0.36;
    g.add(stub);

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
