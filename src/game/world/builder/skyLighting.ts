import * as THREE from 'three';
import { WATER_LEVEL, WORLD_SIZE } from '../../config';
import { createRadialGlowTexture } from './materials';
import type { WorldBuildContext } from './types';

export interface AtmosphereRuntime {
  waterMesh: THREE.Mesh;
  skyGroup: THREE.Group;
  updateAtmosphere: (timeSec: number, clampedDt: number, playerPos: THREE.Vector3) => void;
}

export function buildSkyAndAtmosphere(ctx: WorldBuildContext): AtmosphereRuntime {
  const { scene, terrain, textures, rng } = ctx;

  // 1. Terrain mesh
  const terrainMesh = terrain.buildTerrainMesh(textures);
  scene.add(terrainMesh);

  // 2. Nocturnal Hemisphere + Pale Silver Moonlight + lifted cool rim fill (0.85)
  const hemiLight = new THREE.HemisphereLight(0x637fb5, 0x1e2a23, 0.98);
  scene.add(hemiLight);

  const moonLight = new THREE.DirectionalLight(0xc8dcfb, 1.35);
  moonLight.position.set(22, 118, -165);
  scene.add(moonLight);

  const rimLight = new THREE.DirectionalLight(0x4b638c, 0.85);
  rimLight.position.set(-75, 42, 115);
  scene.add(rimLight);

  // 3. Dramatic Sky Group (tracks player XZ in update so horizon feels infinite)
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

  // Solid nocturnal horizon band (opacity 1.0) so starfield pixels never bleed beneath tree trunks
  const horizonBand = new THREE.Mesh(
    new THREE.CylinderGeometry(278, 278, 72, 24, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x090e16,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
      transparent: true,
      opacity: 1.0,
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

  // 4. Dark Reflective Water Plane at WATER_LEVEL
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

  // 5. Nocturnal Firefly / Ash Mote Particles (420 crisp motes toroidally wrapped around player)
  const MOTE_COUNT = 420;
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

  const updateAtmosphere = (timeSec: number, clampedDt: number, playerPos: THREE.Vector3) => {
    // 1. Skybox tracks player XZ & cloud strips drift across the Blood-Silver Moon
    skyGroup.position.set(playerPos.x, 0, playerPos.z);
    cloudRingA.rotation.y += clampedDt * 0.0085;
    cloudRingB.rotation.y -= clampedDt * 0.0055;

    // 2. Animated water UV scroll & subtle marsh tide
    waterTex.offset.x = (timeSec * 0.017) % 1;
    waterTex.offset.y = (timeSec * 0.011 + Math.sin(timeSec * 0.28) * 0.015) % 1;
    waterMesh.position.y = WATER_LEVEL + Math.sin(timeSec * 0.85) * 0.032;

    // 3. Toroidal firefly & ash mote drift around playerPos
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
  };

  return { waterMesh, skyGroup, updateAtmosphere };
}
