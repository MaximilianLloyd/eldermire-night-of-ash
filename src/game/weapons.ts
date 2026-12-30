import * as THREE from 'three';
import type {
  ItemRarity,
  WeaponClass,
  WeaponDef,
  WeaponElement,
  WeaponStats,
} from './types';
import { RARITY_COLORS, RARITY_HEX } from './config';
import { SeededRNG } from './rng';
import { applyPS1Material } from './postprocess';
import { upgradeWithScultaWeapon } from './modelLoader';

// ============================================================================
// 1. HANDCRAFTED ARSENAL CATALOG (20 UNIQUE GOTHIC WEAPONS)
// ============================================================================

export const WEAPON_CATALOG: Record<string, WeaponDef> = {
  // 1. Starter Weapon — Ancient Cursed Knight's Longsword
  cursed_iron_longsword: {
    id: 'cursed_iron_longsword',
    baseId: 'cursed_iron_longsword',
    name: "Oathbreaker's Longsword",
    weaponClass: 'sword',
    rarity: 'common',
    stats: {
      damage: 22,
      speed: 1.06,
      reach: 2.38,
      staminaCost: 14,
      heavyStaminaCost: 26,
      critChance: 0.09,
      poiseDamage: 19,
      strScaling: 0.58,
      dexScaling: 0.58,
      element: 'none',
    },
    lore: 'Forged in black bog-iron for the knights of the First Vigil. Its fuller bears a faint cyan-violet curse-sigil that refuses to rust away.',
    specialDesc: 'Balanced oath-blade; faint cursed rune hums along the fuller.',
    meshStyle: 'cursed_iron_longsword',
    accentColor: 0x6b7fd7,
    salvageXp: 35,
  },

  // 2. Hidden near Lantern Clearing — Brisk Woodsman's Hatchet
  woodsmans_hatchet: {
    id: 'woodsmans_hatchet',
    baseId: 'woodsmans_hatchet',
    name: "Rusted Woodsman's Hatchet",
    weaponClass: 'axe',
    rarity: 'common',
    stats: {
      damage: 25,
      speed: 1.14,
      reach: 2.05,
      staminaCost: 15,
      heavyStaminaCost: 28,
      critChance: 0.11,
      poiseDamage: 23,
      strScaling: 0.74,
      dexScaling: 0.30,
      element: 'none',
    },
    lore: 'Found wedged in a lightning-split pine near the Lantern Clearing. The timber-cutters fled long before the ash began to fall.',
    specialDesc: 'Brisk, choppy swings with solid guard-breaking heft.',
    meshStyle: 'woodsmans_hatchet',
    accentColor: 0xa6633c,
    salvageXp: 40,
  },

  // 3. Blistering Fast High-Crit Dagger
  bone_kris: {
    id: 'bone_kris',
    baseId: 'bone_kris',
    name: "Thief's Bone Kris",
    weaponClass: 'dagger',
    rarity: 'uncommon',
    stats: {
      damage: 19,
      speed: 1.58,
      reach: 1.75,
      staminaCost: 9,
      heavyStaminaCost: 18,
      critChance: 0.28,
      poiseDamage: 11,
      strScaling: 0.20,
      dexScaling: 0.95,
      element: 'none',
    },
    lore: 'Carved from the rib of a gallows-stag and notched to catch sinew. Grave-robbers swore it slipped between plates like smoke.',
    specialDesc: 'Blistering attack speed and lethal critical strikes (28% Crit).',
    meshStyle: 'bone_kris',
    accentColor: 0xd8cbb2,
    salvageXp: 65,
  },

  // 4. Heavy Butcher Axe
  gravekeepers_cleaver: {
    id: 'gravekeepers_cleaver',
    baseId: 'gravekeepers_cleaver',
    name: "Gravekeeper's Cleaver",
    weaponClass: 'axe',
    rarity: 'uncommon',
    stats: {
      damage: 34,
      speed: 0.88,
      reach: 2.25,
      staminaCost: 20,
      heavyStaminaCost: 35,
      critChance: 0.10,
      poiseDamage: 35,
      strScaling: 0.92,
      dexScaling: 0.20,
      element: 'none',
    },
    lore: 'A broad iron slab swung by the lantern-bearers of the charnel pits to ensure the dead kept to their earth.',
    specialDesc: 'Heavy cleaving chops that stagger lesser horrors.',
    meshStyle: 'gravekeepers_cleaver',
    accentColor: 0x9e3b33,
    salvageXp: 75,
  },

  // 5. Long-Reach Polearm
  watchmans_halberd: {
    id: 'watchmans_halberd',
    baseId: 'watchmans_halberd',
    name: "Watchman's Iron Halberd",
    weaponClass: 'polearm',
    rarity: 'uncommon',
    stats: {
      damage: 31,
      speed: 0.92,
      reach: 3.38,
      staminaCost: 18,
      heavyStaminaCost: 33,
      critChance: 0.12,
      poiseDamage: 29,
      strScaling: 0.70,
      dexScaling: 0.54,
      element: 'none',
    },
    lore: 'Standard issue of the Gallows Road garrison. When the mist thickened, half the watch turned their halberds inward.',
    specialDesc: 'Commanding reach keeps lunging beasts at spear-length.',
    meshStyle: 'watchmans_halberd',
    accentColor: 0x8f9aa6,
    salvageXp: 75,
  },

  // 6. Curved Swift Sword
  hunters_falchion: {
    id: 'hunters_falchion',
    baseId: 'hunters_falchion',
    name: "Night-Hunter's Falchion",
    weaponClass: 'sword',
    rarity: 'uncommon',
    stats: {
      damage: 27,
      speed: 1.26,
      reach: 2.42,
      staminaCost: 13,
      heavyStaminaCost: 24,
      critChance: 0.18,
      poiseDamage: 18,
      strScaling: 0.36,
      dexScaling: 0.88,
      element: 'none',
    },
    lore: 'A forward-weighted saber carried by hound-trackers in the Whispering Pines. Its curved belly parts wolf-hide in a single draw.',
    specialDesc: 'Fluid curved slashes with swift stamina recovery.',
    meshStyle: 'hunters_falchion',
    accentColor: 0x76b892,
    salvageXp: 70,
  },

  // 7. High-Poise Crusher (Axe-Class)
  iron_flanged_mace: {
    id: 'iron_flanged_mace',
    baseId: 'iron_flanged_mace',
    name: "Penitent's Flanged Mace",
    weaponClass: 'axe',
    rarity: 'uncommon',
    stats: {
      damage: 32,
      speed: 0.94,
      reach: 2.22,
      staminaCost: 19,
      heavyStaminaCost: 34,
      critChance: 0.08,
      poiseDamage: 44,
      strScaling: 0.94,
      dexScaling: 0.18,
      element: 'none',
    },
    lore: 'Six cold-forged iron flanges blessed with ash and salt. Built to crush hollow ribs and shatter rusted shields.',
    specialDesc: 'Brutal stagger power — shatters enemy poise on impact.',
    meshStyle: 'iron_flanged_mace',
    accentColor: 0xb89d68,
    salvageXp: 75,
  },

  // 8. Blessed Silver Sword
  chapel_silver_blade: {
    id: 'chapel_silver_blade',
    baseId: 'chapel_silver_blade',
    name: 'Chapel Silver Longsword',
    weaponClass: 'sword',
    rarity: 'rare',
    stats: {
      damage: 35,
      speed: 1.10,
      reach: 2.56,
      staminaCost: 15,
      heavyStaminaCost: 28,
      critChance: 0.14,
      poiseDamage: 24,
      strScaling: 0.60,
      dexScaling: 0.66,
      element: 'silver',
      elementDamage: 12,
    },
    lore: 'Anointed beneath the nave of the First Order before the moss swallowed the altar. Pure silver sears the restless dead.',
    specialDesc: 'Blessed silver edge deals +12 Silver damage to the cursed.',
    meshStyle: 'chapel_silver_blade',
    accentColor: 0xdbeeff,
    salvageXp: 130,
  },

  // 9. Boss Drop (Gallows Butcher Vaelor) — Brutal Greataxe
  gallows_greataxe: {
    id: 'gallows_greataxe',
    baseId: 'gallows_greataxe',
    name: "Vaelor's Gallows Greataxe",
    weaponClass: 'axe',
    rarity: 'epic',
    stats: {
      damage: 56,
      speed: 0.76,
      reach: 2.88,
      staminaCost: 25,
      heavyStaminaCost: 42,
      critChance: 0.16,
      poiseDamage: 56,
      strScaling: 1.18,
      dexScaling: 0.22,
      element: 'none',
    },
    lore: 'Wrenched from the grip of Vaelor, Headsman of the Hanged Chapel. Chains still rattle beneath its twin-bearded executioner head.',
    specialDesc: 'Colossal physical carnage and devastating poise break.',
    meshStyle: 'gallows_greataxe',
    accentColor: 0xd13b2c,
    salvageXp: 260,
  },

  // 10. Venomous Emerald Polearm
  mire_fang_spear: {
    id: 'mire_fang_spear',
    baseId: 'mire_fang_spear',
    name: 'Mire-Fang Spear',
    weaponClass: 'polearm',
    rarity: 'rare',
    stats: {
      damage: 34,
      speed: 1.08,
      reach: 3.55,
      staminaCost: 16,
      heavyStaminaCost: 30,
      critChance: 0.17,
      poiseDamage: 25,
      strScaling: 0.48,
      dexScaling: 0.82,
      element: 'venom',
      elementDamage: 13,
    },
    lore: 'Tipped with a crystallized fen-serpent fang lashed to blackened bog-yew. Its emerald barbs weep acrid marsh bile.',
    specialDesc: 'Long venomous thrusts inflict +13 Venom damage.',
    meshStyle: 'mire_fang_spear',
    accentColor: 0x39e57d,
    salvageXp: 135,
  },

  // 11. Massive Barnacle-Rusted Greatsword
  drowned_claymore: {
    id: 'drowned_claymore',
    baseId: 'drowned_claymore',
    name: "Drowned Knight's Claymore",
    weaponClass: 'greatsword',
    rarity: 'rare',
    stats: {
      damage: 46,
      speed: 0.78,
      reach: 3.12,
      staminaCost: 23,
      heavyStaminaCost: 39,
      critChance: 0.12,
      poiseDamage: 47,
      strScaling: 1.05,
      dexScaling: 0.35,
      element: 'none',
    },
    lore: 'Dragged from the black peat of the sunken ford. Crusts of marsh-barnacle and verdigris only add crushing weight to its sweeping arcs.',
    specialDesc: 'Wide two-handed cleaves with punishing stagger force.',
    meshStyle: 'drowned_claymore',
    accentColor: 0x4f9491,
    salvageXp: 145,
  },

  // 12. Curved Dark Lifesteal Scythe
  witch_iron_scythe: {
    id: 'witch_iron_scythe',
    baseId: 'witch_iron_scythe',
    name: 'Witch-Iron Reaper',
    weaponClass: 'scythe',
    rarity: 'epic',
    stats: {
      damage: 44,
      speed: 0.96,
      reach: 3.45,
      staminaCost: 20,
      heavyStaminaCost: 36,
      critChance: 0.22,
      poiseDamage: 32,
      strScaling: 0.50,
      dexScaling: 0.96,
      lifesteal: 6,
      element: 'abyssal',
      elementDamage: 14,
    },
    lore: 'Smelted inside the Witches\' Stone Circle from coffin nails and meteoric slag. It harvests warmth from living and dead alike.',
    specialDesc: 'Reaps +6 HP on hit and deals +14 Abyssal damage.',
    meshStyle: 'witch_iron_scythe',
    accentColor: 0xa855f7,
    salvageXp: 230,
  },

  // 13. Boss Drop (Mire-Lord Gorgath) — Colossal Venomous Glaive
  mire_lord_glaive: {
    id: 'mire_lord_glaive',
    baseId: 'mire_lord_glaive',
    name: "Gorgath's Bog-Cleaver Glaive",
    weaponClass: 'polearm',
    rarity: 'epic',
    stats: {
      damage: 52,
      speed: 0.86,
      reach: 3.82,
      staminaCost: 22,
      heavyStaminaCost: 40,
      critChance: 0.15,
      poiseDamage: 46,
      strScaling: 0.96,
      dexScaling: 0.65,
      element: 'venom',
      elementDamage: 18,
    },
    lore: 'The monstrous bog-iron pole-blade of Gorgath, Warden of Blackwater Marsh. Glowing emerald rot-crystals pulse along its serrated back.',
    specialDesc: 'Unmatched polearm reach +18 Venom damage.',
    meshStyle: 'mire_lord_glaive',
    accentColor: 0x4ef068,
    salvageXp: 280,
  },

  // 14. Boss Drop (Barrow King Aldric) — Royal Silver-Frost Broadsword
  barrow_king_broadsword: {
    id: 'barrow_king_broadsword',
    baseId: 'barrow_king_broadsword',
    name: 'Sovereign Blade of Aldric',
    weaponClass: 'sword',
    rarity: 'epic',
    stats: {
      damage: 46,
      speed: 1.12,
      reach: 2.76,
      staminaCost: 16,
      heavyStaminaCost: 30,
      critChance: 0.19,
      poiseDamage: 34,
      strScaling: 0.78,
      dexScaling: 0.78,
      element: 'frost',
      elementDamage: 16,
    },
    lore: 'Laid across the cold chest of King Aldric in the Moonlit Barrows. Hoarfrost still blooms along its crowned silver crossguard.',
    specialDesc: 'Regal balanced blade infused with +16 Frost damage.',
    meshStyle: 'barrow_king_broadsword',
    accentColor: 0x7dd3fc,
    salvageXp: 285,
  },

  // 15. Moon-Forged Curved Katana
  pale_crescent_katana: {
    id: 'pale_crescent_katana',
    baseId: 'pale_crescent_katana',
    name: 'Pale Crescent',
    weaponClass: 'sword',
    rarity: 'epic',
    stats: {
      damage: 40,
      speed: 1.32,
      reach: 2.95,
      staminaCost: 14,
      heavyStaminaCost: 26,
      critChance: 0.34,
      poiseDamage: 24,
      strScaling: 0.32,
      dexScaling: 1.16,
      element: 'frost',
      elementDamage: 13,
    },
    lore: 'Quenched in frost-melt under an eclipse by an exiled eastern blade-smith. Its razor edge whispers like sleet across tombstones.',
    specialDesc: 'Blistering 34% Crit chance, long curved reach, +13 Frost.',
    meshStyle: 'pale_crescent_katana',
    accentColor: 0xc4e8ff,
    salvageXp: 240,
  },

  // 16. Colossal Poise-Shattering Obsidian Maul (Greatsword-Class)
  obsidian_warhammer: {
    id: 'obsidian_warhammer',
    baseId: 'obsidian_warhammer',
    name: 'Runic Obsidian Maul',
    weaponClass: 'greatsword',
    rarity: 'epic',
    stats: {
      damage: 58,
      speed: 0.68,
      reach: 3.05,
      staminaCost: 27,
      heavyStaminaCost: 46,
      critChance: 0.11,
      poiseDamage: 68,
      strScaling: 1.25,
      dexScaling: 0.15,
      element: 'abyssal',
      elementDamage: 16,
    },
    lore: 'A monolithic shard of Citadel glass bound in iron cages and incised with crushing wards. Even stone golems buckle beneath its fall.',
    specialDesc: 'Extreme 68 Poise shatter +16 Abyssal damage.',
    meshStyle: 'obsidian_warhammer',
    accentColor: 0x9333ea,
    salvageXp: 250,
  },

  // 17. Boss Drop (Briar-Heart Ancient) — Living Thorn Greatclub (Greatsword-Class)
  briar_root_greatclub: {
    id: 'briar_root_greatclub',
    baseId: 'briar_root_greatclub',
    name: 'Heartwood Briar Maul',
    weaponClass: 'greatsword',
    rarity: 'epic',
    stats: {
      damage: 55,
      speed: 0.72,
      reach: 3.16,
      staminaCost: 25,
      heavyStaminaCost: 44,
      critChance: 0.13,
      poiseDamage: 62,
      strScaling: 1.20,
      dexScaling: 0.25,
      lifesteal: 7,
      element: 'venom',
      elementDamage: 15,
    },
    lore: 'Hewn from the pulsing limb of the Briar-Heart Ancient. Living black thorns coil tighter around the grip whenever blood touches its bark.',
    specialDesc: 'Living briars siphon +7 HP on hit and deal +15 Venom.',
    meshStyle: 'briar_root_greatclub',
    accentColor: 0x52d669,
    salvageXp: 300,
  },

  // 18. Legendary Ethereal Glowing Cyan Scythe
  wraith_soul_edge: {
    id: 'wraith_soul_edge',
    baseId: 'wraith_soul_edge',
    name: 'Wraith-Reaper Twinblade',
    weaponClass: 'scythe',
    rarity: 'legendary',
    stats: {
      damage: 48,
      speed: 1.28,
      reach: 3.50,
      staminaCost: 16,
      heavyStaminaCost: 30,
      critChance: 0.30,
      poiseDamage: 36,
      strScaling: 0.45,
      dexScaling: 1.22,
      lifesteal: 8,
      element: 'frost',
      elementDamage: 20,
    },
    lore: 'Condensed from the mourning breath of a hundred barrow wraiths. Twin cyan crescent blades cut without weight and drink soul-heat.',
    specialDesc: 'Super-fast ethereal scythe: +8 HP on hit, 30% Crit, +20 Frost.',
    meshStyle: 'wraith_soul_edge',
    accentColor: 0x38f2ff,
    salvageXp: 420,
  },

  // 19. Cursed Shadow Dagger with Massive Crit & Lifesteal
  abyssal_stiletto: {
    id: 'abyssal_stiletto',
    baseId: 'abyssal_stiletto',
    name: 'Night-Taker Stiletto',
    weaponClass: 'dagger',
    rarity: 'rare',
    stats: {
      damage: 28,
      speed: 1.62,
      reach: 1.90,
      staminaCost: 9,
      heavyStaminaCost: 18,
      critChance: 0.42,
      poiseDamage: 14,
      strScaling: 0.18,
      dexScaling: 1.14,
      lifesteal: 5,
      element: 'abyssal',
      elementDamage: 12,
    },
    lore: 'A needle of void-quenched steel forged for court assassins of the Citadel. Its wound closes instantly, leaving only cold emptiness.',
    specialDesc: 'Massive 42% Crit, +5 HP on hit, +12 Abyssal damage.',
    meshStyle: 'abyssal_stiletto',
    accentColor: 0x9b4dff,
    salvageXp: 150,
  },

  // 20. Final Boss Drop (Ashen Sovereign) — Titanic Ember-Black Greatsword
  ashen_sovereign_greatsword: {
    id: 'ashen_sovereign_greatsword',
    baseId: 'ashen_sovereign_greatsword',
    name: 'Greatsword of the Ashen Sovereign',
    weaponClass: 'greatsword',
    rarity: 'legendary',
    stats: {
      damage: 68,
      speed: 0.84,
      reach: 3.62,
      staminaCost: 24,
      heavyStaminaCost: 42,
      critChance: 0.22,
      poiseDamage: 66,
      strScaling: 1.28,
      dexScaling: 0.65,
      element: 'ember',
      elementDamage: 26,
    },
    lore: 'The blackened cinder-blade of the last monarch who burned the world to halt the rot. Eternal embers crackle inside its volcanic fuller.',
    specialDesc: 'Titanic sovereign greatsword blazing with +26 Ember damage.',
    meshStyle: 'ashen_sovereign_greatsword',
    accentColor: 0xff6a1a,
    salvageXp: 600,
  },
};

