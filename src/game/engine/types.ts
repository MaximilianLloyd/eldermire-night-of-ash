import type * as THREE from 'three';
import type { SoundEngine } from '../audio';
import type { AdaptiveMusicEngine } from '../audio/adaptiveMusic';
import type { EnemyManager } from '../enemies';
import type { NpcManager } from '../npcs/npcManager';
import type { NpcModal } from '../npcs/npcModal';
import type { PlayerController } from '../player';
import type { PS1Renderer } from '../postprocess';
import type { BoonModifiers, BoonState } from '../progression/boonDefs';
import type { SeededRNG } from '../rng';
import type { SpellSystem } from '../spells/spellSystem';
import type { TerrainSystem } from '../terrain';
import type { BiomeId, GameSettings, SaveDataV1 } from '../types';
import type { VfxSystem } from '../vfx';
import type { LocomotionVfx } from '../locomotionVfx';
import type { WeatherSystem } from '../weather/weatherSystem';
import type { WorldBuildResult } from '../worldBuilder';
import type { DestructibleSystem } from '../world/destructibles';
import type { WorldLandmarksSystem } from '../world/landmarks';
import type { NightEventSystem } from '../world/nightEvents';
import type { RoamingHorrorManager } from '../world/roamingHorrors';
import type { NightSkyDrama } from '../world/skyEvents';
import type { RuinTrapSystem } from '../world/traps';
import type { BestiaryModal } from '../../ui/bestiaryModal';
import type { BoonDraftModal } from '../../ui/boonDraftModal';
import type { CombatJuiceHud } from '../../ui/combatJuiceHud';
import type { HudController } from '../../ui/hud';
import type { InventoryModal } from '../../ui/inventoryModal';
import type { MapModal } from '../../ui/mapModal';
import type { TitleScreen } from '../../ui/titleScreen';
import type { EnginePhysicsBridge } from './physicsBridge';

export const CHEST_RELIC_MAP: Record<string, string> = {
  relic_vigil_locket: 'ring_pale_moon',
  relic_penitent_chain: 'iron_oath_seal',
  relic_moss_signet: 'moss_stone_charm',
  relic_bog_idol: 'drowned_knights_crest',
  relic_lunar_crest: 'lantern_piercing_sight',
  relic_hollow_crown_shard: 'soul_harvester_signet',
  relic_thorn_heart: 'briar_heart_brooch',
  relic_ashen_oath: 'ashen_band',
};

export const CHEST_CONSUMABLE_MAP: Record<string, string> = {
  crimson_vial: 'crimson_draught',
  crimson_draught: 'crimson_draught',
  ember_resin: 'ember_resin',
  soul_shard: 'cracked_soul_vessel',
  cracked_soul_vessel: 'cracked_soul_vessel',
  frost_salve: 'soul_frost_oil',
  soul_frost_oil: 'soul_frost_oil',
  stamina_tonic: 'moondew_tonic',
  moondew_tonic: 'moondew_tonic',
  homeward_ash: 'homeward_ash',
};

export interface ActiveShockwave {
  position: THREE.Vector3;
  maxRadius: number;
  damage: number;
  poiseHit: number;
  elapsed: number;
  duration: number;
  hitPlayer: boolean;
  enemyId: string | null;
}

export interface EngineStats {
  enemiesSlain: number;
  parriesLanded: number;
  deaths: number;
  playTimeSec: number;
}

export interface ComboMomentumState {
  count: number;
  timer: number;
  maxTimer: number;
}

export interface TestMoveOverride {
  forward: number;
  right: number;
  sprint: boolean;
  block: boolean;
}

/**
 * Shared runtime state & subsystem contract used by modular engine helpers
 * (`interactions.ts`, `combatLoop.ts`, `inputBindings.ts`, `testHarness.ts`).
 */
