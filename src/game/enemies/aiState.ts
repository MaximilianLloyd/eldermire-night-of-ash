import * as THREE from 'three';
import { BIOMES, PLAYER_CONSTANTS, WORLD_HALF } from '../config';
import { clamp, lerp } from '../rng';
import {
  SANCTUARY_KEEP_OUT_RADIUS,
  turnToward,
  type EnemyInstance,
  type EnemyRuntimeContext,
  type EnemyUpdateCallbacks,
} from './types';
import { animateEnemy } from './animate';
import {
  applySiblingSeparation,
  chooseAttackMove,
  enterAlert,
  executeMoveImpact,
  startMove,
} from './aiMoves';

// ============================================================================
// Per-Enemy Active AI State Machine & Physics Tick
// ============================================================================

export function updateActiveEnemy(
  ctx: EnemyRuntimeContext,
  enemy: EnemyInstance,
  index: number,
  dt: number,
  timeSec: number,
  playerPos: THREE.Vector3,
  distToPlayer: number,
  playerDead: boolean,
  callbacks: EnemyUpdateCallbacks,
): void {
  const cfg = enemy.config;
  const speedScale =
    (enemy.frostSlowTimer > 0 ? 0.72 : 1.0) *
    (enemy.archetype === 'boss_ashen_sovereign' && enemy.phase === 2
      ? 1.18
      : 1.0);

  enemy.stateTimer += dt;
  enemy.attackCooldown = Math.max(0, enemy.attackCooldown - dt);
  enemy.growlCooldown = Math.max(0, enemy.growlCooldown - dt);
  enemy.frostSlowTimer = Math.max(0, enemy.frostSlowTimer - dt);
  enemy.hitFlashTimer = Math.max(0, enemy.hitFlashTimer - dt);

  // Passive poise regen outside stagger
  if (enemy.state !== 'stagger' && enemy.poise < enemy.maxPoise) {
    enemy.poise = Math.min(
      enemy.maxPoise,
      enemy.poise + dt * (cfg.isBoss ? 14 : 9),
    );
  }

  const dxP = playerPos.x - enemy.position.x;
  const dzP = playerPos.z - enemy.position.z;
  const angleToPlayer = Math.atan2(dxP, dzP);

  const dxHome = enemy.homePos.x - enemy.position.x;
  const dzHome = enemy.homePos.z - enemy.position.z;
  const distFromHome = Math.hypot(dxHome, dzHome);

  enemy.velocity.set(0, 0, 0);

  // Disengage if player is dead or beyond leash
  const inCombatState =
    enemy.state === 'alert' ||
    enemy.state === 'chase' ||
    enemy.state === 'strafe' ||
    enemy.state === 'windup' ||
    enemy.state === 'swing' ||
    enemy.state === 'recover';

  if (
    inCombatState &&
    (playerDead ||
      (distFromHome > cfg.leashRange &&
        enemy.state !== 'windup' &&
        enemy.state !== 'swing'))
  ) {
    enemy.state = 'return';
    enemy.stateTimer = 0;
    enemy.activeMove = null;
    enemy.moveTriggered = false;
    enemy.rig.unblockableHalo.visible = false;
  }

  switch (enemy.state) {
    case 'idle': {
      if (!playerDead && distToPlayer <= cfg.aggroRange) {
        enterAlert(enemy, callbacks);
        break;
      }
      if (enemy.stateTimer >= enemy.stateDuration) {
        const r = cfg.isBoss
          ? ctx.combatRng.range(1.5, 5.5)
          : ctx.combatRng.range(2.5, 7.5);
        const a = ctx.combatRng.range(0, Math.PI * 2);
        enemy.patrolTarget.set(
          enemy.homePos.x + Math.cos(a) * r,
          enemy.homePos.y,
          enemy.homePos.z + Math.sin(a) * r,
        );
        enemy.state = 'patrol';
        enemy.stateTimer = 0;
        enemy.stateDuration = ctx.combatRng.range(2.5, 5.5);
      }
      break;
    }

    case 'patrol': {
      if (!playerDead && distToPlayer <= cfg.aggroRange) {
        enterAlert(enemy, callbacks);
        break;
      }
      const pdx = enemy.patrolTarget.x - enemy.position.x;
      const pdz = enemy.patrolTarget.z - enemy.position.z;
      const pDist = Math.hypot(pdx, pdz);
      if (pDist < 0.8 || enemy.stateTimer >= enemy.stateDuration) {
        enemy.state = 'idle';
        enemy.stateTimer = 0;
        enemy.stateDuration = ctx.combatRng.range(2.0, 4.8);
      } else {
        const desiredYaw = Math.atan2(pdx, pdz);
        enemy.yaw = turnToward(enemy.yaw, desiredYaw, dt * 4.0);
        enemy.velocity.x = (pdx / pDist) * cfg.walkSpeed;
        enemy.velocity.z = (pdz / pDist) * cfg.walkSpeed;
      }
      break;
    }

    case 'alert': {
      enemy.yaw = turnToward(enemy.yaw, angleToPlayer, dt * 8.0);
      if (enemy.stateTimer >= enemy.stateDuration) {
        enemy.state = 'chase';
        enemy.stateTimer = 0;
      }
      break;
    }

    case 'chase': {
      enemy.yaw = turnToward(enemy.yaw, angleToPlayer, dt * 6.5);

      if (enemy.attackCooldown <= 0) {
        const move = chooseAttackMove(ctx, enemy, distToPlayer);
        if (move) {
          startMove(ctx, enemy, move, callbacks);
          break;
        }
      }

      const wantsStrafe =
        (cfg.isQuadruped &&
          distToPlayer < 6.8 &&
          distToPlayer > 2.4 &&
          enemy.attackCooldown > 0.15) ||
        (cfg.preferredRange > 5.0 &&
          distToPlayer < cfg.preferredRange * 1.15 &&
          distToPlayer > 4.2) ||
        ((enemy.archetype === 'skeleton_swordsman' ||
          enemy.archetype === 'boss_barrow_king' ||
          enemy.archetype === 'boss_ashen_sovereign') &&
          distToPlayer < 5.5 &&
          enemy.attackCooldown > 0.25);

      if (wantsStrafe) {
        enemy.state = 'strafe';
        enemy.stateTimer = 0;
        enemy.stateDuration = ctx.combatRng.range(0.55, 1.35);
        enemy.strafeDir = ctx.combatRng.chance(0.5) ? 1 : -1;
        break;
      }

      const invDist = distToPlayer > 0.01 ? 1 / distToPlayer : 0;
      if (
        cfg.preferredRange > 5.0 &&
        distToPlayer < 4.0 &&
        enemy.attackCooldown > 0.2
      ) {
        enemy.velocity.x = -dxP * invDist * cfg.walkSpeed * speedScale;
        enemy.velocity.z = -dzP * invDist * cfg.walkSpeed * speedScale;
      } else if (
        distToPlayer >
        Math.max(1.4, cfg.radius + PLAYER_CONSTANTS.playerRadius + 0.5)
      ) {
        enemy.velocity.x = dxP * invDist * cfg.chaseSpeed * speedScale;
        enemy.velocity.z = dzP * invDist * cfg.chaseSpeed * speedScale;
      }

      if (
        enemy.growlCooldown <= 0 &&
        distToPlayer < 14 &&
        ctx.combatRng.chance(dt * 0.15)
      ) {
        enemy.growlCooldown = ctx.combatRng.range(7, 13);
        callbacks.onEnemyGrowl?.(
          cfg.isBoss,
          enemy.archetype,
          enemy.position.clone(),
        );
      }
      break;
    }

    case 'strafe': {
      enemy.yaw = turnToward(enemy.yaw, angleToPlayer, dt * 7.5);
      if (enemy.attackCooldown <= 0) {
        const move = chooseAttackMove(ctx, enemy, distToPlayer);
        if (move) {
          startMove(ctx, enemy, move, callbacks);
          break;
        }
      }
      if (
        enemy.stateTimer >= enemy.stateDuration ||
        distToPlayer > cfg.preferredRange + 5.0
      ) {
        enemy.state = 'chase';
        enemy.stateTimer = 0;
        break;
      }

      const invDist = distToPlayer > 0.01 ? 1 / distToPlayer : 0;
      const dirX = dxP * invDist;
      const dirZ = dzP * invDist;
      const tanX = -dirZ * enemy.strafeDir;
      const tanZ = dirX * enemy.strafeDir;
      const radialAdjust = clamp(
        (distToPlayer - cfg.preferredRange) * 0.35,
        -0.5,
        0.5,
      );
      enemy.velocity.x =
        (tanX + dirX * radialAdjust) * cfg.strafeSpeed * speedScale;
      enemy.velocity.z =
        (tanZ + dirZ * radialAdjust) * cfg.strafeSpeed * speedScale;
      break;
    }

    case 'windup': {
      const move = enemy.activeMove;
      if (!move) {
        enemy.state = 'chase';
        break;
      }
      const progress = clamp(
        enemy.stateTimer / Math.max(0.05, enemy.stateDuration),
        0,
        1,
      );
      if (progress < 0.65) {
        enemy.yaw = turnToward(enemy.yaw, angleToPlayer, dt * 6.5);
      }

      if (enemy.stateTimer >= enemy.stateDuration) {
        enemy.state = 'swing';
        enemy.stateTimer = 0;
        enemy.stateDuration = move.activeSec;
        enemy.moveTriggered = false;

        // Fire melee swing audio cue upon entering 'swing'
        if (move.kind !== 'projectile') {
          const heavy =
            move.unblockable ||
            move.kind === 'slam_shockwave' ||
            move.animStyle === 'slam' ||
            move.damage >= 30;
          const swingPos = new THREE.Vector3(
            enemy.position.x,
            enemy.position.y + cfg.heightOffset * 0.55,
            enemy.position.z,
          );
          callbacks.onEnemySwing?.(swingPos, cfg.isBoss, heavy);
        }
      }
      break;
    }

    case 'swing': {
      const move = enemy.activeMove;
      if (!move) {
        enemy.state = 'recover';
        break;
      }
      const progress = clamp(
        enemy.stateTimer / Math.max(0.05, enemy.stateDuration),
        0,
        1,
      );

      if (move.lungeSpeed && progress < 0.72) {
        const lungeFalloff = 1 - progress * 0.7;
        enemy.velocity.x = Math.sin(enemy.yaw) * move.lungeSpeed * lungeFalloff;
        enemy.velocity.z = Math.cos(enemy.yaw) * move.lungeSpeed * lungeFalloff;
      }

      if (!enemy.moveTriggered && progress >= 0.34) {
        enemy.moveTriggered = true;
        executeMoveImpact(ctx, enemy, move, playerPos, callbacks);
      }

      if (enemy.stateTimer >= enemy.stateDuration) {
        enemy.state = 'recover';
        enemy.stateTimer = 0;
        const phaseRecoveryMult =
          enemy.archetype === 'boss_ashen_sovereign' && enemy.phase === 2
            ? 0.76
            : 1.0;
        enemy.stateDuration =
          move.recoverySec *
          phaseRecoveryMult *
          (enemy.frostSlowTimer > 0 ? 1.25 : 1.0);
        enemy.rig.unblockableHalo.visible = false;
      }
      break;
    }

    case 'recover': {
      enemy.yaw = turnToward(enemy.yaw, angleToPlayer, dt * 2.2);
      if (enemy.stateTimer >= enemy.stateDuration) {
        enemy.activeMove = null;
        enemy.state = 'chase';
        enemy.stateTimer = 0;
        enemy.attackCooldown =
          enemy.archetype === 'boss_ashen_sovereign' && enemy.phase === 2
            ? ctx.combatRng.range(0.22, 0.55)
            : cfg.isBoss
              ? ctx.combatRng.range(0.38, 0.85)
              : ctx.combatRng.range(0.45, 1.05);
      }
      break;
    }

    case 'stagger': {
      enemy.rig.unblockableHalo.visible = false;
      if (enemy.stateTimer >= enemy.stateDuration) {
        enemy.parryStaggered = false;
        enemy.state = 'chase';
        enemy.stateTimer = 0;
        enemy.attackCooldown = 0.45;
      }
      break;
    }

    case 'return': {
      if (
        !playerDead &&
        distToPlayer <= cfg.aggroRange * 0.65 &&
        distFromHome < cfg.leashRange * 0.65
      ) {
        enemy.state = 'chase';
        enemy.stateTimer = 0;
        break;
      }
      if (distFromHome < 1.2) {
        enemy.hp = enemy.maxHp;
        enemy.poise = enemy.maxPoise;
        enemy.bossEngaged = false;
        enemy.state = 'idle';
        enemy.stateTimer = 0;
        enemy.stateDuration = 2.5;
      } else {
        const homeYaw = Math.atan2(dxHome, dzHome);
        enemy.yaw = turnToward(enemy.yaw, homeYaw, dt * 5.0);
        enemy.velocity.x = (dxHome / distFromHome) * cfg.chaseSpeed * 0.85;
        enemy.velocity.z = (dzHome / distFromHome) * cfg.chaseSpeed * 0.85;
        enemy.hp = Math.min(enemy.maxHp, enemy.hp + enemy.maxHp * 0.12 * dt);
      }
      break;
    }

    default:
      break;
  }

  // Soft crowd separation so multiple enemies fan out instead of stacking
  applySiblingSeparation(ctx, enemy, index, dt);

  // Apply knockback decay + integrate horizontal motion
  enemy.position.x += (enemy.velocity.x + enemy.knockbackVel.x) * dt;
  enemy.position.z += (enemy.velocity.z + enemy.knockbackVel.z) * dt;

  const kbDecay = Math.exp(-9.5 * dt);
  enemy.knockbackVel.x *= kbDecay;
  enemy.knockbackVel.z *= kbDecay;

  // Keep inside world bounds
  const maxBound = WORLD_HALF - 16;
  enemy.position.x = clamp(enemy.position.x, -maxBound, maxBound);
  enemy.position.z = clamp(enemy.position.z, -maxBound, maxBound);

  // Prevent non-boss enemies from entering the Lantern Clearing sanctuary plaza/walls
  if (!cfg.isBoss) {
    const sdx = enemy.position.x - BIOMES.lantern_clearing.centerX;
    const sdz = enemy.position.z - BIOMES.lantern_clearing.centerZ;
    const sDist = Math.hypot(sdx, sdz);
    if (sDist < SANCTUARY_KEEP_OUT_RADIUS && sDist > 0.01) {
      enemy.position.x =
        BIOMES.lantern_clearing.centerX +
        (sdx / sDist) * SANCTUARY_KEEP_OUT_RADIUS;
      enemy.position.z =
        BIOMES.lantern_clearing.centerZ +
        (sdz / sDist) * SANCTUARY_KEEP_OUT_RADIUS;
    }
  }

  // Resolve world/terrain collisions
  const res = ctx.terrain.resolveCollision(
    enemy.position.x,
    enemy.position.z,
    cfg.radius,
  );
  enemy.position.x = res.x;
  enemy.position.z = res.z;

  // Sample ground height (wraith floats smoothly over terrain)
  const groundY = ctx.terrain.getHeight(enemy.position.x, enemy.position.z);
  if (cfg.isFloating) {
    const hover = 0.88 + Math.sin(timeSec * 2.5 + enemy.animSeed) * 0.2;
    enemy.position.y = lerp(
      enemy.position.y,
      groundY + hover,
      Math.min(1, dt * 8),
    );
  } else {
    enemy.position.y = groundY;
  }

  // Sync Three.js root transform
  enemy.rig.root.position.copy(enemy.position);
  enemy.rig.root.rotation.set(0, enemy.yaw, 0);

  // Update articulated limb animations, footsteps, telegraph glows & hit flashes
  animateEnemy(enemy, dt, timeSec, distToPlayer, callbacks);
}
