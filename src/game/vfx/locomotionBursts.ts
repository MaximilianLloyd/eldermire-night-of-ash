import type * as THREE from 'three';
import type { SurfaceType } from '../types';
import {
  CAPE_EMBER_COLORS,
  SURFACE_PALETTES,
  TWO_PI,
  isFiniteVec3,
  pickColor,
  randRange,
  type RollBurstPhase,
} from './locomotionPalettes';
import type { LocomotionVfxPool } from './locomotionPool';

/**
 * Tactile 3-phase dodge-roll VFX:
 * - 'launch': snappy directional dust fan & ground kick-off puff behind the roll
 * - 'mid': subtle trailing motion-air & cape ember/dust specks
 * - 'land': satisfying radial stomp dust ring + ground pebbles on landing recovery
 */
export function spawnRollBurstEffect(
  pool: LocomotionVfxPool,
  pos: THREE.Vector3,
  dir: THREE.Vector3,
  surface: SurfaceType,
  phase: RollBurstPhase,
): void {
  if (pool.isDisposed() || !isFiniteVec3(pos)) return;

  const pal = SURFACE_PALETTES[surface];
  const px = pos.x;
  const py = pos.y;
  const pz = pos.z;

  // Safely normalize horizontal travel direction without allocating
  let dx = Number.isFinite(dir.x) ? dir.x : 0;
  let dz = Number.isFinite(dir.z) ? dir.z : 0;
  const lenSq = dx * dx + dz * dz;
  if (lenSq > 1e-6) {
    const invLen = 1 / Math.sqrt(lenSq);
    dx *= invLen;
    dz *= invLen;
  } else {
    dx = 0;
    dz = 1;
  }
  const bx = -dx;
  const bz = -dz;
  const rx = -bz;
  const rz = bx;
  const yaw = Math.atan2(dx, dz);

  if (phase === 'launch') {
    // Directional dust/splash fan blasting backward from boot push-off
    const fanCount = 8;
    for (let i = 0; i < fanCount; i++) {
      const u = fanCount > 1 ? (i / (fanCount - 1)) * 2 - 1 : 0;
      const spread = u * 0.62 + randRange(-0.14, 0.14);
      const cosS = Math.cos(spread);
      const sinS = Math.sin(spread);
      const fx = bx * cosS + rx * sinS;
      const fz = bz * cosS + rz * sinS;
      const kickSpeed = randRange(2.8, 5.4) * (1 - Math.abs(u) * 0.22);
      const s = surface === 'water' ? randRange(0.052, 0.095) : randRange(0.085, 0.145);

      pool.emitLinearPuff(
        false,
        px + bx * randRange(0.06, 0.26) + rx * u * 0.24,
        py + randRange(0.06, 0.18),
        pz + bz * randRange(0.06, 0.26) + rz * u * 0.24,
        fx * kickSpeed,
        surface === 'water' ? randRange(2.2, 4.1) : randRange(0.9, 2.05),
        fz * kickSpeed,
        surface === 'water' ? 10.5 : 0.4,
        surface === 'water' ? 1.8 : 6.2,
        surface === 'water' ? py + 0.02 : -1e6,
        surface === 'water' ? 0.22 : 0,
        pickColor(pal.puffColors),
        pal.emissiveIntensity,
        s,
        s * randRange(0.76, 1.05),
        s,
        surface === 'water' ? 0.35 : 1.62,
        0.1,
        randRange(0.68, 0.86),
        1.45,
        randRange(0.28, 0.46),
        7.5,
      );
    }

    // Ground kick-off pebbles / chunks flying back behind the knight
    const chunkCount = 4;
    for (let i = 0; i < chunkCount; i++) {
      const lateral = randRange(-0.55, 0.55);
      const kick = randRange(2.6, 4.8);
      const s = randRange(0.036, 0.062);
      pool.emitLinearPuff(
        false,
        px + bx * 0.18 + rx * randRange(-0.2, 0.2),
        py + 0.07,
        pz + bz * 0.18 + rz * randRange(-0.2, 0.2),
        bx * kick + rx * lateral * 2.4,
        randRange(2.1, 3.8),
        bz * kick + rz * lateral * 2.4,
        12.4,
        1.1,
        py + s * 0.7,
        0.4,
        pickColor(pal.chunkColors),
        pal.emissiveIntensity,
        s,
        s * randRange(0.7, 1.15),
        s * randRange(0.85, 1.25),
        0.38,
        0.06,
        0.94,
        1.9,
        randRange(0.32, 0.48),
        15,
      );
    }

    // 2 snappy motion-glint / cape-ember flecks streaking off the launch
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      pool.emitLinearPuff(
        true,
        px + rx * side * randRange(0.18, 0.34),
        py + randRange(0.38, 0.78),
        pz + rz * side * randRange(0.18, 0.34),
        bx * randRange(2.4, 4.2) + rx * side * 0.6,
        randRange(0.4, 1.2),
        bz * randRange(2.4, 4.2) + rz * side * 0.6,
        0.8,
        4.2,
        -1e6,
        0,
        surface === 'water' ? pal.sparkleColor : pickColor(CAPE_EMBER_COLORS),
        0.9,
        0.032,
        0.032,
        0.072,
        0.22,
        0.08,
        0.85,
        1.7,
        randRange(0.2, 0.32),
        10,
      );
    }

    // Punchy directional kick-off ground ring stretched along roll axis
    pool.emitRing(
      px + bx * 0.2,
      py + 0.042,
      pz + bz * 0.2,
      0.18,
      0.92,
      2.7,
      pal.ringColor,
      pal.ringAdditive,
      surface === 'water' ? 0.8 : 0.66,
      1.5,
      yaw,
      0,
      0.04,
      1.32,
      0.28,
    );

    if (surface === 'water') {
      pool.emitRing(
        px,
        py + 0.036,
        pz,
        0.14,
        1.22,
        1.7,
        pal.sparkleColor,
        true,
        0.62,
        1.4,
        randRange(0, TWO_PI),
        0,
        0,
        1,
        0.54,
      );
    }
    return;
  }

  if (phase === 'mid') {
    // 2 subtle trailing motion-air / ground-skim dust specks
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const s = randRange(0.045, 0.078);
      pool.emitLinearPuff(
        false,
        px + bx * randRange(0.14, 0.34) + rx * side * randRange(0.12, 0.32),
        py + randRange(0.16, 0.62),
        pz + bz * randRange(0.14, 0.34) + rz * side * randRange(0.12, 0.32),
        bx * randRange(0.9, 2.0) + rx * side * randRange(0.2, 0.65),
        randRange(0.35, 1.05),
        bz * randRange(0.9, 2.0) + rz * side * randRange(0.2, 0.65),
        surface === 'water' ? 6.5 : -0.45,
        4.8,
        surface === 'water' ? py + 0.02 : -1e6,
        0.18,
        pickColor(pal.puffColors),
        pal.emissiveIntensity,
        s,
        s * 0.78,
        s * 1.25,
        1.35,
        0.12,
        randRange(0.42, 0.58),
        1.5,
        randRange(0.2, 0.32),
        6.5,
      );
    }

    // 1 cursed-knight cape ember / wind-streak speck trailing behind the tumble
    const emberSize = randRange(0.026, 0.046);
    pool.emitLinearPuff(
      true,
      px + bx * randRange(0.18, 0.42) + rx * randRange(-0.28, 0.28),
      py + randRange(0.32, 0.82),
      pz + bz * randRange(0.18, 0.42) + rz * randRange(-0.28, 0.28),
      bx * randRange(1.1, 2.3) + rx * randRange(-0.4, 0.4),
      randRange(0.45, 1.25),
      bz * randRange(1.1, 2.3) + rz * randRange(-0.4, 0.4),
      -0.55,
      3.6,
      -1e6,
      0,
      surface === 'water' ? pal.sparkleColor : pickColor(CAPE_EMBER_COLORS),
      0.92,
      emberSize,
      emberSize,
      emberSize * 1.5,
      0.18,
      0.1,
      randRange(0.72, 0.9),
      1.65,
      randRange(0.24, 0.38),
      11,
    );

    // Subtle trailing water wake ripple during marsh roll
    if (surface === 'water') {
      pool.emitRing(
        px + bx * 0.16,
        py + 0.036,
        pz + bz * 0.16,
        0.12,
        0.62,
        1.6,
        pal.ringColor,
        true,
        0.52,
        1.45,
        yaw,
        0,
        0,
        1.15,
        0.38,
      );
    }
    return;
  }

  // phase === 'land': satisfying radial stomp dust ring + ground pebbles
  const radialPuffs = 8;
  const baseRot = randRange(0, TWO_PI);
  for (let i = 0; i < radialPuffs; i++) {
    const angle = baseRot + (i / radialPuffs) * TWO_PI + randRange(-0.18, 0.18);
    const speed = randRange(2.0, 3.6);
    const s = surface === 'water' ? randRange(0.052, 0.092) : randRange(0.088, 0.145);
    pool.emitLinearPuff(
      false,
      px + Math.cos(angle) * randRange(0.14, 0.28),
      py + randRange(0.05, 0.14),
      pz + Math.sin(angle) * randRange(0.14, 0.28),
      Math.cos(angle) * speed + dx * 0.65,
      surface === 'water' ? randRange(2.0, 3.6) : randRange(0.55, 1.35),
      Math.sin(angle) * speed + dz * 0.65,
      surface === 'water' ? 10.2 : -0.25,
      surface === 'water' ? 1.8 : 5.4,
      surface === 'water' ? py + 0.02 : -1e6,
      surface === 'water' ? 0.22 : 0,
      pickColor(pal.puffColors),
      pal.emissiveIntensity,
      s,
      s * randRange(0.74, 0.98),
      s,
      surface === 'water' ? 0.35 : 1.65,
      0.1,
      randRange(0.68, 0.84),
      1.45,
      randRange(0.32, 0.48),
      6.5,
    );
  }

  // Bouncing landing pebbles / droplets
  const pebbleCount = 5;
  for (let i = 0; i < pebbleCount; i++) {
    const angle = (i / pebbleCount) * TWO_PI + randRange(-0.35, 0.35);
    const speed = randRange(1.7, 3.3);
    const s = randRange(0.036, 0.062);
    pool.emitLinearPuff(
      false,
      px + Math.cos(angle) * 0.18,
      py + 0.07,
      pz + Math.sin(angle) * 0.18,
      Math.cos(angle) * speed + dx * 0.5,
      randRange(2.2, 4.0),
      Math.sin(angle) * speed + dz * 0.5,
      12.8,
      1.0,
      py + s * 0.7,
      0.44,
      pickColor(pal.chunkColors),
      pal.emissiveIntensity,
      s,
      s * randRange(0.75, 1.15),
      s * randRange(0.8, 1.2),
      0.42,
      0.06,
      0.95,
      1.85,
      randRange(0.34, 0.52),
      15,
    );
  }

  // Primary crisp stomp shockwave ring
  pool.emitRing(
    px,
    py + 0.044,
    pz,
    0.22,
    1.32,
    2.8,
    pal.ringColor,
    pal.ringAdditive,
    surface === 'water' ? 0.84 : 0.72,
    1.55,
    yaw,
    randRange(-1.8, 1.8),
    0.06,
    1,
    0.36,
  );

  // Secondary inner settle ring
  pool.emitRing(
    px,
    py + 0.038,
    pz,
    0.12,
    0.86,
    1.9,
    surface === 'water' ? pal.sparkleColor : pal.ringColor,
    pal.ringAdditive,
    0.52,
    1.5,
    yaw + Math.PI * 0.125,
    randRange(-1.2, 1.2),
    0.03,
    1,
    0.46,
  );
}

