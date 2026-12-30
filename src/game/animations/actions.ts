import {
  bellPulse,
  clamp,
  computeLegLowestY,
  easeInQuad,
  lerp,
  smoothstep,
  trapezoidBlend,
} from './math';
import {
  REST_HIP_X,
  REST_HIP_Y,
  REST_PELVIS_Y,
  REST_SHIELD_ROT_X,
  REST_SHIELD_ROT_Y,
  REST_SHIELD_ROT_Z,
  REST_TORSO_Y,
  REST_WEAPON_TILT_X,
  ROLL_PIVOT_Y,
  STAGGER_DURATION,
  type KnightAnimInput,
  type KnightPoseBuffer,
  type KnightRigHandles,
} from './types';

// =============================================================================
// 1. DRAMATIC TWO-STAGE GROUND-SAFE DEATH COLLAPSE
// =============================================================================

export function applyDeathAnimation(rig: KnightRigHandles, input: KnightAnimInput): void {
  const tDeath = Math.max(0, input.deathAnimTimer);

  // Stage 1 (0.00 -> 0.42s): Drop heavily to armored knees
  const s1 = smoothstep(0.0, 0.42, tDeath);
  // Stage 2 (0.42 -> 1.02s): Pitch forward-and-sideways into armored ground slump
  const s2 = smoothstep(0.42, 1.02, tDeath);
  // Subtle heavy armor thud bounce on ground impact (0.86 -> 1.08s)
  const thud = bellPulse(tDeath, 0.86, 1.08);

  const legRelax = smoothstep(0.62, 1.02, tDeath);
  const leftHipX = lerp(0.52 * s1, 0.08, legRelax);
  const rightHipX = lerp(0.42 * s1, -0.04, legRelax);
  const leftKneeX = lerp(-1.82 * s1, -0.42, legRelax);
  const rightKneeX = lerp(-1.74 * s1, -0.32, legRelax);

  const scaleX = 1 + thud * 0.06;
  const scaleY = 1 - thud * 0.07;
  const scaleZ = 1 + thud * 0.05;

  // Closed-form leg floor clearance during Stage 1 kneel -> easeIn drop to 0.30 slump in Stage 2
  const lowestLegRigY = Math.min(
    computeLegLowestY(REST_HIP_Y, leftHipX, leftKneeX),
    computeLegLowestY(REST_HIP_Y, rightHipX, rightKneeX)
  );
  const kneelExactY = Math.max(0.42, (ROLL_PIVOT_Y - lowestLegRigY + 0.025) * scaleY);
  const slumpY = 0.3;
  const pivotY = lerp(kneelExactY, slumpY, easeInQuad(s2)) + thud * 0.025;

  rig.rollPivot.position.set(0, pivotY, 0);
  rig.rollPivot.rotation.set(-1.4 * s2, 0.1 * s2, -0.2 * s2);
  rig.rollPivot.scale.set(scaleX, scaleY, scaleZ);

  rig.rigOffsetGroup.position.set(0, -ROLL_PIVOT_Y, 0);
  rig.rigOffsetGroup.rotation.set(0, 0, 0);
  rig.rigOffsetGroup.scale.set(1, 1, 1);

  rig.pelvisGroup.position.set(0, REST_PELVIS_Y, 0);
  rig.pelvisGroup.rotation.set(-0.12 * s1, 0.06 * s2, -0.06 * s2);

  rig.leftHipPivot.position.set(-REST_HIP_X, REST_HIP_Y, 0);
  rig.rightHipPivot.position.set(REST_HIP_X, REST_HIP_Y, 0);

  rig.leftHipPivot.rotation.set(leftHipX, 0, -0.08 * s2);
  rig.rightHipPivot.rotation.set(rightHipX, 0, 0.12 * s2);
  rig.leftKneePivot.rotation.set(leftKneeX, 0, 0);
  rig.rightKneePivot.rotation.set(rightKneeX, 0, 0);

  rig.torsoPivot.position.set(0, REST_TORSO_Y, 0);
  rig.torsoPivot.rotation.set(lerp(-0.38 * s1, -0.1, s2), 0.12 * s2, -0.08 * s2);

  rig.headPivot.rotation.set(lerp(-0.42 * s1, -0.12, s2), -0.38 * s2, -0.2 * s2);

  rig.leftShoulderPivot.rotation.set(
    lerp(0.18, 0.36, s1) - 0.44 * s2,
    0,
    lerp(-0.14, -0.4, s1) - 0.32 * s2
  );
  rig.leftElbowPivot.rotation.set(lerp(0.44, 0.52, s1) - 0.42 * s2, 0, 0);
  rig.shieldGroup.rotation.set(REST_SHIELD_ROT_X, REST_SHIELD_ROT_Y + 0.3 * s2, REST_SHIELD_ROT_Z);

  rig.rightShoulderPivot.rotation.set(
    lerp(0.14, 0.28, s1) - 0.46 * s2,
    0,
    lerp(0.14, 0.42, s1) + 0.36 * s2
  );
  rig.rightElbowPivot.rotation.set(lerp(0.52, 0.36, s1) - 0.28 * s2, 0, 0);
  rig.weaponMount.rotation.set(lerp(REST_WEAPON_TILT_X, -0.18, s2), 0, -0.35 * s2);

  rig.lanternPivot.rotation.set(0.35 * s1 + 0.85 * s2, 0, 0.22 * s2);

  for (let i = 0; i < rig.capeSegments.length; i++) {
    const seg = rig.capeSegments[i];
    const settle = i === 0 ? -0.18 * s2 : 0.06 * s2;
    seg.rotation.set(settle - 0.14 * s1 * (1 - s2), 0, 0.08 * s2);
  }
}

