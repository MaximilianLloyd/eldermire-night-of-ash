import * as THREE from 'three';
import { PLAYER_CONSTANTS, WORLD_HALF } from '../config';
import { ROLL_PIVOT_Y } from '../playerAnimations';
import type { TerrainSystem } from '../terrain';
import type { PlayerCombatState, SaveDataV1, WeaponDef } from '../types';
import {
  createCameraState,
  updateLookAndLockOn,
  updatePlayerCamera,
} from './camera';
import {
  cancelAttack,
  clearCombatBuffer,
  consumeBufferedCombatAction,
  createCombatRuntime,
  handlePlungeLandImpact,
  setBlockingAction,
  tickAttackState,
  type CombatHost,
} from './combatActions';
import {
  createLocomotionState,
  updateKnightRigAnimation,
  updateLocomotion,
  updateStaminaRegen,
} from './locomotion';
import {
  applyLoadedInventoryAndStats,
  createInitialPlayerState,
  tickBuffs,
  type InstanceAllocator,
} from './stats';
import {
  STAMINA_DEBT_FLOOR,
  WORLD_EDGE_MARGIN,
  clamp,
  normalizeAngle,
  type CameraState,
  type CombatRuntime,
  type ComputedPlayerStats,
  type FirstPersonRigBundle,
  type KnightRigBundle,
  type LocomotionState,
  type LockedTargetInfo,
  type PlayerCallbacks,
  type PlayerInputState,
} from './types';
import { updateLanternAndVfx } from './weaponRig';

// =============================================================================
// PLAYER LIFECYCLE (SHRINE REST, NEW GAME, SAVE LOAD, TELEPORT, JUMP & TICK)
// =============================================================================

export interface PlayerLifecycleCtx {
  readonly state: PlayerCombatState;
  readonly rig: KnightRigBundle;
  readonly fpRig: FirstPersonRigBundle;
  readonly loco: LocomotionState;
  readonly camState: CameraState;
  readonly combat: CombatRuntime;
  readonly combatHost: CombatHost;
  readonly velocity: THREE.Vector3;
  readonly camera: THREE.PerspectiveCamera;
  readonly terrain: TerrainSystem;
  readonly callbacks: PlayerCallbacks;
  readonly alloc: InstanceAllocator;
  getElapsedTime: () => number;
  addElapsedTime: (dt: number) => void;
  getCameraYaw: () => number;
  setCameraYaw: (v: number) => void;
  getCameraPitch: () => number;
  setCameraPitch: (v: number) => void;
  getFacingYaw: () => number;
  setFacingYaw: (v: number) => void;
  getLockedTarget: () => LockedTargetInfo | null;
  setLockedTarget: (t: LockedTargetInfo | null) => void;
  clearBoonsAndTransient: () => void;
  getActiveWeapon: () => WeaponDef;
  getComputedStats: () => ComputedPlayerStats;
  syncVitals: (refill?: boolean, grantIncreaseDelta?: boolean) => void;
  setVisualEquipment: () => void;
}

export function resetRigPose(rig: KnightRigBundle): void {
  rig.rollPivot.position.set(0, ROLL_PIVOT_Y, 0);
  rig.rollPivot.rotation.set(0, 0, 0);
  rig.rollPivot.scale.set(1, 1, 1);
  rig.rigOffsetGroup.position.set(0, -ROLL_PIVOT_Y, 0);
  rig.rigOffsetGroup.rotation.set(0, 0, 0);
}

export function updateCameraFrame(ctx: PlayerLifecycleCtx, dt: number): void {
  updatePlayerCamera({
    dt,
    camera: ctx.camera,
    fpRig: ctx.fpRig.fpRig,
    terrain: ctx.terrain,
    camState: ctx.camState,
    playerPos: ctx.rig.root.position,
    cameraYaw: ctx.getCameraYaw(),
    cameraPitch: ctx.getCameraPitch(),
    firstPerson: ctx.state.firstPerson,
    isDodging: ctx.state.isDodging,
    dodgeTimer: ctx.loco.dodgeTimer,
    isDead: ctx.state.isDead,
    deathAnimTimer: ctx.combat.deathAnimTimer,
    isSprinting: ctx.loco.isSprinting,
    isBlocking: ctx.state.isBlocking,
    smoothSpeed: ctx.loco.smoothSpeed,
    stridePhase: ctx.loco.stridePhase,
    lockedTarget: ctx.getLockedTarget(),
    obstacleCheck: ctx.callbacks.isCameraObstructed,
  });
}

