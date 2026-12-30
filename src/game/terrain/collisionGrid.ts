import { clamp } from '../rng';
import { getRavineFrame } from './heightMath';
import {
  BRIDGE_HALF_WIDTH,
  BRIDGE_Z_NORTH,
  BRIDGE_Z_SOUTH,
  CELL_SIZE,
  PLAYABLE_BOUND,
  RAVINE_BLOCK_HALF_WIDTH,
  type CollisionResult,
  type IndexedCollider,
  type WorldCollider,
} from './types';

/**
 * 16-unit spatial hash grid & static collider registry for O(1) wall-sliding queries
 * and clean 1-to-1 synchronization with RapierPhysicsWorld.registerWorldColliders().
 */
export class TerrainCollisionGrid {
  private readonly spatialGrid = new Map<number, IndexedCollider[]>();
  private readonly staticColliders: WorldCollider[] = [];
  private queryStamp = 0;

  private cellKey(cx: number, cz: number): number {
    return (cx + 2048) * 4096 + (cz + 2048);
  }

  /** Indexes a circle or AABB collider into the 16-unit spatial hash grid and flat registry. */
  addCollider(c: WorldCollider): void {
    this.staticColliders.push(c);

    let halfX: number;
    let halfZ: number;
    if (c.kind === 'circle') {
      const r = c.radius ?? 0.5;
      halfX = r;
      halfZ = r;
    } else {
      halfX = c.halfW ?? 0.5;
      halfZ = c.halfD ?? 0.5;
    }

    const minCX = Math.floor((c.x - halfX) / CELL_SIZE);
    const maxCX = Math.floor((c.x + halfX) / CELL_SIZE);
    const minCZ = Math.floor((c.z - halfZ) / CELL_SIZE);
    const maxCZ = Math.floor((c.z + halfZ) / CELL_SIZE);

    const entry: IndexedCollider = { collider: c, stamp: 0 };

    for (let cx = minCX; cx <= maxCX; cx++) {
      for (let cz = minCZ; cz <= maxCZ; cz++) {
        const key = this.cellKey(cx, cz);
        let bucket = this.spatialGrid.get(key);
        if (!bucket) {
          bucket = [];
          this.spatialGrid.set(key, bucket);
        }
        bucket.push(entry);
      }
    }
  }

  /** Returns all registered static world colliders (readonly, deduplicated in insertion order). */
  getStaticColliders(): readonly WorldCollider[] {
    return this.staticColliders;
  }

