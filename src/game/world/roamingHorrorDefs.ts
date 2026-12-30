import type * as THREE from 'three';
import type { WeaponElement } from '../types';

export type RoamingHorrorId =
  | 'horror_blood_alpha'
  | 'horror_pale_rider'
  | 'horror_gargoyle';

export type HorrorAIState =
  | 'patrol'
  | 'chase'
  | 'windup'
  | 'active'
  | 'recovery'
  | 'stagger'
  | 'return'
  | 'dying'
  | 'dead';

export type HorrorMoveKind =
  | 'melee'
  | 'charge'
  | 'leap_slam'
  | 'wing_slam'
  | 'shockwave_slam';

export type HorrorAnimStyle =
  | 'claw_combo'
  | 'claw_sweep'
  | 'leap_slam'
  | 'lance_charge'
  | 'sweeping_cleave'
  | 'steed_rear'
  | 'wing_slam'
  | 'dive_rend';

export interface HorrorMoveDef {
  id: string;
  kind: HorrorMoveKind;
  minRange: number;
  maxRange: number;
  damage: number;
  telegraphSec: number;
  activeSec: number;
  recoverySec: number;
  hitRange: number;
  hitArc: number;
  unblockable: boolean;
  lungeSpeed?: number;
  leapHeight?: number;
  comboHits?: number;
  shockwaveRadius?: number;
  shockwaveDamage?: number;
  shockwaveColor?: number;
  animStyle: HorrorAnimStyle;
  weight: number;
}

export interface RoamingHorrorDef {
  id: RoamingHorrorId;
  name: string;
  subtitle: string;
  isUndead: boolean;
  canFly: boolean;
  maxHp: number;
  maxPoise: number;
  patrolSpeed: number;
  chaseSpeed: number;
  turnSpeed: number;
  radius: number;
  heightOffset: number;
  scale: number;
  aggroRange: number;
  leashRange: number;
  loseTargetRange: number;
  knockbackResist: number;
  xpReward: number;
  weaponId: string;
  relicId: string;
  elementWeakness: WeaponElement;
  elementResist: WeaponElement;
  accentColor: number;
  ambientSfx: string;
  engageSfx: string;
  attackSfx: string;
  waypoints: ReadonlyArray<readonly [number, number]>;
  moves: readonly HorrorMoveDef[];
}

export interface RoamingHorrorAttackHit {
  id: string;
  name: string;
  damage: number;
  attackerPos: THREE.Vector3;
  unblockable: boolean;
}

export interface RoamingHorrorDeathEvent {
  id: string;
  name: string;
  position: THREE.Vector3;
  xpReward: number;
  weaponId: string;
  relicId: string;
}

export interface RoamingHorrorCallbacks {
  onAttackHit: (hit: RoamingHorrorAttackHit) => void;
  onShockwave: (pos: THREE.Vector3, radius: number, damage: number, color: number) => void;
  onGrowl: (pos: THREE.Vector3, sfxId: string) => void;
  onEngage: (name: string, pos: THREE.Vector3) => void;
  onDeath: (ev: RoamingHorrorDeathEvent) => void;
}

export interface RoamingHorrorPlayerHit {
  id: string;
  name: string;
  hitPos: THREE.Vector3;
  damage: number;
  isCrit: boolean;
  killed: boolean;
  staggered: boolean;
}

export interface RoamingHorrorSpellHit {
  id: string;
  name: string;
  hitPos: THREE.Vector3;
  damage: number;
  killed: boolean;
  staggered: boolean;
}

export interface RoamingHorrorLockCandidate {
  id: string;
  position: THREE.Vector3;
  heightOffset: number;
  name: string;
}

export function steerYaw(current: number, target: number, maxStep: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  if (Math.abs(diff) <= maxStep) return target;
  let next = (current + Math.sign(diff) * maxStep) % (Math.PI * 2);
  if (next > Math.PI) next -= Math.PI * 2;
  if (next < -Math.PI) next += Math.PI * 2;
  return next;
}

export function findNearestWaypoint(
  x: number,
  z: number,
  waypoints: ReadonlyArray<readonly [number, number]>,
): { index: number; x: number; z: number } {
  let bestIdx = 0;
  let bestSq = Infinity;
  for (let i = 0; i < waypoints.length; i++) {
    const wp = waypoints[i]!;
    const dx = x - wp[0];
    const dz = z - wp[1];
    const dSq = dx * dx + dz * dz;
    if (dSq < bestSq) {
      bestSq = dSq;
      bestIdx = i;
    }
  }
  const chosen = waypoints[bestIdx]!;
  return { index: bestIdx, x: chosen[0], z: chosen[1] };
}

