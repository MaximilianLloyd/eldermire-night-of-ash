import type {
  BiomeId,
  EnemyArchetypeId,
  PlayerAttributes,
  PlayerCombatState,
} from '../../game/types';

export type InventoryTab = 'equipment' | 'character' | 'lore';
export type InventoryFilter = 'all' | 'weapons' | 'relics' | 'consumables';
export type InventorySortMode = 'default' | 'rarity' | 'power';

export interface InventoryBoonEntry {
  name: string;
  rank: number;
  summary: string;
}

export interface InventoryRenderState {
  player: PlayerCombatState;
  computedStats: {
    attackPower: number;
    critChance: number;
    damageReduction: number;
    maxHp: number;
    maxStamina: number;
    staminaRegen: number;
    xpMult: number;
    hpOnKill: number;
    attackSpeedMult?: number;
    elementDamage?: number;
  };
  boons?: Array<InventoryBoonEntry>;
  readMonoliths: string[];
  discoveredLandmarks: string[];
  defeatedBosses: string[];
  brokenSealsCount: number;
  totalSealsCount: number;
  stats: {
    enemiesSlain: number;
    parriesLanded: number;
    deaths: number;
    playTimeSec: number;
  };
}

export interface InventoryCallbacks {
  onEquipWeapon: (instanceId: string, slot: 0 | 1) => void;
  onSalvageWeapon: (instanceId: string) => void;
  onEquipRelic: (instanceId: string, slot: 0 | 1) => void;
  onUnequipRelic: (slot: 0 | 1) => void;
  onSalvageRelic: (instanceId: string) => void;
  onSalvageCommonBatch?: (weaponIds: string[], relicIds: string[]) => void;
  onUseConsumable: (id: string) => void;
  onAllocateAttribute: (attr: keyof PlayerAttributes) => void;
  onClose: () => void;
  onUiClick?: () => void;
}

export type InspectTarget =
  | { kind: 'weapon'; key: string; source?: 'primary' | 'secondary' | 'bag' }
  | { kind: 'relic'; key: string; source?: 'slot0' | 'slot1' | 'bag' }
  | { kind: 'consumable'; key: string };

export interface PendingSalvageConfirm {
  kind: 'weapon' | 'relic';
  key: string;
}

export interface BossMeta {
  id: EnemyArchetypeId;
  name: string;
  epithet: string;
  landmarkId: string;
  biome: BiomeId;
}

export interface AttributeRowMeta {
  key: keyof PlayerAttributes;
  name: string;
  abbr: string;
  glyph: string;
  description: string;
  gainHint: string;
}
