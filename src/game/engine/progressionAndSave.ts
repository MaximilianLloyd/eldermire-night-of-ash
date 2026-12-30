import { BIOMES, ELDER_SEALS, SHRINES } from '../config';
import {
  computeBoonModifiers,
  createInitialBoonState,
  getBoonDef,
  rollBoonChoices,
  type BoonDef,
} from '../progression/boonDefs';
import {
  createInitialFogGrid,
  decodeFogGrid,
  encodeFogGrid,
  revealFogAround,
} from '../save';
import type { SaveDataV1 } from '../types';
import type { InventoryBoonEntry } from '../../ui/inventoryModal';
import { syncWorldEmitterStates } from './emitters';
import type { EngineContext } from './types';

// ============================================================================
// CURSED BOON DRAFT PROGRESSION
// ============================================================================

export function applyBoonModifiersToPlayer(ctx: EngineContext): void {
  ctx.boonMods = computeBoonModifiers(ctx.boonState.owned);
  ctx.player.setBoonModifiers(ctx.boonMods);
}

export function syncBoonBadges(ctx: EngineContext): void {
  ctx.hud.setPendingBoons(ctx.boonState.pendingDrafts);
  ctx.boonDraftModal.setPendingDrafts(ctx.boonState.pendingDrafts);
}

export function queueLevelUpBoon(ctx: EngineContext): void {
  ctx.boonState.pendingDrafts += 1;
  syncBoonBadges(ctx);
  if (ctx.mode === 'playing' && !ctx.isAnyUiBlocking()) {
    openPendingBoonDraft(ctx);
  }
}

export function openPendingBoonDraft(
  ctx: EngineContext,
  forceForTest = false
): boolean {
  if (ctx.boonDraftModal.isOpen()) return true;
  if (ctx.boonState.pendingDrafts <= 0) {
    if (!forceForTest) return false;
    ctx.boonState.pendingDrafts = 1;
  }

  let choices: BoonDef[] = [];
  if (ctx.boonState.activeChoices && ctx.boonState.activeChoices.length > 0) {
    choices = ctx.boonState.activeChoices
      .map((id) => getBoonDef(id))
      .filter((b): b is BoonDef => Boolean(b));
  }
  if (choices.length === 0) {
    choices = rollBoonChoices(ctx.boonState.owned, 3);
    ctx.boonState.activeChoices = choices.map((c) => c.id);
  }
  if (choices.length === 0) {
    ctx.boonState.pendingDrafts = 0;
    syncBoonBadges(ctx);
    return false;
  }

  ctx.exitPointerLock();
  ctx.audio.playUiOpen();
  ctx.boonDraftModal.open(
    choices,
    ctx.boonState.owned,
    ctx.player.state.level,
    ctx.boonState.pendingDrafts
  );
  return true;
}

export function selectBoon(ctx: EngineContext, boonId: string): void {
  const def = getBoonDef(boonId);
  if (!def) return;
  ctx.boonState.owned[boonId] = Math.min(
    def.maxRank,
    (ctx.boonState.owned[boonId] ?? 0) + 1
  );
  ctx.boonState.pendingDrafts = Math.max(0, ctx.boonState.pendingDrafts - 1);
  ctx.boonState.activeChoices = null;
  ctx.boonState.totalDraftsClaimed += 1;

  applyBoonModifiersToPlayer(ctx);
  syncBoonBadges(ctx);
  ctx.audio.playPickup(def.rarity === 'cursed' ? 'legendary' : 'rare');
  ctx.vfx.spawnShockwave(ctx.player.position, 4.4, 0xd4a957);
  ctx.hud.showToast(
    `Bound Boon: ${def.name} (Rank ${ctx.boonState.owned[boonId]})`,
    def.accentColor
  );
  ctx.saveProgress(false);

  if (ctx.boonState.pendingDrafts > 0) {
    openPendingBoonDraft(ctx);
  } else {
    ctx.requestPointerLock();
  }
}

export function getInventoryBoonEntries(
  ctx: EngineContext
): InventoryBoonEntry[] {
  const entries: InventoryBoonEntry[] = [];
  for (const [id, rank] of Object.entries(ctx.boonState.owned)) {
    if (rank <= 0) continue;
    const def = getBoonDef(id);
    if (!def) continue;
    entries.push({ name: def.name, rank, summary: def.statSummary });
  }
  return entries;
}

// ============================================================================
// SAVE / LOAD / FRESH RESET HELPERS
// ============================================================================

