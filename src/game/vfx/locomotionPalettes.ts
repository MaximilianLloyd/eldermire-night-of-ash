import type * as THREE from 'three';
import type { SurfaceType } from '../types';

export type RollBurstPhase = 'launch' | 'mid' | 'land';
export type ActionBurstKind = 'heal' | 'stamina' | 'ember' | 'frost' | 'soul' | 'shrine';

// Pre-allocated fixed pool sizes: 112 + 40 + 28 = 180 meshes total.
// Solid + glow meshes share 1 DodecahedronGeometry(1, 0).
// Ring meshes share 1 RingGeometry(0.65, 1.0, 8).
export const SOLID_POOL_SIZE = 112;
export const GLOW_POOL_SIZE = 40;
export const RING_POOL_SIZE = 28;

export const TWO_PI = Math.PI * 2;
export const MAX_DT = 0.1;

export interface SurfacePalette {
  readonly puffColors: readonly number[];
  readonly chunkColors: readonly number[];
  readonly ringColor: number;
  readonly ringAdditive: boolean;
  readonly emissiveIntensity: number;
  readonly sparkleColor: number;
}

export const SURFACE_PALETTES: Record<SurfaceType, SurfacePalette> = {
  dirt: {
    puffColors: [0x826f5a, 0x695847, 0x99846c, 0x544638],
    chunkColors: [0x473b30, 0x5e4e3f, 0x786552],
    ringColor: 0x917d66,
    ringAdditive: false,
    emissiveIntensity: 0.34,
    sparkleColor: 0xb89f82,
  },
  stone: {
    puffColors: [0x9da7b2, 0x7d8794, 0xb8c1cc, 0x656e7a],
    chunkColors: [0x59626e, 0x77818f, 0xa2abb8],
    ringColor: 0xaab4c0,
    ringAdditive: false,
    emissiveIntensity: 0.36,
    sparkleColor: 0xffdf9e,
  },
  water: {
    puffColors: [0x56d9cc, 0x8af5e6, 0x3eb8ae, 0xc4fff7],
    chunkColors: [0x74ebe0, 0xb2fff5, 0x45c4ba],
    ringColor: 0x6ef0df,
    ringAdditive: true,
    emissiveIntensity: 0.54,
    sparkleColor: 0xd6fffb,
  },
  wood: {
    puffColors: [0x8f6b4a, 0x705136, 0xab825d, 0x593f29],
    chunkColors: [0x5c3f26, 0x7d5838, 0x9c724d],
    ringColor: 0x9c7856,
    ringAdditive: false,
    emissiveIntensity: 0.34,
    sparkleColor: 0xc99c6e,
  },
  grass: {
    puffColors: [0x5b8052, 0x44663f, 0x789e66, 0x705f4a],
    chunkColors: [0x3d5c37, 0x5d824f, 0x594a38],
    ringColor: 0x6e8c5d,
    ringAdditive: false,
    emissiveIntensity: 0.34,
    sparkleColor: 0x95bd79,
  },
};

export interface ActionPalette {
  readonly motes: readonly number[];
  readonly coreColor: number;
  readonly ringColor: number;
  readonly moteCount: number;
  readonly radiusStart: number;
  readonly radiusEnd: number;
  readonly riseSpeedMin: number;
  readonly riseSpeedMax: number;
  readonly angularSpeed: number;
  readonly ringMaxRadius: number;
  readonly lifeMin: number;
  readonly lifeMax: number;
}

