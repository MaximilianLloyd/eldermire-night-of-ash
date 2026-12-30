import { RARITY_COLORS } from '../../game/config';
import { CONSUMABLE_CATALOG } from '../../game/items';
import type {
  ConsumableDef,
  ConsumableStack,
  ItemRarity,
  PlayerCombatState,
  RelicDef,
  WeaponDef,
} from '../../game/types';
import {
  DEX_ATTACK_SPEED_CAP,
  DEX_ATTACK_SPEED_PER_POINT,
  RARITY_RANK,
} from './constants';
import type { InspectTarget, InventoryRenderState, InventorySortMode } from './types';

const FORGE_SUFFIX_RE = /\s\+(\d+)$/;

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function hexNumberToCss(color: number): string {
  if (!Number.isFinite(color)) return '#b89b6a';
  const clamped = Math.max(0, Math.min(0xffffff, Math.floor(color)));
  return `#${clamped.toString(16).padStart(6, '0')}`;
}

export function getRarityColor(rarity: ItemRarity): string {
  return RARITY_COLORS[rarity] ?? '#b8b2a6';
}

export function isProtectedRarity(rarity: ItemRarity): boolean {
  return rarity === 'rare' || rarity === 'epic' || rarity === 'legendary';
}

export function getWeaponKey(weapon: WeaponDef): string {
  return weapon.instanceId ?? weapon.id;
}

export function getRelicKey(relic: RelicDef): string {
  return relic.instanceId ?? relic.id;
}

export function getCurseTitle(level: number): string {
  if (level >= 13) return 'Sovereign-Slayer';
  if (level >= 9) return 'Dread Knight of Eldermire';
  if (level >= 6) return 'Hollow Bane';
  if (level >= 3) return 'Dusk Warden';
  return 'Oathbound Remnant';
}

export function getScalingGrade(scaling: number): string {
  if (scaling >= 1.15) return 'S';
  if (scaling >= 0.9) return 'A';
  if (scaling >= 0.65) return 'B';
  if (scaling >= 0.4) return 'C';
  if (scaling >= 0.2) return 'D';
  if (scaling > 0) return 'E';
  return '—';
}

