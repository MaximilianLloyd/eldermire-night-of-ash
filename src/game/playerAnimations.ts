import { applyActionAndStaggerOverlays, applyDeathAnimation } from './animations/actions';
import { applyCombatOverlays } from './animations/combat';
import { applyDodgeRollAnimation, computeBaseLocomotionPose } from './animations/locomotion';
import { clamp, computeLegLowestY } from './animations/math';
import {
  KNIGHT_POSE_SCRATCH,
  REST_HIP_X,
  REST_HIP_Y,
  REST_TORSO_Y,
  ROLL_PIVOT_Y,
  type KnightAnimInput,
  type KnightPoseBuffer,
  type KnightRigHandles,
} from './animations/types';

// =============================================================================
// MEGABONK ANCIENT CURSED KNIGHT — PROCEDURAL ANIMATION ENGINE (COORDINATOR)
// =============================================================================
// 100% deterministic, zero per-frame allocations, mathematically ground-safe.
// Re-exports exact public API while coordinating locomotion, combat, actions,
// ground-safe rig commit, lantern pendulum, cape physics, and first-person.

export { ROLL_PIVOT_Y } from './animations/types';
export type {
  FirstPersonPose,
  FirstPersonRigHandles,
  KnightActionKind,
  KnightAnimInput,
  KnightRigHandles,
  RollDirection,
} from './animations/types';
export {
  applyMegabonkFirstPersonAnimation,
  computeFirstPersonPose,
} from './animations/firstPerson';

