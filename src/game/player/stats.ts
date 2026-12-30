import { PLAYER_CONSTANTS, xpForLevel } from '../config';
import { CONSUMABLE_CATALOG, getStarterConsumables } from '../items';
import type {
  ActiveBuff,
  ConsumableDef,
  PlayerAttributes,
  PlayerCombatState,
  RelicDef,
  SaveDataV1,
  WeaponDef,
  WeaponElement,
} from '../types';
import { getStarterWeapon } from '../weapons';
import {
  BASE_ARMOR_DR,
  BASE_CRIT_MULT,
  BASE_POISE,
  STAMINA_DEBT_FLOOR,
  clamp,
  type ComputedPlayerStats,
  type PlayerBoonModifiers,
} from './types';

// =============================================================================
// STATS, BOON MODIFIERS, EQUIPMENT, INVENTORY & PROGRESSION OPERATIONS
// =============================================================================

export interface InstanceAllocator {
  nextId(prefix: string): string;
}

export function getConsumableDef(id: string): ConsumableDef | undefined {
  const catalog: unknown = CONSUMABLE_CATALOG;
  if (Array.isArray(catalog)) {
    return (catalog as ConsumableDef[]).find((c) => c.id === id);
  }
  if (catalog && typeof catalog === 'object') {
    return (catalog as Record<string, ConsumableDef | undefined>)[id];
  }
  return undefined;
}

export function ensureWeaponInstance(w: WeaponDef, alloc: InstanceAllocator): WeaponDef {
  if (w.instanceId && w.instanceId.length > 0) {
    return w;
  }
  const newId = alloc.nextId(w.id);
  w.instanceId = newId;
  return {
    ...w,
    stats: { ...w.stats },
    instanceId: newId,
  };
}

export function ensureRelicInstance(r: RelicDef, alloc: InstanceAllocator): RelicDef {
  if (r.instanceId && r.instanceId.length > 0) {
    return r;
  }
  const newId = alloc.nextId(r.id);
  r.instanceId = newId;
  return {
    ...r,
    modifiers: { ...r.modifiers },
    instanceId: newId,
  };
}

export function matchesWeapon(w: WeaponDef | null, id: string): boolean {
  if (!w) return false;
  return w.instanceId === id || w.id === id;
}

export function matchesRelic(r: RelicDef | null, id: string): boolean {
  if (!r) return false;
  return r.instanceId === id || r.id === id;
}

export function createInitialPlayerState(alloc: InstanceAllocator): PlayerCombatState {
  const starterWeapon = ensureWeaponInstance(getStarterWeapon(), alloc);
  const initialAttributes: PlayerAttributes = {
    vit: 3,
    str: 3,
    dex: 3,
    end: 3,
  };
  const maxHp = PLAYER_CONSTANTS.baseHp + initialAttributes.vit * PLAYER_CONSTANTS.hpPerVit;
  const maxStamina =
    PLAYER_CONSTANTS.baseStamina + initialAttributes.end * PLAYER_CONSTANTS.staminaPerEnd;

  return {
    hp: maxHp,
    maxHp,
    stamina: maxStamina,
    maxStamina,
    xp: 0,
    xpToNext: xpForLevel(1),
    totalXpEarned: 0,
    level: 1,
    skillPoints: 0,
    attributes: initialAttributes,
    primaryWeapon: starterWeapon,
    secondaryWeapon: null,
    activeSlot: 0,
    relics: [null, null],
    weaponsInventory: [starterWeapon],
    relicsInventory: [],
    consumables: getStarterConsumables().map((c) => ({ ...c })),
    buffs: [],
    isBlocking: false,
    isParryWindow: false,
    isDodging: false,
    isAttacking: false,
    isDead: false,
    firstPerson: false,
  };
}

export function getActiveWeaponFromState(state: PlayerCombatState): WeaponDef {
  if (state.activeSlot === 1 && state.secondaryWeapon) {
    return state.secondaryWeapon;
  }
  return state.primaryWeapon;
}