export function toRoman(num: number): string {
  const numerals: Array<[number, string]> = [
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let remaining = Math.max(1, Math.floor(num));
  let out = '';
  for (const [value, sym] of numerals) {
    while (remaining >= value) {
      out += sym;
      remaining -= value;
    }
  }
  return out;
}

export function formatPct(pct: number): string {
  const rounded = Math.round(pct * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function formatPlayTime(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m ${String(remSec).padStart(2, '0')}s`;
  }
  return `${String(mins).padStart(2, '0')}m ${String(remSec).padStart(2, '0')}s`;
}

export function lookupConsumable(id: string): ConsumableDef | undefined {
  return CONSUMABLE_CATALOG[id];
}

export function getWeaponForgeLevel(weapon: WeaponDef): number {
  const meta = weapon as WeaponDef & { forgeLevel?: number; upgradeLevel?: number };
  const fromMeta =
    typeof meta.forgeLevel === 'number'
      ? meta.forgeLevel
      : typeof meta.upgradeLevel === 'number'
        ? meta.upgradeLevel
        : 0;
  if (Number.isFinite(fromMeta) && fromMeta > 0) {
    return Math.min(5, Math.floor(fromMeta));
  }
  const match = weapon.name.match(FORGE_SUFFIX_RE);
  if (!match) return 0;
  const parsed = Number.parseInt(match[1] ?? '0', 10);
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(5, parsed) : 0;
}

export function getWeaponDisplayBaseName(weapon: WeaponDef): string {
  return weapon.name.replace(FORGE_SUFFIX_RE, '').trim();
}

export function renderWeaponNameHtml(weapon: WeaponDef): string {
  const forgeLevel = getWeaponForgeLevel(weapon);
  const baseName = escapeHtml(getWeaponDisplayBaseName(weapon));
  if (forgeLevel <= 0) return baseName;
  return `${baseName} <span class="em-inv-forge-suffix" title="Forged +${forgeLevel}">+${forgeLevel}</span>`;
}

export function sameTarget(a: InspectTarget | null, b: InspectTarget | null): boolean {
  if (!a || !b) return false;
  return a.kind === b.kind && a.key === b.key;
}

export function getActiveWeapon(player: PlayerCombatState): WeaponDef {
  if (player.activeSlot === 1 && player.secondaryWeapon) {
    return player.secondaryWeapon;
  }
  return player.primaryWeapon;
}

export function resolveWeapon(player: PlayerCombatState, key: string): WeaponDef | null {
  if (getWeaponKey(player.primaryWeapon) === key) return player.primaryWeapon;
  if (player.secondaryWeapon && getWeaponKey(player.secondaryWeapon) === key) {
    return player.secondaryWeapon;
  }
  return player.weaponsInventory.find((w) => getWeaponKey(w) === key) ?? null;
}

export function resolveRelic(player: PlayerCombatState, key: string): RelicDef | null {
  if (player.relics[0] && getRelicKey(player.relics[0]) === key) return player.relics[0];
  if (player.relics[1] && getRelicKey(player.relics[1]) === key) return player.relics[1];
  return player.relicsInventory.find((r) => getRelicKey(r) === key) ?? null;
}

export function getWeaponEquippedSlot(player: PlayerCombatState, weapon: WeaponDef): 0 | 1 | null {
  const key = getWeaponKey(weapon);
  if (player.primaryWeapon === weapon || getWeaponKey(player.primaryWeapon) === key) return 0;
  if (
    player.secondaryWeapon &&
    (player.secondaryWeapon === weapon || getWeaponKey(player.secondaryWeapon) === key)
  ) {
    return 1;
  }
  return null;
}

export function getRelicEquippedSlot(player: PlayerCombatState, relic: RelicDef): 0 | 1 | null {
  const key = getRelicKey(relic);
  if (player.relics[0] && (player.relics[0] === relic || getRelicKey(player.relics[0]) === key)) {
    return 0;
  }
  if (player.relics[1] && (player.relics[1] === relic || getRelicKey(player.relics[1]) === key)) {
    return 1;
  }
  return null;
}

export function computeDexAttackSpeedBonusPct(dex: number): number {
  return Math.min(DEX_ATTACK_SPEED_CAP, Math.max(0, dex) * DEX_ATTACK_SPEED_PER_POINT) * 100;
}

export function computeEffectiveAttackStats(state: InventoryRenderState): {
  baseAttackPower: number;
  flatElementDamage: number;
  totalAttackPower: number;
  dexSpeedBonusPct: number;
  totalSpeedBonusPct: number;
  effectiveSwingsPerSec: number;
} {
  const { player, computedStats } = state;
  const activeWeapon = getActiveWeapon(player);
  const baseAttackPower = Math.round(computedStats.attackPower);
  const flatElementDamage =
    typeof computedStats.elementDamage === 'number'
      ? Math.max(0, Math.round(computedStats.elementDamage))
      : Math.max(0, Math.round(activeWeapon.stats.elementDamage ?? 0));
  const totalAttackPower = baseAttackPower + flatElementDamage;

  const dexSpeedBonusPct = computeDexAttackSpeedBonusPct(player.attributes.dex);
  const dexMult = 1 + dexSpeedBonusPct / 100;
  const effectiveSpeedMult =
    typeof computedStats.attackSpeedMult === 'number' && computedStats.attackSpeedMult > 0
      ? computedStats.attackSpeedMult
      : dexMult;
  const totalSpeedBonusPct = Math.max(0, (effectiveSpeedMult - 1) * 100);
  const effectiveSwingsPerSec = Math.max(0.45, activeWeapon.stats.speed * effectiveSpeedMult);

  return {
    baseAttackPower,
    flatElementDamage,
    totalAttackPower,
    dexSpeedBonusPct,
    totalSpeedBonusPct,
    effectiveSwingsPerSec,
  };
}

export function computeWeaponPowerScore(weapon: WeaponDef, player: PlayerCombatState): number {
  const { str, dex } = player.attributes;
  const scaledPhys =
    weapon.stats.damage +
    str * 2.4 * weapon.stats.strScaling +
    dex * 2.2 * weapon.stats.dexScaling;
  return Math.round(scaledPhys) + (weapon.stats.elementDamage ?? 0);
}

export function computeRelicPowerScore(relic: RelicDef): number {
  const m = relic.modifiers;
  return (
    relic.salvageXp +
    (m.damageMult ?? 0) * 400 +
    (m.critBonus ?? 0) * 350 +
    (m.damageReduction ?? 0) * 400 +
    (m.maxHpBonus ?? 0) * 1.5 +
    (m.maxStaminaBonus ?? 0) * 1.5 +
    (m.staminaRegenMult ?? 0) * 200 +
    (m.hpOnKill ?? 0) * 6 +
    (m.xpMult ?? 0) * 220 +
    (m.poiseBonus ?? 0) * 2
  );
}

export function sortWeapons(
  weapons: WeaponDef[],
  mode: InventorySortMode,
  player: PlayerCombatState
): WeaponDef[] {
  if (mode === 'default') return weapons;
  return [...weapons].sort((a, b) => {
    if (mode === 'rarity') {
      const rDiff = (RARITY_RANK[b.rarity] ?? 0) - (RARITY_RANK[a.rarity] ?? 0);
      if (rDiff !== 0) return rDiff;
      const pDiff = computeWeaponPowerScore(b, player) - computeWeaponPowerScore(a, player);
      if (pDiff !== 0) return pDiff;
      return a.name.localeCompare(b.name);
    }
    const pDiff = computeWeaponPowerScore(b, player) - computeWeaponPowerScore(a, player);
    if (pDiff !== 0) return pDiff;
    const rDiff = (RARITY_RANK[b.rarity] ?? 0) - (RARITY_RANK[a.rarity] ?? 0);
    if (rDiff !== 0) return rDiff;
    return getWeaponForgeLevel(b) - getWeaponForgeLevel(a) || a.name.localeCompare(b.name);
  });
}

export function sortRelics(relics: RelicDef[], mode: InventorySortMode): RelicDef[] {
  if (mode === 'default') return relics;
  return [...relics].sort((a, b) => {
    if (mode === 'rarity') {
      const rDiff = (RARITY_RANK[b.rarity] ?? 0) - (RARITY_RANK[a.rarity] ?? 0);
      if (rDiff !== 0) return rDiff;
      return computeRelicPowerScore(b) - computeRelicPowerScore(a) || a.name.localeCompare(b.name);
    }
    const pDiff = computeRelicPowerScore(b) - computeRelicPowerScore(a);
    if (pDiff !== 0) return pDiff;
    const rDiff = (RARITY_RANK[b.rarity] ?? 0) - (RARITY_RANK[a.rarity] ?? 0);
    return rDiff !== 0 ? rDiff : a.name.localeCompare(b.name);
  });
}

export function sortConsumables(
  stacks: ConsumableStack[],
  mode: InventorySortMode
): ConsumableStack[] {
  if (mode === 'default') return stacks;
  return [...stacks].sort((a, b) => {
    const defA = lookupConsumable(a.id);
    const defB = lookupConsumable(b.id);
    if (!defA || !defB) return 0;
    if (mode === 'rarity') {
      const rDiff = (RARITY_RANK[defB.rarity] ?? 0) - (RARITY_RANK[defA.rarity] ?? 0);
      return rDiff !== 0 ? rDiff : b.count - a.count || defA.name.localeCompare(defB.name);
    }
    const pDiff = defB.potency - defA.potency;
    if (pDiff !== 0) return pDiff;
    const rDiff = (RARITY_RANK[defB.rarity] ?? 0) - (RARITY_RANK[defA.rarity] ?? 0);
    return rDiff !== 0 ? rDiff : defA.name.localeCompare(defB.name);
  });
}

export function getUnequippedCommonSummary(player: PlayerCombatState): {
  weaponKeys: string[];
  relicKeys: string[];
  totalCount: number;
  totalXp: number;
} {
  const weaponKeys: string[] = [];
  const relicKeys: string[] = [];
  let totalXp = 0;

  for (const w of player.weaponsInventory) {
    if (w.rarity === 'common' && getWeaponEquippedSlot(player, w) === null) {
      weaponKeys.push(getWeaponKey(w));
      totalXp += Math.max(1, Math.round(w.salvageXp));
    }
  }
  for (const r of player.relicsInventory) {
    if (r.rarity === 'common' && getRelicEquippedSlot(player, r) === null) {
      relicKeys.push(getRelicKey(r));
      totalXp += Math.max(1, Math.round(r.salvageXp));
    }
  }

  return {
    weaponKeys,
    relicKeys,
    totalCount: weaponKeys.length + relicKeys.length,
    totalXp,
  };
}
