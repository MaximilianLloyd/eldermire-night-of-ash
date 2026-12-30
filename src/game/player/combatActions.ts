import * as THREE from 'three';
import { PLAYER_CONSTANTS } from '../config';
import type { TerrainSystem } from '../terrain';
import type { PlayerCombatState, WeaponDef } from '../types';
import {
  buildActiveSwingInfo,
  buildPlungeSwingInfo,
  getAttackProfile,
  resolveTakeDamage,
} from './combat';
import {
  ATTACK_CANCEL_PROGRESS,
  INPUT_BUFFER_WINDOW,
  PLUNGE_MIN_AIR_Y,
  PLUNGE_VELOCITY_Y,
  STAMINA_ACTION_THRESHOLD,
  STAMINA_DEBT_FLOOR,
  STAMINA_DEBT_REGEN_DELAY,
  clamp,
  type AttackSwingInfo,
  type BufferedActionKind,
  type CombatRuntime,
  type ComputedPlayerStats,
  type DamageOutcome,
  type LocomotionState,
  type LockedTargetInfo,
  type PlayerCallbacks,
} from './types';

// =============================================================================
// COMBAT ACTION STATE MACHINE: INPUT BUFFER, STAMINA DEBT, PLUNGE & DAMAGE
// =============================================================================

export interface CombatHost {
  readonly state: PlayerCombatState;
  readonly combat: CombatRuntime;
  readonly loco: LocomotionState;
  readonly root: THREE.Group;
  readonly velocity: THREE.Vector3;
  readonly terrain: TerrainSystem;
  readonly callbacks: PlayerCallbacks;
  getActiveWeapon: () => WeaponDef;
  getComputedStats: () => ComputedPlayerStats;
  getForwardVector: (out?: THREE.Vector3) => THREE.Vector3;
  getCameraYaw: () => number;
  getFacingYaw: () => number;
  setFacingYaw: (yaw: number) => void;
  getLockedTarget: () => LockedTargetInfo | null;
  getActiveSwing: () => AttackSwingInfo | null;
  setActiveSwing: (swing: AttackSwingInfo | null) => void;
  setLastDamageTaken: (dmg: number) => void;
  addCameraShake: (amount: number) => void;
}

export function createCombatRuntime(): CombatRuntime {
  return {
    blockInputHeld: false,
    parryTimer: 0,
    parryCooldown: 0,
    parryFlashTimer: 0,
    blockBlend: 0,
    attackTimer: 0,
    attackDuration: 0.5,
    attackComboIndex: 0,
    attackIsHeavy: false,
    attackProfile: null,
    attackSwingEmitted: false,
    attackLungeApplied: false,
    comboWindowTimer: 0,
    plungeSwingTimer: 0,
    bufferedAction: null,
    bufferTimer: 0,
    bufferedDodgeDir: undefined,
    swingHitCounter: 0,
    hitFlashTimer: 0,
    staggerTimer: 0,
    levelUpGlowTimer: 0,
    deathAnimTimer: 0,
  };
}

export function clearCombatBuffer(c: CombatRuntime): void {
  c.bufferedAction = null;
  c.bufferTimer = 0;
  c.bufferedDodgeDir = undefined;
}

function bufferCombatAction(
  c: CombatRuntime,
  action: BufferedActionKind,
  dodgeDir?: { forward: number; right: number }
): void {
  c.bufferedAction = action;
  c.bufferTimer = INPUT_BUFFER_WINDOW;
  c.bufferedDodgeDir = dodgeDir ? { ...dodgeDir } : undefined;
}

function spendStaminaWithDebt(
  host: CombatHost,
  cost: number,
  baseRegenDelay: number
): boolean {
  if (host.state.stamina < STAMINA_ACTION_THRESHOLD) return false;
  const nextStamina = Math.max(STAMINA_DEBT_FLOOR, host.state.stamina - cost);
  host.state.stamina = nextStamina;
  host.loco.staminaRegenDelay =
    nextStamina < 0 ? Math.max(baseRegenDelay, STAMINA_DEBT_REGEN_DELAY) : baseRegenDelay;
  return true;
}

