import * as THREE from 'three';
import { WORLD_SIZE } from '../config';
import type { TerrainSystem } from '../terrain';
import {
  RapierDebrisSystem,
  RapierInteractiveProps,
  RapierPhysicsWorld,
  type DebrisMaterialKind,
  type PhysicsDebugStats,
} from '../physics';
import type { DestructibleKind } from '../world/destructibles';

const DESTRUCTIBLE_TO_DEBRIS: Record<DestructibleKind, DebrisMaterialKind> = {
  crate: 'wood',
  barrel: 'wood',
  urn: 'ceramic',
  bones: 'bone',
};

export interface PhysicsBridgeDebugInfo {
  initialized: boolean;
  stats: PhysicsDebugStats | null;
  debrisActive: number;
  propsTotal: number;
  propsAwake: number;
}

/**
 * Connects Eldermire's Three.js world and gameplay loop to the live
 * `@dimforge/rapier3d-compat` rigid-body & heightfield physics simulation.
 */
export class EnginePhysicsBridge {
  private physics: RapierPhysicsWorld | null = null;
  private debris: RapierDebrisSystem | null = null;
  private props: RapierInteractiveProps | null = null;
  private ready = false;
  private initializing: Promise<void> | null = null;

  private readonly tmpDelta = new THREE.Vector3();
  private readonly tmpSolved = new THREE.Vector3();
  private readonly tmpPrevPos = new THREE.Vector3();

  public isReady(): boolean {
    return this.ready;
  }

  public init(
    scene: THREE.Scene,
    terrain: TerrainSystem,
    initialPlayerPos: THREE.Vector3
  ): Promise<void> {
    if (this.ready) return Promise.resolve();
    if (this.initializing) return this.initializing;

    this.initializing = (async () => {
      try {
        const physics = await RapierPhysicsWorld.create(
          (x, z) => terrain.getHeight(x, z),
          WORLD_SIZE
        );

        // Sync static world cylinders/boxes from TerrainSystem so dynamic bodies & knight collide cleanly
        const colliders = terrain.getStaticColliders();
        physics.registerWorldColliders(colliders, 3.6);

        // Initialize the Rapier Kinematic Character Controller for the Cursed Knight
        physics.initPlayerController(
          initialPlayerPos.x,
          initialPlayerPos.y,
          initialPlayerPos.z,
          0.48,
          0.48
        );

        const debris = new RapierDebrisSystem(physics, scene);
        const props = new RapierInteractiveProps(physics, scene, (x, z) =>
          terrain.getHeight(x, z)
        );

        this.physics = physics;
        this.debris = debris;
        this.props = props;
        this.tmpPrevPos.copy(initialPlayerPos);
        this.ready = true;
      } catch (err) {
        console.warn('[ELDERMIRE] Rapier3D physics init failed (continuing with fallback):', err);
      }
    })();

    return this.initializing;
  }

  /**
   * Drives the Rapier Kinematic Character Controller from the knight's previous
   * position toward the newly stepped position so Rapier enforces static colliders
   * and imparts live impulses onto dynamic world kegs, skulls, and boulders.
   */
  public syncPlayerMovement(
    prevPos: THREE.Vector3,
    targetPos: THREE.Vector3,
    airOffsetY: number
  ): void {
    if (!this.physics) return;
    this.tmpDelta.set(
      targetPos.x - prevPos.x,
      targetPos.y - prevPos.y,
      targetPos.z - prevPos.z
    );
    const moveSq =
      this.tmpDelta.x * this.tmpDelta.x + this.tmpDelta.z * this.tmpDelta.z;
    if (moveSq > 25) {
      // Large teleport / fast travel
      this.physics.teleportPlayer(targetPos.x, targetPos.y + airOffsetY, targetPos.z);
      this.tmpPrevPos.copy(targetPos);
      return;
    }

    this.physics.movePlayer(prevPos, this.tmpDelta, this.tmpSolved);
    // Keep exact terrain grounding & jump arc while applying Rapier's horizontal slide solution
    if (Number.isFinite(this.tmpSolved.x) && Number.isFinite(this.tmpSolved.z)) {
      targetPos.x = this.tmpSolved.x;
      targetPos.z = this.tmpSolved.z;
    }
    this.tmpPrevPos.copy(targetPos);
  }

  public teleportPlayer(x: number, y: number, z: number): void {
    if (!this.physics) return;
    this.physics.teleportPlayer(x, y, z);
    this.tmpPrevPos.set(x, y, z);
  }

  public step(dt: number): void {
    if (!this.physics) return;
    this.physics.step(dt);
    this.debris?.update(dt);
    this.props?.update(dt);
  }

  public onDestructibleSmash(
    pos: THREE.Vector3,
    kind: DestructibleKind,
    impulseDir?: THREE.Vector3
  ): void {
    if (!this.debris) return;
    const mat = DESTRUCTIBLE_TO_DEBRIS[kind] ?? 'wood';
    this.debris.spawnSmashDebris(pos, mat, kind === 'bones' ? 7 : 6, impulseDir, 6.2);
    if (kind === 'urn') {
      this.debris.spawnSmashDebris(pos, 'ember', 3, impulseDir, 7.2);
    }
  }

  public onEnemyKilled(
    pos: THREE.Vector3,
    colorHex: number,
    isBoss: boolean,
    hitDir?: THREE.Vector3
  ): void {
    this.debris?.spawnEnemyShatter(pos, colorHex, isBoss, hitDir);
  }

  public onSealShattered(pos: THREE.Vector3): void {
    if (!this.debris) return;
    this.debris.spawnSmashDebris(pos, 'obsidian', 12, undefined, 9.5);
    this.debris.spawnSmashDebris(pos, 'ember', 6, undefined, 8.2);
    this.applyExplosion(pos, 10, 14);
  }

  public onMeleeSwing(
    origin: THREE.Vector3,
    forward: THREE.Vector3,
    reach: number,
    heavy: boolean
  ): void {
    this.props?.applyMeleeSweep(origin, forward, reach + 0.85, heavy ? 11.5 : 7.0);
  }

  public applyExplosion(center: THREE.Vector3, radius: number, strength: number): void {
    this.debris?.applyExplosionImpulse(center, radius, strength);
    this.props?.applyExplosion(center, radius, strength);
  }

  public clearDebris(): void {
    this.debris?.clear();
  }

  public getDebugInfo(): PhysicsBridgeDebugInfo {
    return {
      initialized: this.ready,
      stats: this.physics ? this.physics.getStats() : null,
      debrisActive: this.debris ? this.debris.getActiveCount() : 0,
      propsTotal: this.props ? this.props.getPropCount() : 0,
      propsAwake: this.props ? this.props.getAwakeCount() : 0,
    };
  }

  public dispose(): void {
    this.props?.dispose();
    this.debris?.dispose();
    this.physics?.dispose();
    this.props = null;
    this.debris = null;
    this.physics = null;
    this.ready = false;
  }
}
