import * as THREE from 'three';
import { BIOMES, DEFAULT_SETTINGS, SHRINES } from '../config';
import { SoundEngine } from '../audio';
import { AdaptiveMusicEngine } from '../audio/adaptiveMusic';
import { EnemyManager } from '../enemies';
import { LocomotionVfx } from '../locomotionVfx';
import { NpcManager } from '../npcs/npcManager';
import type { NpcModal } from '../npcs/npcModal';
import { PlayerController, type PlayerInputState } from '../player';
import { PS1Renderer } from '../postprocess';
import {
  computeBoonModifiers,
  createInitialBoonState,
  type BoonModifiers,
  type BoonState,
} from '../progression/boonDefs';
import { SeededRNG } from '../rng';
import {
  clearSaveData,
  createInitialFogGrid,
  hasSaveData,
  loadSaveData,
  revealFogAround,
  writeSaveData,
} from '../save';
import { SpellSystem } from '../spells/spellSystem';
import { TerrainSystem } from '../terrain';
import { createTextureLibrary, type TextureLibrary } from '../textures';
import type { BiomeId, GameSettings, SaveDataV1 } from '../types';
import { VfxSystem } from '../vfx';
import { WeatherSystem } from '../weather/weatherSystem';
import { buildWorld, type WorldBuildResult } from '../worldBuilder';
import { DestructibleSystem } from '../world/destructibles';
import { WorldLandmarksSystem } from '../world/landmarks';
import type { NightEventSystem } from '../world/nightEvents';
import { RoamingHorrorManager } from '../world/roamingHorrors';
import { NightSkyDrama } from '../world/skyEvents';
import { RuinTrapSystem } from '../world/traps';
import type { BestiaryModal } from '../../ui/bestiaryModal';
import type { BoonDraftModal } from '../../ui/boonDraftModal';
import type { CombatJuiceHud } from '../../ui/combatJuiceHud';
import type { HudController } from '../../ui/hud';
import type { InventoryModal } from '../../ui/inventoryModal';
import type { MapModal } from '../../ui/mapModal';
import type { TitleScreen } from '../../ui/titleScreen';
import { handleIncomingDamageToPlayer, stepCombatFrame } from './combatLoop';
import { registerWorldSpatialEmitters } from './emitters';
import { bindEngineInputs, getMoveAxes } from './inputBindings';
import {
  applySaveDataToEngine,
  buildSavePayload,
  formatSaveSummary,
  resetAllState,
} from './interactions';
import {
  fastTravelToShrineImpl,
  respawnAtActiveShrineImpl,
} from './progressionAndSave';
import { EnginePhysicsBridge } from './physicsBridge';
import { createTestHarness } from './testHarness';
import type {
  ActiveShockwave,
  ComboMomentumState,
  EngineContext,
  EngineStats,
  TestMoveOverride,
} from './types';
import {
  buildInventoryState,
  createEngineUiModals,
  openBestiaryModal,
  openInventoryModal,
  openMapModal,
  openPauseOverlay,
  quickUseConsumableItem,
  togglePlayerLockOn,
  updateHudAndJuice,
} from './uiModals';
import {
  buildPlayerCallbacks,
  createNightEventSystem,
  disposeEngineSubsystems,
  refreshLockedTarget,
  syncAudioListenerPose,
  updateTitleCamera,
  updateWorldAndAtmosphere,
} from './worldTick';

export class GameEngine implements EngineContext {
  public readonly canvas: HTMLCanvasElement;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly ps1Renderer: PS1Renderer;
  public readonly audio: SoundEngine;
  public readonly adaptiveMusic: AdaptiveMusicEngine;
  public readonly physics: EnginePhysicsBridge;
  public readonly terrain: TerrainSystem;
  public readonly world: WorldBuildResult;
  public readonly player: PlayerController;
  public readonly enemies: EnemyManager;
  public readonly horrors: RoamingHorrorManager;
  public readonly destructibles: DestructibleSystem;
  public readonly traps: RuinTrapSystem;
  public readonly spells: SpellSystem;
  public readonly weather: WeatherSystem;
  public readonly landmarks: WorldLandmarksSystem;
  public readonly skyEvents: NightSkyDrama;
  public readonly nightEvents: NightEventSystem;
  public readonly npcs: NpcManager;
  public readonly vfx: VfxSystem;
  public readonly locoVfx: LocomotionVfx;

  public readonly hud: HudController;
  public readonly combatJuiceHud: CombatJuiceHud;
  public readonly inventoryModal: InventoryModal;
  public readonly mapModal: MapModal;
  public readonly npcModal: NpcModal;
  public readonly bestiaryModal: BestiaryModal;
  public readonly boonDraftModal: BoonDraftModal;
  public readonly titleScreen: TitleScreen;

