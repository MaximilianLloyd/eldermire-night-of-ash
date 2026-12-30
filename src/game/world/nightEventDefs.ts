import type { BiomeId, EnemyArchetypeId } from '../types';
import { BIOMES, ELDER_SEALS, SHRINES, WATER_LEVEL } from '../config';
import { clamp, type SeededRNG } from '../rng';
import type { TerrainSystem } from '../terrain';

export type NightEventType =
  | 'astral_starfall'
  | 'cursed_pyre_ambush'
  | 'spectral_lantern_guide';

export type NightEventPhase = 'incoming' | 'active' | 'completing' | 'expired';

export type NightEventSfxKind =
  | 'comet_streak'
  | 'comet_impact'
  | 'pyre_ignite'
  | 'pyre_pulse'
  | 'pyre_erupt'
  | 'wisp_appear'
  | 'wisp_chime'
  | 'wisp_arrive'
  | 'harvest';

export interface Vec3Coords {
  x: number;
  y: number;
  z: number;
}

export type NightEventTerrain =
  | TerrainSystem
  | {
      getHeight?: (x: number, z: number) => number;
      getHeightAt?: (x: number, z: number) => number;
      getNormal?: (x: number, z: number, out?: { set: (x: number, y: number, z: number) => unknown }) => unknown;
      getBiome?: (x: number, z: number) => BiomeId;
      isWater?: (x: number, z: number) => boolean;
      resolveCollision?: (x: number, z: number, radius: number) => { x: number; z: number; collided: boolean };
    };

export interface NightEventAnnouncement {
  eventId: string;
  type: NightEventType;
  title: string;
  subtitle: string;
  accentColor: string;
  accentHex: number;
  phase: 'start' | 'update' | 'complete' | 'expire';
  worldPos: Vec3Coords;
  durationSec?: number;
}

export interface NightEventReward {
  eventId: string;
  type: NightEventType;
  biome: BiomeId;
  xp: number;
  ashShards: number;
  essence: number;
  bonusDropChance: number;
  preferredDropKind: 'weapon_or_relic' | 'relic_or_consumable' | 'consumable';
  position: Vec3Coords;
  label: string;
}

export interface NightEventAmbushRequest {
  eventId: string;
  type: NightEventType;
  biome: BiomeId;
  center: Vec3Coords;
  radius: number;
  count: number;
  archetypes: EnemyArchetypeId[];
  waveIndex: number;
}

export interface NightEventCallbacks {
  onAnnounce?: (announcement: NightEventAnnouncement) => void;
  onReward?: (reward: NightEventReward) => void;
  onSfx?: (sfx: NightEventSfxKind, worldPos: Vec3Coords) => void;
  onSpawnAmbush?: (request: NightEventAmbushRequest) => void;
}

export interface NightEventGuideTarget {
  id: string;
  name: string;
  kind: 'elder_seal' | 'shrine' | 'landmark';
  x: number;
  z: number;
  activated: boolean;
}

export interface NightEventUpdateContext {
  playerPos: Vec3Coords;
  playerYaw?: number;
  isDead?: boolean;
  inSafeShrine?: boolean;
  guideTargets?: readonly NightEventGuideTarget[];
  shrines?: readonly { x: number; z: number; kindled?: boolean }[];
}

export interface NightEventActiveSnapshot {
  id: string;
  type: NightEventType;
  title: string;
  phase: NightEventPhase;
  position: Vec3Coords;
  progress: number;
  timeRemainingSec: number;
  accentColor: string;
  accentHex: number;
  destinationName?: string;
}

export interface NightEventDef {
  type: NightEventType;
  title: string;
  startSubtitle: string;
  completeTitle: string;
  completeSubtitle: string;
  expireSubtitle: string;
  accentColor: string;
  accentHex: number;
  secondaryHex: number;
  weight: number;
  minSpawnDist: number;
  maxSpawnDist: number;
  durationSec: number;
  triggerRadius: number;
  baseXp: number;
  baseAshShards: number;
  baseEssence: number;
  bonusDropChance: number;
  preferredDropKind: NightEventReward['preferredDropKind'];
  biomeWeights: Partial<Record<BiomeId, number>>;
}

