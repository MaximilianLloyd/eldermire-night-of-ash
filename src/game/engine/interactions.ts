import * as THREE from 'three';
import {
  BIOMES,
  ELDER_SEALS,
  PLAYER_CONSTANTS,
  RARITY_COLORS,
} from '../config';
import {
  CONSUMABLE_CATALOG,
  LORE_ENTRIES,
  getItemIconSvg,
  getRelicById,
} from '../items';
import {
  NPC_DEFINITIONS,
  hasClaimedGift,
  reinforceWeaponInPlace,
  type NpcId,
} from '../npcs/npcData';
import type { NpcModalContext } from '../npcs/npcModal';
import type { InteractablePoint, RelicDef, WeaponDef } from '../types';
import { getWeaponById, getWeaponIconSvg, rollEnemyWeaponDrop } from '../weapons';
import {
  CHEST_CONSUMABLE_MAP,
  CHEST_RELIC_MAP,
  type EngineContext,
} from './types';

export {
  applyBoonModifiersToPlayer,
  applySaveDataToEngine,
  buildSavePayload,
  formatSaveSummary,
  getInventoryBoonEntries,
  openPendingBoonDraft,
  queueLevelUpBoon,
  resetAllState,
  selectBoon,
  syncBoonBadges,
} from './progressionAndSave';

function weaponKey(w: WeaponDef): string {
  return w.instanceId ?? w.id;
}

export function buildNpcModalContext(ctx: EngineContext): NpcModalContext {
  return {
    player: ctx.player.state,
    brokenSealsCount: ctx.brokenSeals.size,
    totalSealsCount: ELDER_SEALS.length,
    defeatedBosses: Array.from(ctx.defeatedBosses),
    claimedGifts: ctx.claimedNpcGifts,
  };
}