export function snapCameraNow(ctx: PlayerLifecycleCtx): void {
  ctx.camState.cameraInitialized = false;
  updateCameraFrame(ctx, 0.016);
}

export function applyTeleport(
  ctx: PlayerLifecycleCtx,
  x: number,
  z: number,
  yaw?: number
): void {
  const limit = WORLD_HALF - WORLD_EDGE_MARGIN;
  const cx = clamp(x, -limit, limit);
  const cz = clamp(z, -limit, limit);
  const groundY = ctx.terrain.getHeight(cx, cz);

  ctx.rig.root.position.set(cx, groundY, cz);
  ctx.velocity.set(0, 0, 0);
  ctx.loco.smoothSpeed = 0;
  ctx.loco.dodgeTimer = 0;
  ctx.loco.dodgeIframeTimer = 0;
  ctx.loco.airOffsetY = 0;
  ctx.loco.airVelocityY = 0;
  ctx.loco.isJumping = false;
  ctx.loco.isPlungeAttack = false;
  ctx.state.isDodging = false;
  ctx.combat.staggerTimer = 0;
  cancelAttack(ctx.combatHost);
  clearCombatBuffer(ctx.combat);

  if (yaw !== undefined && Number.isFinite(yaw)) {
    const norm = normalizeAngle(yaw);
    ctx.setCameraYaw(norm);
    ctx.setFacingYaw(norm);
    ctx.loco.lastFacingYaw = norm;
    ctx.rig.root.rotation.y = norm;
  }
  snapCameraNow(ctx);
}

export function applyShrineRest(ctx: PlayerLifecycleCtx): void {
  ctx.state.isDead = false;
  ctx.state.isDodging = false;
  ctx.state.isBlocking = false;
  ctx.state.isParryWindow = false;
  ctx.combat.blockInputHeld = false;
  cancelAttack(ctx.combatHost);
  clearCombatBuffer(ctx.combat);
  ctx.loco.dodgeTimer = 0;
  ctx.loco.dodgeIframeTimer = 0;
  ctx.loco.isPlungeAttack = false;
  ctx.combat.staggerTimer = 0;
  ctx.combat.deathAnimTimer = 0;
  ctx.combat.hitFlashTimer = 0;
  resetRigPose(ctx.rig);
  ctx.syncVitals(true);

  const draught = ctx.state.consumables.find((c) => c.id === 'crimson_draught');
  if (draught) draught.count = Math.max(draught.count, 3);
  else ctx.state.consumables.unshift({ id: 'crimson_draught', count: 3 });
}

export function applyNewGameReset(ctx: PlayerLifecycleCtx): void {
  Object.assign(ctx.state, createInitialPlayerState(ctx.alloc));
  Object.assign(ctx.loco, createLocomotionState());
  Object.assign(ctx.camState, createCameraState());
  Object.assign(ctx.combat, createCombatRuntime());
  ctx.clearBoonsAndTransient();
  ctx.setCameraYaw(0);
  ctx.setCameraPitch(-0.24);
  ctx.setFacingYaw(0);
  ctx.rig.rollPivot.visible = true;
  ctx.fpRig.fpRig.visible = false;
  resetRigPose(ctx.rig);
  ctx.setVisualEquipment();
  ctx.syncVitals(true);
  applyTeleport(ctx, 0, 110, 0);
}

