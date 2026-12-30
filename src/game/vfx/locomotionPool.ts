import * as THREE from 'three';
import { applyPS1Material } from '../postprocess';
import {
  GLOW_POOL_SIZE,
  MAX_DT,
  RING_POOL_SIZE,
  SOLID_POOL_SIZE,
  TWO_PI,
  randRange,
  type PuffSlot,
  type RingSlot,
} from './locomotionPalettes';

/**
 * Zero-GC fixed-size 180-mesh Three.js pool (112 solid, 40 glow, 28 ring)
 * sharing 2 low-poly geometries for locomotion puffs, spiral motes, and rings.
 */
export class LocomotionVfxPool {
  private readonly scene: THREE.Scene;
  private readonly root: THREE.Group;

  // Exactly 2 shared low-poly geometries for the entire 180-mesh pool
  private readonly dodecaGeo: THREE.DodecahedronGeometry;
  private readonly ringGeo: THREE.RingGeometry;

  private readonly solidPool: PuffSlot[];
  private readonly glowPool: PuffSlot[];
  private readonly ringPool: RingSlot[];

  private solidCursor = 0;
  private glowCursor = 0;
  private ringCursor = 0;
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'locomotion-vfx-root';
    this.scene.add(this.root);

    this.dodecaGeo = new THREE.DodecahedronGeometry(1, 0);
    this.ringGeo = new THREE.RingGeometry(0.65, 1.0, 8);
    this.ringGeo.rotateX(-Math.PI / 2);

