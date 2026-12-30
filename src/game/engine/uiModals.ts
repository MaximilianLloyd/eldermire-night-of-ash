import * as THREE from 'three';
import { ELDER_SEALS, PLAYER_CONSTANTS } from '../config';
import { CONSUMABLE_CATALOG, getItemIconSvg } from '../items';
import { NpcModal } from '../npcs/npcModal';
import { getExplorationPercent, hasSaveData, loadSaveData } from '../save';
import { getSpellIconSvg } from '../spells/spellSystem';
import type { PlayerAttributes } from '../types';
import { BestiaryModal } from '../../ui/bestiaryModal';
import { BoonDraftModal } from '../../ui/boonDraftModal';
import { CombatJuiceHud } from '../../ui/combatJuiceHud';
import { HudController } from '../../ui/hud';
import {
  InventoryModal,
  type InventoryRenderState,
} from '../../ui/inventoryModal';
import { MapModal } from '../../ui/mapModal';
import { TitleScreen } from '../../ui/titleScreen';
import {
  findClosestInteractable,
  formatSaveSummary,
  getInventoryBoonEntries,
  handleNpcBuyConsumable,
  handleNpcClaimGift,
  handleNpcUpgradeWeapon,
  openPendingBoonDraft,
  selectBoon,
} from './interactions';
import { getComboXpMultiplier, type EngineContext } from './types';

export interface EngineUiBundle {
  hud: HudController;
  combatJuiceHud: CombatJuiceHud;
  inventoryModal: InventoryModal;
  mapModal: MapModal;
  npcModal: NpcModal;
  bestiaryModal: BestiaryModal;
  boonDraftModal: BoonDraftModal;
  titleScreen: TitleScreen;
}

const tmpProj = new THREE.Vector3();
const tmpFwd = new THREE.Vector3();