export function applySaveState(ctx: PlayerLifecycleCtx, save: SaveDataV1): void {
  applyLoadedInventoryAndStats(ctx.state, save, ctx.alloc);
  ctx.state.isDead = false;
  ctx.state.isBlocking = false;
  ctx.state.isParryWindow = false;
  ctx.state.isDodging = false;
  ctx.state.isAttacking = false;
  ctx.combat.blockInputHeld = false;
  ctx.combat.deathAnimTimer = 0;
  ctx.combat.hitFlashTimer = 0;
  ctx.combat.staggerTimer = 0;
  ctx.loco.airOffsetY = 0;
  ctx.loco.airVelocityY = 0;
  ctx.loco.isJumping = false;
  ctx.loco.isPlungeAttack = false;
  ctx.loco.landSquashTimer = 0;
  resetRigPose(ctx.rig);
  cancelAttack(ctx.combatHost);
  clearCombatBuffer(ctx.combat);

  const stats = ctx.getComputedStats();
  ctx.state.maxHp = stats.maxHp;
  ctx.state.maxStamina = stats.maxStamina;
  ctx.state.hp = save.hp > 0 ? clamp(Math.round(save.hp), 1, stats.maxHp) : stats.maxHp;
  ctx.state.stamina = stats.maxStamina;

  ctx.setVisualEquipment();
  applyTeleport(ctx, save.playerPos.x, save.playerPos.z, save.playerPos.yaw);
}

export function tryTriggerJump(ctx: PlayerLifecycleCtx): boolean {
  if (
    ctx.state.isDead ||
    ctx.loco.isJumping ||
    ctx.state.isDodging ||
    ctx.combat.staggerTimer > 0.15
  ) {
    return false;
  }
  const stats = ctx.getComputedStats();
  ctx.loco.isJumping = true;
  ctx.loco.isPlungeAttack = false;
  ctx.loco.airVelocityY = 9.4 * Math.sqrt(stats.jumpHeightMult);
  ctx.loco.airOffsetY = 0.04;
  ctx.loco.landSquashTimer = 0;
  const speed = Math.hypot(ctx.velocity.x, ctx.velocity.z);
  if (speed > 2.5) {
    ctx.velocity.x *= 1.12;
    ctx.velocity.z *= 1.12;
  }
  const surf = ctx.terrain.getSurfaceType(ctx.rig.root.position.x, ctx.rig.root.position.z);
  ctx.callbacks.onJump?.(surf);
  return true;
}

function updateVisualFrame(
  ctx: PlayerLifecycleCtx,
  dt: number,
  stats: ComputedPlayerStats
): void {
  const activeWeapon = ctx.getActiveWeapon();
  updateKnightRigAnimation({
    dt,
    elapsedTime: ctx.getElapsedTime(),
    state: ctx.state,
    loco: ctx.loco,
    combat: ctx.combat,
    rig: ctx.rig,
    fpRig: ctx.fpRig,
    terrain: ctx.terrain,
    weaponClass: activeWeapon.weaponClass,
    cameraPitch: ctx.getCameraPitch(),
  });
  updateCameraFrame(ctx, dt);
  updateLanternAndVfx(ctx.rig, ctx.fpRig, {
    elapsedTime: ctx.getElapsedTime(),
    state: ctx.state,
    stats,
    activeWeapon,
    deathAnimTimer: ctx.combat.deathAnimTimer,
    levelUpGlowTimer: ctx.combat.levelUpGlowTimer,
    parryFlashTimer: ctx.combat.parryFlashTimer,
    hitFlashTimer: ctx.combat.hitFlashTimer,
  });
}