    this.solidPool = new Array<PuffSlot>(SOLID_POOL_SIZE);
    for (let i = 0; i < SOLID_POOL_SIZE; i++) {
      const material = new THREE.MeshLambertMaterial({
        color: 0xffffff,
        emissive: 0x000000,
        emissiveIntensity: 0.34,
        transparent: true,
        opacity: 1,
        depthWrite: false,
        flatShading: true,
      });
      applyPS1Material(material, 0.85);

      const mesh = new THREE.Mesh(this.dodecaGeo, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = 1;
      this.root.add(mesh);

      this.solidPool[i] = this.createEmptyPuffSlot(mesh, material, true);
    }

    this.glowPool = new Array<PuffSlot>(GLOW_POOL_SIZE);
    for (let i = 0; i < GLOW_POOL_SIZE; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      applyPS1Material(material, 0.85);

      const mesh = new THREE.Mesh(this.dodecaGeo, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = 2;
      this.root.add(mesh);

      this.glowPool[i] = this.createEmptyPuffSlot(mesh, material, false);
    }

    this.ringPool = new Array<RingSlot>(RING_POOL_SIZE);
    for (let i = 0; i < RING_POOL_SIZE; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 1,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      applyPS1Material(material, 0.72);

      const mesh = new THREE.Mesh(this.ringGeo, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = 2;
      this.root.add(mesh);

      this.ringPool[i] = {
        mesh,
        material,
        active: false,
        age: 0,
        maxAge: 0.3,
        x: 0,
        y: 0,
        z: 0,
        startRadius: 0.15,
        endRadius: 0.8,
        expandEasePow: 2.2,
        baseOpacity: 0.65,
        fadePow: 1.5,
        yaw: 0,
        spinY: 0,
        riseSpeed: 0,
        scaleZBias: 1,
      };
    }
  }

  public isDisposed(): boolean {
    return this.disposed;
  }

  /**
   * Advances every active pooled particle and ring with zero allocations.
   */
  public update(dt: number): void {
    if (this.disposed || !Number.isFinite(dt) || dt <= 0) return;
    const step = dt > MAX_DT ? MAX_DT : dt;

    this.updatePuffPool(this.solidPool, step);
    this.updatePuffPool(this.glowPool, step);
    this.updateRingPool(step);
  }

  /**
   * Releases shared geometries, pre-allocated materials, and detaches from scene.
   */
  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (let i = 0; i < this.solidPool.length; i++) {
      this.solidPool[i].active = false;
      this.solidPool[i].mesh.visible = false;
      this.solidPool[i].material.dispose();
    }

    for (let i = 0; i < this.glowPool.length; i++) {
      this.glowPool[i].active = false;
      this.glowPool[i].mesh.visible = false;
      this.glowPool[i].material.dispose();
    }

    for (let i = 0; i < this.ringPool.length; i++) {
      this.ringPool[i].active = false;
      this.ringPool[i].mesh.visible = false;
      this.ringPool[i].material.dispose();
    }

    this.root.clear();
    this.scene.remove(this.root);
    this.dodecaGeo.dispose();
    this.ringGeo.dispose();
  }

  public emitLinearPuff(
    useGlow: boolean,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    gravity: number,
    drag: number,
    groundY: number,
    bounce: number,
    colorHex: number,
    emissiveIntensity: number,
    scaleX: number,
    scaleY: number,
    scaleZ: number,
    endScaleMult: number,
    popInFrac: number,
    baseOpacity: number,
    fadePow: number,
    maxAge: number,
    spinMag: number,
  ): void {
    const slot = this.acquirePuffSlot(useGlow);
    slot.active = true;
    slot.age = 0;
    slot.maxAge = maxAge > 0.04 ? maxAge : 0.04;
    slot.spiralMode = false;

    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.gravity = gravity;
    slot.drag = drag;
    slot.groundY = groundY;
    slot.bounce = bounce;

    slot.scaleX = scaleX;
    slot.scaleY = scaleY;
    slot.scaleZ = scaleZ;
    slot.endScaleMult = endScaleMult;
    slot.popInFrac = popInFrac;
    slot.baseOpacity = baseOpacity;
    slot.fadePow = fadePow;

    slot.spinX = randRange(-spinMag, spinMag);
    slot.spinY = randRange(-spinMag, spinMag);
    slot.spinZ = randRange(-spinMag, spinMag);

    slot.material.color.setHex(colorHex);
    if (slot.isLambert) {
      const lambert = slot.material as THREE.MeshLambertMaterial;
      lambert.emissive.setHex(colorHex);
      lambert.emissiveIntensity = emissiveIntensity;
    }
    slot.material.opacity = baseOpacity;

    const initScale = popInFrac > 0 ? 0.22 : 1;
    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.set(
      randRange(0, TWO_PI),
      randRange(0, TWO_PI),
      randRange(0, TWO_PI),
    );
    slot.mesh.scale.set(scaleX * initScale, scaleY * initScale, scaleZ * initScale);
    slot.mesh.visible = true;
  }

  public emitSpiralMote(
    useGlow: boolean,
    originX: number,
    originY: number,
    originZ: number,
    spiralAngle: number,
    spiralAngularVel: number,
    spiralRadiusStart: number,
    spiralRadiusEnd: number,
    spiralRiseSpeed: number,
    colorHex: number,
    emissiveIntensity: number,
    scaleX: number,
    scaleY: number,
    scaleZ: number,
    endScaleMult: number,
    popInFrac: number,
    baseOpacity: number,
    fadePow: number,
    maxAge: number,
    spinMag: number,
    spiralPulseFreq: number,
  ): void {
    const slot = this.acquirePuffSlot(useGlow);
    slot.active = true;
    slot.age = 0;
    slot.maxAge = maxAge > 0.05 ? maxAge : 0.05;
    slot.spiralMode = true;

    slot.originX = originX;
    slot.originY = originY;
    slot.originZ = originZ;
    slot.spiralAngle = spiralAngle;
    slot.spiralAngularVel = spiralAngularVel;
    slot.spiralRadiusStart = spiralRadiusStart;
    slot.spiralRadiusEnd = spiralRadiusEnd;
    slot.spiralRiseSpeed = spiralRiseSpeed;
    slot.spiralPulseFreq = spiralPulseFreq;

    slot.x = originX + Math.cos(spiralAngle) * spiralRadiusStart;
    slot.y = originY;
    slot.z = originZ + Math.sin(spiralAngle) * spiralRadiusStart;

    slot.scaleX = scaleX;
    slot.scaleY = scaleY;
    slot.scaleZ = scaleZ;
    slot.endScaleMult = endScaleMult;
    slot.popInFrac = popInFrac;
    slot.baseOpacity = baseOpacity;
    slot.fadePow = fadePow;

    slot.spinX = randRange(-spinMag, spinMag);
    slot.spinY = randRange(-spinMag, spinMag);
    slot.spinZ = randRange(-spinMag, spinMag);

    slot.material.color.setHex(colorHex);
    if (slot.isLambert) {
      const lambert = slot.material as THREE.MeshLambertMaterial;
      lambert.emissive.setHex(colorHex);
      lambert.emissiveIntensity = emissiveIntensity;
    }
    slot.material.opacity = baseOpacity;

    const initScale = popInFrac > 0 ? 0.2 : 1;
    slot.mesh.position.set(slot.x, slot.y, slot.z);
    slot.mesh.rotation.set(
      randRange(0, TWO_PI),
      randRange(0, TWO_PI),
      randRange(0, TWO_PI),
    );
    slot.mesh.scale.set(scaleX * initScale, scaleY * initScale, scaleZ * initScale);
    slot.mesh.visible = true;
  }

  public emitRing(
    x: number,
    y: number,
    z: number,
    startRadius: number,
    endRadius: number,
    expandEasePow: number,
    colorHex: number,
    additive: boolean,
    baseOpacity: number,
    fadePow: number,
    yaw: number,
    spinY: number,
    riseSpeed: number,
    scaleZBias: number,
    maxAge: number,
  ): void {
    const slot = this.acquireRingSlot();
    slot.active = true;
    slot.age = 0;
    slot.maxAge = maxAge > 0.05 ? maxAge : 0.05;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.startRadius = startRadius;
    slot.endRadius = endRadius;
    slot.expandEasePow = expandEasePow;
    slot.baseOpacity = baseOpacity;
    slot.fadePow = fadePow;
    slot.yaw = yaw;
    slot.spinY = spinY;
    slot.riseSpeed = riseSpeed;
    slot.scaleZBias = scaleZBias;

    slot.material.color.setHex(colorHex);
    slot.material.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    slot.material.opacity = baseOpacity;

    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.set(0, yaw, 0);
    slot.mesh.scale.set(startRadius, 1, startRadius * scaleZBias);
    slot.mesh.visible = true;
  }

  private createEmptyPuffSlot(
    mesh: THREE.Mesh,
    material: THREE.MeshLambertMaterial | THREE.MeshBasicMaterial,
    isLambert: boolean,
  ): PuffSlot {
    return {
      mesh,
      material,
      isLambert,
      active: false,
      age: 0,
      maxAge: 0.3,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      gravity: 0,
      drag: 0,
      groundY: -1e6,
      bounce: 0,
      scaleX: 0.06,
      scaleY: 0.06,
      scaleZ: 0.06,
      endScaleMult: 1,
      popInFrac: 0.1,
      baseOpacity: 1,
      fadePow: 1.5,
      spinX: 0,
      spinY: 0,
      spinZ: 0,
      spiralMode: false,
      originX: 0,
      originY: 0,
      originZ: 0,
      spiralAngle: 0,
      spiralAngularVel: 0,
      spiralRadiusStart: 0.5,
      spiralRadiusEnd: 0.5,
      spiralRiseSpeed: 1,
      spiralPulseFreq: 0,
    };
  }

  private acquirePuffSlot(useGlow: boolean): PuffSlot {
    const pool = useGlow ? this.glowPool : this.solidPool;
    const len = pool.length;
    let cursor = useGlow ? this.glowCursor : this.solidCursor;

    // Fast path: find next inactive slot starting from round-robin cursor
    for (let n = 0; n < len; n++) {
      const idx = (cursor + n) % len;
      const slot = pool[idx];
      if (!slot.active) {
        if (useGlow) {
          this.glowCursor = (idx + 1) % len;
        } else {
          this.solidCursor = (idx + 1) % len;
        }
        return slot;
      }
    }

    // Pool saturated: recycle the slot closest to finishing so new bursts stay crisp
    let oldestIdx = cursor;
    let bestProgress = -1;
    for (let i = 0; i < len; i++) {
      const slot = pool[i];
      const prog = slot.age / slot.maxAge;
      if (prog > bestProgress) {
        bestProgress = prog;
        oldestIdx = i;
      }
    }

    if (useGlow) {
      this.glowCursor = (oldestIdx + 1) % len;
    } else {
      this.solidCursor = (oldestIdx + 1) % len;
    }
    return pool[oldestIdx];
  }

  private acquireRingSlot(): RingSlot {
    const pool = this.ringPool;
    const len = pool.length;
    const cursor = this.ringCursor;

    for (let n = 0; n < len; n++) {
      const idx = (cursor + n) % len;
      const slot = pool[idx];
      if (!slot.active) {
        this.ringCursor = (idx + 1) % len;
        return slot;
      }
    }

    let oldestIdx = cursor;
    let bestProgress = -1;
    for (let i = 0; i < len; i++) {
      const slot = pool[i];
      const prog = slot.age / slot.maxAge;
      if (prog > bestProgress) {
        bestProgress = prog;
        oldestIdx = i;
      }
    }

    this.ringCursor = (oldestIdx + 1) % len;
    return pool[oldestIdx];
  }

  private updatePuffPool(pool: readonly PuffSlot[], dt: number): void {
    const len = pool.length;
    for (let i = 0; i < len; i++) {
      const slot = pool[i];
      if (!slot.active) continue;

      slot.age += dt;
      if (slot.age >= slot.maxAge) {
        slot.active = false;
        slot.mesh.visible = false;
        continue;
      }

      const t = slot.age / slot.maxAge;
      const invT = 1 - t;

      if (slot.spiralMode) {
        slot.spiralAngle += slot.spiralAngularVel * dt;
        const radius =
          slot.spiralRadiusStart + (slot.spiralRadiusEnd - slot.spiralRadiusStart) * t;
        const rise = slot.spiralRiseSpeed * slot.age;
        slot.x = slot.originX + Math.cos(slot.spiralAngle) * radius;
        slot.y = slot.originY + rise;
        slot.z = slot.originZ + Math.sin(slot.spiralAngle) * radius;
      } else {
        if (slot.drag > 0) {
          const damp = Math.exp(-slot.drag * dt);
          slot.vx *= damp;
          slot.vz *= damp;
          if (slot.gravity <= 0) {
            slot.vy *= damp;
          }
        }
        slot.vy -= slot.gravity * dt;
        slot.x += slot.vx * dt;
        slot.y += slot.vy * dt;
        slot.z += slot.vz * dt;

        // Crisp ground bounce for low-poly pebbles and heavy splash droplets
        if (slot.bounce > 0 && slot.y < slot.groundY && slot.vy < 0) {
          slot.y = slot.groundY;
          slot.vy = -slot.vy * slot.bounce;
          slot.vx *= 0.68;
          slot.vz *= 0.68;
          slot.spinX *= 0.65;
          slot.spinY *= 0.65;
          slot.spinZ *= 0.65;
        }
      }

      slot.mesh.position.set(slot.x, slot.y, slot.z);
      slot.mesh.rotation.x += slot.spinX * dt;
      slot.mesh.rotation.y += slot.spinY * dt;
      slot.mesh.rotation.z += slot.spinZ * dt;

      // Megabonk-style punchy pop-in overshoot -> smooth billow or taper
      let scaleFactor: number;
      if (slot.popInFrac > 0 && t < slot.popInFrac) {
        const p = t / slot.popInFrac;
        scaleFactor = 0.2 + 0.94 * p; // pops up to 1.14x
      } else {
        const decayT =
          slot.popInFrac > 0 ? (t - slot.popInFrac) / (1 - slot.popInFrac) : t;
        const baseEnvelope = 1.14 + (slot.endScaleMult - 1.14) * decayT;
        scaleFactor = baseEnvelope;
      }

      if (slot.spiralMode && slot.spiralPulseFreq > 0) {
        scaleFactor *= 1 + 0.16 * Math.sin(slot.age * slot.spiralPulseFreq);
      }

      slot.mesh.scale.set(
        slot.scaleX * scaleFactor,
        slot.scaleY * scaleFactor,
        slot.scaleZ * scaleFactor,
      );
      slot.material.opacity = slot.baseOpacity * Math.pow(invT, slot.fadePow);
    }
  }

  private updateRingPool(dt: number): void {
    const pool = this.ringPool;
    const len = pool.length;
    for (let i = 0; i < len; i++) {
      const slot = pool[i];
      if (!slot.active) continue;

      slot.age += dt;
      if (slot.age >= slot.maxAge) {
        slot.active = false;
        slot.mesh.visible = false;
        continue;
      }

      const t = slot.age / slot.maxAge;
      const invT = 1 - t;
      const eased = 1 - Math.pow(invT, slot.expandEasePow);
      const radius = slot.startRadius + (slot.endRadius - slot.startRadius) * eased;

      if (slot.riseSpeed !== 0) {
        slot.y += slot.riseSpeed * dt;
        slot.mesh.position.y = slot.y;
      }

      if (slot.spinY !== 0) {
        slot.yaw += slot.spinY * dt;
        slot.mesh.rotation.y = slot.yaw;
      }

      slot.mesh.scale.set(radius, 1, radius * slot.scaleZBias);
      slot.material.opacity = slot.baseOpacity * Math.pow(invT, slot.fadePow);
    }
  }
}