// ============================================================================
// 2. INSTANCING & CATALOG ACCESSORS
// ============================================================================

let weaponInstanceSeq = 0;

function generateInstanceId(baseId: string): string {
  weaponInstanceSeq += 1;
  const nonce = Math.floor(Math.random() * 0xffffff).toString(36);
  return `wpn_${baseId}_${Date.now().toString(36)}_${weaponInstanceSeq}_${nonce}`;
}

function cloneWeaponDef(def: WeaponDef, freshInstance = true): WeaponDef {
  return {
    ...def,
    stats: { ...def.stats },
    instanceId: freshInstance ? generateInstanceId(def.baseId) : def.instanceId,
  };
}

export function getStarterWeapon(): WeaponDef {
  return cloneWeaponDef(WEAPON_CATALOG.cursed_iron_longsword, true);
}

export function getWeaponById(id: string): WeaponDef {
  const found = WEAPON_CATALOG[id] ?? WEAPON_CATALOG.cursed_iron_longsword;
  return cloneWeaponDef(found, true);
}

// ============================================================================
// 3. PROCEDURAL ENEMY LOOT ROLLER
// ============================================================================

const RARITY_ORDER: readonly ItemRarity[] = [
  'common',
  'uncommon',
  'rare',
  'epic',
  'legendary',
];

const RARITY_RANK: Record<ItemRarity, number> = {
  common: 0,
  uncommon: 1,
  rare: 2,
  epic: 3,
  legendary: 4,
};

// Boss drops are excluded from generic enemy drops
const BOSS_ONLY_IDS = new Set<string>([
  'gallows_greataxe',
  'mire_lord_glaive',
  'barrow_king_broadsword',
  'briar_root_greatclub',
  'ashen_sovereign_greatsword',
]);

const TIER_BASE_POOLS: Record<number, readonly string[]> = {
  1: [
    'cursed_iron_longsword',
    'woodsmans_hatchet',
    'bone_kris',
    'hunters_falchion',
    'gravekeepers_cleaver',
  ],
  2: [
    'bone_kris',
    'gravekeepers_cleaver',
    'watchmans_halberd',
    'hunters_falchion',
    'iron_flanged_mace',
    'chapel_silver_blade',
  ],
  3: [
    'watchmans_halberd',
    'iron_flanged_mace',
    'chapel_silver_blade',
    'mire_fang_spear',
    'drowned_claymore',
    'abyssal_stiletto',
  ],
  4: [
    'chapel_silver_blade',
    'mire_fang_spear',
    'drowned_claymore',
    'abyssal_stiletto',
    'witch_iron_scythe',
    'pale_crescent_katana',
    'obsidian_warhammer',
  ],
  5: [
    'drowned_claymore',
    'abyssal_stiletto',
    'witch_iron_scythe',
    'pale_crescent_katana',
    'obsidian_warhammer',
    'wraith_soul_edge',
  ],
};

const TIER_RARITY_WEIGHTS: Record<number, readonly [ItemRarity, number][]> = {
  1: [
    ['common', 0.52],
    ['uncommon', 0.36],
    ['rare', 0.10],
    ['epic', 0.02],
  ],
  2: [
    ['common', 0.26],
    ['uncommon', 0.44],
    ['rare', 0.23],
    ['epic', 0.06],
    ['legendary', 0.01],
  ],
  3: [
    ['common', 0.10],
    ['uncommon', 0.32],
    ['rare', 0.40],
    ['epic', 0.15],
    ['legendary', 0.03],
  ],
  4: [
    ['common', 0.03],
    ['uncommon', 0.17],
    ['rare', 0.40],
    ['epic', 0.32],
    ['legendary', 0.08],
  ],
  5: [
    ['uncommon', 0.08],
    ['rare', 0.32],
    ['epic', 0.42],
    ['legendary', 0.18],
  ],
};

interface PrefixRule {
  name: string;
  slug: string;
  rarities: readonly ItemRarity[];
  damageMult: number;
  critDelta: number;
  poiseMult: number;
  speedMult?: number;
  staminaMult?: number;
  salvageMult: number;
  lifestealBonus?: number;
  grantElement?: WeaponElement;
  elementBonus?: number;
  accentColor?: number;
  note?: string;
}

const GOTHIC_PREFIXES: readonly PrefixRule[] = [
  {
    name: 'Rusted',
    slug: 'rusted',
    rarities: ['common'],
    damageMult: 0.94,
    critDelta: -0.01,
    poiseMult: 0.96,
    salvageMult: 0.85,
  },
  {
    name: 'Hollow',
    slug: 'hollow',
    rarities: ['common', 'uncommon'],
    damageMult: 1.02,
    critDelta: 0.02,
    poiseMult: 0.98,
    speedMult: 1.04,
    staminaMult: 0.94,
    salvageMult: 1.05,
  },
  {
    name: 'Bloodstained',
    slug: 'bloodstained',
    rarities: ['uncommon', 'rare'],
    damageMult: 1.08,
    critDelta: 0.04,
    poiseMult: 1.06,
    salvageMult: 1.18,
    lifestealBonus: 2,
    note: 'Siphons +2 HP on hit',
  },
  {
    name: 'Silvered',
    slug: 'silvered',
    rarities: ['uncommon', 'rare'],
    damageMult: 1.07,
    critDelta: 0.03,
    poiseMult: 1.05,
    salvageMult: 1.22,
    grantElement: 'silver',
    elementBonus: 7,
    accentColor: 0xdbeeff,
    note: 'Silvered edge',
  },
  {
    name: 'Cursed',
    slug: 'cursed',
    rarities: ['rare', 'epic'],
    damageMult: 1.14,
    critDelta: 0.06,
    poiseMult: 1.10,
    salvageMult: 1.32,
    grantElement: 'abyssal',
    elementBonus: 9,
    accentColor: 0x8b6dff,
    note: 'Hex-etched fuller',
  },
  {
    name: 'Moon-Forged',
    slug: 'moon_forged',
    rarities: ['rare', 'epic'],
    damageMult: 1.12,
    critDelta: 0.08,
    poiseMult: 1.06,
    speedMult: 1.05,
    salvageMult: 1.38,
    grantElement: 'frost',
    elementBonus: 10,
    accentColor: 0x99ddff,
    note: 'Moon-chilled steel',
  },
  {
    name: 'Ancient',
    slug: 'ancient',
    rarities: ['epic', 'legendary'],
    damageMult: 1.19,
    critDelta: 0.05,
    poiseMult: 1.18,
    salvageMult: 1.48,
    note: 'Relic of the First Age',
  },
  {
    name: 'Abyssal',
    slug: 'abyssal',
    rarities: ['epic', 'legendary'],
    damageMult: 1.21,
    critDelta: 0.07,
    poiseMult: 1.14,
    salvageMult: 1.55,
    lifestealBonus: 3,
    grantElement: 'abyssal',
    elementBonus: 13,
    accentColor: 0xa855f7,
    note: 'Void-drenched edge (+3 HP on hit)',
  },
  {
    name: "Sovereign's",
    slug: 'sovereigns',
    rarities: ['legendary'],
    damageMult: 1.27,
    critDelta: 0.09,
    poiseMult: 1.22,
    speedMult: 1.04,
    salvageMult: 1.80,
    grantElement: 'ember',
    elementBonus: 16,
    accentColor: 0xff8c2b,
    note: 'Cinder-crowned relic',
  },
];

