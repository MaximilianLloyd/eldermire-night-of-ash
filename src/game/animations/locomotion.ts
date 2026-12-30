import {
  bellPulse,
  clamp,
  computeLegLowestY,
  easeInQuad,
  easeOutQuad,
  lerp,
  smoothstep,
} from './math';
import {
  LAND_SQUASH_DURATION,
  REST_HIP_X,
  REST_HIP_Y,
  REST_PELVIS_Y,
  REST_SHIELD_ROT_X,
  REST_SHIELD_ROT_Y,
  REST_SHIELD_ROT_Z,
  REST_TORSO_Y,
  REST_WEAPON_TILT_X,
  ROLL_PIVOT_Y,
  TWO_PI,
  type KnightAnimInput,
  type KnightPoseBuffer,
  type KnightRigHandles,
} from './types';

// =============================================================================
// 1. ZERO-CLIPPING 4-WAY DIRECTIONAL DODGE ROLL SOLVER
// =============================================================================

export function applyDodgeRollAnimation(rig: KnightRigHandles, input: KnightAnimInput): void {
  const p = clamp(input.rollProgress, 0, 1);
  const dir = input.rollDirection;
  const t = input.elapsedTime;

  const LAUNCH_END = 0.14;
  const SPIN_END = 0.82;

  let rollRotX = 0;
  let rollRotY = 0;
  let rollRotZ = 0;
  let pivotY = ROLL_PIVOT_Y;
  let scaleX = 1;
  let scaleY = 1;
  let scaleZ = 1;

  // Limb tuck factor (0 = upright stance, 1 = compact cannonball radius <= 0.56)
  let tuck = 0;
  let launchDive = 0;
  let landAbsorb = 0;
  let inSpin = false;

  if (p < LAUNCH_END) {
    // Phase 1: LAUNCH (0–14%) — crouch squash into compact tucked ball
    const u = p / LAUNCH_END;
    if (u < 0.6) {
      const c = easeOutQuad(u / 0.6);
      scaleX = lerp(1.0, 1.16, c);
      scaleY = lerp(1.0, 0.8, c);
      scaleZ = lerp(1.0, 1.16, c);
      tuck = c * 0.58;
      launchDive = c;
      pivotY = ROLL_PIVOT_Y * scaleY + c * 0.04;
    } else {
      const l = smoothstep(0.6, 1.0, u);
      scaleX = lerp(1.16, 0.84, l);
      scaleY = lerp(0.8, 0.8, l);
      scaleZ = lerp(1.16, 0.8, l);
      tuck = lerp(0.58, 1.0, l);
      launchDive = 1 - l;
      pivotY = lerp(ROLL_PIVOT_Y * 0.8 + 0.04, 0.72, l);
    }
  } else if (p <= SPIN_END) {
    // Phase 2: TUCKED 360° SPIN (14–82%) — parabolic arc peaks at 1.08
    inSpin = true;
    const spinP = (p - LAUNCH_END) / (SPIN_END - LAUNCH_END);
    const arcLift = Math.sin(spinP * Math.PI);
    const spinCurve = lerp(spinP, smoothstep(0, 1, spinP), 0.38);

    tuck = 1.0;
    pivotY = 0.72 + arcLift * 0.36;

    // Compact cannonball scale keeps every vertex (even greathelm horns!) <= 0.56 radius
    scaleX = 0.84 + arcLift * 0.02;
    scaleY = 0.8 - arcLift * 0.02;
    scaleZ = 0.8 - arcLift * 0.02;

    if (dir === 'forward') {
      rollRotX = -spinCurve * TWO_PI;
    } else if (dir === 'back') {
      rollRotX = spinCurve * TWO_PI;
    } else if (dir === 'left') {
      rollRotZ = spinCurve * TWO_PI;
      rollRotX = -arcLift * 0.3;
      rollRotY = arcLift * 0.16;
    } else {
      rollRotZ = -spinCurve * TWO_PI;
      rollRotX = -arcLift * 0.3;
      rollRotY = -arcLift * 0.16;
    }
  } else {
    // Phase 3: LANDING REBOUND (82–100%) — one-knee absorb & spring upright
    const u = (p - SPIN_END) / (1 - SPIN_END);
    if (u < 0.36) {
      const a = smoothstep(0, 0.36, u);
      scaleX = lerp(0.84, 1.15, a);
      scaleY = lerp(0.8, 0.82, a);
      scaleZ = lerp(0.8, 1.15, a);
      tuck = lerp(1.0, 0.14, a);
      landAbsorb = a;
      pivotY = lerp(0.72, ROLL_PIVOT_Y * 0.82 + 0.02, a);
    } else if (u < 0.74) {
      const b = smoothstep(0.36, 0.74, u);
      scaleX = lerp(1.15, 0.96, b);
      scaleY = lerp(0.82, 1.06, b);
      scaleZ = lerp(1.15, 0.96, b);
      tuck = lerp(0.14, 0.0, b);
      landAbsorb = 1 - b;
      pivotY = ROLL_PIVOT_Y * scaleY + Math.sin(b * Math.PI) * 0.035;
    } else {
      const s = smoothstep(0.74, 1.0, u);
      scaleX = lerp(0.96, 1.0, s);
      scaleY = lerp(1.06, 1.0, s);
      scaleZ = lerp(0.96, 1.0, s);
      tuck = 0;
      landAbsorb = 0;
      pivotY = ROLL_PIVOT_Y * scaleY;
    }
  }

  // Center tucked body mass onto rollPivot (0, ROLL_PIVOT_Y, 0)
  const crouchDrop = tuck * 0.32;
  const centerZ = tuck * 0.32;
  const hipY = REST_HIP_Y - crouchDrop;

  rig.pelvisGroup.position.set(0, REST_PELVIS_Y - crouchDrop, centerZ);
  rig.pelvisGroup.rotation.set(
    tuck * 0.24,
    dir === 'left' ? tuck * 0.14 : dir === 'right' ? -tuck * 0.14 : 0,
    dir === 'left' ? launchDive * 0.26 : dir === 'right' ? -launchDive * 0.26 : 0
  );

  rig.leftHipPivot.position.set(-REST_HIP_X, hipY, centerZ);
  rig.rightHipPivot.position.set(REST_HIP_X, hipY, centerZ);

  let leftHipX = lerp(0, 1.98, tuck);
  let rightHipX = lerp(0, 1.84, tuck);
  let leftKneeX = lerp(0, -2.42, tuck);
  let rightKneeX = lerp(0, -2.34, tuck);

  if (landAbsorb > 0.001) {
    leftHipX = lerp(leftHipX, 0.88, landAbsorb);
    leftKneeX = lerp(leftKneeX, -1.28, landAbsorb);
    rightHipX = lerp(rightHipX, -0.26, landAbsorb);
    rightKneeX = lerp(rightKneeX, -0.68, landAbsorb);
  }

  // Closed-form floor guard during upright Launch & Landing phases
  if (!inSpin) {
    const lowestRigY = Math.min(
      computeLegLowestY(hipY, leftHipX, leftKneeX),
      computeLegLowestY(hipY, rightHipX, rightKneeX)
    );
    const minSafePivotY = (ROLL_PIVOT_Y - lowestRigY + 0.015) * scaleY;
    if (pivotY < minSafePivotY) {
      pivotY = minSafePivotY;
    }
  }

  rig.rollPivot.position.set(0, pivotY, 0);
  rig.rollPivot.rotation.set(rollRotX, rollRotY, rollRotZ);
  rig.rollPivot.scale.set(scaleX, scaleY, scaleZ);

  rig.rigOffsetGroup.position.set(0, -ROLL_PIVOT_Y, 0);
  rig.rigOffsetGroup.rotation.set(0, 0, 0);
  rig.rigOffsetGroup.scale.set(1, 1, 1);

  rig.leftHipPivot.rotation.set(leftHipX, 0, -tuck * 0.08);
  rig.rightHipPivot.rotation.set(rightHipX, 0, tuck * 0.08);
  rig.leftKneePivot.rotation.set(leftKneeX, 0, 0);
  rig.rightKneePivot.rotation.set(rightKneeX, 0, 0);

  let divePitch = -0.58 * launchDive;
  let diveRoll = 0;
  if (dir === 'back') {
    divePitch = 0.32 * launchDive;
  } else if (dir === 'left') {
    divePitch = -0.35 * launchDive;
    diveRoll = 0.44 * launchDive;
  } else if (dir === 'right') {
    divePitch = -0.35 * launchDive;
    diveRoll = -0.44 * launchDive;
  }

  const tuckTorsoPitch = dir === 'back' ? -1.42 : -1.52;
  const torsoPitch = tuckTorsoPitch * tuck + divePitch - 0.34 * landAbsorb;
  const torsoRoll =
    diveRoll +
    (dir === 'left' ? 0.14 * tuck : dir === 'right' ? -0.14 * tuck : 0);

  rig.torsoPivot.position.set(0, REST_TORSO_Y - crouchDrop, centerZ);
  rig.torsoPivot.rotation.set(torsoPitch, 0, torsoRoll);

  rig.headPivot.rotation.set(-0.92 * tuck + 0.18 * landAbsorb, 0, -torsoRoll * 0.35);

  const shieldHugX = lerp(0.18, 1.06, tuck) + landAbsorb * 0.58;
  const shieldHugZ = lerp(-0.14, 0.56, tuck) + landAbsorb * 0.35;
  const leftElbX = lerp(0.44, 1.78, tuck) + landAbsorb * 0.42;

  rig.leftShoulderPivot.rotation.set(shieldHugX, 0, shieldHugZ);
  rig.leftElbowPivot.rotation.set(leftElbX, 0, 0);
  rig.shieldGroup.rotation.set(
    REST_SHIELD_ROT_X + 0.16 * tuck,
    REST_SHIELD_ROT_Y + 0.25 * tuck,
    REST_SHIELD_ROT_Z
  );

  const rightArmX = lerp(0.14, 0.96, tuck) + landAbsorb * 0.24;
  const rightArmZ = lerp(0.14, -0.5, tuck) + landAbsorb * 0.18;
  const rightElbX = lerp(0.52, 1.74, tuck) + landAbsorb * 0.28;

  rig.rightShoulderPivot.rotation.set(rightArmX, 0, rightArmZ);
  rig.rightElbowPivot.rotation.set(rightElbX, 0, 0);

  const sideRoll = dir === 'left' || dir === 'right';
  const weaponTuckX = sideRoll ? -0.18 : -0.45;
  const weaponTuckZ = sideRoll ? (dir === 'left' ? -0.25 : 0.25) : -0.72;
  rig.weaponMount.rotation.set(
    lerp(REST_WEAPON_TILT_X, weaponTuckX, tuck),
    0,
    lerp(0, weaponTuckZ, tuck)
  );

  rig.lanternPivot.rotation.set(0.55 * tuck + 0.25 * landAbsorb, 0, 0);

  const sideWhip = dir === 'left' ? -0.42 : dir === 'right' ? 0.42 : 0;
  for (let i = 0; i < rig.capeSegments.length; i++) {
    const seg = rig.capeSegments[i];
    const whipWave = Math.sin(t * 14 - i * 1.1) * 0.14;
    seg.rotation.set(
      -(0.48 + tuck * 0.42 + i * 0.08 + whipWave),
      0,
      sideWhip * (0.35 + i * 0.2)
    );
  }
}

