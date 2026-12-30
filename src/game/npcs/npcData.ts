import type { BiomeId, ItemRarity, WeaponDef } from '../types';

export type NpcId = 'veyra' | 'malakor' | 'mire_crone' | 'corvus';
export type NpcRole = 'sage' | 'blacksmith' | 'oracle' | 'sentinel';

export interface NpcShopItem {
  consumableId: string;
  xpCost: number;
  tag?: string;
}

export interface NpcGiftDef {
  id: string;
  title: string;
  buttonLabel: string;
  summary: string;
  xpReward?: number;
  consumableId?: string;
  consumableCount?: number;
  restoreVitals?: boolean;
}

export interface NpcDialogueContext {
  brokenSealsCount: number;
  totalSealsCount: number;
  defeatedBosses: string[];
  claimedGifts: string[] | Set<string>;
  playerLevel?: number;
}

export interface NpcDialogueResult {
  headline: string;
  paragraphs: string[];
  hintTitle?: string;
  hintBody?: string;
}

export interface NpcDefinition {
  id: NpcId;
  name: string;
  title: string;
  role: NpcRole;
  biome: BiomeId;
  locationLabel: string;
  x: number;
  z: number;
  facingYaw: number;
  interactRadius: number;
  accentColor: number;
  accentCss: string;
  mapColor: string;
  hasForge: boolean;
  shopItems: NpcShopItem[];
  gift?: NpcGiftDef;
  greeting: string;
}

// ============================================================================
// WEAPON REINFORCEMENT (+1 .. +5)
// ============================================================================

export const MAX_WEAPON_UPGRADE = 5;
export const WEAPON_UPGRADE_DMG_MULT = 1.18;
export const WEAPON_UPGRADE_POISE_MULT = 1.1;
export const WEAPON_UPGRADE_CRIT_BONUS = 0.015;

const UPGRADE_BASE_COSTS = [95, 165, 260, 390, 560] as const;
const RARITY_COST_MULT: Record<ItemRarity, number> = {
  common: 1.0,
  uncommon: 1.1,
  rare: 1.25,
  epic: 1.4,
  legendary: 1.55,
};
const UPGRADE_SUFFIX_RE = /\s\+(\d+)$/;

export function getWeaponUpgradeLevel(weapon: WeaponDef): number {
  const m = weapon.name.match(UPGRADE_SUFFIX_RE);
  if (!m) return 0;
  const n = Number.parseInt(m[1]!, 10);
  return Number.isFinite(n) ? Math.max(0, Math.min(MAX_WEAPON_UPGRADE, n)) : 0;
}

export function getWeaponBaseName(weapon: WeaponDef): string {
  return weapon.name.replace(UPGRADE_SUFFIX_RE, '').trim();
}

export function getWeaponUpgradeCost(weapon: WeaponDef): number {
  const level = getWeaponUpgradeLevel(weapon);
  if (level >= MAX_WEAPON_UPGRADE) return 0;
  const base = UPGRADE_BASE_COSTS[level] ?? 560;
  return Math.round((base * (RARITY_COST_MULT[weapon.rarity] ?? 1)) / 5) * 5;
}

export interface WeaponUpgradePreview {
  currentLevel: number;
  nextLevel: number;
  nextName: string;
  xpCost: number;
  nextDamage: number;
  nextPoise: number;
  nextCrit: number;
  isMax: boolean;
}

export function previewWeaponUpgrade(weapon: WeaponDef): WeaponUpgradePreview {
  const currentLevel = getWeaponUpgradeLevel(weapon);
  if (currentLevel >= MAX_WEAPON_UPGRADE) {
    return {
      currentLevel,
      nextLevel: currentLevel,
      nextName: weapon.name,
      xpCost: 0,
      nextDamage: weapon.stats.damage,
      nextPoise: weapon.stats.poiseDamage,
      nextCrit: weapon.stats.critChance,
      isMax: true,
    };
  }
  const nextLevel = currentLevel + 1;
  return {
    currentLevel,
    nextLevel,
    nextName: `${getWeaponBaseName(weapon)} +${nextLevel}`,
    xpCost: getWeaponUpgradeCost(weapon),
    nextDamage: Math.max(weapon.stats.damage + 1, Math.round(weapon.stats.damage * WEAPON_UPGRADE_DMG_MULT)),
    nextPoise: Math.max(weapon.stats.poiseDamage + 1, Math.round(weapon.stats.poiseDamage * WEAPON_UPGRADE_POISE_MULT)),
    nextCrit: Math.min(0.85, Math.round((weapon.stats.critChance + WEAPON_UPGRADE_CRIT_BONUS) * 1000) / 1000),
    isMax: false,
  };
}

