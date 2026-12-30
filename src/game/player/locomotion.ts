import * as THREE from 'three';
import { PLAYER_CONSTANTS, WORLD_HALF } from '../config';
import {
  applyMegabonkFirstPersonAnimation,
  applyMegabonkKnightAnimation,
} from '../playerAnimations';
import type { TerrainSystem } from '../terrain';
import type { PlayerCombatState, WeaponClass } from '../types';
import {
  DODGE_BUFFER_TRIGGER_PROGRESS,
  WORLD_EDGE_MARGIN,
  clamp,
  lerp,
  lerpAngle,
  normalizeAngle,
  type CombatRuntime,
  type ComputedPlayerStats,
  type FirstPersonRigBundle,
  type KnightRigBundle,
  type LocomotionState,
  type LockedTargetInfo,
  type PlayerCallbacks,
  type PlayerInputState,
} from './types';

// =============================================================================
// LOCOMOTION, DODGE ROLL, JUMP/PLUNGE PHYSICS & STAMINA REGENERATION
// =============================================================================

export function createLocomotionState(): LocomotionState {
  return {
    stridePhase: 0,
    footstepDistAcc: 0,
    smoothSpeed: 0,
    lastFacingYaw: 0,
    angularTurnVel: 0,
    lastMoveInputX: 0,
    lastMoveInputZ: 0,
    isSprinting: false,
    sprintExhausted: false,
    staminaRegenDelay: 0,
    dodgeTimer: 0,
    dodgeIframeTimer: 0,
    dodgeDir: new THREE.Vector3(0, 0, -1),
    rollDirection: 'forward',
    rollMidEmitted: false,
    rollLandEmitted: false,
    airOffsetY: 0,
    airVelocityY: 0,
    isJumping: false,
    isPlungeAttack: false,
    landSquashTimer: 0,
    actionKind: 'none',
    actionTimer: 0,
    actionDuration: 0.5,
  };
}

export interface LocomotionUpdateParams {
  dt: number;
  input: PlayerInputState;
  root: THREE.Group;
  velocity: THREE.Vector3;
  state: PlayerCombatState;
  stats: ComputedPlayerStats;
  loco: LocomotionState;
  terrain: TerrainSystem;
  callbacks: PlayerCallbacks;
  cameraYaw: number;
  facingYaw: number;
  staggerTimer: number;
  lockedTarget: LockedTargetInfo | null;
  hasBufferedAction: boolean;
  onDodgeBufferReady: () => boolean;
  onPlungeImpact: () => void;
}

