import * as THREE from 'three';
import {
  createBrazierAssembly,
  createGothicArch,
  jitterGeometryVertices,
  makePS1StdMaterial,
} from './materials';
import type { WorldBuildContext } from './types';

/**
 * Builds Eastern Landmarks:
 * 5. Barrow of the Forgotten King (168, 32)
 * 6. The World-Root Shrine (154, -142)
 */
export function buildEastLandmarks(ctx: WorldBuildContext, landmarksGroup: THREE.Group): void {
  const { terrain, textures, rng, mats, lightSources, brazierAnims, addCircleCollider, addBoxCollider } = ctx;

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

    // Grand Stone Burial Mound Tomb Entrance at (187, 32) facing west into circular arena (168, 32)
    const tombX = 187;
    const tombZ = 32;
    const tombY = terrain.getHeight(tombX, tombZ);
    const tomb = new THREE.Group();
    tomb.position.set(tombX, tombY, tombZ);
    tomb.rotation.y = -Math.PI * 0.5;

    const mound = new THREE.Mesh(
      new THREE.SphereGeometry(14, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.52),
      mats.mossStone
    );
    mound.scale.set(1.25, 0.88, 1.1);
    mound.position.set(0, -1.2, -9.2);
    tomb.add(mound);

    const facadeArch = createGothicArch(mats, 9.4, 8.2, false, false);
    tomb.add(facadeArch);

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
    const rootCoreX = 170;
    const rootCoreZ = -158;
    const rootCoreY = terrain.getHeight(rootCoreX, rootCoreZ);
    const petrifiedMat = makePS1StdMaterial(
      { color: 0x7b6e86, map: textures.deadBark, roughness: 0.92 },
      0.85
    );

    const worldTree = new THREE.Group();
    worldTree.position.set(rootCoreX, rootCoreY, rootCoreZ);

    const heartTrunk = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 6.2, 30, 8, 5), petrifiedMat);
    jitterGeometryVertices(heartTrunk.geometry, rng, 0.48, 0.25, 0.48);
    heartTrunk.position.y = 13.5;
    worldTree.add(heartTrunk);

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

    // 6 Giant Cathedral Buttress Root Arches sweeping across the (154, -142) arena
    const rootEndPoints: Array<[number, number, number]> = [
      [130, -138, 13.5],
      [136, -158, 12.2],
      [148, -118, 14.2],
      [164, -116, 11.8],
      [182, -136, 11.0],
      [152, -172, 12.5],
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
}
