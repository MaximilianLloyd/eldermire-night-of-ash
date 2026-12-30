import * as RAPIER from '@dimforge/rapier3d-compat';
import type * as THREE from 'three';
import {
  COLLISION_GROUP_PLAYER,
  COLLISION_GROUP_STATIC,
  type PhysicsCharacterMoveResult,
  type PhysicsDebugStats,
  type StaticColliderEntry,
} from './rapierTypes';

const FIXED_DT = 1 / 60;
const MAX_SUBSTEPS = 3;
const GRAVITY_Y = -22.0;
const HEIGHTFIELD_CELLS = 128;
const CHARACTER_SKIN_OFFSET = 0.06;
const DEFAULT_CHARACTER_MASS = 85.0;
const MAX_STATIC_COLLIDERS = 2400;

let rapierInitPromise: Promise<void> | null = null;

function ensureRapierInitialized(): Promise<void> {
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init().catch((err) => {
      rapierInitPromise = null;
      throw err;
    });
  }
  return rapierInitPromise;
}

/**
 * Core Rapier 3D physics world for ELDERMIRE: NIGHT OF ASH.
 * Hosts a 128x128 terrain heightfield, static world colliders, the Cursed Knight's
 * KinematicCharacterController, and a deterministic 60Hz fixed-timestep accumulator.
 */
export class RapierPhysicsWorld {
  private readonly world: RAPIER.World;
  private readonly sampleHeightFn: (x: number, z: number) => number;
  private readonly worldSize: number;
  private readonly heightfieldCells: number;
  private readonly terrainBody: RAPIER.RigidBody;
  private readonly terrainCollider: RAPIER.Collider;
  private readonly staticEntries: StaticColliderEntry[] = [];

  private playerBody: RAPIER.RigidBody | null = null;
  private playerCollider: RAPIER.Collider | null = null;
  private playerController: RAPIER.KinematicCharacterController | null = null;
  private playerFootOffset = 0;

  private accumulator = 0;
  private lastSubsteps = 0;
  private totalSteps = 0;
  private staticDirty = false;
  private disposed = false;

  // Reusable scratch structs to eliminate per-frame allocations
  private readonly tmpVecA: RAPIER.Vector = { x: 0, y: 0, z: 0 };
  private readonly tmpVecB: RAPIER.Vector = { x: 0, y: 0, z: 0 };
  private readonly tmpMoved: RAPIER.Vector = { x: 0, y: 0, z: 0 };

  private constructor(
    world: RAPIER.World,
    sampleHeight: (x: number, z: number) => number,
    worldSize: number,
    heightfieldCells: number,
    terrainBody: RAPIER.RigidBody,
    terrainCollider: RAPIER.Collider,
  ) {
    this.world = world;
    this.sampleHeightFn = sampleHeight;
    this.worldSize = worldSize;
    this.heightfieldCells = heightfieldCells;
    this.terrainBody = terrainBody;
    this.terrainCollider = terrainCollider;
  }