export function updateLocomotion(p: LocomotionUpdateParams): number {
  const { dt, input, root, velocity, state, stats, loco, terrain, callbacks } = p;
  let facingYaw = p.facingYaw;
  const inWater = terrain.isWater(root.position.x, root.position.z);

  if (loco.dodgeTimer > 0) {
    loco.dodgeTimer = Math.max(0, loco.dodgeTimer - dt);
    if (loco.dodgeIframeTimer > 0) {
      loco.dodgeIframeTimer = Math.max(0, loco.dodgeIframeTimer - dt);
    }

    const rollProgress = 1 - loco.dodgeTimer / PLAYER_CONSTANTS.dodgeDuration;
    const speedCurve = 1.12 - rollProgress * 0.44;
    const waterMult = inWater ? 0.8 : 1.0;
    const rollSpeed =
      PLAYER_CONSTANTS.dodgeSpeed * speedCurve * waterMult * stats.rollDistanceMult;

    velocity.x = loco.dodgeDir.x * rollSpeed;
    velocity.z = loco.dodgeDir.z * rollSpeed;
    loco.isSprinting = false;

    if (!loco.rollMidEmitted && rollProgress >= 0.42) {
      loco.rollMidEmitted = true;
      const surf = terrain.getSurfaceType(root.position.x, root.position.z);
      callbacks.onRollPhase?.('mid', loco.dodgeDir, surf);
    }

    // Trigger buffered action cleanly as dodge finishes (rollProgress >= 0.88)
    let consumedByBuffer = false;
    if (rollProgress >= DODGE_BUFFER_TRIGGER_PROGRESS && p.hasBufferedAction) {
      if (!loco.rollLandEmitted) {
        loco.rollLandEmitted = true;
        const surf = terrain.getSurfaceType(root.position.x, root.position.z);
        callbacks.onRollPhase?.('land', loco.dodgeDir, surf);
      }
      state.isDodging = false;
      loco.dodgeTimer = 0;
      loco.dodgeIframeTimer = 0;
      loco.landSquashTimer = 0.14;
      consumedByBuffer = p.onDodgeBufferReady();
    }

    if (!consumedByBuffer && loco.dodgeTimer <= 0) {
      state.isDodging = false;
      loco.dodgeIframeTimer = 0;
      loco.landSquashTimer = 0.16;
      if (!loco.rollLandEmitted) {
        loco.rollLandEmitted = true;
        const surf = terrain.getSurfaceType(root.position.x, root.position.z);
        // Emit only onRollPhase('land') — no duplicate onFootstep(surf, true) on same frame!
        callbacks.onRollPhase?.('land', loco.dodgeDir, surf);
      }
    }
  } else {
    const camFwdX = -Math.sin(p.cameraYaw);
    const camFwdZ = -Math.cos(p.cameraYaw);
    const camRightX = Math.cos(p.cameraYaw);
    const camRightZ = -Math.sin(p.cameraYaw);

    let moveX = camFwdX * input.forward + camRightX * input.right;
    let moveZ = camFwdZ * input.forward + camRightZ * input.right;
    const moveLen = Math.hypot(moveX, moveZ);
    if (moveLen > 1) {
      moveX /= moveLen;
      moveZ /= moveLen;
    }

    const wantsSprint =
      input.sprint &&
      moveLen > 0.15 &&
      !state.isBlocking &&
      !state.isAttacking &&
      p.staggerTimer <= 0;

    if (loco.sprintExhausted && state.stamina >= 16) {
      loco.sprintExhausted = false;
    }

    if (wantsSprint && !loco.sprintExhausted && state.stamina > 0.5) {
      loco.isSprinting = true;
      state.stamina = Math.max(0, state.stamina - PLAYER_CONSTANTS.sprintStaminaPerSec * dt);
      loco.staminaRegenDelay = 0.28;
      if (state.stamina <= 0.01) {
        loco.sprintExhausted = true;
        loco.isSprinting = false;
      }
    } else {
      loco.isSprinting = false;
    }

    let targetSpeed =
      (loco.isSprinting ? PLAYER_CONSTANTS.sprintSpeed : PLAYER_CONSTANTS.walkSpeed) *
      stats.moveSpeedMult;

    if (state.isBlocking) targetSpeed *= 0.55;
    if (state.isAttacking) targetSpeed *= 0.2;
    if (p.staggerTimer > 0) targetSpeed *= 0.3;
    if (inWater) targetSpeed *= 0.64;

    const targetVx = moveX * targetSpeed;
    const targetVz = moveZ * targetSpeed;
    const accelRate = moveLen > 0.05 ? 17.5 : 14.5;
    const damping = 1 - Math.exp(-accelRate * dt);

    if (state.isAttacking) {
      const attackDrag = 1 - Math.exp(-6.5 * dt);
      velocity.x = lerp(velocity.x, targetVx, attackDrag);
      velocity.z = lerp(velocity.z, targetVz, attackDrag);
    } else {
      velocity.x = lerp(velocity.x, targetVx, damping);
      velocity.z = lerp(velocity.z, targetVz, damping);
    }

    if (state.firstPerson) {
      facingYaw = p.cameraYaw;
    } else if (p.lockedTarget) {
      const dx = p.lockedTarget.position.x - root.position.x;
      const dz = p.lockedTarget.position.z - root.position.z;
      if (dx * dx + dz * dz > 0.04) {
        const targetYaw = Math.atan2(-dx, -dz);
        facingYaw = lerpAngle(facingYaw, targetYaw, 1 - Math.exp(-15 * dt));
      }
    } else if (state.isBlocking) {
      facingYaw = lerpAngle(facingYaw, p.cameraYaw, 1 - Math.exp(-14 * dt));
    } else if (!state.isAttacking && moveLen > 0.1) {
      const moveYaw = Math.atan2(-moveX, -moveZ);
      facingYaw = lerpAngle(facingYaw, moveYaw, 1 - Math.exp(-13 * dt));
    }
  }

  // Apply horizontal motion, clamp to world edge & resolve static colliders
  const prevX = root.position.x;
  const prevZ = root.position.z;
  const limit = WORLD_HALF - WORLD_EDGE_MARGIN;
  const nextX = clamp(prevX + velocity.x * dt, -limit, limit);
  const nextZ = clamp(prevZ + velocity.z * dt, -limit, limit);

  const resolved = terrain.resolveCollision(nextX, nextZ, PLAYER_CONSTANTS.playerRadius);
  const finalX = clamp(resolved.x, -limit, limit);
  const finalZ = clamp(resolved.z, -limit, limit);

  const targetGroundY = terrain.getHeight(finalX, finalZ);

  if (loco.landSquashTimer > 0) {
    loco.landSquashTimer = Math.max(0, loco.landSquashTimer - dt);
  }

  let plungedNow = false;
  if (loco.isJumping) {
    loco.airVelocityY -= 24.5 * dt;
    loco.airOffsetY += loco.airVelocityY * dt;
    if (loco.airOffsetY <= 0) {
      const impactVel = Math.abs(loco.airVelocityY);
      loco.airOffsetY = 0;
      loco.airVelocityY = 0;
      loco.isJumping = false;
      loco.landSquashTimer = loco.isPlungeAttack ? 0.24 : 0.2;
      const surf = terrain.getSurfaceType(finalX, finalZ);
      callbacks.onLand?.(surf, impactVel);
      if (loco.isPlungeAttack) {
        loco.isPlungeAttack = false;
        plungedNow = true;
      }
    }
  }

  const currentGroundY = root.position.y - loco.airOffsetY;
  const smoothGroundY =
    state.isDodging || Math.abs(targetGroundY - currentGroundY) > 2.2
      ? targetGroundY
      : lerp(currentGroundY, targetGroundY, 1 - Math.exp(-26 * dt));

  const safeGroundY = Math.max(smoothGroundY, targetGroundY);
  root.position.set(finalX, safeGroundY + loco.airOffsetY, finalZ);
  root.rotation.y = facingYaw;

  // Fire plunge impact after root.position has snapped cleanly onto landing ground
  if (plungedNow) {
    p.onPlungeImpact();
  }

  const yawDelta = normalizeAngle(facingYaw - loco.lastFacingYaw);
  loco.angularTurnVel = lerp(loco.angularTurnVel, yawDelta / dt, 1 - Math.exp(-10 * dt));
  loco.lastFacingYaw = facingYaw;

  const movedDist = Math.hypot(finalX - prevX, finalZ - prevZ);
  const actualSpeed = movedDist / dt;
  loco.smoothSpeed = lerp(loco.smoothSpeed, actualSpeed, 1 - Math.exp(-12 * dt));

  if (!state.isDodging && !loco.isJumping && actualSpeed > 0.7) {
    loco.footstepDistAcc += movedDist;
    const stepStride = loco.isSprinting ? 2.25 : 1.75;
    if (loco.footstepDistAcc >= stepStride) {
      loco.footstepDistAcc -= stepStride;
      const surface = terrain.getSurfaceType(finalX, finalZ);
      callbacks.onFootstep?.(surface, loco.isSprinting);
    }
  }

  return facingYaw;
}