export function computePlayerStats(
  state: PlayerCombatState,
  boon: PlayerBoonModifiers
): ComputedPlayerStats {
  const attrs = state.attributes;
  const weapon = getActiveWeaponFromState(state);

  let maxHpBonus = boon.maxHpBonus ?? 0;
  let maxStaminaBonus = boon.maxStaminaBonus ?? 0;
  let staminaRegenBonus = 0;
  let damageMultBonus = 0;
  let critBonus = boon.critChanceBonus ?? 0;
  let damageReduction = BASE_ARMOR_DR + (boon.defenseBonus ?? 0) + (boon.damageReduction ?? 0);
  let hpOnKill = boon.hpOnKill ?? 0;
  let xpMultBonus = boon.xpMultBonus ?? 0;
  let lanternRadiusBonus = 0;
  let poiseBonus = 0;

  for (const relic of state.relics) {
    if (!relic) continue;
    const m = relic.modifiers;
    if (m.maxHpBonus) maxHpBonus += m.maxHpBonus;
    if (m.maxStaminaBonus) maxStaminaBonus += m.maxStaminaBonus;
    if (m.staminaRegenMult) staminaRegenBonus += m.staminaRegenMult;
    if (m.damageMult) damageMultBonus += m.damageMult;
    if (m.critBonus) critBonus += m.critBonus;
    if (m.damageReduction) damageReduction += m.damageReduction;
    if (m.hpOnKill) hpOnKill += m.hpOnKill;
    if (m.xpMult) xpMultBonus += m.xpMult;
    if (m.lanternRadiusMult) lanternRadiusBonus += m.lanternRadiusMult;
    if (m.poiseBonus) poiseBonus += m.poiseBonus;
  }

  let buffDamageMultBonus = 0;
  let activeElement: WeaponElement = weapon.stats.element;
  let buffElementDamage = 0;

  for (const buff of state.buffs) {
    if (buff.remainingSec <= 0) continue;
    if (buff.type === 'stamina_regen') {
      staminaRegenBonus += buff.potency;
    } else if (buff.type === 'weapon_ember') {
      buffDamageMultBonus += buff.potency;
      activeElement = 'ember';
      buffElementDamage += Math.round(weapon.stats.damage * buff.potency);
    } else if (buff.type === 'weapon_frost') {
      buffDamageMultBonus += buff.potency;
      activeElement = 'frost';
      buffElementDamage += Math.round(weapon.stats.damage * buff.potency);
    }
  }

  const boonMaxHpMult = clamp(boon.maxHpMult ?? 1, 0.35, 3.0);
  const maxHp = Math.max(
    25,
    Math.round(
      (PLAYER_CONSTANTS.baseHp + attrs.vit * PLAYER_CONSTANTS.hpPerVit + maxHpBonus) *
        boonMaxHpMult
    )
  );
  const maxStamina = Math.max(
    30,
    Math.round(
      PLAYER_CONSTANTS.baseStamina + attrs.end * PLAYER_CONSTANTS.staminaPerEnd + maxStaminaBonus
    )
  );
  const boonStamRegenMult = Math.max(0.25, boon.staminaRegenMult ?? 1);
  const staminaRegen =
    (PLAYER_CONSTANTS.baseStaminaRegen + attrs.end * PLAYER_CONSTANTS.staminaRegenPerEnd) *
    (1 + staminaRegenBonus) *
    boonStamRegenMult;

  const strScalingBonus = attrs.str * 2.4 * weapon.stats.strScaling;
  const dexScalingBonus = attrs.dex * 2.2 * weapon.stats.dexScaling;
  const boonDmgMult = Math.max(0.2, boon.damageMult ?? 1);
  const totalDamageMult = (1 + damageMultBonus + buffDamageMultBonus) * boonDmgMult;
  const baseWeaponDamage = weapon.stats.damage + strScalingBonus + dexScalingBonus;
  const attackPower = Math.max(1, Math.round(baseWeaponDamage * totalDamageMult));

  const critChance = clamp(weapon.stats.critChance + attrs.dex * 0.008 + critBonus, 0, 0.92);
  const critMult =
    BASE_CRIT_MULT + (boon.critMultBonus ?? 0) + (boon.critDamageBonus ?? 0);

  const baseAttackSpeed = 1 + Math.min(0.45, attrs.dex * 0.015);
  const attackSpeedMult = clamp(baseAttackSpeed * (boon.attackSpeedMult ?? 1), 0.45, 2.4);
  const moveSpeedMult = clamp(boon.moveSpeedMult ?? 1, 0.45, 2.2);
  const cleaveMult = clamp((boon.cleaveMult ?? 1) * (boon.cleaveArcMult ?? 1), 0.6, 2.5);
  const reachMult = clamp(boon.meleeReachMult ?? 1, 0.7, 2.0);
  const rollDistanceMult = clamp(boon.rollDistanceMult ?? 1, 0.5, 2.2);
  const jumpHeightMult = clamp(boon.jumpHeightMult ?? 1, 0.6, 2.2);
  const thornsRatio = Math.max(0, (boon.thornsRatio ?? 0) + (boon.thornsReflectPct ?? 0));

  const clampedDR = clamp(damageReduction, 0, 0.72);
  const poise =
    (BASE_POISE + attrs.vit * 1.2 + attrs.str * 0.8 + poiseBonus) *
    Math.max(0.5, boon.poiseMult ?? 1);
  const healPotencyMult = 1 + attrs.vit * 0.035;
  const xpMult = (1 + xpMultBonus) * Math.max(0.25, boon.xpMult ?? 1);

  const rawBoonLifesteal = boon.lifesteal ?? 0;
  const boonFlatLifesteal = rawBoonLifesteal >= 1 ? rawBoonLifesteal : 0;
  const boonPctLifesteal =
    (rawBoonLifesteal > 0 && rawBoonLifesteal < 1 ? rawBoonLifesteal : 0) +
    (boon.lifestealPct ?? 0);

  return {
    maxHp,
    maxStamina,
    staminaRegen,
    attackPower,
    damageMult: totalDamageMult,
    critChance,
    critMult,
    damageReduction: clampedDR,
    hpOnKill,
    xpMult,
    lanternRadiusMult: 1 + lanternRadiusBonus,
    poise,
    attackSpeedMult,
    moveSpeedMult,
    cleaveMult,
    reachMult,
    rollDistanceMult,
    jumpHeightMult,
    thornsRatio,
    lifesteal: (weapon.stats.lifesteal ?? 0) + boonFlatLifesteal,
    lifestealPct: boonPctLifesteal,
    activeElement,
    elementDamage: (weapon.stats.elementDamage ?? 0) + buffElementDamage,
    healPotencyMult,
  };
}