  /** Initializes Rapier WASM and builds the 128x128 terrain heightfield world. */
  static async create(
    sampleHeight: (x: number, z: number) => number,
    worldSize = 520,
  ): Promise<RapierPhysicsWorld> {
    await ensureRapierInitialized();

    const safeSize = Number.isFinite(worldSize) && worldSize > 1 ? worldSize : 520;
    const world = new RAPIER.World({ x: 0, y: GRAVITY_Y, z: 0 });
    world.timestep = FIXED_DT;

    // Rapier 3D heightfield uses column-major indexing:
    //   heights[col * (nrows + 1) + row]
    // where col spans X in [-half, +half] and row spans Z in [-half, +half].
    const nrows = HEIGHTFIELD_CELLS;
    const ncols = HEIGHTFIELD_CELLS;
    const half = safeSize * 0.5;
    const heights = new Float32Array((nrows + 1) * (ncols + 1));

    for (let col = 0; col <= ncols; col++) {
      const x = -half + (col / ncols) * safeSize;
      const colOffset = col * (nrows + 1);
      for (let row = 0; row <= nrows; row++) {
        const z = -half + (row / nrows) * safeSize;
        const h = sampleHeight(x, z);
        heights[colOffset + row] = Number.isFinite(h) ? h : 0;
      }
    }

    const terrainBody = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0, 0),
    );
    const hfDesc = RAPIER.ColliderDesc.heightfield(nrows, ncols, heights, {
      x: safeSize,
      y: 1.0,
      z: safeSize,
    })
      .setFriction(0.84)
      .setRestitution(0.12)
      .setCollisionGroups(COLLISION_GROUP_STATIC);
    const terrainCollider = world.createCollider(hfDesc, terrainBody);

    // Build initial broadphase BVH so raycasts & character queries hit the heightfield immediately.
    world.step();

    return new RapierPhysicsWorld(
      world,
      sampleHeight,
      safeSize,
      HEIGHTFIELD_CELLS,
      terrainBody,
      terrainCollider,
    );
  }

  /** Registers a fixed vertical cylinder collider (trunks, columns, pillars, statues). */
  registerStaticCylinder(
    x: number,
    y: number,
    z: number,
    halfHeight: number,
    radius: number,
    tag?: string,
  ): StaticColliderEntry | null {
    if (this.disposed || this.staticEntries.length >= MAX_STATIC_COLLIDERS) {
      return null;
    }
    const hh = Math.max(0.05, halfHeight);
    const r = Math.max(0.05, radius);

    const desc = RAPIER.ColliderDesc.cylinder(hh, r)
      .setTranslation(x, y, z)
      .setFriction(0.68)
      .setRestitution(0.14)
      .setCollisionGroups(COLLISION_GROUP_STATIC);
    const collider = this.world.createCollider(desc);

    const entry: StaticColliderEntry = {
      kind: 'cylinder',
      x,
      y,
      z,
      hy: hh,
      hxOrRadius: r,
      handle: collider.handle,
      tag,
    };
    this.staticEntries.push(entry);
    this.staticDirty = true;
    return entry;
  }

  /** Registers a fixed cuboid collider with optional Y-axis yaw rotation in radians. */
  registerStaticBox(
    x: number,
    y: number,
    z: number,
    hx: number,
    hy: number,
    hz: number,
    yawRad = 0,
    tag?: string,
  ): StaticColliderEntry | null {
    if (this.disposed || this.staticEntries.length >= MAX_STATIC_COLLIDERS) {
      return null;
    }
    const safeHx = Math.max(0.05, hx);
    const safeHy = Math.max(0.05, hy);
    const safeHz = Math.max(0.05, hz);

    const desc = RAPIER.ColliderDesc.cuboid(safeHx, safeHy, safeHz)
      .setTranslation(x, y, z)
      .setFriction(0.72)
      .setRestitution(0.12)
      .setCollisionGroups(COLLISION_GROUP_STATIC);

    if (yawRad !== 0) {
      const halfYaw = yawRad * 0.5;
      desc.setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) });
    }

    const collider = this.world.createCollider(desc);
    const entry: StaticColliderEntry = {
      kind: 'box',
      x,
      y,
      z,
      hy: safeHy,
      hxOrRadius: safeHx,
      hz: safeHz,
      yawRad,
      handle: collider.handle,
      tag,
    };
    this.staticEntries.push(entry);
    this.staticDirty = true;
    return entry;
  }

  /** Bulk-registers 2D world colliders (circle/box entries) onto the terrain heightmap. */
  registerWorldColliders(
    colliders: ReadonlyArray<{
      id?: string;
      kind: 'circle' | 'box';
      x: number;
      z: number;
      radius?: number;
      halfW?: number;
      halfD?: number;
      minY?: number;
      maxY?: number;
    }>,
    defaultHalfHeight = 3.2,
  ): number {
    let added = 0;
    for (let i = 0; i < colliders.length; i++) {
      if (this.staticEntries.length >= MAX_STATIC_COLLIDERS) break;
      const c = colliders[i]!;
      const groundY = this.sampleHeightFn(c.x, c.z);
      const minY = c.minY ?? groundY - 0.6;
      const maxY = c.maxY ?? groundY + defaultHalfHeight * 2;
      const hh = Math.max(0.4, (maxY - minY) * 0.5);
      const cy = minY + hh;

      const ok =
        c.kind === 'circle'
          ? this.registerStaticCylinder(c.x, cy, c.z, hh, c.radius ?? 0.5, c.id)
          : this.registerStaticBox(c.x, cy, c.z, c.halfW ?? 0.5, hh, c.halfD ?? 0.5, 0, c.id);
      if (ok) added++;
    }
    return added;
  }

  /**
   * Creates the Cursed Knight's kinematic capsule body and Rapier character controller.
   * `y` represents ground/foot elevation; capsule center is offset upward cleanly.
   */
  initPlayerController(
    x: number,
    y: number,
    z: number,
    radius = 0.48,
    halfHeight = 0.48,
  ): void {
    if (this.disposed) return;

    if (this.playerController) {
      this.world.removeCharacterController(this.playerController);
      this.playerController = null;
    }
    if (this.playerBody) {
      this.world.removeRigidBody(this.playerBody);
      this.playerBody = null;
      this.playerCollider = null;
    }

    const r = Math.max(0.15, radius);
    const hh = Math.max(0.15, halfHeight);
    // Capsule bottom sits at centerY - (hh + r); include 0.06m skin offset so foot y stays flush
    this.playerFootOffset = hh + r + CHARACTER_SKIN_OFFSET;

    this.playerBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
        x,
        y + this.playerFootOffset,
        z,
      ),
    );
    this.playerCollider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(hh, r)
        .setFriction(0.0)
        .setRestitution(0.0)
        .setCollisionGroups(COLLISION_GROUP_PLAYER),
      this.playerBody,
    );

    const ctrl = this.world.createCharacterController(CHARACTER_SKIN_OFFSET);
    ctrl.setUp({ x: 0, y: 1, z: 0 });
    ctrl.enableAutostep(0.65, 0.25, true);
    ctrl.enableSnapToGround(0.45);
    ctrl.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    ctrl.setMinSlopeSlideAngle((55 * Math.PI) / 180);
    ctrl.setSlideEnabled(true);
    ctrl.setApplyImpulsesToDynamicBodies(true);
    ctrl.setCharacterMass(DEFAULT_CHARACTER_MASS);

    this.playerController = ctrl;
    this.world.propagateModifiedBodyPositionsToColliders();
    if (this.staticDirty && this.totalSteps === 0) {
      this.world.step();
      this.staticDirty = false;
    }
  }

  /**
   * Computes collision-free player movement with wall sliding, autostep, ground snap,
   * and impulse transfer to loose dynamic bodies, writing solved foot coords to `outPos`.
   */
  movePlayer(
    currentPos: THREE.Vector3,
    desiredDelta: THREE.Vector3,
    outPos: THREE.Vector3,
  ): PhysicsCharacterMoveResult {
    if (
      this.disposed ||
      !this.playerController ||
      !this.playerBody ||
      !this.playerCollider
    ) {
      outPos.set(
        currentPos.x + desiredDelta.x,
        currentPos.y + desiredDelta.y,
        currentPos.z + desiredDelta.z,
      );
      return {
        dx: desiredDelta.x,
        dy: desiredDelta.y,
        dz: desiredDelta.z,
        grounded: false,
        collisionCount: 0,
        hitDynamic: false,
      };
    }

    const expectedCenterY = currentPos.y + this.playerFootOffset;
    const cur = this.playerBody.translation(this.tmpVecA);
    const driftSq =
      (cur.x - currentPos.x) * (cur.x - currentPos.x) +
      (cur.y - expectedCenterY) * (cur.y - expectedCenterY) +
      (cur.z - currentPos.z) * (cur.z - currentPos.z);

    if (driftSq > 1e-8) {
      this.tmpVecB.x = currentPos.x;
      this.tmpVecB.y = expectedCenterY;
      this.tmpVecB.z = currentPos.z;
      this.playerBody.setTranslation(this.tmpVecB, true);
      this.world.propagateModifiedBodyPositionsToColliders();
    }

    this.tmpVecB.x = desiredDelta.x;
    this.tmpVecB.y = desiredDelta.y;
    this.tmpVecB.z = desiredDelta.z;

    this.playerController.computeColliderMovement(
      this.playerCollider,
      this.tmpVecB,
      undefined,
      COLLISION_GROUP_PLAYER,
    );

    const moved = this.playerController.computedMovement(this.tmpMoved);
    const nx = currentPos.x + moved.x;
    const ny = currentPos.y + moved.y;
    const nz = currentPos.z + moved.z;

    this.tmpVecB.x = nx;
    this.tmpVecB.y = ny + this.playerFootOffset;
    this.tmpVecB.z = nz;
    this.playerBody.setNextKinematicTranslation(this.tmpVecB);

    const collisionCount = this.playerController.numComputedCollisions();
    let hitDynamic = false;
    for (let i = 0; i < collisionCount; i++) {
      const parent = this.playerController.computedCollision(i)?.collider?.parent();
      if (parent && parent.isDynamic()) {
        hitDynamic = true;
        break;
      }
    }

    outPos.set(nx, ny, nz);
    return {
      dx: moved.x,
      dy: moved.y,
      dz: moved.z,
      grounded: this.playerController.computedGrounded(),
      collisionCount,
      hitDynamic,
    };
  }

  /** Immediately repositions the kinematic player capsule (fast travel, respawn, tests). */
  teleportPlayer(x: number, y: number, z: number): void {
    if (this.disposed || !this.playerBody) return;
    this.tmpVecB.x = x;
    this.tmpVecB.y = y + this.playerFootOffset;
    this.tmpVecB.z = z;
    this.playerBody.setTranslation(this.tmpVecB, true);
    this.playerBody.setNextKinematicTranslation(this.tmpVecB);
    this.world.propagateModifiedBodyPositionsToColliders();
  }

  /** Fixed-timestep 60Hz accumulator (max 3 substeps/frame for lag-spike stability). */
  step(dt: number): number {
    if (this.disposed || !Number.isFinite(dt) || dt <= 0) {
      this.lastSubsteps = 0;
      return 0;
    }

    this.accumulator += Math.min(dt, FIXED_DT * MAX_SUBSTEPS);
    let substeps = 0;
    while (this.accumulator + 1e-6 >= FIXED_DT && substeps < MAX_SUBSTEPS) {
      this.world.step();
      this.staticDirty = false;
      this.accumulator = Math.max(0, this.accumulator - FIXED_DT);
      substeps++;
      this.totalSteps++;
    }
    if (substeps === MAX_SUBSTEPS && this.accumulator > FIXED_DT) {
      this.accumulator = FIXED_DT * 0.5;
    }
    this.lastSubsteps = substeps;
    return substeps;
  }

  /** Casts a downward ray against static world geometry and returns hit Y or null. */
  castGroundRay(x: number, startY: number, z: number, maxDist = 60): number | null {
    if (this.disposed) return null;
    const ray = new RAPIER.Ray({ x, y: startY, z }, { x: 0, y: -1, z: 0 });
    const hit = this.world.castRay(ray, maxDist, true, undefined, COLLISION_GROUP_STATIC);
    return hit ? startY - hit.timeOfImpact : null;
  }

  sampleTerrainHeight(x: number, z: number): number {
    return this.sampleHeightFn(x, z);
  }

  getWorldSize(): number {
    return this.worldSize;
  }

  getWorld(): RAPIER.World {
    return this.world;
  }

  getRapier(): typeof RAPIER {
    return RAPIER;
  }

  getTerrainCollider(): RAPIER.Collider {
    return this.terrainCollider;
  }

  getStaticColliders(): readonly StaticColliderEntry[] {
    return this.staticEntries;
  }

  getStats(): PhysicsDebugStats {
    if (this.disposed) {
      return {
        initialized: false,
        rapierVersion: RAPIER.version(),
        worldSize: this.worldSize,
        heightfieldCells: this.heightfieldCells,
        rigidBodyCount: 0,
        activeRigidBodyCount: 0,
        colliderCount: 0,
        staticColliderCount: 0,
        dynamicBodyCount: 0,
        sleepingDynamicCount: 0,
        hasPlayerController: false,
        lastSubsteps: 0,
        totalSteps: this.totalSteps,
        fixedDt: FIXED_DT,
      };
    }

    let rigidBodyCount = 0;
    let activeRigidBodyCount = 0;
    let dynamicBodyCount = 0;
    let sleepingDynamicCount = 0;
    let colliderCount = 0;

    this.world.forEachRigidBody((body) => {
      rigidBodyCount++;
      if (body.isDynamic()) {
        dynamicBodyCount++;
        if (body.isSleeping()) sleepingDynamicCount++;
      }
    });
    this.world.forEachActiveRigidBody(() => {
      activeRigidBodyCount++;
    });
    this.world.forEachCollider(() => {
      colliderCount++;
    });

    return {
      initialized: true,
      rapierVersion: RAPIER.version(),
      worldSize: this.worldSize,
      heightfieldCells: this.heightfieldCells,
      rigidBodyCount,
      activeRigidBodyCount,
      colliderCount,
      staticColliderCount: this.staticEntries.length,
      dynamicBodyCount,
      sleepingDynamicCount,
      hasPlayerController: this.playerController !== null,
      lastSubsteps: this.lastSubsteps,
      totalSteps: this.totalSteps,
      fixedDt: FIXED_DT,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.playerController) {
      this.world.removeCharacterController(this.playerController);
      this.playerController = null;
    }
    this.playerBody = null;
    this.playerCollider = null;
    this.staticEntries.length = 0;
    this.world.free();
  }
}
