import * as THREE from 'three';
import { clamp, lerp } from '../rng';
import {
  applyEnemyJuiceAnimation,
  type EnemyJuiceInput,
} from '../enemyAnimations';
import type { EnemyInstance, EnemyUpdateCallbacks } from './types';

const TEMP_COLOR = new THREE.Color();
const HIT_FLASH_COLOR = new THREE.Color(0xd9261c);
const STAGGER_TINT_COLOR = new THREE.Color(0x6e5316);
const TELEGRAPH_PARRY_COLOR = new THREE.Color(0xff521a);
const TELEGRAPH_UNBLOCKABLE_COLOR = new THREE.Color(0xff1400);

// ============================================================================
// Death Fall & Dissolve Animation
// ============================================================================

export function updateDyingState(enemy: EnemyInstance, dt: number): void {
  enemy.stateTimer += dt;
  const p = clamp(enemy.stateTimer / Math.max(0.1, enemy.stateDuration), 0, 1);
  const fallEase = 1 - Math.pow(1 - Math.min(1, p * 1.45), 3);

  enemy.rig.root.rotation.x = fallEase * (Math.PI * 0.46) * enemy.deathDir;
  enemy.rig.root.rotation.z = fallEase * 0.35;
  if (p > 0.55) {
    const sink = (p - 0.55) / 0.45;
    enemy.rig.root.position.y =
      enemy.position.y - sink * (0.9 * enemy.config.scale);
  }

  if (enemy.rig.bossLight) {
    enemy.rig.bossLight.intensity = enemy.rig.baseLightIntensity * (1 - p);
  }

  // Dim emissives as monster perishes
  for (const mat of enemy.rig.telegraphMaterials) {
    mat.emissiveIntensity = Math.max(0, 1 - p * 1.3);
  }

  if (p >= 1) {
    enemy.state = 'dead';
    enemy.rig.root.visible = false;
    if (enemy.rig.bossLight) enemy.rig.bossLight.visible = false;
  }
}

// ============================================================================
// Articulated PS1/PS2 Limb Animation + Telegraph & Hit Flash Polish
// ============================================================================