  /**
   * Resolves circle-vs-circle and circle-vs-AABB collisions with smooth wall sliding,
   * enforces the outer cliff boundary [-236, 236], and prevents falling into the
   * Obsidian Citadel ravine except safely across the Bridge of Cinders.
   */
  resolveCollision(
    x: number,
    z: number,
    radius: number,
    getHeight: (px: number, pz: number) => number,
  ): CollisionResult {
    let px = x;
    let pz = z;
    let collided = false;
    const safeRadius = Math.max(0.05, radius);

    // 3 relaxation passes resolve tight wall corners and tree clusters smoothly without jitter
    for (let iter = 0; iter < 3; iter++) {
      const stamp = ++this.queryStamp;

      const minCX = Math.floor((px - safeRadius) / CELL_SIZE);
      const maxCX = Math.floor((px + safeRadius) / CELL_SIZE);
      const minCZ = Math.floor((pz - safeRadius) / CELL_SIZE);
      const maxCZ = Math.floor((pz + safeRadius) / CELL_SIZE);

      let entityY: number | null = null;

      for (let cx = minCX; cx <= maxCX; cx++) {
        for (let cz = minCZ; cz <= maxCZ; cz++) {
          const bucket = this.spatialGrid.get(this.cellKey(cx, cz));
          if (!bucket) continue;

          for (let i = 0; i < bucket.length; i++) {
            const item = bucket[i]!;
            if (item.stamp === stamp) continue;
            item.stamp = stamp;

            const c = item.collider;

            // Optional vertical span check (e.g. archways/overpasses)
            if (c.minY !== undefined || c.maxY !== undefined) {
              if (entityY === null) {
                entityY = getHeight(px, pz);
              }
              if (c.maxY !== undefined && entityY > c.maxY) continue;
              if (c.minY !== undefined && entityY + 2.0 < c.minY) continue;
            }

            if (c.kind === 'circle') {
              const cr = c.radius ?? 0.5;
              const minDist = safeRadius + cr;
              const dx = px - c.x;
              const dz = pz - c.z;
              const distSq = dx * dx + dz * dz;
              if (distSq < minDist * minDist) {
                if (distSq > 1e-8) {
                  const dist = Math.sqrt(distSq);
                  const push = minDist - dist;
                  px += (dx / dist) * push;
                  pz += (dz / dist) * push;
                } else {
                  px += minDist;
                }
                collided = true;
              }
            } else {
              const hw = c.halfW ?? 0.5;
              const hd = c.halfD ?? 0.5;
              const minX = c.x - hw;
              const maxX = c.x + hw;
              const minZ = c.z - hd;
              const maxZ = c.z + hd;

              const closestX = clamp(px, minX, maxX);
              const closestZ = clamp(pz, minZ, maxZ);
              const dx = px - closestX;
              const dz = pz - closestZ;
              const distSq = dx * dx + dz * dz;

              if (distSq > 1e-8 && distSq < safeRadius * safeRadius) {
                const dist = Math.sqrt(distSq);
                const push = safeRadius - dist;
                px += (dx / dist) * push;
                pz += (dz / dist) * push;
                collided = true;
              } else if (distSq <= 1e-8) {
                const penLeft = px - minX + safeRadius;
                const penRight = maxX - px + safeRadius;
                const penNorth = pz - minZ + safeRadius;
                const penSouth = maxZ - pz + safeRadius;

                const minPen = Math.min(penLeft, penRight, penNorth, penSouth);
                if (minPen === penLeft) {
                  px = minX - safeRadius;
                } else if (minPen === penRight) {
                  px = maxX + safeRadius;
                } else if (minPen === penNorth) {
                  pz = minZ - safeRadius;
                } else {
                  pz = maxZ + safeRadius;
                }
                collided = true;
              }
            }
          }
        }
      }

      // Guard the Obsidian Citadel Ravine & Bridge of Cinders parapets
      if (Math.abs(px) < 86 && pz < -136) {
        const { perpDist, nx, nz, fadeX } = getRavineFrame(px, pz);
        const blockDist = RAVINE_BLOCK_HALF_WIDTH + safeRadius;

        if (fadeX > 0.15 && Math.abs(perpDist) < blockDist) {
          if (Math.abs(px) <= 6.8 && pz >= BRIDGE_Z_NORTH - 0.5 && pz <= BRIDGE_Z_SOUTH + 0.5) {
            const maxBridgeX = Math.max(1.2, BRIDGE_HALF_WIDTH - safeRadius);
            if (px > maxBridgeX) {
              px = maxBridgeX;
              collided = true;
            } else if (px < -maxBridgeX) {
              px = -maxBridgeX;
              collided = true;
            }
          } else {
            const sign = perpDist >= 0 ? 1 : -1;
            const push = sign * blockDist - perpDist;
            px += nx * push;
            pz += nz * push;
            collided = true;
          }
        }
      }

      // Enforce outer playable valley boundary [-236, 236]
      if (px < -PLAYABLE_BOUND) {
        px = -PLAYABLE_BOUND;
        collided = true;
      } else if (px > PLAYABLE_BOUND) {
        px = PLAYABLE_BOUND;
        collided = true;
      }
      if (pz < -PLAYABLE_BOUND) {
        pz = -PLAYABLE_BOUND;
        collided = true;
      } else if (pz > PLAYABLE_BOUND) {
        pz = PLAYABLE_BOUND;
        collided = true;
      }
    }

    return { x: px, z: pz, collided };
  }
}