function executeParryStart(host: CombatHost): boolean {
  const c = host.combat;
  if (host.state.isDead || c.parryCooldown > 0) return false;
  c.parryTimer = PLAYER_CONSTANTS.parryWindowSec;
  c.parryCooldown = 0.34;
  host.state.isParryWindow = true;
  host.state.isBlocking = true;
  return true;
}

export function cancelAttack(host: CombatHost): void {
  host.state.isAttacking = false;
  host.combat.attackProfile = null;
  host.combat.attackSwingEmitted = false;
  host.combat.plungeSwingTimer = 0;
  host.setActiveSwing(null);
}

export function enterDeathState(host: CombatHost): void {
  host.state.hp = 0;
  host.state.isDead = true;
  host.state.isBlocking = false;
  host.state.isParryWindow = false;
  host.state.isDodging = false;
  host.combat.blockInputHeld = false;
  host.combat.parryTimer = 0;
  host.loco.dodgeTimer = 0;
  host.loco.dodgeIframeTimer = 0;
  host.loco.isPlungeAttack = false;
  cancelAttack(host);
  clearCombatBuffer(host.combat);
  host.combat.deathAnimTimer = 0;
}

export function setBlockingAction(host: CombatHost, blocking: boolean): void {
  const c = host.combat;
  if (host.state.isDead) {
    c.blockInputHeld = false;
    host.state.isBlocking = false;
    host.state.isParryWindow = false;
    return;
  }

  const risingEdge = blocking && !c.blockInputHeld;
  c.blockInputHeld = blocking;

  if (risingEdge) {
    if (host.state.isDodging || c.staggerTimer > 0) {
      bufferCombatAction(c, 'parry');
    } else if (host.state.isAttacking) {
      const progress = c.attackTimer / Math.max(0.01, c.attackDuration);
      if (progress >= ATTACK_CANCEL_PROGRESS) {
        cancelAttack(host);
        executeParryStart(host);
      } else {
        bufferCombatAction(c, 'parry');
      }
    } else {
      executeParryStart(host);
    }
  }

  if (!blocking) {
    c.parryTimer = 0;
    host.state.isParryWindow = false;
    host.state.isBlocking = false;
  } else if (!host.state.isAttacking && !host.state.isDodging && c.staggerTimer <= 0) {
    host.state.isBlocking = true;
  }
}

export function executeDodge(
  host: CombatHost,
  dirInput?: { forward: number; right: number }
): boolean {
  if (!spendStaminaWithDebt(host, PLAYER_CONSTANTS.dodgeStamina, 0.55)) {
    return false;
  }

  const c = host.combat;
  const loco = host.loco;
  host.state.isBlocking = false;
  host.state.isParryWindow = false;
  c.parryTimer = 0;
  c.comboWindowTimer = 0;

  const fwd = dirInput ? dirInput.forward : loco.lastMoveInputZ;
  const right = dirInput ? dirInput.right : loco.lastMoveInputX;
  const camYaw = host.getCameraYaw();
  const camFwdX = -Math.sin(camYaw);
  const camFwdZ = -Math.cos(camYaw);
  const camRightX = Math.cos(camYaw);
  const camRightZ = -Math.sin(camYaw);

  const dx = camFwdX * fwd + camRightX * right;
  const dz = camFwdZ * fwd + camRightZ * right;
  const lenSq = dx * dx + dz * dz;

  if (lenSq > 0.01) {
    const invLen = 1 / Math.sqrt(lenSq);
    loco.dodgeDir.set(dx * invLen, 0, dz * invLen);
    if (Math.abs(right) > Math.abs(fwd) + 0.15) {
      loco.rollDirection = right > 0 ? 'right' : 'left';
      host.setFacingYaw(camYaw);
    } else if (fwd < -0.15 && Math.abs(right) <= 0.25) {
      loco.rollDirection = 'back';
      host.setFacingYaw(camYaw);
    } else {
      loco.rollDirection = 'forward';
      host.setFacingYaw(Math.atan2(-loco.dodgeDir.x, -loco.dodgeDir.z));
    }
  } else {
    const fy = host.getFacingYaw();
    loco.rollDirection = 'forward';
    loco.dodgeDir.set(-Math.sin(fy), 0, -Math.cos(fy));
  }

  loco.dodgeTimer = PLAYER_CONSTANTS.dodgeDuration;
  loco.dodgeIframeTimer = PLAYER_CONSTANTS.dodgeIframes;
  loco.rollMidEmitted = false;
  loco.rollLandEmitted = false;
  host.state.isDodging = true;
  const surf = host.terrain.getSurfaceType(host.root.position.x, host.root.position.z);
  host.callbacks.onDodge?.();
  host.callbacks.onRollPhase?.('launch', loco.dodgeDir, surf);
  return true;
}

