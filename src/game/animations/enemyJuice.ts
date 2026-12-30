import {
  ARCHETYPE_PROFILES,
  applyDeadEnemyJuice,
  applyDyingEnemyJuice,
  applyRootHopY,
  clamp,
  evalAttackOvershoot,
  getRigMemory,
  type EnemyJuiceInput,
  type EnemyJuiceRig,
} from './enemyProfiles';

// ============================================================================
// Main Megabonk-Inspired Enemy & Boss Juice Animation Layer
// ============================================================================

/**
 * Layers juicy, Megabonk-inspired squash-and-stretch, rhythmic bounce locomotion,
 * telegraphed wind-up anticipation, explosive strike overshoot, damped hit-recoil
 * jiggle, dizzy stagger wobble, and Ashen Sovereign Phase 2 ember presence cleanly
 * onto an articulated enemy or boss rig.
 *
 * Designed for zero per-frame allocations and deterministic, drift-free layering
 * directly after base limb animation.
 */
export function applyEnemyJuiceAnimation(
  rig: EnemyJuiceRig,
  input: EnemyJuiceInput,
): void {
  const mem = getRigMemory(rig);
  const profile = ARCHETYPE_PROFILES[input.archetype];

  const baseScale =
    Number.isFinite(input.baseScale) && input.baseScale > 0.01
      ? input.baseScale
      : 1;
  const t = Number.isFinite(input.animTime) ? input.animTime : 0;
  const p = clamp(
    Number.isFinite(input.stateProgress) ? input.stateProgress : 0,
    0,
    1,
  );
  const speed = clamp(
    Number.isFinite(input.speedNorm) ? input.speedNorm : 0,
    0,
    1.5,
  );
  const hitTimer =
    Number.isFinite(input.hitFlashTimer) && input.hitFlashTimer > 0
      ? input.hitFlashTimer
      : 0;

  const isQuadruped = input.isQuadruped || profile.locoClass === 'quadruped';
  const isFloating = input.isFloating || profile.locoClass === 'floating';
  const isColossal = profile.locoClass === 'colossal';
  const isAshenPhase2 =
    input.archetype === 'boss_ashen_sovereign' && input.phase >= 2;

  if (input.state === 'dead') {
    applyDeadEnemyJuice(rig, mem, baseScale);
    return;
  }

  if (input.state === 'dying') {
    applyDyingEnemyJuice(rig, mem, baseScale, p, hitTimer);
    return;
  }

  // --------------------------------------------------------------------------
  // Active Alive States: Accumulate multiplicative scale & owned pose channels
  // --------------------------------------------------------------------------
  let sx = 1;
  let sy = 1;
  let sz = 1;

  let bodyOffsetX = 0;
  let bodyOffsetZ = 0;
  let bodyRollZ = 0;
  let headRollZ = 0;
  let rightLegSplayZ = 0;
  let leftLegSplayZ = 0;
  let rootHopY = 0;

  let rArmSx = 1;
  let rArmSy = 1;
  let rArmSz = 1;
  let lArmSx = 1;
  let lArmSy = 1;
  let lArmSz = 1;

  // --------------------------------------------------------------------------
  // 1. State-Specific Expressive Motion
  // --------------------------------------------------------------------------
  switch (input.state) {
    case 'idle': {
      if (isFloating) {
        // Gentle hypnotic figure-8 hover even while idling
        const wPhase = t * profile.cadence;
        const figX = Math.sin(wPhase);
        const figY = Math.sin(wPhase * 2.0);
        bodyOffsetX = figX * (profile.swaggerX * 0.58);
        bodyOffsetZ = Math.cos(wPhase) * 0.04;
        rootHopY = figY * (profile.hopAmp * 0.62);
        bodyRollZ = -Math.cos(wPhase) * 0.11;
        headRollZ = -bodyRollZ * 0.65;

        const ghostStretch = 0.035 + figY * 0.04;
        sy *= 1 + ghostStretch;
        sx *= 1 - ghostStretch * 0.45;
        sz *= 1 - ghostStretch * 0.45;
      } else {
        // Alive squash-stretch breathing so idling foes feel coiled and alert
        const breath = Math.sin(t * 2.5);
        const breathAmp = input.isBoss ? 0.034 : 0.024;
        sy *= 1 + breath * breathAmp;
        sx *= 1 - breath * (breathAmp * 0.55);
        sz *= 1 - breath * (breathAmp * 0.55);
        bodyRollZ = Math.sin(t * 1.35) * (isColossal ? 0.032 : 0.024);
        headRollZ = -bodyRollZ * 0.5;
      }
      break;
    }

    case 'patrol':
    case 'chase': {
      const stateMult = input.state === 'chase' ? 1.0 : 0.68;
      const moveBlend = clamp(speed, 0, 1.35) * stateMult;

      if (isFloating) {
        // Restless Wraith: eerie hypnotic Lissajous figure-8 hover sway & elongation
        const wPhase = t * profile.cadence;
        const figX = Math.sin(wPhase);
        const figY = Math.sin(wPhase * 2.0);
        const wraithGain = 0.55 + 0.55 * moveBlend;

        bodyOffsetX = figX * profile.swaggerX * wraithGain;
        bodyOffsetZ = Math.cos(wPhase) * 0.075 * wraithGain;
        rootHopY = figY * profile.hopAmp * wraithGain;

        bodyRollZ = -Math.cos(wPhase) * profile.swaggerRoll * wraithGain;
        headRollZ = -bodyRollZ * 0.68;

        const elong =
          0.04 + 0.055 * moveBlend + figY * (0.045 * wraithGain);
        sy *= 1 + elong;
        sx *= 1 - elong * 0.45;
        sz *= 1 - elong * 0.45;
      } else if (isQuadruped) {
        // Blighted Hound: springy bounding gallop squash-stretch along Z & Y
        const gPhase = t * profile.cadence;
        const gSin = Math.sin(gPhase);
        const airborne = gSin > 0 ? gSin : 0;
        const gather = gSin < 0 ? -gSin : 0;

        // Mid-bound stretch along Z & Y; landing paw-gather coil compression
        const zStretch =
          (airborne * 0.165 - gather * 0.115) * moveBlend;
        const yStretch =
          (airborne * profile.pushStretch - gather * profile.plantSquash) *
          moveBlend;
        const xComp =
          (-airborne * 0.09 + gather * 0.095) * moveBlend;

        sx *= 1 + xComp;
        sy *= 1 + yStretch;
        sz *= 1 + zStretch;

        // Clean springy airborne bound (strictly >= 0)
        rootHopY = Math.pow(airborne, 0.85) * profile.hopAmp * moveBlend;
        bodyOffsetZ = gSin * 0.085 * moveBlend;

        const bank = Math.sin(gPhase * 0.5);
        bodyRollZ = bank * profile.swaggerRoll * moveBlend;
        bodyOffsetX = bank * profile.swaggerX * moveBlend;
        headRollZ = -bodyRollZ * 0.65;
      } else if (isColossal) {
        // Thorn Golem, Briar Ancient, Ashen Sovereign: heavy seismic stomp squash on footfalls
        const sPhase = t * profile.cadence;
        const sSin = Math.sin(sPhase);
        const absSin = Math.abs(sSin);

        // Sharp, weighty stomp impact right as each foot plants (absSin -> 0)
        const invStep = 1 - absSin;
        const stompImpact = invStep * invStep * invStep;
        const heaveLift = Math.pow(absSin, 1.45);

        const yDelta =
          (-profile.plantSquash * stompImpact +
            profile.pushStretch * heaveLift) *
          moveBlend;
        const xzDelta =
          (profile.plantSquash * 0.65 * stompImpact -
            profile.pushStretch * 0.45 * heaveLift) *
          moveBlend;

        sx *= 1 + xzDelta;
        sy *= 1 + yDelta;
        sz *= 1 + xzDelta;

        // Dense, grounded tectonic lift + seismic stomp shudder
        rootHopY = heaveLift * profile.hopAmp * moveBlend;
        const stompShudder =
          Math.sin(sPhase * 6.0) * stompImpact * 0.026 * moveBlend;
        bodyRollZ = sSin * profile.swaggerRoll * moveBlend + stompShudder;
        bodyOffsetX = sSin * profile.swaggerX * moveBlend;
        headRollZ = -bodyRollZ * 0.4;

        // Wide braced stomp flare on impact
        const legFlare = 0.085 * stompImpact * moveBlend;
        rightLegSplayZ = -legFlare;
        leftLegSplayZ = legFlare;
      } else {
        // Energetic Megabonk Bipeds (Woodsman, Skeletons, Lurker, Knight, Bosses):
        // Rhythmic bounce hop + squash-on-plant / stretch-on-push + aggressive shoulder swagger
        const sPhase = t * profile.cadence;
        const sSin = Math.sin(sPhase);
        const absSin = Math.abs(sSin);

        const plant = Math.pow(1 - absSin, 2.3);
        const push = Math.pow(absSin, 1.25);

        const yDelta =
          (profile.pushStretch * push - profile.plantSquash * plant) *
          moveBlend;
        const xzDelta =
          (-profile.pushStretch * 0.45 * push +
            profile.plantSquash * 0.62 * plant) *
          moveBlend;

        sx *= 1 + xzDelta;
        sy *= 1 + yDelta;
        sz *= 1 + xzDelta;

        // Crisp rhythmic hop on every step (strictly >= 0, lands squarely on plant)
        rootHopY = Math.pow(absSin, 0.9) * profile.hopAmp * moveBlend;

        // Aggressive shoulder swagger & hip weight transfer
        bodyRollZ = sSin * profile.swaggerRoll * moveBlend;
        bodyOffsetX = sSin * profile.swaggerX * moveBlend;
        bodyOffsetZ = push * 0.03 * moveBlend;
        headRollZ = -bodyRollZ * 0.46;

        // Jaunty outward step splay
        const splay = (0.045 * push + 0.03 * plant) * moveBlend;
        rightLegSplayZ = -splay;
        leftLegSplayZ = splay;
      }
      break;
    }

    case 'windup': {
      // Telegraphed Coiled Anticipation Squash:
      // Compresses scaleY down to 0.86 & swells scaleXZ to 1.10 building up to release
      const coil = 1 - Math.pow(1 - p, 2.2);

      // High-frequency coiled-spring tension quiver in the final 35% before release
      const tension = p > 0.65 ? (p - 0.65) / 0.35 : 0;
      const quiver = Math.sin(t * 48.0) * tension;

      sy *= 1 - 0.14 * coil - quiver * 0.012;
      sx *= 1 + 0.1 * coil + quiver * 0.01;
      sz *= 1 + 0.1 * coil + quiver * 0.01;

      // Pull back along -Z and coil shoulders so attack intent reads instantaneously
      bodyOffsetZ = -0.11 * coil;
      bodyOffsetX = quiver * 0.022;
      bodyRollZ = -0.095 * coil + quiver * 0.026;
      headRollZ = 0.06 * coil - quiver * 0.018;

      if (isFloating) {
        // Wraith rises menacingly while compressing its core to unleash
        rootHopY = 0.1 * coil;
      } else {
        // Grounded power stance: feet planted solid, legs braced wide
        rootHopY = 0;
        if (!isQuadruped) {
          rightLegSplayZ = -0.105 * coil;
          leftLegSplayZ = 0.105 * coil;
          // Subtle coiled compression on weapon arm
          rArmSx = 1 + 0.05 * coil;
          rArmSy = 1 - 0.04 * coil;
          rArmSz = 1 + 0.05 * coil;
        }
      }
      break;
    }

    case 'attack': {
      // Explosive Strike Overshoot:
      // Snaps to scaleY: 1.12, scaleZ: 1.14 at peak strike, tapering cleanly to 0.20 at p=1
      const overshoot = evalAttackOvershoot(p);

      sy *= 1 + 0.12 * overshoot;
      sz *= 1 + 0.14 * overshoot;
      sx *= 1 - 0.1 * overshoot;

      // Explosive forward thrust along +Z & committed torso torque
      bodyOffsetZ = 0.16 * overshoot;
      bodyRollZ = 0.125 * overshoot;
      headRollZ = -0.075 * overshoot;

      if (isFloating) {
        rootHopY = 0.06 * overshoot;
      } else {
        const strikeArc = Math.sin(p * Math.PI);
        const hopScale = isQuadruped ? 0.14 : isColossal ? 0.03 : 0.07;
        rootHopY = strikeArc * hopScale;

        if (!isQuadruped) {
          rightLegSplayZ = -0.07 * overshoot;
          leftLegSplayZ = 0.07 * overshoot;
          // Megabonk smear-frame weapon-arm elongation right through strike peak
          rArmSx = 1 - 0.06 * overshoot;
          rArmSy = 1 + 0.13 * overshoot;
          rArmSz = 1 + 0.09 * overshoot;
          lArmSx = 1 - 0.03 * overshoot;
          lArmSy = 1 + 0.06 * overshoot;
          lArmSz = 1 + 0.04 * overshoot;
        }
      }
      break;
    }

    case 'recover': {
      // Seamless follow-through settle off attack's 0.20 tail into a brief elastic rebound
      const carryOver = p < 0.22 ? 1 - p / 0.22 : 0;
      const reboundPhase = p < 0.69 ? (p / 0.69) * Math.PI : Math.PI;
      const reboundSquash = Math.sin(reboundPhase) * (1 - p);
      const settleDecay = (1 - p) * (1 - p);

      sy *= 1 + 0.024 * carryOver - 0.075 * reboundSquash;
      sz *= 1 + 0.028 * carryOver + 0.048 * reboundSquash;
      sx *= 1 - 0.02 * carryOver + 0.048 * reboundSquash;

      bodyOffsetZ = 0.032 * carryOver - 0.028 * reboundSquash;
      bodyRollZ =
        0.025 * carryOver + Math.sin(p * Math.PI * 2.0) * 0.03 * settleDecay;
      headRollZ = -0.015 * carryOver - bodyRollZ * 0.4;

      if (!isFloating && !isQuadruped) {
        const splay = 0.014 * carryOver + 0.04 * reboundSquash;
        rightLegSplayZ = -splay;
        leftLegSplayZ = splay;

        rArmSx = 1 - 0.012 * carryOver;
        rArmSy = 1 + 0.026 * carryOver;
        rArmSz = 1 + 0.018 * carryOver;
        lArmSx = 1 - 0.006 * carryOver;
        lArmSy = 1 + 0.012 * carryOver;
        lArmSz = 1 + 0.008 * carryOver;
      }
      break;
    }

    case 'stagger': {
      // Parry / Poise Stagger Wobble:
      // Unmistakable dizzy swaying torso tilt & drooping groggy head for riposte clarity
      const recoverFade = p > 0.85 ? (1 - p) / 0.15 : 1;
      const sway = Math.sin(t * 5.2);
      const dizzyJitter = Math.sin(t * 14.5);

      bodyRollZ = (sway * 0.24 + dizzyJitter * 0.04) * recoverFade;
      bodyOffsetX = sway * 0.095 * recoverFade;
      bodyOffsetZ = (-0.07 + Math.cos(t * 5.2) * 0.035) * recoverFade;

      // Heavy phase-lagged dizzy head roll + guaranteed forward head droop
      headRollZ = Math.sin(t * 5.2 - 0.7) * 0.34 * recoverFade;
      const droopPitch = (0.48 + Math.sin(t * 10.4) * 0.07) * recoverFade;
      if (rig.headPivot.rotation.x < droopPitch) {
        rig.headPivot.rotation.x = droopPitch;
      }

      // Vulnerable slumped squash breathing wobble
      const absSway = Math.abs(sway);
      sy *= 1 - (0.08 + absSway * 0.04) * recoverFade;
      sx *= 1 + (0.055 + absSway * 0.03) * recoverFade;
      sz *= 1 + 0.045 * recoverFade;

      if (isFloating) {
        rootHopY = -0.1 * recoverFade + Math.sin(t * 10.4) * 0.03 * recoverFade;
      } else if (!isQuadruped) {
        rightLegSplayZ = (-0.09 + sway * 0.055) * recoverFade;
        leftLegSplayZ = (0.09 + sway * 0.055) * recoverFade;
      }
      break;
    }
  }

  // --------------------------------------------------------------------------
  // 2. Boss Phase 2 Presence: Ashen Sovereign Molten Ember Breathing Pulse
  // --------------------------------------------------------------------------
  if (isAshenPhase2) {
    // Double-harmonic furnace heartbeat pulse radiating molten Phase 2 fury
    const emberPulse =
      Math.sin(t * 5.6) * 0.65 + Math.sin(t * 11.2) * 0.35;
    const staggerDamp = input.state === 'stagger' ? 0.45 : 1.0;

    // Sovereign swells imperceptibly larger & pulses hotly with ember pressure
    const basePresence = 1.032;
    sx *= basePresence + emberPulse * 0.04 * staggerDamp;
    sy *= basePresence + emberPulse * 0.032 * staggerDamp;
    sz *= basePresence + emberPulse * 0.04 * staggerDamp;

    if (input.state === 'chase' || input.state === 'windup') {
      bodyRollZ += Math.sin(t * 24.0) * 0.014;
    }
  }

  // --------------------------------------------------------------------------
  // 3. Visceral Hit-Recoil Squash Jiggle (hitFlashTimer > 0)
  // --------------------------------------------------------------------------
  if (hitTimer > 0) {
    const hitEnv = clamp(hitTimer / 0.18, 0, 1);
    const hitDamp = hitEnv * Math.sqrt(hitEnv);
    const impactCrunch = hitEnv * hitEnv;
    const jiggle = Math.sin(hitTimer * 65.0) * hitDamp;
    const bossWeight = input.isBoss ? 0.78 : 1.0;

    sy *= 1 + (jiggle * 0.15 - impactCrunch * 0.07) * bossWeight;
    sx *= 1 + (-jiggle * 0.13 + impactCrunch * 0.06) * bossWeight;
    sz *= 1 + (-jiggle * 0.11 + impactCrunch * 0.05) * bossWeight;

    bodyRollZ += jiggle * 0.145 * bossWeight;
    headRollZ -= jiggle * 0.185 * bossWeight;
    bodyOffsetZ -= impactCrunch * 0.12 * bossWeight;
    bodyOffsetX += jiggle * 0.045 * bossWeight;
  }

  // --------------------------------------------------------------------------
  // 4. Commit Transforms Cleanly (Preserve baseScale & Guard Underground Floor)
  // --------------------------------------------------------------------------
  rig.root.scale.set(
    baseScale * clamp(sx, 0.72, 1.32),
    baseScale * clamp(sy, 0.72, 1.32),
    baseScale * clamp(sz, 0.72, 1.32),
  );

  // Guard vertical root hop: never below ground for grounded enemies
  const safeHopY = isFloating
    ? clamp(rootHopY, -0.14, 0.16)
    : rootHopY > 0
      ? rootHopY
      : 0;
  applyRootHopY(rig, mem, safeHopY);

  // Commit owned lateral/fore-aft body offsets and roll channels deterministically
  rig.bodyPivot.position.x = bodyOffsetX;
  rig.bodyPivot.position.z = bodyOffsetZ;
  rig.bodyPivot.rotation.z = bodyRollZ;
  rig.headPivot.rotation.z = headRollZ;
  rig.rightLegPivot.rotation.z = rightLegSplayZ;
  rig.leftLegPivot.rotation.z = leftLegSplayZ;

  // Commit strike smear-frame arm scales cleanly
  rig.rightArmPivot.scale.set(rArmSx, rArmSy, rArmSz);
  rig.leftArmPivot.scale.set(lArmSx, lArmSy, lArmSz);

  // Guarantee rig.bodyPivot.position.y NEVER sinks underground
  const minBodyY = Math.max(
    0,
    Math.min(mem.initialBodyY, profile.minBodyYFloor),
  );
  if (rig.bodyPivot.position.y < minBodyY) {
    rig.bodyPivot.position.y = minBodyY;
  }
}
