import * as THREE from 'three';
import type * as RAPIER from '@dimforge/rapier3d-compat';
import { applyPS1Material } from '../postprocess';
import { SeededRNG, clamp } from '../rng';
import {
  COLLISION_GROUP_DEBRIS,
  type DebrisBurstOptions,
  type DebrisMaterialKind,
} from './rapierTypes';
import type { RapierPhysicsWorld } from './rapierWorld';

const MAX_DYNAMIC_BODIES = 96;
const MIN_LIFETIME_SEC = 7.0;
const MAX_LIFETIME_SEC = 11.0;
const FADE_OUT_SEC = 1.05;
const ABYSS_DESPAWN_Y = -36;
const MAX_TINTED_MAT_CACHE = 24;

// [geom, isBall, hxOrRadius, hy, hz]
type ShapeSpec = readonly [THREE.BufferGeometry, boolean, number, number, number];

interface MaterialPreset {
  mass: number;
  restitution: number;
  friction: number;
  linDamp: number;
  angDamp: number;
  speed: number;
  upBias: number;
  spin: number;
  shapes: readonly ShapeSpec[];
  mats: readonly THREE.MeshStandardMaterial[];
}

interface ActiveDebrisBody {
  body: RAPIER.RigidBody;
  mesh: THREE.Mesh;
  age: number;
  lifetime: number;
  baseScale: number;
  mass: number;
}

/**
 * Rapier 3D dynamic rigid-body debris system for ELDERMIRE: NIGHT OF ASH.
 * Spawns physically simulated PS1 flat-shaded low-poly chunks (wood staves, urn shards,
 * bones, iron armor plates, glowing embers, obsidian fragments) with shared GPU assets.
 */
export class RapierDebrisSystem {
  private readonly physics: RapierPhysicsWorld;
  private readonly scene: THREE.Scene;
  private readonly root = new THREE.Group();
  private readonly rng = new SeededRNG(49157);

