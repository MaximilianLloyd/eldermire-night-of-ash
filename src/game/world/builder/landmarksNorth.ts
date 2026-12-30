import * as THREE from 'three';
import { createBrazierAssembly, createGothicArch, makePS1StdMaterial } from './materials';
import type { WardGateController, WorldBuildContext } from './types';
import { buildSpectralWardGate } from './wardGate';

/**
 * Builds Northern Citadel Landmarks:
 * 7. Citadel Approach Arch, Bridge of Cinders (0, -158), Spectral Ward Gate (0, -142.5),
 *    Obsidian Coliseum (0, -206) with tightened curtain wall colliders, and The Ashen Throne.
 */
export function buildNorthLandmarks(
  ctx: WorldBuildContext,
  landmarksGroup: THREE.Group
): WardGateController {
  const {
    terrain,
    rng,
    mats,
    lightSources,
    brazierAnims,
    bannerAnims,
    addCircleCollider,
    addBoxCollider,
  } = ctx;

  // Citadel Approach Ruined Basalt Archway at (0, -130)
  const appY = terrain.getHeight(0, -130);
  const appArch = createGothicArch(mats, 10.2, 8.4, false, true);
  appArch.position.set(0, appY, -130);
  landmarksGroup.add(appArch);
  addCircleCollider(-5.1, -130, 1.2, 'citadel_entry_l');
  addCircleCollider(5.1, -130, 1.2, 'citadel_entry_r');

  // BRIDGE OF CINDERS spanning z = -142 to z = -174 at x = 0 (aligned to BRIDGE_HALF_WIDTH = 5.5)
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

    const deck = new THREE.Mesh(new THREE.BoxGeometry(bridgeHalfW * 2, 1.4, segLen), mats.obsidian);
    deck.position.set(0, deckY - 0.74, zMid);
    landmarksGroup.add(deck);

    for (const side of [-1, 1]) {
      const para = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.45, segLen), mats.obsidian);
      para.position.set(side * (bridgeHalfW + 0.4), deckY + 0.45, zMid);
      landmarksGroup.add(para);
    }
  }

  addBoxCollider(-(bridgeHalfW + 0.45), -158, 0.5, 16.4, 'bridge_parapet_l');
  addBoxCollider(bridgeHalfW + 0.45, -158, 0.5, 16.4, 'bridge_parapet_r');

  // Spectral Ward Barrier & 3 Rune Seal-Chains at (0, -142.5)
  const wardGate = buildSpectralWardGate(ctx, landmarksGroup);

  // 4 Massive Stone Support Piers descending deep into the ravine + 8 roaring Torch Braziers
  const pierZs = [-144.5, -153.5, -162.5, -171.5];
  for (let p = 0; p < pierZs.length; p++) {
    const pz = pierZs[p]!;
    const deckY = terrain.getHeight(0, pz);

    const subPier = new THREE.Mesh(new THREE.BoxGeometry(bridgeHalfW * 2 + 1.4, 18, 2.4), mats.darkStone);
    subPier.position.set(0, deckY - 9.8, pz);
    landmarksGroup.add(subPier);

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

  // GRAND CIRCULAR OBSIDIAN COLISEUM (0, -206, radius 35.5)
  const colX = 0;
  const colZ = -206;
  const colY = terrain.getHeight(colX, colZ);
  const colRadius = 35.5;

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

  // Ring of 12 Towering Jagged Ruined Obsidian Spires, curtain walls, crimson banners, and 6 Cinder Braziers
  const spireCount = 12;
  const curtainOffsets = [-4.4, -3.0, -1.6, 1.6, 3.0, 4.4];
  for (let i = 0; i < spireCount; i++) {
    const a = (i / spireCount) * Math.PI * 2;
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    const sx = colX + cosA * colRadius;
    const sz = colZ + sinA * colRadius;
    const isSouthEntrance = sz > colZ + colRadius * 0.82 && Math.abs(sx) < 12;
    if (isSouthEntrance) continue;

    const sy = terrain.getHeight(sx, sz);
    const spireH = rng.range(16.5, 27.5);
    const spire = new THREE.Group();
    spire.position.set(sx, sy, sz);
    spire.lookAt(colX, sy, colZ);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 2.5, spireH, 6), mats.obsidian);
    shaft.position.y = spireH * 0.5 - 1.0;
    spire.add(shaft);

    const vein = new THREE.Mesh(new THREE.BoxGeometry(0.42, spireH * 0.62, 0.25), mats.obsidianTrim);
    vein.position.set(0, spireH * 0.44, 1.55);
    spire.add(vein);

    // 10.5m-wide ruined curtain wall flanking each spire (seated at local z = -0.6 => outward radius colRadius + 0.6)
    const wall = new THREE.Mesh(new THREE.BoxGeometry(10.5, rng.range(4.2, 6.8), 1.65), mats.obsidian);
    wall.position.set(0, 2.4, -0.6);
    spire.add(wall);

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

    // Tightened curtain wall colliders matching the 10.5m x 1.65m solid masonry flanks
    const wallRad = colRadius + 0.6;
    const tanX = -sinA;
    const tanZ = cosA;
    for (let k = 0; k < curtainOffsets.length; k++) {
      const t = curtainOffsets[k]!;
      const wx = colX + cosA * wallRad + tanX * t;
      const wz = colZ + sinA * wallRad + tanZ * t;
      addCircleCollider(wx, wz, 1.05, 'coliseum_wall');
    }

    if (i % 2 === 0) {
      const bx = colX + cosA * (colRadius - 5.2);
      const bz = colZ + sinA * (colRadius - 5.2);
      const by = terrain.getHeight(bx, bz);
      const cb = createBrazierAssembly(mats, 1.45, false);
      cb.group.position.set(bx, by, bz);
      landmarksGroup.add(cb.group);
      addCircleCollider(bx, bz, 1.4, 'coliseum_brazier');
      brazierAnims.push({ flameGroup: cb.flameGroup, phase: i * 1.15, baseScale: 1.45 });
    }
  }

  // THE ASHEN THRONE at the North Apex (0, -236) silhouetted under the Blood-Silver Moon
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

  return wardGate;
}