export const NIGHT_EVENT_TYPES: readonly NightEventType[] = [
  'astral_starfall',
  'cursed_pyre_ambush',
  'spectral_lantern_guide',
];

export const NIGHT_EVENT_CONFIG = {
  initialCalmSec: 50,
  cooldownMinSec: 75,
  cooldownMaxSec: 110,
  safeShrineRadius: 22,
  shrineExitGraceSec: 4,
  worldPlayableBound: 226,
  waterLevel: WATER_LEVEL,
  cometFlightSec: 2.35,
  cometStartAltitude: 72,
  cometLateralOffset: 24,
  pyreCircleRadius: 7.5,
  pyreChargeSec: 13.5,
  pyreOuterChargeScale: 0.35,
  pyreKillChargeBonus: 0.22,
  wispMoveSpeed: 6.2,
  wispHoverHeight: 1.55,
  wispWaitDist: 16,
  wispResumeDist: 12.5,
  wispArriveDist: 4.5,
  wispPlayerArriveDist: 14,
  wispBreadcrumbIntervalSec: 0.48,
  wispMaxLegDist: 115,
} as const;

export const NIGHT_EVENT_DEFS: Record<NightEventType, NightEventDef> = {
  astral_starfall: {
    type: 'astral_starfall',
    title: 'Astral Starfall',
    startSubtitle: 'A comet splits the canopy nearby — seek the starlight pillar',
    completeTitle: 'Starfall Harvested',
    completeSubtitle: 'Celestial ash and star-forged resonance pour into your lantern',
    expireSubtitle: 'The fallen star cools to lifeless cinder',
    accentColor: '#7be4ff',
    accentHex: 0x7be4ff,
    secondaryHex: 0xffe49e,
    weight: 1.15,
    minSpawnDist: 25,
    maxSpawnDist: 42,
    durationSec: 75,
    triggerRadius: 4.2,
    baseXp: 165,
    baseAshShards: 48,
    baseEssence: 14,
    bonusDropChance: 0.65,
    preferredDropKind: 'weapon_or_relic',
    biomeWeights: { moonlit_barrows: 1.35, moss_ruins: 1.15, obsidian_citadel: 1.2 },
  },
  cursed_pyre_ambush: {
    type: 'cursed_pyre_ambush',
    title: 'Cursed Pyre Surge',
    startSubtitle: 'A ritual circle ignites beneath the ash — hold the sigil to claim its essence',
    completeTitle: 'Pyre Surge Overloaded',
    completeSubtitle: 'The cursed sigil shatters in a fountain of stolen essence',
    expireSubtitle: 'The profane runes gutter out into cold mist',
    accentColor: '#c87cff',
    accentHex: 0xb85cff,
    secondaryHex: 0xff4f8b,
    weight: 1.0,
    minSpawnDist: 12,
    maxSpawnDist: 21,
    durationSec: 55,
    triggerRadius: 7.5,
    baseXp: 195,
    baseAshShards: 32,
    baseEssence: 42,
    bonusDropChance: 0.48,
    preferredDropKind: 'relic_or_consumable',
    biomeWeights: { blackwater_marsh: 1.25, briar_hollow: 1.3, obsidian_citadel: 1.35, lantern_clearing: 0.45 },
  },
  spectral_lantern_guide: {
    type: 'spectral_lantern_guide',
    title: 'Spectral Lantern Guide',
    startSubtitle: "A pale-gold Will-o'-Wisp beckons toward an unawakened relic of the mire",
    completeTitle: "Wisp's Blessing",
    completeSubtitle: 'The lantern spirit dissolves in warm gold at your destination',
    expireSubtitle: 'The wandering lantern fades back into the dark pines',
    accentColor: '#ffe082',
    accentHex: 0xffe082,
    secondaryHex: 0xfff7cf,
    weight: 0.95,
    minSpawnDist: 7,
    maxSpawnDist: 12,
    durationSec: 85,
    triggerRadius: 5.5,
    baseXp: 145,
    baseAshShards: 26,
    baseEssence: 24,
    bonusDropChance: 0.32,
    preferredDropKind: 'consumable',
    biomeWeights: { lantern_clearing: 1.4, whispering_pines: 1.3, moss_ruins: 1.15 },
  },
};