/** Mutates a WeaponDef in place to apply one reinforcement tier (+1..+5). */
export function reinforceWeaponInPlace(weapon: WeaponDef): number {
  const p = previewWeaponUpgrade(weapon);
  if (p.isMax) return p.currentLevel;
  weapon.name = p.nextName;
  weapon.stats.damage = p.nextDamage;
  weapon.stats.poiseDamage = p.nextPoise;
  weapon.stats.critChance = p.nextCrit;
  weapon.salvageXp = Math.round(weapon.salvageXp * 1.15);
  return p.nextLevel;
}

/** Pure clone helper returning a reinforced copy of `weapon` and its new level. */
export function reinforceWeapon(weapon: WeaponDef): { weapon: WeaponDef; newLevel: number } {
  const copy: WeaponDef = { ...weapon, stats: { ...weapon.stats } };
  return { weapon: copy, newLevel: reinforceWeaponInPlace(copy) };
}

// ============================================================================
// 4 DARK-FOREST NPC DEFINITIONS
// ============================================================================

export const NPC_DEFINITIONS: Record<NpcId, NpcDefinition> = {
  veyra: {
    id: 'veyra',
    name: 'Old Veyra',
    title: 'The Blind Lantern-Keeper',
    role: 'sage',
    biome: 'lantern_clearing',
    locationLabel: 'Lantern Clearing Hearth',
    x: 6,
    z: 108,
    facingYaw: -0.95,
    interactRadius: 4.2,
    accentColor: 0xf0b85b,
    accentCss: '#f0b85b',
    mapColor: '#f0b85b',
    hasForge: false,
    shopItems: [],
    gift: {
      id: 'gift_veyra_vessel',
      title: "Lantern-Keeper's Reliquary",
      buttonLabel: 'Accept Starter Soul Vessel',
      summary: 'Receives 1× Cracked Soul Vessel (+180 Soul XP when shattered).',
      consumableId: 'cracked_soul_vessel',
      consumableCount: 1,
    },
    greeting:
      'Ah... iron greaves upon the hearth-moss. Even without eyes, I know the tread of the Nameless Vigil.',
  },
  malakor: {
    id: 'malakor',
    name: 'Malakor',
    title: 'The Cursed Blacksmith',
    role: 'blacksmith',
    biome: 'lantern_clearing',
    locationLabel: 'Lantern Clearing Arch Forge',
    x: -9,
    z: 118,
    facingYaw: 2.15,
    interactRadius: 4.6,
    accentColor: 0xff7a33,
    accentCss: '#ff7a33',
    mapColor: '#ff7a33',
    hasForge: true,
    shopItems: [
      { consumableId: 'crimson_draught', xpCost: 55, tag: 'Vitality' },
      { consumableId: 'moondew_tonic', xpCost: 75, tag: 'Endurance' },
      { consumableId: 'ember_resin', xpCost: 95, tag: 'Fire Coating' },
      { consumableId: 'soul_frost_oil', xpCost: 120, tag: 'Frost Coating' },
      { consumableId: 'homeward_ash', xpCost: 65, tag: 'Return' },
    ],
    greeting:
      'Lay your dull steel across my anvil, Cursed Knight. Bring loose souls, and I will hammer bite back into dead iron.',
  },
  mire_crone: {
    id: 'mire_crone',
    name: 'The Mire Crone',
    title: 'Oracle of Blackwater Fen',
    role: 'oracle',
    biome: 'blackwater_marsh',
    locationLabel: 'Bog-Watch Lantern',
    x: -94,
    z: -120,
    facingYaw: 2.25,
    interactRadius: 4.3,
    accentColor: 0x52d69f,
    accentCss: '#52d69f',
    mapColor: '#52d69f',
    hasForge: false,
    shopItems: [
      { consumableId: 'soul_frost_oil', xpCost: 105, tag: 'Fen Distilled' },
      { consumableId: 'ember_resin', xpCost: 85, tag: 'Charred Sap' },
    ],
    gift: {
      id: 'gift_mire_crone_blessing',
      title: 'Dark Blessing of the Bog',
      buttonLabel: 'Accept Dark Blessing (+120 Soul XP)',
      summary: 'Imbues you with +120 bonus Soul XP drawn from the drowned vanguard.',
      xpReward: 120,
    },
    greeting:
      'Heh-heh... warm flame in cold peat? Step closer, iron ghost—the fen remembers every oath the Sovereign burned.',
  },
  corvus: {
    id: 'corvus',
    name: 'Ser Corvus',
    title: 'Spectral Sentinel of the Barrows',
    role: 'sentinel',
    biome: 'moonlit_barrows',
    locationLabel: 'Barrow Ridge Cairn',
    x: 114,
    z: 66,
    facingYaw: 2.35,
    interactRadius: 4.4,
    accentColor: 0x5ce8ff,
    accentCss: '#5ce8ff',
    mapColor: '#5ce8ff',
    hasForge: false,
    shopItems: [],
    gift: {
      id: 'gift_corvus_blessing',
      title: 'Spectral Knight’s Vigil',
      buttonLabel: 'Receive Spectral Blessing',
      summary: 'Grants +100 Soul XP, 1× Pale Frost Oil, and restores HP & Stamina.',
      xpReward: 100,
      consumableId: 'soul_frost_oil',
      consumableCount: 1,
      restoreVitals: true,
    },
    greeting:
      'Hold your blade, brother of the First Order. I watch these pale hills so worthy steel does not rot unfound.',
  },
};