function rollWeightedRarity(tier: number, rng: SeededRNG): ItemRarity {
  const table = TIER_RARITY_WEIGHTS[tier] ?? TIER_RARITY_WEIGHTS[1];
  const roll = rng.next();
  let acc = 0;
  for (const [rarity, weight] of table) {
    acc += weight;
    if (roll <= acc) return rarity;
  }
  return table[table.length - 1]![0];
}

function formatPrefixedName(prefix: string, baseName: string): string {
  // Avoid redundant "Rusted Rusted Woodsman's Hatchet"
  if (baseName.toLowerCase().startsWith(prefix.toLowerCase() + ' ')) {
    return baseName;
  }
  if (baseName.startsWith('Rusted ')) {
    return `${prefix} ${baseName.slice('Rusted '.length)}`;
  }
  return `${prefix} ${baseName}`;
}

export function rollEnemyWeaponDrop(
  dangerTier: number,
  rng?: SeededRNG,
  guaranteedRarity?: ItemRarity,
): WeaponDef {
  const rand =
    rng ??
    new SeededRNG(((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0) || 1);

  const tier = Math.max(1, Math.min(5, Math.round(dangerTier)));
  const rolledRarity = guaranteedRarity ?? rollWeightedRarity(tier, rand);
  const rolledRank = RARITY_RANK[rolledRarity];

  const tierIds = (TIER_BASE_POOLS[tier] ?? TIER_BASE_POOLS[1]).filter(
    (id) => !BOSS_ONLY_IDS.has(id) && Boolean(WEAPON_CATALOG[id]),
  );

  // Prefer base weapons whose natural rarity does not exceed the rolled rarity
  const compatible = tierIds.filter(
    (id) => RARITY_RANK[WEAPON_CATALOG[id]!.rarity] <= rolledRank,
  );
  const pool =
    compatible.length > 0
      ? compatible
      : tierIds.length > 0
        ? tierIds
        : Object.keys(WEAPON_CATALOG).filter((id) => !BOSS_ONLY_IDS.has(id));

  const pickedId = rand.pick(pool);
  const base = WEAPON_CATALOG[pickedId] ?? WEAPON_CATALOG.cursed_iron_longsword;
  const clone = cloneWeaponDef(base, true);

  // If rarity wasn't explicitly forced, never downgrade below the base weapon's native rarity
  const finalRarity: ItemRarity =
    guaranteedRarity !== undefined
      ? guaranteedRarity
      : RARITY_ORDER[Math.max(rolledRank, RARITY_RANK[base.rarity])]!;

  const finalRank = RARITY_RANK[finalRarity];
  const baseRank = RARITY_RANK[base.rarity];
  const rarityDelta = finalRank - baseRank;

  const eligiblePrefixes = GOTHIC_PREFIXES.filter((p) =>
    p.rarities.includes(finalRarity),
  );
  const prefixRule =
    eligiblePrefixes.length > 0
      ? rand.pick(eligiblePrefixes)
      : GOTHIC_PREFIXES[0]!;

  // Small natural roll variance so duplicate drops feel distinct
  const variance = rand.range(0.96, 1.06);

  // Rarity scaling relative to base rarity
  const rarityDmgScale = Math.pow(1.13, rarityDelta);
  const rarityPoiseScale = Math.pow(1.10, rarityDelta);
  const rarityCritBonus = rarityDelta * 0.025;
  const raritySalvageScale = Math.pow(1.42, Math.max(-1, rarityDelta));

  const stats: WeaponStats = clone.stats;
  stats.damage = Math.max(
    12,
    Math.round(stats.damage * rarityDmgScale * prefixRule.damageMult * variance),
  );
  stats.poiseDamage = Math.max(
    8,
    Math.round(stats.poiseDamage * rarityPoiseScale * prefixRule.poiseMult),
  );
  stats.critChance = Number(
    Math.max(
      0.03,
      Math.min(0.58, stats.critChance + rarityCritBonus + prefixRule.critDelta),
    ).toFixed(3),
  );

  if (prefixRule.speedMult !== undefined) {
    stats.speed = Number(
      Math.max(0.65, Math.min(1.65, stats.speed * prefixRule.speedMult)).toFixed(2),
    );
  }
  if (prefixRule.staminaMult !== undefined) {
    stats.staminaCost = Math.max(7, Math.round(stats.staminaCost * prefixRule.staminaMult));
    stats.heavyStaminaCost = Math.max(
      14,
      Math.round(stats.heavyStaminaCost * prefixRule.staminaMult),
    );
  }
  if (prefixRule.lifestealBonus !== undefined && prefixRule.lifestealBonus > 0) {
    stats.lifesteal = (stats.lifesteal ?? 0) + prefixRule.lifestealBonus;
  }

  // Elemental infusion or strengthening
  if (prefixRule.grantElement && prefixRule.elementBonus) {
    if (stats.element === 'none') {
      stats.element = prefixRule.grantElement;
      stats.elementDamage = Math.round(
        prefixRule.elementBonus * Math.max(0.85, 1 + rarityDelta * 0.18),
      );
      if (prefixRule.accentColor !== undefined) {
        clone.accentColor = prefixRule.accentColor;
      }
    } else {
      stats.elementDamage = Math.round(
        (stats.elementDamage ?? 8) + prefixRule.elementBonus * 0.6,
      );
    }
  } else if (stats.element !== 'none' && rarityDelta > 0) {
    stats.elementDamage = Math.round(
      (stats.elementDamage ?? 8) * Math.pow(1.12, rarityDelta),
    );
  }

  clone.id = `${base.baseId}_${prefixRule.slug}_${finalRarity}`;
  clone.baseId = base.baseId;
  clone.rarity = finalRarity;
  clone.prefix = prefixRule.name;
  clone.name = formatPrefixedName(prefixRule.name, base.name);
  clone.salvageXp = Math.max(
    25,
    Math.round(
      base.salvageXp *
        raritySalvageScale *
        prefixRule.salvageMult *
        (1 + (tier - 1) * 0.1),
    ),
  );

  if (prefixRule.note) {
    const elemTag =
      stats.element !== 'none' && stats.elementDamage
        ? ` (+${stats.elementDamage} ${capitalize(stats.element)})`
        : '';
    clone.specialDesc = `${prefixRule.note}${elemTag}. ${base.specialDesc ?? ''}`.trim();
  }

  return clone;
}

function capitalize(word: string): string {
  return word.length > 0 ? word[0]!.toUpperCase() + word.slice(1) : word;
}

// ============================================================================
// 4. PS1/PS2 LOW-POLY 3D WEAPON MESH BUILDER
//    Orientation convention:
//      - Grip sits at (0, 0, 0)
//      - Blade / shaft extends UP along +Y (1.1 daggers .. 2.6 polearms/greatswords)
//      - Cutting edge faces +Z (forward)
// ============================================================================

interface BladeRing {
  front: [number, number, number];
  back: [number, number, number];
  ridge: [number, number, number];
  halfWidth: number;
}

interface VerticalSlice {
  y: number;
  zBack: number;
  zFront: number;
  halfWidth: number;
  zRidge?: number;
}

function makeLambert(
  color: number,
  emissive = 0x000000,
  emissiveIntensity = 0,
  extra?: Partial<THREE.MeshLambertMaterialParameters>,
): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    color,
    emissive,
    emissiveIntensity,
    flatShading: true,
    ...extra,
  });
  applyPS1Material(mat);
  return mat;
}

function makeGlow(
  color: number,
  opacity = 1,
  transparent = false,
): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: transparent || opacity < 1,
    opacity,
    side: transparent ? THREE.DoubleSide : THREE.FrontSide,
  });
  applyPS1Material(mat);
  return mat;
}

function pushTri(
  positions: number[],
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  c: readonly [number, number, number],
): void {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const acx = c[0] - a[0];
  const acy = c[1] - a[1];
  const acz = c[2] - a[2];
  const cx = aby * acz - abz * acy;
  const cy = abz * acx - abx * acz;
  const cz = abx * acy - aby * acx;
  if (cx * cx + cy * cy + cz * cz < 1e-11) return;
  positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
}

/**
 * Builds a razor-sharp 4-facet diamond cross-section blade along an arbitrary
 * sequence of 3D rings. Outward normals are guaranteed for both vertical blades
 * (+Y, front +Z) and forward-sweeping scythe blades (+Z, inner edge -Y).
 */
