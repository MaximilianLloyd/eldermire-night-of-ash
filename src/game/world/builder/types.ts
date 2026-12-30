import type * as THREE from 'three';
import type { SeededRNG } from '../../rng';
import type { TerrainSystem } from '../../terrain';
import type { TextureLibrary } from '../../textures';
import type {
  BiomeId,
  ElderSealInfo,
  InteractablePoint,
  ItemRarity,
  ShrineInfo,
} from '../../types';

export interface WorldBuildResult {
  interactables: InteractablePoint[];
  shrines: ShrineInfo[];
  elderSeals: ElderSealInfo[];
  waterMesh: THREE.Mesh;
  skyGroup: THREE.Group;
  update: (timeSec: number, dt: number, playerPos: THREE.Vector3) => void;
  markShrineKindled: (shrineId: string) => void;
  markSealBroken: (sealId: string) => void;
  markChestOpened: (chestId: string) => void;
  markWorldWeaponCollected: (id: string) => void;
  resetAllInteractables: (onRemoveLootDrop?: (mesh: THREE.Object3D) => void) => void;
}

export interface DynamicLightSource {
  id: string;
  position: THREE.Vector3;
  color: number;
  baseIntensity: number;
  distance: number;
  flickerAmp: number;
  flickerSpeed: number;
  phase: number;
  priority: number; // higher = preferred when distances are comparable
  active: boolean;
}

export interface ShrineRuntime {
  info: ShrineInfo;
  interactable: InteractablePoint;
  flameGroup: THREE.Group;
  emberMat: THREE.MeshStandardMaterial;
  lightSource: DynamicLightSource;
  phase: number;
}

export interface SealRuntime {
  info: ElderSealInfo;
  interactable: InteractablePoint;
  crystalGroup: THREE.Group;
  orbitRingA: THREE.Mesh;
  orbitRingB: THREE.Mesh;
  skyBeam: THREE.Group;
  shardsGroup: THREE.Group;
  baseCrystalY: number;
  lightSource: DynamicLightSource;
  phase: number;
}

export interface ChestRuntime {
  id: string;
  payloadId: string;
  interactable: InteractablePoint;
  lidPivot: THREE.Group;
  beacon: THREE.Mesh;
  lightSource: DynamicLightSource;
  opened: boolean;
  openProgress: number;
}

export interface WorldWeaponRuntime {
  id: string;
  weaponId: string;
  interactable: InteractablePoint;
  weaponGroup: THREE.Group;
  shimmerBeam: THREE.Mesh;
  shimmerRing: THREE.Mesh;
  lightSource: DynamicLightSource;
  collected: boolean;
  baseY: number;
  phase: number;
}

export interface BrazierFlameAnim {
  flameGroup: THREE.Group;
  phase: number;
  baseScale: number;
}

export interface SwayPropAnim {
  object: THREE.Object3D;
  phase: number;
  ampX: number;
  ampZ: number;
  speed: number;
}

export interface BannerAnim {
  mesh: THREE.Mesh;
  phase: number;
  baseRotX: number;
}

export interface ExclusionCircle {
  x: number;
  z: number;
  rSq: number;
}

export interface WardGateController {
  shatterChain: (sealId: string) => void;
  reset: () => void;
  update: (timeSec: number, dt: number) => void;
}

export interface WorldMaterials {
  stone: THREE.MeshStandardMaterial;
  mossStone: THREE.MeshStandardMaterial;
  darkStone: THREE.MeshStandardMaterial;
  obsidian: THREE.MeshStandardMaterial;
  obsidianTrim: THREE.MeshStandardMaterial;
  bark: THREE.MeshStandardMaterial;
  deadWood: THREE.MeshStandardMaterial;
  woodPlank: THREE.MeshStandardMaterial;
  chestWood: THREE.MeshStandardMaterial;
  iron: THREE.MeshStandardMaterial;
  rustIron: THREE.MeshStandardMaterial;
  goldTrim: THREE.MeshStandardMaterial;
  crimsonCloth: THREE.MeshStandardMaterial;
  bannerCloth: THREE.MeshStandardMaterial;
  bone: THREE.MeshStandardMaterial;
  pineCanopyLower: THREE.MeshStandardMaterial;
  pineCanopyMid: THREE.MeshStandardMaterial;
  pineCanopyTop: THREE.MeshStandardMaterial;
  willowDrape: THREE.MeshStandardMaterial;
  fernMat: THREE.MeshStandardMaterial;
  mushroomStem: THREE.MeshStandardMaterial;
  mushroomCap: THREE.MeshStandardMaterial;
  boulderMat: THREE.MeshStandardMaterial;
  gravestoneMat: THREE.MeshStandardMaterial;
  flameOuter: THREE.MeshBasicMaterial;
  flameInner: THREE.MeshBasicMaterial;
  spectralFlame: THREE.MeshBasicMaterial;
  runeEmerald: THREE.MeshBasicMaterial;
  runeViolet: THREE.MeshBasicMaterial;
  runeMoon: THREE.MeshBasicMaterial;
  lanternGlow: THREE.MeshBasicMaterial;
  lanternHalo: THREE.MeshBasicMaterial;
  emberGlow: THREE.MeshStandardMaterial;
}

export type WeaponPropStyle =
  | 'chopping_block'
  | 'wagon'
  | 'waystone'
  | 'altar'
  | 'ritual_plinth'
  | 'sarcophagus'
  | 'bog_stump'
  | 'memorial'
  | 'war_monolith';

export interface WorldWeaponSpec {
  weaponId: string;
  x: number;
  z: number;
  propStyle: WeaponPropStyle;
  tiltX?: number;
  tiltZ?: number;
}

export interface ChestSpec {
  id: string;
  label: string;
  x: number;
  z: number;
  rotY: number;
  biome: BiomeId;
  lootKind: 'relic' | 'weapon' | 'consumable';
  payloadId: string;
  count?: number;
  rarity: ItemRarity;
}

export interface MonolithCoord {
  id: string;
  x: number;
  z: number;
  rotY: number;
}

export interface WorldBuildContext {
  scene: THREE.Scene;
  terrain: TerrainSystem;
  textures: TextureLibrary;
  rng: SeededRNG;
  mats: WorldMaterials;
  interactables: InteractablePoint[];
  shrines: ShrineInfo[];
  elderSeals: ElderSealInfo[];
  lightSources: DynamicLightSource[];
  shrineRuntimes: ShrineRuntime[];
  sealRuntimes: SealRuntime[];
  chestRuntimes: ChestRuntime[];
  weaponRuntimes: WorldWeaponRuntime[];
  brazierAnims: BrazierFlameAnim[];
  swayAnims: SwayPropAnim[];
  bannerAnims: BannerAnim[];
  addCircleCollider: (x: number, z: number, radius: number, tag?: string) => void;
  addBoxCollider: (x: number, z: number, halfW: number, halfD: number, tag?: string) => void;
  addExclusion: (x: number, z: number, radius: number) => void;
  isExcluded: (x: number, z: number) => boolean;
  isOnRavineBridgeZone: (x: number, z: number) => boolean;
  canPlaceProp: (x: number, z: number, roadLimit?: number) => boolean;
}