export const NPC_LIST: NpcDefinition[] = [
  NPC_DEFINITIONS.veyra,
  NPC_DEFINITIONS.malakor,
  NPC_DEFINITIONS.mire_crone,
  NPC_DEFINITIONS.corvus,
];

export function hasClaimedGift(claimed: string[] | Set<string>, npcId: NpcId): boolean {
  const giftId = NPC_DEFINITIONS[npcId].gift?.id;
  if (claimed instanceof Set) {
    return claimed.has(npcId) || (giftId ? claimed.has(giftId) : false);
  }
  return claimed.includes(npcId) || (giftId ? claimed.includes(giftId) : false);
}

// ============================================================================
// REACTIVE LORE DIALOGUE
// ============================================================================

export function getNpcDialogue(npcId: NpcId, ctx: NpcDialogueContext): NpcDialogueResult {
  const seals = ctx.brokenSealsCount;
  const total = Math.max(1, ctx.totalSealsCount);
  const bosses = new Set(ctx.defeatedBosses);
  const bossCount = bosses.size;

  if (npcId === 'veyra') {
    if (bosses.has('boss_ashen_sovereign')) {
      return {
        headline: 'The Ash-Sky Begins to Cool',
        paragraphs: [
          'The bell in my chest has gone quiet at last... You broke the Ashen Sovereign upon his own obsidian altar.',
          'Dawn has not yet returned to Eldermire, yet the cinders fall slower now. Rest beside the Hearth whenever you walk these woods, Champion.',
        ],
        hintTitle: 'Vigil Fulfilled',
        hintBody: `Elder Seals Shattered: ${seals}/${total} · Fallen Lords: ${bossCount}/5.`,
      };
    }
    if (seals >= total) {
      return {
        headline: 'All Three Elder Seals Are Shattered',
        paragraphs: [
          'Listen—the ravine winds roar northward! With Stone, Bone, and Root sundered, the ward across the Bridge of Cinders has fallen.',
          'Have Malakor temper your finest weapon before crossing into the Obsidian Citadel. The Sovereign waits upon his throne of ember.',
        ],
        hintTitle: 'Path to the Final Throne',
        hintBody: 'Follow the northern spine past the Citadel Bridge Brazier (0, -136) to the Throne of the Ashen Sovereign.',
      };
    }
    if (seals === 2) {
      return {
        headline: 'One Last Ward Binds the Ravine',
        paragraphs: [
          'Two seals groan in dust beneath your boots, and the forest air grows fever-warm. Only one Elder Seal still holds back the Bridge of Cinders.',
          bossCount >= 2
            ? `Already ${bossCount} great horrors have fallen to your steel. Do not falter now—the final seal trembles.`
            : 'Strike carefully; the wardens nearest the remaining seal have grown restless.',
        ],
        hintTitle: 'Remaining Seal Guidance',
        hintBody: 'Seek the unbroken pillar in Moss-Drowned Ruins (west), Moonlit Barrows (east), or Briar Hollow (northeast).',
      };
    }
    if (seals === 1) {
      return {
        headline: 'The First Ward Cracks',
        paragraphs: [
          'I felt cold stone sigh when your first Elder Seal shattered. The Night of Ash has lasted an age, yet you have made it bleed.',
          'Seek the swamp-seer in Blackwater Marsh or the ghost knight on Barrow Ridge if you would uncover the forest’s deeper secrets.',
        ],
        hintTitle: 'Two Seals Remain',
        hintBody: `Progress: ${seals}/${total} Elder Seals broken · ${bossCount} Wardens slain. Visit Malakor at the Clearing Arch to reinforce your blade.`,
      };
    }
    return {
      headline: 'Awakening at the Lantern Hearth',
      paragraphs: [
        'The Night of Ash refuses to end because the Ashen Sovereign sits chained behind three Elder Seals—Stone in the Moss Ruins, Bone in the Barrows, and Root in Briar Hollow.',
        'Take the Cracked Soul Vessel I saved beside this flame. When you gather souls from the cursed woods, speak with Malakor at the Clearing Arch to temper your steel.',
      ],
      hintTitle: 'The Pact of Three Seals',
      hintBody: 'Break all 3 Elder Seals to unseal the Bridge of Cinders to the north. Press [M] to inspect your parchment map.',
    };
  }

  if (npcId === 'malakor') {
    const sovereignSlain = bosses.has('boss_ashen_sovereign');
    return {
      headline: sovereignSlain
        ? 'Steel Worthy of a Kingslayer'
        : seals >= total
          ? 'The Forge Burns Hot for the Citadel'
          : 'Anvil of the Cursed Vigil',
      paragraphs: [
        sovereignSlain
          ? 'Ha! My blind embers never lied—your edge drank the Sovereign’s cinder and held true. Bring any blade you wish tempered to +5.'
          : 'Every sword pulled from bog or barrow arrives half-dead. Feed my embers Soul XP and I will hammer +18% damage, +10% poise, and +1.5% crit into any weapon—up to +5.',
        seals >= total
          ? 'The northern bridge lies open. Stock up on Crimson Draughts and Pale Frost Oil before facing the Ashen Sovereign.'
          : `You have shattered ${seals} of ${total} Elder Seals. Keep your vials full and coat your steel before challenging a biome’s lord.`,
      ],
      hintTitle: 'Smith’s Craft',
      hintBody: 'Reinforcing a weapon (+1 to +5) increases Damage by +18%, Poise Damage by +10%, and Crit Chance by +1.5% per tier.',
    };
  }

  if (npcId === 'mire_crone') {
    const mireDead = bosses.has('boss_mire_lord');
    return {
      headline: mireDead ? 'The Bog Bows to Your Blade' : 'Secret of the Ashen Ward',
      paragraphs: [
        'Hear what the drowned vanguard whispered into the reeds: the Ashen Sovereign bound his obsidian bridge behind three living wards so none could wake him before his embers devoured the realm.',
        mireDead
          ? 'You cut down the Mire Lord in the Witches’ Circle! Take my frost-oils and charred pine resin—they strip the Sovereign’s cinder-guard far faster than bare iron.'
          : 'Shatter Stone in Moss Ruins, Bone in Moonlit Barrows, and Root in Briar Hollow—only then will the Bridge of Cinders yield. Coat your blade in Pale Frost Oil against ember foes, or Ember Resin against rot.',
      ],
      hintTitle: 'Secret of the Sovereign’s Ward',
      hintBody: 'All 3 Elder Seals must fall to unlock the Obsidian Citadel. Frost Oil staggers fiery foes; Ember Resin scorches Briar Hollow and bog beasts.',
    };
  }

  const barrowDead = bosses.has('boss_barrow_king');
  const briarDead = bosses.has('boss_briar_ancient');
  return {
    headline: barrowDead ? 'Aldric’s Echo Rests at Last' : 'Oath of the Pale Hills',
    paragraphs: [
      barrowDead
        ? 'You granted King Aldric true rest upon his barrow. May the Sovereign Blade of Aldric serve the Vigil better than we ghosts could.'
        : 'I fell guarding these terraced barrows when the ash rolled east. Beyond this cairn, the Barrow King paces beside the Seal of Bone—break his guard with heavy strikes or timed parries.',
      briarDead
        ? 'Even the Dreaming Rot in Briar Hollow has quieted. Few knights ever walked back from those luminous roots.'
        : 'Before facing the Citadel, search the forgotten memorials of these Barrows and the fungal grottos of Briar Hollow to the north.',
    ],
    hintTitle: 'Hidden Armaments — Barrows & Briar Hollow',
    hintBody:
      '• Moonlit Barrows: "Pale Crescent" rests on a memorial slab northeast (156, 86); royal crypt chests guard the Night-Crow Anklet & Ring of the Pale Moon.\n• Briar Hollow: Follow the ridge north for the legendary "Wraith-Reaper Twinblade" in a Spore-Crusted Chest (146, -68), and challenge the Briar Ancient for the Heartwood Briar Maul.',
  };
}