export function buildSavePayload(ctx: EngineContext): SaveDataV1 {
  const p = ctx.player.state;
  return {
    version: 1,
    savedAt: Date.now(),
    playerPos: {
      x: ctx.player.position.x,
      y: ctx.player.position.y,
      z: ctx.player.position.z,
      yaw: ctx.player.facingYaw,
    },
    activeShrineId: ctx.activeShrineId,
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
    kindledShrines: Array.from(ctx.kindledShrines),
    openedChests: Array.from(ctx.openedChests),
    collectedWorldWeapons: Array.from(ctx.collectedWorldWeapons),
    brokenSeals: Array.from(ctx.brokenSeals),
    defeatedBosses: Array.from(ctx.defeatedBosses),
    readMonoliths: Array.from(ctx.readMonoliths),
    discoveredBiomes: Array.from(ctx.discoveredBiomes),
    discoveredLandmarks: Array.from(ctx.discoveredLandmarks),
    exploredFogCells: encodeFogGrid(ctx.fogGrid),
    stats: { ...ctx.stats },
    settings: { ...ctx.settings },
    claimedNpcGifts: Array.from(ctx.claimedNpcGifts),
    ownedBoons: { ...ctx.boonState.owned },
    pendingBoonDrafts: ctx.boonState.pendingDrafts,
    defeatedHorrors: Array.from(ctx.defeatedHorrors),
    bestiaryKills: { ...ctx.bestiaryKills },
    encounteredBestiary: Array.from(ctx.encounteredBestiary),
  };
}

export function formatSaveSummary(save: SaveDataV1 | null): string | undefined {
  if (!save) return undefined;
  const shrine = SHRINES.find((s) => s.id === save.activeShrineId);
  const place = shrine
    ? BIOMES[shrine.biome]?.name ?? shrine.name
    : 'The Lantern Clearing';
  const mins = Math.max(1, Math.round((save.stats?.playTimeSec ?? 0) / 60));
  return `Lv.${save.level} · ${place} · ${save.brokenSeals.length}/${ELDER_SEALS.length} Seals · ${mins}m`;
}

export function resetAllState(ctx: EngineContext): void {
  ctx.activeShrineId = 'shrine_clearing';
  ctx.kindledShrines.clear();
  ctx.kindledShrines.add('shrine_clearing');
  ctx.openedChests.clear();
  ctx.collectedWorldWeapons.clear();
  ctx.brokenSeals.clear();
  ctx.defeatedBosses.clear();
  ctx.defeatedHorrors.clear();
  ctx.readMonoliths.clear();
  ctx.discoveredBiomes.clear();
  ctx.discoveredBiomes.add('lantern_clearing');
  ctx.discoveredLandmarks.clear();
  ctx.discoveredLandmarks.add('lm_lantern_clearing');
  ctx.claimedNpcGifts.clear();
  ctx.bestiaryKills = {};
  ctx.encounteredBestiary.clear();
  ctx.boonState = createInitialBoonState();
  ctx.boonMods = computeBoonModifiers({});
  ctx.activeShockwaves.length = 0;
  ctx.combo.count = 0;
  ctx.combo.timer = 0;
  ctx.lockedTargetName = '';
  ctx.stats = { enemiesSlain: 0, parriesLanded: 0, deaths: 0, playTimeSec: 0 };
  ctx.victoryShown = false;

  ctx.world.resetAllInteractables((m) => ctx.vfx.removeLootDropMesh(m));
  ctx.fogGrid = createInitialFogGrid();
  const startShrine = SHRINES[0]!;
  ctx.player.resetToNewGame();
  ctx.player.setBoonModifiers(null);
  ctx.player.teleportTo(startShrine.x, startShrine.z + 6, 0);
  ctx.player.restAtShrine();
  revealFogAround(ctx.fogGrid, startShrine.x, startShrine.z, 40);
  ctx.currentBiome = 'lantern_clearing';

  ctx.enemies.spawnWorldEnemies(new Set());
  ctx.enemies.setBrokenSealsCount(0);
  ctx.horrors.spawnHorrors(new Set());
  ctx.weather.setBrokenSealsCount(0);
  ctx.weather.setWeather('moonlit_mist');
  ctx.spells.resetForRespawn();
  ctx.nightEvents.reset();
  ctx.vfx.clearProjectiles();
  ctx.physics.clearDebris();
  ctx.physics.teleportPlayer(
    ctx.player.position.x,
    ctx.player.position.y,
    ctx.player.position.z
  );
  syncWorldEmitterStates(ctx.audio, ctx.kindledShrines, ctx.brokenSeals);
  syncBoonBadges(ctx);
  ctx.saveProgress(false);
}

