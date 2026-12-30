// =============================================================================
// DETERMINISTIC MATH, MEGABONK EASING CURVES & FLOOR-CLEARANCE GEOMETRY
// =============================================================================

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0;
  const t = clamp(denom > 0.00001 ? (x - edge0) / denom : 0, 0, 1);
  return t * t * (3 - 2 * t);
}

export function easeOutQuad(t: number): number {
  const u = clamp(t, 0, 1);
  return 1 - (1 - u) * (1 - u);
}

export function easeInQuad(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u;
}

export function easeOutCubic(t: number): number {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

/** Snappy Megabonk overshoot curve — whips past target slightly then settles back. */
export function easeOutBack(t: number, overshoot = 1.55): number {
  const u = clamp(t, 0, 1) - 1;
  return 1 + (overshoot + 1) * u * u * u + overshoot * u * u;
}

/** Smooth 0 -> 1 -> 0 bell envelope between [start, end]. */
export function bellPulse(p: number, start: number, end: number): number {
  if (p <= start || p >= end) return 0;
  const u = (p - start) / Math.max(0.0001, end - start);
  return Math.sin(u * Math.PI);
}

/** Smoothly enters [0..inEnd], holds 1, exits [outStart..1]. */
export function trapezoidBlend(p: number, inEnd: number, outStart: number): number {
  if (p <= 0 || p >= 1) return 0;
  if (p < inEnd) return smoothstep(0, inEnd, p);
  if (p > outStart) return 1 - smoothstep(outStart, 1, p);
  return 1;
}

/**
 * Exact closed-form lowest Y in `rigOffsetGroup` space across a leg's knee cop,
 * sabaton front toe, and sabaton back heel. Zero allocations.
 */
export function computeLegLowestY(hipY: number, hipX: number, kneeX: number): number {
  const cosH = Math.cos(hipX);
  const sinH = Math.sin(hipX);
  // Knee cop lower-front corner in hip local space: (0, -0.45, -0.11)
  const kneeBotY = hipY - 0.45 * cosH + 0.11 * sinH;
  // Knee pivot Y in rigOffsetGroup space
  const ky = hipY - 0.41 * cosH;
  const a = hipX + kneeX;
  const cosA = Math.cos(a);
  const sinA = Math.sin(a);
  // Sabaton front toe (0, -0.425, -0.17) and back heel (0, -0.425, +0.08)
  const toeY = ky - 0.425 * cosA + 0.17 * sinA;
  const heelY = ky - 0.425 * cosA - 0.08 * sinA;
  return Math.min(kneeBotY, toeY, heelY);
}

/**
 * Evaluates a 3-phase attack curve:
 * - Windup [0 .. activeStart]: anticipation coil
 * - Active [activeStart .. activeEnd]: snappy overshoot whip
 * - Follow-through [activeEnd .. 1]: recoil bounce returning to rest
 */
export function sampleSwing3(
  p: number,
  activeStart: number,
  activeEnd: number,
  restVal: number,
  windupVal: number,
  strikeVal: number,
  overshoot = 1.35
): number {
  if (p < activeStart) {
    const w = easeOutQuad(p / Math.max(0.001, activeStart));
    return lerp(restVal, windupVal, w);
  }
  if (p < activeEnd) {
    const s = easeOutBack((p - activeStart) / Math.max(0.001, activeEnd - activeStart), overshoot);
    return lerp(windupVal, strikeVal, s);
  }
  const r = smoothstep(activeEnd, 1, p);
  return lerp(strikeVal, restVal, r);
}