// ============================================================================
// RETRO 32x32 PIXEL-ART NPC PORTRAITS
// ============================================================================

type RectSpec = readonly [number, number, number, number, string];

const PORTRAIT_DATA: Record<NpcId, { bg: string; rects: readonly RectSpec[] }> = {
  veyra: {
    bg: '#0d0b0a',
    rects: [
      [6, 4, 20, 24, '#2a221d'], [8, 6, 16, 18, '#171210'], [10, 9, 12, 11, '#8f7e6c'],
      [9, 12, 14, 4, '#d8cdb8'], [10, 13, 12, 1, '#9c8f7a'], [13, 18, 6, 2, '#4f4339'],
      [4, 22, 24, 10, '#3a2f26'], [23, 11, 6, 9, '#5e4b2c'], [24, 12, 4, 7, '#f0b85b'],
      [25, 14, 2, 3, '#fff2c2'],
    ],
  },
  malakor: {
    bg: '#100908',
    rects: [
      [5, 5, 22, 22, '#2d2624'], [8, 7, 16, 14, '#453e3b'], [9, 11, 14, 4, '#140e0d'],
      [11, 12, 3, 2, '#ff7a33'], [18, 12, 3, 2, '#ff7a33'], [10, 17, 12, 5, '#241f1e'],
      [4, 22, 24, 10, '#3b2419'], [9, 24, 14, 8, '#543827'], [24, 4, 2, 2, '#ffae42'],
      [6, 3, 2, 2, '#ff6a1a'],
    ],
  },
  mire_crone: {
    bg: '#07100e',
    rects: [
      [6, 3, 2, 6, '#5d5243'], [24, 3, 2, 6, '#5d5243'], [7, 6, 18, 22, '#1e3129'],
      [9, 9, 14, 12, '#0c1512'], [11, 13, 3, 2, '#52d69f'], [18, 13, 3, 2, '#52d69f'],
      [12, 13, 1, 1, '#d8fff0'], [19, 13, 1, 1, '#d8fff0'], [4, 22, 24, 10, '#263d33'],
      [12, 23, 8, 3, '#b8ad94'],
    ],
  },
  corvus: {
    bg: '#060e16',
    rects: [
      [8, 4, 16, 18, '#1c566e'], [10, 6, 12, 14, '#328ca8'], [15, 2, 2, 18, '#8df4ff'],
      [10, 12, 12, 3, '#091a24'], [11, 13, 4, 1, '#5ce8ff'], [17, 13, 4, 1, '#5ce8ff'],
      [5, 21, 22, 11, '#1d627a'], [8, 23, 16, 9, '#2c84a3'], [4, 8, 2, 2, '#8df4ff'],
      [26, 14, 2, 2, '#5ce8ff'],
    ],
  },
};

export function getNpcPortraitSvg(id: NpcId): string {
  const { bg, rects } = PORTRAIT_DATA[id];
  const body = rects
    .map(([x, y, w, h, f]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}"/>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="48" height="48" shape-rendering="crispEdges"><rect width="32" height="32" fill="${bg}"/>${body}</svg>`;
}