export const ACTION_PALETTES: Record<ActionBurstKind, ActionPalette> = {
  heal: {
    motes: [0xd9383a, 0xff5c60, 0xffb3b5, 0xb01e26],
    coreColor: 0xff6b70,
    ringColor: 0xe64548,
    moteCount: 16,
    radiusStart: 0.72,
    radiusEnd: 0.24,
    riseSpeedMin: 1.55,
    riseSpeedMax: 2.35,
    angularSpeed: 5.2,
    ringMaxRadius: 1.32,
    lifeMin: 0.68,
    lifeMax: 0.98,
  },
  stamina: {
    motes: [0x5fe3b0, 0x9cfad8, 0x2ec48e, 0xd8fff0],
    coreColor: 0x7cf0c3,
    ringColor: 0x5fe3b0,
    moteCount: 16,
    radiusStart: 0.68,
    radiusEnd: 0.42,
    riseSpeedMin: 1.9,
    riseSpeedMax: 2.75,
    angularSpeed: 6.8,
    ringMaxRadius: 1.38,
    lifeMin: 0.58,
    lifeMax: 0.86,
  },
  ember: {
    motes: [0xff7a2f, 0xffb84d, 0xff4518, 0xffe49c],
    coreColor: 0xff943b,
    ringColor: 0xff7f2e,
    moteCount: 18,
    radiusStart: 0.54,
    radiusEnd: 0.92,
    riseSpeedMin: 1.85,
    riseSpeedMax: 2.8,
    angularSpeed: 5.6,
    ringMaxRadius: 1.44,
    lifeMin: 0.64,
    lifeMax: 0.96,
  },
  frost: {
    motes: [0x72c8ff, 0xc2ecff, 0x3b96e8, 0xf0faff],
    coreColor: 0x9ad8ff,
    ringColor: 0x72c8ff,
    moteCount: 16,
    radiusStart: 0.66,
    radiusEnd: 0.48,
    riseSpeedMin: 1.45,
    riseSpeedMax: 2.2,
    angularSpeed: 4.5,
    ringMaxRadius: 1.38,
    lifeMin: 0.72,
    lifeMax: 1.04,
  },
  soul: {
    motes: [0xb982ff, 0xdcc2ff, 0x8948f5, 0x7ef7eb],
    coreColor: 0xc594ff,
    ringColor: 0xb982ff,
    moteCount: 18,
    radiusStart: 0.92,
    radiusEnd: 0.18,
    riseSpeedMin: 1.6,
    riseSpeedMax: 2.45,
    angularSpeed: 6.2,
    ringMaxRadius: 1.46,
    lifeMin: 0.72,
    lifeMax: 1.06,
  },
  shrine: {
    motes: [0xffb84d, 0xf0c27b, 0xffeab0, 0xff7b29],
    coreColor: 0xffcf73,
    ringColor: 0xffc45e,
    moteCount: 22,
    radiusStart: 0.78,
    radiusEnd: 1.08,
    riseSpeedMin: 1.9,
    riseSpeedMax: 3.1,
    angularSpeed: 5.0,
    ringMaxRadius: 1.85,
    lifeMin: 0.8,
    lifeMax: 1.18,
  },
};

export const CAPE_EMBER_COLORS: readonly number[] = [0xff8c3b, 0xffc266, 0xd95626, 0xb8a693];

export interface PuffSlot {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshLambertMaterial | THREE.MeshBasicMaterial;
  readonly isLambert: boolean;
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  drag: number;
  groundY: number;
  bounce: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  endScaleMult: number;
  popInFrac: number;
  baseOpacity: number;
  fadePow: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  // Spiral motion parameters (used by spawnActionBurst)
  spiralMode: boolean;
  originX: number;
  originY: number;
  originZ: number;
  spiralAngle: number;
  spiralAngularVel: number;
  spiralRadiusStart: number;
  spiralRadiusEnd: number;
  spiralRiseSpeed: number;
  spiralPulseFreq: number;
}

export interface RingSlot {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  startRadius: number;
  endRadius: number;
  expandEasePow: number;
  baseOpacity: number;
  fadePow: number;
  yaw: number;
  spinY: number;
  riseSpeed: number;
  scaleZBias: number;
}

export function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function randInt(minInclusive: number, maxInclusive: number): number {
  return minInclusive + Math.floor(Math.random() * (maxInclusive - minInclusive + 1));
}

export function pickColor(palette: readonly number[]): number {
  return palette[Math.floor(Math.random() * palette.length)] ?? palette[0];
}

export function isFiniteVec3(v: THREE.Vector3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}
