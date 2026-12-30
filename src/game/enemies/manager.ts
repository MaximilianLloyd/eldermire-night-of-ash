import * as THREE from 'three';
import type { EnemyArchetypeId, EnemyHudInfo } from '../types';
import { SeededRNG, clamp } from '../rng';
import type { TerrainSystem } from '../terrain';
import type { TextureLibrary } from '../textures';
import {
  ACTIVE_AI_DIST_SQ,
  VISIBLE_CULL_DIST_SQ,
  type DamageElement,
  type EnemyHitResult,
  type EnemyInstance,
  type EnemyRuntimeContext,
  type EnemyUpdateCallbacks,
  type ExtendedAttackSwing,
  type PlayerAttackHitResult,
} from './types';
import { updateActiveEnemy } from './aiState';
import { updateDyingState } from './animate';
import {
  applyAreaDamage,
  checkPlayerAttackHits,
  flushPendingEvents,
  getSovereignDamageResist,
  staggerEnemyFromParry,
} from './combatHits';
import {
  respawnRegularEnemies,
  spawnAmbushPack,
  spawnWorldEnemies,
  syncSovereignWardVisuals,
} from './spawning';

// ============================================================================
// EnemyManager Facade Class
// ============================================================================

export class EnemyManager {
  private readonly ctx: EnemyRuntimeContext;

  constructor(
    scene: THREE.Scene,
    terrain: TerrainSystem,
    textures: TextureLibrary,
  ) {
    this.ctx = {
      scene,
      terrain,
      textures,
      enemies: [],
      enemyById: new Map<string, EnemyInstance>(),
      defeatedBossIds: new Set<string>(),
      brokenSealsCount: 0,
      pendingDeaths: [],
      pendingShockwaves: [],
      pendingTelegraphs: [],
      pendingBossRoar: false,
      combatRng: new SeededRNG(918273),
      spawnSeedCounter: 0,
      tmpVecA: new THREE.Vector3(),
      tmpVecB: new THREE.Vector3(),
    };
  }

  // --------------------------------------------------------------------------
  // World Spawning, Respawning & Dynamic Night Ambush Packs
  // --------------------------------------------------------------------------

  public spawnWorldEnemies(defeatedBosses: Set<string>): void {
    spawnWorldEnemies(this.ctx, defeatedBosses);
  }

  public respawnRegularEnemies(): void {
    respawnRegularEnemies(this.ctx);
  }

  public spawnAmbushPack(
    center: THREE.Vector3 | { x: number; y?: number; z: number },
    count: number,
    archetypes?: EnemyArchetypeId[],
    radius?: number,
  ): string[] {
    return spawnAmbushPack(this.ctx, center, count, archetypes, radius);
  }

  public setBrokenSealsCount(count: number): void {
    this.ctx.brokenSealsCount = clamp(Math.floor(count), 0, 3);
    syncSovereignWardVisuals(this.ctx);
  }

  public getDefeatedBossIds(): string[] {
    return Array.from(this.ctx.defeatedBossIds);
  }

  public getEnemySamplePoses(
    playerPos: THREE.Vector3,
    maxDist = 48,
  ): Array<{
    id: string;
    archetype: string;
    minY: number;
    groundY: number;
    scaleY: number;
  }> {
    const out: Array<{
      id: string;
      archetype: string;
      minY: number;
      groundY: number;
      scaleY: number;
    }> = [];
    const box = new THREE.Box3();
    const maxDistSq = maxDist * maxDist;
    for (const enemy of this.ctx.enemies) {
      if (!enemy.alive || !enemy.rig.root.visible) continue;
      const dx = enemy.position.x - playerPos.x;
      const dz = enemy.position.z - playerPos.z;
      if (dx * dx + dz * dz > maxDistSq) continue;
      enemy.rig.root.updateWorldMatrix(true, true);
      box.setFromObject(enemy.rig.root);
      const groundY = this.ctx.terrain.getHeight(
        enemy.position.x,
        enemy.position.z,
      );
      out.push({
        id: enemy.id,
        archetype: enemy.archetype,
        minY: Number.isFinite(box.min.y) ? box.min.y : enemy.position.y,
        groundY,
        scaleY: enemy.rig.root.scale.y,
      });
      if (out.length >= 12) break;
    }
    return out;
  }