function createLoftedBladeGeometry(
  rings: readonly BladeRing[],
  capStart = true,
  capEnd = false,
): THREE.BufferGeometry {
  const pos: number[] = [];

  const toVerts = (r: BladeRing) => {
    const F: [number, number, number] = r.front;
    const B: [number, number, number] = r.back;
    const R: [number, number, number] = [
      r.ridge[0] + r.halfWidth,
      r.ridge[1],
      r.ridge[2],
    ];
    const L: [number, number, number] = [
      r.ridge[0] - r.halfWidth,
      r.ridge[1],
      r.ridge[2],
    ];
    return { F, R, B, L };
  };

  for (let i = 0; i < rings.length - 1; i++) {
    const a = toVerts(rings[i]!);
    const b = toVerts(rings[i + 1]!);

    // Front-Right
    pushTri(pos, a.F, a.R, b.R);
    pushTri(pos, a.F, b.R, b.F);
    // Back-Right
    pushTri(pos, a.R, a.B, b.B);
    pushTri(pos, a.R, b.B, b.R);
    // Back-Left
    pushTri(pos, a.B, a.L, b.L);
    pushTri(pos, a.B, b.L, b.B);
    // Front-Left
    pushTri(pos, a.L, a.F, b.F);
    pushTri(pos, a.L, b.F, b.L);
  }

  if (capStart && rings.length > 0) {
    const s = toVerts(rings[0]!);
    pushTri(pos, s.F, s.L, s.R);
    pushTri(pos, s.L, s.B, s.R);
  }

  if (capEnd && rings.length > 0) {
    const e = toVerts(rings[rings.length - 1]!);
    pushTri(pos, e.F, e.R, e.L);
    pushTri(pos, e.L, e.R, e.B);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function createVerticalBladeGeometry(
  slices: readonly VerticalSlice[],
  capBottom = true,
): THREE.BufferGeometry {
  const rings: BladeRing[] = slices.map((s) => {
    const zMid = s.zRidge ?? (s.zBack + s.zFront) * 0.5;
    return {
      front: [0, s.y, s.zFront],
      back: [0, s.y, s.zBack],
      ridge: [0, s.y, zMid],
      halfWidth: s.halfWidth,
    };
  });
  return createLoftedBladeGeometry(rings, capBottom, false);
}

/**
 * Extrudes a 2D silhouette defined in (zForward, yUp) into the YZ plane with
 * thickness centered along X and low-poly beveled cutting edges.
 */
function createYZPlateGeometry(
  pointsZY: readonly [number, number][],
  thickness: number,
  bevelSize = 0.016,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  pointsZY.forEach(([z, y], idx) => {
    if (idx === 0) shape.moveTo(z, y);
    else shape.lineTo(z, y);
  });
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: bevelSize > 0,
    bevelThickness: thickness * 0.45,
    bevelSize,
    bevelSegments: 1,
    curveSegments: 2,
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateY(-Math.PI * 0.5);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function addCylinder(
  group: THREE.Group,
  rTop: number,
  rBot: number,
  height: number,
  yCenter: number,
  mat: THREE.Material,
  radialSegs = 6,
  zOffset = 0,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(rTop, rBot, height, radialSegs),
    mat,
  );
  mesh.position.set(0, yCenter, zOffset);
  group.add(mesh);
  return mesh;
}

function addBox(
  group: THREE.Group,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}

function addOctaCrystal(
  group: THREE.Group,
  radius: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  scaleY = 1.4,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(radius, 0), mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(1, scaleY, 1);
  group.add(mesh);
  return mesh;
}

function addGripRings(
  group: THREE.Group,
  yStart: number,
  yEnd: number,
  count: number,
  radius: number,
  mat: THREE.Material,
): void {
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const y = yStart + (yEnd - yStart) * t;
    addCylinder(group, radius, radius, 0.024, y, mat, 6);
  }
}

function addRunicStrip(
  group: THREE.Group,
  yBottom: number,
  yTop: number,
  zCenter: number,
  widthX: number,
  depthZ: number,
  color: number,
): void {
  const glowMat = makeGlow(color);
  addBox(
    group,
    widthX,
    yTop - yBottom,
    depthZ,
    0,
    (yBottom + yTop) * 0.5,
    zCenter,
    glowMat,
  );
}

// ============================================================================
// INDIVIDUAL BESPOKE 3D MODEL BUILDERS (ALL 20 STYLES)
// ============================================================================

function buildCursedIronLongsword(group: THREE.Group, accent: number): void {
  const darkIron = makeLambert(0x3a3e48);
  const forgedBlade = makeLambert(0x525866);
  const leather = makeLambert(0x2d211b);
  const runeGlow = makeGlow(accent);

  // Leather grip centered around y = 0
  addCylinder(group, 0.032, 0.035, 0.36, 0.0, leather, 6);
  addGripRings(group, -0.14, 0.14, 4, 0.038, darkIron);

  // Octagonal battered iron pommel
  addOctaCrystal(group, 0.062, 0, -0.22, 0, darkIron, 0.9);
  addOctaCrystal(group, 0.03, 0, -0.22, 0.045, runeGlow, 1.0);

  // Gothic arched crossguard (wider in Z to defend the cutting plane)
  const guardGeo = createYZPlateGeometry(
    [
      [-0.24, 0.19],
      [-0.14, 0.24],
      [0.0, 0.22],
      [0.14, 0.24],
      [0.24, 0.19],
      [0.20, 0.16],
      [0.0, 0.17],
      [-0.20, 0.16],
    ],
    0.042,
    0.012,
  );
  group.add(new THREE.Mesh(guardGeo, darkIron));

  // Chipped broad dark-iron blade (+Y up to 1.78, cutting edge +Z)
  const bladeGeo = createVerticalBladeGeometry([
    { y: 0.21, zBack: -0.068, zFront: 0.072, halfWidth: 0.024 },
    { y: 0.58, zBack: -0.062, zFront: 0.066, halfWidth: 0.021 },
    // Subtle battle chip along +Z cutting edge
    { y: 0.65, zBack: -0.061, zFront: 0.052, halfWidth: 0.019 },
    { y: 0.72, zBack: -0.060, zFront: 0.063, halfWidth: 0.020 },
    { y: 1.38, zBack: -0.044, zFront: 0.048, halfWidth: 0.015 },
    { y: 1.62, zBack: -0.026, zFront: 0.030, halfWidth: 0.010 },
    { y: 1.78, zBack: 0.0, zFront: 0.0, halfWidth: 0.0 },
  ]);
  group.add(new THREE.Mesh(bladeGeo, forgedBlade));

  // Faint cursed cyan-violet rune etched near the lower fuller
  addRunicStrip(group, 0.34, 0.84, 0.0, 0.045, 0.016, accent);
  addOctaCrystal(group, 0.026, 0, 0.34, 0, runeGlow, 1.5);
  addOctaCrystal(group, 0.020, 0, 0.86, 0, runeGlow, 1.5);
}

function buildWoodsmansHatchet(group: THREE.Group, accent: number): void {
  const ashWood = makeLambert(0x523927);
  const wrap = makeLambert(0x2e231c);
  const rustedIron = makeLambert(0x594a44);
  const rustTrim = makeLambert(accent);

  // Rough ash haft (y: -0.22..1.32)
  addCylinder(group, 0.034, 0.038, 1.52, 0.54, ashWood, 6);
  addCylinder(group, 0.042, 0.042, 0.28, 0.0, wrap, 6);
  addCylinder(group, 0.044, 0.036, 0.06, -0.22, rustedIron, 6);
  addCylinder(group, 0.044, 0.042, 0.08, 1.31, rustedIron, 6);

  // Single-bearded rusted hatchet head (+Z edge, -Z poll)
  const headGeo = createYZPlateGeometry(
    [
      [-0.12, 1.12],
      [-0.12, 1.27],
      [0.08, 1.28],
      [0.34, 1.34],
      [0.38, 1.16],
      [0.32, 0.90],
      [0.14, 0.95],
      [0.04, 1.09],
    ],
    0.045,
    0.018,
  );
  group.add(new THREE.Mesh(headGeo, rustedIron));

  // Rust edge band near cutting face
  addBox(group, 0.042, 0.34, 0.04, 0, 1.12, 0.33, rustTrim);
}

function buildBoneKris(group: THREE.Group, accent: number): void {
  const leather = makeLambert(0x2a1d17);
  const bone = makeLambert(accent);
  const darkBone = makeLambert(0x9a8c76);
  const bloodStain = makeLambert(0x5c1a1a);

  // Short wrapped grip (y: -0.16..0.14)
  addCylinder(group, 0.026, 0.028, 0.30, -0.01, leather, 6);
  addOctaCrystal(group, 0.044, 0, -0.18, 0, bone, 0.85);

  // Curved rib-bone guard
  const guardGeo = createYZPlateGeometry(
    [
      [-0.13, 0.12],
      [0.0, 0.18],
      [0.16, 0.15],
      [0.14, 0.11],
      [0.0, 0.13],
      [-0.11, 0.09],
    ],
    0.032,
    0.010,
  );
  group.add(new THREE.Mesh(guardGeo, darkBone));

  // Wavy serpentine bone kris blade (y: 0.16..1.14)
  const slices: VerticalSlice[] = [];
  const steps = 11;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = 0.16 + t * 0.98;
    const wave = Math.sin(t * Math.PI * 3.2) * 0.034 * (1 - t * 0.65);
    const width = (1 - t) * 0.056;
    const thick = (1 - t) * 0.018;
    slices.push({
      y,
      zBack: wave - width * 0.65,
      zFront: wave + width * 1.15,
      halfWidth: thick,
      zRidge: wave,
    });
  }
  group.add(new THREE.Mesh(createVerticalBladeGeometry(slices), bone));

  // Dried crimson root accent near guard
  addBox(group, 0.034, 0.16, 0.055, 0, 0.28, 0.02, bloodStain);
}

function buildGravekeepersCleaver(group: THREE.Group, accent: number): void {
  const haftWood = makeLambert(0x3a2a21);
  const iron = makeLambert(0x454952);
  const edgeSteel = makeLambert(0x707682);
  const blood = makeLambert(accent);

  // Heavy iron-banded shaft (y: -0.26..1.58)
  addCylinder(group, 0.038, 0.042, 1.80, 0.64, haftWood, 6);
  addGripRings(group, -0.18, 0.18, 5, 0.046, iron);
  addCylinder(group, 0.052, 0.046, 0.12, 0.88, iron, 6);
  addCylinder(group, 0.050, 0.034, 0.09, -0.27, iron, 6);

  // Broad rectangular butcher cleaver blade extending forward (+Z)
  const bladeGeo = createYZPlateGeometry(
    [
      [-0.04, 0.86],
      [-0.05, 1.62],
      [0.36, 1.64],
      [0.42, 1.50],
      [0.40, 1.24],
      [0.34, 1.19], // wicked butcher notch
      [0.40, 1.12],
      [0.37, 0.86],
      [0.06, 0.84],
    ],
    0.038,
    0.016,
  );
  group.add(new THREE.Mesh(bladeGeo, iron));

  // Reinforced spine bar + rivets + bloodstained front edge
  addBox(group, 0.064, 0.78, 0.06, 0, 1.25, -0.02, edgeSteel);
  addBox(group, 0.028, 0.70, 0.055, 0, 1.24, 0.37, blood);
  for (const ry of [0.98, 1.24, 1.50]) {
    addBox(group, 0.08, 0.036, 0.036, 0, ry, 0.06, edgeSteel);
  }
}

function buildWatchmansHalberd(group: THREE.Group, accent: number): void {
  const oak = makeLambert(0x473322);
  const iron = makeLambert(0x4d5460);
  const steel = makeLambert(accent);
  const leather = makeLambert(0x271e19);

  // Long polearm shaft (y: -0.55..2.02)
  addCylinder(group, 0.034, 0.036, 2.55, 0.73, oak, 6);
  addCylinder(group, 0.040, 0.040, 0.42, 0.0, leather, 6);
  // Butt spike
  const buttSpike = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.22, 5), iron);
  buttSpike.rotation.x = Math.PI;
  buttSpike.position.set(0, -0.65, 0);
  group.add(buttSpike);

  // Socket sleeve
  addCylinder(group, 0.046, 0.044, 0.42, 1.88, iron, 6);

  // Forward crescent axe blade (+Z)
  const axeGeo = createYZPlateGeometry(
    [
      [0.03, 1.78],
      [0.03, 2.12],
      [0.34, 2.24],
      [0.44, 2.02],
      [0.38, 1.74],
      [0.24, 1.66],
      [0.14, 1.79],
    ],
    0.030,
    0.015,
  );
  group.add(new THREE.Mesh(axeGeo, steel));

  // Rear armor-piercing fluke (-Z)
  const flukeGeo = createYZPlateGeometry(
    [
      [-0.03, 1.90],
      [-0.03, 2.04],
      [-0.28, 1.94],
      [-0.24, 1.88],
    ],
    0.028,
    0.010,
  );
  group.add(new THREE.Mesh(flukeGeo, iron));

  // Top quadrangular spear spike (y: 2.05..2.54)
  const spikeGeo = createVerticalBladeGeometry([
    { y: 2.04, zBack: -0.042, zFront: 0.042, halfWidth: 0.024 },
    { y: 2.24, zBack: -0.034, zFront: 0.034, halfWidth: 0.018 },
    { y: 2.54, zBack: 0.0, zFront: 0.0, halfWidth: 0.0 },
  ]);
  group.add(new THREE.Mesh(spikeGeo, steel));
}

function buildHuntersFalchion(group: THREE.Group, accent: number): void {
  const leather = makeLambert(0x28211a);
  const bronze = makeLambert(0x6b5c42);
  const bladeSteel = makeLambert(0x6c757d);
  const patina = makeLambert(accent);

  // Grip & angled pommel
  addCylinder(group, 0.030, 0.032, 0.34, 0.0, leather, 6);
  addOctaCrystal(group, 0.050, 0, -0.20, -0.015, bronze, 0.9);

  // Hooked knuckle-bow guard curving forward (+Z)
  const guardGeo = createYZPlateGeometry(
    [
      [-0.12, 0.17],
      [0.0, 0.21],
      [0.19, 0.20],
      [0.21, 0.04],
      [0.16, -0.10],
      [0.12, -0.08],
      [0.15, 0.05],
      [0.13, 0.15],
      [-0.10, 0.14],
    ],
    0.030,
    0.008,
  );
  group.add(new THREE.Mesh(guardGeo, bronze));

  // Single-edged curved falchion flaring near clipped tip (y: 0.20..1.74)
  const bladeGeo = createVerticalBladeGeometry([
    { y: 0.19, zBack: -0.038, zFront: 0.052, halfWidth: 0.018, zRidge: -0.01 },
    { y: 0.65, zBack: -0.048, zFront: 0.068, halfWidth: 0.018, zRidge: -0.015 },
    { y: 1.15, zBack: -0.068, zFront: 0.105, halfWidth: 0.017, zRidge: -0.028 },
    { y: 1.48, zBack: -0.095, zFront: 0.122, halfWidth: 0.015, zRidge: -0.045 },
    { y: 1.66, zBack: -0.122, zFront: 0.055, halfWidth: 0.010, zRidge: -0.065 },
    { y: 1.75, zBack: -0.115, zFront: -0.105, halfWidth: 0.0, zRidge: -0.11 },
  ]);
  group.add(new THREE.Mesh(bladeGeo, bladeSteel));

  // Patina fuller accent along spine
  addBox(group, 0.038, 0.82, 0.020, 0, 0.85, -0.038, patina);
}

function buildIronFlangedMace(group: THREE.Group, accent: number): void {
  const darkIron = makeLambert(0x3f434c);
  const steel = makeLambert(0x69707d);
  const brass = makeLambert(accent);
  const grip = makeLambert(0x281f1a);

  // Heavy steel-shod haft (y: -0.25..1.58)
  addCylinder(group, 0.033, 0.036, 1.56, 0.56, darkIron, 6);
  addCylinder(group, 0.040, 0.040, 0.36, 0.0, grip, 6);
  addCylinder(group, 0.046, 0.046, 0.05, 0.20, brass, 6);
  addCylinder(group, 0.046, 0.046, 0.05, -0.20, brass, 6);
  addOctaCrystal(group, 0.056, 0, -0.27, 0, darkIron, 1.0);

  // Brass collar & iron mace core
  addCylinder(group, 0.054, 0.042, 0.12, 1.15, brass, 6);
  addCylinder(group, 0.064, 0.060, 0.44, 1.42, darkIron, 6);

  // Six sharpened gothic flanges around the mace head
  const flangeCount = 6;
  const flangeShape = createYZPlateGeometry(
    [
      [0.04, 1.19],
      [0.14, 1.27],
      [0.21, 1.44],
      [0.16, 1.62],
      [0.04, 1.65],
    ],
    0.022,
    0.008,
  );
  for (let i = 0; i < flangeCount; i++) {
    const flange = new THREE.Mesh(flangeShape, i === 0 ? steel : darkIron);
    flange.rotation.y = (i * Math.PI * 2) / flangeCount;
    group.add(flange);
  }

  // Crown thrusting finial spike (y: 1.64..1.86)
  const topSpike = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.24, 6), steel);
  topSpike.position.set(0, 1.75, 0);
  group.add(topSpike);
}

