import * as THREE from 'three';
import { PLAYER_CONSTANTS } from '../config';
import type { TerrainSystem } from '../terrain';
import {
  EYE_HEIGHT,
  clamp,
  lerp,
  lerpAngle,
  normalizeAngle,
  smoothstep,
  type CameraState,
  type LockedTargetInfo,
  type PlayerInputState,
} from './types';

// =============================================================================
// CAMERA LOOK, LOCK-ON STABILITY & WALL / TERRAIN OBSTRUCTION PULL-IN
// =============================================================================

const MIN_CAM_DIST = 1.35;
const LOCK_YAW_DEADZONE = 0.055; // Ignore tiny mouse yaw drift while locked on
const LOCK_PITCH_DEADZONE = 0.035;
const LOCK_FLICK_UNLOCK_THRESHOLD = 0.56;

export function createCameraState(): CameraState {
  return {
    smoothCamPos: new THREE.Vector3(),
    smoothLookAt: new THREE.Vector3(),
    tmpCamTarget: new THREE.Vector3(),
    tmpLookTarget: new THREE.Vector3(),
    currentCamDist: 4.65,
    cameraInitialized: false,
    cameraShake: 0,
    lockFlickAccum: 0,
  };
}

export interface LookUpdateParams {
  dt: number;
  input: PlayerInputState;
  playerPos: THREE.Vector3;
  firstPerson: boolean;
  isDead: boolean;
  cameraYaw: number;
  cameraPitch: number;
  lockedTarget: LockedTargetInfo | null;
  camState: CameraState;
}

export interface LookUpdateResult {
  cameraYaw: number;
  cameraPitch: number;
  lockedTarget: LockedTargetInfo | null;
}

export function updateLookAndLockOn(params: LookUpdateParams): LookUpdateResult {
  const { dt, input, playerPos, firstPerson, isDead, camState } = params;
  let { cameraYaw, cameraPitch, lockedTarget } = params;

  const sens = 0.0024 * Math.max(0.05, input.sensitivity);
  const ySign = input.invertY ? 1 : -1;
  const rawYawDelta = -input.mouseDeltaX * sens;
  const rawPitchDelta = input.mouseDeltaY * sens * ySign;

  const minPitch = firstPerson ? -1.3 : -1.02;
  const maxPitch = firstPerson ? 1.25 : 0.58;

  if (lockedTarget && !isDead) {
    // Decay strong mouse flick gauge rapidly so normal drift never accumulates
    camState.lockFlickAccum *= Math.exp(-7.5 * dt);

    // Ignore tiny mouse yaw/pitch drift while locked on so mouse never tugs against tracking
    if (Math.abs(rawYawDelta) >= LOCK_YAW_DEADZONE) {
      camState.lockFlickAccum += rawYawDelta;
      if (Math.abs(camState.lockFlickAccum) >= LOCK_FLICK_UNLOCK_THRESHOLD) {
        // Deliberate strong mouse whip unlocks target cleanly
        lockedTarget = null;
        camState.lockFlickAccum = 0;
        cameraYaw = normalizeAngle(cameraYaw + rawYawDelta * 0.65);
      } else {
        // Subtle damped look-ahead offset during strong deliberate mouse sweep
        cameraYaw = normalizeAngle(cameraYaw + rawYawDelta * 0.25);
      }
    }

    if (Math.abs(rawPitchDelta) >= LOCK_PITCH_DEADZONE) {
      cameraPitch = clamp(cameraPitch + rawPitchDelta * 0.35, minPitch, maxPitch);
    }
  } else {
    camState.lockFlickAccum = 0;
    cameraYaw = normalizeAngle(cameraYaw + rawYawDelta);
    cameraPitch = clamp(cameraPitch + rawPitchDelta, minPitch, maxPitch);
  }

  if (lockedTarget && !isDead) {
    const dx = lockedTarget.position.x - playerPos.x;
    const dz = lockedTarget.position.z - playerPos.z;
    const horizDistSq = dx * dx + dz * dz;
    const maxLockDist = PLAYER_CONSTANTS.lockOnRange * 1.25;

    if (horizDistSq > maxLockDist * maxLockDist) {
      lockedTarget = null;
      camState.lockFlickAccum = 0;
    } else if (horizDistSq > 0.09) {
      const horizDist = Math.sqrt(horizDistSq);
      const desiredYaw = Math.atan2(-dx, -dz);
      const targetHeight = lockedTarget.position.y + (lockedTarget.heightOffset ?? 1.2);
      const dy = targetHeight - (playerPos.y + 1.48);
      const desiredPitch = clamp(Math.atan2(dy, horizDist) - 0.14, -0.75, 0.35);

      const trackRate = 1 - Math.exp(-10.5 * dt);
      cameraYaw = lerpAngle(cameraYaw, desiredYaw, trackRate);
      cameraPitch = lerp(cameraPitch, desiredPitch, 1 - Math.exp(-6.5 * dt));
    }
  }

  return { cameraYaw, cameraPitch, lockedTarget };
}