export function syncVitalsToStats(
  state: PlayerCombatState,
  stats: ComputedPlayerStats,
  refill = false,
  grantIncreaseDelta = false
): void {
  const prevMaxHp = state.maxHp;
  const prevMaxStam = state.maxStamina;
  state.maxHp = stats.maxHp;
  state.maxStamina = stats.maxStamina;

  if (refill) {
    state.hp = stats.maxHp;
    state.stamina = stats.maxStamina;
    return;
  }

  if (grantIncreaseDelta && stats.maxHp > prevMaxHp && !state.isDead) {
    state.hp = Math.min(stats.maxHp, state.hp + (stats.maxHp - prevMaxHp));
  } else {
    state.hp = clamp(state.hp, 0, stats.maxHp);
  }

  if (grantIncreaseDelta && stats.maxStamina > prevMaxStam) {
    state.stamina = Math.min(stats.maxStamina, state.stamina + (stats.maxStamina - prevMaxStam));
  } else {
    state.stamina = clamp(state.stamina, STAMINA_DEBT_FLOOR, stats.maxStamina);
  }
}

export function upsertBuff(state: PlayerCombatState, buff: ActiveBuff): void {
  const idx = state.buffs.findIndex((b) => b.type === buff.type);
  if (idx !== -1) {
    state.buffs[idx] = buff;
  } else {
    state.buffs.push(buff);
  }
}

export function tickBuffs(state: PlayerCombatState, dt: number): void {
  for (let i = state.buffs.length - 1; i >= 0; i--) {
    state.buffs[i]!.remainingSec -= dt;
    if (state.buffs[i]!.remainingSec <= 0) {
      state.buffs.splice(i, 1);
    }
  }
}

