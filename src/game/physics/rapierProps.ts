import * as THREE from 'three';
import type * as RAPIER from '@dimforge/rapier3d-compat';
import { applyPS1Material } from '../postprocess';
import { SeededRNG, clamp } from '../rng';
import { COLLISION_GROUP_PROP, type InteractivePropKind } from './rapierTypes';
import type { RapierPhysicsWorld } from './rapierWorld';

// [x, z, kindIdx (0=skull,1=cobblestone,2=keg,3=helmet,4=bucket), yawRad]
type PropTuple = readonly [number, number, 0 | 1 | 2 | 3 | 4, number];
// [colliderKind (0=ball,1=cyl,2=box), a, b, c, restHalfY, mass, restit, fric, linDamp, angDamp]
type PropSpecTuple = readonly [0 | 1 | 2, number, number, number, number, number, number, number, number, number];

interface InteractivePropEntry {
  kind: InteractivePropKind;
  body: RAPIER.RigidBody;
  mesh: THREE.Object3D;
  mass: number;
  homeX: number;
  homeY: number;
  homeZ: number;
  homeYaw: number;
}

const KINDS: readonly InteractivePropKind[] = [
  'skull',
  'cobblestone',
  'keg',
  'helmet',
  'bucket',
];

const SPECS: Record<InteractivePropKind, PropSpecTuple> = {
  skull:       [0, 0.21, 0,    0,    0.21, 1.4, 0.34, 0.56, 0.32, 0.40],
  cobblestone: [2, 0.25, 0.15, 0.21, 0.15, 4.6, 0.16, 0.82, 0.42, 0.52],
  keg:         [1, 0.34, 0.26, 0,    0.34, 6.4, 0.24, 0.54, 0.24, 0.28],
  helmet:      [0, 0.22, 0,    0,    0.22, 2.6, 0.30, 0.52, 0.28, 0.36],
  bucket:      [1, 0.19, 0.20, 0,    0.19, 2.2, 0.28, 0.58, 0.30, 0.38],
};

// 48 deterministic tactile props across Lantern Clearing (12), North Arch road (9),
// Whispering Pines (9), Moss-Drowned Ruins (9), and Moonlit Barrows (9).
const PROP_PLACEMENTS: readonly PropTuple[] = [
  // Lantern Clearing (12)
  [-5.8, 105.4, 2, 0.4], [-7.1, 106.5, 4, 1.2], [6.4, 105.8, 2, -0.7], [8.2, 107.2, 3, 0.9],
  [-9.6, 114.2, 1, 0.3], [9.8, 115.6, 1, 2.1], [-6.5, 118.4, 0, -0.4], [5.9, 119.2, 4, 1.8],
  [-12.4, 104.2, 2, 0.2], [11.8, 102.6, 0, -1.1], [-3.2, 101.8, 1, 0.6], [3.6, 102.4, 3, 2.5],
  // North Arch & Spine Road (9)
  [-2.9, 95.8, 1, 0.5], [2.8, 95.4, 0, -0.8], [-3.3, 91.6, 2, 1.1], [3.4, 91.2, 4, -0.3],
  [-1.8, 85.4, 3, 0.7], [4.2, 80.6, 1, 1.9], [-2.4, 74.2, 2, -1.4], [5.6, 68.8, 0, 0.2],
  [1.2, 58.4, 1, 2.4],
  // Whispering Pines & Gallows Road (9)
  [-32.4, 119.2, 2, 0.6], [-39.2, 121.8, 4, -0.9], [-64.6, 131.4, 0, 1.5],
  [-74.8, 135.2, 2, -0.4], [-94.2, 138.8, 3, 2.0], [-110.6, 143.4, 1, 0.8],
  [-124.2, 147.6, 4, -1.2], [-139.6, 154.2, 0, 0.3], [-144.8, 162.4, 3, 1.7],
  // Moss-Drowned Ruins (9)
  [-126.4, 3.6, 1, 0.9], [-134.8, 1.2, 2, -0.6], [-141.2, -6.4, 3, 1.4],
  [-146.8, -12.6, 1, 2.3], [-152.4, -18.2, 0, -0.5], [-158.6, -21.4, 4, 0.7],
  [-163.2, -28.8, 1, -1.5], [-155.8, -29.4, 3, 0.2], [-149.2, -4.8, 0, 1.9],
  // Moonlit Barrows (9)
  [112.4, 64.2, 0, 0.4], [121.6, 58.8, 1, -1.1], [128.4, 54.6, 3, 1.6],
  [136.2, 49.4, 0, -0.3], [143.8, 44.2, 4, 2.2], [151.4, 39.6, 1, 0.7],
  [158.2, 34.8, 0, -1.8], [162.6, 28.4, 3, 0.5], [148.6, 51.2, 2, 1.3],
];