export function updateStaminaRegen(
  dt: number,
  state: PlayerCombatState,
  stats: ComputedPlayerStats,
  loco: LocomotionState
): void {
  if (
    loco.staminaRegenDelay > 0 ||
    state.isAttacking ||
    state.isDodging ||
    loco.isSprinting
  ) {
    return;
  }
  const blockSlow = state.isBlocking ? 0.3 : 1.0;
  state.stamina = Math.min(
    stats.maxStamina,
    state.stamina + stats.staminaRegen * blockSlow * dt
  );
}

export interface KnightRigAnimParams {
  dt: number;
  elapsedTime: number;
  state: PlayerCombatState;
  loco: LocomotionState;
  combat: CombatRuntime;
  rig: KnightRigBundle;
  fpRig: FirstPersonRigBundle;
  terrain: TerrainSystem;
  weaponClass: WeaponClass;
  cameraPitch: number;
}

export function updateKnightRigAnimation(p: KnightRigAnimParams): void {
  const { dt, state, loco, combat, rig, fpRig } = p;
  const speedNorm = clamp(loco.smoothSpeed / PLAYER_CONSTANTS.walkSpeed, 0, 1.65);

  if (speedNorm > 0.08 && !state.isDodging && !loco.isJumping && !state.isDead) {
    loco.stridePhase += dt * (5.2 + loco.smoothSpeed * 1.05);
  }

  const blockTarget = state.isBlocking || state.isParryWindow ? 1 : 0;
  combat.blockBlend = lerp(combat.blockBlend, blockTarget, 1 - Math.exp(-20 * dt));

  if (loco.actionKind !== 'none') {
    loco.actionTimer += dt;
    if (loco.actionTimer >= loco.actionDuration) {
      loco.actionKind = 'none';
      loco.actionTimer = 0;
    }
  }

  const rollProgress = state.isDodging
    ? clamp(1 - loco.dodgeTimer / Math.max(0.01, PLAYER_CONSTANTS.dodgeDuration), 0, 1)
    : 0;
  const attackProgress =
    state.isAttacking && combat.attackProfile
      ? clamp(combat.attackTimer / Math.max(0.01, combat.attackDuration), 0, 1)
      : 0;
  const actionProgress =
    loco.actionKind !== 'none'
      ? clamp(loco.actionTimer / Math.max(0.01, loco.actionDuration), 0, 1)
      : 0;

  const animInput = {
    dt,
    elapsedTime: p.elapsedTime,
    speed: loco.smoothSpeed,
    walkSpeed: PLAYER_CONSTANTS.walkSpeed,
    isSprinting: loco.isSprinting,
    isDodging: state.isDodging,
    rollProgress,
    rollDirection: loco.rollDirection,
    isJumping: loco.isJumping,
    airVelocityY: loco.airVelocityY,
    landSquashTimer: loco.landSquashTimer,
    stridePhase: loco.stridePhase,
    angularTurnVel: loco.angularTurnVel,
    blockBlend: combat.blockBlend,
    parryFlashTimer: combat.parryFlashTimer,
    isAttacking: state.isAttacking,
    attackProgress,
    attackIsHeavy: combat.attackIsHeavy,
    attackComboIndex: combat.attackComboIndex,
    weaponClass: p.weaponClass,
    staggerTimer: combat.staggerTimer,
    isDead: state.isDead,
    deathAnimTimer: combat.deathAnimTimer,
    actionKind: loco.actionKind,
    actionProgress,
    inWater: p.terrain.isWater(rig.root.position.x, rig.root.position.z),
  };

  applyMegabonkKnightAnimation(rig, animInput);
  if (!state.isDead && !state.isDodging) {
    rig.headPivot.rotation.x += clamp(p.cameraPitch * 0.28, -0.22, 0.22);
  }
  if (state.firstPerson) {
    applyMegabonkFirstPersonAnimation(fpRig, animInput);
  }
}
