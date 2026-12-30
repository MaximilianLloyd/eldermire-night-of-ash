import type * as THREE from 'three';
import type { SurfaceType } from '../types';
import {
  ACTION_PALETTES,
  SURFACE_PALETTES,
  TWO_PI,
  isFiniteVec3,
  pickColor,
  randInt,
  randRange,
  type ActionBurstKind,
  type RollBurstPhase,
} from './locomotionPalettes';
import { LocomotionVfxPool } from './locomotionPool';
import { spawnJumpBurstEffect, spawnRollBurstEffect } from './locomotionBursts';

/**
 * Spawns 2-5 tiny faceted low-poly dust puffs / pebbles / cyan-emerald water
 * droplets + water ripple ring right at the knight's planted boot.
 */
export function spawnFootstepPuffEffect(
  pool: LocomotionVfxPool,
  pos: THREE.Vector3,
  surface: SurfaceType,
  sprinting: boolean,
): void {
  if (pool.isDisposed() || !isFiniteVec3(pos)) return;

  const pal = SURFACE_PALETTES[surface];
  const px = pos.x;
  const py = pos.y;
  const pz = pos.z;

  if (surface === 'water') {
    const dropletCount = sprinting ? randInt(4, 5) : randInt(2, 3);
    for (let i = 0; i < dropletCount; i++) {
      const angle = (i / dropletCount) * TWO_PI + randRange(-0.48, 0.48);
      const speed = sprinting ? randRange(1.25, 2.55) : randRange(0.65, 1.45);
      const isGlint = sprinting && i === dropletCount - 1;
      const size = sprinting ? randRange(0.036, 0.068) : randRange(0.028, 0.052);

      pool.emitLinearPuff(
        isGlint,
        px + Math.cos(angle) * randRange(0.04, 0.14),
        py + randRange(0.04, 0.1),
        pz + Math.sin(angle) * randRange(0.04, 0.14),
        Math.cos(angle) * speed,
        sprinting ? randRange(2.2, 3.8) : randRange(1.4, 2.55),
        Math.sin(angle) * speed,
        10.8,
        1.4,
        py + 0.02,
        0.22,
        isGlint ? pal.sparkleColor : pickColor(pal.puffColors),
        pal.emissiveIntensity,
        size,
        size * randRange(1.15, 1.55),
        size,
        0.28,
        0.08,
        isGlint ? 0.92 : randRange(0.72, 0.88),
        1.4,
        sprinting ? randRange(0.28, 0.44) : randRange(0.22, 0.36),
        9,
      );
    }

    // Primary cyan-emerald water ripple ring
    pool.emitRing(
      px,
      py + 0.035,
      pz,
      sprinting ? 0.18 : 0.13,
      sprinting ? 0.96 : 0.64,
      1.7,
      pal.ringColor,
      true,
      sprinting ? 0.72 : 0.56,
      1.35,
      randRange(0, TWO_PI),
      0,
      0,
      1,
      sprinting ? 0.52 : 0.44,
    );

    // Subtle inner concentric ripple when charging through shallows
    if (sprinting) {
      pool.emitRing(
        px,
        py + 0.038,
        pz,
        0.08,
        0.54,
        1.5,
        pal.sparkleColor,
        true,
        0.52,
        1.6,
        randRange(0, TWO_PI),
        0,
        0,
        1,
        0.34,
      );
    }
    return;
  }

  // Dry surfaces: dirt, stone, wood, grass (2-3 walk, 4-5 sprint)
  const count = sprinting ? randInt(4, 5) : randInt(2, 3);
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * TWO_PI + randRange(-0.55, 0.55);
    const isPebble = i === 0 || (sprinting && i === 1);
    const isStoneSpark = surface === 'stone' && sprinting && i === count - 1;

    if (isStoneSpark) {
      const sparkSpeed = randRange(1.8, 3.2);
      pool.emitLinearPuff(
        true,
        px + Math.cos(angle) * 0.08,
        py + 0.06,
        pz + Math.sin(angle) * 0.08,
        Math.cos(angle) * sparkSpeed,
        randRange(1.6, 2.8),
        Math.sin(angle) * sparkSpeed,
        9.5,
        1.8,
        py + 0.02,
        0.38,
        pal.sparkleColor,
        0.9,
        0.026,
        0.026,
        0.052,
        0.15,
        0.06,
        0.95,
        1.8,
        randRange(0.16, 0.24),
        14,
      );
      continue;
    }

    if (isPebble) {
      const pebbleSpeed = sprinting ? randRange(1.3, 2.5) : randRange(0.7, 1.45);
      const s = sprinting ? randRange(0.03, 0.052) : randRange(0.024, 0.04);
      const isSplinter = surface === 'wood';
      pool.emitLinearPuff(
        false,
        px + Math.cos(angle) * randRange(0.04, 0.14),
        py + 0.05,
        pz + Math.sin(angle) * randRange(0.04, 0.14),
        Math.cos(angle) * pebbleSpeed,
        sprinting ? randRange(1.5, 2.7) : randRange(0.95, 1.75),
        Math.sin(angle) * pebbleSpeed,
        11.8,
        1.1,
        py + s * 0.65,
        0.42,
        pickColor(pal.chunkColors),
        pal.emissiveIntensity,
        s,
        isSplinter ? s * 0.45 : s * randRange(0.75, 1.15),
        isSplinter ? s * 1.9 : s * randRange(0.8, 1.2),
        0.45,
        0.08,
        0.92,
        1.9,
        sprinting ? randRange(0.28, 0.42) : randRange(0.22, 0.34),
        13,
      );
    } else {
      const puffSpeed = sprinting ? randRange(0.85, 1.85) : randRange(0.4, 0.95);
      const s = sprinting ? randRange(0.062, 0.105) : randRange(0.045, 0.076);
      pool.emitLinearPuff(
        false,
        px + Math.cos(angle) * randRange(0.05, 0.18),
        py + randRange(0.04, 0.11),
        pz + Math.sin(angle) * randRange(0.05, 0.18),
        Math.cos(angle) * puffSpeed,
        sprinting ? randRange(0.7, 1.45) : randRange(0.45, 0.95),
        Math.sin(angle) * puffSpeed,
        -0.35,
        5.2,
        -1e6,
        0,
        pickColor(pal.puffColors),
        pal.emissiveIntensity,
        s,
        s * randRange(0.78, 1.02),
        s,
        1.52,
        0.12,
        sprinting ? randRange(0.62, 0.78) : randRange(0.46, 0.62),
        1.45,
        sprinting ? randRange(0.28, 0.44) : randRange(0.22, 0.34),
        5.5,
      );
    }
  }

  // Snappy tiny dust ring accent on heavy armored sprint footfalls
  if (sprinting) {
    pool.emitRing(
      px,
      py + 0.036,
      pz,
      0.1,
      0.4,
      2.3,
      pal.ringColor,
      false,
      0.34,
      1.5,
      randRange(0, TWO_PI),
      randRange(-1.4, 1.4),
      0.05,
      1,
      0.22,
    );
  }
}