/**
 * Multi-sample ray probe from knight head/shoulder pivot toward desired camera
 * position. Pulls camera cleanly closer whenever steep terrain slopes, world
 * wall/pillar/tree colliders, or custom obstacles sit between knight & camera.
 */
export function resolveCameraObstruction(
  pivotX: number,
  pivotY: number,
  pivotZ: number,
  lookDirX: number,
  lookDirY: number,
  lookDirZ: number,
  desiredDist: number,
  terrain: TerrainSystem,
  obstacleCheck?: (x: number, y: number, z: number) => boolean
): { safeDist: number; minAllowedY: number } {
  let safeDist = desiredDist;
  let minAllowedY = -Infinity;
  const steps = 10;

  for (let i = 1; i <= steps; i++) {
    const frac = i / steps;
    const dist = desiredDist * frac;
    const sx = pivotX - lookDirX * dist;
    const sy = pivotY - lookDirY * dist;
    const sz = pivotZ - lookDirZ * dist;

    // 1. Terrain hillside clearance check
    const groundAtSample = terrain.getHeight(sx, sz) + 0.54;
    if (i === steps) {
      minAllowedY = Math.max(minAllowedY, groundAtSample);
    } else if (sy < groundAtSample - 0.12) {
      safeDist = Math.min(safeDist, Math.max(MIN_CAM_DIST, dist - 0.25));
    }

    // 2. World obstacle collider probe (walls, ruins, pillars, dense trunks)
    if (dist >= 0.72) {
      const col = terrain.resolveCollision(sx, sz, 0.34);
      if (col.collided) {
        const pushDist = Math.hypot(col.x - sx, col.z - sz);
        if (pushDist > 0.04) {
          safeDist = Math.min(safeDist, Math.max(MIN_CAM_DIST, dist - 0.42));
          break;
        }
      }

      // 3. Optional caller-supplied ray/volume obstacle check
      if (obstacleCheck && obstacleCheck(sx, sy, sz)) {
        safeDist = Math.min(safeDist, Math.max(MIN_CAM_DIST, dist - 0.35));
        break;
      }
    }
  }

  return { safeDist, minAllowedY };
}

export interface CameraUpdateParams {
  dt: number;
  camera: THREE.PerspectiveCamera;
  fpRig: THREE.Group;
  terrain: TerrainSystem;
  camState: CameraState;
  playerPos: THREE.Vector3;
  cameraYaw: number;
  cameraPitch: number;
  firstPerson: boolean;
  isDodging: boolean;
  dodgeTimer: number;
  isDead: boolean;
  deathAnimTimer: number;
  isSprinting: boolean;
  isBlocking: boolean;
  smoothSpeed: number;
  stridePhase: number;
  lockedTarget: LockedTargetInfo | null;
  obstacleCheck?: (x: number, y: number, z: number) => boolean;
}