  // --------------------------------------------------------------------------
  // Main Frame Update Loop (with 75u Active / 95u Culling Optimization)
  // --------------------------------------------------------------------------

  public update(
    dt: number,
    timeSec: number,
    playerPos: THREE.Vector3,
    playerDead: boolean,
    callbacks: EnemyUpdateCallbacks,
  ): void {
    const safeDt = Math.min(dt, 0.08);

    // Flush any queued deaths / shockwaves / telegraphs / phase-2 roar
    flushPendingEvents(this.ctx, callbacks);

    for (let i = 0; i < this.ctx.enemies.length; i++) {
      const enemy = this.ctx.enemies[i]!;

      if (enemy.state === 'dead') {
        enemy.rig.root.visible = false;
        if (enemy.rig.bossLight) enemy.rig.bossLight.visible = false;
        continue;
      }

      const dx = playerPos.x - enemy.position.x;
      const dz = playerPos.z - enemy.position.z;
      const distSq = dx * dx + dz * dz;

      // Dying animation should always finish cleanly if visible
      if (enemy.state === 'dying') {
        updateDyingState(enemy, safeDt);
        continue;
      }

      // Hide & freeze far-away enemies beyond 95 units
      if (distSq > VISIBLE_CULL_DIST_SQ) {
        enemy.rig.root.visible = false;
        if (enemy.rig.bossLight) enemy.rig.bossLight.visible = false;
        continue;
      }

      enemy.rig.root.visible = true;

      // Between 75 and 95 units: visible silhouette in fog, AI & animation frozen
      if (distSq > ACTIVE_AI_DIST_SQ) {
        if (enemy.rig.bossLight) enemy.rig.bossLight.visible = false;
        continue;
      }

      if (enemy.rig.bossLight) {
        enemy.rig.bossLight.visible = true;
      }

      const dist = Math.sqrt(distSq);
      updateActiveEnemy(
        this.ctx,
        enemy,
        i,
        safeDt,
        timeSec,
        playerPos,
        dist,
        playerDead,
        callbacks,
      );
    }
  }

  // --------------------------------------------------------------------------
  // Player Attack Hits, Area-of-Effect Damage & Parry Stagger
  // --------------------------------------------------------------------------

  public checkPlayerAttackHits(
    swing: ExtendedAttackSwing,
    alreadyHitIds: Set<string>,
  ): PlayerAttackHitResult[] {
    return checkPlayerAttackHits(this.ctx, swing, alreadyHitIds);
  }

  public applyAreaDamage(
    center: THREE.Vector3,
    radius: number,
    damage: number,
    poiseDamage: number,
    element: DamageElement,
    callbacks?: EnemyUpdateCallbacks,
    alreadyHitIds?: Set<string>,
  ): EnemyHitResult[] {
    return applyAreaDamage(
      this.ctx,
      center,
      radius,
      damage,
      poiseDamage,
      element,
      callbacks,
      alreadyHitIds,
    );
  }

  public staggerEnemyFromParry(enemyId: string): void {
    staggerEnemyFromParry(this.ctx, enemyId);
  }

  // --------------------------------------------------------------------------
  // Lock-On, Position Queries, Boss HUD & Enemy Bars
  // --------------------------------------------------------------------------

  public findLockOnTarget(
    playerPos: THREE.Vector3,
    forward: THREE.Vector3,
    maxRange: number,
  ): {
    id: string;
    position: THREE.Vector3;
    heightOffset: number;
    name: string;
  } | null {
    const fLen = Math.hypot(forward.x, forward.z);
    const fx = fLen > 1e-4 ? forward.x / fLen : 0;
    const fz = fLen > 1e-4 ? forward.z / fLen : -1;

    let best: EnemyInstance | null = null;
    let bestScore = -Infinity;

    for (const enemy of this.ctx.enemies) {
      if (!enemy.alive || enemy.state === 'dying' || enemy.state === 'dead') {
        continue;
      }
      const dx = enemy.position.x - playerPos.x;
      const dz = enemy.position.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > maxRange || dist < 0.01) continue;

      const dot = (dx * fx + dz * fz) / dist;
      if (dot < 0.2 && dist > 4.5) continue;

      const distFactor = 1 - dist / maxRange;
      const bossBonus = enemy.config.isBoss ? 0.25 : 0;
      const score = dot * 1.4 + distFactor * 0.9 + bossBonus;

      if (score > bestScore) {
        bestScore = score;
        best = enemy;
      }
    }