export function beginAttack(
  host: CombatHost,
  isHeavy: boolean,
  comboIndex: number
): boolean {
  const weapon = host.getActiveWeapon();
  const staminaCost = isHeavy ? weapon.stats.heavyStaminaCost : weapon.stats.staminaCost;
  if (!spendStaminaWithDebt(host, staminaCost, isHeavy ? 0.72 : 0.54)) {
    return false;
  }

  const c = host.combat;
  const stats = host.getComputedStats();
  const profile = getAttackProfile(weapon.weaponClass, isHeavy, comboIndex);
  const effectiveSpeed = Math.max(0.45, weapon.stats.speed * stats.attackSpeedMult);

  host.state.isBlocking = false;
  host.state.isParryWindow = false;
  c.parryTimer = 0;

  const locked = host.getLockedTarget();
  if (locked) {
    const dx = locked.position.x - host.root.position.x;
    const dz = locked.position.z - host.root.position.z;
    if (dx * dx + dz * dz > 0.01) host.setFacingYaw(Math.atan2(-dx, -dz));
  } else if (
    host.state.firstPerson ||
    (Math.abs(host.loco.lastMoveInputX) < 0.08 && Math.abs(host.loco.lastMoveInputZ) < 0.08)
  ) {
    host.setFacingYaw(host.getCameraYaw());
  }

  host.state.isAttacking = true;
  c.attackIsHeavy = isHeavy;
  c.attackComboIndex = comboIndex;
  c.attackProfile = profile;
  c.attackDuration = profile.baseDuration / effectiveSpeed;
  c.attackTimer = 0;
  c.attackSwingEmitted = false;
  c.attackLungeApplied = false;
  c.plungeSwingTimer = 0;
  host.setActiveSwing(null);
  c.swingHitCounter += 1;
  return true;
}

function beginPlungeAttack(host: CombatHost, isHeavy: boolean): boolean {
  if (host.loco.isPlungeAttack) return false;
  const weapon = host.getActiveWeapon();
  const cost = isHeavy ? weapon.stats.heavyStaminaCost : weapon.stats.staminaCost;
  if (!spendStaminaWithDebt(host, cost, 0.65)) return false;

  const c = host.combat;
  host.loco.isPlungeAttack = true;
  host.loco.airVelocityY = PLUNGE_VELOCITY_Y;
  host.state.isBlocking = false;
  host.state.isParryWindow = false;
  c.parryTimer = 0;

  host.state.isAttacking = true;
  c.attackIsHeavy = true;
  c.attackComboIndex = 0;
  c.attackProfile = getAttackProfile(weapon.weaponClass, true, 0);
  c.attackDuration = 0.68;
  c.attackTimer = 0.24;
  c.attackSwingEmitted = true;
  c.attackLungeApplied = true;
  c.plungeSwingTimer = 0;
  host.setActiveSwing(null);
  return true;
}

export function triggerLightAction(host: CombatHost): boolean {
  if (host.state.isDead) return false;
  if (host.loco.isJumping && host.loco.airOffsetY > PLUNGE_MIN_AIR_Y) {
    return beginPlungeAttack(host, false);
  }
  if (host.state.isDodging || host.combat.staggerTimer > 0 || host.state.isAttacking) {
    bufferCombatAction(host.combat, 'light');
    return true;
  }
  const nextCombo = host.combat.comboWindowTimer > 0 ? (host.combat.attackComboIndex + 1) % 3 : 0;
  return beginAttack(host, false, nextCombo);
}