export const BIOME_AMBUSH_POOL: Record<BiomeId, readonly EnemyArchetypeId[]> = {
  lantern_clearing: ['hollow_woodsman', 'blighted_hound'],
  whispering_pines: ['hollow_woodsman', 'blighted_hound', 'skeleton_swordsman'],
  moss_ruins: ['skeleton_swordsman', 'skeleton_halberdier', 'restless_wraith'],
  blackwater_marsh: ['mire_lurker', 'drowned_knight', 'restless_wraith'],
  moonlit_barrows: ['skeleton_swordsman', 'skeleton_halberdier', 'restless_wraith'],
  briar_hollow: ['thorn_golem', 'blighted_hound', 'restless_wraith'],
  obsidian_citadel: ['drowned_knight', 'skeleton_halberdier', 'restless_wraith'],
};

export function sampleTerrainHeight(terrain: NightEventTerrain, x: number, z: number): number {
  const t = terrain as { getHeightAt?: (x: number, z: number) => number; getHeight?: (x: number, z: number) => number };
  if (typeof t.getHeightAt === 'function') return t.getHeightAt(x, z);
  if (typeof t.getHeight === 'function') return t.getHeight(x, z);
  return 0;
}

export function sampleTerrainBiome(terrain: NightEventTerrain, x: number, z: number): BiomeId {
  return typeof terrain.getBiome === 'function' ? terrain.getBiome(x, z) : 'whispering_pines';
}

export function findSpotAhead(
  terrain: NightEventTerrain,
  p: Vec3Coords,
  yaw: number,
  minD: number,
  maxD: number,
  cone: number,
  rng: Pick<SeededRNG, 'range'>,
): Vec3Coords {
  const b = NIGHT_EVENT_CONFIG.worldPlayableBound;
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  let bestX = clamp(p.x + fx * minD, -b, b);
  let bestZ = clamp(p.z + fz * minD, -b, b);
  let bestY = -999;

  for (let i = 0; i < 10; i++) {
    const spread = i < 6 ? cone : Math.PI;
    const ang = rng.range(-spread, spread);
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const d = rng.range(minD, maxD);
    let cx = clamp(p.x + (fx * c - fz * s) * d, -b, b);
    let cz = clamp(p.z + (fx * s + fz * c) * d, -b, b);
    if (typeof terrain.resolveCollision === 'function') {
      const res = terrain.resolveCollision(cx, cz, 2.0);
      cx = clamp(res.x, -b, b);
      cz = clamp(res.z, -b, b);
    }
    const h = sampleTerrainHeight(terrain, cx, cz);
    if (h > bestY) {
      bestX = cx;
      bestZ = cz;
      bestY = h;
    }
    if (h >= NIGHT_EVENT_CONFIG.waterLevel + 0.35) return { x: cx, y: h, z: cz };
  }
  return { x: bestX, y: Math.max(bestY, NIGHT_EVENT_CONFIG.waterLevel + 0.15), z: bestZ };
}

export function getBiomeDangerMultiplier(biome: BiomeId): number {
  const tier = BIOMES[biome]?.dangerTier ?? 1;
  return 1 + Math.max(0, tier - 1) * 0.2;
}

export function computeEventReward(
  eventId: string,
  type: NightEventType,
  biome: BiomeId,
  position: Vec3Coords,
): NightEventReward {
  const def = NIGHT_EVENT_DEFS[type];
  const mult = getBiomeDangerMultiplier(biome);
  return {
    eventId,
    type,
    biome,
    xp: Math.round(def.baseXp * mult),
    ashShards: Math.round(def.baseAshShards * mult),
    essence: Math.round(def.baseEssence * mult),
    bonusDropChance: Math.min(0.95, def.bonusDropChance + (mult - 1) * 0.15),
    preferredDropKind: def.preferredDropKind,
    position: { x: position.x, y: position.y, z: position.z },
    label: def.completeTitle,
  };
}

