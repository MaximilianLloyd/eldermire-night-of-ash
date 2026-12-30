import * as THREE from 'three';
import {
  BIOMES,
  DEFAULT_SETTINGS,
  ELDER_SEALS,
  LANDMARKS,
  PLAYER_CONSTANTS,
  RARITY_COLORS,
  SHRINES,
} from './config';
import type {
  BiomeId,
  GameSettings,
  InteractablePoint,
  PlayerAttributes,
  RelicDef,
  SaveDataV1,
  WeaponDef,
} from './types';
import { SoundEngine } from './audio';
import { createTextureLibrary, type TextureLibrary } from './textures';
import { PS1Renderer } from './postprocess';
import { TerrainSystem } from './terrain';
import { buildWorld, type WorldBuildResult } from './worldBuilder';
import { PlayerController, type PlayerInputState } from './player';
import { EnemyManager, type EnemyDeathEvent } from './enemies';
import { VfxSystem } from './vfx';
import {
  CONSUMABLE_CATALOG,
  LORE_ENTRIES,
  getItemIconSvg,
  getRelicById,
  rollEnemyRelicDrop,
} from './items';
import { getWeaponById, getWeaponIconSvg, rollEnemyWeaponDrop } from './weapons';
import {
  clearSaveData,
  createInitialFogGrid,
  decodeFogGrid,
  encodeFogGrid,
  getExplorationPercent,
  hasSaveData,
  loadSaveData,
  revealFogAround,
  writeSaveData,
} from './save';
import { SeededRNG } from './rng';
import { HudController } from '../ui/hud';
import { InventoryModal, type InventoryRenderState } from '../ui/inventoryModal';
import { MapModal } from '../ui/mapModal';
import { TitleScreen } from '../ui/titleScreen';

const CHEST_RELIC_MAP: Record<string, string> = {
  relic_vigil_locket: 'ring_pale_moon',
  relic_penitent_chain: 'iron_oath_seal',
  relic_moss_signet: 'moss_stone_charm',
  relic_bog_idol: 'drowned_knights_crest',
  relic_lunar_crest: 'lantern_piercing_sight',
  relic_hollow_crown_shard: 'soul_harvester_signet',
  relic_thorn_heart: 'briar_heart_brooch',
  relic_ashen_oath: 'ashen_band',
};