export function applySaveDataToEngine(ctx: EngineContext, save: SaveDataV1): void {
  ctx.applySettings(save.settings);
  ctx.world.resetAllInteractables((m) => ctx.vfx.removeLootDropMesh(m));
  ctx.activeShrineId = save.activeShrineId || 'shrine_clearing';

  ctx.boonState = createInitialBoonState();
  ctx.boonState.owned = { ...(save.ownedBoons ?? {}) };
  ctx.boonState.pendingDrafts = Math.max(0, save.pendingBoonDrafts ?? 0);
  applyBoonModifiersToPlayer(ctx);
  ctx.player.applyLoadedState(save);
  syncBoonBadges(ctx);

  ctx.kindledShrines.clear();
  ctx.kindledShrines.add('shrine_clearing');
  for (const id of save.kindledShrines) {
    ctx.kindledShrines.add(id);
    ctx.world.markShrineKindled(id);
  }
  ctx.openedChests.clear();
  for (const id of save.openedChests) {
    ctx.openedChests.add(id);
    ctx.world.markChestOpened(id);
  }
  ctx.collectedWorldWeapons.clear();
  for (const id of save.collectedWorldWeapons) {
    ctx.collectedWorldWeapons.add(id);
    ctx.world.markWorldWeaponCollected(id);
  }
  ctx.brokenSeals.clear();
  for (const id of save.brokenSeals) {
    ctx.brokenSeals.add(id);
    ctx.world.markSealBroken(id);
  }

  ctx.defeatedBosses.clear();
  for (const id of save.defeatedBosses) ctx.defeatedBosses.add(id);
  ctx.defeatedHorrors.clear();
  for (const id of save.defeatedHorrors ?? []) ctx.defeatedHorrors.add(id);
  ctx.readMonoliths.clear();
  for (const id of save.readMonoliths) ctx.readMonoliths.add(id);
  ctx.discoveredBiomes.clear();
  for (const b of save.discoveredBiomes) ctx.discoveredBiomes.add(b);
  ctx.discoveredLandmarks.clear();
  for (const lm of save.discoveredLandmarks) ctx.discoveredLandmarks.add(lm);
  ctx.claimedNpcGifts.clear();
  for (const g of save.claimedNpcGifts ?? []) ctx.claimedNpcGifts.add(g);

  ctx.bestiaryKills = { ...(save.bestiaryKills ?? {}) };
  ctx.encounteredBestiary.clear();
  for (const id of save.encounteredBestiary ?? []) ctx.encounteredBestiary.add(id);
  for (const id of ctx.defeatedBosses) ctx.encounteredBestiary.add(id);
  for (const id of ctx.defeatedHorrors) ctx.encounteredBestiary.add(id);

  ctx.fogGrid = decodeFogGrid(save.exploredFogCells);
  ctx.stats = { ...save.stats };
  ctx.victoryShown = ctx.defeatedBosses.has('boss_ashen_sovereign');
  ctx.currentBiome = ctx.terrain.getBiome(ctx.player.position.x, ctx.player.position.z);
  ctx.activeShockwaves.length = 0;
  ctx.combo.count = 0;
  ctx.combo.timer = 0;

  ctx.enemies.spawnWorldEnemies(ctx.defeatedBosses);
  ctx.enemies.setBrokenSealsCount(ctx.brokenSeals.size);
  ctx.horrors.spawnHorrors(ctx.defeatedHorrors);
  ctx.weather.setBrokenSealsCount(ctx.brokenSeals.size);
  ctx.spells.syncUnlocks(
    ctx.player.state.level,
    ctx.brokenSeals.size,
    ctx.defeatedBosses.size
  );
  ctx.nightEvents.reset();
  ctx.vfx.clearProjectiles();
  ctx.physics.clearDebris();
  ctx.physics.teleportPlayer(
    ctx.player.position.x,
    ctx.player.position.y,
    ctx.player.position.z
  );
  syncWorldEmitterStates(ctx.audio, ctx.kindledShrines, ctx.brokenSeals);
}

export function fastTravelToShrineImpl(ctx: EngineContext, shrineId: string): void {
  if (!ctx.kindledShrines.has(shrineId)) return;
  const shrine = SHRINES.find((s) => s.id === shrineId);
  if (!shrine) return;
  ctx.mapModal.close();
  ctx.activeShrineId = shrine.id;
  ctx.player.teleportTo(shrine.x, shrine.z + 3.8, 0);
  ctx.physics.teleportPlayer(
    ctx.player.position.x,
    ctx.player.position.y,
    ctx.player.position.z
  );
  ctx.player.restAtShrine();
  ctx.boonState.deathlessChargesUsed = 0;
  ctx.spells.resetForRespawn();
  ctx.vfx.clearProjectiles();
  ctx.audio.playShrineKindle();
  ctx.vfx.spawnShockwave(ctx.player.position, 4.5, 0xffaa44);
  ctx.hud.showRegionBanner(shrine.name, 'Sanctuary Vigil Restored');
  ctx.saveProgress(false);
  ctx.requestPointerLock();
}

export function respawnAtActiveShrineImpl(ctx: EngineContext, fromDeath = true): void {
  const shrine = SHRINES.find((s) => s.id === ctx.activeShrineId) ?? SHRINES[0]!;
  ctx.player.teleportTo(shrine.x, shrine.z + 4.0, 0);
  ctx.physics.teleportPlayer(
    ctx.player.position.x,
    ctx.player.position.y,
    ctx.player.position.z
  );
  ctx.player.restAtShrine();
  ctx.boonState.deathlessChargesUsed = 0;
  ctx.spells.resetForRespawn();
  ctx.player.setLockedTarget(null);
  ctx.lockedTargetName = '';
  ctx.activeShockwaves.length = 0;
  ctx.combo.count = 0;
  ctx.combo.timer = 0;
  ctx.enemies.respawnRegularEnemies();
  ctx.vfx.clearProjectiles();
  if (fromDeath) {
    ctx.audio.playShrineKindle();
    ctx.hud.showRegionBanner(shrine.name, 'The Ancient Curse Denies You Rest');
  }
  ctx.saveProgress(false);
  ctx.requestPointerLock();
}
