import type * as THREE from 'three';

export type BiomeId =
  | 'lantern_clearing'
  | 'whispering_pines'
  | 'moss_ruins'
  | 'blackwater_marsh'
  | 'moonlit_barrows'
  | 'briar_hollow'
  | 'obsidian_citadel';

export type SurfaceType = 'dirt' | 'stone' | 'water' | 'wood' | 'grass';

export type WeaponClass =
  | 'dagger'
  | 'sword'
  | 'axe'
  | 'polearm'
  | 'greatsword'
  | 'scythe';

export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export type WeaponElement = 'none' | 'silver' | 'venom' | 'frost' | 'ember' | 'abyssal';

export interface WeaponStats {
  damage: number;
  speed: number; // swings per second multiplier (e.g. 0.65 - 1.65)
  reach: number; // world units (e.g. 1.7 - 3.9)
  staminaCost: number;
  heavyStaminaCost: number;
  critChance: number; // 0.0 - 0.6
  poiseDamage: number; // stagger power
  strScaling: number; // multiplier on STR bonus
  dexScaling: number; // multiplier on DEX bonus
  lifesteal?: number; // HP restored on hit
  element: WeaponElement;
  elementDamage?: number;
}

export interface WeaponDef {
  id: string;
  baseId: string;
  name: string;
  weaponClass: WeaponClass;
  rarity: ItemRarity;
  stats: WeaponStats;
  lore: string;
  specialDesc?: string;
  meshStyle: string; // key for 3D weapon mesh builder
  accentColor: number; // hex color for glow / trim
  salvageXp: number;
  prefix?: string;
  instanceId?: string;
}

export interface RelicModifiers {
  maxHpBonus?: number;
  maxStaminaBonus?: number;
  staminaRegenMult?: number; // e.g. 0.15 for +15%
  damageMult?: number;
  critBonus?: number;
  damageReduction?: number; // 0 - 0.35
  hpOnKill?: number;
  xpMult?: number;
  lanternRadiusMult?: number;
  poiseBonus?: number;
}

export interface RelicDef {
  id: string;
  name: string;
  rarity: ItemRarity;
  lore: string;
  effectSummary: string;
  accentColor: number;
  iconKey: string;
  modifiers: RelicModifiers;
  salvageXp: number;
  instanceId?: string;
}

export type ConsumableEffectType =
  | 'heal'
  | 'stamina_regen'
  | 'weapon_ember'
  | 'weapon_frost'
  | 'soul_xp'
  | 'homeward';

export interface ConsumableDef {
  id: string;
  name: string;
  rarity: ItemRarity;
  lore: string;
  effectSummary: string;
  effectType: ConsumableEffectType;
  potency: number;
  durationSec?: number;
  accentColor: number;
  iconKey: string;
  maxStack: number;
}

export interface ConsumableStack {
  id: string;
  count: number;
}

export interface LoreEntry {
  id: string;
  title: string;
  region: BiomeId;
  inscription: string;
}

export interface PlayerAttributes {
  vit: number; // Vitality: Max HP & heal potency
  str: number; // Strength: Heavy / melee scaling
  dex: number; // Dexterity: Finesse / speed / crit
  end: number; // Endurance: Max Stamina & regen
}

export interface ActiveBuff {
  id: string;
  name: string;
  type: 'stamina_regen' | 'weapon_ember' | 'weapon_frost';
  remainingSec: number;
  durationSec: number;
  potency: number;
  color: number;
}

export interface PlayerCombatState {
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  xp: number;
  xpToNext: number;
  totalXpEarned: number;
  level: number;
  skillPoints: number;
  attributes: PlayerAttributes;
  primaryWeapon: WeaponDef;
  secondaryWeapon: WeaponDef | null;
  activeSlot: 0 | 1;
  relics: [RelicDef | null, RelicDef | null];
  weaponsInventory: WeaponDef[];
  relicsInventory: RelicDef[];
  consumables: ConsumableStack[];
  buffs: ActiveBuff[];
  isBlocking: boolean;
  isParryWindow: boolean;
  isDodging: boolean;
  isAttacking: boolean;
  isDead: boolean;
  firstPerson: boolean;
}