  private readonly fog: THREE.FogExp2;
  private readonly ambientLight: THREE.AmbientLight;
  private readonly textures: TextureLibrary;
  private readonly unbindInputs: () => void;

  public settings: GameSettings;
  public mode: 'title' | 'playing' = 'title';
  public paused = false;
  public pointerLocked = false;
  public readonly keys = new Set<string>();
  public mouseDeltaX = 0;
  public mouseDeltaY = 0;
  public rmbHeld = false;
  public testMoveOverride: TestMoveOverride | null = null;

  public hitStopTimer = 0;
  public lastSwingHitId = -1;
  public readonly hitEnemiesThisSwing = new Set<string>();
  public readonly activeShockwaves: ActiveShockwave[] = [];
  public readonly combo: ComboMomentumState = { count: 0, timer: 0, maxTimer: 4.5 };
  public readonly lootRng = new SeededRNG(40499);
  public lootDropSeq = 1;
  public victoryShown = false;
  public lockedTargetName = '';
  public plungeSlamTriggeredFrame = false;

  public fogGrid: Uint8Array = createInitialFogGrid();
  public activeShrineId = 'shrine_clearing';
  public currentBiome: BiomeId = 'lantern_clearing';
  public lastRegionBannerBiome: BiomeId | null = null;
  public readonly kindledShrines = new Set<string>(['shrine_clearing']);
  public readonly openedChests = new Set<string>();
  public readonly collectedWorldWeapons = new Set<string>();
  public readonly brokenSeals = new Set<string>();
  public readonly defeatedBosses = new Set<string>();
  public readonly defeatedHorrors = new Set<string>();
  public readonly readMonoliths = new Set<string>();
  public readonly discoveredBiomes = new Set<BiomeId>(['lantern_clearing']);
  public readonly discoveredLandmarks = new Set<string>(['lm_lantern_clearing']);
  public readonly claimedNpcGifts = new Set<string>();
  public bestiaryKills: Record<string, number> = {};
  public readonly encounteredBestiary = new Set<string>();
  public boonState: BoonState = createInitialBoonState();
  public boonMods: BoonModifiers = computeBoonModifiers({});
  public stats: EngineStats = { enemiesSlain: 0, parriesLanded: 0, deaths: 0, playTimeSec: 0 };
  public elapsedSec = 0;

  private rafId = 0;
  private lastFrameMs = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private autoSaveTimer = 0;
  private lastAudioDucked = false;
  private readonly tmpPrevPlayerPos = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.canvas = canvas;
    const existingSave = loadSaveData();
    this.settings = existingSave
      ? { ...DEFAULT_SETTINGS, ...existingSave.settings }
      : { ...DEFAULT_SETTINGS };

    const vfxOverlay = document.createElement('div');
    vfxOverlay.id = 'vfx-overlay';
    vfxOverlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:15;';
    uiRoot.appendChild(vfxOverlay);