export function pickHorrorMove(
  moves: readonly HorrorMoveDef[],
  distPlayer: number,
): HorrorMoveDef | null {
  let totalW = 0;
  const eligible: HorrorMoveDef[] = [];
  for (const m of moves) {
    if (distPlayer >= m.minRange && distPlayer <= m.maxRange) {
      eligible.push(m);
      totalW += m.weight;
    }
  }
  if (eligible.length === 0) return null;
  let r = Math.random() * totalW;
  for (const m of eligible) {
    r -= m.weight;
    if (r <= 0) return m;
  }
  return eligible[eligible.length - 1]!;
}

export function computeHorrorDamage(
  def: RoamingHorrorDef,
  baseDmg: number,
  element: WeaponElement,
  parriedStagger: boolean,
  wasCrit: boolean,
): { damage: number; isCrit: boolean } {
  let dmg = baseDmg;
  let isCrit = wasCrit;
  if (element === 'silver' && (def.isUndead || def.id === 'horror_blood_alpha')) dmg *= 1.3;
  else if (element !== 'none' && def.elementWeakness === element) dmg *= 1.25;
  else if (element !== 'none' && def.elementResist === element) dmg *= 0.72;
  else if (element === 'abyssal') dmg *= 1.15;
  if (parriedStagger) {
    dmg *= 1.65;
    isCrit = true;
  }
  return { damage: Math.max(1, Math.round(dmg)), isCrit };
}

