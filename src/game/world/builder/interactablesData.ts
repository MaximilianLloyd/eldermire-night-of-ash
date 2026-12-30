import type { ChestSpec, MonolithCoord, WorldWeaponSpec } from './types';

export const LANDMARK_CLEAR_RADII: Record<string, number> = {
  lm_lantern_clearing: 23,
  lm_hanged_chapel: 28,
  lm_sunken_nave: 35,
  lm_witches_circle: 30,
  lm_forgotten_king_barrow: 35,
  lm_world_root: 34,
  lm_ravine_bridge: 20,
  lm_ashen_coliseum: 43,
};

// 9 Curated World-Placed Weapons across Eldermire
// Playtester fixes:
// - woodsmans_hatchet moved (14, 126) -> (7, 102) for forward sightline ahead of spawn (0, 118)
// - chapel_silver_blade moved (-154, 166) -> (-155.5, 156.0) dead-center inside west chapel apse
export const WORLD_WEAPON_SPECS: WorldWeaponSpec[] = [
  { weaponId: 'woodsmans_hatchet', x: 7, z: 102, propStyle: 'chopping_block', tiltX: 0.25, tiltZ: 0.35 },
  { weaponId: 'bone_kris', x: -76, z: 134, propStyle: 'wagon', tiltX: -0.2, tiltZ: 0.4 },
  { weaponId: 'watchmans_halberd', x: -12, z: 24, propStyle: 'waystone', tiltX: 0.14, tiltZ: -0.18 },
  { weaponId: 'chapel_silver_blade', x: -155.5, z: 156.0, propStyle: 'altar', tiltX: 0.05, tiltZ: 0.08 },
  { weaponId: 'mire_fang_spear', x: -138, z: -172, propStyle: 'ritual_plinth', tiltX: 0.15, tiltZ: 0.2 },
  { weaponId: 'drowned_claymore', x: -168, z: -14, propStyle: 'sarcophagus', tiltX: 0.1, tiltZ: -0.1 },
  { weaponId: 'witch_iron_scythe', x: -155, z: -120, propStyle: 'bog_stump', tiltX: -0.15, tiltZ: 0.22 },
  { weaponId: 'pale_crescent_katana', x: 156, z: 86, propStyle: 'memorial', tiltX: 0.12, tiltZ: 0.15 },
  { weaponId: 'obsidian_warhammer', x: -22, z: -142, propStyle: 'war_monolith', tiltX: -0.12, tiltZ: 0.25 },
];

