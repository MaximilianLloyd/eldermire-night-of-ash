import * as THREE from 'three';
import { getPreloadedModel } from '../../modelLoader';
import { createGothicArch } from './materials';
import type { WorldBuildContext } from './types';

/**
 * Builds South-Western & Starter Landmarks:
 * 1. The Lantern Clearing (0, 110)
 * 2. The Hanged Chapel (-148, 158) & Gallows Road
 */
export function buildSouthWestLandmarks(ctx: WorldBuildContext, landmarksGroup: THREE.Group): void {
  const { terrain, rng, mats, lightSources, swayAnims, addCircleCollider } = ctx;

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
      1.85, 2.08, 2.31,
      0.72, 0.95, 1.18,
      -0.88, -0.62,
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

    // Ruined low corner wall on the SE clearing perimeter
    const hwx = 16.8;
    const hwz = 127.6;
    const hwy = terrain.getHeight(hwx, hwz);
    const hideWallA = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.3, 0.95), mats.mossStone);
    hideWallA.position.set(hwx, hwy + 0.65, hwz);
    hideWallA.rotation.y = -0.55;
    landmarksGroup.add(hideWallA);
    addCircleCollider(hwx, hwz, 1.5, 'hatchet_wall');

    // Broken Knight Statue positioned at (-14.2, 106.0) framing chest_clearing_wall (-10, 104) cleanly
    const sx = -14.2;
    const sz = 106.0;
    const sy = terrain.getHeight(sx, sz);
    const statue = new THREE.Group();
    statue.position.set(sx, sy, sz);
    statue.lookAt(0, sy, 112);

    const scultaStatue = getPreloadedModel('knight_statue', 0.7);
    if (scultaStatue) {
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
    const chRot = -0.26;
    const cosR = Math.cos(chRot);
    const sinR = Math.sin(chRot);
    const toChapelWorld = (lx: number, lz: number): [number, number] => [
      chX + lx * cosR + lz * sinR,
      chZ - lx * sinR + lz * cosR,
    ];

    const chapel = new THREE.Group();
    const chY = terrain.getHeight(chX, chZ);
    chapel.position.set(chX, chY, chZ);
    chapel.rotation.y = chRot;

    const naveFloor = new THREE.Mesh(new THREE.BoxGeometry(20, 0.6, 13), mats.darkStone);
    naveFloor.position.set(-1, -0.22, 0);
    chapel.add(naveFloor);

    // North & South crumbling gothic walls with pointed lancet openings
    for (const side of [-1, 1]) {
      const wzSide = side * 6.8;
      for (let seg = 0; seg < 4; seg++) {
        const sxSeg = -8.5 + seg * 5.2;
        const h = seg === 0 ? 7.2 : seg === 3 ? 4.4 : 6.1;
        const pier = new THREE.Mesh(new THREE.BoxGeometry(1.5, h + 1.8, 1.15), mats.mossStone);
        pier.position.set(sxSeg, h * 0.5 - 0.9, wzSide);
        chapel.add(pier);

        if (seg < 3) {
          const sill = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.2, 0.95), mats.stone);
          sill.position.set(sxSeg + 2.6, 0.5, wzSide);
          chapel.add(sill);

          if (seg < 2 || side === -1) {
            const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.9, 1.1, 1.0), mats.darkStone);
            lintel.position.set(sxSeg + 2.6, h - 0.65, wzSide);
            chapel.add(lintel);
          }
        }
      }

      // Tightened continuous wall colliders along North/South nave walls (x in [-10.5, +7.5])
      for (let lx = -10.5; lx <= 7.51; lx += 1.5) {
        const [wpx, wpz] = toChapelWorld(lx, wzSide);
        addCircleCollider(wpx, wpz, 0.95, 'chapel_wall');
      }
    }

    // West Apse Back Wall behind altar
    const apseWall = new THREE.Mesh(new THREE.BoxGeometry(1.3, 8.6, 13.8), mats.mossStone);
    apseWall.position.set(-10.5, 3.6, 0);
    chapel.add(apseWall);

    // Tightened continuous colliders along rotated West Apse Back Wall (z in [-6.0, +6.0])
    for (let lz = -6.0; lz <= 6.01; lz += 1.5) {
      const [wax, waz] = toChapelWorld(-10.5, lz);
      addCircleCollider(wax, waz, 1.0, 'chapel_apse');
    }

    const gable = new THREE.Mesh(new THREE.ConeGeometry(7.2, 4.8, 4), mats.darkStone);
    gable.rotateY(Math.PI * 0.25);
    gable.scale.set(0.18, 1.0, 1.0);
    gable.position.set(-10.5, 9.5, 0);
    chapel.add(gable);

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
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.8, 0.22), mats.rustIron);
    crossV.position.set(0.45, 23.4, 0);
    crossV.rotation.z = -0.18;
    spire.add(crossV);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.2, 0.2), mats.rustIron);
    crossH.position.set(0.55, 23.8, 0);
    crossH.rotation.z = -0.18;
    spire.add(crossH);
    chapel.add(spire);

    // Accurately rotated belltower footprint colliders (4 overlapping corner circles)
    for (const dx of [-1.25, 1.25]) {
      for (const dz of [-1.25, 1.25]) {
        const [wsx, wsz] = toChapelWorld(-12.2 + dx, -5.8 + dz);
        addCircleCollider(wsx, wsz, 1.6, 'chapel_spire');
      }
    }

    landmarksGroup.add(chapel);

    // Candlelight glow centered over the Hanged Chapel Altar inside the west apse (-155.5, 156.0)
    const altarY = terrain.getHeight(-155.5, 156.0);
    lightSources.push({
      id: 'light_chapel_altar',
      position: new THREE.Vector3(-155.5, altarY + 2.4, 156.0),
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
}