/**
 * Spawns rising twin-helix spiral motes and ground halo rings matching the
 * consumable or Sanctuary Shrine flame color.
 */
export function spawnActionBurstEffect(
  pool: LocomotionVfxPool,
  pos: THREE.Vector3,
  kind: ActionBurstKind,
): void {
  if (pool.isDisposed() || !isFiniteVec3(pos)) return;

  const pal = ACTION_PALETTES[kind];
  const px = pos.x;
  const py = pos.y;
  const pz = pos.z;
  const baseAngle = randRange(0, TWO_PI);

  for (let i = 0; i < pal.moteCount; i++) {
    // Intertwined twin helices (clockwise + counter-clockwise)
    const strand = i % 2;
    const strandDir = strand === 0 ? 1 : -1;
    const angle = baseAngle + (i / pal.moteCount) * TWO_PI + strand * Math.PI * 0.5;
    const useGlow = i % 4 !== 0; // 75% additive glow motes, 25% faceted solid core crystals
    const startR = pal.radiusStart * randRange(0.82, 1.18);
    const endR = pal.radiusEnd * randRange(0.82, 1.18);
    const startY = py + randRange(0.08, 0.42);
    const size = useGlow ? randRange(0.045, 0.082) : randRange(0.052, 0.086);
    const maxAge = randRange(pal.lifeMin, pal.lifeMax);

    pool.emitSpiralMote(
      useGlow,
      px,
      startY,
      pz,
      angle,
      strandDir * pal.angularSpeed * randRange(0.84, 1.18),
      startR,
      endR,
      randRange(pal.riseSpeedMin, pal.riseSpeedMax),
      useGlow ? pickColor(pal.motes) : pal.coreColor,
      0.82,
      size,
      size * (kind === 'frost' ? 1.55 : randRange(1.05, 1.35)),
      size,
      0.16,
      0.12,
      useGlow ? randRange(0.82, 0.98) : 0.76,
      1.55,
      maxAge,
      randRange(5, 11),
      randRange(14, 22),
    );
  }

  // Ground rune-colored pulse ring
  pool.emitRing(
    px,
    py + 0.05,
    pz,
    0.24,
    pal.ringMaxRadius,
    2.4,
    pal.ringColor,
    true,
    0.86,
    1.55,
    baseAngle,
    kind === 'shrine' ? 1.6 : 2.6,
    0.04,
    1,
    kind === 'shrine' ? 0.68 : 0.52,
  );

  // Rising waist-hugging aura ring for classic PS2 RPG item/shrine juice
  pool.emitRing(
    px,
    py + 0.14,
    pz,
    0.38,
    kind === 'shrine' ? 1.15 : 0.84,
    1.7,
    pal.coreColor,
    true,
    0.66,
    1.65,
    baseAngle + Math.PI * 0.25,
    -3.2,
    kind === 'shrine' ? 1.45 : 1.15,
    1,
    kind === 'shrine' ? 0.74 : 0.56,
  );
}

/**
 * Zero-GC PS1/PS2 low-poly particle & ground-ring pool for tactile knight
 * locomotion, dodge-roll choreography, jumping, water wading, and action bursts.
 */
export class LocomotionVfx {
  private readonly pool: LocomotionVfxPool;

  constructor(scene: THREE.Scene) {
    this.pool = new LocomotionVfxPool(scene);
  }

  public spawnFootstepPuff(
    pos: THREE.Vector3,
    surface: SurfaceType,
    sprinting: boolean,
  ): void {
    spawnFootstepPuffEffect(this.pool, pos, surface, sprinting);
  }

  public spawnRollBurst(
    pos: THREE.Vector3,
    dir: THREE.Vector3,
    surface: SurfaceType,
    phase: RollBurstPhase,
  ): void {
    spawnRollBurstEffect(this.pool, pos, dir, surface, phase);
  }

  public spawnJumpBurst(
    pos: THREE.Vector3,
    surface: SurfaceType,
    isLanding: boolean,
  ): void {
    spawnJumpBurstEffect(this.pool, pos, surface, isLanding);
  }

  public spawnActionBurst(pos: THREE.Vector3, kind: ActionBurstKind): void {
    spawnActionBurstEffect(this.pool, pos, kind);
  }

  public update(dt: number): void {
    this.pool.update(dt);
  }

  public dispose(): void {
    this.pool.dispose();
  }
}