export function animateEnemy(
  enemy: EnemyInstance,
  dt: number,
  timeSec: number,
  distToPlayer: number,
  callbacks: EnemyUpdateCallbacks,
): void {
  const rig = enemy.rig;
  const cfg = enemy.config;
  const speed = Math.hypot(enemy.velocity.x, enemy.velocity.z);
  const isMoving = speed > 0.35;
  const strideFreq = cfg.isQuadruped ? 2.4 : cfg.scale > 1.4 ? 1.15 : 1.75;

  if (isMoving) {
    enemy.walkPhase += dt * speed * strideFreq;
  }

  // Periodic heavy / boss footstep audio cues synced to stride cadence
  const isHeavyWalker = !cfg.isFloating && (cfg.isBoss || cfg.scale >= 1.25);
  if (
    isHeavyWalker &&
    isMoving &&
    enemy.state !== 'stagger' &&
    distToPlayer <= 42
  ) {
    enemy.footstepTimer -= dt;
    if (enemy.footstepTimer <= 0) {
      enemy.footstepTimer = Math.max(
        0.32,
        Math.PI / Math.max(1.5, speed * strideFreq),
      );
      callbacks.onEnemyFootstep?.(enemy.position.clone(), cfg.isBoss);
    }
  } else if (isHeavyWalker) {
    enemy.footstepTimer = Math.min(enemy.footstepTimer, 0.14);
  }

  // Fast limb snap during active swing so strikes visually land on impact frame
  const relax =
    enemy.state === 'swing' ? Math.min(1, dt * 28) : Math.min(1, dt * 11);
  const idleBreath = Math.sin(timeSec * 2.4 + enemy.animSeed) * 0.04;

  let targetBodyY = enemy.baseBodyY + idleBreath;
  let targetBodyRotX = 0;
  let targetBodyRotY = 0;
  let targetHeadRotX = 0;
  let targetHeadRotY = Math.sin(timeSec * 0.9 + enemy.animSeed) * 0.12;
  let targetRArmX = -0.15;
  let targetRArmY = 0;
  let targetRArmZ = -0.12;
  let targetLArmX = -0.12;
  let targetLArmY = 0;
  let targetLArmZ = 0.14;
  let targetRLegX = 0;
  let targetLLegX = 0;

  if (isMoving && enemy.state !== 'stagger') {
    const sw = Math.sin(enemy.walkPhase);
    if (cfg.isQuadruped) {
      // Galloping four-legged dark hound
      const gall = Math.sin(enemy.walkPhase * 1.15);
      targetBodyY = enemy.baseBodyY + Math.abs(gall) * 0.12;
      targetBodyRotX = gall * 0.14;
      targetRArmX = gall * 0.85;
      targetLArmX = Math.sin(enemy.walkPhase * 1.15 + 0.5) * 0.85;
      targetRLegX = -gall * 0.85;
      targetLLegX = -Math.sin(enemy.walkPhase * 1.15 + 0.5) * 0.85;
    } else if (cfg.isFloating) {
      // Gliding wraith leans forward hauntingly
      targetBodyRotX = 0.24;
      targetRArmX = -0.65 + sw * 0.18;
      targetLArmX = -0.65 - sw * 0.18;
    } else {
      // Bipedal march / lumber
      const amp = cfg.scale > 1.35 ? 0.52 : 0.72;
      targetBodyY = enemy.baseBodyY + Math.abs(sw) * 0.08;
      targetBodyRotX = 0.1;
      targetRLegX = sw * amp;
      targetLLegX = -sw * amp;
      targetRArmX = -0.22 - sw * (amp * 0.45);
      targetLArmX = -0.18 + sw * (amp * 0.55);
    }
  }

  // Combat pose overrides
  let telegraphIntensity = 0;
  let isUnblockableWindup = false;

  if (enemy.state === 'windup' && enemy.activeMove) {
    const p = clamp(
      enemy.stateTimer / Math.max(0.05, enemy.stateDuration),
      0,
      1,
    );
    const ease = 1 - Math.pow(1 - p, 2);
    telegraphIntensity = 0.4 + ease * 1.8;
    isUnblockableWindup = enemy.activeMove.unblockable;

    switch (enemy.activeMove.animStyle) {
      case 'chop':
        targetRArmX = lerp(-0.2, -2.65, ease);
        targetRArmZ = lerp(-0.1, -0.35, ease);
        targetBodyRotX = lerp(0, -0.26, ease);
        targetHeadRotX = -0.2 * ease;
        break;
      case 'slam':
        targetRArmX = lerp(-0.2, -2.75, ease);
        targetLArmX = lerp(-0.2, -2.55, ease);
        targetBodyRotX = lerp(0, -0.34, ease);
        targetBodyY = enemy.baseBodyY + 0.14 * ease;
        break;
      case 'sweep':
        targetRArmX = lerp(-0.2, -0.85, ease);
        targetRArmY = lerp(0, -1.25, ease);
        targetRArmZ = lerp(-0.1, -0.95, ease);
        targetBodyRotY = lerp(0, -0.68, ease);
        break;
      case 'thrust':
      case 'lunge':
        targetRArmX = lerp(-0.2, 0.55, ease);
        targetLArmX = lerp(-0.2, -0.7, ease);
        targetBodyRotX = lerp(0, 0.3, ease);
        targetBodyY = enemy.baseBodyY - 0.16 * ease;
        break;
      case 'bite':
        targetBodyY = enemy.baseBodyY - 0.22 * ease;
        targetBodyRotX = -0.22 * ease;
        targetHeadRotX = -0.3 * ease;
        targetRArmX = 0.55 * ease;
        targetLArmX = 0.55 * ease;
        break;
      case 'cast':
        targetRArmX = lerp(-0.2, -1.85, ease);
        targetLArmX = lerp(-0.2, -1.85, ease);
        targetRArmZ = -0.45 * ease;
        targetLArmZ = 0.45 * ease;
        targetBodyRotX = -0.22 * ease;
        break;
    }
  } else if (enemy.state === 'swing' && enemy.activeMove) {
    const p = clamp(
      enemy.stateTimer / Math.max(0.05, enemy.stateDuration),
      0,
      1,
    );
    const ease = 1 - Math.pow(1 - p, 3);
    telegraphIntensity = (1 - p) * 1.4;
    isUnblockableWindup = enemy.activeMove.unblockable;

    switch (enemy.activeMove.animStyle) {
      case 'chop':
        targetRArmX = lerp(-2.65, 0.85, ease);
        targetBodyRotX = lerp(-0.26, 0.36, ease);
        break;
      case 'slam':
        targetRArmX = lerp(-2.75, 0.95, ease);
        targetLArmX = lerp(-2.55, 0.9, ease);
        targetBodyRotX = lerp(-0.34, 0.48, ease);
        targetBodyY = enemy.baseBodyY - 0.18 * ease;
        break;
      case 'sweep':
        targetRArmX = -0.75;
        targetRArmY = lerp(-1.25, 1.35, ease);
        targetRArmZ = lerp(-0.95, 0.55, ease);
        targetBodyRotY = lerp(-0.68, 0.78, ease);
        break;
      case 'thrust':
      case 'lunge':
        targetRArmX = lerp(0.55, -1.55, ease);
        targetBodyRotX = lerp(0.3, 0.42, ease);
        break;
      case 'bite':
        targetBodyY = enemy.baseBodyY + 0.25 * Math.sin(p * Math.PI);
        targetBodyRotX = lerp(-0.22, 0.35, ease);
        targetHeadRotX = 0.35 * ease;
        break;
      case 'cast':
        targetRArmX = lerp(-1.85, -1.1, ease);
        targetLArmX = lerp(-1.85, -1.1, ease);
        targetBodyRotX = lerp(-0.22, 0.2, ease);
        break;
    }
  } else if (enemy.state === 'stagger') {
    // Dramatic stunned stagger pose — wide open for riposte!
    const wobble = Math.sin(timeSec * 16) * 0.08;
    targetBodyRotX = -0.34 + wobble;
    targetHeadRotX = 0.42;
    targetHeadRotY = wobble * 2.0;
    targetRArmX = 0.25;
    targetRArmZ = -0.72;
    targetLArmX = 0.2;
    targetLArmZ = 0.68;
    targetBodyY = enemy.baseBodyY - 0.1;
  } else if (enemy.state === 'alert') {
    targetBodyRotX = -0.18;
    targetHeadRotX = -0.25;
    targetRArmX = -1.15;
    targetLArmX = -0.6;
  }

  // Apply smoothed limb transforms
  rig.bodyPivot.position.y = lerp(rig.bodyPivot.position.y, targetBodyY, relax);
  rig.bodyPivot.rotation.x = lerp(
    rig.bodyPivot.rotation.x,
    targetBodyRotX,
    relax,
  );
  rig.bodyPivot.rotation.y = lerp(
    rig.bodyPivot.rotation.y,
    targetBodyRotY,
    relax,
  );
  rig.headPivot.rotation.x = lerp(
    rig.headPivot.rotation.x,
    targetHeadRotX,
    relax,
  );
  rig.headPivot.rotation.y = lerp(
    rig.headPivot.rotation.y,
    targetHeadRotY,
    relax,
  );
  rig.rightArmPivot.rotation.x = lerp(
    rig.rightArmPivot.rotation.x,
    targetRArmX,
    relax,
  );
  rig.rightArmPivot.rotation.y = lerp(
    rig.rightArmPivot.rotation.y,
    targetRArmY,
    relax,
  );
  rig.rightArmPivot.rotation.z = lerp(
    rig.rightArmPivot.rotation.z,
    targetRArmZ,
    relax,
  );
  rig.leftArmPivot.rotation.x = lerp(
    rig.leftArmPivot.rotation.x,
    targetLArmX,
    relax,
  );
  rig.leftArmPivot.rotation.y = lerp(
    rig.leftArmPivot.rotation.y,
    targetLArmY,
    relax,
  );
  rig.leftArmPivot.rotation.z = lerp(
    rig.leftArmPivot.rotation.z,
    targetLArmZ,
    relax,
  );
  rig.rightLegPivot.rotation.x = lerp(
    rig.rightLegPivot.rotation.x,
    targetRLegX,
    relax,
  );
  rig.leftLegPivot.rotation.x = lerp(
    rig.leftLegPivot.rotation.x,
    targetLLegX,
    relax,
  );

  // Layer Megabonk-style squash-stretch, bouncy locomotion, windup anticipation & hit recoil
  const mappedJuiceState: EnemyJuiceInput['state'] =
    enemy.state === 'swing'
      ? 'attack'
      : enemy.state === 'strafe' ||
          enemy.state === 'alert' ||
          enemy.state === 'return'
        ? 'chase'
        : (enemy.state as EnemyJuiceInput['state']);

  applyEnemyJuiceAnimation(rig, {
    archetype: enemy.archetype,
    isBoss: cfg.isBoss,
    isQuadruped: cfg.isQuadruped,
    isFloating: cfg.isFloating,
    state: mappedJuiceState,
    stateProgress: clamp(
      enemy.stateTimer / Math.max(0.05, enemy.stateDuration),
      0,
      1,
    ),
    speedNorm: clamp(speed / Math.max(0.5, cfg.chaseSpeed), 0, 1.5),
    animTime: timeSec + enemy.animSeed,
    hitFlashTimer: enemy.hitFlashTimer,
    phase: enemy.phase,
    baseScale: cfg.scale,
  });

  // Tail / floating shroud trail animation
  if (rig.tailPivot) {
    if (cfg.isQuadruped) {
      rig.tailPivot.rotation.y = Math.sin(timeSec * 8 + enemy.animSeed) * 0.45;
    } else {
      rig.tailPivot.rotation.x =
        0.2 + Math.sin(timeSec * 3.8 + enemy.animSeed) * 0.22;
    }
  }

  // Rotating core / Briar Heart / Wraith Orb
  if (rig.coreMesh) {
    rig.coreMesh.rotation.y += dt * (telegraphIntensity > 0.1 ? 5.5 : 1.6);
    rig.coreMesh.rotation.x += dt * 0.9;
    const pulse =
      1 +
      Math.sin(timeSec * 4.5 + enemy.animSeed) * 0.12 +
      telegraphIntensity * 0.18;
    rig.coreMesh.scale.setScalar(pulse);
  }

  // Sovereign Elder Seal ward & Phase 2 ember aura rotation
  if (rig.wardRingGroup && rig.wardRingGroup.visible) {
    rig.wardRingGroup.rotation.y += dt * 1.15;
  }
  if (rig.phase2AuraGroup && rig.phase2AuraGroup.visible) {
    rig.phase2AuraGroup.rotation.y -= dt * 2.6;
    rig.phase2AuraGroup.position.y = 1.45 + Math.sin(timeSec * 4.2) * 0.14;
  }

  // Boss ambient light pulse
  if (rig.bossLight) {
    const flare = telegraphIntensity * 0.9;
    rig.bossLight.intensity =
      rig.baseLightIntensity +
      Math.sin(timeSec * 5.0 + enemy.animSeed) * 0.35 +
      flare;
  }

  // Unblockable attack warning halo around chest/weapon height
  if (isUnblockableWindup && enemy.state === 'windup') {
    const p = clamp(
      enemy.stateTimer / Math.max(0.05, enemy.stateDuration),
      0,
      1,
    );
    rig.unblockableHalo.visible = true;
    rig.unblockableHalo.rotation.z = timeSec * 7.0;
    const s = 0.65 + Math.sin(p * Math.PI) * 0.75;
    rig.unblockableHalo.scale.setScalar(s);
    rig.unblockableHaloMat.opacity = 0.35 + p * 0.6;
  } else {
    rig.unblockableHalo.visible = false;
  }

  // Body hit-flash red tint & stagger golden shimmer
  for (let i = 0; i < rig.bodyMaterials.length; i++) {
    const mat = rig.bodyMaterials[i]!;
    const base = rig.baseBodyEmissives[i]!;
    if (enemy.hitFlashTimer > 0) {
      const f = clamp(enemy.hitFlashTimer / 0.16, 0, 1);
      TEMP_COLOR.copy(base).lerp(HIT_FLASH_COLOR, f);
      mat.emissive.copy(TEMP_COLOR);
      mat.emissiveIntensity = 1.0 + f * 0.9;
    } else if (enemy.state === 'stagger') {
      const pulse = 0.55 + Math.sin(timeSec * 14) * 0.35;
      TEMP_COLOR.copy(base).lerp(STAGGER_TINT_COLOR, pulse);
      mat.emissive.copy(TEMP_COLOR);
      mat.emissiveIntensity = enemy.parryStaggered ? 1.4 : 1.0;
    } else {
      mat.emissive.copy(base);
      mat.emissiveIntensity = 1.0;
    }
  }

  // Telegraph warning glint on eyes & weapon during wind-up!
  const teleColor = isUnblockableWindup
    ? TELEGRAPH_UNBLOCKABLE_COLOR
    : TELEGRAPH_PARRY_COLOR;
  for (let i = 0; i < rig.telegraphMaterials.length; i++) {
    const mat = rig.telegraphMaterials[i]!;
    const base = rig.baseTelegraphEmissives[i]!;
    if (telegraphIntensity > 0.05) {
      const blend = clamp(telegraphIntensity * 0.55, 0, 1);
      TEMP_COLOR.copy(base).lerp(teleColor, blend);
      mat.emissive.copy(TEMP_COLOR);
      mat.emissiveIntensity =
        1.0 + telegraphIntensity * (isUnblockableWindup ? 1.2 : 0.85);
    } else {
      mat.emissive.copy(base);
      mat.emissiveIntensity = 1.0;
    }
  }
}