const MAX_IMPULSE_MAG = 42;
const ABYSS_RESET_Y = -24;

/**
 * Tactile, kickable/knockable Rapier dynamic rigid-body props placed across Eldermire.
 * All 48 props start sleeping (`sleeping: true`) for zero idle CPU cost until kicked,
 * dodge-rolled through, swept by melee swings, or blasted by spells/shockwaves.
 */
export class RapierInteractiveProps {
  private readonly physics: RapierPhysicsWorld;
  private readonly scene: THREE.Scene;
  private readonly root = new THREE.Group();
  private readonly rng = new SeededRNG(77351);

  private readonly props: InteractivePropEntry[] = [];
  private readonly sharedGeoms: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];

  private readonly tmpPos: RAPIER.Vector = { x: 0, y: 0, z: 0 };
  private readonly tmpRot: RAPIER.Rotation = { x: 0, y: 0, z: 0, w: 1 };
  private readonly tmpFwd = new THREE.Vector3();
  private disposed = false;

  constructor(
    physics: RapierPhysicsWorld,
    scene: THREE.Scene,
    sampleHeight?: (x: number, z: number) => number,
  ) {
    this.physics = physics;
    this.scene = scene;
    this.root.name = 'rapier_interactive_props_root';
    this.scene.add(this.root);

    const heightFn = sampleHeight ?? ((x: number, z: number) => physics.sampleTerrainHeight(x, z));
    this.spawnAllProps(heightFn);
  }

  private regG<T extends THREE.BufferGeometry>(g: T): T {
    this.sharedGeoms.push(g);
    return g;
  }

  private mkMat(
    p: THREE.MeshStandardMaterialParameters,
    jitter = 0.85,
  ): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ flatShading: true, ...p });
    applyPS1Material(m, jitter);
    this.sharedMats.push(m);
    return m;
  }

  private spawnAllProps(heightFn: (x: number, z: number) => number): void {
    const RAPIER = this.physics.getRapier();
    const world = this.physics.getWorld();

    const gSkull = this.regG(new THREE.IcosahedronGeometry(0.19, 0));
    const gJaw = this.regG(new THREE.BoxGeometry(0.16, 0.1, 0.16));
    const gEye = this.regG(new THREE.BoxGeometry(0.055, 0.05, 0.04));

    const gCobble = this.regG(new THREE.DodecahedronGeometry(0.24, 0));
    gCobble.scale(1.12, 0.66, 0.94);

    const gKeg = this.regG(new THREE.CylinderGeometry(0.24, 0.24, 0.68, 8));
    const gKegBand = this.regG(new THREE.CylinderGeometry(0.258, 0.258, 0.07, 8));

    const gHelm = this.regG(new THREE.CylinderGeometry(0.18, 0.21, 0.26, 7));
    const gHelmTop = this.regG(new THREE.SphereGeometry(0.185, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.52));
    const gSlit = this.regG(new THREE.BoxGeometry(0.22, 0.04, 0.05));

    const gBucket = this.regG(new THREE.CylinderGeometry(0.21, 0.16, 0.36, 7));
    const gRim = this.regG(new THREE.CylinderGeometry(0.22, 0.22, 0.045, 7));

    const mBone = this.mkMat({ color: 0xc8beaa, roughness: 0.8, metalness: 0.04 });
    const mDark = this.mkMat({ color: 0x161214, roughness: 0.95, metalness: 0.0 });
    const mStone = this.mkMat({ color: 0x525d53, roughness: 0.92, metalness: 0.05 });
    const mOak = this.mkMat({ color: 0x593a23, roughness: 0.88, metalness: 0.06 });
    const mRust = this.mkMat({ color: 0x4b423c, roughness: 0.58, metalness: 0.68 });
    const mIron = this.mkMat({ color: 0x353b44, roughness: 0.48, metalness: 0.78 });

    const buildMesh = (kind: InteractivePropKind): THREE.Object3D => {
      if (kind === 'cobblestone') {
        const m = new THREE.Mesh(gCobble, mStone);
        m.receiveShadow = true;
        return m;
      }
      const g = new THREE.Group();
      if (kind === 'skull') {
        const c = new THREE.Mesh(gSkull, mBone);
        c.position.y = 0.03;
        const j = new THREE.Mesh(gJaw, mBone);
        j.position.set(0, -0.1, 0.05);
        const eL = new THREE.Mesh(gEye, mDark);
        eL.position.set(-0.065, 0.02, 0.16);
        const eR = new THREE.Mesh(gEye, mDark);
        eR.position.set(0.065, 0.02, 0.16);
        g.add(c, j, eL, eR);
      } else if (kind === 'keg') {
        const b = new THREE.Mesh(gKeg, mOak);
        const t = new THREE.Mesh(gKegBand, mIron);
        t.position.y = 0.19;
        const bt = new THREE.Mesh(gKegBand, mIron);
        bt.position.y = -0.19;
        g.add(b, t, bt);
      } else if (kind === 'helmet') {
        const s = new THREE.Mesh(gHelm, mRust);
        s.position.y = -0.02;
        const cr = new THREE.Mesh(gHelmTop, mRust);
        cr.position.y = 0.1;
        const sl = new THREE.Mesh(gSlit, mDark);
        sl.position.set(0, 0.02, 0.175);
        g.add(s, cr, sl);
      } else {
        const b = new THREE.Mesh(gBucket, mOak);
        const rt = new THREE.Mesh(gRim, mRust);
        rt.position.y = 0.15;
        const rb = new THREE.Mesh(gRim, mIron);
        rb.position.y = -0.11;
        rb.scale.set(0.84, 1, 0.84);
        g.add(b, rt, rb);
      }
      return g;
    };

    for (let i = 0; i < PROP_PLACEMENTS.length; i++) {
      const [x, z, kindIdx, yaw] = PROP_PLACEMENTS[i]!;
      const kind = KINDS[kindIdx]!;
      const [colKind, a, b, c, restHalfY, mass, restit, fric, linDamp, angDamp] = SPECS[kind];

      const y = heightFn(x, z) + restHalfY + 0.015;
      const halfYaw = yaw * 0.5;
      const rot: RAPIER.Rotation = { x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) };

      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(x, y, z)
          .setRotation(rot)
          .setLinearDamping(linDamp)
          .setAngularDamping(angDamp)
          .setCanSleep(true)
          .setSleeping(true)
          .setSoftCcdPrediction(0.12),
      );

      const colDesc =
        colKind === 0
          ? RAPIER.ColliderDesc.ball(a)
          : colKind === 1
            ? RAPIER.ColliderDesc.cylinder(a, b)
            : RAPIER.ColliderDesc.cuboid(a, b, c);
      colDesc
        .setMass(mass)
        .setRestitution(restit)
        .setFriction(fric)
        .setCollisionGroups(COLLISION_GROUP_PROP);
      world.createCollider(colDesc, body);

      const mesh = buildMesh(kind);
      mesh.position.set(x, y, z);
      mesh.quaternion.set(rot.x, rot.y, rot.z, rot.w);
      this.root.add(mesh);

      this.props.push({ kind, body, mesh, mass, homeX: x, homeY: y, homeZ: z, homeYaw: yaw });
    }

    // Settle initial broadphase contacts once, then put every prop cleanly to sleep
    // so idle CPU cost is strictly zero until touched, swung at, or blasted.
    world.step();
    for (let i = 0; i < this.props.length; i++) {
      const e = this.props[i]!;
      e.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
      e.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
      e.body.sleep();
      const pos = e.body.translation(this.tmpPos);
      const rot = e.body.rotation(this.tmpRot);
      e.mesh.position.set(pos.x, pos.y, pos.z);
      e.mesh.quaternion.set(rot.x, rot.y, rot.z, rot.w);
    }
  }

  /** Punts loose props along the Cursed Knight's melee weapon swing arc. */
  applyMeleeSweep(
    origin: THREE.Vector3,
    forward: THREE.Vector3,
    range: number,
    force: number,
  ): number {
    if (this.disposed || range <= 0.1 || force <= 0) return 0;

    this.tmpFwd.set(forward.x, 0, forward.z);
    if (this.tmpFwd.lengthSq() > 1e-6) this.tmpFwd.normalize();
    else this.tmpFwd.set(0, 0, -1);

    const rSq = range * range;
    let struck = 0;

    for (let i = 0; i < this.props.length; i++) {
      const e = this.props[i]!;
      if (!e.body.isValid()) continue;

      const p = e.body.translation(this.tmpPos);
      const dx = p.x - origin.x;
      const dy = p.y - origin.y;
      const dz = p.z - origin.z;
      if (Math.abs(dy) > 2.6) continue;

      const horizSq = dx * dx + dz * dz;
      if (horizSq > rSq) continue;

      const dist = Math.sqrt(horizSq);
      let rx = this.tmpFwd.x;
      let rz = this.tmpFwd.z;
      if (dist > 1e-4) {
        rx = dx / dist;
        rz = dz / dist;
        if (dist > 1.15 && rx * this.tmpFwd.x + rz * this.tmpFwd.z < -0.15) continue;
      }

      const falloff = 0.48 + 0.52 * (1 - dist / range);
      const mag = Math.min(MAX_IMPULSE_MAG, force * falloff * Math.sqrt(e.mass) * 0.85);
      const dirX = this.tmpFwd.x * 0.68 + rx * 0.32;
      const dirZ = this.tmpFwd.z * 0.68 + rz * 0.32;
      const invLen = 1 / (Math.hypot(dirX, dirZ) || 1);

      e.body.wakeUp();
      e.body.applyImpulse(
        { x: dirX * invLen * mag, y: mag * this.rng.range(0.42, 0.64), z: dirZ * invLen * mag },
        true,
      );
      e.body.applyTorqueImpulse(
        {
          x: this.rng.range(-1, 1) * mag * 0.24,
          y: this.rng.range(-1, 1) * mag * 0.32,
          z: this.rng.range(-1, 1) * mag * 0.24,
        },
        true,
      );
      struck++;
    }
    return struck;
  }

  /** Blasts loose props within `radius` radially outward and upward. */
  applyExplosion(center: THREE.Vector3, radius: number, strength: number): number {
    if (this.disposed || radius <= 0.1 || strength <= 0) return 0;
    const rSq = radius * radius;
    let blasted = 0;

    for (let i = 0; i < this.props.length; i++) {
      const e = this.props[i]!;
      if (!e.body.isValid()) continue;

      const p = e.body.translation(this.tmpPos);
      const dx = p.x - center.x;
      const dy = p.y - center.y;
      const dz = p.z - center.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq >= rSq) continue;

      const falloff = 1 - Math.sqrt(distSq) / radius;
      const mag = Math.min(
        MAX_IMPULSE_MAG,
        (0.32 + 0.68 * falloff) * strength * Math.sqrt(e.mass) * 0.9,
      );
      const horiz = Math.hypot(dx, dz);
      const a = horiz > 1e-4 ? 0 : this.rng.range(0, Math.PI * 2);
      const nx = horiz > 1e-4 ? dx / horiz : Math.cos(a);
      const nz = horiz > 1e-4 ? dz / horiz : Math.sin(a);

      e.body.wakeUp();
      e.body.applyImpulse(
        { x: nx * mag, y: mag * clamp(0.62 + falloff * 0.3, 0.55, 1.05), z: nz * mag },
        true,
      );
      e.body.applyTorqueImpulse(
        {
          x: this.rng.range(-1, 1) * mag * 0.28,
          y: this.rng.range(-1, 1) * mag * 0.28,
          z: this.rng.range(-1, 1) * mag * 0.28,
        },
        true,
      );
      blasted++;
    }
    return blasted;
  }

  /** Syncs only active (awake) Rapier prop bodies to their Three.js meshes. */
  update(_dt: number): void {
    if (this.disposed) return;

    for (let i = 0; i < this.props.length; i++) {
      const e = this.props[i]!;
      if (!e.body.isValid() || e.body.isSleeping()) continue;

      const pos = e.body.translation(this.tmpPos);
      if (pos.y < ABYSS_RESET_Y) {
        const halfYaw = e.homeYaw * 0.5;
        const rot: RAPIER.Rotation = { x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) };
        e.body.setTranslation({ x: e.homeX, y: e.homeY, z: e.homeZ }, false);
        e.body.setRotation(rot, false);
        e.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
        e.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
        e.body.sleep();
        e.mesh.position.set(e.homeX, e.homeY, e.homeZ);
        e.mesh.quaternion.set(rot.x, rot.y, rot.z, rot.w);
        continue;
      }

      const rot = e.body.rotation(this.tmpRot);
      e.mesh.position.set(pos.x, pos.y, pos.z);
      e.mesh.quaternion.set(rot.x, rot.y, rot.z, rot.w);
    }
  }

  getPropCount(): number {
    return this.props.length;
  }

  getAwakeCount(): number {
    let awake = 0;
    for (let i = 0; i < this.props.length; i++) {
      const b = this.props[i]!.body;
      if (b.isValid() && !b.isSleeping()) awake++;
    }
    return awake;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const world = this.physics.getWorld();
    for (let i = 0; i < this.props.length; i++) {
      const e = this.props[i]!;
      this.root.remove(e.mesh);
      if (e.body.isValid()) world.removeRigidBody(e.body);
    }
    this.props.length = 0;
    this.scene.remove(this.root);
    for (let i = 0; i < this.sharedGeoms.length; i++) this.sharedGeoms[i]!.dispose();
    for (let i = 0; i < this.sharedMats.length; i++) this.sharedMats[i]!.dispose();
    this.sharedGeoms.length = 0;
    this.sharedMats.length = 0;
  }
}