  private readonly active: ActiveDebrisBody[] = [];
  private readonly sharedGeoms: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];
  private readonly tintedMats = new Map<number, THREE.MeshStandardMaterial>();
  private readonly presets: Record<DebrisMaterialKind, MaterialPreset>;

  private readonly tmpPos: RAPIER.Vector = { x: 0, y: 0, z: 0 };
  private readonly tmpRot: RAPIER.Rotation = { x: 0, y: 0, z: 0, w: 1 };
  private readonly tmpDir = new THREE.Vector3();
  private disposed = false;

  constructor(physics: RapierPhysicsWorld, scene: THREE.Scene) {
    this.physics = physics;
    this.scene = scene;
    this.root.name = 'rapier_debris_root';
    this.scene.add(this.root);
    this.presets = this.buildPresets();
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

  private buildPresets(): Record<DebrisMaterialKind, MaterialPreset> {
    const box = (w: number, h: number, d: number) => this.regG(new THREE.BoxGeometry(w, h, d));
    const cone = (r: number, h: number, s: number) => this.regG(new THREE.ConeGeometry(r, h, s));
    const cyl = (rt: number, rb: number, h: number, s: number) =>
      this.regG(new THREE.CylinderGeometry(rt, rb, h, s));
    const oct = (r: number) => this.regG(new THREE.OctahedronGeometry(r, 0));
    const dod = (r: number) => this.regG(new THREE.DodecahedronGeometry(r, 0));
    const ico = (r: number) => this.regG(new THREE.IcosahedronGeometry(r, 0));
    const tet = (r: number) => this.regG(new THREE.TetrahedronGeometry(r, 0));

    return {
      wood: {
        mass: 0.65, restitution: 0.34, friction: 0.64, linDamp: 0.22, angDamp: 0.28,
        speed: 6.4, upBias: 4.8, spin: 11,
        shapes: [
          [box(0.46, 0.075, 0.14), false, 0.23, 0.04, 0.07],
          [box(0.42, 0.065, 0.11), false, 0.21, 0.035, 0.055],
          [cone(0.075, 0.34, 4), false, 0.07, 0.16, 0.07],
        ],
        mats: [
          this.mkMat({ color: 0x5c3e26, roughness: 0.9, metalness: 0.05 }),
          this.mkMat({ color: 0x452d1b, roughness: 0.92, metalness: 0.04 }),
        ],
      },
      iron: {
        mass: 2.0, restitution: 0.26, friction: 0.54, linDamp: 0.18, angDamp: 0.24,
        speed: 6.0, upBias: 4.4, spin: 9.5,
        shapes: [
          [box(0.28, 0.055, 0.24), false, 0.14, 0.03, 0.12],
          [oct(0.16), true, 0.15, 0.15, 0.15],
          [cyl(0.075, 0.095, 0.18, 6), false, 0.085, 0.09, 0.085],
        ],
        mats: [
          this.mkMat({ color: 0x3f4650, roughness: 0.44, metalness: 0.78 }),
          this.mkMat({ color: 0x5a3b2e, roughness: 0.58, metalness: 0.62 }),
        ],
      },
      stone: {
        mass: 2.4, restitution: 0.18, friction: 0.8, linDamp: 0.28, angDamp: 0.34,
        speed: 5.5, upBias: 4.2, spin: 8,
        shapes: [
          [dod(0.17), true, 0.16, 0.16, 0.16],
          [oct(0.18), true, 0.16, 0.16, 0.16],
          [box(0.26, 0.15, 0.2), false, 0.13, 0.075, 0.1],
        ],
        mats: [
          this.mkMat({ color: 0x5a605e, roughness: 0.92, metalness: 0.05 }),
          this.mkMat({ color: 0x455147, roughness: 0.9, metalness: 0.04 }),
        ],
      },
      bone: {
        mass: 0.48, restitution: 0.4, friction: 0.56, linDamp: 0.2, angDamp: 0.26,
        speed: 6.8, upBias: 5.1, spin: 12.5,
        shapes: [
          [cyl(0.045, 0.06, 0.4, 5), false, 0.055, 0.2, 0.055],
          [ico(0.14), true, 0.135, 0.135, 0.135],
          [cone(0.065, 0.26, 4), false, 0.06, 0.13, 0.06],
        ],
        mats: [
          this.mkMat({ color: 0xc9bfa9, roughness: 0.78, metalness: 0.04 }),
          this.mkMat({ color: 0x9c927f, roughness: 0.84, metalness: 0.03 }),
        ],
      },
      ceramic: {
        mass: 0.55, restitution: 0.3, friction: 0.62, linDamp: 0.22, angDamp: 0.28,
        speed: 6.6, upBias: 4.9, spin: 12,
        shapes: [
          [box(0.24, 0.045, 0.2), false, 0.12, 0.025, 0.1],
          [cyl(0.13, 0.11, 0.1, 6), false, 0.12, 0.05, 0.12],
          [cone(0.12, 0.18, 3), false, 0.1, 0.09, 0.1],
        ],
        mats: [
          this.mkMat({ color: 0x6f4b39, roughness: 0.72, metalness: 0.08 }),
          this.mkMat({ color: 0x485654, roughness: 0.68, metalness: 0.12 }),
        ],
      },
      ember: {
        mass: 0.32, restitution: 0.46, friction: 0.48, linDamp: 0.18, angDamp: 0.2,
        speed: 7.4, upBias: 5.8, spin: 14,
        shapes: [
          [oct(0.125), true, 0.12, 0.12, 0.12],
          [tet(0.14), true, 0.12, 0.12, 0.12],
        ],
        mats: [
          this.mkMat({ color: 0xff7733, emissive: 0xff3b0a, emissiveIntensity: 1.75, roughness: 0.4, metalness: 0.1 }, 0.7),
          this.mkMat({ color: 0xffb347, emissive: 0xe64815, emissiveIntensity: 1.45, roughness: 0.45, metalness: 0.1 }, 0.7),
        ],
      },
      obsidian: {
        mass: 1.55, restitution: 0.34, friction: 0.5, linDamp: 0.16, angDamp: 0.22,
        speed: 7.2, upBias: 5.4, spin: 11.5,
        shapes: [
          [cone(0.11, 0.36, 4), false, 0.1, 0.17, 0.1],
          [oct(0.17), true, 0.16, 0.16, 0.16],
        ],
        mats: [
          this.mkMat({ color: 0x1c1426, emissive: 0xa424f0, emissiveIntensity: 1.2, roughness: 0.22, metalness: 0.58 }, 0.75),
          this.mkMat({ color: 0x24131c, emissive: 0xd62448, emissiveIntensity: 1.15, roughness: 0.26, metalness: 0.52 }, 0.75),
        ],
      },
    };
  }

  private getTintedEmberMat(colorHex: number): THREE.MeshStandardMaterial {
    const key = colorHex & 0xffffff;
    const cached = this.tintedMats.get(key);
    if (cached) return cached;
    if (this.tintedMats.size >= MAX_TINTED_MAT_CACHE) {
      return this.presets.ember.mats[0]!;
    }
    const mat = new THREE.MeshStandardMaterial({
      color: key,
      emissive: key,
      emissiveIntensity: 1.35,
      roughness: 0.42,
      metalness: 0.18,
      flatShading: true,
    });
    applyPS1Material(mat, 0.75);
    this.tintedMats.set(key, mat);
    return mat;
  }

  private evictOldest(): void {
    const entry = this.active.shift();
    if (!entry) return;
    this.root.remove(entry.mesh);
    if (entry.body.isValid()) {
      this.physics.getWorld().removeRigidBody(entry.body);
    }
  }

  /** Spawns dynamic Rapier rigid-body chunks using full options configuration. */
  spawnDebrisBurst(options: DebrisBurstOptions): void {
    if (this.disposed) return;
    const count = Math.min(Math.max(0, Math.floor(options.count)), 32);
    if (count === 0) return;

    const preset = this.presets[options.kind];
    const RAPIER = this.physics.getRapier();
    const world = this.physics.getWorld();

    const baseSpeed = options.speed ?? preset.speed;
    const spread = options.spread ?? 0.42;
    const upBias = options.upwardBias ?? preset.upBias;
    const scaleMult = clamp(options.scaleMultiplier ?? 1.0, 0.45, 2.2);

    const hasDir = options.impulseDir !== undefined && options.impulseDir.lengthSq() > 1e-6;
    if (hasDir && options.impulseDir) this.tmpDir.copy(options.impulseDir).normalize();

    const overrideMat =
      options.tintHex !== undefined ? this.getTintedEmberMat(options.tintHex) : null;

    for (let i = 0; i < count; i++) {
      while (this.active.length >= MAX_DYNAMIC_BODIES) this.evictOldest();

      const [geom, isBall, hx, hy, hz] = this.rng.pick(preset.shapes);
      const mat = overrideMat ?? this.rng.pick(preset.mats);
      const scale = this.rng.range(0.76, 1.24) * scaleMult;

      const angle = this.rng.range(0, Math.PI * 2);
      const radial = this.rng.range(0.06, spread);
      const sx = options.position.x + Math.cos(angle) * radial;
      const sz = options.position.z + Math.sin(angle) * radial;
      const floorY = this.physics.sampleTerrainHeight(sx, sz);
      const sy = Math.max(options.position.y + this.rng.range(0.08, 0.68), floorY + 0.24);

      let vx = Math.cos(angle) * this.rng.range(0.45, 1.05) * baseSpeed;
      let vz = Math.sin(angle) * this.rng.range(0.45, 1.05) * baseSpeed;
      let vy = upBias * this.rng.range(0.65, 1.32);

      if (hasDir) {
        const push = baseSpeed * this.rng.range(0.55, 1.05);
        vx = vx * 0.55 + this.tmpDir.x * push;
        vz = vz * 0.55 + this.tmpDir.z * push;
        vy += Math.max(0, this.tmpDir.y) * push * 0.45;
      }

      const u1 = this.rng.next();
      const u2 = this.rng.range(0, Math.PI * 2);
      const u3 = this.rng.range(0, Math.PI * 2);
      const s1 = Math.sqrt(1 - u1);
      const s2 = Math.sqrt(u1);
      const rot: RAPIER.Rotation = {
        x: s1 * Math.sin(u2),
        y: s1 * Math.cos(u2),
        z: s2 * Math.sin(u3),
        w: s2 * Math.cos(u3),
      };

      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(sx, sy, sz)
          .setRotation(rot)
          .setLinvel(vx, vy, vz)
          .setAngvel({
            x: this.rng.range(-preset.spin, preset.spin),
            y: this.rng.range(-preset.spin, preset.spin),
            z: this.rng.range(-preset.spin, preset.spin),
          })
          .setLinearDamping(preset.linDamp)
          .setAngularDamping(preset.angDamp)
          .setSoftCcdPrediction(0.14),
      );

      const mass = preset.mass * scale;
      const colDesc = isBall
        ? RAPIER.ColliderDesc.ball(Math.max(0.05, hx * scale))
        : RAPIER.ColliderDesc.cuboid(
            Math.max(0.04, hx * scale),
            Math.max(0.03, hy * scale),
            Math.max(0.04, hz * scale),
          );
      colDesc
        .setMass(mass)
        .setRestitution(preset.restitution)
        .setFriction(preset.friction)
        .setCollisionGroups(COLLISION_GROUP_DEBRIS);
      world.createCollider(colDesc, body);

      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(sx, sy, sz);
      mesh.quaternion.set(rot.x, rot.y, rot.z, rot.w);
      mesh.scale.setScalar(scale);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      this.root.add(mesh);

      this.active.push({
        body,
        mesh,
        age: 0,
        lifetime: this.rng.range(MIN_LIFETIME_SEC, MAX_LIFETIME_SEC),
        baseScale: scale,
        mass,
      });
    }
  }

  /** Spawns smash debris for destructibles, ruins, and Elder Seals. */
  spawnSmashDebris(
    pos: THREE.Vector3,
    kind: DebrisMaterialKind,
    count: number,
    impulseDir?: THREE.Vector3,
    speed?: number,
  ): void {
    this.spawnDebrisBurst({ position: pos, kind, count, impulseDir, speed });
  }

  /** Launches tumbling bone/armor chunks & glowing soul-ember stones on enemy defeat. */
  spawnEnemyShatter(
    pos: THREE.Vector3,
    colorHex: number,
    isBoss: boolean,
    hitDir?: THREE.Vector3,
  ): void {
    if (this.disposed) return;
    const scaleMult = isBoss ? 1.38 : 1.0;
    const speed = isBoss ? 9.4 : 6.8;
    const up = isBoss ? 7.6 : 5.4;

    this.spawnDebrisBurst({
      position: pos, kind: 'bone', count: isBoss ? 7 : 4,
      impulseDir: hitDir, speed, spread: isBoss ? 0.85 : 0.45,
      upwardBias: up, scaleMultiplier: scaleMult,
    });
    this.spawnDebrisBurst({
      position: pos, kind: 'iron', count: isBoss ? 6 : 3,
      impulseDir: hitDir, speed: speed * 0.92, spread: isBoss ? 0.8 : 0.4,
      upwardBias: up * 0.9, scaleMultiplier: scaleMult,
    });
    this.spawnDebrisBurst({
      position: pos, kind: 'ember', count: isBoss ? 6 : 3,
      impulseDir: hitDir, speed: speed * 1.15, spread: isBoss ? 0.95 : 0.5,
      upwardBias: up * 1.15, scaleMultiplier: isBoss ? 1.25 : 0.95, tintHex: colorHex,
    });
    if (isBoss) {
      this.spawnDebrisBurst({
        position: pos, kind: 'obsidian', count: 5,
        impulseDir: hitDir, speed: speed * 1.08, spread: 1.0,
        upwardBias: up * 1.05, scaleMultiplier: 1.3,
      });
    }
  }

  /** Blasts all active debris rigid bodies within `radius` upward and outward. */
  applyExplosionImpulse(center: THREE.Vector3, radius: number, strength: number): void {
    if (this.disposed || radius <= 0.05 || strength <= 0) return;
    const rSq = radius * radius;

    for (let i = 0; i < this.active.length; i++) {
      const e = this.active[i]!;
      if (!e.body.isValid()) continue;

      const p = e.body.translation(this.tmpPos);
      const dx = p.x - center.x;
      const dy = p.y - center.y;
      const dz = p.z - center.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq >= rSq) continue;

      const falloff = 1 - Math.sqrt(distSq) / radius;
      const scale = (0.35 + 0.65 * falloff) * strength * Math.max(0.45, e.mass);
      const horiz = Math.hypot(dx, dz);
      const a = horiz > 1e-4 ? 0 : this.rng.range(0, Math.PI * 2);
      const nx = horiz > 1e-4 ? dx / horiz : Math.cos(a);
      const nz = horiz > 1e-4 ? dz / horiz : Math.sin(a);
      const upBoost = clamp(0.65 + (dy > 0 ? 0.2 : 0.35), 0.5, 1.15);

      e.body.wakeUp();
      e.body.applyImpulse({ x: nx * scale, y: upBoost * scale, z: nz * scale }, true);
      e.body.applyTorqueImpulse(
        {
          x: this.rng.range(-1, 1) * scale * 0.22,
          y: this.rng.range(-1, 1) * scale * 0.22,
          z: this.rng.range(-1, 1) * scale * 0.22,
        },
        true,
      );
    }
  }

  /** Syncs every active Rapier rigid body to its Three.js mesh and retires expired chunks. */
  update(dt: number): void {
    if (this.disposed || this.active.length === 0) return;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    const world = this.physics.getWorld();

    for (let i = this.active.length - 1; i >= 0; i--) {
      const e = this.active[i]!;
      e.age += safeDt;

      if (!e.body.isValid()) {
        this.root.remove(e.mesh);
        this.active.splice(i, 1);
        continue;
      }

      const pos = e.body.translation(this.tmpPos);
      if (e.age >= e.lifetime || pos.y < ABYSS_DESPAWN_Y) {
        this.root.remove(e.mesh);
        world.removeRigidBody(e.body);
        this.active.splice(i, 1);
        continue;
      }

      const rot = e.body.rotation(this.tmpRot);
      e.mesh.position.set(pos.x, pos.y, pos.z);
      e.mesh.quaternion.set(rot.x, rot.y, rot.z, rot.w);

      const rem = e.lifetime - e.age;
      if (rem < FADE_OUT_SEC) {
        const t = clamp(rem / FADE_OUT_SEC, 0, 1);
        e.mesh.scale.setScalar(e.baseScale * t * t);
      }
    }
  }

  getActiveCount(): number {
    return this.active.length;
  }

  clear(): void {
    const world = this.physics.getWorld();
    for (let i = 0; i < this.active.length; i++) {
      const e = this.active[i]!;
      this.root.remove(e.mesh);
      if (e.body.isValid()) world.removeRigidBody(e.body);
    }
    this.active.length = 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.clear();
    this.disposed = true;
    this.scene.remove(this.root);
    for (let i = 0; i < this.sharedGeoms.length; i++) this.sharedGeoms[i]!.dispose();
    for (let i = 0; i < this.sharedMats.length; i++) this.sharedMats[i]!.dispose();
    for (const mat of this.tintedMats.values()) mat.dispose();
    this.sharedGeoms.length = 0;
    this.sharedMats.length = 0;
    this.tintedMats.clear();
  }
}