    this.ps1Renderer = new PS1Renderer(canvas, this.settings);
    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(BIOMES.lantern_clearing.fogColor, BIOMES.lantern_clearing.fogDensity);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(BIOMES.lantern_clearing.fogColor);
    this.ambientLight = new THREE.AmbientLight(BIOMES.lantern_clearing.ambientColor, 0.72);
    this.scene.add(this.ambientLight);

    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / Math.max(1, window.innerHeight), 0.15, 360);

    this.audio = new SoundEngine();
    this.audio.setMasterVolume(this.settings.masterVolume);
    this.adaptiveMusic = new AdaptiveMusicEngine({ volume: this.settings.masterVolume * 0.55 });
    this.physics = new EnginePhysicsBridge();

    this.textures = createTextureLibrary();
    this.terrain = new TerrainSystem();
    this.world = buildWorld(this.scene, this.terrain, this.textures);
    this.landmarks = new WorldLandmarksSystem(this.scene, this.terrain);
    this.skyEvents = new NightSkyDrama(this.scene);
    this.weather = new WeatherSystem(this.scene);
    this.destructibles = new DestructibleSystem(this.scene, this.terrain, this.textures);
    this.traps = new RuinTrapSystem(this.scene, this.terrain, this.textures);
    this.npcs = new NpcManager(this.scene, this.terrain);
    this.spells = new SpellSystem(this.scene);
    this.vfx = new VfxSystem(this.scene, vfxOverlay);
    this.locoVfx = new LocomotionVfx(this.scene);

    registerWorldSpatialEmitters(this.audio, this.terrain, this.kindledShrines, this.brokenSeals);

    this.player = new PlayerController(
      this.scene,
      this.camera,
      this.terrain,
      this.textures,
      buildPlayerCallbacks(this)
    );

    this.enemies = new EnemyManager(this.scene, this.terrain, this.textures);
    this.enemies.spawnWorldEnemies(this.defeatedBosses);
    this.horrors = new RoamingHorrorManager(this.scene, this.terrain);
    this.horrors.spawnHorrors(this.defeatedHorrors);
    this.nightEvents = createNightEventSystem(this);

    const startShrine = SHRINES[0]!;
    this.player.teleportTo(startShrine.x, startShrine.z + 6, 0);
    revealFogAround(this.fogGrid, startShrine.x, startShrine.z, 40);

    const ui = createEngineUiModals(this, uiRoot);
    this.hud = ui.hud;
    this.combatJuiceHud = ui.combatJuiceHud;
    this.inventoryModal = ui.inventoryModal;
    this.mapModal = ui.mapModal;
    this.npcModal = ui.npcModal;
    this.bestiaryModal = ui.bestiaryModal;
    this.boonDraftModal = ui.boonDraftModal;
    this.titleScreen = ui.titleScreen;

    this.unbindInputs = bindEngineInputs(this, this.handleResize);
    this.handleResize();
    this.titleScreen.show(hasSaveData(), this.settings, formatSaveSummary(existingSave));
    this.startLoop();
  }

  public async initPhysics(): Promise<void> {
    await this.physics.init(this.scene, this.terrain, this.player.position);
  }

  private ensureAudioAndMusic(): void {
    this.audio.init();
    this.audio.setMasterVolume(this.settings.masterVolume);
    const actx = this.audio.getAudioContext();
    if (actx) {
      this.adaptiveMusic.attachContext(actx, this.audio.getMasterGain() ?? undefined);
      this.adaptiveMusic.setVolume(this.settings.masterVolume * 0.55);
      if (!this.adaptiveMusic.isRunning()) this.adaptiveMusic.start();
    }
  }

  public startGame(loadExisting: boolean): void {
    this.ensureAudioAndMusic();
    this.audio.playShrineKindle();

    if (loadExisting) {
      const save = loadSaveData();
      if (save) this.applySaveState(save);
      else resetAllState(this);
    } else {
      clearSaveData();
      resetAllState(this);
    }

    this.titleScreen.hide();
    this.mode = 'playing';
    this.paused = false;
    this.hud.setVisible(true);
    this.combatJuiceHud.setVisible(true);

    const biomeMeta = BIOMES[this.currentBiome];
    this.lastRegionBannerBiome = this.currentBiome;
    this.hud.showRegionBanner(biomeMeta.name, biomeMeta.subtitle);
    this.hud.showToast('Click anywhere to lock mouse & wield your blade', '#d4a957');
    this.requestPointerLock();
  }

  public applySaveState(save: SaveDataV1): void {
    applySaveDataToEngine(this, save);
  }

  public saveProgress(showToast = true): void {
    const ok = writeSaveData(buildSavePayload(this));
    if (showToast && ok) this.hud.showToast('Chronicle etched in ash (Game Saved)', '#d4a957');
  }

  public applySettings(next: GameSettings): void {
    this.settings = { ...next };
    this.ps1Renderer.applySettings(this.settings);
    this.audio.setMasterVolume(this.settings.masterVolume);
    this.adaptiveMusic.setVolume(this.settings.masterVolume * 0.55);
  }

  public isAnyUiBlocking(): boolean {
    return (
      this.mode !== 'playing' ||
      this.paused ||
      this.inventoryModal.isOpen() ||
      this.mapModal.isOpen() ||
      this.npcModal.isOpen() ||
      this.bestiaryModal.isOpen() ||
      this.boonDraftModal.isOpen() ||
      this.hud.isBlockingModalOpen()
    );
  }

  public requestPointerLock(): void {
    if (this.isAnyUiBlocking()) return;
    if (document.pointerLockElement !== this.canvas && this.canvas.requestPointerLock) {
      try {
        const res = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {
        // Ignore browser pointer lock rejection
      }
    }
  }

  public exitPointerLock(): void {
    if (document.pointerLockElement === this.canvas && document.exitPointerLock) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore
      }
    }
  }

  private readonly handleResize = (): void => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.ps1Renderer.resize(w, h);
  };

  public quickUseConsumable(id: string): void { quickUseConsumableItem(this, id); }
  public toggleLockOn(): void { togglePlayerLockOn(this); }
  public openPauseMenu(): void { openPauseOverlay(this); }
  public openInventory(): void { openInventoryModal(this); }
  public openMap(): void { openMapModal(this); }
  public openBestiary(): void { openBestiaryModal(this); }
  public fastTravelToShrine(shrineId: string): void { fastTravelToShrineImpl(this, shrineId); }
  public respawnAtActiveShrine(fromDeath = true): void { respawnAtActiveShrineImpl(this, fromDeath); }
  public syncAudioListener(dt = 0): void { syncAudioListenerPose(this, dt); }
  public renderFrame(): void { this.ps1Renderer.render(this.scene, this.camera, this.elapsedSec); }

  public resumeFromPause(): void {
    this.paused = false;
    this.hud.hidePauseMenu();
    this.audio.playUiClick();
    this.requestPointerLock();
  }

  public refreshInventory(): void {
    if (this.inventoryModal.isOpen()) this.inventoryModal.refresh(buildInventoryState(this));
  }

  private startLoop(): void {
    this.lastFrameMs = performance.now();
    const tick = (nowMs: number) => {
      this.rafId = requestAnimationFrame(tick);
      const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
      this.lastFrameMs = nowMs;

      this.fpsAccum += rawDt;
      this.fpsFrames += 1;
      if (this.fpsAccum >= 0.5) {
        this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }

      const shouldDuck = this.isAnyUiBlocking();
      if (shouldDuck !== this.lastAudioDucked) {
        this.lastAudioDucked = shouldDuck;
        this.audio.setMenuDucked(shouldDuck);
      }

      if (this.mode === 'title') {
        this.elapsedSec += rawDt;
        updateTitleCamera(this);
        this.world.update(this.elapsedSec, rawDt, this.player.position);
        this.landmarks.update(rawDt, this.elapsedSec, this.player.position);
        this.skyEvents.update(rawDt, this.elapsedSec, this.player.position, 0, 0);
        this.npcs.update(rawDt, this.elapsedSec, this.player.position);
        this.renderFrame();
        return;
      }

      if (shouldDuck) {
        this.elapsedSec += rawDt * 0.25;
        this.world.update(this.elapsedSec, rawDt * 0.25, this.player.position);
        this.adaptiveMusic.update(rawDt, { paused: true });
        this.renderFrame();
        return;
      }

      // Live hit-stop camera micro-tremor
      if (this.hitStopTimer > 0) {
        this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
        const tremor = Math.min(0.06, this.hitStopTimer * 0.72);
        const ox = (Math.random() - 0.5) * tremor;
        const oy = (Math.random() - 0.5) * tremor;
        this.camera.position.x += ox;
        this.camera.position.y += oy;
        this.renderFrame();
        this.camera.position.x -= ox;
        this.camera.position.y -= oy;
        return;
      }

      this.elapsedSec += rawDt;
      this.stats.playTimeSec += rawDt;
      this.autoSaveTimer += rawDt;
      if (this.autoSaveTimer >= 60) {
        this.autoSaveTimer = 0;
        this.saveProgress(false);
      }

      this.updateGameplay(rawDt);
      this.renderFrame();
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public updateGameplay(dt: number): void {
    this.plungeSlamTriggeredFrame = false;

    let keyTurn = 0;
    if (this.keys.has('ArrowLeft')) keyTurn -= 240 * dt;
    if (this.keys.has('ArrowRight')) keyTurn += 240 * dt;

    const axes = this.testMoveOverride ?? getMoveAxes(this.keys);
    const input: PlayerInputState = {
      forward: axes.forward,
      right: axes.right,
      sprint: this.testMoveOverride
        ? this.testMoveOverride.sprint
        : this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      block: this.testMoveOverride
        ? this.testMoveOverride.block
        : this.keys.has('KeyF') || this.keys.has('KeyC'),
      mouseDeltaX: this.mouseDeltaX + keyTurn,
      mouseDeltaY: this.mouseDeltaY,
      sensitivity: this.settings.mouseSensitivity,
      invertY: this.settings.invertY,
    };
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;

    refreshLockedTarget(this);

    this.tmpPrevPlayerPos.copy(this.player.position);
    this.player.update(dt, input);
    this.physics.syncPlayerMovement(this.tmpPrevPlayerPos, this.player.position, this.player.airOffsetY);
    this.physics.step(dt);

    this.syncAudioListener(dt);
    stepCombatFrame(this, dt);
    updateWorldAndAtmosphere(this, this.fog, this.ambientLight, dt);

    this.locoVfx.update(dt);
    this.vfx.update(dt, this.elapsedSec, this.camera, this.player.position, (damage, pos) => {
      this.audio.playProjectileImpact(pos);
      handleIncomingDamageToPlayer(this, damage, pos, null, 18);
    });

    updateHudAndJuice(this, this.currentFps);
  }

  public getTestHarness() {
    return createTestHarness(this);
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.unbindInputs();
    disposeEngineSubsystems(this);
  }
}