export function stepPlayerUpdate(
  ctx: PlayerLifecycleCtx,
  dt: number,
  input: PlayerInputState
): void {
  const safeDt = Math.min(Math.max(dt, 0.0001), 0.05);
  const c = ctx.combat;
  ctx.addElapsedTime(safeDt);
  ctx.loco.lastMoveInputX = clamp(input.right, -1, 1);
  ctx.loco.lastMoveInputZ = clamp(input.forward, -1, 1);

  if (input.block !== c.blockInputHeld) {
    setBlockingAction(ctx.combatHost, input.block);
  }

  tickBuffs(ctx.state, safeDt);
  const stats = ctx.getComputedStats();
  ctx.state.maxHp = stats.maxHp;
  ctx.state.maxStamina = stats.maxStamina;
  ctx.state.hp = clamp(ctx.state.hp, 0, stats.maxHp);
  ctx.state.stamina = clamp(ctx.state.stamina, STAMINA_DEBT_FLOOR, stats.maxStamina);

  if (c.parryCooldown > 0) c.parryCooldown = Math.max(0, c.parryCooldown - safeDt);
  if (c.parryFlashTimer > 0) c.parryFlashTimer = Math.max(0, c.parryFlashTimer - safeDt);
  if (c.hitFlashTimer > 0) c.hitFlashTimer = Math.max(0, c.hitFlashTimer - safeDt);
  if (c.staggerTimer > 0) c.staggerTimer = Math.max(0, c.staggerTimer - safeDt);
  if (c.levelUpGlowTimer > 0) c.levelUpGlowTimer = Math.max(0, c.levelUpGlowTimer - safeDt);
  if (c.comboWindowTimer > 0) c.comboWindowTimer = Math.max(0, c.comboWindowTimer - safeDt);
  if (ctx.loco.staminaRegenDelay > 0) {
    ctx.loco.staminaRegenDelay = Math.max(0, ctx.loco.staminaRegenDelay - safeDt);
  }
  if (ctx.camState.cameraShake > 0) {
    ctx.camState.cameraShake = Math.max(0, ctx.camState.cameraShake - safeDt * 1.65);
  }
  if (c.bufferTimer > 0) {
    c.bufferTimer = Math.max(0, c.bufferTimer - safeDt);
    if (c.bufferTimer <= 0) clearCombatBuffer(c);
  }

  if (c.parryTimer > 0) {
    c.parryTimer = Math.max(0, c.parryTimer - safeDt);
    ctx.state.isParryWindow = c.parryTimer > 0 && !ctx.state.isDead && !ctx.state.isDodging;
  } else {
    ctx.state.isParryWindow = false;
  }

  const look = updateLookAndLockOn({
    dt: safeDt,
    input,
    playerPos: ctx.rig.root.position,
    firstPerson: ctx.state.firstPerson,
    isDead: ctx.state.isDead,
    cameraYaw: ctx.getCameraYaw(),
    cameraPitch: ctx.getCameraPitch(),
    lockedTarget: ctx.getLockedTarget(),
    camState: ctx.camState,
  });
  ctx.setCameraYaw(look.cameraYaw);
  ctx.setCameraPitch(look.cameraPitch);
  ctx.setLockedTarget(look.lockedTarget);

  if (ctx.state.isDead) {
    c.deathAnimTimer += safeDt;
    ctx.velocity.multiplyScalar(Math.exp(-10 * safeDt));
    ctx.loco.isSprinting = false;
    updateVisualFrame(ctx, safeDt, stats);
    return;
  }

  if (
    c.bufferedAction &&
    c.bufferTimer > 0 &&
    !ctx.state.isAttacking &&
    !ctx.state.isDodging &&
    c.staggerTimer <= 0
  ) {
    const prevCombo = c.comboWindowTimer > 0 ? c.attackComboIndex : -1;
    consumeBufferedCombatAction(ctx.combatHost, false, prevCombo);
  }

  ctx.state.isBlocking =
    c.blockInputHeld && !ctx.state.isAttacking && !ctx.state.isDodging && c.staggerTimer <= 0;

  tickAttackState(ctx.combatHost, safeDt, stats);

  const nextFacing = updateLocomotion({
    dt: safeDt,
    input,
    root: ctx.rig.root,
    velocity: ctx.velocity,
    state: ctx.state,
    stats,
    loco: ctx.loco,
    terrain: ctx.terrain,
    callbacks: ctx.callbacks,
    cameraYaw: ctx.getCameraYaw(),
    facingYaw: ctx.getFacingYaw(),
    staggerTimer: c.staggerTimer,
    lockedTarget: ctx.getLockedTarget(),
    hasBufferedAction: c.bufferedAction !== null && c.bufferTimer > 0,
    onDodgeBufferReady: () => consumeBufferedCombatAction(ctx.combatHost, false, -1),
    onPlungeImpact: () => handlePlungeLandImpact(ctx.combatHost),
  });
  ctx.setFacingYaw(nextFacing);

  updateStaminaRegen(safeDt, ctx.state, stats, ctx.loco);
  updateVisualFrame(ctx, safeDt, stats);
}