function buildChapelSilverBlade(group: THREE.Group, accent: number): void {
  const silver = makeLambert(0xcad5e2, accent, 0.14);
  const brightSilver = makeLambert(0xe5f0fa, accent, 0.22);
  const wrap = makeLambert(0x2a3140);
  const glow = makeGlow(accent);

  // Grip & filigree pommel
  addCylinder(group, 0.030, 0.032, 0.36, 0.0, wrap, 6);
  addGripRings(group, -0.14, 0.14, 4, 0.036, silver);
  addOctaCrystal(group, 0.058, 0, -0.23, 0, silver, 1.2);
  addOctaCrystal(group, 0.032, 0, -0.23, 0.04, glow, 1.3);

  // Winged cathedral crossguard
  const guardGeo = createYZPlateGeometry(
    [
      [-0.28, 0.25],
      [-0.16, 0.24],
      [0.0, 0.28],
      [0.16, 0.24],
      [0.28, 0.25],
      [0.22, 0.17],
      [0.0, 0.16],
      [-0.22, 0.17],
    ],
    0.044,
    0.012,
  );
  group.add(new THREE.Mesh(guardGeo, silver));
  // Blessed crystal at crossguard heart
  addOctaCrystal(group, 0.046, 0, 0.22, 0, glow, 1.35);

  // Gleaming consecrated silver blade (y: 0.24..1.86)
  const bladeGeo = createVerticalBladeGeometry([
    { y: 0.23, zBack: -0.068, zFront: 0.068, halfWidth: 0.023 },
    { y: 0.56, zBack: -0.060, zFront: 0.060, halfWidth: 0.020 },
    { y: 1.44, zBack: -0.040, zFront: 0.040, halfWidth: 0.014 },
    { y: 1.68, zBack: -0.024, zFront: 0.024, halfWidth: 0.009 },
    { y: 1.86, zBack: 0.0, zFront: 0.0, halfWidth: 0.0 },
  ]);
  group.add(new THREE.Mesh(bladeGeo, brightSilver));

  // Luminous sacred fuller line
  addRunicStrip(group, 0.36, 1.32, 0.0, 0.044, 0.016, accent);
}

function buildGallowsGreataxe(group: THREE.Group, accent: number): void {
  const darkOak = makeLambert(0x2c1e18);
  const blackIron = makeLambert(0x31343c);
  const edgeSteel = makeLambert(0x636975);
  const bloodRune = makeGlow(accent);

  // Massive two-handed iron-bound haft (y: -0.35..2.22)
  addCylinder(group, 0.044, 0.048, 2.52, 0.92, darkOak, 6);
  addGripRings(group, -0.26, 0.32, 6, 0.056, blackIron);
  // Heavy iron collars & pommel skull-cap
  addCylinder(group, 0.060, 0.058, 0.14, 1.35, blackIron, 6);
  addCylinder(group, 0.062, 0.058, 0.14, 2.16, blackIron, 6);
  addOctaCrystal(group, 0.075, 0, -0.37, 0, blackIron, 1.1);

  // Hanging iron chain links near collar
  for (let i = 0; i < 3; i++) {
    addBox(group, 0.036, 0.075, 0.036, 0.06, 1.24 - i * 0.08, -0.03, edgeSteel);
  }

  // Enormous forward twin-bearded executioner axe head (+Z)
  const frontBladeGeo = createYZPlateGeometry(
    [
      [0.04, 1.56],
      [0.04, 2.08],
      [0.24, 2.16],
      [0.54, 2.28],
      [0.64, 2.04],
      [0.62, 1.66],
      [0.50, 1.36],
      [0.30, 1.44],
      [0.22, 1.58],
    ],
    0.046,
    0.022,
  );
  group.add(new THREE.Mesh(frontBladeGeo, blackIron));

  // Rear counter-hook beard & spike (-Z)
  const rearHookGeo = createYZPlateGeometry(
    [
      [-0.04, 1.66],
      [-0.04, 2.04],
      [-0.30, 2.14],
      [-0.38, 1.98],
      [-0.24, 1.84],
      [-0.34, 1.56],
      [-0.18, 1.64],
    ],
    0.038,
    0.016,
  );
  group.add(new THREE.Mesh(rearHookGeo, blackIron));

  // Top executioner finial spike
  const topSpike = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.24, 5), edgeSteel);
  topSpike.position.set(0, 2.34, 0);
  group.add(topSpike);

  // Crimson blood-rune channels on axe cheek
  addBox(group, 0.082, 0.44, 0.028, 0, 1.82, 0.36, bloodRune);
  addOctaCrystal(group, 0.042, 0, 1.82, 0.20, bloodRune, 1.6);
}

function buildMireFangSpear(group: THREE.Group, accent: number): void {
  const bogWood = makeLambert(0x2d3326);
  const darkIron = makeLambert(0x3a433e);
  const venomMetal = makeLambert(0x2e6e48, accent, 0.28);
  const venomGlow = makeGlow(accent);

  // Gnarled bog-wood pole (y: -0.55..1.90)
  addCylinder(group, 0.032, 0.036, 2.45, 0.68, bogWood, 6);
  addGripRings(group, -0.22, 0.22, 5, 0.040, darkIron);
  // Butt counterweight
  const butt = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.18, 5), darkIron);
  butt.rotation.x = Math.PI;
  butt.position.set(0, -0.64, 0);
  group.add(butt);

  // Barbed bog-iron collar & twin swept lugs
  addCylinder(group, 0.046, 0.042, 0.16, 1.90, darkIron, 6);
  const lugGeo = createYZPlateGeometry(
    [
      [-0.22, 1.84],
      [-0.04, 1.96],
      [0.04, 1.96],
      [0.24, 1.82],
      [0.16, 1.78],
      [0.0, 1.88],
      [-0.14, 1.79],
    ],
    0.030,
    0.010,
  );
  group.add(new THREE.Mesh(lugGeo, darkIron));

  // Serrated emerald-venom fang spearhead (y: 1.94..2.58)
  const spearGeo = createVerticalBladeGeometry([
    { y: 1.94, zBack: -0.056, zFront: 0.068, halfWidth: 0.024 },
    { y: 2.08, zBack: -0.072, zFront: 0.092, halfWidth: 0.024 },
    { y: 2.18, zBack: -0.048, zFront: 0.062, halfWidth: 0.020 },
    { y: 2.30, zBack: -0.058, zFront: 0.074, halfWidth: 0.017 },
    { y: 2.44, zBack: -0.028, zFront: 0.036, halfWidth: 0.011 },
    { y: 2.58, zBack: 0.0, zFront: 0.008, halfWidth: 0.0 },
  ]);
  group.add(new THREE.Mesh(spearGeo, venomMetal));

  // Glowing emerald venom core & droplets
  addRunicStrip(group, 2.00, 2.44, 0.008, 0.048, 0.020, accent);
  addOctaCrystal(group, 0.036, 0, 1.96, 0.0, venomGlow, 1.5);
}

function buildDrownedClaymore(group: THREE.Group, accent: number): void {
  const soakedLeather = makeLambert(0x212928);
  const corrodedIron = makeLambert(0x465252);
  const rustBlade = makeLambert(0x525d5e);
  const verdigris = makeLambert(accent);

  // Two-handed hilt (y: -0.36..0.24)
  addCylinder(group, 0.036, 0.038, 0.56, -0.06, soakedLeather, 6);
  addGripRings(group, -0.28, 0.16, 5, 0.044, corrodedIron);
  addOctaCrystal(group, 0.072, 0, -0.38, 0, corrodedIron, 0.95);

  // Classic V-angled Scottish claymore crossguard with quatrefoil tips
  const guardGeo = createYZPlateGeometry(
    [
      [-0.36, 0.36],
      [-0.32, 0.39],
      [-0.04, 0.27],
      [0.04, 0.27],
      [0.32, 0.39],
      [0.36, 0.36],
      [0.33, 0.31],
      [0.05, 0.20],
      [-0.05, 0.20],
      [-0.33, 0.31],
    ],
    0.048,
    0.012,
  );
  group.add(new THREE.Mesh(guardGeo, corrodedIron));
  addOctaCrystal(group, 0.046, 0, 0.36, 0.35, verdigris, 1.0);
  addOctaCrystal(group, 0.046, 0, 0.36, -0.35, verdigris, 1.0);

  // Massive broad greatsword blade (y: 0.24..2.36)
  const bladeGeo = createVerticalBladeGeometry([
    { y: 0.24, zBack: -0.102, zFront: 0.104, halfWidth: 0.032 },
    { y: 0.92, zBack: -0.095, zFront: 0.098, halfWidth: 0.028 },
    { y: 1.65, zBack: -0.080, zFront: 0.084, halfWidth: 0.024 },
    { y: 2.08, zBack: -0.056, zFront: 0.060, halfWidth: 0.016 },
    { y: 2.36, zBack: 0.0, zFront: 0.0, halfWidth: 0.0 },
  ]);
  group.add(new THREE.Mesh(bladeGeo, rustBlade));

  // Barnacle & verdigris sea-moss clusters clinging to the blade
  const barnacles: readonly [number, number, number, number][] = [
    [0.024, 0.44, 0.04, 0.032],
    [-0.024, 0.56, -0.03, 0.028],
    [0.022, 1.06, -0.04, 0.030],
    [-0.020, 1.38, 0.03, 0.025],
    [0.018, 1.72, -0.02, 0.022],
  ];
  for (const [bx, by, bz, r] of barnacles) {
    addOctaCrystal(group, r, bx, by, bz, verdigris, 0.85);
  }
}

function buildWitchIronScythe(group: THREE.Group, accent: number): void {
  const charredWood = makeLambert(0x251e28);
  const witchIron = makeLambert(0x302b3a, accent, 0.15);
  const glow = makeGlow(accent);

  // Crooked dark snath shaft (y: -0.52..2.22)
  addCylinder(group, 0.032, 0.036, 1.50, 0.22, charredWood, 6);
  const upperSnath = new THREE.Mesh(
    new THREE.CylinderGeometry(0.034, 0.032, 1.32, 6),
    charredWood,
  );
  upperSnath.position.set(0, 1.56, -0.04);
  upperSnath.rotation.x = -0.06;
  group.add(upperSnath);

  // Occult iron collars & dangling shard
  addGripRings(group, -0.20, 0.24, 5, 0.042, witchIron);
  addCylinder(group, 0.048, 0.044, 0.20, 2.14, witchIron, 6, -0.06);
  addOctaCrystal(group, 0.042, 0, 1.92, -0.14, glow, 1.6);
  const buttSpike = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.22, 5), witchIron);
  buttSpike.rotation.x = Math.PI;
  buttSpike.position.set(0, -0.62, 0);
  group.add(buttSpike);

  // Rear counter-spike (-Z)
  const rearSpike = createYZPlateGeometry(
    [
      [-0.08, 2.10],
      [-0.08, 2.24],
      [-0.36, 2.28],
      [-0.28, 2.14],
    ],
    0.030,
    0.010,
  );
  group.add(new THREE.Mesh(rearSpike, witchIron));

  // Sweeping curved witch-iron crescent scythe blade arching forward (+Z)
  const scytheRings: BladeRing[] = [
    { front: [0, 2.02, -0.02], back: [0, 2.26, -0.04], ridge: [0, 2.16, -0.03], halfWidth: 0.026 },
    { front: [0, 2.04, 0.26], back: [0, 2.29, 0.28], ridge: [0, 2.19, 0.27], halfWidth: 0.024 },
    { front: [0, 1.98, 0.56], back: [0, 2.21, 0.62], ridge: [0, 2.12, 0.59], halfWidth: 0.020 },
    { front: [0, 1.85, 0.84], back: [0, 2.04, 0.94], ridge: [0, 1.96, 0.89], halfWidth: 0.015 },
    { front: [0, 1.66, 1.04], back: [0, 1.79, 1.14], ridge: [0, 1.74, 1.09], halfWidth: 0.009 },
    { front: [0, 1.46, 1.14], back: [0, 1.46, 1.14], ridge: [0, 1.46, 1.14], halfWidth: 0.0 },
  ];
  group.add(new THREE.Mesh(createLoftedBladeGeometry(scytheRings, true, false), witchIron));

  // Glowing abyssal rune line along the concave inner crescent
  const edgeGlowRings: BladeRing[] = [
    { front: [0, 2.00, 0.06], back: [0, 2.06, 0.06], ridge: [0, 2.03, 0.06], halfWidth: 0.018 },
    { front: [0, 2.01, 0.34], back: [0, 2.07, 0.35], ridge: [0, 2.04, 0.34], halfWidth: 0.016 },
    { front: [0, 1.92, 0.64], back: [0, 1.98, 0.67], ridge: [0, 1.95, 0.65], halfWidth: 0.013 },
    { front: [0, 1.75, 0.92], back: [0, 1.80, 0.95], ridge: [0, 1.78, 0.93], halfWidth: 0.009 },
    { front: [0, 1.54, 1.10], back: [0, 1.54, 1.10], ridge: [0, 1.54, 1.10], halfWidth: 0.0 },
  ];
  group.add(new THREE.Mesh(createLoftedBladeGeometry(edgeGlowRings, false, false), glow));
}