// =============================================================================
// 2. ACTION OVERLAYS (DRINK / COAT / INTERACT / LEVEL-UP / SWAP) & HIT STAGGER
// =============================================================================

export function applyActionAndStaggerOverlays(
  pose: KnightPoseBuffer,
  input: KnightAnimInput
): void {
  // --- I. Action Overlays (Drink / Coat / Interact / Level-Up / Swap) ---
  if (input.actionKind !== 'none' && !input.isAttacking) {
    const ap = clamp(input.actionProgress, 0, 1);
    const env = trapezoidBlend(ap, 0.16, 0.84);

    if (input.actionKind === 'drink') {
      // Raises left hand up to visor tilt-back + joyful healing bounce
      const tilt = trapezoidBlend(ap, 0.22, 0.72);
      const healBounce = bellPulse(ap, 0.58, 0.96);
      const healSquash = bellPulse(ap, 0.48, 0.68);
      pose.leftShX = lerp(pose.leftShX, 1.92, tilt);
      pose.leftShZ = lerp(pose.leftShZ, 0.46, tilt);
      pose.leftElbX = lerp(pose.leftElbX, 1.78, tilt);
      pose.shieldRotY = lerp(pose.shieldRotY, REST_SHIELD_ROT_Y - 0.55, tilt);
      pose.headPitch += 0.34 * tilt;
      pose.torsoPitch += 0.12 * tilt;
      pose.rightShX = lerp(pose.rightShX, -0.1, env * 0.6);
      pose.rightElbX = lerp(pose.rightElbX, 0.38, env * 0.6);
      pose.scaleY *= 1 - 0.08 * healSquash + 0.1 * healBounce;
      pose.scaleX *= 1 + 0.06 * healSquash - 0.05 * healBounce;
      pose.scaleZ *= 1 + 0.06 * healSquash - 0.05 * healBounce;
      pose.groundLift += healBounce * 0.05;
    } else if (input.actionKind === 'coat') {
      // Sweeps left gauntlet smoothly along raised blade from hilt to tip + ignition pop
      const hold = trapezoidBlend(ap, 0.18, 0.84);
      const sweep = smoothstep(0.2, 0.78, ap);
      const ignitePop = bellPulse(ap, 0.72, 0.94);

      pose.rightShX = lerp(pose.rightShX, 1.18, hold);
      pose.rightShY = lerp(pose.rightShY, 0.32, hold);
      pose.rightShZ = lerp(pose.rightShZ, -0.44, hold);
      pose.rightElbX = lerp(pose.rightElbX, 0.88, hold);
      pose.weaponRotX = lerp(pose.weaponRotX, -0.96, hold);
      pose.weaponRotZ = lerp(pose.weaponRotZ, 0.58, hold);

      pose.leftShX = lerp(pose.leftShX, lerp(1.05, 1.56, sweep), hold);
      pose.leftShZ = lerp(pose.leftShZ, lerp(0.55, 0.92, sweep), hold);
      pose.leftElbX = lerp(pose.leftElbX, lerp(1.22, 0.42, sweep), hold);
      pose.torsoPitch = lerp(pose.torsoPitch, -0.14, hold);
      pose.headPitch = lerp(pose.headPitch, -0.18, hold);
      pose.headYaw = lerp(pose.headYaw, lerp(0.18, -0.22, sweep), hold);

      pose.scaleY *= 1 + 0.07 * ignitePop;
      pose.scaleX *= 1 - 0.04 * ignitePop;
      pose.scaleZ *= 1 - 0.04 * ignitePop;
    } else if (input.actionKind === 'interact') {
      // Reverent kneel-kindle reach for shrines, chests & Elder Seals
      const kneel = trapezoidBlend(ap, 0.24, 0.76);
      const reach = bellPulse(ap, 0.18, 0.84);

      pose.torsoPitch = lerp(pose.torsoPitch, -0.48, kneel);
      pose.headPitch = lerp(pose.headPitch, -0.24, kneel);
      pose.leftShX = lerp(pose.leftShX, 1.18, reach);
      pose.leftShZ = lerp(pose.leftShZ, 0.22, reach);
      pose.leftElbX = lerp(pose.leftElbX, 0.34, reach);
      pose.rightShX = lerp(pose.rightShX, 0.52, kneel * 0.6);

      if (!input.isJumping) {
        const k = kneel * (1 - pose.moveBlend * 0.65);
        pose.leftHipX += 0.62 * k;
        pose.leftKneeX -= 1.05 * k;
        pose.rightHipX -= 0.22 * k;
        pose.rightKneeX -= 0.68 * k;
      }
      pose.scaleY *= 1 - 0.1 * kneel;
      pose.scaleX *= 1 + 0.07 * kneel;
      pose.scaleZ *= 1 + 0.07 * kneel;
    } else if (input.actionKind === 'levelup') {
      // Heroic weapon-skyward salute + rising stretch
      const gather = bellPulse(ap, 0.0, 0.24);
      const salute = trapezoidBlend(ap, 0.2, 0.76);
      const peak = bellPulse(ap, 0.18, 0.84);

      pose.rightShX = lerp(pose.rightShX, 2.94, salute);
      pose.rightShZ = lerp(pose.rightShZ, 0.18, salute);
      pose.rightElbX = lerp(pose.rightElbX, 0.08, salute);
      pose.weaponRotX = lerp(pose.weaponRotX, -0.18, salute);

      pose.leftShX = lerp(pose.leftShX, 0.58, salute);
      pose.leftShZ = lerp(pose.leftShZ, -0.35, salute);
      pose.leftElbX = lerp(pose.leftElbX, 0.92, salute);

      pose.torsoPitch = lerp(pose.torsoPitch, 0.18, salute);
      pose.headPitch = lerp(pose.headPitch, 0.3, salute);

      pose.scaleY *= 1 - 0.12 * gather + 0.13 * peak;
      pose.scaleX *= 1 + 0.09 * gather - 0.06 * peak;
      pose.scaleZ *= 1 + 0.09 * gather - 0.06 * peak;
      pose.groundLift += peak * 0.08;
      pose.actionCapeBoost = peak * 0.55;
    } else if (input.actionKind === 'swap') {
      // Brisk weapon flourish draw
      const dip = bellPulse(ap, 0.0, 0.45);
      const flourish = bellPulse(ap, 0.32, 0.92);
      pose.rightShX = lerp(pose.rightShX, -0.45, dip) + 0.78 * flourish;
      pose.rightShZ = lerp(pose.rightShZ, -0.22, dip) + 0.28 * flourish;
      pose.rightElbX = lerp(pose.rightElbX, 1.28, dip) - 0.32 * flourish;
      pose.weaponRotX += flourish * 1.15 - dip * 0.45;
      pose.weaponRotZ += flourish * 0.55;
      pose.torsoYaw += -0.2 * dip + 0.18 * flourish;
      pose.scaleY *= 1 - 0.05 * dip + 0.05 * flourish;
      pose.scaleX *= 1 + 0.04 * dip - 0.03 * flourish;
      pose.scaleZ *= 1 + 0.04 * dip - 0.03 * flourish;
    }
  }

  // --- J. Visceral Hit Stagger Flinch + Squash Jiggle ---
  if (input.staggerTimer > 0) {
    const sf = clamp(input.staggerTimer / STAGGER_DURATION, 0, 1);
    const jiggle = Math.sin((1 - sf) * Math.PI * 3.5) * sf;

    pose.torsoPitch += 0.38 * sf;
    pose.torsoYaw -= 0.28 * sf;
    pose.torsoRoll += 0.14 * jiggle;
    pose.headPitch += 0.28 * sf;

    pose.rightShX -= 0.44 * sf;
    pose.rightShZ += 0.48 * sf;
    pose.leftShX -= 0.24 * sf;
    pose.leftShZ -= 0.32 * sf;

    pose.scaleY *= 1 - 0.13 * sf + 0.065 * jiggle;
    pose.scaleX *= 1 + 0.11 * sf - 0.05 * jiggle;
    pose.scaleZ *= 1 + 0.11 * sf - 0.05 * jiggle;
  }
}