export function findClosestWorldInteractable(
  ctx: EngineContext
): InteractablePoint | null {
  const px = ctx.player.position.x;
  const pz = ctx.player.position.z;
  let best: InteractablePoint | null = null;
  let bestDistSq = Infinity;

  for (const item of ctx.world.interactables) {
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

export function findClosestInteractable(
  ctx: EngineContext
): InteractablePoint | null {
  const npc = ctx.npcs.findNearestNpc(ctx.player.position);
  if (npc) {
    return {
      id: `npc_${npc.id}`,
      type: 'shrine',
      label: npc.def.name,
      sublabel: npc.def.hasForge ? 'Speak & Forge Weapons' : npc.def.title,
      position: npc.position,
      radius: npc.interactRadius,
      used: false,
      biome: npc.def.biome,
      payloadId: npc.id,
    };
  }
  return findClosestWorldInteractable(ctx);
}

export function tryInteract(ctx: EngineContext): void {
  const npc = ctx.npcs.findNearestNpc(ctx.player.position);
  if (npc) {
    ctx.audio.playNpcWhisper(npc.position);
    ctx.player.triggerActionAnim('interact', 0.45);
    ctx.exitPointerLock();
    ctx.npcModal.open(npc, buildNpcModalContext(ctx));
    return;
  }

  const target = findClosestWorldInteractable(ctx);
  if (!target) return;

  switch (target.type) {
    case 'shrine': {
      const shrineId = target.payloadId ?? target.id;
      const firstKindle = !ctx.kindledShrines.has(shrineId);
      ctx.kindledShrines.add(shrineId);
      ctx.activeShrineId = shrineId;
      ctx.world.markShrineKindled(shrineId);
      ctx.audio.setWorldEmitterActive(`emitter_${shrineId}`, true);
      ctx.player.triggerActionAnim('interact', 0.65);
      ctx.player.restAtShrine();
      ctx.boonState.deathlessChargesUsed = 0;
      ctx.spells.resetForRespawn();
      ctx.enemies.respawnRegularEnemies();
      ctx.audio.playShrineKindle(target.position);
      ctx.vfx.spawnShockwave(target.position, 5.2, 0xffaa44);
      ctx.locoVfx.spawnActionBurst(target.position, 'shrine');

      if (firstKindle) {
        ctx.player.grantXp(100);
        ctx.hud.showRegionBanner(
          'SANCTUARY KINDLED',
          `${target.label} — Fast Travel Unlocked (+100 XP)`
        );
      } else {
        ctx.hud.showToast(
          `Rested at ${target.label} — Vials & Vitality Restored`,
          '#ffbe66'
        );
      }
      ctx.saveProgress(true);
      break;
    }

    case 'elder_seal': {
      const sealId = target.payloadId ?? target.id;
      if (ctx.brokenSeals.has(sealId)) return;
      ctx.brokenSeals.add(sealId);
      ctx.world.markSealBroken(sealId);
      ctx.audio.setWorldEmitterActive(`emitter_${sealId}`, false);
      ctx.player.triggerActionAnim('interact', 0.6);
      ctx.enemies.setBrokenSealsCount(ctx.brokenSeals.size);
      ctx.weather.setBrokenSealsCount(ctx.brokenSeals.size);
      ctx.physics.onSealShattered(target.position);
      ctx.audio.playSealBreak(target.position);
      ctx.vfx.spawnShockwave(target.position, 8.5, 0xf24270);
      ctx.player.addCameraShake(0.45);
      ctx.player.grantXp(260);

      const newlyUnlocked = ctx.spells.syncUnlocks(
        ctx.player.state.level,
        ctx.brokenSeals.size,
        ctx.defeatedBosses.size
      );
      if (newlyUnlocked.includes('blood_moon_judgment')) {
        ctx.hud.showToast('Unlocked Cursed Rite: Blood Moon Judgment!', '#d9265a');
      }

      const rem = Math.max(0, ELDER_SEALS.length - ctx.brokenSeals.size);
      const sub =
        rem === 0
          ? 'The Ashen Sovereign stands exposed atop the Obsidian Citadel!'
          : `${rem} Elder Seal${rem === 1 ? '' : 's'} remain to shatter the Sovereign's ward (+260 XP)`;
      ctx.hud.showRegionBanner('ELDER SEAL SHATTERED', sub);
      ctx.saveProgress(true);
      break;
    }

    case 'world_weapon': {
      if (target.used) return;
      const weapon = getWeaponById(target.payloadId ?? 'woodsmans_hatchet');
      ctx.collectedWorldWeapons.add(target.id);
      ctx.world.markWorldWeaponCollected(target.id);
      ctx.player.triggerActionAnim('interact', 0.5);
      claimWeapon(ctx, weapon);
      ctx.player.grantXp(55);
      ctx.saveProgress(false);
      break;
    }

    case 'chest': {
      if (target.used) return;
      ctx.openedChests.add(target.id);
      ctx.world.markChestOpened(target.id);
      ctx.player.triggerActionAnim('interact', 0.55);
      ctx.audio.playChestOpen(target.position);
      ctx.vfx.spawnHitSparks(
        target.position.clone().add(new THREE.Vector3(0, 0.8, 0)),
        0xffc864,
        18
      );
      openChestReward(ctx, target);
      ctx.player.grantXp(50);
      ctx.saveProgress(false);
      break;
    }

    case 'monolith': {
      const loreId = target.payloadId ?? 'lore_01';
      const entry = LORE_ENTRIES[loreId];
      if (!entry) return;
      if (!ctx.readMonoliths.has(loreId)) {
        ctx.readMonoliths.add(loreId);
        ctx.player.grantXp(40);
        ctx.hud.showToast(`Lore Recorded: ${entry.title} (+40 XP)`, '#7ce8ff');
      }
      ctx.player.triggerActionAnim('interact', 0.5);
      ctx.audio.playMonolithHum(target.position);
      ctx.exitPointerLock();
      ctx.hud.showLoreModal(entry.title, entry.inscription, () => {
        ctx.audio.playUiClick();
        ctx.requestPointerLock();
      });
      break;
    }

    case 'loot_drop': {
      if (target.used) return;
      target.used = true;
      if (target.mesh) ctx.vfx.removeLootDropMesh(target.mesh);
      const idx = ctx.world.interactables.indexOf(target);
      if (idx !== -1) ctx.world.interactables.splice(idx, 1);

      if (target.droppedWeapon) {
        claimWeapon(ctx, target.droppedWeapon);
      } else if (target.droppedRelic) {
        claimRelic(ctx, target.droppedRelic);
      } else if (target.droppedConsumableId) {
        const count = target.droppedConsumableCount ?? 1;
        ctx.player.addConsumable(target.droppedConsumableId, count);
        const def = CONSUMABLE_CATALOG[target.droppedConsumableId];
        ctx.audio.playPickup(def?.rarity ?? 'common');
        ctx.hud.showToast(
          `Looted ${def?.name ?? target.droppedConsumableId} x${count}`,
          RARITY_COLORS[def?.rarity ?? 'common'],
          def ? getItemIconSvg(def.iconKey, def.accentColor) : undefined
        );
      }
      break;
    }
  }
}

export function handleNpcUpgradeWeapon(
  ctx: EngineContext,
  instanceId: string,
  xpCost: number
): boolean {
  const p = ctx.player.state;
  if (p.xp < xpCost) return false;

  const matches: WeaponDef[] = [];
  if (weaponKey(p.primaryWeapon) === instanceId) matches.push(p.primaryWeapon);
  if (p.secondaryWeapon && weaponKey(p.secondaryWeapon) === instanceId) {
    matches.push(p.secondaryWeapon);
  }
  for (const w of p.weaponsInventory) {
    if (weaponKey(w) === instanceId && !matches.includes(w)) matches.push(w);
  }
  if (matches.length === 0) return false;

  p.xp = Math.max(0, p.xp - xpCost);
  const primary = matches[0]!;
  reinforceWeaponInPlace(primary);
  for (let i = 1; i < matches.length; i++) {
    const dup = matches[i]!;
    dup.name = primary.name;
    dup.stats = { ...primary.stats };
    dup.salvageXp = primary.salvageXp;
  }

  ctx.player.setVisualEquipment();
  const malakorPos = ctx.npcs.getNpcById('malakor')?.position ?? ctx.player.position;
  ctx.audio.playForgeAnvil(malakorPos);
  ctx.npcs.triggerForgeSparks();
  ctx.vfx.spawnHitSparks(
    malakorPos.clone().add(new THREE.Vector3(0, 1.1, 0)),
    0xff9238,
    18
  );
  ctx.saveProgress(false);
  ctx.npcModal.refresh(buildNpcModalContext(ctx));
  return true;
}

export function handleNpcBuyConsumable(
  ctx: EngineContext,
  consumableId: string,
  xpCost: number
): boolean {
  const def = CONSUMABLE_CATALOG[consumableId];
  if (!def || ctx.player.state.xp < xpCost) return false;
  if (ctx.player.getConsumableCount(consumableId) >= def.maxStack) return false;

  ctx.player.state.xp = Math.max(0, ctx.player.state.xp - xpCost);
  ctx.player.addConsumable(consumableId, 1);
  ctx.audio.playPickup('uncommon');
  ctx.saveProgress(false);
  ctx.npcModal.refresh(buildNpcModalContext(ctx));
  return true;
}

export function handleNpcClaimGift(ctx: EngineContext, npcId: NpcId): boolean {
  const gift = NPC_DEFINITIONS[npcId]?.gift;
  if (!gift || hasClaimedGift(ctx.claimedNpcGifts, npcId)) return false;

  ctx.claimedNpcGifts.add(npcId);
  ctx.claimedNpcGifts.add(gift.id);
  if (gift.consumableId) {
    ctx.player.addConsumable(gift.consumableId, gift.consumableCount ?? 1);
  }
  if (gift.restoreVitals) {
    ctx.player.restAtShrine();
    ctx.boonState.deathlessChargesUsed = 0;
  }
  if (gift.xpReward && gift.xpReward > 0) {
    ctx.player.grantXp(gift.xpReward);
  }
  ctx.audio.playPickup('rare');
  ctx.saveProgress(false);
  ctx.npcModal.refresh(buildNpcModalContext(ctx));
  return true;
}

function openChestReward(ctx: EngineContext, chest: InteractablePoint): void {
  if (chest.droppedWeapon) {
    claimWeapon(ctx, chest.droppedWeapon);
    return;
  }
  if (chest.droppedRelic) {
    claimRelic(ctx, chest.droppedRelic);
    ctx.player.addConsumable('cracked_soul_vessel', 1);
    return;
  }
  if (chest.droppedConsumableId) {
    const id =
      CHEST_CONSUMABLE_MAP[chest.droppedConsumableId] ?? chest.droppedConsumableId;
    const count = chest.droppedConsumableCount ?? 2;
    ctx.player.addConsumable(id, count);
    const def = CONSUMABLE_CATALOG[id];
    ctx.hud.showToast(
      `Found ${def?.name ?? id} x${count}`,
      RARITY_COLORS[def?.rarity ?? 'uncommon'],
      def ? getItemIconSvg(def.iconKey, def.accentColor) : undefined
    );
    const danger = BIOMES[chest.biome]?.dangerTier ?? 1;
    if (danger >= 2 && ctx.lootRng.chance(0.55)) {
      claimWeapon(ctx, rollEnemyWeaponDrop(danger, ctx.lootRng));
    }
    return;
  }

  const payload = chest.payloadId ?? '';
  const danger = BIOMES[chest.biome]?.dangerTier ?? 1;

  if (payload.startsWith('consumable:')) {
    const parts = payload.split(':');
    const id = CHEST_CONSUMABLE_MAP[parts[1] ?? 'crimson_draught'] ?? 'crimson_draught';
    const count = Math.max(1, parseInt(parts[2] ?? '2', 10) || 2);
    ctx.player.addConsumable(id, count);
    const def = CONSUMABLE_CATALOG[id];
    ctx.hud.showToast(
      `Found ${def?.name ?? id} x${count}`,
      RARITY_COLORS[def?.rarity ?? 'uncommon'],
      def ? getItemIconSvg(def.iconKey, def.accentColor) : undefined
    );
    if (danger >= 2 && ctx.lootRng.chance(0.55)) {
      claimWeapon(ctx, rollEnemyWeaponDrop(danger, ctx.lootRng));
    }
    return;
  }

  if (payload.startsWith('relic_') || CHEST_RELIC_MAP[payload]) {
    claimRelic(ctx, getRelicById(CHEST_RELIC_MAP[payload] ?? payload));
    ctx.player.addConsumable('cracked_soul_vessel', 1);
    return;
  }

  claimWeapon(ctx, rollEnemyWeaponDrop(danger, ctx.lootRng, chest.rarity));
}

export function claimWeapon(ctx: EngineContext, weapon: WeaponDef): void {
  ctx.player.addWeapon(weapon);
  ctx.audio.playPickup(weapon.rarity);
  if (!ctx.player.state.secondaryWeapon && weapon.instanceId) {
    ctx.player.equipWeapon(weapon.instanceId, 1);
  }
  ctx.hud.showToast(
    `Acquired ${weapon.name} (${weapon.weaponClass.toUpperCase()})`,
    RARITY_COLORS[weapon.rarity],
    getWeaponIconSvg(weapon)
  );
}

export function claimRelic(ctx: EngineContext, relic: RelicDef): void {
  ctx.player.addRelic(relic);
  ctx.audio.playPickup(relic.rarity);
  if (!ctx.player.state.relics[0] && relic.instanceId) {
    ctx.player.equipRelic(relic.instanceId, 0);
  } else if (!ctx.player.state.relics[1] && relic.instanceId) {
    ctx.player.equipRelic(relic.instanceId, 1);
  }
  ctx.hud.showToast(
    `Relic Found: ${relic.name}`,
    RARITY_COLORS[relic.rarity],
    getItemIconSvg(relic.iconKey, relic.accentColor)
  );
}

export function spawnLootDrop(
  ctx: EngineContext,
  pos: THREE.Vector3,
  opts: {
    weapon?: WeaponDef;
    relic?: RelicDef;
    consumable?: { id: string; count: number };
  }
): void {
  const dropPos = pos.clone();
  dropPos.y = ctx.terrain.getHeight(dropPos.x, dropPos.z);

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

  const mesh = ctx.vfx.spawnLootDropMesh(dropPos, rarity, opts.weapon);
  ctx.world.interactables.push({
    id: `loot_${ctx.lootDropSeq++}`,
    type: 'loot_drop',
    label,
    sublabel,
    position: dropPos,
    radius: 3.1,
    used: false,
    biome: ctx.terrain.getBiome(dropPos.x, dropPos.z),
    rarity,
    mesh,
    droppedWeapon: opts.weapon,
    droppedRelic: opts.relic,
    droppedConsumableId: opts.consumable?.id,
    droppedConsumableCount: opts.consumable?.count,
  });
}