function buildMireLordGlaive(group: THREE.Group, accent: number): void {
  const bogIron = makeLambert(0x2e3b35);
  const darkBronze = makeLambert(0x4b4a36);
  const glaiveSteel = makeLambert(0x3a5447, accent, 0.18);
  const venomGlow = makeGlow(accent);

  // Heavy ribbed bog-iron shaft (y: -0.60..1.72)
  addCylinder(group, 0.040, 0.044, 2.30, 0.56, bogIron, 6);
  addGripRings(group, -0.28, 0.28, 6, 0.050, darkBronze);
  // Heavy spiked butt counterweight
  const butt = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.28, 6), bogIron);
  butt.rotation.x = Math.PI;
  butt.position.set(0, -0.72, 0);
  group.add(butt);

  // Trophy flange collar
  addCylinder(group, 0.072, 0.052, 0.18, 1.66, darkBronze, 6);
  addOctaCrystal(group, 0.048, 0, 1.68, 0.08, venomGlow, 1.4);

  // Colossal sweeping curved glaive blade (y: 1.68..2.64, edge +Z)
  const bladeGeo = createVerticalBladeGeometry([
    { y: 1.68, zBack: -0.055, zFront: 0.115, halfWidth: 0.030, zRidge: 0.01 },
    { y: 1.92, zBack: -0.050, zFront: 0.165, halfWidth: 0.028, zRidge: 0.03 },
    { y: 2.18, zBack: -0.040, zFront: 0.215, halfWidth: 0.025, zRidge: 0.05 },
    { y: 2.40, zBack: -0.025, zFront: 0.225, halfWidth: 0.019, zRidge: 0.06 },
    { y: 2.55, zBack: 0.015, zFront: 0.155, halfWidth: 0.012, zRidge: 0.06 },
    { y: 2.66, zBack: 0.085, zFront: 0.095, halfWidth: 0.0, zRidge: 0.09 },
  ]);
  group.add(new THREE.Mesh(bladeGeo, glaiveSteel));

  // Serrated rot-crystals erupting from the spine (-Z) + glowing venom fuller
  for (const [cy, cz, sz] of [
    [1.86, -0.07, 0.044],
    [2.08, -0.065, 0.050],
    [2.30, -0.05, 0.042],
  ] as const) {
    const shard = addOctaCrystal(group, sz, 0, cy, cz, venomGlow, 1.8);
    shard.rotation.x = -0.55;
  }
  addRunicStrip(group, 1.78, 2.42, 0.085, 0.054, 0.024, accent);
}

function buildBarrowKingBroadsword(group: THREE.Group, accent: number): void {
  const royalSilver = makeLambert(0xbac9dc, accent, 0.16);
  const tarnishedGold = makeLambert(0x9a8453);
  const wrap = makeLambert(0x1e293b);
  const frostGlow = makeGlow(accent);

  // Royal hilt & sapphire frost-crystal pommel
  addCylinder(group, 0.032, 0.034, 0.38, 0.0, wrap, 6);
  addGripRings(group, -0.14, 0.14, 4, 0.039, tarnishedGold);
  addOctaCrystal(group, 0.062, 0, -0.24, 0, tarnishedGold, 1.0);
  addOctaCrystal(group, 0.045, 0, -0.28, 0, frostGlow, 1.4);

  // Crowned crossguard
  const guardGeo = createYZPlateGeometry(
    [
      [-0.30, 0.27],
      [-0.22, 0.22],
      [-0.12, 0.30],
      [0.0, 0.24],
      [0.12, 0.30],
      [0.22, 0.22],
      [0.30, 0.27],
      [0.24, 0.17],
      [0.0, 0.17],
      [-0.24, 0.17],
    ],
    0.050,
    0.012,
  );
  group.add(new THREE.Mesh(guardGeo, tarnishedGold));
  addOctaCrystal(group, 0.048, 0, 0.23, 0, frostGlow, 1.3);

  // Wide royal silver-frost broadsword blade (y: 0.24..1.94)
  const bladeGeo = createVerticalBladeGeometry([
    { y: 0.24, zBack: -0.082, zFront: 0.082, halfWidth: 0.026 },
    { y: 0.90, zBack: -0.074, zFront: 0.074, halfWidth: 0.023 },
    { y: 1.56, zBack: -0.058, zFront: 0.058, halfWidth: 0.018 },
    { y: 1.78, zBack: -0.036, zFront: 0.036, halfWidth: 0.012 },
    { y: 1.94, zBack: 0.0, zFront: 0.0, halfWidth: 0.0 },
  ]);
  group.add(new THREE.Mesh(bladeGeo, royalSilver));

  // Glacial frost fuller & jutting ice-shard accents
  addRunicStrip(group, 0.36, 1.56, 0.0, 0.052, 0.022, accent);
  const shardL = addOctaCrystal(group, 0.032, 0.035, 0.42, 0.04, frostGlow, 2.0);
  shardL.rotation.z = -0.35;
  const shardR = addOctaCrystal(group, 0.032, -0.035, 0.42, -0.04, frostGlow, 2.0);
  shardR.rotation.z = 0.35;
}

function buildPaleCrescentKatana(group: THREE.Group, accent: number): void {
  const silkWrap = makeLambert(0x1f2533);
  const ironTsuba = makeLambert(0x3a4352);
  const moonSteel = makeLambert(0xd6e6f5, accent, 0.20);
  const moonGlow = makeGlow(accent);

  // Long two-handed wrapped tsuka grip (y: -0.32..0.22)
  addCylinder(group, 0.026, 0.028, 0.54, -0.05, silkWrap, 6);
  addGripRings(group, -0.26, 0.16, 7, 0.031, moonGlow);
  addCylinder(group, 0.032, 0.030, 0.05, -0.33, ironTsuba, 6);

  // Circular moon-etched tsuba guard
  addCylinder(group, 0.095, 0.095, 0.024, 0.23, ironTsuba, 8);
  addCylinder(group, 0.102, 0.102, 0.012, 0.23, moonGlow, 8);

  // Graceful curved crescent katana blade (y: 0.24..2.04, sharp moonlit +Z edge)
  const slices: VerticalSlice[] = [];
  const segs = 10;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const y = 0.24 + t * 1.80;
    const curveZ = -t * t * 0.14; // graceful backward sweep, cutting edge faces +Z
    const chord = i === segs ? 0 : 0.068 * (1 - t * 0.42);
    const thick = i === segs ? 0 : 0.016 * (1 - t * 0.65);
    slices.push({
      y,
      zBack: curveZ - chord * 0.35,
      zFront: curveZ + chord * 0.72,
      halfWidth: thick,
      zRidge: curveZ - chord * 0.12,
    });
  }
  group.add(new THREE.Mesh(createVerticalBladeGeometry(slices), moonSteel));

  // Luminous pale moonbeam hamon edge strip along +Z
  const hamonSlices: VerticalSlice[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const y = 0.26 + t * 1.76;
    const curveZ = -t * t * 0.14;
    const chord = i === segs ? 0 : 0.068 * (1 - t * 0.42);
    const frontZ = curveZ + chord * 0.73;
    hamonSlices.push({
      y,
      zBack: frontZ - (i === segs ? 0 : 0.016),
      zFront: frontZ + (i === segs ? 0 : 0.004),
      halfWidth: i === segs ? 0 : 0.006,
    });
  }
  group.add(new THREE.Mesh(createVerticalBladeGeometry(hamonSlices, false), moonGlow));
}

function buildObsidianWarhammer(group: THREE.Group, accent: number): void {
  const blackIron = makeLambert(0x272630);
  const obsidian = makeLambert(0x1b1626, accent, 0.22);
  const ironCage = makeLambert(0x4a4c59);
  const runeGlow = makeGlow(accent);

  // Thick rune-banded iron haft (y: -0.40..2.18)
  addCylinder(group, 0.044, 0.048, 2.50, 0.85, blackIron, 6);
  addGripRings(group, -0.32, 0.34, 6, 0.056, ironCage);
  addOctaCrystal(group, 0.080, 0, -0.42, 0, blackIron, 1.1);
  addOctaCrystal(group, 0.042, 0, -0.48, 0, runeGlow, 1.2);

  // Monumental angular faceted obsidian monolith hammerhead (along Z)
  const headMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.22, 0.86, 6),
    obsidian,
  );
  headMesh.rotation.x = Math.PI * 0.5;
  headMesh.position.set(0, 1.92, 0.04);
  group.add(headMesh);

  // Striking face chamfered caps (+Z & -Z)
  const frontCap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.14, 6), obsidian);
  frontCap.rotation.x = Math.PI * 0.5;
  frontCap.position.set(0, 1.92, 0.54);
  group.add(frontCap);

  const rearCap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.18, 6), obsidian);
  rearCap.rotation.x = -Math.PI * 0.5;
  rearCap.position.set(0, 1.92, -0.48);
  group.add(rearCap);

  // Iron binding straps around the obsidian head
  addBox(group, 0.44, 0.46, 0.06, 0, 1.92, 0.22, ironCage);
  addBox(group, 0.44, 0.46, 0.06, 0, 1.92, -0.14, ironCage);

  // Glowing violet abyssal rune bands & crown obsidian shard
  addBox(group, 0.47, 0.055, 0.72, 0, 1.92, 0.04, runeGlow);
  addBox(group, 0.055, 0.47, 0.72, 0, 1.92, 0.04, runeGlow);
  addOctaCrystal(group, 0.085, 0, 2.26, 0.04, runeGlow, 1.9);
}

function buildBriarRootGreatclub(group: THREE.Group, accent: number): void {
  const heartwood = makeLambert(0x3a281d);
  const darkBark = makeLambert(0x261a14);
  const thornMat = makeLambert(0x1f1415);
  const sapGlow = makeGlow(accent);
  const bloodSap = makeGlow(0xd9465a);

  // Twisted living root shaft thickening upward into colossal club (y: -0.40..2.38)
  addCylinder(group, 0.050, 0.040, 1.10, 0.15, darkBark, 6);
  addCylinder(group, 0.135, 0.055, 0.85, 1.10, heartwood, 7);
  addCylinder(group, 0.220, 0.140, 0.74, 1.88, heartwood, 7);
  const crownCap = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), darkBark);
  crownCap.position.set(0, 2.26, 0.02);
  crownCap.scale.set(0.95, 1.1, 1.05);
  group.add(crownCap);

  // Living spiral bramble thorns jutting outward (heavier toward +Z impact face)
  const thornGeo = new THREE.ConeGeometry(0.038, 0.24, 4);
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const y = 0.78 + t * 1.48;
    const angle = i * 1.35;
    const r = 0.07 + t * 0.15;
    const thorn = new THREE.Mesh(thornGeo, thornMat);
    thorn.position.set(Math.sin(angle) * r, y, Math.cos(angle) * r);
    // Point outward from shaft axis
    thorn.lookAt(Math.sin(angle) * (r + 1), y + 0.25, Math.cos(angle) * (r + 1));
    thorn.rotateX(Math.PI * 0.5);
    group.add(thorn);
  }

  // Pulsing emerald sap-veins & crimson-heartwood core crystal in the crown
  for (let i = 0; i < 5; i++) {
    const y = 1.15 + i * 0.24;
    const a = i * 1.2;
    const r = 0.11 + i * 0.026;
    addOctaCrystal(group, 0.042, Math.sin(a) * r, y, Math.cos(a) * r, sapGlow, 1.6);
  }
  addOctaCrystal(group, 0.095, 0, 2.22, 0.16, bloodSap, 1.4);
  addOctaCrystal(group, 0.068, 0, 2.44, 0.0, sapGlow, 1.6);
}

