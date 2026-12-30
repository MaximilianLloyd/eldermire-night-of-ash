import { PLAYER_CONSTANTS } from '../../game/config';
import { LORE_ENTRIES } from '../../game/items';
import type {
  ItemRarity,
  LoreEntry,
  WeaponClass,
  WeaponElement,
} from '../../game/types';
import type { AttributeRowMeta, BossMeta } from './types';

export const STYLE_ELEMENT_ID = 'eldermire-inventory-modal-styles';

export const ALL_LORE_ENTRIES: LoreEntry[] = Object.values(LORE_ENTRIES).sort((a, b) =>
  a.id.localeCompare(b.id)
);

export const BOSS_ROSTER: BossMeta[] = [
  {
    id: 'boss_gallows_butcher',
    name: 'The Gallows Butcher',
    epithet: 'Hangman of the Oathbreakers',
    landmarkId: 'lm_hanged_chapel',
    biome: 'whispering_pines',
  },
  {
    id: 'boss_mire_lord',
    name: 'The Mire Lord',
    epithet: 'Warden of the Blackwater Fen',
    landmarkId: 'lm_witches_circle',
    biome: 'blackwater_marsh',
  },
  {
    id: 'boss_barrow_king',
    name: 'The Barrow King',
    epithet: 'Crowned Echo of the First Line',
    landmarkId: 'lm_forgotten_king_barrow',
    biome: 'moonlit_barrows',
  },
  {
    id: 'boss_briar_ancient',
    name: 'The Briar Ancient',
    epithet: 'Heart of the Dreaming Rot',
    landmarkId: 'lm_world_root',
    biome: 'briar_hollow',
  },
  {
    id: 'boss_ashen_sovereign',
    name: 'The Ashen Sovereign',
    epithet: 'Last Monarch of Eldermire',
    landmarkId: 'lm_ashen_coliseum',
    biome: 'obsidian_citadel',
  },
];

export const WEAPON_CLASS_LABELS: Record<WeaponClass, { label: string; short: string }> = {
  dagger: { label: 'Dagger', short: 'DAG' },
  sword: { label: 'Longsword', short: 'SWD' },
  axe: { label: 'War Axe', short: 'AXE' },
  polearm: { label: 'Polearm', short: 'PLM' },
  greatsword: { label: 'Greatsword', short: 'GSW' },
  scythe: { label: 'Reaper Scythe', short: 'SCY' },
};

export const ELEMENT_META: Record<WeaponElement, { label: string; color: string; glyph: string }> = {
  none: { label: 'Physical', color: '#a8a196', glyph: '◆' },
  silver: { label: 'Silvered', color: '#d7e6f5', glyph: '✦' },
  venom: { label: 'Venom', color: '#78d474', glyph: '❖' },
  frost: { label: 'Frost', color: '#7dc8ff', glyph: '❄' },
  ember: { label: 'Ember', color: '#ff8a42', glyph: '🜂' },
  abyssal: { label: 'Abyssal', color: '#b97aff', glyph: '✧' },
};

export const RARITY_LABELS: Record<ItemRarity, string> = {
  common: 'Weathered',
  uncommon: 'Tempered',
  rare: 'Oathbound',
  epic: 'Cursed',
  legendary: 'Relic of Ash',
};

export const RARITY_RANK: Record<ItemRarity, number> = {
  common: 1,
  uncommon: 2,
  rare: 3,
  epic: 4,
  legendary: 5,
};

export const DEX_ATTACK_SPEED_PER_POINT = 0.015; // +1.5% per DEX point
export const DEX_ATTACK_SPEED_CAP = 0.45; // capped at +45%
export const DEX_CRIT_PER_POINT = 0.008; // +0.8% per DEX point

export const ATTRIBUTE_ROWS: AttributeRowMeta[] = [
  {
    key: 'vit',
    name: 'Vitality',
    abbr: 'VIT',
    glyph: '♥',
    description: 'Hardens the cursed vessel against fatal blows and deepens healing draughts.',
    gainHint: `+${PLAYER_CONSTANTS.hpPerVit} Max HP & +3.5% Heal Potency per point`,
  },
  {
    key: 'str',
    name: 'Strength',
    abbr: 'STR',
    glyph: '⚔',
    description: 'Drives crushing force behind greatswords, war axes, and heavy overhead cleaves.',
    gainHint: 'Amplifies STR-scaling weapons & Poise',
  },
  {
    key: 'dex',
    name: 'Dexterity',
    abbr: 'DEX',
    glyph: '✧',
    description:
      'Hones finesse strikes with daggers, blades, and scythes while accelerating swing speed and lethality.',
    gainHint: '+1.5% Attack Speed (max +45%) · +0.8% Crit · DEX weapon scaling',
  },
  {
    key: 'end',
    name: 'Endurance',
    abbr: 'END',
    glyph: '◈',
    description: 'Sustains relentless swordplay, ironclad guard posture, and swift evasive rolls.',
    gainHint: `+${PLAYER_CONSTANTS.staminaPerEnd} Max Stamina · +${PLAYER_CONSTANTS.staminaRegenPerEnd}/s Regen`,
  },
];
