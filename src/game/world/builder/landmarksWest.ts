import * as THREE from 'three';
import { WATER_LEVEL } from '../../config';
import { createBrokenPillar, createGothicArch } from './materials';
import type { WorldBuildContext } from './types';

/**
 * Builds Western & North-Western Landmarks:
 * 3. Moss-Drowned Ruins & Sunken Colonnade (-162, -24)
 * 4. Blackwater Marsh & Witches' Stone Circle (-132, -162)
 */
export function buildWestLandmarks(ctx: WorldBuildContext, landmarksGroup: THREE.Group): void {
  const { terrain, rng, mats, lightSources, addCircleCollider } = ctx;

  // === LANDMARK 3: MOSS-DROWNED RUINS & SUNKEN COLONNADE (-162, -24) ===
  {
    const rcX = -162;
    const rcZ = -24;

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

      if (i === 0 || i === 2) {
        const leftY = terrain.getHeight(cx + perpX * 6.4, cz + perpZ * 6.4);
        const rightY = terrain.getHeight(cx - perpX * 6.4, cz - perpZ * 6.4);
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.25, 14.2), mats.mossStone);
        lintel.position.set(cx, Math.min(leftY, rightY) + 9.2, cz);
        lintel.rotation.y = Math.atan2(perpX, perpZ);
        landmarksGroup.add(lintel);
      }
    }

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

    const gx = -168;
    const gz = -14;
    const gy = terrain.getHeight(gx, gz);
    const gatehouse = new THREE.Group();
    gatehouse.position.set(gx, gy, gz);
    gatehouse.rotation.y = 0.65;
    const gateArch = createGothicArch(mats, 6.2, 5.4, false, false);
    gateArch.position.z = 2.4;
    gatehouse.add(gateArch);
    for (let p = -2; p <= 2; p++) {
      const tooth = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.03, 1.85, 5), mats.rustIron);
      tooth.position.set(p * 0.95, 4.9, 2.4);
      gatehouse.add(tooth);
    }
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

        if (i % 3 === 0) {
          for (const side of [-1.45, 1.45]) {
            const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 3.8, 5), mats.woodPlank);
            pile.position.set(px + perpX * side, deckY - 1.25, pz + perpZ * side);
            landmarksGroup.add(pile);
          }
        }
      }
    };

    buildBoardwalkSegment(-92, -126, -108, -140);
    buildBoardwalkSegment(-108, -140, -120, -150);
    buildBoardwalkSegment(-108, -140, -112, -148);
    buildBoardwalkSegment(-104, -124, -132, -122);
    buildBoardwalkSegment(-132, -122, -153, -120);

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

      const runeStrip = new THREE.Mesh(new THREE.PlaneGeometry(0.95, h * 0.58), mats.runeEmerald);
      runeStrip.position.set(0, h * 0.48, 0.6);
      mono.add(runeStrip);

      landmarksGroup.add(mono);
      addCircleCollider(sx, sz, 1.4, 'witch_monolith');
      stoneTops.push(new THREE.Vector3(sx, sy + h, sz));
    }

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
}