function buildWraithSoulEdge(group: THREE.Group, accent: number): void {
  const paleSilver = makeLambert(0x9fb3c8);
  const darkCore = makeLambert(0x1f2836);
  const spectralCore = makeGlow(accent, 0.92, true);
  const spectralAura = makeGlow(0xb5fcff, 0.45, true);

  // Sleek spectral shaft (y: -0.58..2.22)
  addCylinder(group, 0.028, 0.028, 2.74, 0.80, darkCore, 6);
  addGripRings(group, -0.22, 0.22, 5, 0.036, paleSilver);

  // Floating spectral lantern-ring near upper shaft
  addOctaCrystal(group, 0.055, 0, 1.38, 0, spectralCore, 1.8);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.10, 0.016, 4, 8), paleSilver);
  ring.position.set(0, 1.38, 0);
  ring.rotation.y = Math.PI * 0.5;
  group.add(ring);

  // Upper collar & crown crystal
  addCylinder(group, 0.046, 0.038, 0.22, 2.12, paleSilver, 6);
  addOctaCrystal(group, 0.062, 0, 2.34, 0, spectralCore, 1.8);

  // Primary sweeping ethereal cyan scythe blade (+Z)
  const mainRings: BladeRing[] = [
    { front: [0, 1.98, 0.02], back: [0, 2.26, 0.0], ridge: [0, 2.14, 0.01], halfWidth: 0.022 },
    { front: [0, 2.04, 0.34], back: [0, 2.34, 0.36], ridge: [0, 2.21, 0.35], halfWidth: 0.020 },
    { front: [0, 1.96, 0.68], back: [0, 2.22, 0.76], ridge: [0, 2.11, 0.72], halfWidth: 0.016 },
    { front: [0, 1.78, 0.96], back: [0, 1.98, 1.08], ridge: [0, 1.89, 1.02], halfWidth: 0.011 },
    { front: [0, 1.50, 1.16], back: [0, 1.50, 1.16], ridge: [0, 1.50, 1.16], halfWidth: 0.0 },
  ];
  group.add(new THREE.Mesh(createLoftedBladeGeometry(mainRings, true, false), spectralCore));

  // Translucent outer aura sheath for unmistakable spectral glow
  const auraMesh = new THREE.Mesh(
    createLoftedBladeGeometry(mainRings, false, false),
    spectralAura,
  );
  auraMesh.scale.set(1.65, 1.03, 1.04);
  auraMesh.position.set(0, -0.05, 0.02);
  group.add(auraMesh);

  // Dark silver spine trim on top of primary crescent
  const spineGeo = createYZPlateGeometry(
    [
      [-0.08, 2.14],
      [0.36, 2.34],
      [0.74, 2.20],
      [0.64, 2.14],
      [0.32, 2.25],
      [-0.06, 2.08],
    ],
    0.032,
    0.008,
  );
  group.add(new THREE.Mesh(spineGeo, paleSilver));

  // Inverted lower spectral twin-crescent blade near the butt (-Z)
  const lowerRings: BladeRing[] = [
    { front: [0, -0.44, -0.02], back: [0, -0.60, 0.0], ridge: [0, -0.52, -0.01], halfWidth: 0.018 },
    { front: [0, -0.42, -0.26], back: [0, -0.58, -0.28], ridge: [0, -0.50, -0.27], halfWidth: 0.014 },
    { front: [0, -0.32, -0.52], back: [0, -0.44, -0.58], ridge: [0, -0.38, -0.55], halfWidth: 0.009 },
    { front: [0, -0.14, -0.66], back: [0, -0.14, -0.66], ridge: [0, -0.14, -0.66], halfWidth: 0.0 },
  ];
  group.add(new THREE.Mesh(createLoftedBladeGeometry(lowerRings, true, false), spectralCore));
}

function buildAbyssalStiletto(group: THREE.Group, accent: number): void {
  const voidIron = makeLambert(0x231d2d, accent, 0.16);
  const violetWrap = makeLambert(0x37224d);
  const voidGlow = makeGlow(accent);

  // Slim shadow-iron grip (y: -0.17..0.14)
  addCylinder(group, 0.023, 0.025, 0.31, -0.015, violetWrap, 6);
  addOctaCrystal(group, 0.042, 0, -0.20, 0, voidGlow, 1.35);

  // Twin swept-forward quillions curving aggressively toward +Z
  const guardGeo = createYZPlateGeometry(
    [
      [-0.14, 0.24],
      [-0.04, 0.18],
      [0.04, 0.18],
      [0.18, 0.27],
      [0.15, 0.21],
      [0.03, 0.14],
      [-0.03, 0.14],
      [-0.11, 0.19],
    ],
    0.028,
    0.008,
  );
  group.add(new THREE.Mesh(guardGeo, voidIron));
  addOctaCrystal(group, 0.026, 0, 0.17, 0.0, voidGlow, 1.4);

  // Ultra-slender needle-diamond stiletto blade (y: 0.16..1.28)
  const bladeGeo = createVerticalBladeGeometry([
    { y: 0.16, zBack: -0.044, zFront: 0.048, halfWidth: 0.020 },
    { y: 0.48, zBack: -0.034, zFront: 0.038, halfWidth: 0.016 },
    { y: 0.92, zBack: -0.019, zFront: 0.022, halfWidth: 0.010 },
    { y: 1.28, zBack: 0.0, zFront: 0.0, halfWidth: 0.0 },
  ]);
  group.add(new THREE.Mesh(bladeGeo, voidIron));

  // Glowing abyssal central ridge vein
  addRunicStrip(group, 0.24, 0.96, 0.0, 0.036, 0.012, accent);
}

function buildAshenSovereignGreatsword(group: THREE.Group, accent: number): void {
  const cinderBlack = makeLambert(0x1e181b, accent, 0.16);
  const obsidianSteel = makeLambert(0x2d2427, accent, 0.22);
  const burnishedAsh = makeLambert(0x524542);
  const emberGlow = makeGlow(accent);
  const whiteHot = makeGlow(0xffcf6e);

  // Titanic wrapped hilt (y: -0.42..0.28)
  addCylinder(group, 0.038, 0.042, 0.66, -0.06, cinderBlack, 6);
  addGripRings(group, -0.34, 0.20, 6, 0.048, burnishedAsh);

  // Flaming ember-crown pommel
  addOctaCrystal(group, 0.075, 0, -0.44, 0, burnishedAsh, 1.0);
  addOctaCrystal(group, 0.055, 0, -0.48, 0, emberGlow, 1.4);

  // Sweeping horned gothic-crown crossguard
  const guardGeo = createYZPlateGeometry(
    [
      [-0.44, 0.44],
      [-0.36, 0.32],
      [-0.18, 0.38],
      [0.0, 0.32],
      [0.18, 0.38],
      [0.36, 0.32],
      [0.44, 0.44],
      [0.40, 0.26],
      [0.18, 0.22],
      [0.0, 0.20],
      [-0.18, 0.22],
      [-0.40, 0.26],
    ],
    0.064,
    0.016,
  );
  group.add(new THREE.Mesh(guardGeo, cinderBlack));
  // Incandescent sovereign ember heart at crossguard
  addOctaCrystal(group, 0.072, 0, 0.28, 0, emberGlow, 1.3);
  addOctaCrystal(group, 0.042, 0, 0.28, 0.045, whiteHot, 1.2);

  // Titanic jagged ember-black greatsword blade (y: 0.30..2.60)
  const bladeGeo = createVerticalBladeGeometry([
    { y: 0.29, zBack: -0.118, zFront: 0.122, halfWidth: 0.036 },
    { y: 0.56, zBack: -0.110, zFront: 0.114, halfWidth: 0.034 },
    // Crown-flange parrying lugs along the ricasso
    { y: 0.66, zBack: -0.168, zFront: 0.172, halfWidth: 0.032 },
    { y: 0.78, zBack: -0.105, zFront: 0.110, halfWidth: 0.030 },
    { y: 1.48, zBack: -0.092, zFront: 0.098, halfWidth: 0.026 },
    { y: 2.08, zBack: -0.072, zFront: 0.078, halfWidth: 0.020 },
    { y: 2.38, zBack: -0.042, zFront: 0.046, halfWidth: 0.013 },
    { y: 2.60, zBack: 0.0, zFront: 0.0, halfWidth: 0.0 },
  ]);
  group.add(new THREE.Mesh(bladeGeo, obsidianSteel));

  // Molten cinder cracks & glowing magma rune core running up the blade
  addRunicStrip(group, 0.38, 2.26, 0.0, 0.074, 0.028, accent);
  addRunicStrip(group, 0.44, 2.08, 0.0, 0.078, 0.012, 0xffd173);

  // Diagonal molten magma fissures along the cutting edge
  for (const fy of [0.96, 1.34, 1.72, 2.02]) {
    const fissure = addBox(group, 0.064, 0.028, 0.085, 0, fy, 0.045, emberGlow);
    fissure.rotation.x = 0.45;
  }
}

// ============================================================================
// PROCEDURAL RARITY / ELEMENTAL ENCHANTMENT ACCENTS
// ============================================================================

const ELEMENT_GLOW_COLORS: Record<WeaponElement, number> = {
  none: 0x000000,
  silver: 0xdbeeff,
  venom: 0x45eb72,
  frost: 0x7dd3fc,
  ember: 0xff6a1a,
  abyssal: 0xa855f7,
};

function applyRarityAndElementFlair(group: THREE.Group, weapon: WeaponDef): void {
  const isHighRarity =
    weapon.rarity === 'rare' ||
    weapon.rarity === 'epic' ||
    weapon.rarity === 'legendary';
  const hasElement = weapon.stats.element !== 'none';

  // Only add extra procedural gems/glows if weapon is prefixed or upgraded rare+
  if (!weapon.prefix && !isHighRarity) return;

  const glowHex = hasElement
    ? ELEMENT_GLOW_COLORS[weapon.stats.element]
    : weapon.accentColor || RARITY_HEX[weapon.rarity] || 0xb8b2a6;

  if (weapon.prefix && (hasElement || isHighRarity)) {
    const crystalMat = makeGlow(glowHex);
    const yGem =
      weapon.weaponClass === 'polearm' || weapon.weaponClass === 'scythe'
        ? 1.55
        : weapon.weaponClass === 'dagger'
          ? 0.22
          : 0.28;
    addOctaCrystal(group, 0.032, 0, yGem, 0.055, crystalMat, 1.45);
  }

  // Legendary weapons get subtle orbiting corner pips at the hilt/collar
  if (weapon.rarity === 'legendary') {
    const legendGlow = makeGlow(glowHex, 0.85, true);
    const yCollar =
      weapon.weaponClass === 'polearm' || weapon.weaponClass === 'scythe'
        ? 1.78
        : 0.32;
    addOctaCrystal(group, 0.024, 0.09, yCollar, 0.0, legendGlow, 1.4);
    addOctaCrystal(group, 0.024, -0.09, yCollar, 0.0, legendGlow, 1.4);
  }
}

export function buildWeaponMesh(weapon: WeaponDef): THREE.Group {
  const group = new THREE.Group();
  group.name = `weapon_${weapon.meshStyle}`;
  const accent = weapon.accentColor;

  // Prefer Sculta-sculpted watertight low-poly .glb hero weapons when preloaded
  const scultaModel = upgradeWithScultaWeapon(weapon.baseId, accent, 0.8);
  if (scultaModel) {
    // Sculta weapons lie in the XY plane with forward blade/hook along +X;
    // rotating -90 deg around Y maps +X cleanly to +Z (the engine's cutting-edge forward axis).
    scultaModel.rotation.y = -Math.PI / 2;
    group.add(scultaModel);
    return group;
  }

  switch (weapon.meshStyle) {
    case 'cursed_iron_longsword':
      buildCursedIronLongsword(group, accent);
      break;
    case 'woodsmans_hatchet':
      buildWoodsmansHatchet(group, accent);
      break;
    case 'bone_kris':
      buildBoneKris(group, accent);
      break;
    case 'gravekeepers_cleaver':
      buildGravekeepersCleaver(group, accent);
      break;
    case 'watchmans_halberd':
      buildWatchmansHalberd(group, accent);
      break;
    case 'hunters_falchion':
      buildHuntersFalchion(group, accent);
      break;
    case 'iron_flanged_mace':
      buildIronFlangedMace(group, accent);
      break;
    case 'chapel_silver_blade':
      buildChapelSilverBlade(group, accent);
      break;
    case 'gallows_greataxe':
      buildGallowsGreataxe(group, accent);
      break;
    case 'mire_fang_spear':
      buildMireFangSpear(group, accent);
      break;
    case 'drowned_claymore':
      buildDrownedClaymore(group, accent);
      break;
    case 'witch_iron_scythe':
      buildWitchIronScythe(group, accent);
      break;
    case 'mire_lord_glaive':
      buildMireLordGlaive(group, accent);
      break;
    case 'barrow_king_broadsword':
      buildBarrowKingBroadsword(group, accent);
      break;
    case 'pale_crescent_katana':
      buildPaleCrescentKatana(group, accent);
      break;
    case 'obsidian_warhammer':
      buildObsidianWarhammer(group, accent);
      break;
    case 'briar_root_greatclub':
      buildBriarRootGreatclub(group, accent);
      break;
    case 'wraith_soul_edge':
      buildWraithSoulEdge(group, accent);
      break;
    case 'abyssal_stiletto':
      buildAbyssalStiletto(group, accent);
      break;
    case 'ashen_sovereign_greatsword':
      buildAshenSovereignGreatsword(group, accent);
      break;
    default:
      // Graceful fallback by weaponClass
      switch (weapon.weaponClass) {
        case 'dagger':
          buildAbyssalStiletto(group, accent);
          break;
        case 'axe':
          buildWoodsmansHatchet(group, accent);
          break;
        case 'polearm':
          buildWatchmansHalberd(group, accent);
          break;
        case 'greatsword':
          buildDrownedClaymore(group, accent);
          break;
        case 'scythe':
          buildWitchIronScythe(group, accent);
          break;
        case 'sword':
        default:
          buildCursedIronLongsword(group, accent);
          break;
      }
      break;
  }

  applyRarityAndElementFlair(group, weapon);
  return group;
}