    if (!best) return null;
    return {
      id: best.id,
      position: best.position.clone(),
      heightOffset: best.config.heightOffset,
      name: best.config.name,
    };
  }

  public getEnemyPosition(
    id: string,
  ): { position: THREE.Vector3; heightOffset: number; alive: boolean } | null {
    const enemy = this.ctx.enemyById.get(id);
    if (!enemy) return null;
    return {
      position: enemy.position.clone(),
      heightOffset: enemy.config.heightOffset,
      alive: enemy.alive && enemy.state !== 'dying' && enemy.state !== 'dead',
    };
  }

  public getActiveBossHud(playerPos: THREE.Vector3): EnemyHudInfo | null {
    let bestBoss: EnemyInstance | null = null;
    let bestDistSq = Infinity;

    for (const enemy of this.ctx.enemies) {
      if (
        !enemy.config.isBoss ||
        !enemy.alive ||
        enemy.state === 'dying' ||
        enemy.state === 'dead'
      ) {
        continue;
      }
      const dx = enemy.position.x - playerPos.x;
      const dz = enemy.position.z - playerPos.z;
      const dSq = dx * dx + dz * dz;
      const engageRange = enemy.bossEngaged ? 48 : 34;
      if (dSq <= engageRange * engageRange && dSq < bestDistSq) {
        bestDistSq = dSq;
        bestBoss = enemy;
      }
    }

    if (!bestBoss) return null;

    let subtitle = bestBoss.config.subtitle;
    if (bestBoss.archetype === 'boss_ashen_sovereign') {
      if (bestBoss.phase === 2) {
        subtitle = 'Lord of the Blazing Cinder — Phase II';
      } else if (this.ctx.brokenSealsCount < 3) {
        const pct = Math.round(
          getSovereignDamageResist(this.ctx.brokenSealsCount) * 100,
        );
        subtitle = `${bestBoss.config.subtitle ?? ''} (${3 - this.ctx.brokenSealsCount} Elder Seal Ward: -${pct}% Dmg)`;
      }
    }

    return {
      id: bestBoss.id,
      name: bestBoss.config.name,
      subtitle,
      hp: bestBoss.hp,
      maxHp: bestBoss.maxHp,
      isBoss: true,
      position: new THREE.Vector3(
        bestBoss.position.x,
        bestBoss.position.y + bestBoss.config.heightOffset + 0.6,
        bestBoss.position.z,
      ),
      staggered: bestBoss.state === 'stagger',
    };
  }

  public getNearbyEnemyBars(
    playerPos: THREE.Vector3,
    maxDist = 24,
  ): EnemyHudInfo[] {
    const maxDistSq = maxDist * maxDist;
    const list: Array<{ distSq: number; info: EnemyHudInfo }> = [];

    for (const enemy of this.ctx.enemies) {
      if (
        enemy.config.isBoss ||
        !enemy.alive ||
        enemy.state === 'dying' ||
        enemy.state === 'dead'
      ) {
        continue;
      }
      const dx = enemy.position.x - playerPos.x;
      const dz = enemy.position.z - playerPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > maxDistSq) continue;

      const isInCombat =
        enemy.state === 'alert' ||
        enemy.state === 'chase' ||
        enemy.state === 'strafe' ||
        enemy.state === 'windup' ||
        enemy.state === 'swing' ||
        enemy.state === 'recover' ||
        enemy.state === 'stagger';
      const isDamaged = enemy.hp < enemy.maxHp;

      if (!isInCombat && !isDamaged && dSq > 14 * 14) continue;

      list.push({
        distSq: dSq,
        info: {
          id: enemy.id,
          name: enemy.config.name,
          hp: enemy.hp,
          maxHp: enemy.maxHp,
          isBoss: false,
          position: new THREE.Vector3(
            enemy.position.x,
            enemy.position.y + enemy.config.heightOffset + 0.45,
            enemy.position.z,
          ),
          staggered: enemy.state === 'stagger',
        },
      });
    }

    list.sort((a, b) => a.distSq - b.distSq);
    return list.slice(0, 6).map((item) => item.info);
  }
}