export function triggerHeavyAction(host: CombatHost): boolean {
  if (host.state.isDead) return false;
  if (host.loco.isJumping && host.loco.airOffsetY > PLUNGE_MIN_AIR_Y) {
    return beginPlungeAttack(host, true);
  }
  if (host.state.isDodging || host.combat.staggerTimer > 0 || host.state.isAttacking) {
    bufferCombatAction(host.combat, 'heavy');
    return true;
  }
  return beginAttack(host, true, 0);
}

export function triggerDodgeAction(
  host: CombatHost,
  dirInput?: { forward: number; right: number }
): boolean {
  if (host.state.isDead) return false;
  if (host.state.isDodging || host.combat.staggerTimer > 0.15) {
    bufferCombatAction(host.combat, 'dodge', dirInput);
    return true;
  }
  if (host.state.isAttacking) {
    const progress = host.combat.attackTimer / Math.max(0.01, host.combat.attackDuration);
    if (progress < ATTACK_CANCEL_PROGRESS) {
      bufferCombatAction(host.combat, 'dodge', dirInput);
      return true;
    }
    cancelAttack(host);
  }
  return executeDodge(host, dirInput);
}

export function consumeBufferedCombatAction(
  host: CombatHost,
  fromHeavy = false,
  prevCombo = 0
): boolean {
  const c = host.combat;
  if (!c.bufferedAction || c.bufferTimer <= 0) return false;
  const action = c.bufferedAction;
  const dodgeDir = c.bufferedDodgeDir;
  clearCombatBuffer(c);

  switch (action) {
    case 'dodge':
      return executeDodge(host, dodgeDir);
    case 'parry':
      return executeParryStart(host);
    case 'heavy':
      return beginAttack(host, true, 0);
    case 'light':
      return beginAttack(host, false, fromHeavy ? 0 : (prevCombo + 1) % 3);
  }
}

export function handlePlungeLandImpact(host: CombatHost): void {
  const weapon = host.getActiveWeapon();
  const stats = host.getComputedStats();
  host.combat.swingHitCounter += 1;

  const plungeSwing = buildPlungeSwingInfo({
    hitId: host.combat.swingHitCounter,
    weapon,
    state: host.state,
    stats,
    origin: host.root.position,
    forward: host.getForwardVector(new THREE.Vector3()),
  });

  host.setActiveSwing(plungeSwing);
  host.combat.plungeSwingTimer = 0.16;
  host.combat.attackTimer = host.combat.attackDuration * 0.54;
  host.addCameraShake(0.26);
  host.callbacks.onSwing?.(weapon.weaponClass, true, plungeSwing);
  host.callbacks.onPlungeLand?.(
    host.root.position.clone(),
    plungeSwing.damage,
    plungeSwing.poiseDamage
  );
}

export function applyTakeDamage(
  host: CombatHost,
  rawDamage: number,
  attackerPos?: THREE.Vector3,
  poiseHit = 20
): DamageOutcome {
  const c = host.combat;
  const attackProgress =
    host.state.isAttacking && c.attackProfile
      ? clamp(c.attackTimer / Math.max(0.01, c.attackDuration), 0, 1)
      : 0;

  const res = resolveTakeDamage({
    state: host.state,
    stats: host.getComputedStats(),
    activeWeapon: host.getActiveWeapon(),
    playerPos: host.root.position,
    facingYaw: host.getFacingYaw(),
    dodgeIframeTimer: host.loco.dodgeIframeTimer,
    isAttacking: host.state.isAttacking,
    attackIsHeavy: c.attackIsHeavy,
    attackProgress,
    attackProfile: c.attackProfile,
    rawDamage,
    attackerPos,
    poiseHit,
  });

  host.setLastDamageTaken(res.damageTaken);
  if (res.cameraShake > 0) host.addCameraShake(res.cameraShake);
  if (res.staminaRegenDelay !== undefined) host.loco.staminaRegenDelay = res.staminaRegenDelay;
  if (res.parried) {
    c.parryTimer = 0;
    c.parryFlashTimer = 0.42;
  }
  if (res.hitFlash) c.hitFlashTimer = 0.24;
  if (res.died) {
    enterDeathState(host);
    return 'dead';
  }
  if (res.staggered) {
    c.staggerTimer = res.staggerSec;
    cancelAttack(host);
    host.state.isBlocking = false;
    host.state.isParryWindow = false;
  }
  return res.outcome;
}

