import { xpForLevel } from '../config';
import type { KnightActionKind } from '../playerAnimations';
import type { PlayerCombatState } from '../types';
import { getConsumableDef, matchesRelic, matchesWeapon, upsertBuff } from './stats';
import type { ComputedPlayerStats, PlayerCallbacks } from './types';

// =============================================================================
// CONSUMABLE APPLICATION, SALVAGE & XP PROGRESSION HELPERS
// =============================================================================

export interface UseConsumableHooks {
  heal: (amount: number) => number;
  grantXp: (amount: number) => { leveledUp: boolean; newLevel: number };
  triggerActionAnim: (kind: KnightActionKind, durationSec: number) => void;
  callbacks: PlayerCallbacks;
}

export function applyConsumableItem(
  state: PlayerCombatState,
  stats: ComputedPlayerStats,
  id: string,
  hooks: UseConsumableHooks
): { used: boolean; message: string; effect?: string } {
  if (state.isDead) {
    return { used: false, message: 'Cannot use items while fallen.' };
  }
  const stackIndex = state.consumables.findIndex((c) => c.id === id);
  if (stackIndex === -1 || state.consumables[stackIndex]!.count <= 0) {
    return { used: false, message: 'No charges remaining.' };
  }

  const def = getConsumableDef(id);
  if (!def) {
    return { used: false, message: 'Unknown consumable.' };
  }

  const consumeOne = (): void => {
    const stack = state.consumables[stackIndex];
    if (!stack) return;
    stack.count = Math.max(0, stack.count - 1);
    if (stack.count === 0 && stack.id !== 'crimson_draught') {
      state.consumables.splice(stackIndex, 1);
    }
  };

  switch (def.effectType) {
    case 'heal': {
      if (state.hp >= stats.maxHp) {
        return { used: false, message: 'Vitality is already full.' };
      }
      const rawHeal =
        def.potency <= 1.5
          ? stats.maxHp * def.potency * stats.healPotencyMult
          : def.potency * stats.healPotencyMult;
      const healed = hooks.heal(Math.round(rawHeal));
      consumeOne();
      hooks.triggerActionAnim('drink', 0.65);
      return { used: true, message: `${def.name}: +${healed} HP`, effect: 'heal' };
    }

    case 'stamina_regen': {
      const duration = def.durationSec ?? 25;
      upsertBuff(state, {
        id: def.id,
        name: def.name,
        type: 'stamina_regen',
        remainingSec: duration,
        durationSec: duration,
        potency: def.potency,
        color: def.accentColor,
      });
      state.stamina = Math.min(stats.maxStamina, Math.max(0, state.stamina) + 25);
      consumeOne();
      hooks.triggerActionAnim('drink', 0.65);
      return { used: true, message: `${def.name} active (${duration}s)`, effect: 'stamina_regen' };
    }

    case 'weapon_ember': {
      const duration = def.durationSec ?? 45;
      state.buffs = state.buffs.filter(
        (b) => b.type !== 'weapon_ember' && b.type !== 'weapon_frost'
      );
      upsertBuff(state, {
        id: def.id,
        name: def.name,
        type: 'weapon_ember',
        remainingSec: duration,
        durationSec: duration,
        potency: def.potency,
        color: def.accentColor,
      });
      consumeOne();
      hooks.triggerActionAnim('coat', 0.7);
      return {
        used: true,
        message: `Blade ignited with ${def.name} (${duration}s)`,
        effect: 'weapon_ember',
      };
    }

    case 'weapon_frost': {
      const duration = def.durationSec ?? 45;
      state.buffs = state.buffs.filter(
        (b) => b.type !== 'weapon_ember' && b.type !== 'weapon_frost'
      );
      upsertBuff(state, {
        id: def.id,
        name: def.name,
        type: 'weapon_frost',
        remainingSec: duration,
        durationSec: duration,
        potency: def.potency,
        color: def.accentColor,
      });
      consumeOne();
      hooks.triggerActionAnim('coat', 0.7);
      return {
        used: true,
        message: `Blade frosted with ${def.name} (${duration}s)`,
        effect: 'weapon_frost',
      };
    }

    case 'soul_xp': {
      consumeOne();
      hooks.triggerActionAnim('interact', 0.5);
      const res = hooks.grantXp(def.potency);
      return {
        used: true,
        message: res.leveledUp
          ? `Absorbed ${def.potency} Soul XP — Level ${res.newLevel}!`
          : `Absorbed ${def.potency} Soul XP`,
        effect: 'soul_xp',
      };
    }

    case 'homeward': {
      consumeOne();
      hooks.callbacks.onHomeward?.();
      return {
        used: true,
        message: 'Homeward Cinder scattered — returning to Sanctuary Shrine...',
        effect: 'homeward',
      };
    }
  }
}

export function salvageWeaponFromState(
  state: PlayerCombatState,
  instanceId: string
): number {
  if (
    matchesWeapon(state.primaryWeapon, instanceId) ||
    matchesWeapon(state.secondaryWeapon, instanceId)
  ) {
    return 0;
  }
  const idx = state.weaponsInventory.findIndex((w) => matchesWeapon(w, instanceId));
  if (idx === -1) return 0;
  const [removed] = state.weaponsInventory.splice(idx, 1);
  return Math.max(1, Math.round(removed!.salvageXp));
}

export function salvageRelicFromState(
  state: PlayerCombatState,
  instanceId: string
): number {
  if (
    matchesRelic(state.relics[0], instanceId) ||
    matchesRelic(state.relics[1], instanceId)
  ) {
    return 0;
  }
  const idx = state.relicsInventory.findIndex((r) => matchesRelic(r, instanceId));
  if (idx === -1) return 0;
  const [removed] = state.relicsInventory.splice(idx, 1);
  return Math.max(1, Math.round(removed!.salvageXp));
}

export function unequipRelicFromState(state: PlayerCombatState, slot: 0 | 1): boolean {
  const current = state.relics[slot];
  if (!current) return false;
  if (!state.relicsInventory.some((r) => matchesRelic(r, current.instanceId ?? current.id))) {
    state.relicsInventory.push(current);
  }
  state.relics[slot] = null;
  return true;
}

export function addConsumableToState(
  state: PlayerCombatState,
  id: string,
  count: number
): void {
  const qty = Math.floor(count);
  if (qty <= 0) return;
  const maxStack = getConsumableDef(id)?.maxStack ?? 99;
  const existing = state.consumables.find((c) => c.id === id);
  if (existing) existing.count = Math.min(maxStack, existing.count + qty);
  else state.consumables.push({ id, count: Math.min(maxStack, qty) });
}

export function applyXpGain(
  state: PlayerCombatState,
  amount: number
): { leveledUp: boolean; newLevel: number } {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { leveledUp: false, newLevel: state.level };
  }
  const gained = Math.max(1, Math.round(amount));
  state.xp += gained;
  state.totalXpEarned += gained;

  let leveledUp = false;
  while (state.xp >= state.xpToNext) {
    state.xp -= state.xpToNext;
    state.level += 1;
    state.skillPoints += 1;
    state.xpToNext = xpForLevel(state.level);
    leveledUp = true;
  }
  return { leveledUp, newLevel: state.level };
}
