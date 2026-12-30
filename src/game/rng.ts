/**
 * Deterministic procedural RNG, math, and 2D noise utilities
 * for ELDERMIRE: NIGHT OF ASH.
 *
 * Zero external dependencies; strict TypeScript compatible.
 */

/**
 * Deterministic Mulberry32 pseudo-random number generator.
 */
export class SeededRNG {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Returns a float uniformly distributed in [0, 1). */
  next(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns a float uniformly distributed in [min, max). */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Returns an integer uniformly distributed in [min, max] (inclusive). */
  int(min: number, max: number): number {
    const lo = Math.ceil(min);
    const hi = Math.floor(max);
    if (hi <= lo) return lo;
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }

  /** Picks a uniformly random element from a non-empty array. */
  pick<T>(arr: readonly T[]): T {
    if (arr.length === 0) {
      throw new Error('SeededRNG.pick: cannot pick from an empty array');
    }
    return arr[Math.floor(this.next() * arr.length)]!;
  }

  /** Returns true with the given probability in [0, 1]. */
  chance(probability: number): boolean {
    return this.next() < probability;
  }
}

/** Clamps `v` into the closed interval [min, max]. */
export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/** Linearly interpolates between `a` and `b` by factor `t`. */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Cubic Hermite interpolation between `edge0` and `edge1`. */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) {
    return x < edge0 ? 0 : 1;
  }
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Fast deterministic 2D integer hash returning a value in [0, 1).
 * Uses 32-bit integer mixing for cross-platform bit-exact determinism.
 */
export function hash2D(ix: number, iz: number, seed = 1337): number {
  let h = ((seed | 0) + 0x9e3779b9) | 0;
  h = (h ^ Math.imul(ix | 0, 0x27d4eb2d)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = (h ^ Math.imul(iz | 0, 0x165667b1)) | 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

/**
 * Smoothly interpolated 2D value noise in [0, 1] using a C2-continuous quintic fade.
 */
export function valueNoise2D(x: number, z: number, seed = 1337): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;

  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);

  const v00 = hash2D(ix, iz, seed);
  const v10 = hash2D(ix + 1, iz, seed);
  const v01 = hash2D(ix, iz + 1, seed);
  const v11 = hash2D(ix + 1, iz + 1, seed);

  const nx0 = v00 + (v10 - v00) * ux;
  const nx1 = v01 + (v11 - v01) * ux;
  return nx0 + (nx1 - nx0) * uz;
}

/**
 * 2D Fractional Brownian Motion (fBm) normalized to [0, 1].
 * Rotates each octave by an exact orthonormal (0.8, 0.6) matrix to eliminate axial grid bias.
 */
export function fbm2D(
  x: number,
  z: number,
  octaves = 4,
  lacunarity = 2.05,
  gain = 0.5,
  seed = 1337,
): number {
  let sum = 0;
  let amp = 1;
  let maxAmp = 0;
  let px = x;
  let pz = z;

  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(px, pz, (seed + Math.imul(i, 1013)) | 0) * amp;
    maxAmp += amp;

    const nx = (px * 0.8 - pz * 0.6) * lacunarity;
    const nz = (px * 0.6 + pz * 0.8) * lacunarity;
    px = nx;
    pz = nz;
    amp *= gain;
  }

  return maxAmp > 0 ? sum / maxAmp : 0;
}

/**
 * 2D ridged multifractal noise normalized to [0, 1].
 * Produces sharp ridges and deep ravines suitable for dark-forest terrain and crags.
 */
export function ridged2D(
  x: number,
  z: number,
  octaves = 4,
  seed = 1337,
): number {
  const lacunarity = 2.1;
  const gain = 0.5;

  let sum = 0;
  let amp = 1;
  let maxAmp = 0;
  let weight = 1;
  let px = x;
  let pz = z;

  for (let i = 0; i < octaves; i++) {
    const n = valueNoise2D(px, pz, (seed + Math.imul(i, 1619)) | 0);
    let signal = 1 - Math.abs(n * 2 - 1);
    signal = signal * signal * weight;
    weight = clamp(signal * 2, 0, 1);

    sum += signal * amp;
    maxAmp += amp;

    const nx = (px * 0.8 - pz * 0.6) * lacunarity;
    const nz = (px * 0.6 + pz * 0.8) * lacunarity;
    px = nx;
    pz = nz;
    amp *= gain;
  }

  return maxAmp > 0 ? sum / maxAmp : 0;
}

/**
 * Squared Euclidean distance from point (px, pz) to line segment (ax, az)-(bx, bz).
 */
export function distToSegmentSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const apx = px - ax;
  const apz = pz - az;
  const abLenSq = abx * abx + abz * abz;
  if (abLenSq === 0) {
    return apx * apx + apz * apz;
  }
  const t = clamp((apx * abx + apz * abz) / abLenSq, 0, 1);
  const dx = apx - abx * t;
  const dz = apz - abz * t;
  return dx * dx + dz * dz;
}