// 16 Curated Treasure Chests across all 7 regions
// Playtester fixes:
// - chest_clearing_wall moved (-18, 124) -> (-10, 104) for forward sightline ahead of spawn (0, 118)
// - chest_briar_roots moved (136, -158) -> (141, -154) clear of world_root_foot #2
// - chest_citadel_approach moved (26, -144) -> (22, -137) clear of ravine invisible wall
export const CHEST_SPECS: ChestSpec[] = [
  { id: 'chest_clearing_wall', label: 'Ironbound Chest', x: -10, z: 104, rotY: 0.6, biome: 'lantern_clearing', lootKind: 'relic', payloadId: 'moss_stone_charm', rarity: 'common' },
  { id: 'chest_east_road', label: 'Pilgrim Coffer', x: 66, z: 98, rotY: -1.1, biome: 'lantern_clearing', lootKind: 'relic', payloadId: 'lantern_piercing_sight', rarity: 'uncommon' },
  { id: 'chest_pines_ravine', label: 'Weathered Chest', x: -54, z: 156, rotY: -0.4, biome: 'whispering_pines', lootKind: 'consumable', payloadId: 'moondew_tonic', count: 2, rarity: 'uncommon' },
  { id: 'chest_chapel_belltower', label: 'Chapel Reliquary', x: -161, z: 153, rotY: 1.2, biome: 'whispering_pines', lootKind: 'relic', payloadId: 'soul_harvester_signet', rarity: 'rare' },
  { id: 'chest_forest_crossroads', label: 'Watchman Strongbox', x: -58, z: 38, rotY: -0.9, biome: 'whispering_pines', lootKind: 'weapon', payloadId: 'hunters_falchion', rarity: 'uncommon' },
  { id: 'chest_ruins_colonnade', label: 'Mossy Reliquary', x: -146, z: -34, rotY: 0.3, biome: 'moss_ruins', lootKind: 'relic', payloadId: 'iron_oath_seal', rarity: 'rare' },
  { id: 'chest_ruins_crypt', label: 'Crypt Sarcophagus Chest', x: -182, z: -10, rotY: 1.6, biome: 'moss_ruins', lootKind: 'weapon', payloadId: 'gravekeepers_cleaver', rarity: 'uncommon' },
  { id: 'chest_marsh_boardwalk', label: 'Waterlogged Chest', x: -112, z: -148, rotY: 0.8, biome: 'blackwater_marsh', lootKind: 'relic', payloadId: 'vampiric_fang', rarity: 'rare' },
  { id: 'chest_marsh_wreck', label: 'Drowned Captain Chest', x: -154, z: -176, rotY: -0.6, biome: 'blackwater_marsh', lootKind: 'weapon', payloadId: 'iron_flanged_mace', rarity: 'uncommon' },
  { id: 'chest_marsh_fen', label: 'Bog-Iron Coffer', x: -64, z: -158, rotY: 2.2, biome: 'blackwater_marsh', lootKind: 'consumable', payloadId: 'soul_frost_oil', count: 2, rarity: 'rare' },
  { id: 'chest_barrows_mausoleum', label: 'Mausoleum Coffer', x: 136, z: 94, rotY: -0.5, biome: 'moonlit_barrows', lootKind: 'relic', payloadId: 'ring_pale_moon', rarity: 'uncommon' },
  { id: 'chest_barrows_crypt', label: 'Royal Barrow Chest', x: 182, z: 52, rotY: 2.6, biome: 'moonlit_barrows', lootKind: 'relic', payloadId: 'crow_feather_anklet', rarity: 'rare' },
  { id: 'chest_briar_grotto', label: 'Spore-Crusted Chest', x: 146, z: -68, rotY: 1.9, biome: 'briar_hollow', lootKind: 'weapon', payloadId: 'wraith_soul_edge', rarity: 'epic' },
  { id: 'chest_briar_roots', label: 'World-Root Reliquary', x: 141, z: -154, rotY: 0.4, biome: 'briar_hollow', lootKind: 'consumable', payloadId: 'cracked_soul_vessel', count: 2, rarity: 'rare' },
  { id: 'chest_citadel_approach', label: 'Ashen Vanguard Chest', x: 22, z: -137, rotY: -1.3, biome: 'obsidian_citadel', lootKind: 'consumable', payloadId: 'ember_resin', count: 3, rarity: 'rare' },
  { id: 'chest_citadel_armory', label: 'Obsidian Vault Chest', x: -32, z: -218, rotY: 0.9, biome: 'obsidian_citadel', lootKind: 'weapon', payloadId: 'abyssal_stiletto', rarity: 'epic' },
];

// 12 Lore Monolith coordinates matched verbatim to lore_01..lore_12 regions & narratives
export const MONOLITH_COORDS: MonolithCoord[] = [
  { id: 'lore_01', x: 11, z: 102, rotY: -0.45 },     // Vigil of the Cursed Knight (Lantern Clearing)
  { id: 'lore_02', x: -9, z: 91, rotY: 0.35 },       // Pact of Three Elder Seals (North Arch exit)
  { id: 'lore_03', x: -62, z: 126, rotY: 0.55 },     // Edict of the Gallows Road (Whispering Pines)
  { id: 'lore_04', x: -134, z: 170, rotY: 2.2 },     // Confession of the Hanged Chapel (Whispering Pines)
  { id: 'lore_05', x: -124, z: -10, rotY: 0.8 },     // Fall of the First Order (Moss-Drowned Ruins)
  { id: 'lore_06', x: -180, z: -30, rotY: 1.5 },     // Rite of the Seal of Stone (Moss-Drowned Ruins)
  { id: 'lore_07', x: -104, z: -118, rotY: -0.35 },  // March of the Drowned Legion (Blackwater Marsh)
  { id: 'lore_08', x: -120, z: -180, rotY: 2.6 },    // Litany of the Witches' Circle (Blackwater Marsh)
  { id: 'lore_09', x: 104, z: 72, rotY: -0.95 },     // Elegy of the Moonlit Kings (Moonlit Barrows)
  { id: 'lore_10', x: 164, z: 10, rotY: 2.9 },       // Oath of the Seal of Bone (Moonlit Barrows)
  { id: 'lore_11', x: 128, z: -126, rotY: -0.75 },   // Gospel of the Dreaming Rot (Briar Hollow)
  { id: 'lore_12', x: 14, z: -135, rotY: -0.3 },     // The Night of Ash (Obsidian Citadel Bridgehead)
];