export function pickWeightedNightEvent(
  biome: BiomeId,
  lastType: NightEventType | null,
  hasGuideTarget: boolean,
  rng?: Pick<SeededRNG, 'next'>,
): NightEventType {
  let total = 0;
  const weights: Array<{ type: NightEventType; w: number }> = [];
  for (const type of NIGHT_EVENT_TYPES) {
    if (type === 'spectral_lantern_guide' && !hasGuideTarget) continue;
    const def = NIGHT_EVENT_DEFS[type];
    let w = def.weight * (def.biomeWeights[biome] ?? 1.0);
    if (type === lastType) w *= 0.22;
    if (w > 0) {
      weights.push({ type, w });
      total += w;
    }
  }
  if (weights.length === 0 || total <= 0) return 'astral_starfall';
  let roll = (rng ? rng.next() : Math.random()) * total;
  for (const entry of weights) {
    roll -= entry.w;
    if (roll <= 0) return entry.type;
  }
  return weights[weights.length - 1]!.type;
}

export function isWithinSafeShrine(
  pos: Vec3Coords,
  shrines?: readonly { x: number; z: number; kindled?: boolean }[],
): boolean {
  const list = shrines ?? SHRINES;
  const rSq = NIGHT_EVENT_CONFIG.safeShrineRadius * NIGHT_EVENT_CONFIG.safeShrineRadius;
  for (let i = 0; i < list.length; i++) {
    const s = list[i]!;
    const dx = pos.x - s.x;
    const dz = pos.z - s.z;
    if (dx * dx + dz * dz <= rSq) return true;
  }
  return false;
}

export function pickAmbushArchetypes(
  biome: BiomeId,
  count: number,
  rng: Pick<SeededRNG, 'pick'>,
): EnemyArchetypeId[] {
  const pool = BIOME_AMBUSH_POOL[biome] ?? BIOME_AMBUSH_POOL.whispering_pines;
  const result: EnemyArchetypeId[] = [];
  for (let i = 0; i < count; i++) result.push(rng.pick(pool));
  return result;
}

export function pickGuideDestination(
  playerPos: Vec3Coords,
  guideTargets?: readonly NightEventGuideTarget[],
): { x: number; z: number; name: string } | null {
  const candidates: NightEventGuideTarget[] = guideTargets
    ? guideTargets.filter((t) => !t.activated)
    : [
        ...ELDER_SEALS.filter((s) => !s.broken).map((s) => ({
          id: s.id, name: s.name, kind: 'elder_seal' as const, x: s.x, z: s.z, activated: s.broken,
        })),
        ...SHRINES.filter((s) => !s.kindled).map((s) => ({
          id: s.id, name: s.name, kind: 'shrine' as const, x: s.x, z: s.z, activated: s.kindled,
        })),
      ];

  let best: NightEventGuideTarget | null = null;
  let bestScore = Infinity;
  for (const c of candidates) {
    const dist = Math.hypot(c.x - playerPos.x, c.z - playerPos.z);
    if (dist < 14) continue;
    const score = c.kind === 'elder_seal' ? dist * 0.85 : dist;
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }
  if (!best) return null;

  const dx = best.x - playerPos.x;
  const dz = best.z - playerPos.z;
  const dist = Math.hypot(dx, dz);
  const maxLeg = NIGHT_EVENT_CONFIG.wispMaxLegDist;
  if (dist > maxLeg) {
    const bound = NIGHT_EVENT_CONFIG.worldPlayableBound;
    const scale = maxLeg / dist;
    return {
      x: clamp(playerPos.x + dx * scale, -bound, bound),
      z: clamp(playerPos.z + dz * scale, -bound, bound),
      name: `Path to ${best.name}`,
    };
  }
  return { x: best.x, z: best.z, name: best.name };
}