export function equipWeaponInState(
  state: PlayerCombatState,
  instanceId: string,
  slot: 0 | 1
): boolean {
  let found: WeaponDef | null = null;
  for (const w of state.weaponsInventory) {
    if (matchesWeapon(w, instanceId)) {
      found = w;
      break;
    }
  }
  if (!found && matchesWeapon(state.primaryWeapon, instanceId)) {
    found = state.primaryWeapon;
  }
  if (!found && matchesWeapon(state.secondaryWeapon, instanceId)) {
    found = state.secondaryWeapon;
  }
  if (!found) return false;

  const targetKey = found.instanceId ?? found.id;
  const alreadyInPrimary = matchesWeapon(state.primaryWeapon, targetKey);
  const alreadyInSecondary = matchesWeapon(state.secondaryWeapon, targetKey);

  if (slot === 0) {
    if (alreadyInPrimary) return false;
    if (alreadyInSecondary) {
      const oldPrimary = state.primaryWeapon;
      state.primaryWeapon = found;
      state.secondaryWeapon = oldPrimary;
    } else {
      state.primaryWeapon = found;
    }
  } else {
    if (alreadyInSecondary) return false;
    if (alreadyInPrimary) {
      if (state.secondaryWeapon) {
        const oldSecondary = state.secondaryWeapon;
        state.secondaryWeapon = found;
        state.primaryWeapon = oldSecondary;
      } else {
        return false;
      }
    } else {
      state.secondaryWeapon = found;
    }
  }
  return true;
}

export function equipRelicInState(
  state: PlayerCombatState,
  instanceId: string,
  slot: 0 | 1
): boolean {
  let found: RelicDef | null = null;
  for (const r of state.relicsInventory) {
    if (matchesRelic(r, instanceId)) {
      found = r;
      break;
    }
  }
  if (!found) {
    if (matchesRelic(state.relics[0], instanceId)) found = state.relics[0];
    else if (matchesRelic(state.relics[1], instanceId)) found = state.relics[1];
  }
  if (!found) return false;

  const otherSlot: 0 | 1 = slot === 0 ? 1 : 0;
  if (matchesRelic(state.relics[otherSlot], found.instanceId ?? found.id)) {
    const displaced = state.relics[slot];
    state.relics[slot] = found;
    state.relics[otherSlot] = displaced;
  } else {
    state.relics[slot] = found;
  }
  return true;
}

export function applyLoadedInventoryAndStats(
  state: PlayerCombatState,
  save: SaveDataV1,
  alloc: InstanceAllocator
): void {
  const primary = ensureWeaponInstance(save.primaryWeapon, alloc);
  const secondary = save.secondaryWeapon
    ? ensureWeaponInstance(save.secondaryWeapon, alloc)
    : null;

  const weaponsInv: WeaponDef[] = [];
  const seenWeapons = new Set<string>();
  const pushWeaponUnique = (w: WeaponDef): void => {
    const item = ensureWeaponInstance(w, alloc);
    const key = item.instanceId ?? item.id;
    if (!seenWeapons.has(key)) {
      seenWeapons.add(key);
      weaponsInv.push(item);
    }
  };
  pushWeaponUnique(primary);
  if (secondary) pushWeaponUnique(secondary);
  for (const w of save.weaponsInventory) pushWeaponUnique(w);

  const relic0 = save.relics[0] ? ensureRelicInstance(save.relics[0], alloc) : null;
  const relic1 = save.relics[1] ? ensureRelicInstance(save.relics[1], alloc) : null;
  const relicsInv: RelicDef[] = [];
  const seenRelics = new Set<string>();
  const pushRelicUnique = (r: RelicDef): void => {
    const item = ensureRelicInstance(r, alloc);
    const key = item.instanceId ?? item.id;
    if (!seenRelics.has(key)) {
      seenRelics.add(key);
      relicsInv.push(item);
    }
  };
  if (relic0) pushRelicUnique(relic0);
  if (relic1) pushRelicUnique(relic1);
  for (const r of save.relicsInventory) pushRelicUnique(r);

  state.level = Math.max(1, Math.floor(save.level));
  state.xp = Math.max(0, save.xp);
  state.xpToNext = xpForLevel(state.level);
  state.totalXpEarned = Math.max(0, save.totalXpEarned);
  state.skillPoints = Math.max(0, Math.floor(save.skillPoints));
  state.attributes = { ...save.attributes };
  state.primaryWeapon = primary;
  state.secondaryWeapon = secondary;
  state.activeSlot = save.activeSlot === 1 && secondary !== null ? 1 : 0;
  state.relics = [relic0, relic1];
  state.weaponsInventory = weaponsInv;
  state.relicsInventory = relicsInv;
  state.consumables = save.consumables.map((c) => ({
    id: c.id,
    count: Math.max(0, c.count),
  }));
  state.buffs = [];
}