export interface EngineContext {
  readonly canvas: HTMLCanvasElement;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly ps1Renderer: PS1Renderer;
  readonly audio: SoundEngine;
  readonly adaptiveMusic: AdaptiveMusicEngine;
  readonly physics: EnginePhysicsBridge;
  readonly terrain: TerrainSystem;
  readonly world: WorldBuildResult;
  readonly player: PlayerController;
  readonly enemies: EnemyManager;
  readonly horrors: RoamingHorrorManager;
  readonly destructibles: DestructibleSystem;
  readonly traps: RuinTrapSystem;
  readonly spells: SpellSystem;
  readonly weather: WeatherSystem;
  readonly landmarks: WorldLandmarksSystem;
  readonly skyEvents: NightSkyDrama;
  readonly nightEvents: NightEventSystem;
  readonly npcs: NpcManager;
  readonly vfx: VfxSystem;
  readonly locoVfx: LocomotionVfx;

  readonly hud: HudController;
  readonly combatJuiceHud: CombatJuiceHud;
  readonly inventoryModal: InventoryModal;
  readonly mapModal: MapModal;
  readonly npcModal: NpcModal;
  readonly bestiaryModal: BestiaryModal;
  readonly boonDraftModal: BoonDraftModal;
  readonly titleScreen: TitleScreen;

  settings: GameSettings;
  mode: 'title' | 'playing';
  paused: boolean;
  pointerLocked: boolean;
  readonly keys: Set<string>;
  mouseDeltaX: number;
  mouseDeltaY: number;
  rmbHeld: boolean;
  testMoveOverride: TestMoveOverride | null;

  hitStopTimer: number;
  lastSwingHitId: number;
  readonly hitEnemiesThisSwing: Set<string>;
  readonly activeShockwaves: ActiveShockwave[];
  readonly combo: ComboMomentumState;
  readonly lootRng: SeededRNG;
  lootDropSeq: number;
  victoryShown: boolean;
  lockedTargetName: string;
  plungeSlamTriggeredFrame: boolean;

  fogGrid: Uint8Array;
  activeShrineId: string;
  currentBiome: BiomeId;
  lastRegionBannerBiome: BiomeId | null;
  readonly kindledShrines: Set<string>;
  readonly openedChests: Set<string>;
  readonly collectedWorldWeapons: Set<string>;
  readonly brokenSeals: Set<string>;
  readonly defeatedBosses: Set<string>;
  readonly defeatedHorrors: Set<string>;
  readonly readMonoliths: Set<string>;
  readonly discoveredBiomes: Set<BiomeId>;
  readonly discoveredLandmarks: Set<string>;
  readonly claimedNpcGifts: Set<string>;
  bestiaryKills: Record<string, number>;
  readonly encounteredBestiary: Set<string>;
  boonState: BoonState;
  boonMods: BoonModifiers;
  stats: EngineStats;
  elapsedSec: number;

  // Orchestrator actions
  startGame: (loadExisting: boolean) => void;
  saveProgress: (showToast?: boolean) => void;
  applySettings: (next: GameSettings) => void;
  isAnyUiBlocking: () => boolean;
  requestPointerLock: () => void;
  exitPointerLock: () => void;
  refreshInventory: () => void;
  openInventory: () => void;
  openMap: () => void;
  openBestiary: () => void;
  openPauseMenu: () => void;
  resumeFromPause: () => void;
  toggleLockOn: () => void;
  quickUseConsumable: (id: string) => void;
  fastTravelToShrine: (shrineId: string) => void;
  respawnAtActiveShrine: (fromDeath?: boolean) => void;
  updateGameplay: (dt: number) => void;
  renderFrame: () => void;
  syncAudioListener: () => void;
  applySaveState: (save: SaveDataV1) => void;
}

export function getComboXpMultiplier(count: number): number {
  if (count >= 15) return 1.4;
  if (count >= 10) return 1.3;
  if (count >= 6) return 1.2;
  if (count >= 3) return 1.1;
  return 1.0;
}

export function isVenomProjectileColor(color: number): boolean {
  return (
    color === 0x68ff38 ||
    color === 0x55ff44 ||
    color === 0x55dd66 ||
    color === 0x48e068
  );
}