// ============================================================================
// 5. RETRO PIXEL-GOTHIC INLINE SVG ICON GENERATOR (32x32)
// ============================================================================

function toHexColor(color: number): string {
  return `#${(color & 0xffffff).toString(16).padStart(6, '0')}`;
}

function getIconSilhouette(
  weaponClass: WeaponClass,
  meshStyle: string | undefined,
  bladeLight: string,
  bladeDark: string,
  hilt: string,
  accent: string,
): string {
  const style = meshStyle ?? '';

  // Bespoke iconic silhouettes for distinctive sub-archetypes
  if (style === 'iron_flanged_mace') {
    return [
      `<polygon points="5,27 8,24 19,13 18,12 7,23 4,26" fill="${hilt}"/>`,
      `<polygon points="15,10 21,6 25,10 21,16 15,16" fill="${bladeDark}"/>`,
      `<polygon points="17,11 22,7 24,9 20,14" fill="${bladeLight}"/>`,
      `<rect x="23" y="4" width="4" height="4" fill="${accent}"/>`,
      `<rect x="13" y="8" width="3" height="3" fill="${accent}"/>`,
      `<rect x="21" y="15" width="3" height="3" fill="${accent}"/>`,
      `<rect x="3" y="25" width="3" height="3" fill="${bladeDark}"/>`,
    ].join('');
  }

  if (style === 'obsidian_warhammer' || style === 'briar_root_greatclub') {
    return [
      `<polygon points="4,28 7,25 19,13 17,11 5,23 3,26" fill="${hilt}"/>`,
      `<polygon points="13,7 20,3 28,11 24,18 16,14" fill="${bladeDark}"/>`,
      `<polygon points="16,8 21,5 26,10 22,14" fill="${bladeLight}"/>`,
      `<rect x="19" y="8" width="4" height="4" fill="${accent}"/>`,
      `<rect x="23" y="5" width="2" height="2" fill="${accent}"/>`,
      `<rect x="15" y="12" width="2" height="2" fill="${accent}"/>`,
      `<rect x="3" y="26" width="3" height="3" fill="${accent}"/>`,
    ].join('');
  }

  if (style === 'bone_kris') {
    return [
      `<rect x="6" y="23" width="4" height="4" fill="${hilt}"/>`,
      `<polygon points="9,19 13,23 11,24 8,21" fill="${bladeDark}"/>`,
      `<polygon points="11,20 14,15 17,15 19,10 23,10 26,5 23,7 20,7 17,12 14,12 10,18" fill="${bladeLight}"/>`,
      `<rect x="14" y="14" width="2" height="2" fill="${accent}"/>`,
      `<rect x="20" y="9" width="2" height="2" fill="${accent}"/>`,
    ].join('');
  }

  if (style === 'pale_crescent_katana') {
    return [
      `<polygon points="4,27 11,21 12,22 5,28" fill="${hilt}"/>`,
      `<rect x="10" y="19" width="3" height="4" fill="${accent}"/>`,
      `<path d="M12,20 Q18,13 27,4 L28,6 Q20,16 13,22 Z" fill="${bladeDark}"/>`,
      `<path d="M12,19 Q18,12 27,4 L27,5 Q19,14 13,20 Z" fill="${accent}"/>`,
    ].join('');
  }

  if (style === 'gallows_greataxe') {
    return [
      `<polygon points="4,28 24,8 25,10 6,29" fill="${hilt}"/>`,
      `<polygon points="17,5 26,4 28,13 23,20 19,16 21,11" fill="${bladeDark}"/>`,
      `<polygon points="22,6 27,6 26,15 22,17" fill="${bladeLight}"/>`,
      `<polygon points="14,10 18,14 13,15 11,11" fill="${bladeDark}"/>`,
      `<rect x="21" y="10" width="3" height="4" fill="${accent}"/>`,
      `<rect x="25" y="4" width="3" height="3" fill="${bladeLight}"/>`,
    ].join('');
  }

  if (style === 'ashen_sovereign_greatsword') {
    return [
      `<polygon points="4,28 10,22 11,23 5,29" fill="${hilt}"/>`,
      `<rect x="3" y="26" width="3" height="3" fill="${accent}"/>`,
      `<polygon points="7,17 15,25 13,26 6,19" fill="${bladeDark}"/>`,
      `<rect x="10" y="20" width="3" height="3" fill="${accent}"/>`,
      `<polygon points="11,19 25,4 28,4 28,7 14,22" fill="${bladeDark}"/>`,
      `<polygon points="13,19 26,5 27,6 14,20" fill="${accent}"/>`,
      `<rect x="15" y="13" width="2" height="2" fill="${bladeLight}"/>`,
      `<rect x="19" y="15" width="2" height="2" fill="${bladeLight}"/>`,
    ].join('');
  }

  if (style === 'wraith_soul_edge') {
    return [
      `<polygon points="5,27 23,9 24,10 6,28" fill="${hilt}"/>`,
      `<path d="M21,7 Q28,9 27,21 L24,18 Q24,12 19,10 Z" fill="${accent}"/>`,
      `<path d="M21,7 Q26,8 26,15 L24,14 Q23,10 20,9 Z" fill="${bladeLight}"/>`,
      `<path d="M8,26 Q4,22 6,15 L8,17 Q7,21 10,24 Z" fill="${accent}"/>`,
      `<rect x="14" y="15" width="3" height="3" fill="${accent}"/>`,
    ].join('');
  }

  // Class silhouettes
  const cls: WeaponClass = weaponClass;
  switch (cls) {
    case 'dagger':
      return [
        `<polygon points="6,26 11,21 12,22 7,27" fill="${hilt}"/>`,
        `<polygon points="9,18 14,23 13,24 8,19" fill="${bladeDark}"/>`,
        `<polygon points="12,19 23,8 25,7 24,10 13,20" fill="${bladeLight}"/>`,
        `<polygon points="13,19 22,10 23,10 14,20" fill="${accent}"/>`,
        `<rect x="5" y="25" width="2" height="2" fill="${accent}"/>`,
      ].join('');

    case 'sword':
      return [
        `<polygon points="5,27 10,22 11,23 6,28" fill="${hilt}"/>`,
        `<rect x="4" y="26" width="3" height="3" fill="${accent}"/>`,
        `<polygon points="8,17 15,24 14,25 7,18" fill="${bladeDark}"/>`,
        `<polygon points="11,19 25,5 27,5 27,7 13,21" fill="${bladeDark}"/>`,
        `<polygon points="12,19 26,5 26,6 13,20" fill="${bladeLight}"/>`,
        `<rect x="15" y="15" width="2" height="2" fill="${accent}"/>`,
        `<rect x="18" y="12" width="2" height="2" fill="${accent}"/>`,
      ].join('');

    case 'axe':
      return [
        `<polygon points="5,27 22,10 23,11 6,28" fill="${hilt}"/>`,
        `<polygon points="16,7 24,6 27,13 22,19 18,15 20,11" fill="${bladeDark}"/>`,
        `<polygon points="21,8 26,12 22,17 20,14" fill="${bladeLight}"/>`,
        `<rect x="22" y="11" width="3" height="3" fill="${accent}"/>`,
        `<rect x="4" y="26" width="3" height="3" fill="${bladeDark}"/>`,
      ].join('');

    case 'polearm':
      return [
        `<polygon points="4,28 22,10 23,11 5,29" fill="${hilt}"/>`,
        `<polygon points="20,10 27,3 28,4 22,12" fill="${bladeLight}"/>`,
        `<polygon points="19,12 26,12 25,18 20,16" fill="${bladeDark}"/>`,
        `<polygon points="17,10 15,6 19,8" fill="${bladeDark}"/>`,
        `<rect x="22" y="8" width="3" height="3" fill="${accent}"/>`,
      ].join('');

    case 'greatsword':
      return [
        `<polygon points="4,28 10,22 11,23 5,29" fill="${hilt}"/>`,
        `<rect x="3" y="26" width="3" height="3" fill="${bladeDark}"/>`,
        `<polygon points="6,16 16,26 14,27 5,18" fill="${bladeDark}"/>`,
        `<polygon points="11,18 24,4 28,4 28,8 14,21" fill="${bladeDark}"/>`,
        `<polygon points="12,18 26,5 27,6 14,20" fill="${bladeLight}"/>`,
        `<rect x="16" y="14" width="3" height="3" fill="${accent}"/>`,
        `<rect x="20" y="10" width="2" height="2" fill="${accent}"/>`,
      ].join('');

    case 'scythe':
      return [
        `<polygon points="5,28 21,9 23,10 7,29" fill="${hilt}"/>`,
        `<path d="M19,8 Q28,8 28,21 L24,18 Q24,12 18,11 Z" fill="${bladeDark}"/>`,
        `<path d="M19,9 Q26,10 26,18 L24,17 Q24,12 18,11 Z" fill="${accent}"/>`,
        `<polygon points="16,9 12,10 15,12" fill="${bladeLight}"/>`,
        `<rect x="19" y="8" width="3" height="3" fill="${bladeLight}"/>`,
      ].join('');
  }
}

export function getWeaponIconSvg(weapon: WeaponDef): string;
export function getWeaponIconSvg(
  weaponClass: WeaponClass,
  accentColor?: string | number,
  rarity?: ItemRarity,
): string;
export function getWeaponIconSvg(
  weaponOrClass: WeaponDef | WeaponClass,
  accentOverride?: string | number,
  rarityOverride?: ItemRarity,
): string {
  const isDef = typeof weaponOrClass !== 'string';
  const weaponClass: WeaponClass = isDef ? weaponOrClass.weaponClass : weaponOrClass;
  const meshStyle = isDef ? weaponOrClass.meshStyle : undefined;
  const rarity: ItemRarity = isDef ? weaponOrClass.rarity : (rarityOverride ?? 'rare');
  const element: WeaponElement = isDef ? weaponOrClass.stats.element : 'none';

  const rarityHex = RARITY_COLORS[rarity] ?? '#b8b2a6';
  const accentHex = isDef
    ? toHexColor(weaponOrClass.accentColor)
    : typeof accentOverride === 'string'
      ? accentOverride
      : typeof accentOverride === 'number'
        ? toHexColor(accentOverride)
        : rarityHex;

  const isHighRarity = rarity === 'epic' || rarity === 'legendary';
  const auraOpacity =
    rarity === 'legendary'
      ? '0.32'
      : rarity === 'epic'
        ? '0.24'
        : rarity === 'rare'
          ? '0.18'
          : '0.11';

  const bladeLight =
    rarity === 'legendary'
      ? '#f3ede0'
      : element === 'silver'
        ? '#e8f3ff'
        : '#c9cfd8';
  const bladeDark =
    meshStyle === 'ashen_sovereign_greatsword' ||
    meshStyle === 'obsidian_warhammer'
      ? '#3a3238'
      : '#666e7a';
  const hilt = '#5e4432';

  const cornerPips =
    rarity === 'common'
      ? ''
      : [
          `<rect x="2" y="2" width="2" height="2" fill="${rarityHex}" opacity="0.8"/>`,
          `<rect x="28" y="2" width="2" height="2" fill="${rarityHex}" opacity="0.8"/>`,
          `<rect x="2" y="28" width="2" height="2" fill="${rarityHex}" opacity="0.8"/>`,
          `<rect x="28" y="28" width="2" height="2" fill="${rarityHex}" opacity="0.8"/>`,
        ].join('');

  const magicSparkles =
    isHighRarity || element !== 'none'
      ? [
          `<rect x="6" y="7" width="2" height="2" fill="${accentHex}" opacity="0.85"/>`,
          `<rect x="25" y="23" width="2" height="2" fill="${accentHex}" opacity="0.85"/>`,
        ].join('')
      : '';

  const silhouette = getIconSilhouette(
    weaponClass,
    meshStyle,
    bladeLight,
    bladeDark,
    hilt,
    accentHex,
  );

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32" shape-rendering="crispEdges">`,
    `<rect x="1" y="1" width="30" height="30" fill="#10131a" stroke="${rarityHex}" stroke-width="1" stroke-opacity="0.55"/>`,
    `<rect x="6" y="6" width="20" height="20" fill="${rarityHex}" opacity="${auraOpacity}"/>`,
    `<rect x="10" y="10" width="12" height="12" fill="${accentHex}" opacity="${auraOpacity}"/>`,
    cornerPips,
    silhouette,
    magicSparkles,
    `</svg>`,
  ].join('');
}