const CHEST_CONSUMABLE_MAP: Record<string, string> = {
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

export class GameEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly uiRoot: HTMLElement;
  private readonly vfxOverlay: HTMLElement;

  private readonly ps1Renderer: PS1Renderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly fog: THREE.FogExp2;
  private readonly ambientLight: THREE.AmbientLight;

  private readonly audio: SoundEngine;
  private readonly textures: TextureLibrary;
  private readonly terrain: TerrainSystem;
  private readonly world: WorldBuildResult;
  private readonly player: PlayerController;
  private readonly enemies: EnemyManager;
  private readonly vfx: VfxSystem;

  private readonly hud: HudController;
  private readonly inventoryModal: InventoryModal;
  private readonly mapModal: MapModal;
  private readonly titleScreen: TitleScreen;

  private settings: GameSettings;
  private mode: 'title' | 'playing' = 'title';
  private paused = false;
  private pointerLocked = false;

  // Input state
  private readonly keys = new Set<string>();
  private mouseDeltaX = 0;
  private mouseDeltaY = 0;
  private rmbHeld = false;

  // Combat tracking
  private hitStopTimer = 0;
  private lastSwingHitId = -1;
  private readonly hitEnemiesThisSwing = new Set<string>();
  private readonly lootRng = new SeededRNG(40499);
  private lootDropSeq = 1;
  private victoryShown = false;

  // Exploration & persistent world progression
  private fogGrid: Uint8Array = createInitialFogGrid();
  private activeShrineId = 'shrine_clearing';
  private currentBiome: BiomeId = 'lantern_clearing';
  private lastRegionBannerBiome: BiomeId | null = null;
  private readonly kindledShrines = new Set<string>(['shrine_clearing']);
  private readonly openedChests = new Set<string>();
  private readonly collectedWorldWeapons = new Set<string>();
  private readonly brokenSeals = new Set<string>();
  private readonly defeatedBosses = new Set<string>();
  private readonly readMonoliths = new Set<string>();
  private readonly discoveredBiomes = new Set<BiomeId>(['lantern_clearing']);
  private readonly discoveredLandmarks = new Set<string>(['lm_lantern_clearing']);
  private stats = {
    enemiesSlain: 0,
    parriesLanded: 0,
    deaths: 0,
    playTimeSec: 0,
  };

  // Frame loop
  private rafId = 0;
  private lastFrameMs = 0;
  private elapsedSec = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private autoSaveTimer = 0;

  // Scratch vectors
  private readonly tmpProj = new THREE.Vector3();
  private readonly tmpFwd = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.canvas = canvas;
    this.uiRoot = uiRoot;

    // Load saved settings if present so title screen immediately reflects preset
    const existingSave = loadSaveData();
    this.settings = existingSave ? { ...DEFAULT_SETTINGS, ...existingSave.settings } : { ...DEFAULT_SETTINGS };

    // Create dedicated floating damage overlay below modals
    this.vfxOverlay = document.createElement('div');
    this.vfxOverlay.id = 'vfx-overlay';
    this.vfxOverlay.style.cssText =
      'position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:15;';
    this.uiRoot.appendChild(this.vfxOverlay);

    // Core Three.js & PS1/PS2 rendering pipeline
    this.ps1Renderer = new PS1Renderer(canvas, this.settings);
    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(BIOMES.lantern_clearing.fogColor, BIOMES.lantern_clearing.fogDensity);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(BIOMES.lantern_clearing.fogColor);

    this.ambientLight = new THREE.AmbientLight(BIOMES.lantern_clearing.ambientColor, 0.72);
    this.scene.add(this.ambientLight);

    this.camera = new THREE.PerspectiveCamera(
      62,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.15,
      360
    );

    // Core game systems
    this.audio = new SoundEngine();
    this.audio.setMasterVolume(this.settings.masterVolume);

    this.textures = createTextureLibrary();
    this.terrain = new TerrainSystem();
    this.world = buildWorld(this.scene, this.terrain, this.textures);
    this.vfx = new VfxSystem(this.scene, this.vfxOverlay);

    this.player = new PlayerController(this.scene, this.camera, this.terrain, this.textures, {
      onFootstep: (surface, sprinting) => {
        if (this.mode === 'playing') {
          this.audio.playFootstep(surface, sprinting);
        }
      },
      onSwing: (weaponClass, heavy, swing) => {
        this.audio.playSwing(weaponClass, heavy);
        this.vfx.spawnSlashArc(
          swing.origin,
          swing.forward,
          swing.reach,
          swing.color,
          heavy,
          swing.comboIndex
        );
      },
      onDodge: () => {
        this.audio.playDodge();
      },
      onLevelUp: (newLevel) => {
        this.audio.playLevelUp();
        this.vfx.spawnShockwave(this.player.position, 4.2, 0xd4a957);
        this.hud.showRegionBanner(
          `LEVEL ${newLevel} ASCENDED`,
          'Press [I] to channel your Soul Point into the Cursed Knight'
        );
      },
      onHomeward: () => {
        this.audio.playShrineKindle();
        this.respawnAtActiveShrine(false);
        this.hud.showToast('Returned to Sanctuary Hearth', '#d4a957');
      },
    });

    this.enemies = new EnemyManager(this.scene, this.terrain, this.textures);
    this.enemies.spawnWorldEnemies(this.defeatedBosses);

    // Position knight at Lantern Clearing Sanctuary
    const startShrine = SHRINES[0]!;
    this.player.teleportTo(startShrine.x, startShrine.z + 6, 0);
    revealFogAround(this.fogGrid, startShrine.x, startShrine.z, 40);

    // UI controllers
    this.hud = new HudController(this.uiRoot);
    this.hud.setVisible(false);

    this.inventoryModal = new InventoryModal(this.uiRoot, {
      onEquipWeapon: (instanceId, slot) => {
        this.audio.playUiClick();
        this.player.equipWeapon(instanceId, slot);
        this.refreshInventory();
      },
      onSalvageWeapon: (instanceId) => {
        const xp = this.player.salvageWeapon(instanceId);
        if (xp > 0) {
          this.audio.playPickup('rare');
          this.hud.showToast(`Transmuted weapon for +${xp} Soul XP`, '#7ce8ff');
          this.refreshInventory();
        }
      },
      onEquipRelic: (instanceId, slot) => {
        this.audio.playUiClick();
        this.player.equipRelic(instanceId, slot);
        this.refreshInventory();
      },
      onUnequipRelic: (slot) => {
        this.audio.playUiClick();
        this.player.unequipRelic(slot);
        this.refreshInventory();
      },
      onSalvageRelic: (instanceId) => {
        const xp = this.player.salvageRelic(instanceId);
        if (xp > 0) {
          this.audio.playPickup('rare');
          this.hud.showToast(`Transmuted relic for +${xp} Soul XP`, '#7ce8ff');
          this.refreshInventory();
        }
      },
      onUseConsumable: (id) => {
        const res = this.player.useConsumable(id);
        if (res.used) {
          this.audio.playConsumable(res.effect ?? id);
          this.hud.showToast(res.message, '#6fd18b');
          this.refreshInventory();
        } else {
          this.hud.showToast(res.message, '#c86060');
        }
      },
      onAllocateAttribute: (attr: keyof PlayerAttributes) => {
        if (this.player.allocateAttribute(attr)) {
          this.audio.playPickup('uncommon');
          this.refreshInventory();
        }
      },
      onClose: () => {
        this.audio.playUiClick();
        this.inventoryModal.close();
      },
      onUiClick: () => this.audio.playUiClick(),
    });

    this.mapModal = new MapModal(this.uiRoot, this.terrain, {
      onFastTravel: (shrineId) => {
        this.fastTravelToShrine(shrineId);
      },
      onClose: () => {
        this.audio.playUiClick();
        this.mapModal.close();
      },
    });

    this.titleScreen = new TitleScreen(this.uiRoot, {
      onContinue: () => this.startGame(true),
      onNewGame: () => this.startGame(false),
      onSettingsChange: (next) => this.applySettings(next),
    });

    this.bindEvents();
    this.handleResize();
    this.titleScreen.show(hasSaveData(), this.settings);
    this.startLoop();
  }

  private startGame(loadExisting: boolean): void {
    this.audio.init();
    this.audio.setMasterVolume(this.settings.masterVolume);
    this.audio.playShrineKindle();

    if (loadExisting) {
      const save = loadSaveData();
      if (save) {
        this.applySaveState(save);
      } else {
        this.resetFreshWorld();
      }
    } else {
      clearSaveData();
      this.resetFreshWorld();
    }

    this.titleScreen.hide();
    this.mode = 'playing';
    this.paused = false;
    this.hud.setVisible(true);

    const biomeMeta = BIOMES[this.currentBiome];
    this.lastRegionBannerBiome = this.currentBiome;
    this.hud.showRegionBanner(biomeMeta.name, biomeMeta.subtitle);
    this.hud.showToast('Click anywhere to lock mouse & wield your blade', '#d4a957');
    this.requestPointerLock();
  }

  private resetFreshWorld(): void {
    this.activeShrineId = 'shrine_clearing';
    this.kindledShrines.clear();
    this.kindledShrines.add('shrine_clearing');
    this.openedChests.clear();
    this.collectedWorldWeapons.clear();
    this.brokenSeals.clear();
    this.defeatedBosses.clear();
    this.readMonoliths.clear();
    this.discoveredBiomes.clear();
    this.discoveredBiomes.add('lantern_clearing');
    this.discoveredLandmarks.clear();
    this.discoveredLandmarks.add('lm_lantern_clearing');
    this.stats = { enemiesSlain: 0, parriesLanded: 0, deaths: 0, playTimeSec: 0 };
    this.victoryShown = false;

    this.fogGrid = createInitialFogGrid();
    const startShrine = SHRINES[0]!;
    this.player.teleportTo(startShrine.x, startShrine.z + 6, 0);
    this.player.restAtShrine();
    revealFogAround(this.fogGrid, startShrine.x, startShrine.z, 40);
    this.currentBiome = 'lantern_clearing';
    this.enemies.setBrokenSealsCount(0);
    this.enemies.respawnRegularEnemies();
    this.vfx.clearProjectiles();
    this.saveProgress(false);
  }

  private applySaveState(save: SaveDataV1): void {
    this.applySettings(save.settings);
    this.activeShrineId = save.activeShrineId || 'shrine_clearing';
    this.player.applyLoadedState(save);

    this.kindledShrines.clear();
    this.kindledShrines.add('shrine_clearing');
    for (const id of save.kindledShrines) {
      this.kindledShrines.add(id);
      this.world.markShrineKindled(id);
    }

    this.openedChests.clear();
    for (const id of save.openedChests) {
      this.openedChests.add(id);
      this.world.markChestOpened(id);
    }

    this.collectedWorldWeapons.clear();
    for (const id of save.collectedWorldWeapons) {
      this.collectedWorldWeapons.add(id);
      this.world.markWorldWeaponCollected(id);
    }

    this.brokenSeals.clear();
    for (const id of save.brokenSeals) {
      this.brokenSeals.add(id);
      this.world.markSealBroken(id);
    }

    this.defeatedBosses.clear();
    for (const id of save.defeatedBosses) {
      this.defeatedBosses.add(id);
    }

    this.readMonoliths.clear();
    for (const id of save.readMonoliths) {
      this.readMonoliths.add(id);
    }

    this.discoveredBiomes.clear();
    for (const b of save.discoveredBiomes) {
      this.discoveredBiomes.add(b);
    }

    this.discoveredLandmarks.clear();
    for (const lm of save.discoveredLandmarks) {
      this.discoveredLandmarks.add(lm);
    }

    this.fogGrid = decodeFogGrid(save.exploredFogCells);
    this.stats = { ...save.stats };
    this.victoryShown = this.defeatedBosses.has('boss_ashen_sovereign');
    this.currentBiome = this.terrain.getBiome(this.player.position.x, this.player.position.z);

    this.enemies.spawnWorldEnemies(this.defeatedBosses);
    this.enemies.setBrokenSealsCount(this.brokenSeals.size);
    this.vfx.clearProjectiles();
  }

  private saveProgress(showToast = true): void {
    const p = this.player.state;
    const data: SaveDataV1 = {
      version: 1,
      savedAt: Date.now(),
      playerPos: {
        x: this.player.position.x,
        y: this.player.position.y,
        z: this.player.position.z,
        yaw: this.player.facingYaw,
      },
      activeShrineId: this.activeShrineId,
      level: p.level,
      xp: p.xp,
      totalXpEarned: p.totalXpEarned,
      skillPoints: p.skillPoints,
      attributes: { ...p.attributes },
      hp: p.hp,
      primaryWeapon: p.primaryWeapon,
      secondaryWeapon: p.secondaryWeapon,
      activeSlot: p.activeSlot,
      relics: [p.relics[0], p.relics[1]],
      weaponsInventory: p.weaponsInventory,
      relicsInventory: p.relicsInventory,
      consumables: p.consumables,
      kindledShrines: Array.from(this.kindledShrines),
      openedChests: Array.from(this.openedChests),
      collectedWorldWeapons: Array.from(this.collectedWorldWeapons),
      brokenSeals: Array.from(this.brokenSeals),
      defeatedBosses: Array.from(this.defeatedBosses),
      readMonoliths: Array.from(this.readMonoliths),
      discoveredBiomes: Array.from(this.discoveredBiomes),
      discoveredLandmarks: Array.from(this.discoveredLandmarks),
      exploredFogCells: encodeFogGrid(this.fogGrid),
      stats: { ...this.stats },
      settings: { ...this.settings },
    };
    const ok = writeSaveData(data);
    if (showToast && ok) {
      this.hud.showToast('Chronicle etched in ash (Game Saved)', '#d4a957');
    }
  }

  private applySettings(next: GameSettings): void {
    this.settings = { ...next };
    this.ps1Renderer.applySettings(this.settings);
    this.audio.setMasterVolume(this.settings.masterVolume);
  }

  private isAnyUiBlocking(): boolean {
    return (
      this.mode !== 'playing' ||
      this.paused ||
      this.inventoryModal.isOpen() ||
      this.mapModal.isOpen() ||
      this.hud.isBlockingModalOpen()
    );
  }

  private requestPointerLock(): void {
    if (this.isAnyUiBlocking()) return;
    if (document.pointerLockElement !== this.canvas && this.canvas.requestPointerLock) {
      try {
        const res = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore browser pointer lock rejection
      }
    }
  }

  private exitPointerLock(): void {
    if (document.pointerLockElement === this.canvas && document.exitPointerLock) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore
      }
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      this.hud.setPointerLockHint(this.pointerLocked);
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (this.mode !== 'playing' || this.isAnyUiBlocking()) return;
      this.audio.init();
      if (!this.pointerLocked) {
        this.requestPointerLock();
      }
      if (e.button === 0) {
        this.player.triggerLightAttack();
      } else if (e.button === 2) {
        this.rmbHeld = true;
        this.player.triggerHeavyAttack();
      } else if (e.button === 1) {
        e.preventDefault();
        this.toggleLockOn();
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) this.rmbHeld = false;
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mousemove', (e) => {
      if (!this.pointerLocked || this.isAnyUiBlocking()) return;
      this.mouseDeltaX += e.movementX;
      this.mouseDeltaY += e.movementY;
    });

    window.addEventListener('wheel', (e) => {
      if (this.mode !== 'playing' || this.isAnyUiBlocking()) return;
      if (Math.abs(e.deltaY) > 10 && this.player.state.secondaryWeapon) {
        this.player.swapActiveWeapon();
        this.audio.playUiClick();
      }
    });

    window.addEventListener('keydown', (e) => {
      const code = e.code;
      this.keys.add(code);

      if (this.mode !== 'playing') return;

      if (code === 'Tab' || code === 'KeyI') {
        e.preventDefault();
        if (this.hud.isBlockingModalOpen() || this.paused) return;
        if (this.inventoryModal.isOpen()) {
          this.inventoryModal.close();
          this.audio.playUiClick();
        } else {
          if (this.mapModal.isOpen()) this.mapModal.close();
          this.exitPointerLock();
          this.audio.playUiClick();
          this.inventoryModal.open(this.buildInventoryState());
        }
        return;
      }

      if (code === 'KeyM') {
        e.preventDefault();
        if (this.hud.isBlockingModalOpen() || this.paused) return;
        if (this.mapModal.isOpen()) {
          this.mapModal.close();
          this.audio.playUiClick();
        } else {
          if (this.inventoryModal.isOpen()) this.inventoryModal.close();
          this.exitPointerLock();
          this.audio.playUiClick();
          this.openMap();
        }
        return;
      }

      if (code === 'Escape' || code === 'KeyP') {
        if (this.inventoryModal.isOpen()) {
          this.inventoryModal.close();
          return;
        }
        if (this.mapModal.isOpen()) {
          this.mapModal.close();
          return;
        }
        if (this.paused) {
          this.resumeFromPause();
          return;
        }
        if (!this.hud.isBlockingModalOpen() && (code === 'KeyP' || !this.pointerLocked)) {
          this.openPauseMenu();
        }
        return;
      }

      if (this.isAnyUiBlocking()) return;

      if (code === 'Space') {
        e.preventDefault();
        this.player.triggerDodge(this.getMoveAxes());
      } else if (code === 'KeyE') {
        this.tryInteract();
      } else if (code === 'KeyQ') {
        this.toggleLockOn();
      } else if (code === 'KeyX') {
        if (this.player.state.secondaryWeapon) {
          this.player.swapActiveWeapon();
          this.audio.playUiClick();
          this.hud.showToast(`Wielding ${this.player.getActiveWeapon().name}`, RARITY_COLORS[this.player.getActiveWeapon().rarity]);
        }
      } else if (code === 'KeyV') {
        const fp = this.player.toggleFirstPerson();
        this.audio.playUiClick();
        this.hud.showToast(fp ? "First-Person (King's Field View)" : 'Third-Person Cursed Knight View', '#d4a957');
      } else if (code === 'Digit1' || code === 'KeyH') {
        this.quickUseConsumable('crimson_draught');
      } else if (code === 'Digit2') {
        this.quickUseConsumable('moondew_tonic');
      } else if (code === 'Digit3') {
        this.quickUseConsumable('ember_resin');
      } else if (code === 'Digit4') {
        this.quickUseConsumable('soul_frost_oil');
      } else if (code === 'Digit5') {
        this.quickUseConsumable('cracked_soul_vessel');
      } else if (code === 'Digit6') {
        this.quickUseConsumable('homeward_ash');
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.rmbHeld = false;
    });
  }

  private readonly handleResize = (): void => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.ps1Renderer.resize(w, h);
  };

  private getMoveAxes(): { forward: number; right: number } {
    let forward = 0;
    let right = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
    if (this.keys.has('KeyD')) right += 1;
    if (this.keys.has('KeyA')) right -= 1;
    return { forward, right };
  }

  private quickUseConsumable(id: string): void {
    const res = this.player.useConsumable(id);
    if (res.used) {
      this.audio.playConsumable(res.effect ?? id);
      const def = CONSUMABLE_CATALOG[id];
      const icon = def ? getItemIconSvg(def.iconKey, def.accentColor) : undefined;
      this.hud.showToast(res.message, '#6fd18b', icon);
    } else {
      this.hud.showToast(res.message, '#a87d6f');
    }
  }

  private toggleLockOn(): void {
    if (this.player.lockedTarget) {
      this.player.setLockedTarget(null);
      this.audio.playUiClick();
      return;
    }
    this.camera.getWorldDirection(this.tmpFwd);
    const target = this.enemies.findLockOnTarget(
      this.player.position,
      this.tmpFwd,
      PLAYER_CONSTANTS.lockOnRange
    );
    if (target) {
      this.player.setLockedTarget({
        id: target.id,
        position: target.position,
        heightOffset: target.heightOffset,
      });
      this.audio.playUiClick();
    }
  }

  private openPauseMenu(): void {
    this.paused = true;
    this.exitPointerLock();
    this.audio.playUiClick();
    this.hud.showPauseMenu(this.settings, {
      onResume: () => this.resumeFromPause(),
      onSettingsChange: (next) => this.applySettings(next),
      onManualSave: () => {
        this.audio.playPickup('common');
        this.saveProgress(true);
      },
      onRespawnAtShrine: () => {
        this.resumeFromPause();
        this.respawnAtActiveShrine(false);
        this.hud.showToast('Returned to Sanctuary Hearth', '#d4a957');
      },
      onReturnToTitle: () => {
        this.saveProgress(false);
        this.paused = false;
        this.hud.hidePauseMenu();
        this.hud.setVisible(false);
        this.mode = 'title';
        this.titleScreen.show(hasSaveData(), this.settings);
      },
    });
  }

  private resumeFromPause(): void {
    this.paused = false;
    this.hud.hidePauseMenu();
    this.audio.playUiClick();
    this.requestPointerLock();
  }

  private buildInventoryState(): InventoryRenderState {
    const computed = this.player.getComputedStats();
    return {
      player: this.player.state,
      computedStats: {
        attackPower: computed.attackPower,
        critChance: computed.critChance,
        damageReduction: computed.damageReduction,
        maxHp: computed.maxHp,
        maxStamina: computed.maxStamina,
        staminaRegen: computed.staminaRegen,
        xpMult: computed.xpMult,
        hpOnKill: computed.hpOnKill,
      },
      readMonoliths: Array.from(this.readMonoliths),
      discoveredLandmarks: Array.from(this.discoveredLandmarks),
      defeatedBosses: Array.from(this.defeatedBosses),
      brokenSealsCount: this.brokenSeals.size,
      totalSealsCount: ELDER_SEALS.length,
      stats: { ...this.stats },
    };
  }

  private refreshInventory(): void {
    if (this.inventoryModal.isOpen()) {
      this.inventoryModal.refresh(this.buildInventoryState());
    }
  }

  private openMap(): void {
    this.mapModal.open({
      playerPos: { x: this.player.position.x, z: this.player.position.z },
      playerYaw: this.player.facingYaw,
      fogGrid: this.fogGrid,
      shrines: this.world.shrines.map((s) => ({
        ...s,
        kindled: this.kindledShrines.has(s.id),
      })),
      elderSeals: this.world.elderSeals.map((s) => ({
        ...s,
        broken: this.brokenSeals.has(s.id),
      })),
      discoveredLandmarks: Array.from(this.discoveredLandmarks),
      defeatedBosses: Array.from(this.defeatedBosses),
      explorationPercent: getExplorationPercent(this.fogGrid),
    });
  }

  private fastTravelToShrine(shrineId: string): void {
    if (!this.kindledShrines.has(shrineId)) return;
    const shrine = SHRINES.find((s) => s.id === shrineId);
    if (!shrine) return;
    this.mapModal.close();
    this.activeShrineId = shrine.id;
    this.player.teleportTo(shrine.x, shrine.z + 3.8, 0);
    this.player.restAtShrine();
    this.vfx.clearProjectiles();
    this.audio.playShrineKindle();
    this.vfx.spawnShockwave(this.player.position, 4.5, 0xffaa44);
    this.hud.showRegionBanner(shrine.name, 'Sanctuary Vigil Restored');
    this.saveProgress(false);
    this.requestPointerLock();
  }

  private respawnAtActiveShrine(fromDeath = true): void {
    const shrine = SHRINES.find((s) => s.id === this.activeShrineId) ?? SHRINES[0]!;
    this.player.teleportTo(shrine.x, shrine.z + 4.0, 0);
    this.player.restAtShrine();
    this.player.setLockedTarget(null);
    this.enemies.respawnRegularEnemies();
    this.vfx.clearProjectiles();
    if (fromDeath) {
      this.audio.playShrineKindle();
      this.hud.showRegionBanner(shrine.name, 'The Ancient Curse Denies You Rest');
    }
    this.saveProgress(false);
    this.requestPointerLock();
  }

  private findClosestInteractable(): InteractablePoint | null {
    const px = this.player.position.x;
    const pz = this.player.position.z;
    let best: InteractablePoint | null = null;
    let bestDistSq = Infinity;

    for (const item of this.world.interactables) {
      if (item.used && item.type !== 'shrine' && item.type !== 'monolith') continue;
      const dx = item.position.x - px;
      const dz = item.position.z - pz;
      const dSq = dx * dx + dz * dz;
      const maxR = Math.max(item.radius, PLAYER_CONSTANTS.interactRange);
      if (dSq <= maxR * maxR && dSq < bestDistSq) {
        bestDistSq = dSq;
        best = item;
      }
    }
    return best;
  }

  private tryInteract(): void {
    const target = this.findClosestInteractable();
    if (!target) return;

    switch (target.type) {
      case 'shrine': {
        const shrineId = target.payloadId ?? target.id;
        const firstKindle = !this.kindledShrines.has(shrineId);
        this.kindledShrines.add(shrineId);
        this.activeShrineId = shrineId;
        this.world.markShrineKindled(shrineId);
        this.player.restAtShrine();
        this.enemies.respawnRegularEnemies();
        this.audio.playShrineKindle();
        this.vfx.spawnShockwave(target.position, 5.2, 0xffaa44);

        if (firstKindle) {
          this.player.grantXp(100);
          this.hud.showRegionBanner('SANCTUARY KINDLED', `${target.label} — Fast Travel Unlocked (+100 XP)`);
        } else {
          this.hud.showToast(`Rested at ${target.label} — Vials & Vitality Restored`, '#ffbe66');
        }
        this.saveProgress(true);
        break;
      }

      case 'elder_seal': {
        const sealId = target.payloadId ?? target.id;
        if (this.brokenSeals.has(sealId)) return;
        this.brokenSeals.add(sealId);
        this.world.markSealBroken(sealId);
        this.enemies.setBrokenSealsCount(this.brokenSeals.size);
        this.audio.playSealBreak();
        this.vfx.spawnShockwave(target.position, 8.5, 0xf24270);
        this.player.addCameraShake(0.45);
        this.player.grantXp(260);

        const rem = Math.max(0, ELDER_SEALS.length - this.brokenSeals.size);
        const sub =
          rem === 0
            ? 'The Ashen Sovereign stands exposed atop the Obsidian Citadel!'
            : `${rem} Elder Seal${rem === 1 ? '' : 's'} remain to shatter the Sovereign's ward (+260 XP)`;
        this.hud.showRegionBanner('ELDER SEAL SHATTERED', sub);
        this.saveProgress(true);
        break;
      }

      case 'world_weapon': {
        if (target.used) return;
        const weaponId = target.payloadId ?? 'woodsmans_hatchet';
        const weapon = getWeaponById(weaponId);
        this.collectedWorldWeapons.add(target.id);
        this.world.markWorldWeaponCollected(target.id);
        this.claimWeapon(weapon);
        this.player.grantXp(55);
        this.saveProgress(false);
        break;
      }

      case 'chest': {
        if (target.used) return;
        this.openedChests.add(target.id);
        this.world.markChestOpened(target.id);
        this.audio.playChestOpen();
        this.vfx.spawnHitSparks(target.position.clone().add(new THREE.Vector3(0, 0.8, 0)), 0xffc864, 18);
        this.openChestReward(target);
        this.player.grantXp(50);
        this.saveProgress(false);
        break;
      }

      case 'monolith': {
        const loreId = target.payloadId ?? 'lore_01';
        const entry = LORE_ENTRIES[loreId];
        if (!entry) return;
        const firstRead = !this.readMonoliths.has(loreId);
        if (firstRead) {
          this.readMonoliths.add(loreId);
          this.player.grantXp(40);
          this.hud.showToast(`Lore Recorded: ${entry.title} (+40 XP)`, '#7ce8ff');
        }
        this.audio.playUiClick();
        this.exitPointerLock();
        this.hud.showLoreModal(entry.title, entry.inscription, () => {
          this.audio.playUiClick();
          this.requestPointerLock();
        });
        break;
      }

      case 'loot_drop': {
        if (target.used) return;
        target.used = true;
        if (target.mesh) {
          this.vfx.removeLootDropMesh(target.mesh);
        }
        const idx = this.world.interactables.indexOf(target);
        if (idx !== -1) this.world.interactables.splice(idx, 1);

        if (target.droppedWeapon) {
          this.claimWeapon(target.droppedWeapon);
        } else if (target.droppedRelic) {
          this.claimRelic(target.droppedRelic);
        } else if (target.droppedConsumableId) {
          const count = target.droppedConsumableCount ?? 1;
          this.player.addConsumable(target.droppedConsumableId, count);
          const def = CONSUMABLE_CATALOG[target.droppedConsumableId];
          this.audio.playPickup(def?.rarity ?? 'common');
          this.hud.showToast(
            `Looted ${def?.name ?? target.droppedConsumableId} x${count}`,
            RARITY_COLORS[def?.rarity ?? 'common'],
            def ? getItemIconSvg(def.iconKey, def.accentColor) : undefined
          );
        }
        break;
      }
    }
  }

  private openChestReward(chest: InteractablePoint): void {
    // 1. Honor curated dropped items attached directly by worldBuilder
    if (chest.droppedWeapon) {
      this.claimWeapon(chest.droppedWeapon);
      return;
    }
    if (chest.droppedRelic) {
      this.claimRelic(chest.droppedRelic);
      this.player.addConsumable('cracked_soul_vessel', 1);
      return;
    }
    if (chest.droppedConsumableId) {
      const id = CHEST_CONSUMABLE_MAP[chest.droppedConsumableId] ?? chest.droppedConsumableId;
      const count = chest.droppedConsumableCount ?? 2;
      this.player.addConsumable(id, count);
      const def = CONSUMABLE_CATALOG[id];
      this.hud.showToast(
        `Found ${def?.name ?? id} x${count}`,
        RARITY_COLORS[def?.rarity ?? 'uncommon'],
        def ? getItemIconSvg(def.iconKey, def.accentColor) : undefined
      );
      const danger = BIOMES[chest.biome]?.dangerTier ?? 1;
      if (danger >= 2 && this.lootRng.chance(0.55)) {
        const bonusWep = rollEnemyWeaponDrop(danger, this.lootRng);
        this.claimWeapon(bonusWep);
      }
      return;
    }

    const payload = chest.payloadId ?? '';
    const danger = BIOMES[chest.biome]?.dangerTier ?? 1;

    if (payload.startsWith('consumable:')) {
      const parts = payload.split(':');
      const rawId = parts[1] ?? 'crimson_draught';
      const count = Math.max(1, parseInt(parts[2] ?? '2', 10) || 2);
      const id = CHEST_CONSUMABLE_MAP[rawId] ?? 'crimson_draught';
      this.player.addConsumable(id, count);
      const def = CONSUMABLE_CATALOG[id];
      this.hud.showToast(
        `Found ${def?.name ?? id} x${count}`,
        RARITY_COLORS[def?.rarity ?? 'uncommon'],
        def ? getItemIconSvg(def.iconKey, def.accentColor) : undefined
      );
      // Higher-tier consumable chests also carry a chance of a rolled weapon
      if (danger >= 2 && this.lootRng.chance(0.55)) {
        const bonusWep = rollEnemyWeaponDrop(danger, this.lootRng);
        this.claimWeapon(bonusWep);
      }
      return;
    }

    if (payload.startsWith('relic_') || CHEST_RELIC_MAP[payload]) {
      const mappedId = CHEST_RELIC_MAP[payload] ?? payload;
      const relic: RelicDef = getRelicById(mappedId);
      this.claimRelic(relic);
      // Also grant 1 Crimson Draught or Soul Vessel
      this.player.addConsumable('cracked_soul_vessel', 1);
      return;
    }

    // Fallback: roll a tier-scaled weapon + relic
    const rolled = rollEnemyWeaponDrop(danger, this.lootRng, chest.rarity);
    this.claimWeapon(rolled);
  }

  private claimWeapon(weapon: WeaponDef): void {
    this.player.addWeapon(weapon);
    this.audio.playPickup(weapon.rarity);
    // Auto-equip into empty secondary slot for immediate satisfaction
    if (!this.player.state.secondaryWeapon && weapon.instanceId) {
      this.player.equipWeapon(weapon.instanceId, 1);
    }
    this.hud.showToast(
      `Acquired ${weapon.name} (${weapon.weaponClass.toUpperCase()})`,
      RARITY_COLORS[weapon.rarity],
      getWeaponIconSvg(weapon)
    );
  }

  private claimRelic(relic: RelicDef): void {
    this.player.addRelic(relic);
    this.audio.playPickup(relic.rarity);
    // Auto-equip into an empty relic slot
    if (!this.player.state.relics[0] && relic.instanceId) {
      this.player.equipRelic(relic.instanceId, 0);
    } else if (!this.player.state.relics[1] && relic.instanceId) {
      this.player.equipRelic(relic.instanceId, 1);
    }
    this.hud.showToast(
      `Relic Found: ${relic.name}`,
      RARITY_COLORS[relic.rarity],
      getItemIconSvg(relic.iconKey, relic.accentColor)
    );
  }

  private spawnLootDrop(
    pos: THREE.Vector3,
    opts: { weapon?: WeaponDef; relic?: RelicDef; consumable?: { id: string; count: number } }
  ): void {
    const dropPos = pos.clone();
    dropPos.y = this.terrain.getHeight(dropPos.x, dropPos.z);

    let rarity = opts.weapon?.rarity ?? opts.relic?.rarity ?? 'common';
    let label = 'Loot';
    let sublabel = 'Claim Drop';
    if (opts.weapon) {
      label = opts.weapon.name;
      sublabel = `${opts.weapon.rarity.toUpperCase()} ${opts.weapon.weaponClass.toUpperCase()}`;
    } else if (opts.relic) {
      label = opts.relic.name;
      sublabel = `${opts.relic.rarity.toUpperCase()} RELIC`;
    } else if (opts.consumable) {
      const def = CONSUMABLE_CATALOG[opts.consumable.id];
      rarity = def?.rarity ?? 'common';
      label = `${def?.name ?? opts.consumable.id} x${opts.consumable.count}`;
      sublabel = 'SUPPLY';
    }

    const mesh = this.vfx.spawnLootDropMesh(dropPos, rarity, opts.weapon);
    const interactable: InteractablePoint = {
      id: `loot_${this.lootDropSeq++}`,
      type: 'loot_drop',
      label,
      sublabel,
      position: dropPos,
      radius: 3.1,
      used: false,
      biome: this.terrain.getBiome(dropPos.x, dropPos.z),
      rarity,
      mesh,
      droppedWeapon: opts.weapon,
      droppedRelic: opts.relic,
      droppedConsumableId: opts.consumable?.id,
      droppedConsumableCount: opts.consumable?.count,
    };
    this.world.interactables.push(interactable);
  }

  private handleEnemyDeath(ev: EnemyDeathEvent): void {
    this.audio.playEnemyDeath(ev.isBoss);
    this.stats.enemiesSlain += 1;

    // Vampiric / on-kill relic heal
    const healed = this.player.onEnemyKilled();
    if (healed > 0) {
      this.vfx.spawnFloatingText({
        amount: healed,
        worldPos: this.player.position.clone().add(new THREE.Vector3(0, 2.0, 0)),
        isCrit: false,
        label: `+${healed} HP`,
        color: '#6fd18b',
      });
    }

    // Soul wisps & XP gain
    this.vfx.spawnSoulWisps(ev.position.clone().add(new THREE.Vector3(0, 1.0, 0)), ev.isBoss ? 18 : 6);
    const computed = this.player.getComputedStats();
    const xpGain = Math.round(ev.xpReward * computed.xpMult);
    this.player.grantXp(xpGain);
    this.vfx.spawnFloatingText({
      amount: xpGain,
      worldPos: ev.position.clone().add(new THREE.Vector3(0, 1.6, 0)),
      isCrit: false,
      label: `+${xpGain} XP`,
      color: '#7ce8ff',
    });

    // Clear lock-on if target died
    if (this.player.lockedTarget && this.player.lockedTarget.id === ev.enemyId) {
      this.player.setLockedTarget(null);
    }

    // Spawn dropped loot beams!
    let offsetIdx = 0;
    const dropOffset = () => {
      const ang = offsetIdx * 2.1;
      const rad = offsetIdx === 0 ? 0.2 : 1.15;
      offsetIdx++;
      return new THREE.Vector3(ev.position.x + Math.cos(ang) * rad, ev.position.y, ev.position.z + Math.sin(ang) * rad);
    };

    if (ev.droppedWeapon) {
      this.spawnLootDrop(dropOffset(), { weapon: ev.droppedWeapon });
    }
    if (ev.droppedRelic) {
      this.spawnLootDrop(dropOffset(), { relic: ev.droppedRelic });
    }
    if (ev.droppedConsumable) {
      this.spawnLootDrop(dropOffset(), { consumable: ev.droppedConsumable });
    }

    // Boss kill celebrations & victory condition
    if (ev.isBoss) {
      this.defeatedBosses.add(ev.archetype);
      this.vfx.spawnShockwave(ev.position, 9.0, 0xffb84d);
      this.player.addCameraShake(0.5);

      if (ev.archetype === 'boss_ashen_sovereign' && !this.victoryShown) {
        this.victoryShown = true;
        this.saveProgress(false);
        this.exitPointerLock();
        this.hud.showVictoryOverlay(
          {
            level: this.player.state.level,
            enemiesSlain: this.stats.enemiesSlain,
            parriesLanded: this.stats.parriesLanded,
            playTimeSec: this.stats.playTimeSec,
          },
          () => {
            this.requestPointerLock();
          }
        );
      } else {
        this.hud.showRegionBanner('FOE VANQUISHED', `${ev.name} has fallen — Claim their cursed spoils!`);
        this.saveProgress(true);
      }
    }
  }

  private handleIncomingDamageToPlayer(
    damage: number,
    attackerPos: THREE.Vector3,
    enemyId: string | null,
    poiseHit: number
  ): void {
    const outcome = this.player.takeDamage(damage, attackerPos, poiseHit);
    const hitHeadPos = this.player.position.clone().add(new THREE.Vector3(0, 1.45, 0));

    switch (outcome) {
      case 'parry': {
        this.audio.playParry();
        this.ps1Renderer.setParryFlash(0.85);
        this.vfx.spawnParryFlash(hitHeadPos);
        this.vfx.spawnFloatingText({
          amount: 0,
          worldPos: hitHeadPos.clone().add(new THREE.Vector3(0, 0.4, 0)),
          isCrit: true,
          isParry: true,
          label: 'PARRIED!',
        });
        if (enemyId) {
          this.enemies.staggerEnemyFromParry(enemyId);
        }
        this.stats.parriesLanded += 1;
        this.hitStopTimer = 0.068;
        break;
      }
      case 'block': {
        this.audio.playBlock();
        this.vfx.spawnHitSparks(hitHeadPos, 0xc8d8e8, 10);
        this.vfx.spawnFloatingText({
          amount: this.player.lastDamageTaken,
          worldPos: hitHeadPos,
          isCrit: false,
          label: `-${this.player.lastDamageTaken} BLOCK`,
          color: '#b8c8d8',
        });
        break;
      }
      case 'dodged': {
        this.vfx.spawnFloatingText({
          amount: 0,
          worldPos: hitHeadPos,
          isCrit: false,
          label: 'EVADED',
          color: '#7ce8ff',
        });
        break;
      }
      case 'hit': {
        this.audio.playPlayerHit();
        this.ps1Renderer.setDamageFlash(0.65);
        this.vfx.spawnBloodBurst(hitHeadPos, false);
        this.vfx.spawnFloatingText({
          amount: this.player.lastDamageTaken,
          worldPos: hitHeadPos,
          isCrit: false,
          isPlayerHit: true,
        });
        break;
      }
      case 'dead': {
        this.audio.playDeath();
        this.ps1Renderer.setDamageFlash(1.0);
        this.vfx.spawnBloodBurst(hitHeadPos, false);
        this.stats.deaths += 1;
        this.exitPointerLock();
        this.hud.showDeathOverlay(() => {
          this.respawnAtActiveShrine(true);
        });
        break;
      }
    }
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

      if (this.mode === 'title') {
        this.elapsedSec += rawDt;
        this.updateTitleCamera(rawDt);
        this.world.update(this.elapsedSec, rawDt, this.player.position);
        this.ps1Renderer.render(this.scene, this.camera, this.elapsedSec);
        return;
      }

      if (this.isAnyUiBlocking()) {
        // Still render scene subtly animated behind translucent gothic modals
        this.elapsedSec += rawDt * 0.25;
        this.world.update(this.elapsedSec, rawDt * 0.25, this.player.position);
        this.ps1Renderer.render(this.scene, this.camera, this.elapsedSec);
        return;
      }

      // Hit-stop micro-freeze for crunchy PS2 combat weight
      if (this.hitStopTimer > 0) {
        this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
        this.ps1Renderer.render(this.scene, this.camera, this.elapsedSec);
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
      this.ps1Renderer.render(this.scene, this.camera, this.elapsedSec);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private updateTitleCamera(_dt: number): void {
    const startShrine = SHRINES[0]!;
    const angle = this.elapsedSec * 0.14;
    const rad = 11.5;
    const camX = startShrine.x + Math.sin(angle) * rad;
    const camZ = startShrine.z + 3 + Math.cos(angle) * rad;
    const camY = this.terrain.getHeight(camX, camZ) + 4.4 + Math.sin(this.elapsedSec * 0.35) * 0.4;
    this.camera.position.set(camX, camY, camZ);
    const lookY = this.terrain.getHeight(startShrine.x, startShrine.z + 2) + 2.1;
    this.camera.lookAt(startShrine.x, lookY, startShrine.z + 2.5);
  }

  private updateGameplay(dt: number): void {
    // Keyboard camera turn fallback for trackpads
    let keyTurn = 0;
    if (this.keys.has('ArrowLeft')) keyTurn -= 240 * dt;
    if (this.keys.has('ArrowRight')) keyTurn += 240 * dt;

    const axes = this.getMoveAxes();
    const input: PlayerInputState = {
      forward: axes.forward,
      right: axes.right,
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      block: this.keys.has('KeyF') || this.keys.has('KeyC'),
      mouseDeltaX: this.mouseDeltaX + keyTurn,
      mouseDeltaY: this.mouseDeltaY,
      sensitivity: this.settings.mouseSensitivity,
      invertY: this.settings.invertY,
    };
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;

    // Refresh lock-on target coordinates
    if (this.player.lockedTarget) {
      const targetPos = this.enemies.getEnemyPosition(this.player.lockedTarget.id);
      if (!targetPos || !targetPos.alive || targetPos.position.distanceTo(this.player.position) > PLAYER_CONSTANTS.lockOnRange + 6) {
        this.player.setLockedTarget(null);
      } else {
        this.player.lockedTarget.position.copy(targetPos.position);
        this.player.lockedTarget.heightOffset = targetPos.heightOffset;
      }
    }

    // 1. Update Cursed Knight
    this.player.update(dt, input);

    // 2. Check active weapon swing hits against enemies
    const swing = this.player.activeSwing;
    if (swing && swing.active) {
      if (swing.hitId !== this.lastSwingHitId) {
        this.lastSwingHitId = swing.hitId;
        this.hitEnemiesThisSwing.clear();
      }
      const hits = this.enemies.checkPlayerAttackHits(swing, this.hitEnemiesThisSwing);
      for (const hit of hits) {
        this.audio.playHit(swing.isHeavy, hit.isCrit);
        this.vfx.spawnHitSparks(hit.hitPos, hit.isCrit ? 0xffd260 : swing.color, hit.isCrit ? 22 : 14);
        this.vfx.spawnBloodBurst(hit.hitPos, hit.isUndead);
        this.vfx.spawnFloatingText({
          amount: hit.damage,
          worldPos: hit.hitPos,
          isCrit: hit.isCrit,
        });
        if (hit.staggered && !hit.killed) {
          this.vfx.spawnFloatingText({
            amount: 0,
            worldPos: hit.hitPos.clone().add(new THREE.Vector3(0, 0.5, 0)),
            isCrit: true,
            label: 'STAGGERED!',
            color: '#ffb84d',
          });
        }
        // Weapon lifesteal
        this.player.onWeaponHitEnemy();
        this.player.addCameraShake(swing.isHeavy || hit.isCrit ? 0.24 : 0.12);
        this.hitStopTimer = swing.isHeavy || hit.isCrit ? 0.05 : 0.032;
      }
    }

    // 3. Update Enemies & Bosses
    this.enemies.update(dt, this.elapsedSec, this.player.position, this.player.state.isDead, {
      onEnemyAttackHit: (hit) => {
        this.handleIncomingDamageToPlayer(
          hit.damage,
          hit.attackerPos,
          hit.enemyId,
          hit.unblockable ? 999 : hit.isBoss ? 34 : 20
        );
      },
      onProjectileSpawn: (proj) => {
        this.vfx.spawnProjectile(
          proj.origin,
          proj.velocity,
          proj.damage,
          proj.color,
          proj.radius,
          proj.enemyId,
          proj.enemyName
        );
      },
      onShockwaveSpawn: (wave) => {
        this.vfx.spawnShockwave(wave.position, wave.maxRadius, wave.color);
        this.player.addCameraShake(0.32);
        const dist = Math.hypot(
          this.player.position.x - wave.position.x,
          this.player.position.z - wave.position.z
        );
        if (dist <= wave.maxRadius) {
          this.handleIncomingDamageToPlayer(wave.damage, wave.position, null, 45);
        }
      },
      onEnemyGrowl: (isBoss) => this.audio.playEnemyGrowl(isBoss),
      onBossEngage: (bossName) => {
        this.audio.playBossRoar();
        this.hud.showRegionBanner(bossName.toUpperCase(), 'A Dread Foe Awakens');
      },
      onEnemyDeath: (ev) => this.handleEnemyDeath(ev),
    });

    // 4. Update World & VFX (including enemy projectiles)
    this.world.update(this.elapsedSec, dt, this.player.position);
    this.vfx.update(dt, this.elapsedSec, this.camera, this.player.position, (damage, pos) => {
      this.handleIncomingDamageToPlayer(damage, pos, null, 18);
    });

    // 5. Biome atmosphere blending, Fog-of-War & Discovery XP
    this.updateAtmosphereAndDiscovery(dt);

    // 6. Update HUD
    this.updateHud();
  }

  private updateAtmosphereAndDiscovery(dt: number): void {
    const px = this.player.position.x;
    const pz = this.player.position.z;

    revealFogAround(this.fogGrid, px, pz, 34);

    // Smooth atmosphere blend
    const atmo = this.terrain.getBlendedAtmosphere(px, pz);
    const blend = Math.min(1, dt * 1.8);
    this.fog.color.lerp(atmo.fogColor, blend);
    this.fog.density += (atmo.fogDensity - this.fog.density) * blend;
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.fog.color);
    }
    this.ambientLight.color.lerp(atmo.ambientColor, blend);

    // Biome tracking
    const biome = this.terrain.getBiome(px, pz);
    if (biome !== this.currentBiome) {
      this.currentBiome = biome;
      const meta = BIOMES[biome];
      if (!this.discoveredBiomes.has(biome)) {
        this.discoveredBiomes.add(biome);
        this.player.grantXp(60);
        this.hud.showRegionBanner(meta.name, `${meta.subtitle} — Discovered (+60 XP)`);
      } else if (this.lastRegionBannerBiome !== biome) {
        this.hud.showRegionBanner(meta.name, meta.subtitle);
      }
      this.lastRegionBannerBiome = biome;
    }

    // Landmark discovery
    for (const lm of LANDMARKS) {
      if (this.discoveredLandmarks.has(lm.id)) continue;
      const dx = px - lm.x;
      const dz = pz - lm.z;
      if (dx * dx + dz * dz <= lm.radius * lm.radius) {
        this.discoveredLandmarks.add(lm.id);
        this.player.grantXp(45);
        this.hud.showToast(`Discovered ${lm.name} (+45 XP)`, '#d4a957');
      }
    }

    const activeBoss = this.enemies.getActiveBossHud(this.player.position);
    this.audio.updateAmbient(this.currentBiome, activeBoss !== null, dt);
  }

  private projectToScreen(worldPos: THREE.Vector3): { x: number; y: number } | null {
    this.tmpProj.copy(worldPos).project(this.camera);
    if (this.tmpProj.z < -1 || this.tmpProj.z > 1) return null;
    const x = (this.tmpProj.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-this.tmpProj.y * 0.5 + 0.5) * window.innerHeight;
    return { x, y };
  }

  private updateHud(): void {
    const activeBoss = this.enemies.getActiveBossHud(this.player.position);
    const nearbyEnemies = this.enemies.getNearbyEnemyBars(this.player.position, 22);

    const enemyBarsScreen: Array<{
      x: number;
      y: number;
      hp: number;
      maxHp: number;
      name: string;
      staggered: boolean;
    }> = [];

    for (const e of nearbyEnemies) {
      if (e.isBoss) continue;
      const screen = this.projectToScreen(e.position);
      if (screen) {
        enemyBarsScreen.push({
          x: screen.x,
          y: screen.y,
          hp: e.hp,
          maxHp: e.maxHp,
          name: e.name,
          staggered: e.staggered,
        });
      }
    }

    let lockedTargetScreen: { x: number; y: number; name: string } | null = null;
    if (this.player.lockedTarget) {
      const lockWorld = this.player.lockedTarget.position.clone();
      lockWorld.y += (this.player.lockedTarget.heightOffset ?? 1.4) * 0.6;
      const scr = this.projectToScreen(lockWorld);
      if (scr) {
        lockedTargetScreen = { x: scr.x, y: scr.y, name: '' };
      }
    }

    this.hud.update({
      player: this.player.state,
      biome: this.currentBiome,
      playerYaw: this.player.cameraYaw,
      playerPos: { x: this.player.position.x, z: this.player.position.z },
      shrines: this.world.shrines.map((s) => ({
        ...s,
        kindled: this.kindledShrines.has(s.id),
      })),
      elderSeals: this.world.elderSeals.map((s) => ({
        ...s,
        broken: this.brokenSeals.has(s.id),
      })),
      activeInteractable: this.findClosestInteractable(),
      activeBoss,
      nearbyEnemies,
      lockedTargetScreen,
      enemyBarsScreen,
      sealsBrokenCount: this.brokenSeals.size,
      totalSealsCount: ELDER_SEALS.length,
      fps: this.currentFps,
    });
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.player.dispose();
    this.ps1Renderer.dispose();
  }
}