export function createEngineUiModals(
  ctx: EngineContext,
  uiRoot: HTMLElement
): EngineUiBundle {
  const hud = new HudController(uiRoot);
  hud.setVisible(false);

  const combatJuiceHud = new CombatJuiceHud(uiRoot);
  combatJuiceHud.setVisible(false);

  const inventoryModal = new InventoryModal(uiRoot, {
    onEquipWeapon: (id, slot) => {
      ctx.audio.playUiEquip();
      ctx.player.equipWeapon(id, slot);
      ctx.refreshInventory();
    },
    onSalvageWeapon: (id) => {
      const xp = ctx.player.salvageWeapon(id);
      if (xp > 0) {
        ctx.audio.playSoulAbsorb(ctx.player.position);
        ctx.hud.showToast(`Transmuted weapon for +${xp} Soul XP`, '#7ce8ff');
        ctx.refreshInventory();
      }
    },
    onEquipRelic: (id, slot) => {
      ctx.audio.playUiEquip();
      ctx.player.equipRelic(id, slot);
      ctx.refreshInventory();
    },
    onUnequipRelic: (slot) => {
      ctx.audio.playUiClick();
      ctx.player.unequipRelic(slot);
      ctx.refreshInventory();
    },
    onSalvageRelic: (id) => {
      const xp = ctx.player.salvageRelic(id);
      if (xp > 0) {
        ctx.audio.playPickup('rare');
        ctx.hud.showToast(`Transmuted relic for +${xp} Soul XP`, '#7ce8ff');
        ctx.refreshInventory();
      }
    },
    onSalvageCommonBatch: (weaponIds, relicIds) => {
      let totalXp = 0;
      for (const wid of weaponIds) totalXp += ctx.player.salvageWeapon(wid);
      for (const rid of relicIds) totalXp += ctx.player.salvageRelic(rid);
      if (totalXp > 0) {
        ctx.audio.playSoulAbsorb(ctx.player.position);
        ctx.hud.showToast(`Transmuted common spoils for +${totalXp} Soul XP`, '#7ce8ff');
        ctx.refreshInventory();
      }
    },
    onUseConsumable: (id) => {
      const res = ctx.player.useConsumable(id);
      if (res.used) {
        ctx.audio.playConsumable(res.effect ?? id);
        ctx.hud.showToast(res.message, '#6fd18b');
        ctx.refreshInventory();
      } else {
        ctx.hud.showToast(res.message, '#c86060');
      }
    },
    onAllocateAttribute: (attr: keyof PlayerAttributes) => {
      if (ctx.player.allocateAttribute(attr)) {
        ctx.audio.playPickup('uncommon');
        ctx.refreshInventory();
      }
    },
    onClose: () => {
      ctx.audio.playUiClick();
      ctx.inventoryModal.close();
      ctx.requestPointerLock();
    },
    onUiClick: () => ctx.audio.playUiClick(),
  });

  const mapModal = new MapModal(uiRoot, ctx.terrain, {
    onFastTravel: (shrineId) => ctx.fastTravelToShrine(shrineId),
    onClose: () => {
      ctx.audio.playUiClick();
      ctx.mapModal.close();
      ctx.requestPointerLock();
    },
  });

  const npcModal = new NpcModal(uiRoot, {
    onUpgradeWeapon: (id, cost) => handleNpcUpgradeWeapon(ctx, id, cost),
    onBuyConsumable: (cid, cost) => handleNpcBuyConsumable(ctx, cid, cost),
    onClaimGift: (npcId) => handleNpcClaimGift(ctx, npcId),
    onClose: () => {
      ctx.audio.playUiClick();
      ctx.requestPointerLock();
    },
    onUiClick: () => ctx.audio.playUiClick(),
  });

  const bestiaryModal = new BestiaryModal(uiRoot, () => {
    ctx.audio.playUiClick();
    ctx.requestPointerLock();
  });

  const boonDraftModal = new BoonDraftModal({
    onSelect: (boonId) => selectBoon(ctx, boonId),
    onClose: () => {
      ctx.audio.playUiClick();
      ctx.requestPointerLock();
    },
    onOpenPending: () => {
      if (ctx.mode === 'playing' && !ctx.isAnyUiBlocking()) {
        openPendingBoonDraft(ctx);
      }
    },
  });

  const titleScreen = new TitleScreen(uiRoot, {
    onContinue: () => ctx.startGame(true),
    onNewGame: () => ctx.startGame(false),
    onSettingsChange: (next) => ctx.applySettings(next),
  });

  return {
    hud,
    combatJuiceHud,
    inventoryModal,
    mapModal,
    npcModal,
    bestiaryModal,
    boonDraftModal,
    titleScreen,
  };
}

export function buildInventoryState(ctx: EngineContext): InventoryRenderState {
  const computed = ctx.player.getComputedStats();
  return {
    player: ctx.player.state,
    computedStats: {
      attackPower: computed.attackPower,
      critChance: computed.critChance,
      damageReduction: computed.damageReduction,
      maxHp: computed.maxHp,
      maxStamina: computed.maxStamina,
      staminaRegen: computed.staminaRegen,
      xpMult: computed.xpMult,
      hpOnKill: computed.hpOnKill,
      attackSpeedMult: computed.attackSpeedMult,
      elementDamage: computed.elementDamage,
    },
    boons: getInventoryBoonEntries(ctx),
    readMonoliths: Array.from(ctx.readMonoliths),
    discoveredLandmarks: Array.from(ctx.discoveredLandmarks),
    defeatedBosses: Array.from(ctx.defeatedBosses),
    brokenSealsCount: ctx.brokenSeals.size,
    totalSealsCount: ELDER_SEALS.length,
    stats: { ...ctx.stats },
  };
}

export function openInventoryModal(ctx: EngineContext): void {
  ctx.exitPointerLock();
  ctx.audio.playUiOpen();
  const initialTab = ctx.player.state.skillPoints > 0 ? 'character' : 'equipment';
  ctx.inventoryModal.open(buildInventoryState(ctx), initialTab);
}

