import {
  bellPulse,
  clamp,
  easeOutBack,
  lerp,
  sampleSwing3,
  smoothstep,
  trapezoidBlend,
} from './math';
import {
  FP_LEFT_REST_X,
  FP_LEFT_REST_Y,
  FP_LEFT_REST_Z,
  FP_POSE_SCRATCH,
  FP_RIGHT_REST_X,
  FP_RIGHT_REST_Y,
  FP_RIGHT_REST_Z,
  FP_WEAPON_REST_X,
  FP_WEAPON_REST_Y,
  FP_WEAPON_REST_Z,
  LAND_SQUASH_DURATION,
  PARRY_FLASH_DURATION,
  STAGGER_DURATION,
  type FirstPersonPose,
  type FirstPersonRigHandles,
  type KnightAnimInput,
} from './types';

// =============================================================================
// BOUNCY MEGABONK FIRST-PERSON VIEWMODEL SOLVER
// =============================================================================

export function computeFirstPersonPose(
  input: KnightAnimInput,
  out: FirstPersonPose = FP_POSE_SCRATCH
): FirstPersonPose {
  const t = input.elapsedTime;
  const walkSpeed = Math.max(0.5, input.walkSpeed || 7.4);
  const speedRatio = clamp(input.speed / walkSpeed, 0, 1.85);
  const moveBlend = smoothstep(0.03, 0.22, speedRatio);
  const sprintBlend = input.isSprinting
    ? clamp(smoothstep(0.58, 1.22, speedRatio) * 0.72 + 0.28 * moveBlend, 0, 1)
    : 0;

  let rX = FP_RIGHT_REST_X;
  let rY = FP_RIGHT_REST_Y;
  let rZ = FP_RIGHT_REST_Z;
  let rRotX = 0;
  let rRotY = 0;
  let rRotZ = 0;

  let wRotX = FP_WEAPON_REST_X;
  let wRotY = FP_WEAPON_REST_Y;
  let wRotZ = FP_WEAPON_REST_Z;

  let lX = FP_LEFT_REST_X;
  let lY = FP_LEFT_REST_Y;
  let lZ = FP_LEFT_REST_Z;
  let lRotX = 0.06;
  let lRotY = 0.18;
  let lRotZ = -0.08;

  // Death drops both arms cleanly out of frame
  if (input.isDead) {
    const fall = smoothstep(0, 0.75, Math.max(0, input.deathAnimTimer));
    out.rightPosX = rX + 0.12 * fall;
    out.rightPosY = rY - 0.58 * fall;
    out.rightPosZ = rZ + 0.16 * fall;
    out.rightRotX = -0.95 * fall;
    out.rightRotY = 0;
    out.rightRotZ = -0.45 * fall;
    out.weaponRotX = wRotX;
    out.weaponRotY = wRotY;
    out.weaponRotZ = wRotZ;
    out.leftPosX = lX - 0.1 * fall;
    out.leftPosY = lY - 0.55 * fall;
    out.leftPosZ = lZ + 0.14 * fall;
    out.leftRotX = -0.75 * fall;
    out.leftRotY = lRotY;
    out.leftRotZ = 0.35 * fall;
    return out;
  }

  // --- A. Expressive Figure-8 Megabonk Walk / Sprint Bob & Idle Breath ---
  const phase = input.stridePhase;
  const idleFactor = 1 - moveBlend;
  const breathY = Math.sin(t * 2.4) * 0.009 * idleFactor;
  const breathX = Math.cos(t * 1.2) * 0.006 * idleFactor;

  const bobAmp = (0.026 + 0.018 * sprintBlend) * moveBlend * (input.isJumping ? 0.15 : 1);
  const fig8X = Math.cos(phase) * bobAmp;
  const fig8Y = (Math.abs(Math.sin(phase)) - 0.5) * bobAmp * 1.45;
  const fig8Z = Math.sin(phase * 2) * bobAmp * 0.45;

  rX += fig8X + breathX;
  rY += fig8Y + breathY;
  rZ += fig8Z;
  rRotZ += -fig8X * 2.4;
  rRotX += fig8Y * 1.6;

  // Stylish forward-canted sprint hold
  if (sprintBlend > 0.001 && !input.isAttacking && input.blockBlend < 0.25) {
    rX -= 0.06 * sprintBlend;
    rY -= 0.03 * sprintBlend;
    rZ += 0.04 * sprintBlend;
    rRotX -= 0.22 * sprintBlend;
    rRotY += 0.32 * sprintBlend;
    rRotZ += 0.24 * sprintBlend;
  }

  // Counter-phase shield bob
  lX -= fig8X * 0.85 + breathX;
  lY -= fig8Y * 0.75 - breathY;
  lZ -= fig8Z * 0.6;
  lRotZ += fig8X * 1.8;

  // --- B. Turn Sway & Momentum Lag ---
  const sway = clamp(input.angularTurnVel * 0.016, -0.09, 0.09);
  rX -= sway;
  rRotY -= sway * 1.8;
  rRotZ += sway * 2.2;
  wRotZ += sway * 1.6;

  lX -= sway * 0.8;
  lRotY -= sway * 1.5;
  lRotZ += sway * 1.8;

  // --- C. Jump Inertia & Landing Thump ---
  if (input.isJumping) {
    const airShift = clamp(-input.airVelocityY * 0.008, -0.075, 0.085);
    rY += airShift;
    rRotX += airShift * 1.8;
    lY += airShift * 0.9;
    lRotX += airShift * 1.4;
  } else if (input.landSquashTimer > 0) {
    const lp = 1 - clamp(input.landSquashTimer / LAND_SQUASH_DURATION, 0, 1);
    const thump = Math.sin(lp * Math.PI) * (1 - lp * 0.35);
    const rebound = bellPulse(lp, 0.55, 1.0);
    const dy = -0.075 * thump + 0.025 * rebound;
    rY += dy;
    rRotX += dy * 2.2;
    lY += dy * 0.9;
  }

  // --- D. 4-Way Dodge Roll Tilt & Tuck ---
  if (input.isDodging) {
    const rp = clamp(input.rollProgress, 0, 1);
    const tuck = Math.sin(rp * Math.PI);
    const dir = input.rollDirection;
    const tiltZ = dir === 'left' ? 0.52 : dir === 'right' ? -0.52 : 0.14;
    const pitchX = dir === 'forward' ? -0.58 : dir === 'back' ? 0.42 : -0.25;

    rX -= 0.12 * tuck;
    rY -= 0.18 * tuck;
    rZ += 0.1 * tuck;
    rRotX += pitchX * tuck;
    rRotZ += tiltZ * tuck;

    lX += 0.14 * tuck;
    lY -= 0.15 * tuck;
    lZ += 0.08 * tuck;
    lRotX += pitchX * 0.7 * tuck;
    lRotZ += tiltZ * tuck;
  }

  // --- E. Punchy Weapon-Class Swings & Heavy Weapon Arts ---
  if (input.isAttacking && !input.isDodging) {
    const p = clamp(input.attackProgress, 0, 1);
    const wc = input.weaponClass;
    const hitIdx = input.attackComboIndex % 3;

    if (input.attackIsHeavy) {
      if (wc === 'polearm' || wc === 'dagger') {
        const a0 = 0.38;
        const a1 = 0.66;
        rX += sampleSwing3(p, a0, a1, 0, 0.12, -0.24, 1.5);
        rY += sampleSwing3(p, a0, a1, 0, -0.06, 0.08, 1.3);
        rZ += sampleSwing3(p, a0, a1, 0, 0.2, -0.44, 1.75);
        rRotX += sampleSwing3(p, a0, a1, 0, 0.22, -0.92, 1.5);
        wRotX += sampleSwing3(p, a0, a1, 0, 0.15, -0.48, 1.4);
      } else if (wc === 'greatsword' || wc === 'axe') {
        const a0 = 0.42;
        const a1 = 0.68;
        rX += sampleSwing3(p, a0, a1, 0, -0.08, -0.22, 1.4);
        rY += sampleSwing3(p, a0, a1, 0, 0.28, -0.28, 1.6);
        rZ += sampleSwing3(p, a0, a1, 0, 0.14, -0.38, 1.6);
        rRotX += sampleSwing3(p, a0, a1, 0, 0.96, -1.52, 1.65);
        rRotY += sampleSwing3(p, a0, a1, 0, -0.18, 0.48, 1.4);
        rRotZ += sampleSwing3(p, a0, a1, 0, -0.36, 0.56, 1.5);
        wRotX += sampleSwing3(p, a0, a1, 0, 0.22, -0.42, 1.5);
      } else {
        const a0 = 0.4;
        const a1 = 0.68;
        rX += sampleSwing3(p, a0, a1, 0, 0.22, -0.56, 1.65);
        rY += sampleSwing3(p, a0, a1, 0, 0.08, -0.12, 1.4);
        rZ += sampleSwing3(p, a0, a1, 0, 0.12, -0.32, 1.5);
        rRotX += sampleSwing3(p, a0, a1, 0, 0.42, -1.05, 1.55);
        rRotY += sampleSwing3(p, a0, a1, 0, -0.62, 1.22, 1.65);
        rRotZ += sampleSwing3(p, a0, a1, 0, -0.78, 1.18, 1.65);
        wRotZ += sampleSwing3(p, a0, a1, 0, -0.35, 0.45, 1.5);
      }
    } else if (hitIdx === 0) {
      const a0 = 0.27;
      const a1 = 0.59;
      if (wc === 'polearm') {
        rX += sampleSwing3(p, a0, a1, 0, 0.08, -0.2, 1.5);
        rZ += sampleSwing3(p, a0, a1, 0, 0.16, -0.36, 1.7);
        rRotX += sampleSwing3(p, a0, a1, 0, 0.18, -0.72, 1.5);
      } else {
        const heavyBias = wc === 'greatsword' || wc === 'axe' ? 1.18 : wc === 'dagger' ? 0.85 : 1.0;
        rX += sampleSwing3(p, a0, a1, 0, 0.14 * heavyBias, -0.46 * heavyBias, 1.65);
        rY += sampleSwing3(p, a0, a1, 0, 0.16 * heavyBias, -0.16 * heavyBias, 1.5);
        rZ -= 0.22 * bellPulse(p, a0, a1);
        rRotX += sampleSwing3(p, a0, a1, 0, 0.56 * heavyBias, -0.94 * heavyBias, 1.6);
        rRotY += sampleSwing3(p, a0, a1, 0, -0.22, 0.92, 1.6);
        rRotZ += sampleSwing3(p, a0, a1, 0, -0.48, 0.98, 1.65);
        wRotZ += sampleSwing3(p, a0, a1, 0, -0.22, 0.36, 1.5);
      }
    } else if (hitIdx === 1) {
      const a0 = 0.25;
      const a1 = 0.57;
      rX += sampleSwing3(p, a0, a1, 0, -0.44, 0.24, 1.65);
      rY += sampleSwing3(p, a0, a1, 0, -0.08, 0.14, 1.5);
      rZ -= 0.24 * bellPulse(p, a0, a1);
      rRotX -= 0.58 * bellPulse(p, a0, a1);
      rRotY += sampleSwing3(p, a0, a1, 0, 0.82, -0.74, 1.65);
      rRotZ += sampleSwing3(p, a0, a1, 0, 0.88, -0.76, 1.65);
      wRotZ += sampleSwing3(p, a0, a1, 0, 0.28, -0.32, 1.5);
    } else {
      const a0 = 0.31;
      const a1 = 0.63;
      rX += sampleSwing3(p, a0, a1, 0, -0.04, -0.24, 1.5);
      rY += sampleSwing3(p, a0, a1, 0, 0.24, -0.22, 1.55);
      rZ += sampleSwing3(p, a0, a1, 0, 0.1, -0.34, 1.65);
      rRotX += sampleSwing3(p, a0, a1, 0, 0.74, -1.26, 1.65);
      rRotZ += sampleSwing3(p, a0, a1, 0, -0.22, 0.48, 1.55);
      wRotX += sampleSwing3(p, a0, a1, 0, 0.18, -0.32, 1.5);
    }
  }

  // --- F. Shield Block Raise & Explosive Parry Bash ---
  const block = clamp(input.blockBlend, 0, 1);
  if (block > 0.001) {
    lX = lerp(lX, -0.19, block);
    lY = lerp(lY, -0.16, block);
    lZ = lerp(lZ, -0.43, block);
    lRotX = lerp(lRotX, 0.02, block);
    lRotY = lerp(lRotY, -0.38, block);
    lRotZ = lerp(lRotZ, -0.16, block);
  }

  if (input.parryFlashTimer > 0) {
    const pf = clamp(input.parryFlashTimer / PARRY_FLASH_DURATION, 0, 1);
    const pp = 1 - pf;
    const bash = easeOutBack(clamp(pp / 0.25, 0, 1), 1.9) * Math.pow(pf, 0.6);
    lX += 0.14 * bash;
    lY += 0.1 * bash;
    lZ -= 0.16 * bash;
    lRotY -= 0.68 * bash;
    lRotZ += 0.34 * bash;
    rZ += 0.05 * bash;
    rRotX += 0.16 * bash;
  }

  // --- G. First-Person Action Overlays ---
  if (input.actionKind !== 'none' && !input.isAttacking && !input.isDodging) {
    const ap = clamp(input.actionProgress, 0, 1);
    if (input.actionKind === 'drink') {
      const lift = trapezoidBlend(ap, 0.22, 0.74);
      const bounce = bellPulse(ap, 0.6, 0.96);
      lX = lerp(lX, -0.06, lift);
      lY = lerp(lY, -0.04, lift) + 0.04 * bounce;
      lZ = lerp(lZ, -0.32, lift);
      lRotX = lerp(lRotX, 0.72, lift);
      lRotZ = lerp(lRotZ, -0.45, lift);
      rY -= 0.1 * lift - 0.03 * bounce;
    } else if (input.actionKind === 'coat') {
      const hold = trapezoidBlend(ap, 0.18, 0.84);
      const sweep = smoothstep(0.2, 0.78, ap);
      rX = lerp(rX, 0.12, hold);
      rY = lerp(rY, -0.22, hold);
      rZ = lerp(rZ, -0.48, hold);
      rRotX = lerp(rRotX, -0.35, hold);
      rRotY = lerp(rRotY, 0.68, hold);
      rRotZ = lerp(rRotZ, 0.92, hold);

      lX = lerp(lX, lerp(-0.08, 0.14, sweep), hold);
      lY = lerp(lY, lerp(-0.26, -0.1, sweep), hold);
      lZ = lerp(lZ, lerp(-0.42, -0.58, sweep), hold);
      lRotX = lerp(lRotX, 0.25, hold);
    } else if (input.actionKind === 'interact') {
      const reach = bellPulse(ap, 0.12, 0.88);
      lX += 0.16 * reach;
      lY += 0.08 * reach;
      lZ -= 0.22 * reach;
      lRotX += 0.32 * reach;
    } else if (input.actionKind === 'levelup') {
      const salute = trapezoidBlend(ap, 0.2, 0.76);
      const pulse = bellPulse(ap, 0.2, 0.82);
      rX = lerp(rX, 0.14, salute);
      rY = lerp(rY, -0.06, salute) + 0.04 * pulse;
      rZ = lerp(rZ, -0.5, salute);
      rRotX = lerp(rRotX, 0.42, salute);
      rRotZ = lerp(rRotZ, -0.18, salute);
      wRotX = lerp(wRotX, 0.15, salute);
      lY += 0.06 * salute;
    } else if (input.actionKind === 'swap') {
      const dip = bellPulse(ap, 0.0, 0.45);
      const draw = bellPulse(ap, 0.32, 0.92);
      rY -= 0.26 * dip - 0.05 * draw;
      rRotX -= 0.52 * dip - 0.28 * draw;
      wRotX += 0.85 * draw;
      wRotZ -= 0.4 * draw;
    }
  }

  // --- H. Hit Stagger Jolt ---
  if (input.staggerTimer > 0) {
    const sf = clamp(input.staggerTimer / STAGGER_DURATION, 0, 1);
    const shake = Math.sin((1 - sf) * Math.PI * 4) * sf;
    rX += 0.06 * sf + 0.03 * shake;
    rY -= 0.06 * sf;
    rZ += 0.08 * sf;
    rRotX += 0.26 * sf;
    rRotZ -= 0.22 * sf;

    lX -= 0.05 * sf + 0.025 * shake;
    lY -= 0.05 * sf;
    lRotZ += 0.2 * sf;
  }

  out.rightPosX = rX;
  out.rightPosY = rY;
  out.rightPosZ = rZ;
  out.rightRotX = rRotX;
  out.rightRotY = rRotY;
  out.rightRotZ = rRotZ;
  out.weaponRotX = wRotX;
  out.weaponRotY = wRotY;
  out.weaponRotZ = wRotZ;
  out.leftPosX = lX;
  out.leftPosY = lY;
  out.leftPosZ = lZ;
  out.leftRotX = lRotX;
  out.leftRotY = lRotY;
  out.leftRotZ = lRotZ;
  return out;
}

export function applyMegabonkFirstPersonAnimation(
  fp: FirstPersonRigHandles,
  input: KnightAnimInput
): void {
  const pose = computeFirstPersonPose(input, FP_POSE_SCRATCH);
  fp.fpRightArm.position.set(pose.rightPosX, pose.rightPosY, pose.rightPosZ);
  fp.fpRightArm.rotation.set(pose.rightRotX, pose.rightRotY, pose.rightRotZ);
  fp.fpWeaponHolder.rotation.set(pose.weaponRotX, pose.weaponRotY, pose.weaponRotZ);
  fp.fpLeftArm.position.set(pose.leftPosX, pose.leftPosY, pose.leftPosZ);
  fp.fpLeftArm.rotation.set(pose.leftRotX, pose.leftRotY, pose.leftRotZ);
}