function commitKnightPose(
  rig: KnightRigHandles,
  pose: KnightPoseBuffer,
  input: KnightAnimInput
): void {
  const t = input.elapsedTime;

  // --- K. Ground-Safe RollPivot Placement & Banking Floor Compensation ---
  // Exact closed-form leg floor guard guarantees boots & toes NEVER dip below y = 0
  // under ANY squash, stretch, knee bend, heavy slam, interact kneel, or sharp banking lean!
  const scaleX = clamp(pose.scaleX, 0.72, 1.32);
  const scaleY = clamp(pose.scaleY, 0.72, 1.32);
  const scaleZ = clamp(pose.scaleZ, 0.72, 1.32);

  const clampedLeftKnee = Math.min(0, pose.leftKneeX);
  const clampedRightKnee = Math.min(0, pose.rightKneeX);
  const lowestFootRigY = Math.min(
    computeLegLowestY(REST_HIP_Y, pose.leftHipX, clampedLeftKnee),
    computeLegLowestY(REST_HIP_Y, pose.rightHipX, clampedRightKnee)
  );
  // Plant boots cleanly on y = 0 at foot-plant/crouch while strictly preventing any toe dip < 0!
  const groundedDrop = input.isJumping ? 0 : clamp(lowestFootRigY, -0.3, 0.075);
  const requiredRestHeight = ROLL_PIVOT_Y - Math.min(lowestFootRigY, groundedDrop) + 0.008;
  const bankFloorComp = Math.abs(Math.sin(pose.turnBankZ)) * 0.22 * scaleY;
  const pivotY = requiredRestHeight * scaleY + Math.max(0, pose.groundLift) + bankFloorComp;

  rig.rollPivot.position.set(0, pivotY, 0);
  rig.rollPivot.rotation.set(0, 0, pose.turnBankZ);
  rig.rollPivot.scale.set(scaleX, scaleY, scaleZ);

  rig.rigOffsetGroup.position.set(0, -ROLL_PIVOT_Y, 0);
  rig.rigOffsetGroup.rotation.set(0, 0, 0);
  rig.rigOffsetGroup.scale.set(1, 1, 1);

  // --- L. Commit All Articulated Joint Transforms ---
  rig.pelvisGroup.position.set(pose.pelvisX, pose.pelvisY, 0);
  rig.pelvisGroup.rotation.set(pose.pelvisPitch, pose.pelvisYaw, pose.pelvisRoll);

  rig.leftHipPivot.position.set(-REST_HIP_X, REST_HIP_Y, 0);
  rig.rightHipPivot.position.set(REST_HIP_X, REST_HIP_Y, 0);
  rig.leftHipPivot.rotation.set(pose.leftHipX, 0, -pose.pelvisRoll * 0.35);
  rig.rightHipPivot.rotation.set(pose.rightHipX, 0, -pose.pelvisRoll * 0.35);
  rig.leftKneePivot.rotation.set(clampedLeftKnee, 0, 0);
  rig.rightKneePivot.rotation.set(clampedRightKnee, 0, 0);

  rig.torsoPivot.position.set(0, REST_TORSO_Y + pose.breathe * 0.014 * pose.idleFactor, 0);
  rig.torsoPivot.rotation.set(pose.torsoPitch, pose.torsoYaw, pose.torsoRoll);

  rig.headPivot.rotation.set(pose.headPitch, pose.headYaw, pose.headRoll);

  rig.rightShoulderPivot.rotation.set(pose.rightShX, pose.rightShY, pose.rightShZ);
  rig.rightElbowPivot.rotation.set(pose.rightElbX, 0, 0);
  rig.weaponMount.rotation.set(pose.weaponRotX, pose.weaponRotY, pose.weaponRotZ);

  rig.leftShoulderPivot.rotation.set(pose.leftShX, 0, pose.leftShZ);
  rig.leftElbowPivot.rotation.set(pose.leftElbX, 0, 0);
  rig.shieldGroup.rotation.set(pose.shieldRotX, pose.shieldRotY, pose.shieldRotZ);

  // --- M. Hip Lantern Damped Pendulum ---
  const forwardSpeedBillow = clamp(pose.speedRatio * 0.44, 0, 0.78);
  const turnWhip = clamp(input.angularTurnVel * 0.1, -0.45, 0.45);
  const airLanternTrail = input.isJumping ? clamp(-pose.airVelNorm * 0.45, -0.35, 0.55) : 0;

  const lanternRotX =
    pose.sinP * 0.22 * pose.moveBlend +
    Math.sin(t * 1.85) * 0.045 +
    forwardSpeedBillow * 0.36 +
    airLanternTrail;
  const lanternRotZ =
    pose.cosP * 0.14 * pose.moveBlend -
    turnWhip * 0.55 +
    Math.cos(t * 1.3) * 0.03 * pose.idleFactor;
  rig.lanternPivot.rotation.set(lanternRotX, 0, lanternRotZ);

  // --- N. 4-Segment Crimson Cape Secondary Ripple & Turn Whip ---
  const airCapeLift = input.isJumping ? clamp(-pose.airVelNorm * 0.65, -0.22, 0.72) : 0;
  const capeBillow = forwardSpeedBillow + airCapeLift + pose.actionCapeBoost;
  const waveSpeed = 2.8 + pose.speedRatio * 3.6;

  for (let i = 0; i < rig.capeSegments.length; i++) {
    const seg = rig.capeSegments[i];
    const flutter =
      Math.sin(t * waveSpeed - i * 0.9) * (0.065 + capeBillow * 0.19) +
      Math.sin(t * (waveSpeed * 1.95) - i * 1.45) * (0.025 + pose.sprintBlend * 0.04);
    const baseTilt = i === 0 ? 0.14 + capeBillow * 0.68 : capeBillow * 0.24;
    const segTurnWhip =
      turnWhip * (0.34 + i * 0.24) +
      Math.cos(t * 2.1 - i * 0.75) * (0.025 + 0.03 * pose.moveBlend);
    seg.rotation.set(-(baseTilt + flutter), 0, segTurnWhip);
  }
}

export function applyMegabonkKnightAnimation(rig: KnightRigHandles, input: KnightAnimInput): void {
  // Priority 1: Dramatic ground-safe Death Collapse
  if (input.isDead) {
    applyDeathAnimation(rig, input);
    return;
  }

  // Priority 2: Zero ground-clipping 4-way Directional Dodge Roll
  if (input.isDodging) {
    applyDodgeRollAnimation(rig, input);
    return;
  }

  const pose = KNIGHT_POSE_SCRATCH;
  computeBaseLocomotionPose(pose, input);
  applyCombatOverlays(pose, input);
  applyActionAndStaggerOverlays(pose, input);
  commitKnightPose(rig, pose, input);
}