export function isBossAttackHit(
  bx: number, by: number, bz: number, yaw: number,
  move: HorrorMoveDef, p: THREE.Vector3,
): boolean {
  const dx = p.x - bx;
  const dz = p.z - bz;
  const dist = Math.hypot(dx, dz);
  if (dist > move.hitRange + 0.65 || Math.abs(p.y - by) > 3.6) return false;
  return dist < 1.35 || (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / dist >= Math.cos(move.hitArc * 0.5);
}

/**
 * Three roaming apex night-horrors patrolling Eldermire's forest, spine road,
 * and ruined bridgehead approaches.
 */
export const ROAMING_HORROR_DEFS: readonly RoamingHorrorDef[] = [
  {
    id: 'horror_blood_alpha',
    name: 'Fenrir-Blight, the Blood-Moon Alpha',
    subtitle: 'Apex Stalker of the Crimson Fang',
    isUndead: false,
    canFly: false,
    maxHp: 560,
    maxPoise: 115,
    patrolSpeed: 5.0,
    chaseSpeed: 8.8,
    turnSpeed: 6.2,
    radius: 1.15,
    heightOffset: 2.35,
    scale: 1.38,
    aggroRange: 25,
    leashRange: 62,
    loseTargetRange: 46,
    knockbackResist: 0.72,
    xpReward: 420,
    weaponId: 'abyssal_stiletto',
    relicId: 'vampiric_fang',
    elementWeakness: 'silver',
    elementResist: 'venom',
    accentColor: 0xdc2638,
    ambientSfx: 'ambient_wolf',
    engageSfx: 'boss_roar',
    attackSfx: 'growl_hound',
    waypoints: [
      [-68, 108], [-98, 86], [-86, 40], [-96, -18],
      [-82, -74], [-58, -94], [-50, -34], [-52, 34], [-54, 78],
    ],
    moves: [
      {
        id: 'blood_claw_combo', kind: 'melee', minRange: 0, maxRange: 5.4,
        damage: 23, telegraphSec: 0.48, activeSec: 0.48, recoverySec: 0.66,
        hitRange: 4.0, hitArc: 1.65, unblockable: false, lungeSpeed: 12.2,
        comboHits: 2, animStyle: 'claw_combo', weight: 1.8,
      },
      {
        id: 'blood_moon_leap', kind: 'leap_slam', minRange: 4.0, maxRange: 13.5,
        damage: 36, telegraphSec: 0.68, activeSec: 0.56, recoverySec: 0.92,
        hitRange: 4.4, hitArc: 1.8, unblockable: true, lungeSpeed: 17.0,
        leapHeight: 4.6, shockwaveRadius: 7.4, shockwaveDamage: 26,
        shockwaveColor: 0xdc2638, animStyle: 'leap_slam', weight: 1.35,
      },
      {
        id: 'crimson_rend', kind: 'melee', minRange: 0, maxRange: 3.9,
        damage: 27, telegraphSec: 0.42, activeSec: 0.24, recoverySec: 0.58,
        hitRange: 3.8, hitArc: 1.9, unblockable: false, lungeSpeed: 7.5,
        animStyle: 'claw_sweep', weight: 1.15,
      },
    ],
  },
  {
    id: 'horror_pale_rider',
    name: 'The Pale Rider of Gallows Road',
    subtitle: 'Headless Harvester of the Spine',
    isUndead: true,
    canFly: false,
    maxHp: 680,
    maxPoise: 140,
    patrolSpeed: 5.8,
    chaseSpeed: 9.2,
    turnSpeed: 4.8,
    radius: 1.28,
    heightOffset: 2.95,
    scale: 1.3,
    aggroRange: 27,
    leashRange: 66,
    loseTargetRange: 50,
    knockbackResist: 0.82,
    xpReward: 520,
    weaponId: 'wraith_soul_edge',
    relicId: 'crow_feather_anklet',
    elementWeakness: 'silver',
    elementResist: 'frost',
    accentColor: 0x3ef2ff,
    ambientSfx: 'wail_wraith',
    engageSfx: 'boss_roar',
    attackSfx: 'wail_wraith',
    waypoints: [
      [2, 54], [-7, 26], [5, -14], [-4, -62],
      [0, -108], [14, -66], [16, -16], [8, 28],
    ],
    moves: [
      {
        id: 'spectral_lance_charge', kind: 'charge', minRange: 4.6, maxRange: 17.5,
        damage: 40, telegraphSec: 0.72, activeSec: 0.62, recoverySec: 0.96,
        hitRange: 4.9, hitArc: 1.1, unblockable: true, lungeSpeed: 18.5,
        animStyle: 'lance_charge', weight: 1.55,
      },
      {
        id: 'gallows_sweeping_cleave', kind: 'melee', minRange: 0, maxRange: 5.4,
        damage: 32, telegraphSec: 0.56, activeSec: 0.28, recoverySec: 0.72,
        hitRange: 5.1, hitArc: 2.2, unblockable: false, lungeSpeed: 6.0,
        animStyle: 'sweeping_cleave', weight: 1.6,
      },
      {
        id: 'phantom_trample', kind: 'shockwave_slam', minRange: 0, maxRange: 6.4,
        damage: 36, telegraphSec: 0.86, activeSec: 0.3, recoverySec: 1.05,
        hitRange: 4.6, hitArc: 1.6, unblockable: true, shockwaveRadius: 8.6,
        shockwaveDamage: 30, shockwaveColor: 0x3ef2ff, animStyle: 'steed_rear', weight: 1.1,
      },
    ],
  },
  {
    id: 'horror_gargoyle',
    name: 'Obsidian Gargoyle Sentinel',
    subtitle: 'Winged Warden of the Shattered Span',
    isUndead: false,
    canFly: true,
    maxHp: 740,
    maxPoise: 160,
    patrolSpeed: 5.5,
    chaseSpeed: 8.5,
    turnSpeed: 5.4,
    radius: 1.25,
    heightOffset: 2.75,
    scale: 1.38,
    aggroRange: 27,
    leashRange: 64,
    loseTargetRange: 48,
    knockbackResist: 0.85,
    xpReward: 560,
    weaponId: 'obsidian_warhammer',
    relicId: 'iron_oath_seal',
    elementWeakness: 'abyssal',
    elementResist: 'venom',
    accentColor: 0xff6a2a,
    ambientSfx: 'rumble_golem',
    engageSfx: 'boss_roar',
    attackSfx: 'rumble_golem',
    waypoints: [
      [-104, -14], [-94, -58], [-68, -96], [-34, -118],
      [-18, -120], [-34, -84], [-64, -46], [-88, -20],
    ],
    moves: [
      {
        id: 'basalt_wing_slam', kind: 'wing_slam', minRange: 0, maxRange: 7.6,
        damage: 44, telegraphSec: 0.88, activeSec: 0.34, recoverySec: 1.08,
        hitRange: 4.9, hitArc: 1.9, unblockable: true, leapHeight: 3.4,
        shockwaveRadius: 9.2, shockwaveDamage: 34, shockwaveColor: 0xff5a22,
        animStyle: 'wing_slam', weight: 1.4,
      },
      {
        id: 'sweeping_stone_claws', kind: 'melee', minRange: 0, maxRange: 4.9,
        damage: 29, telegraphSec: 0.54, activeSec: 0.46, recoverySec: 0.74,
        hitRange: 4.7, hitArc: 2.0, unblockable: false, lungeSpeed: 7.8,
        comboHits: 2, animStyle: 'claw_combo', weight: 1.65,
      },
      {
        id: 'obsidian_dive_rend', kind: 'charge', minRange: 4.8, maxRange: 16.0,
        damage: 38, telegraphSec: 0.66, activeSec: 0.54, recoverySec: 0.88,
        hitRange: 4.5, hitArc: 1.35, unblockable: false, lungeSpeed: 16.2,
        leapHeight: 2.2, animStyle: 'dive_rend', weight: 1.25,
      },
    ],
  },
];

export const ROAMING_HORROR_BY_ID: Record<RoamingHorrorId, RoamingHorrorDef> = {
  horror_blood_alpha: ROAMING_HORROR_DEFS[0]!,
  horror_pale_rider: ROAMING_HORROR_DEFS[1]!,
  horror_gargoyle: ROAMING_HORROR_DEFS[2]!,
};