export function openMapModal(ctx: EngineContext): void {
  ctx.exitPointerLock();
  ctx.audio.playUiOpen();
  ctx.mapModal.open({
    playerPos: { x: ctx.player.position.x, z: ctx.player.position.z },
    playerYaw: ctx.player.facingYaw,
    fogGrid: ctx.fogGrid,
    shrines: ctx.world.shrines.map((s) => ({
      ...s,
      kindled: ctx.kindledShrines.has(s.id),
    })),
    elderSeals: ctx.world.elderSeals.map((s) => ({
      ...s,
      broken: ctx.brokenSeals.has(s.id),
    })),
    discoveredLandmarks: Array.from(ctx.discoveredLandmarks),
    defeatedBosses: Array.from(ctx.defeatedBosses),
    explorationPercent: getExplorationPercent(ctx.fogGrid),
  });
}

export function openBestiaryModal(ctx: EngineContext): void {
  ctx.exitPointerLock();
  ctx.audio.playUiOpen();
  const trophies = [...ctx.defeatedBosses, ...ctx.defeatedHorrors];
  ctx.bestiaryModal.open(
    ctx.bestiaryKills,
    trophies,
    Array.from(ctx.encounteredBestiary)
  );
}

export function openPauseOverlay(ctx: EngineContext): void {
  ctx.paused = true;
  ctx.exitPointerLock();
  ctx.audio.playUiClick();
  ctx.hud.showPauseMenu(ctx.settings, {
    onResume: () => ctx.resumeFromPause(),
    onSettingsChange: (next) => ctx.applySettings(next),
    onManualSave: () => {
      ctx.audio.playPickup('common');
      ctx.saveProgress(true);
    },
    onRespawnAtShrine: () => {
      ctx.resumeFromPause();
      ctx.respawnAtActiveShrine(false);
      ctx.hud.showToast('Returned to Sanctuary Hearth', '#d4a957');
    },
    onReturnToTitle: () => {
      ctx.saveProgress(false);
      ctx.paused = false;
      ctx.hud.hidePauseMenu();
      ctx.hud.setVisible(false);
      ctx.combatJuiceHud.setVisible(false);
      ctx.mode = 'title';
      ctx.titleScreen.show(hasSaveData(), ctx.settings, formatSaveSummary(loadSaveData()));
    },
  });
}

export function quickUseConsumableItem(ctx: EngineContext, id: string): void {
  const res = ctx.player.useConsumable(id);
  if (res.used) {
    ctx.audio.playConsumable(res.effect ?? id);
    const burstKind =
      res.effect === 'heal'
        ? 'heal'
        : res.effect === 'stamina_regen'
          ? 'stamina'
          : res.effect === 'weapon_ember'
            ? 'ember'
            : res.effect === 'weapon_frost'
              ? 'frost'
              : 'soul';
    ctx.locoVfx.spawnActionBurst(ctx.player.position, burstKind);
    const def = CONSUMABLE_CATALOG[id];
    const icon = def ? getItemIconSvg(def.iconKey, def.accentColor) : undefined;
    ctx.hud.showToast(res.message, '#6fd18b', icon);
  } else {
    ctx.hud.showToast(res.message, '#a87d6f');
  }
}

export function togglePlayerLockOn(ctx: EngineContext): void {
  if (ctx.player.lockedTarget) {
    ctx.player.setLockedTarget(null);
    ctx.lockedTargetName = '';
    ctx.audio.playUiClick();
    return;
  }
  ctx.camera.getWorldDirection(tmpFwd);
  const target = ctx.enemies.findLockOnTarget(
    ctx.player.position,
    tmpFwd,
    PLAYER_CONSTANTS.lockOnRange
  );
  if (target) {
    ctx.lockedTargetName = target.name;
    ctx.player.setLockedTarget({
      id: target.id,
      position: target.position,
      heightOffset: target.heightOffset,
    });
    ctx.audio.playUiClick();
    return;
  }
  const horrors = ctx.horrors.getLockOnCandidates(
    ctx.player.position,
    PLAYER_CONSTANTS.lockOnRange
  );
  if (horrors.length > 0) {
    const h = horrors[0]!;
    ctx.lockedTargetName = h.name;
    ctx.player.setLockedTarget({
      id: h.id,
      position: h.position,
      heightOffset: h.heightOffset,
    });
    ctx.audio.playUiClick();
  }
}