export function updatePlayerCamera(p: CameraUpdateParams): void {
  const { dt, camera, fpRig, terrain, camState, playerPos } = p;

  if (p.firstPerson) {
    const dodgeDip = p.isDodging
      ? -Math.sin((1 - p.dodgeTimer / PLAYER_CONSTANTS.dodgeDuration) * Math.PI) * 0.58
      : 0;
    const deathDip = p.isDead ? -smoothstep(0, 0.85, p.deathAnimTimer) * 1.25 : 0;
    const walkBob =
      !p.isDodging && !p.isDead && p.smoothSpeed > 0.5
        ? Math.sin(p.stridePhase * 2) * 0.045 * clamp(p.smoothSpeed / 8, 0, 1.3)
        : 0;

    camState.tmpCamTarget.set(
      playerPos.x,
      playerPos.y + EYE_HEIGHT + dodgeDip + deathDip + walkBob,
      playerPos.z
    );
    const minFloorY = terrain.getHeight(playerPos.x, playerPos.z) + 0.35;
    if (camState.tmpCamTarget.y < minFloorY) {
      camState.tmpCamTarget.y = minFloorY;
    }

    if (camState.cameraShake > 0.001) {
      const s = camState.cameraShake * 0.12;
      camState.tmpCamTarget.x += (Math.random() - 0.5) * s;
      camState.tmpCamTarget.y += (Math.random() - 0.5) * s;
      camState.tmpCamTarget.z += (Math.random() - 0.5) * s;
    }

    camera.position.copy(camState.tmpCamTarget);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = p.cameraYaw;
    camera.rotation.x = p.cameraPitch;
    camera.rotation.z = p.isDead ? smoothstep(0, 0.85, p.deathAnimTimer) * 0.45 : 0;

    fpRig.position.copy(camera.position);
    fpRig.quaternion.copy(camera.quaternion);
    camState.cameraInitialized = true;
    return;
  }

  // Third-person Gothic Over-the-Shoulder / Centered Camera
  const cosPitch = Math.cos(p.cameraPitch);
  const sinPitch = Math.sin(p.cameraPitch);
  const lookDirX = -Math.sin(p.cameraYaw) * cosPitch;
  const lookDirY = sinPitch;
  const lookDirZ = -Math.cos(p.cameraYaw) * cosPitch;

  const rightX = Math.cos(p.cameraYaw);
  const rightZ = -Math.sin(p.cameraYaw);

  const shoulderOffset = p.lockedTarget ? 0.24 : 0.42;
  const pivotX = playerPos.x + rightX * shoulderOffset;
  const pivotY = playerPos.y + 1.48;
  const pivotZ = playerPos.z + rightZ * shoulderOffset;

  let desiredDist = 4.65;
  if (p.isSprinting) desiredDist = 5.05;
  else if (p.isBlocking || p.lockedTarget) desiredDist = 4.3;

  // Terrain + world obstacle pull-in
  const { safeDist, minAllowedY } = resolveCameraObstruction(
    pivotX,
    pivotY,
    pivotZ,
    lookDirX,
    lookDirY,
    lookDirZ,
    desiredDist,
    terrain,
    p.obstacleCheck
  );

  // Fast pull-in when obstructed; smooth ease-out when clear
  if (!camState.cameraInitialized) {
    camState.currentCamDist = safeDist;
  } else {
    const pullRate = safeDist < camState.currentCamDist ? 20.0 : 6.5;
    camState.currentCamDist = lerp(
      camState.currentCamDist,
      safeDist,
      1 - Math.exp(-pullRate * dt)
    );
  }

  const desiredX = pivotX - lookDirX * camState.currentCamDist;
  let desiredY = pivotY - lookDirY * camState.currentCamDist;
  const desiredZ = pivotZ - lookDirZ * camState.currentCamDist;

  const camGroundY = terrain.getHeight(desiredX, desiredZ) + 0.56;
  desiredY = Math.max(desiredY, camGroundY, minAllowedY);
  camState.tmpCamTarget.set(desiredX, desiredY, desiredZ);

  // Look-at target (frame locked target cleanly when active)
  if (p.lockedTarget && !p.isDead) {
    const targetPos = p.lockedTarget.position;
    const targetY = targetPos.y + (p.lockedTarget.heightOffset ?? 1.2);
    camState.tmpLookTarget.set(
      lerp(pivotX, targetPos.x, 0.42),
      lerp(pivotY + 0.12, targetY, 0.38),
      lerp(pivotZ, targetPos.z, 0.42)
    );
  } else {
    camState.tmpLookTarget.set(
      pivotX + lookDirX * 5.0,
      pivotY + 0.12 + lookDirY * 5.0,
      pivotZ + lookDirZ * 5.0
    );
  }

  if (!camState.cameraInitialized) {
    camState.smoothCamPos.copy(camState.tmpCamTarget);
    camState.smoothLookAt.copy(camState.tmpLookTarget);
    camState.cameraInitialized = true;
  } else {
    const posBlend = 1 - Math.exp(-15.0 * dt);
    const lookBlend = 1 - Math.exp(-17.5 * dt);
    camState.smoothCamPos.lerp(camState.tmpCamTarget, posBlend);
    camState.smoothLookAt.lerp(camState.tmpLookTarget, lookBlend);

    // Final terrain floor guard to guarantee zero ground clip
    const finalGroundY = terrain.getHeight(camState.smoothCamPos.x, camState.smoothCamPos.z) + 0.5;
    if (camState.smoothCamPos.y < finalGroundY) {
      camState.smoothCamPos.y = finalGroundY;
    }
  }

  camera.position.copy(camState.smoothCamPos);
  if (camState.cameraShake > 0.001) {
    const s = camState.cameraShake * 0.24;
    camera.position.x += (Math.random() - 0.5) * s;
    camera.position.y += (Math.random() - 0.5) * s;
    camera.position.z += (Math.random() - 0.5) * s;
  }
  camera.lookAt(camState.smoothLookAt);
}