export function tickAttackState(
  host: CombatHost,
  dt: number,
  stats: ComputedPlayerStats
): void {
  const c = host.combat;

  if (c.plungeSwingTimer > 0) {
    c.plungeSwingTimer = Math.max(0, c.plungeSwingTimer - dt);
    const swing = host.getActiveSwing();
    if (swing && c.plungeSwingTimer > 0) {
      swing.origin.copy(host.root.position);
      host.getForwardVector(swing.forward);
    } else {
      host.setActiveSwing(null);
    }
  }

  if (!host.state.isAttacking || !c.attackProfile) {
    if (c.plungeSwingTimer <= 0) host.setActiveSwing(null);
    return;
  }

  // Hold plunge pose mid-dive until ground impact advances the slam follow-through
  if (host.loco.isPlungeAttack && host.loco.isJumping) {
    c.attackTimer = c.attackDuration * 0.36;
    return;
  }

  const profile = c.attackProfile;
  c.attackTimer += dt;
  const progress = c.attackTimer / Math.max(0.01, c.attackDuration);

  if (!c.attackLungeApplied && progress >= profile.activeStart * 0.6) {
    c.attackLungeApplied = true;
    const fy = host.getFacingYaw();
    host.velocity.x = -Math.sin(fy) * profile.lungeSpeed;
    host.velocity.z = -Math.cos(fy) * profile.lungeSpeed;
  }

  if (c.plungeSwingTimer <= 0) {
    if (progress >= profile.activeStart && progress <= profile.activeEnd) {
      const weapon = host.getActiveWeapon();
      if (!c.attackSwingEmitted) {
        c.attackSwingEmitted = true;
        const swing = buildActiveSwingInfo({
          hitId: c.swingHitCounter,
          isHeavy: c.attackIsHeavy,
          comboIndex: c.attackComboIndex,
          weapon,
          profile,
          state: host.state,
          stats,
          origin: host.root.position,
          forward: host.getForwardVector(new THREE.Vector3()),
        });
        host.setActiveSwing(swing);
        if (c.attackIsHeavy) host.addCameraShake(0.14);
        host.callbacks.onSwing?.(weapon.weaponClass, c.attackIsHeavy, swing);
      } else {
        const swing = host.getActiveSwing();
        if (swing) {
          swing.origin.copy(host.root.position);
          host.getForwardVector(swing.forward);
        }
      }
    } else {
      host.setActiveSwing(null);
    }
  }

  // Input buffer cancel window (progress >= 0.56; heavy recovery allows Light chaining!)
  if (c.plungeSwingTimer <= 0 && c.bufferedAction && c.bufferTimer > 0) {
    const isChain = c.bufferedAction === 'light' || c.bufferedAction === 'heavy';
    const cancelThreshold =
      isChain && c.attackIsHeavy
        ? Math.max(ATTACK_CANCEL_PROGRESS, profile.activeEnd)
        : ATTACK_CANCEL_PROGRESS;
    if (progress >= cancelThreshold && (!isChain || c.attackSwingEmitted)) {
      const wasHeavy = c.attackIsHeavy;
      const lastCombo = c.attackComboIndex;
      cancelAttack(host);
      consumeBufferedCombatAction(host, wasHeavy, lastCombo);
      return;
    }
  }

  if (progress >= 1) {
    const wasHeavy = c.attackIsHeavy;
    const lastCombo = c.attackComboIndex;
    cancelAttack(host);
    if (c.bufferedAction && c.bufferTimer > 0) {
      consumeBufferedCombatAction(host, wasHeavy, lastCombo);
      return;
    }
    c.comboWindowTimer = wasHeavy ? 0.52 : 0.65;
  }
}