/**
 * Crisp expanding low-poly dust/splash ring + radial spray on hop takeoff
 * or heavy armored landing.
 */
export function spawnJumpBurstEffect(
  pool: LocomotionVfxPool,
  pos: THREE.Vector3,
  surface: SurfaceType,
  isLanding: boolean,
): void {
  if (pool.isDisposed() || !isFiniteVec3(pos)) return;

  const pal = SURFACE_PALETTES[surface];
  const px = pos.x;
  const py = pos.y;
  const pz = pos.z;
  const baseRot = randRange(0, TWO_PI);

  if (!isLanding) {
    // Nimble hop takeoff burst
    const count = surface === 'water' ? 6 : 5;
    for (let i = 0; i < count; i++) {
      const angle = baseRot + (i / count) * TWO_PI + randRange(-0.26, 0.26);
      const speed = surface === 'water' ? randRange(1.4, 2.7) : randRange(1.2, 2.3);
      const s = surface === 'water' ? randRange(0.044, 0.078) : randRange(0.068, 0.112);

      pool.emitLinearPuff(
        false,
        px + Math.cos(angle) * randRange(0.1, 0.22),
        py + randRange(0.04, 0.1),
        pz + Math.sin(angle) * randRange(0.1, 0.22),
        Math.cos(angle) * speed,
        surface === 'water' ? randRange(2.1, 3.6) : randRange(0.7, 1.55),
        Math.sin(angle) * speed,
        surface === 'water' ? 10.6 : 0.2,
        surface === 'water' ? 1.5 : 5.4,
        surface === 'water' ? py + 0.02 : -1e6,
        surface === 'water' ? 0.22 : 0,
        pickColor(pal.puffColors),
        pal.emissiveIntensity,
        s,
        s * randRange(0.78, 1.05),
        s,
        surface === 'water' ? 0.32 : 1.48,
        0.1,
        randRange(0.62, 0.78),
        1.45,
        randRange(0.24, 0.38),
        7,
      );
    }

    // Expanding hop ground ring
    pool.emitRing(
      px,
      py + 0.04,
      pz,
      0.16,
      0.92,
      2.5,
      pal.ringColor,
      pal.ringAdditive,
      surface === 'water' ? 0.78 : 0.62,
      1.5,
      baseRot,
      randRange(-1.6, 1.6),
      0.04,
      1,
      0.28,
    );

    if (surface === 'water') {
      pool.emitRing(
        px,
        py + 0.036,
        pz,
        0.1,
        1.12,
        1.6,
        pal.sparkleColor,
        true,
        0.56,
        1.35,
        baseRot + 0.4,
        0,
        0,
        1,
        0.48,
      );
    }
    return;
  }

  // Heavy armored landing impact!
  const puffCount = 9;
  for (let i = 0; i < puffCount; i++) {
    const angle = baseRot + (i / puffCount) * TWO_PI + randRange(-0.16, 0.16);
    const speed = randRange(2.3, 4.3);
    const s = surface === 'water' ? randRange(0.058, 0.105) : randRange(0.095, 0.165);

    pool.emitLinearPuff(
      false,
      px + Math.cos(angle) * randRange(0.14, 0.3),
      py + randRange(0.05, 0.14),
      pz + Math.sin(angle) * randRange(0.14, 0.3),
      Math.cos(angle) * speed,
      surface === 'water' ? randRange(2.6, 4.5) : randRange(0.75, 1.85),
      Math.sin(angle) * speed,
      surface === 'water' ? 11.2 : -0.2,
      surface === 'water' ? 1.6 : 5.1,
      surface === 'water' ? py + 0.02 : -1e6,
      surface === 'water' ? 0.24 : 0,
      pickColor(pal.puffColors),
      pal.emissiveIntensity,
      s,
      s * randRange(0.72, 0.96),
      s,
      surface === 'water' ? 0.36 : 1.72,
      0.09,
      randRange(0.72, 0.88),
      1.45,
      randRange(0.34, 0.54),
      7.5,
    );
  }

  // Heavy bouncing pebbles / water crown droplets
  const chunkCount = 6;
  for (let i = 0; i < chunkCount; i++) {
    const angle = baseRot + ((i + 0.5) / chunkCount) * TWO_PI + randRange(-0.25, 0.25);
    const speed = randRange(1.8, 3.6);
    const s = randRange(0.038, 0.068);
    pool.emitLinearPuff(
      false,
      px + Math.cos(angle) * 0.2,
      py + 0.08,
      pz + Math.sin(angle) * 0.2,
      Math.cos(angle) * speed,
      randRange(2.5, 4.6),
      Math.sin(angle) * speed,
      13.2,
      1.0,
      py + s * 0.7,
      0.45,
      pickColor(pal.chunkColors),
      pal.emissiveIntensity,
      s,
      s * randRange(0.75, 1.2),
      s * randRange(0.8, 1.2),
      0.4,
      0.06,
      0.95,
      1.9,
      randRange(0.36, 0.54),
      16,
    );
  }

  // Steel-on-stone landing sparks or cyan water spray glints
  if (surface === 'stone' || surface === 'water') {
    for (let i = 0; i < 3; i++) {
      const angle = randRange(0, TWO_PI);
      const speed = randRange(2.2, 4.0);
      pool.emitLinearPuff(
        true,
        px + Math.cos(angle) * 0.14,
        py + 0.08,
        pz + Math.sin(angle) * 0.14,
        Math.cos(angle) * speed,
        randRange(2.2, 3.9),
        Math.sin(angle) * speed,
        10.5,
        1.4,
        py + 0.02,
        0.35,
        pal.sparkleColor,
        0.95,
        0.032,
        0.032,
        0.058,
        0.18,
        0.06,
        0.94,
        1.75,
        randRange(0.22, 0.34),
        14,
      );
    }
  }

  // Wide outer shockwave ring + inner dust/ripple ring
  pool.emitRing(
    px,
    py + 0.046,
    pz,
    0.24,
    1.58,
    3.0,
    pal.ringColor,
    pal.ringAdditive,
    surface === 'water' ? 0.88 : 0.78,
    1.6,
    baseRot,
    randRange(-1.5, 1.5),
    0.07,
    1,
    0.38,
  );

  pool.emitRing(
    px,
    py + 0.038,
    pz,
    0.14,
    1.04,
    1.95,
    surface === 'water' ? pal.sparkleColor : pal.ringColor,
    pal.ringAdditive,
    0.56,
    1.45,
    baseRot + Math.PI * 0.125,
    randRange(-1.1, 1.1),
    0.03,
    1,
    0.5,
  );
}