function projectToScreen(
  camera: THREE.PerspectiveCamera,
  worldPos: THREE.Vector3
): { x: number; y: number } | null {
  tmpProj.copy(worldPos).project(camera);
  if (tmpProj.z < -1 || tmpProj.z > 1) return null;
  return {
    x: (tmpProj.x * 0.5 + 0.5) * window.innerWidth,
    y: (-tmpProj.y * 0.5 + 0.5) * window.innerHeight,
  };
}

export function updateHudAndJuice(ctx: EngineContext, currentFps: number): void {
  const activeBoss =
    ctx.enemies.getActiveBossHud(ctx.player.position) ??
    ctx.horrors.getActiveBossHud(ctx.player.position);
  const nearbyEnemies = ctx.enemies.getNearbyEnemyBars(ctx.player.position, 22);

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
    const scr = projectToScreen(ctx.camera, e.position);
    if (scr) {
      enemyBarsScreen.push({
        x: scr.x,
        y: scr.y,
        hp: e.hp,
        maxHp: e.maxHp,
        name: e.name,
        staggered: e.staggered,
      });
    }
  }

  let lockedTargetScreen: { x: number; y: number; name: string } | null = null;
  if (ctx.player.lockedTarget) {
    const lockWorld = ctx.player.lockedTarget.position.clone();
    lockWorld.y += (ctx.player.lockedTarget.heightOffset ?? 1.4) * 0.6;
    const scr = projectToScreen(ctx.camera, lockWorld);
    if (scr) {
      lockedTargetScreen = { x: scr.x, y: scr.y, name: ctx.lockedTargetName };
    }
  }

  ctx.hud.update({
    player: ctx.player.state,
    biome: ctx.currentBiome,
    playerYaw: ctx.player.cameraYaw,
    playerPos: { x: ctx.player.position.x, z: ctx.player.position.z },
    shrines: ctx.world.shrines.map((s) => ({
      ...s,
      kindled: ctx.kindledShrines.has(s.id),
    })),
    elderSeals: ctx.world.elderSeals.map((s) => ({
      ...s,
      broken: ctx.brokenSeals.has(s.id),
    })),
    activeInteractable: findClosestInteractable(ctx),
    activeBoss,
    nearbyEnemies,
    lockedTargetScreen,
    enemyBarsScreen,
    sealsBrokenCount: ctx.brokenSeals.size,
    totalSealsCount: ELDER_SEALS.length,
    fps: currentFps,
  });

  const activeSpell = ctx.spells.getActiveSpell();
  const comboMult = getComboXpMultiplier(ctx.combo.count);
  ctx.combatJuiceHud.update({
    essence: ctx.spells.essence,
    maxEssence: ctx.spells.maxEssence,
    activeSpellName: activeSpell.shortName,
    activeSpellCost: activeSpell.cost,
    activeSpellIconSvg: getSpellIconSvg(activeSpell.id),
    activeSpellColor: activeSpell.accentHex,
    cooldownRatio: ctx.spells.getCooldownRatio(activeSpell.id),
    weatherLabel: ctx.weather.getWeatherLabel(),
    comboCount: ctx.combo.count,
    comboTimerRatio: ctx.combo.maxTimer > 0 ? ctx.combo.timer / ctx.combo.maxTimer : 0,
    comboBonusPct: Math.round((comboMult - 1) * 100),
  });
}