export type EnemyArchetypeId =
  | 'hollow_woodsman'
  | 'blighted_hound'
  | 'skeleton_swordsman'
  | 'skeleton_halberdier'
  | 'restless_wraith'
  | 'mire_lurker'
  | 'drowned_knight'
  | 'thorn_golem'
  | 'boss_gallows_butcher'
  | 'boss_mire_lord'
  | 'boss_barrow_king'
  | 'boss_briar_ancient'
  | 'boss_ashen_sovereign';

export interface EnemyHudInfo {
  id: string;
  name: string;
  subtitle?: string;
  hp: number;
  maxHp: number;
  isBoss: boolean;
  position: THREE.Vector3;
  staggered: boolean;
}

export interface InteractablePoint {
  id: string;
  type: 'chest' | 'world_weapon' | 'shrine' | 'monolith' | 'elder_seal' | 'loot_drop';
  label: string;
  sublabel?: string;
  position: THREE.Vector3;
  radius: number;
  used: boolean;
  biome: BiomeId;
  payloadId?: string; // weaponId, loreId, sealIndex, shrineName, etc.
  rarity?: ItemRarity;
  mesh?: THREE.Object3D;
  light?: THREE.PointLight;
  droppedWeapon?: WeaponDef;
  droppedRelic?: RelicDef;
  droppedConsumableId?: string;
  droppedConsumableCount?: number;
}

export interface ShrineInfo {
  id: string;
  name: string;
  biome: BiomeId;
  x: number;
  z: number;
  kindled: boolean;
}

export interface ElderSealInfo {
  id: string;
  name: string;
  biome: BiomeId;
  x: number;
  z: number;
  broken: boolean;
}

export interface LandmarkInfo {
  id: string;
  name: string;
  biome: BiomeId;
  x: number;
  z: number;
  radius: number;
  isBossArena?: boolean;
  bossId?: EnemyArchetypeId;
}

export type GraphicsPreset = 'ps1' | 'ps2' | 'crisp';

export interface GameSettings {
  graphicsPreset: GraphicsPreset;
  vertexJitter: boolean;
  dithering: boolean;
  scanlines: boolean;
  masterVolume: number;
  mouseSensitivity: number;
  invertY: boolean;
}

export interface SaveDataV1 {
  version: 1;
  savedAt: number;
  playerPos: { x: number; y: number; z: number; yaw: number };
  activeShrineId: string;
  level: number;
  xp: number;
  totalXpEarned: number;
  skillPoints: number;
  attributes: PlayerAttributes;
  hp: number;
  primaryWeapon: WeaponDef;
  secondaryWeapon: WeaponDef | null;
  activeSlot: 0 | 1;
  relics: [RelicDef | null, RelicDef | null];
  weaponsInventory: WeaponDef[];
  relicsInventory: RelicDef[];
  consumables: ConsumableStack[];
  kindledShrines: string[];
  openedChests: string[];
  collectedWorldWeapons: string[];
  brokenSeals: string[];
  defeatedBosses: string[];
  readMonoliths: string[];
  discoveredBiomes: BiomeId[];
  discoveredLandmarks: string[];
  exploredFogCells: number[]; // flat indices into fog grid
  stats: {
    enemiesSlain: number;
    parriesLanded: number;
    deaths: number;
    playTimeSec: number;
  };
  settings: GameSettings;
  claimedNpcGifts?: string[];
  ownedBoons?: Record<string, number>;
  pendingBoonDrafts?: number;
  defeatedHorrors?: string[];
  bestiaryKills?: Record<string, number>;
  encounteredBestiary?: string[];
}

export interface WorldCollider {
  id: string;
  kind: 'circle' | 'box';
  x: number;
  z: number;
  radius?: number;
  halfW?: number;
  halfD?: number;
  minY?: number;
  maxY?: number;
}

export interface DamageEvent {
  amount: number;
  worldPos: THREE.Vector3;
  isCrit: boolean;
  isParry?: boolean;
  isPlayerHit?: boolean;
  label?: string;
  color?: string;
}

export interface BiomeMeta {
  id: BiomeId;
  name: string;
  subtitle: string;
  centerX: number;
  centerZ: number;
  radius: number;
  fogColor: number;
  fogDensity: number;
  ambientColor: number;
  groundTint: number;
  dangerTier: number; // 1 - 5
  mapColor: string;
}