// =============================================================================
// 2. GROUNDED / AIRBORNE LOCOMOTION, JUMP, BANKING & BASE BODY POSE
// =============================================================================

export function computeBaseLocomotionPose(pose: KnightPoseBuffer, input: KnightAnimInput): void {
  const t = input.elapsedTime;
  const walkSpeed = Math.max(0.5, input.walkSpeed || 7.4);
  const speedRatio = clamp(input.speed / walkSpeed, 0, 1.85);
  const moveBlend = smoothstep(0.03, 0.22, speedRatio);
  const sprintBlend = input.isSprinting
    ? clamp(smoothstep(0.58, 1.22, speedRatio) * 0.72 + 0.28 * moveBlend, 0, 1)
    : smoothstep(1.12, 1.58, speedRatio) * 0.45;
  const waterDamp = input.inWater ? 0.62 : 1.0;

  const phase = input.stridePhase;
  const cosP = Math.cos(phase);
  const sinP = Math.sin(phase);
  const absSinP = Math.abs(sinP);

  // --- A. Grounded Locomotion: Double-Frequency Bounce + Squash & Stretch ---
  const hopEased = Math.pow(absSinP, 0.72);
  const impactPulse = Math.pow(1 - absSinP, 2.2);

  const strideHopAmp = (0.09 + 0.065 * sprintBlend) * moveBlend * waterDamp;
  const groundLift = input.isJumping ? 0.06 : hopEased * strideHopAmp;

  const idleFactor = (1 - moveBlend) * (input.isJumping ? 0 : 1);
  const breathe = Math.sin(t * 2.45);
  const weightShift = Math.sin(t * 1.18) * idleFactor;

  const strideScaleYDelta = (-0.1 * impactPulse + 0.07 * hopEased) * moveBlend * waterDamp;
  const strideScaleXZDelta = (0.06 * impactPulse - 0.04 * hopEased) * moveBlend * waterDamp;

  let scaleX = 1 + strideScaleXZDelta - breathe * 0.008 * idleFactor;
  let scaleY = 1 + strideScaleYDelta + breathe * 0.016 * idleFactor;
  let scaleZ = 1 + strideScaleXZDelta - breathe * 0.008 * idleFactor;

  // --- B. Jump / Air-Strafe & Landing Touchdown Squash ---
  const airVelNorm = clamp(input.airVelocityY / 9.5, -1, 1);
  let airTiltPitch = 0;

  if (input.isJumping) {
    if (airVelNorm >= 0) {
      const rise = easeOutQuad(airVelNorm);
      scaleY = lerp(1.02, 1.15, rise);
      scaleX = lerp(0.99, 0.9, rise);
      scaleZ = lerp(0.99, 0.9, rise);
      airTiltPitch = -0.14 * moveBlend - 0.08 * rise;
    } else {
      const fall = easeInQuad(-airVelNorm);
      scaleY = lerp(1.02, 1.09, fall);
      scaleX = lerp(0.99, 0.95, fall);
      scaleZ = lerp(0.99, 0.95, fall);
      airTiltPitch = 0.08 * fall - 0.1 * moveBlend;
    }
  } else if (input.landSquashTimer > 0) {
    const lp = 1 - clamp(input.landSquashTimer / LAND_SQUASH_DURATION, 0, 1);
    let lScaleY = 1;
    let lScaleXZ = 1;
    if (lp < 0.44) {
      const s = Math.sin((lp / 0.44) * Math.PI * 0.72);
      lScaleY = 1 - 0.19 * s;
      lScaleXZ = 1 + 0.15 * s;
    } else {
      const r = (lp - 0.44) / 0.56;
      const bounce = Math.sin(r * Math.PI);
      lScaleY = 1 + 0.065 * bounce;
      lScaleXZ = 1 - 0.04 * bounce;
    }
    scaleY *= lScaleY;
    scaleX *= lScaleXZ;
    scaleZ *= lScaleXZ;
  }

  // --- C. Dynamic Turn Banking ---
  const bankStrength = (0.35 + 0.65 * moveBlend + 0.38 * sprintBlend) * (input.isJumping ? 1.15 : 1.0);
  const turnBankZ = clamp(input.angularTurnVel * 0.056 * bankStrength, -0.34, 0.34);

  // --- D. Articulated High-Knee Chunky Legs ---
  let leftHipX = 0;
  let rightHipX = 0;
  let leftKneeX = -0.05 * idleFactor - Math.max(0, -breathe) * 0.03 * idleFactor;
  let rightKneeX = -0.05 * idleFactor - Math.max(0, -breathe) * 0.03 * idleFactor;

  if (input.isJumping) {
    if (airVelNorm >= 0) {
      const rise = easeOutQuad(airVelNorm);
      leftHipX = lerp(0.88, 1.32, rise);
      leftKneeX = lerp(-1.25, -1.72, rise);
      rightHipX = lerp(0.28, 0.48, rise);
      rightKneeX = lerp(-0.82, -1.08, rise);
    } else {
      const fall = easeOutQuad(-airVelNorm);
      leftHipX = lerp(0.88, 0.52, fall);
      leftKneeX = lerp(-1.25, -0.68, fall);
      rightHipX = lerp(0.28, 0.14, fall);
      rightKneeX = lerp(-0.82, -0.42, fall);
    }
  } else {
    const hipAmp = (0.64 + 0.34 * sprintBlend) * moveBlend * (input.inWater ? 1.12 : 1.0);
    const kneeSwingAmp = (1.12 + 0.42 * sprintBlend) * moveBlend * (input.inWater ? 1.18 : 1.0);

    const leftSwingLift = Math.max(0, -sinP);
    const rightSwingLift = Math.max(0, sinP);

    leftHipX = cosP * hipAmp + leftSwingLift * 0.36 * moveBlend;
    rightHipX = -cosP * hipAmp + rightSwingLift * 0.36 * moveBlend;

    const leftPlantBend = Math.max(0, cosP) * impactPulse * 0.24 * moveBlend;
    const rightPlantBend = Math.max(0, -cosP) * impactPulse * 0.24 * moveBlend;
    const leftTrailBend = Math.max(0, -cosP) * 0.28 * moveBlend;
    const rightTrailBend = Math.max(0, cosP) * 0.28 * moveBlend;

    leftKneeX -= leftSwingLift * kneeSwingAmp + leftPlantBend + leftTrailBend;
    rightKneeX -= rightSwingLift * kneeSwingAmp + rightPlantBend + rightTrailBend;

    if (input.landSquashTimer > 0) {
      const lp = 1 - clamp(input.landSquashTimer / LAND_SQUASH_DURATION, 0, 1);
      const landDip = bellPulse(lp, 0, 0.58);
      leftHipX += 0.55 * landDip;
      rightHipX += 0.42 * landDip;
      leftKneeX -= 0.98 * landDip;
      rightKneeX -= 0.88 * landDip;
    }
  }

  // --- E. Pelvis Swagger & Torso Counter-Twist ---
  const pelvisX = weightShift * 0.025;
  const pelvisYaw = cosP * (0.14 + 0.09 * sprintBlend) * moveBlend * (input.isJumping ? 0.3 : 1);
  const pelvisRoll =
    cosP * (0.09 + 0.06 * sprintBlend) * moveBlend * (input.isJumping ? 0.2 : 1) +
    weightShift * 0.036;

  const torsoPitch =
    -(0.1 + 0.24 * sprintBlend) * moveBlend -
    hopEased * 0.05 * moveBlend +
    airTiltPitch;
  const torsoYaw =
    -cosP * (0.2 + 0.14 * sprintBlend) * moveBlend * (input.isJumping ? 0.35 : 1);
  const torsoRoll = -pelvisRoll * 0.48;

  // --- F. Bold Opposite Arm Pump & Dynamic Weapon Momentum ---
  const armPumpAmp = (0.48 + 0.38 * sprintBlend) * moveBlend * (input.isJumping ? 0.25 : 1);
  const waterArmRaise = input.inWater ? 0.34 : 0;

  const rightShX =
    0.16 +
    waterArmRaise -
    cosP * armPumpAmp +
    (input.isJumping ? (airVelNorm > 0 ? 0.42 * airVelNorm : 0.28 * -airVelNorm) : 0) +
    Math.sin(t * 1.65) * 0.03 * idleFactor;
  const rightShZ =
    0.15 +
    0.08 * sprintBlend * moveBlend +
    (input.isJumping ? 0.26 : 0) +
    Math.cos(t * 1.35) * 0.025 * idleFactor;
  const rightElbX =
    0.54 +
    Math.max(0, -cosP) * 0.32 * moveBlend +
    0.26 * sprintBlend * moveBlend +
    waterArmRaise * 0.4;

  const weaponRotX =
    REST_WEAPON_TILT_X -
    sinP * 0.12 * moveBlend -
    0.16 * sprintBlend * moveBlend +
    Math.sin(t * 1.9) * 0.035 * idleFactor;
  const weaponRotZ =
    clamp(-input.angularTurnVel * 0.035, -0.22, 0.22) +
    Math.cos(t * 1.25) * 0.03 * idleFactor;

  const leftShX =
    0.2 +
    waterArmRaise +
    cosP * armPumpAmp * 0.82 +
    (input.isJumping ? (airVelNorm > 0 ? 0.58 * airVelNorm : 0.34 * -airVelNorm) : 0) +
    Math.sin(t * 2.45) * 0.025 * idleFactor;
  const leftShZ = -0.15 - (input.isJumping ? 0.22 : 0);
  const leftElbX =
    0.46 +
    Math.max(0, cosP) * 0.28 * moveBlend +
    0.22 * sprintBlend * moveBlend +
    waterArmRaise * 0.35;

  const headPitch =
    clamp(-torsoPitch * 0.45, -0.22, 0.28) -
    hopEased * 0.07 * moveBlend +
    breathe * 0.02 * idleFactor;
  const headYaw =
    (Math.sin(t * 0.85) * 0.085 + Math.sin(t * 0.37) * 0.045) * idleFactor -
    torsoYaw * 0.35 +
    clamp(input.angularTurnVel * 0.04, -0.24, 0.24);
  const headRoll = -turnBankZ * 0.28;

  // Write complete pose state (no stale fields from previous frames)
  pose.speedRatio = speedRatio;
  pose.moveBlend = moveBlend;
  pose.sprintBlend = sprintBlend;
  pose.idleFactor = idleFactor;
  pose.breathe = breathe;
  pose.airVelNorm = airVelNorm;
  pose.cosP = cosP;
  pose.sinP = sinP;
  pose.turnBankZ = turnBankZ;
  pose.groundLift = groundLift;
  pose.actionCapeBoost = 0;

  pose.scaleX = scaleX;
  pose.scaleY = scaleY;
  pose.scaleZ = scaleZ;

  pose.leftHipX = leftHipX;
  pose.rightHipX = rightHipX;
  pose.leftKneeX = leftKneeX;
  pose.rightKneeX = rightKneeX;

  pose.pelvisX = pelvisX;
  pose.pelvisY = REST_PELVIS_Y;
  pose.pelvisPitch = 0;
  pose.pelvisYaw = pelvisYaw;
  pose.pelvisRoll = pelvisRoll;

  pose.torsoPitch = torsoPitch;
  pose.torsoYaw = torsoYaw;
  pose.torsoRoll = torsoRoll;

  pose.headPitch = headPitch;
  pose.headYaw = headYaw;
  pose.headRoll = headRoll;

  pose.rightShX = rightShX;
  pose.rightShY = 0;
  pose.rightShZ = rightShZ;
  pose.rightElbX = rightElbX;

  pose.weaponRotX = weaponRotX;
  pose.weaponRotY = 0;
  pose.weaponRotZ = weaponRotZ;

  pose.leftShX = leftShX;
  pose.leftShZ = leftShZ;
  pose.leftElbX = leftElbX;

  pose.shieldRotX = REST_SHIELD_ROT_X;
  pose.shieldRotY = REST_SHIELD_ROT_Y;
  pose.shieldRotZ = REST_SHIELD_ROT_Z;
}
