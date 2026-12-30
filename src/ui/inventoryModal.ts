import { BIOMES, LANDMARKS, PLAYER_CONSTANTS, RARITY_COLORS } from '../game/config';
import { CONSUMABLE_CATALOG, LORE_ENTRIES, getItemIconSvg } from '../game/items';
import type {
  BiomeId,
  ConsumableDef,
  EnemyArchetypeId,
  ItemRarity,
  LoreEntry,
  PlayerAttributes,
  PlayerCombatState,
  RelicDef,
  WeaponClass,
  WeaponDef,
  WeaponElement,
} from '../game/types';
import { getWeaponIconSvg } from '../game/weapons';

export type InventoryTab = 'equipment' | 'character' | 'lore';
type InventoryFilter = 'all' | 'weapons' | 'relics' | 'consumables';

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
  };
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
  onUseConsumable: (id: string) => void;
  onAllocateAttribute: (attr: keyof PlayerAttributes) => void;
  onClose: () => void;
  onUiClick?: () => void;
}

type InspectTarget =
  | { kind: 'weapon'; key: string; source?: 'primary' | 'secondary' | 'bag' }
  | { kind: 'relic'; key: string; source?: 'slot0' | 'slot1' | 'bag' }
  | { kind: 'consumable'; key: string };

interface BossMeta {
  id: EnemyArchetypeId;
  name: string;
  epithet: string;
  landmarkId: string;
  biome: BiomeId;
}

const STYLE_ELEMENT_ID = 'eldermire-inventory-modal-styles';
const ALL_LORE_ENTRIES: LoreEntry[] = Object.values(LORE_ENTRIES).sort((a, b) =>
  a.id.localeCompare(b.id)
);

const BOSS_ROSTER: BossMeta[] = [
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

const WEAPON_CLASS_LABELS: Record<WeaponClass, { label: string; short: string }> = {
  dagger: { label: 'Dagger', short: 'DAG' },
  sword: { label: 'Longsword', short: 'SWD' },
  axe: { label: 'War Axe', short: 'AXE' },
  polearm: { label: 'Polearm', short: 'PLM' },
  greatsword: { label: 'Greatsword', short: 'GSW' },
  scythe: { label: 'Reaper Scythe', short: 'SCY' },
};

const ELEMENT_META: Record<WeaponElement, { label: string; color: string; glyph: string }> = {
  none: { label: 'Physical', color: '#a8a196', glyph: '◆' },
  silver: { label: 'Silvered', color: '#d7e6f5', glyph: '✦' },
  venom: { label: 'Venom', color: '#78d474', glyph: '❖' },
  frost: { label: 'Frost', color: '#7dc8ff', glyph: '❄' },
  ember: { label: 'Ember', color: '#ff8a42', glyph: '🜂' },
  abyssal: { label: 'Abyssal', color: '#b97aff', glyph: '✧' },
};

const RARITY_LABELS: Record<ItemRarity, string> = {
  common: 'Weathered',
  uncommon: 'Tempered',
  rare: 'Oathbound',
  epic: 'Cursed',
  legendary: 'Relic of Ash',
};

const ATTRIBUTE_ROWS: Array<{
  key: keyof PlayerAttributes;
  name: string;
  abbr: string;
  glyph: string;
  description: string;
  gainHint: string;
}> = [
  {
    key: 'vit',
    name: 'Vitality',
    abbr: 'VIT',
    glyph: '♥',
    description: 'Hardens the cursed vessel against fatal blows and deepens healing draughts.',
    gainHint: `+${PLAYER_CONSTANTS.hpPerVit} Max HP per point`,
  },
  {
    key: 'str',
    name: 'Strength',
    abbr: 'STR',
    glyph: '⚔',
    description: 'Drives crushing force behind greatswords, war axes, and heavy overhead cleaves.',
    gainHint: 'Amplifies STR-scaling weapons & stagger',
  },
  {
    key: 'dex',
    name: 'Dexterity',
    abbr: 'DEX',
    glyph: '✧',
    description: 'Hones finesse strikes with daggers, blades, and scythes while sharpening lethality.',
    gainHint: 'Boosts DEX-scaling damage & Crit Chance',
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

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hexNumberToCss(color: number): string {
  if (!Number.isFinite(color)) return '#b89b6a';
  const clamped = Math.max(0, Math.min(0xffffff, Math.floor(color)));
  return `#${clamped.toString(16).padStart(6, '0')}`;
}

function getRarityColor(rarity: ItemRarity): string {
  return RARITY_COLORS[rarity] ?? '#b8b2a6';
}

function getWeaponKey(weapon: WeaponDef): string {
  return weapon.instanceId ?? weapon.id;
}

function getRelicKey(relic: RelicDef): string {
  return relic.instanceId ?? relic.id;
}

function getCurseTitle(level: number): string {
  if (level >= 13) return 'Sovereign-Slayer';
  if (level >= 9) return 'Dread Knight of Eldermire';
  if (level >= 6) return 'Hollow Bane';
  if (level >= 3) return 'Dusk Warden';
  return 'Oathbound Remnant';
}

function getScalingGrade(scaling: number): string {
  if (scaling >= 1.15) return 'S';
  if (scaling >= 0.9) return 'A';
  if (scaling >= 0.65) return 'B';
  if (scaling >= 0.4) return 'C';
  if (scaling >= 0.2) return 'D';
  if (scaling > 0) return 'E';
  return '—';
}

function toRoman(num: number): string {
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

function formatPlayTime(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m ${String(remSec).padStart(2, '0')}s`;
  }
  return `${String(mins).padStart(2, '0')}m ${String(remSec).padStart(2, '0')}s`;
}

function lookupConsumable(id: string): ConsumableDef | undefined {
  return CONSUMABLE_CATALOG[id];
}

function renderWeaponSvgSafe(weapon: WeaponDef): string {
  try {
    const svg = getWeaponIconSvg(weapon);
    if (typeof svg === 'string' && svg.trim().startsWith('<svg')) {
      return svg;
    }
  } catch {
    // Fallback icon below
  }
  const stroke = escapeHtml(hexNumberToCss(weapon.accentColor));
  return `<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M37 7L41 11L21 31L17 27L37 7Z" stroke="${stroke}" stroke-width="2.2" fill="rgba(255,255,255,0.08)"/>
    <path d="M13 25L23 35" stroke="#c8aa74" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M16 32L10 38" stroke="#8a7048" stroke-width="3" stroke-linecap="round"/>
    <circle cx="9" cy="39" r="2.2" fill="#d8b97e"/>
  </svg>`;
}

function renderItemSvgSafe(iconKey: string, accentColor: number): string {
  try {
    const svg = getItemIconSvg(iconKey, accentColor);
    if (typeof svg === 'string' && svg.trim().startsWith('<svg')) {
      return svg;
    }
  } catch {
    // Fallback icon below
  }
  const stroke = escapeHtml(hexNumberToCss(accentColor));
  return `<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <polygon points="24,6 38,24 24,42 10,24" stroke="${stroke}" stroke-width="2.2" fill="rgba(255,255,255,0.07)"/>
    <circle cx="24" cy="24" r="5" stroke="#d8b97e" stroke-width="1.8"/>
  </svg>`;
}

function renderKnightCrestSvg(level: number): string {
  const crownGlow = level >= 9 ? '#e8b95b' : level >= 5 ? '#c69d59' : '#9c8358';
  return `<svg class="em-inv-crest-svg" viewBox="0 0 96 108" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="emCrestShield" x1="48" y1="8" x2="48" y2="100" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#221e26"/>
        <stop offset="60%" stop-color="#110f15"/>
        <stop offset="100%" stop-color="#09080c"/>
      </linearGradient>
      <linearGradient id="emCrestBronze" x1="12" y1="12" x2="84" y2="96" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#d8b878"/>
        <stop offset="50%" stop-color="#876b43"/>
        <stop offset="100%" stop-color="#4e3d27"/>
      </linearGradient>
    </defs>
    <!-- Crossed Greatswords behind escutcheon -->
    <path d="M16 14L80 86M80 14L16 86" stroke="#6f5c41" stroke-width="2.6" stroke-linecap="round" opacity="0.65"/>
    <path d="M13 17L21 10M83 17L75 10" stroke="#a68959" stroke-width="2.2" stroke-linecap="round" opacity="0.7"/>
    <!-- Escutcheon Shield -->
    <path d="M48 8L82 20V54C82 77 67 93 48 102C29 93 14 77 14 54V20L48 8Z" fill="url(#emCrestShield)" stroke="url(#emCrestBronze)" stroke-width="2.4"/>
    <path d="M48 14L76 24V53C76 72 64 86 48 95C32 86 20 72 20 53V24L48 14Z" stroke="#5f4b30" stroke-width="1" opacity="0.75"/>
    <!-- Ashen Crown / Horns -->
    <path d="M32 30L37 21L43 28L48 18L53 28L59 21L64 30" stroke="${crownGlow}" stroke-width="2" stroke-linejoin="round"/>
    <!-- Cursed Knight Greathelm -->
    <path d="M33 35C33 29 40 26 48 26C56 26 63 29 63 35V59C63 68 56 75 48 79C40 75 33 68 33 59V35Z" fill="#18161d" stroke="#bda06a" stroke-width="1.8"/>
    <!-- Visor Slit & Vertical Crest -->
    <path d="M48 26V78" stroke="#8b7047" stroke-width="1.6"/>
    <path d="M35 45H61" stroke="#08070a" stroke-width="5" stroke-linecap="round"/>
    <path d="M37 45H45M51 45H59" stroke="#e45745" stroke-width="2" stroke-linecap="round"/>
    <!-- Breather Grate -->
    <path d="M39 54H44M52 54H57M40 60H44M52 60H56M42 66H45M51 66H54" stroke="#7d6747" stroke-width="1.4" stroke-linecap="round"/>
    <!-- Bottom Sigil -->
    <polygon points="48,82 52,87 48,92 44,87" fill="${crownGlow}" opacity="0.85"/>
  </svg>`;
}

function injectStylesOnce(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ELEMENT_ID)) return;

  const style = document.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = `
    .em-inv-backdrop {
      position: fixed;
      inset: 0;
      z-index: 510;
      pointer-events: auto;
      display: none;
      align-items: center;
      justify-content: center;
      padding: 18px;
      background:
        radial-gradient(ellipse at center, rgba(16, 13, 20, 0.78) 0%, rgba(4, 4, 7, 0.92) 78%, rgba(2, 2, 4, 0.97) 100%);
      backdrop-filter: blur(4px);
      -webkit-backdrop-filter: blur(4px);
      box-sizing: border-box;
      user-select: none;
      color: #ddd4c3;
      font-family: 'Cinzel', 'Palatino Linotype', 'Book Antiqua', Georgia, serif;
    }

    .em-inv-backdrop.is-open {
      display: flex;
      animation: emInvFadeIn 160ms ease-out;
    }

    .em-inv-backdrop *,
    .em-inv-backdrop *::before,
    .em-inv-backdrop *::after {
      box-sizing: border-box;
    }

    @keyframes emInvFadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes emInvGoldPulse {
      0%, 100% {
        box-shadow: 0 0 10px rgba(214, 170, 88, 0.28), inset 0 0 12px rgba(214, 170, 88, 0.14);
        border-color: #c8a258;
      }
      50% {
        box-shadow: 0 0 22px rgba(240, 198, 108, 0.62), inset 0 0 18px rgba(240, 198, 108, 0.26);
        border-color: #f3d58c;
      }
    }

    .em-inv-shell {
      position: relative;
      width: min(1240px, 96vw);
      height: min(810px, 92vh);
      display: flex;
      flex-direction: column;
      background:
        linear-gradient(180deg, #16141a 0%, #0e0d12 48%, #0a090d 100%);
      border: 2px solid #6f583a;
      box-shadow:
        0 26px 70px rgba(0, 0, 0, 0.88),
        0 0 0 1px #1e1913,
        0 0 0 4px rgba(102, 80, 50, 0.32),
        inset 0 1px 0 rgba(235, 204, 142, 0.24),
        inset 0 0 40px rgba(0, 0, 0, 0.72);
      overflow: hidden;
    }

    .em-inv-shell::before {
      content: '';
      position: absolute;
      inset: 5px;
      border: 1px solid rgba(154, 123, 79, 0.26);
      pointer-events: none;
      z-index: 3;
    }

    .em-inv-shell::after {
      content: '';
      position: absolute;
      inset: 0;
      background-image: repeating-linear-gradient(
        0deg,
        rgba(255, 255, 255, 0.015) 0px,
        rgba(255, 255, 255, 0.015) 1px,
        transparent 1px,
        transparent 3px
      );
      pointer-events: none;
      z-index: 4;
    }

    /* Header */
    .em-inv-header {
      position: relative;
      z-index: 5;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 14px 22px 12px;
      background: linear-gradient(180deg, #1c1820 0%, #110f15 100%);
      border-bottom: 1px solid #59462f;
      box-shadow: inset 0 -1px 0 rgba(0, 0, 0, 0.75);
      flex-shrink: 0;
    }

    .em-inv-brand {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 210px;
    }

    .em-inv-brand-title {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      letter-spacing: 0.16em;
      color: #e4c98e;
      text-shadow: 0 2px 6px rgba(0, 0, 0, 0.85);
      text-transform: uppercase;
    }

    .em-inv-brand-sub {
      font-size: 11px;
      letter-spacing: 0.14em;
      color: #9b907f;
      text-transform: uppercase;
    }

    .em-inv-tabs {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      justify-content: center;
    }

    .em-inv-tab {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 9px 18px;
      background: linear-gradient(180deg, #1a171f 0%, #100e14 100%);
      border: 1px solid #4d3d29;
      color: #a89d8b;
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.13em;
      text-transform: uppercase;
      cursor: pointer;
      transition: border-color 120ms ease, color 120ms ease, background 120ms ease, transform 90ms ease;
    }

    .em-inv-tab:hover {
      color: #ead3a1;
      border-color: #9a7c4f;
      background: linear-gradient(180deg, #25202a 0%, #15121a 100%);
    }

    .em-inv-tab.is-active {
      color: #f3dca4;
      border-color: #c8a258;
      background: linear-gradient(180deg, #2b231b 0%, #181312 100%);
      box-shadow:
        0 0 14px rgba(196, 152, 74, 0.22),
        inset 0 1px 0 rgba(255, 226, 165, 0.26);
    }

    .em-inv-tab.is-active::after {
      content: '';
      position: absolute;
      left: 16%;
      right: 16%;
      bottom: -2px;
      height: 2px;
      background: linear-gradient(90deg, transparent, #e6c37a, transparent);
    }

    .em-inv-tab-badge {
      padding: 1px 6px;
      border-radius: 2px;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.06em;
      background: rgba(154, 123, 79, 0.2);
      border: 1px solid rgba(182, 146, 89, 0.42);
      color: #d6bc89;
      font-variant-numeric: tabular-nums;
    }

    .em-inv-tab-badge.is-gold-alert {
      background: rgba(218, 168, 68, 0.24);
      border-color: #eac46f;
      color: #ffe299;
      animation: emInvGoldPulse 1.8s infinite ease-in-out;
    }

    .em-inv-close-btn {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 7px 13px;
      background: linear-gradient(180deg, #231618 0%, #140c0e 100%);
      border: 1px solid #6b3b3d;
      color: #d9b6b6;
      font-family: inherit;
      font-size: 11px;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      cursor: pointer;
      transition: all 120ms ease;
      flex-shrink: 0;
    }

    .em-inv-close-btn:hover {
      border-color: #b8585b;
      color: #fff0f0;
      background: linear-gradient(180deg, #351b1e 0%, #1c0f11 100%);
    }

    /* Main Content Body */
    .em-inv-body {
      position: relative;
      z-index: 5;
      flex: 1;
      min-height: 0;
      display: flex;
      padding: 16px 20px;
      overflow: hidden;
    }

    /* Custom Gothic Scrollbars */
    .em-inv-scroll {
      overflow-y: auto;
      overflow-x: hidden;
      scrollbar-width: thin;
      scrollbar-color: #6b5438 #0d0c11;
    }

    .em-inv-scroll::-webkit-scrollbar {
      width: 7px;
    }

    .em-inv-scroll::-webkit-scrollbar-track {
      background: #0c0b10;
      border-left: 1px solid rgba(111, 88, 58, 0.25);
    }

    .em-inv-scroll::-webkit-scrollbar-thumb {
      background: linear-gradient(180deg, #7f6440 0%, #4d3b25 100%);
      border: 1px solid #2b2116;
    }

    .em-inv-scroll::-webkit-scrollbar-thumb:hover {
      background: #a48354;
    }

    /* Shared Panel Container */
    .em-inv-panel {
      display: flex;
      flex-direction: column;
      min-height: 0;
      background: linear-gradient(180deg, rgba(20, 18, 25, 0.94) 0%, rgba(11, 10, 15, 0.97) 100%);
      border: 1px solid #493a27;
      box-shadow:
        inset 0 1px 0 rgba(218, 186, 128, 0.12),
        inset 0 0 24px rgba(0, 0, 0, 0.55);
    }

    .em-inv-panel-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 14px;
      background: linear-gradient(180deg, rgba(34, 28, 24, 0.85) 0%, rgba(17, 15, 20, 0.9) 100%);
      border-bottom: 1px solid #433423;
      flex-shrink: 0;
    }

    .em-inv-panel-title {
      margin: 0;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.15em;
      color: #d7bc87;
      text-transform: uppercase;
    }

    .em-inv-panel-meta {
      font-size: 11px;
      color: #8f8474;
      letter-spacing: 0.08em;
      font-variant-numeric: tabular-nums;
    }

    /* ==================== TAB 1: EQUIPMENT ==================== */
    .em-inv-eq-layout {
      width: 100%;
      height: 100%;
      display: grid;
      grid-template-columns: 266px minmax(300px, 1fr) 368px;
      gap: 14px;
      min-height: 0;
    }

    .em-inv-loadout-list {
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      flex: 1;
      min-height: 0;
    }

    .em-inv-subhead {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.18em;
      color: #9e8865;
      text-transform: uppercase;
      padding-bottom: 4px;
      border-bottom: 1px solid rgba(111, 88, 58, 0.34);
      margin-top: 2px;
    }

    .em-inv-slot-card {
      position: relative;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 9px 10px;
      background: linear-gradient(180deg, rgba(24, 21, 29, 0.92) 0%, rgba(13, 12, 17, 0.96) 100%);
      border: 1px solid color-mix(in srgb, var(--rarity-color, #5c4b34) 48%, #2e261d);
      cursor: pointer;
      transition: border-color 120ms ease, background 120ms ease, box-shadow 120ms ease;
      text-align: left;
    }

    .em-inv-slot-card:hover {
      border-color: var(--rarity-color, #c4a060);
      background: linear-gradient(180deg, rgba(35, 30, 40, 0.95) 0%, rgba(18, 16, 23, 0.98) 100%);
      box-shadow: 0 0 12px color-mix(in srgb, var(--rarity-color, #c4a060) 24%, transparent);
    }

    .em-inv-slot-card.is-selected {
      border-color: #ebc97c;
      box-shadow:
        0 0 0 1px rgba(235, 201, 124, 0.45),
        0 0 16px rgba(214, 170, 88, 0.25),
        inset 0 0 14px rgba(214, 170, 88, 0.12);
    }

    .em-inv-slot-card.is-empty {
      border: 1px dashed #3d3328;
      background: rgba(12, 11, 16, 0.65);
      cursor: default;
      opacity: 0.72;
    }

    .em-inv-slot-card.is-empty:hover {
      border-color: #4f4132;
      box-shadow: none;
    }

    .em-inv-slot-icon {
      width: 44px;
      height: 44px;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      background: radial-gradient(circle at center, color-mix(in srgb, var(--rarity-color, #7a6343) 18%, #100e15) 0%, #09080d 100%);
      border: 1px solid color-mix(in srgb, var(--rarity-color, #6f583a) 62%, #241e17);
      padding: 4px;
    }

    .em-inv-slot-icon svg {
      width: 100%;
      height: 100%;
      display: block;
      shape-rendering: crispEdges;
      image-rendering: pixelated;
    }

    .em-inv-slot-info {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .em-inv-slot-label-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .em-inv-slot-label {
      font-size: 9px;
      letter-spacing: 0.15em;
      text-transform: uppercase;
      color: #8f826f;
    }

    .em-inv-active-pill {
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 0.1em;
      padding: 1px 5px;
      color: #ffe3a3;
      background: rgba(196, 146, 52, 0.24);
      border: 1px solid #cfa355;
      text-transform: uppercase;
    }

    .em-inv-slot-name {
      font-size: 12px;
      font-weight: 700;
      color: var(--rarity-color, #dfd6c7);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .em-inv-slot-sub {
      font-size: 11px;
      color: #9e968a;
      font-family: 'Crimson Text', Garamond, Georgia, serif;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .em-inv-unequip-btn {
      margin-top: 4px;
      align-self: flex-start;
      padding: 2px 7px;
      font-family: inherit;
      font-size: 9px;
      font-weight: 600;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      background: rgba(94, 34, 38, 0.36);
      border: 1px solid #75393d;
      color: #dfabab;
      cursor: pointer;
      transition: all 100ms ease;
    }

    .em-inv-unequip-btn:hover {
      background: rgba(145, 44, 48, 0.56);
      border-color: #c25b5f;
      color: #fff0f0;
    }

    .em-inv-buff-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-top: 2px;
    }

    .em-inv-buff-pill {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 5px 8px;
      font-size: 11px;
      background: rgba(20, 18, 25, 0.85);
      border: 1px solid rgba(154, 123, 79, 0.38);
      border-left: 3px solid var(--buff-color, #d6b26f);
    }

    /* Center Column: Filterable Inventory Grid */
    .em-inv-filter-bar {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 10px 12px;
      border-bottom: 1px solid #3a2e20;
      background: rgba(14, 13, 18, 0.9);
      flex-wrap: wrap;
      flex-shrink: 0;
    }

    .em-inv-filter-btn {
      padding: 5px 11px;
      background: #141218;
      border: 1px solid #443626;
      color: #9f9484;
      font-family: inherit;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      cursor: pointer;
      transition: all 110ms ease;
    }

    .em-inv-filter-btn:hover {
      color: #e6d1a4;
      border-color: #886c44;
    }

    .em-inv-filter-btn.is-active {
      background: linear-gradient(180deg, #2d241b 0%, #191411 100%);
      border-color: #c8a258;
      color: #f4dea8;
      box-shadow: inset 0 1px 0 rgba(255, 224, 160, 0.22);
    }

    .em-inv-grid-wrap {
      flex: 1;
      min-height: 0;
      padding: 12px;
    }

    .em-inv-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
      gap: 10px;
      align-content: start;
    }

    .em-inv-tile {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      padding: 10px 8px 9px;
      min-height: 120px;
      background:
        radial-gradient(circle at 50% 35%, color-mix(in srgb, var(--rarity-color, #9b8c74) 16%, rgba(20, 18, 25, 0.96)) 0%, rgba(11, 10, 15, 0.98) 76%);
      border: 1px solid color-mix(in srgb, var(--rarity-color, #7a684e) 56%, #2a2219);
      box-shadow: inset 0 0 14px color-mix(in srgb, var(--rarity-color, #7a684e) 12%, transparent);
      cursor: pointer;
      transition: transform 90ms ease, border-color 110ms ease, box-shadow 120ms ease;
      text-align: center;
    }

    .em-inv-tile:hover {
      transform: translateY(-1px);
      border-color: var(--rarity-color, #dfb975);
      box-shadow:
        0 4px 16px rgba(0, 0, 0, 0.65),
        0 0 14px color-mix(in srgb, var(--rarity-color, #dfb975) 32%, transparent);
    }

    .em-inv-tile.is-selected {
      border-color: #f4d68c;
      box-shadow:
        0 0 0 1px rgba(244, 214, 140, 0.55),
        0 0 18px color-mix(in srgb, var(--rarity-color, #f4d68c) 38%, transparent),
        inset 0 0 18px rgba(244, 214, 140, 0.14);
    }

    .em-inv-tile-top {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      font-size: 9px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }

    .em-inv-tile-tag {
      padding: 1px 4px;
      background: rgba(8, 7, 11, 0.78);
      border: 1px solid rgba(130, 108, 76, 0.36);
      color: #a89e8f;
    }

    .em-inv-tile-tag.is-equipped {
      background: rgba(196, 148, 56, 0.25);
      border-color: #d6ac5d;
      color: #ffe29f;
      font-weight: 700;
    }

    .em-inv-tile-count {
      padding: 1px 5px;
      background: rgba(14, 12, 18, 0.88);
      border: 1px solid rgba(205, 174, 118, 0.48);
      color: #f1ddad;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }

    .em-inv-tile-el {
      font-size: 11px;
      line-height: 1;
      text-shadow: 0 0 6px currentColor;
    }

    .em-inv-tile-icon {
      width: 46px;
      height: 46px;
      display: flex;
      align-items: center;
      justify-content: center;
      filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.75));
    }

    .em-inv-tile-icon svg {
      width: 100%;
      height: 100%;
      display: block;
      shape-rendering: crispEdges;
      image-rendering: pixelated;
    }

    .em-inv-tile-name {
      font-size: 11px;
      font-weight: 600;
      line-height: 1.25;
      color: var(--rarity-color, #ddd4c3);
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      word-break: break-word;
    }

    .em-inv-empty-state {
      padding: 40px 18px;
      text-align: center;
      color: #847a6c;
      font-family: 'Crimson Text', Garamond, Georgia, serif;
      font-size: 16px;
      font-style: italic;
    }

    /* Right Column: Inspection & Comparison Panel */
    .em-inv-inspect-panel {
      display: flex;
      flex-direction: column;
      min-height: 0;
    }

    .em-inv-inspect-scroll {
      flex: 1;
      min-height: 0;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .em-inv-inspect-head {
      display: flex;
      gap: 12px;
      align-items: flex-start;
      padding-bottom: 12px;
      border-bottom: 1px solid rgba(122, 97, 63, 0.4);
    }

    .em-inv-inspect-icon {
      width: 64px;
      height: 64px;
      flex-shrink: 0;
      padding: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: radial-gradient(circle at center, color-mix(in srgb, var(--rarity-color, #a38654) 24%, #141219) 0%, #09080d 100%);
      border: 1px solid var(--rarity-color, #8c7046);
      box-shadow: 0 0 18px color-mix(in srgb, var(--rarity-color, #a38654) 26%, transparent);
    }

    .em-inv-inspect-icon svg {
      width: 100%;
      height: 100%;
      display: block;
      shape-rendering: crispEdges;
      image-rendering: pixelated;
    }

    .em-inv-inspect-title-block {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .em-inv-inspect-name {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      line-height: 1.25;
      color: var(--rarity-color, #ebd7ae);
      text-shadow: 0 2px 6px rgba(0, 0, 0, 0.85);
    }

    .em-inv-badge-row {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }

    .em-inv-badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 7px;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.09em;
      text-transform: uppercase;
      background: rgba(16, 14, 20, 0.9);
      border: 1px solid #4d3e2b;
      color: #c9bfa9;
    }

    .em-inv-badge.is-rarity {
      color: var(--rarity-color, #ddd4c3);
      border-color: color-mix(in srgb, var(--rarity-color, #ddd4c3) 60%, #2a2118);
      background: color-mix(in srgb, var(--rarity-color, #ddd4c3) 12%, #110f15);
    }

    .em-inv-badge.is-element {
      color: var(--el-color, #d6ccb8);
      border-color: color-mix(in srgb, var(--el-color, #d6ccb8) 58%, #26201b);
      background: color-mix(in srgb, var(--el-color, #d6ccb8) 12%, #121016);
    }

    .em-inv-badge.is-equipped {
      color: #ffe3a3;
      border-color: #d6ac5d;
      background: rgba(196, 146, 52, 0.22);
    }

    /* Comparison Table */
    .em-inv-compare-box {
      background: rgba(9, 8, 13, 0.78);
      border: 1px solid #3c2f21;
      padding: 10px 11px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .em-inv-compare-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-bottom: 6px;
      border-bottom: 1px solid rgba(111, 88, 58, 0.34);
      font-size: 10px;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: #a99778;
    }

    .em-inv-compare-vs {
      color: #d9c39b;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 190px;
    }

    .em-inv-stat-table {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .em-inv-stat-row {
      display: grid;
      grid-template-columns: 1fr auto auto;
      align-items: center;
      gap: 10px;
      padding: 3px 4px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.035);
      font-size: 12px;
    }

    .em-inv-stat-row:last-child {
      border-bottom: none;
    }

    .em-inv-stat-label {
      color: #a69d8e;
      font-size: 11px;
      letter-spacing: 0.05em;
    }

    .em-inv-stat-val {
      color: #ece3d2;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      text-align: right;
    }

    .em-inv-stat-delta {
      min-width: 72px;
      text-align: right;
      font-size: 11px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }

    .em-inv-stat-delta.is-up {
      color: #6fd18b;
    }

    .em-inv-stat-delta.is-down {
      color: #e46363;
    }

    .em-inv-stat-delta.is-eq {
      color: #6d665c;
    }

    .em-inv-special-box {
      padding: 9px 11px;
      background: linear-gradient(180deg, rgba(46, 35, 20, 0.56) 0%, rgba(22, 17, 13, 0.8) 100%);
      border: 1px solid #7c6036;
      border-left: 3px solid #dfb464;
    }

    .em-inv-special-title {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #e9c57a;
      margin-bottom: 3px;
    }

    .em-inv-special-text {
      font-family: 'Crimson Text', Garamond, Georgia, serif;
      font-size: 14px;
      line-height: 1.4;
      color: #f0e4cc;
    }

    .em-inv-mod-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 8px;
    }

    .em-inv-mod-pill {
      padding: 3px 8px;
      font-size: 11px;
      font-weight: 600;
      color: #d7e7c8;
      background: rgba(58, 94, 65, 0.24);
      border: 1px solid rgba(111, 209, 139, 0.36);
    }

    .em-inv-lore-quote {
      margin: 0;
      padding: 10px 12px;
      background: rgba(10, 9, 13, 0.65);
      border-left: 2px solid #7c6340;
      font-family: 'Crimson Text', Garamond, Georgia, serif;
      font-size: 14.5px;
      font-style: italic;
      line-height: 1.5;
      color: #bcb2a0;
    }

    .em-inv-inspect-actions {
      padding: 12px 14px;
      border-top: 1px solid #443524;
      background: linear-gradient(180deg, rgba(20, 17, 22, 0.96) 0%, rgba(12, 10, 14, 0.99) 100%);
      display: flex;
      flex-direction: column;
      gap: 8px;
      flex-shrink: 0;
    }

    .em-inv-action-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }

    .em-inv-btn {
      padding: 9px 11px;
      font-family: inherit;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.11em;
      text-transform: uppercase;
      border: 1px solid #7e633c;
      background: linear-gradient(180deg, #2d241b 0%, #171310 100%);
      color: #f0dbb0;
      cursor: pointer;
      transition: all 110ms ease;
    }

    .em-inv-btn:hover:not(:disabled) {
      border-color: #dfba72;
      background: linear-gradient(180deg, #3e3123 0%, #211a14 100%);
      color: #fff2d1;
      box-shadow: 0 0 12px rgba(214, 170, 88, 0.22);
    }

    .em-inv-btn:disabled {
      opacity: 0.44;
      cursor: not-allowed;
      filter: grayscale(0.45);
    }

    .em-inv-btn.is-primary {
      border-color: #b78d4a;
      background: linear-gradient(180deg, #3c2e1c 0%, #21180f 100%);
      color: #fae5b4;
    }

    .em-inv-btn.is-danger {
      border-color: #77383a;
      background: linear-gradient(180deg, #2d1517 0%, #180c0d 100%);
      color: #e4b0b0;
    }

    .em-inv-btn.is-danger:hover:not(:disabled) {
      border-color: #c9585c;
      background: linear-gradient(180deg, #431c1f 0%, #220e10 100%);
      color: #ffdede;
      box-shadow: 0 0 12px rgba(196, 74, 78, 0.26);
    }

    .em-inv-btn.is-full {
      width: 100%;
    }

    /* ==================== TAB 2: CHARACTER ==================== */
    .em-inv-char-layout {
      width: 100%;
      height: 100%;
      display: grid;
      grid-template-columns: 1.08fr 0.92fr;
      gap: 16px;
      min-height: 0;
    }

    .em-inv-char-col {
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      flex: 1;
      min-height: 0;
    }

    .em-inv-knight-banner {
      display: flex;
      align-items: center;
      gap: 16px;
      padding: 14px 16px;
      background:
        radial-gradient(ellipse at 18% 50%, rgba(164, 126, 66, 0.14) 0%, rgba(12, 11, 16, 0.95) 68%);
      border: 1px solid #634d32;
      box-shadow: inset 0 1px 0 rgba(232, 198, 134, 0.18);
    }

    .em-inv-crest-svg {
      width: 78px;
      height: 88px;
      flex-shrink: 0;
      filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.85));
    }

    .em-inv-knight-meta {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .em-inv-knight-kicker {
      font-size: 10px;
      letter-spacing: 0.2em;
      text-transform: uppercase;
      color: #a48e6c;
    }

    .em-inv-knight-title {
      margin: 0;
      font-size: 21px;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: #f0d7a0;
      text-shadow: 0 2px 8px rgba(0, 0, 0, 0.9);
    }

    .em-inv-knight-level-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
      font-size: 12px;
      color: #c2b6a1;
      font-variant-numeric: tabular-nums;
    }

    .em-inv-xp-track {
      position: relative;
      height: 11px;
      background: #09080c;
      border: 1px solid #59462f;
      overflow: hidden;
      margin-top: 2px;
    }

    .em-inv-xp-fill {
      height: 100%;
      background: linear-gradient(90deg, #7f5d2b 0%, #cf9f4c 60%, #f4d284 100%);
      box-shadow: 0 0 10px rgba(235, 193, 102, 0.45);
      transition: width 220ms ease;
    }

    .em-inv-sp-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 11px 14px;
      background: rgba(15, 13, 19, 0.9);
      border: 1px solid #443626;
      color: #968b7a;
      font-size: 12px;
      letter-spacing: 0.1em;
      text-transform: uppercase;
    }

    .em-inv-sp-banner.has-points {
      background: linear-gradient(90deg, rgba(66, 48, 22, 0.85) 0%, rgba(36, 26, 15, 0.92) 100%);
      border: 1px solid #d7ae5b;
      color: #ffe5a3;
      font-weight: 700;
      animation: emInvGoldPulse 2s infinite ease-in-out;
    }

    .em-inv-sp-count {
      padding: 3px 10px;
      background: rgba(0, 0, 0, 0.45);
      border: 1px solid currentColor;
      font-size: 13px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }

    .em-inv-attr-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .em-inv-attr-row {
      display: grid;
      grid-template-columns: 44px 1fr auto auto;
      align-items: center;
      gap: 12px;
      padding: 11px 13px;
      background: linear-gradient(180deg, rgba(22, 19, 27, 0.92) 0%, rgba(12, 11, 16, 0.96) 100%);
      border: 1px solid #473826;
    }

    .em-inv-attr-glyph {
      width: 42px;
      height: 42px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 18px;
      color: #dfc184;
      background: radial-gradient(circle, rgba(168, 130, 72, 0.2) 0%, rgba(10, 9, 13, 0.95) 75%);
      border: 1px solid #6b5436;
    }

    .em-inv-attr-copy {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .em-inv-attr-name {
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 0.11em;
      text-transform: uppercase;
      color: #ebd6ab;
    }

    .em-inv-attr-desc {
      font-family: 'Crimson Text', Garamond, Georgia, serif;
      font-size: 13.5px;
      line-height: 1.3;
      color: #a99f8f;
    }

    .em-inv-attr-hint {
      font-size: 10.5px;
      letter-spacing: 0.05em;
      color: #88a987;
    }

    .em-inv-attr-val {
      min-width: 40px;
      text-align: center;
      font-size: 22px;
      font-weight: 700;
      color: #f4e1b6;
      font-variant-numeric: tabular-nums;
      text-shadow: 0 2px 6px rgba(0, 0, 0, 0.85);
    }

    .em-inv-attr-plus {
      width: 38px;
      height: 38px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-family: inherit;
      font-size: 20px;
      font-weight: 700;
      background: linear-gradient(180deg, #3c2e1c 0%, #1e160d 100%);
      border: 1px solid #cfa557;
      color: #ffe5a5;
      cursor: pointer;
      transition: all 110ms ease;
    }

    .em-inv-attr-plus:hover:not(:disabled) {
      background: linear-gradient(180deg, #544024 0%, #2d2011 100%);
      border-color: #f7da92;
      box-shadow: 0 0 14px rgba(235, 193, 102, 0.45);
      transform: scale(1.04);
    }

    .em-inv-attr-plus:disabled {
      opacity: 0.28;
      border-color: #463a2b;
      color: #7d7467;
      background: #131117;
      cursor: not-allowed;
    }

    /* Derived Combat Stats & Crusade Record */
    .em-inv-derived-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 9px;
    }

    .em-inv-derived-card {
      padding: 10px 12px;
      background: rgba(11, 10, 15, 0.88);
      border: 1px solid #3f3223;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .em-inv-derived-label {
      font-size: 10px;
      letter-spacing: 0.13em;
      text-transform: uppercase;
      color: #968975;
    }

    .em-inv-derived-val {
      font-size: 18px;
      font-weight: 700;
      color: #efe2c6;
      font-variant-numeric: tabular-nums;
    }

    .em-inv-derived-sub {
      font-family: 'Crimson Text', Garamond, Georgia, serif;
      font-size: 12.5px;
      color: #8b8273;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .em-inv-record-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .em-inv-record-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 12px;
      background: rgba(11, 10, 15, 0.82);
      border: 1px solid #352b1f;
      font-size: 12px;
    }

    .em-inv-record-label {
      color: #afa493;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      font-size: 11px;
    }

    .em-inv-record-val {
      color: #ead4a3;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }

    /* ==================== TAB 3: CHRONICLE & LORE ==================== */
    .em-inv-lore-layout {
      width: 100%;
      height: 100%;
      display: grid;
      grid-template-columns: 1.38fr 0.82fr;
      gap: 16px;
      min-height: 0;
    }

    .em-inv-lore-list {
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 11px;
      flex: 1;
      min-height: 0;
    }

    .em-inv-monolith-card {
      padding: 13px 15px;
      background: linear-gradient(180deg, rgba(23, 20, 27, 0.94) 0%, rgba(12, 11, 16, 0.96) 100%);
      border: 1px solid #59462f;
      box-shadow: inset 0 1px 0 rgba(230, 198, 134, 0.14);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .em-inv-monolith-card.is-unread {
      background: rgba(12, 11, 16, 0.62);
      border: 1px dashed #3a3025;
      opacity: 0.72;
    }

    .em-inv-monolith-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }

    .em-inv-monolith-title-wrap {
      display: flex;
      align-items: center;
      gap: 9px;
    }

    .em-inv-monolith-num {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 30px;
      height: 22px;
      padding: 0 6px;
      font-size: 11px;
      font-weight: 700;
      color: #e6c680;
      background: rgba(154, 123, 79, 0.18);
      border: 1px solid #755c3a;
    }

    .em-inv-monolith-card.is-unread .em-inv-monolith-num {
      color: #776d5f;
      background: rgba(60, 52, 44, 0.2);
      border-color: #3d342a;
    }

    .em-inv-monolith-title {
      font-size: 13.5px;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: #edd8aa;
    }

    .em-inv-monolith-card.is-unread .em-inv-monolith-title {
      color: #8b8172;
      font-weight: 600;
    }

    .em-inv-region-tag {
      padding: 2px 8px;
      font-size: 10px;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: #b7a88f;
      background: rgba(10, 9, 14, 0.85);
      border: 1px solid #483928;
    }

    .em-inv-monolith-text {
      margin: 0;
      padding-left: 12px;
      border-left: 2px solid #7c623d;
      font-family: 'Crimson Text', Garamond, Georgia, serif;
      font-size: 15px;
      line-height: 1.55;
      color: #cfc5b3;
      white-space: pre-line;
    }

    .em-inv-monolith-hint {
      font-family: 'Crimson Text', Garamond, Georgia, serif;
      font-size: 13.5px;
      font-style: italic;
      color: #756c5f;
    }

    .em-inv-checklist-col {
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      flex: 1;
      min-height: 0;
    }

    .em-inv-seal-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      background: linear-gradient(180deg, rgba(35, 22, 24, 0.7) 0%, rgba(16, 12, 15, 0.9) 100%);
      border: 1px solid #6b433c;
    }

    .em-inv-seal-pips {
      display: flex;
      gap: 7px;
      align-items: center;
    }

    .em-inv-seal-pip {
      width: 14px;
      height: 14px;
      transform: rotate(45deg);
      border: 1px solid #7e5a42;
      background: #141015;
    }

    .em-inv-seal-pip.is-broken {
      border-color: #f3c66f;
      background: radial-gradient(circle, #ffe5a2 0%, #c85838 75%);
      box-shadow: 0 0 9px rgba(235, 134, 72, 0.7);
    }

    .em-inv-check-list {
      display: flex;
      flex-direction: column;
      gap: 7px;
    }

    .em-inv-check-item {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 9px 11px;
      background: rgba(13, 12, 17, 0.88);
      border: 1px solid #3c3022;
    }

    .em-inv-check-item.is-done {
      border-color: #6c5739;
      background: linear-gradient(90deg, rgba(36, 29, 20, 0.72) 0%, rgba(15, 13, 18, 0.92) 100%);
    }

    .em-inv-check-item.is-boss-slain {
      border-color: #8c4a40;
      background: linear-gradient(90deg, rgba(50, 22, 24, 0.65) 0%, rgba(16, 12, 16, 0.92) 100%);
    }

    .em-inv-check-mark {
      font-size: 13px;
      line-height: 1.2;
      flex-shrink: 0;
      color: #6b6256;
    }

    .em-inv-check-item.is-done .em-inv-check-mark {
      color: #e6c37a;
    }

    .em-inv-check-item.is-boss-slain .em-inv-check-mark {
      color: #f0866e;
    }

    .em-inv-check-info {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .em-inv-check-name {
      font-size: 12px;
      font-weight: 700;
      color: #e4d6bb;
    }

    .em-inv-check-item:not(.is-done):not(.is-boss-slain) .em-inv-check-name {
      color: #8e8476;
      font-weight: 600;
    }

    .em-inv-check-sub {
      font-family: 'Crimson Text', Garamond, Georgia, serif;
      font-size: 13px;
      color: #93897a;
    }

    .em-inv-status-pill {
      align-self: center;
      padding: 2px 7px;
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      border: 1px solid #483d31;
      color: #867c6f;
      flex-shrink: 0;
    }

    .em-inv-status-pill.is-slain {
      border-color: #b5574d;
      color: #f6b0a6;
      background: rgba(154, 48, 42, 0.25);
    }

    .em-inv-status-pill.is-found {
      border-color: #a18249;
      color: #ebd096;
      background: rgba(164, 128, 60, 0.18);
    }

    /* Footer Bar */
    .em-inv-footer {
      position: relative;
      z-index: 5;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      padding: 8px 22px;
      background: #0b0a0e;
      border-top: 1px solid #463725;
      font-size: 11px;
      color: #8e8373;
      letter-spacing: 0.09em;
      flex-shrink: 0;
      flex-wrap: wrap;
    }

    .em-inv-footer-stats {
      display: flex;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
      font-variant-numeric: tabular-nums;
    }

    .em-inv-footer-stats strong {
      color: #dfca9b;
      font-weight: 700;
    }

    .em-inv-kbd {
      display: inline-block;
      padding: 1px 5px;
      margin: 0 2px;
      font-size: 10px;
      color: #d7c39a;
      background: #1a1720;
      border: 1px solid #59462f;
    }

    @media (max-width: 1040px) {
      .em-inv-eq-layout {
        grid-template-columns: 225px minmax(240px, 1fr) 310px;
      }
    }

    @media (max-width: 860px) {
      .em-inv-header {
        flex-wrap: wrap;
        padding: 10px 14px;
      }
      .em-inv-eq-layout,
      .em-inv-char-layout,
      .em-inv-lore-layout {
        grid-template-columns: 1fr;
        overflow-y: auto;
      }
      .em-inv-panel {
        min-height: 280px;
      }
    }
  `;
  document.head.appendChild(style);
}

export class InventoryModal {
  private readonly root: HTMLElement;
  private readonly callbacks: InventoryCallbacks;
  private readonly backdrop: HTMLDivElement;

  private openFlag = false;
  private activeTab: InventoryTab = 'equipment';
  private activeFilter: InventoryFilter = 'all';
  private state: InventoryRenderState | null = null;
  private selectedTarget: InspectTarget | null = null;
  private hoveredTarget: InspectTarget | null = null;

  private readonly boundKeyDown: (e: KeyboardEvent) => void;
  private readonly boundClick: (e: MouseEvent) => void;
  private readonly boundMouseOver: (e: MouseEvent) => void;
  private readonly boundMouseLeave: (e: MouseEvent) => void;

  constructor(root: HTMLElement, callbacks: InventoryCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    injectStylesOnce();

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'em-inv-backdrop';
    this.backdrop.setAttribute('role', 'dialog');
    this.backdrop.setAttribute('aria-modal', 'true');
    this.backdrop.setAttribute('aria-label', 'Reliquary & Character Ledger');

    this.boundKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);
    this.boundClick = (e: MouseEvent) => this.handleClick(e);
    this.boundMouseOver = (e: MouseEvent) => this.handleMouseOver(e);
    this.boundMouseLeave = () => this.handleMouseLeave();

    this.backdrop.addEventListener('click', this.boundClick);
    this.backdrop.addEventListener('mouseover', this.boundMouseOver);
    this.backdrop.addEventListener('mouseleave', this.boundMouseLeave);

    this.root.appendChild(this.backdrop);
  }

  public isOpen(): boolean {
    return this.openFlag;
  }

  public open(state: InventoryRenderState, initialTab: InventoryTab = 'equipment'): void {
    this.state = state;
    this.activeTab = initialTab;
    this.hoveredTarget = null;
    this.ensureValidSelection();

    if (!this.openFlag) {
      this.openFlag = true;
      window.addEventListener('keydown', this.boundKeyDown, true);
    }

    this.backdrop.classList.add('is-open');
    this.render();
  }

  public close(): void {
    if (!this.openFlag) return;
    this.openFlag = false;
    this.hoveredTarget = null;
    this.backdrop.classList.remove('is-open');
    window.removeEventListener('keydown', this.boundKeyDown, true);
  }

  public refresh(state: InventoryRenderState): void {
    this.state = state;
    if (this.hoveredTarget && !this.targetExists(this.hoveredTarget)) {
      this.hoveredTarget = null;
    }
    this.ensureValidSelection();
    if (this.openFlag) {
      this.render();
    }
  }

  private playClick(): void {
    this.callbacks.onUiClick?.();
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.openFlag) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.playClick();
      this.callbacks.onClose();
      return;
    }

    if (e.key === '1') {
      e.preventDefault();
      this.switchTab('equipment');
    } else if (e.key === '2') {
      e.preventDefault();
      this.switchTab('character');
    } else if (e.key === '3') {
      e.preventDefault();
      this.switchTab('lore');
    }
  }

  private switchTab(tab: InventoryTab): void {
    if (this.activeTab === tab) return;
    this.activeTab = tab;
    this.hoveredTarget = null;
    this.playClick();
    this.render();
  }

  private handleClick(e: MouseEvent): void {
    if (!this.openFlag || !this.state) return;

    if (e.target === this.backdrop) {
      this.playClick();
      this.callbacks.onClose();
      return;
    }

    const targetEl = e.target as HTMLElement | null;
    if (!targetEl) return;

    const actionEl = targetEl.closest<HTMLElement>('[data-action]');
    if (actionEl) {
      const action = actionEl.dataset.action;
      if (!action) return;

      // Prevent outer slot selection when clicking nested buttons (e.g. Unequip Relic)
      e.stopPropagation();

      if ((actionEl as HTMLButtonElement).disabled) return;

      switch (action) {
        case 'close':
          this.playClick();
          this.callbacks.onClose();
          return;
        case 'tab': {
          const tab = actionEl.dataset.tab as InventoryTab | undefined;
          if (tab === 'equipment' || tab === 'character' || tab === 'lore') {
            this.switchTab(tab);
          }
          return;
        }
        case 'filter': {
          const filter = actionEl.dataset.filter as InventoryFilter | undefined;
          if (filter && filter !== this.activeFilter) {
            this.activeFilter = filter;
            this.hoveredTarget = null;
            this.playClick();
            this.render();
          }
          return;
        }
        case 'equip-weapon': {
          const instanceId = actionEl.dataset.id;
          const slot = actionEl.dataset.slot === '1' ? 1 : 0;
          if (instanceId) {
            this.playClick();
            this.callbacks.onEquipWeapon(instanceId, slot);
          }
          return;
        }
        case 'salvage-weapon': {
          const instanceId = actionEl.dataset.id;
          if (instanceId) {
            this.playClick();
            this.callbacks.onSalvageWeapon(instanceId);
          }
          return;
        }
        case 'equip-relic': {
          const instanceId = actionEl.dataset.id;
          const slot = actionEl.dataset.slot === '1' ? 1 : 0;
          if (instanceId) {
            this.playClick();
            this.callbacks.onEquipRelic(instanceId, slot);
          }
          return;
        }
        case 'unequip-relic': {
          const slot = actionEl.dataset.slot === '1' ? 1 : 0;
          this.playClick();
          this.callbacks.onUnequipRelic(slot);
          return;
        }
        case 'salvage-relic': {
          const instanceId = actionEl.dataset.id;
          if (instanceId) {
            this.playClick();
            this.callbacks.onSalvageRelic(instanceId);
          }
          return;
        }
        case 'use-consumable': {
          const id = actionEl.dataset.id;
          if (id) {
            this.playClick();
            this.callbacks.onUseConsumable(id);
          }
          return;
        }
        case 'allocate-attr': {
          const attr = actionEl.dataset.attr as keyof PlayerAttributes | undefined;
          if (attr === 'vit' || attr === 'str' || attr === 'dex' || attr === 'end') {
            this.playClick();
            this.callbacks.onAllocateAttribute(attr);
          }
          return;
        }
      }
    }

    const inspectEl = targetEl.closest<HTMLElement>('[data-inspect-kind]');
    if (inspectEl) {
      const ref = this.parseInspectElement(inspectEl);
      if (ref) {
        this.selectedTarget = ref;
        this.hoveredTarget = null;
        this.playClick();
        this.syncSelectedClasses();
        this.updateInspectPanelOnly();
      }
    }
  }

  private handleMouseOver(e: MouseEvent): void {
    if (!this.openFlag || this.activeTab !== 'equipment' || !this.state) return;
    const targetEl = e.target as HTMLElement | null;
    if (!targetEl) return;

    // Keep currently displayed item locked while cursor interacts with the inspection panel itself
    if (targetEl.closest('[data-role="inspect-panel"]')) {
      if (this.hoveredTarget) {
        this.selectedTarget = this.hoveredTarget;
        this.hoveredTarget = null;
        this.syncSelectedClasses();
      }
      return;
    }

    const inspectEl = targetEl.closest<HTMLElement>('[data-inspect-kind]');
    if (inspectEl) {
      const ref = this.parseInspectElement(inspectEl);
      if (ref && !this.sameTarget(ref, this.hoveredTarget)) {
        this.hoveredTarget = ref;
        this.updateInspectPanelOnly();
      }
      return;
    }

    // Moving outside the equipment workspace (e.g. header/footer/backdrop) reverts unpinned hover
    if (this.hoveredTarget && !targetEl.closest('.em-inv-eq-layout')) {
      this.hoveredTarget = null;
      this.updateInspectPanelOnly();
    }
  }

  private handleMouseLeave(): void {
    if (!this.openFlag || !this.hoveredTarget) return;
    this.hoveredTarget = null;
    this.updateInspectPanelOnly();
  }

  private parseInspectElement(el: HTMLElement): InspectTarget | null {
    const kind = el.dataset.inspectKind;
    const key = el.dataset.inspectKey;
    const source = el.dataset.inspectSource;
    if (!kind || !key) return null;
    if (kind === 'weapon') {
      return {
        kind: 'weapon',
        key,
        source: source === 'primary' || source === 'secondary' || source === 'bag' ? source : undefined,
      };
    }
    if (kind === 'relic') {
      return {
        kind: 'relic',
        key,
        source: source === 'slot0' || source === 'slot1' || source === 'bag' ? source : undefined,
      };
    }
    if (kind === 'consumable') {
      return { kind: 'consumable', key };
    }
    return null;
  }

  private sameTarget(a: InspectTarget | null, b: InspectTarget | null): boolean {
    if (!a || !b) return false;
    return a.kind === b.kind && a.key === b.key;
  }

  private targetExists(target: InspectTarget): boolean {
    if (!this.state) return false;
    const { player } = this.state;
    if (target.kind === 'weapon') {
      return this.resolveWeapon(player, target.key) !== null;
    }
    if (target.kind === 'relic') {
      return this.resolveRelic(player, target.key) !== null;
    }
    const stack = player.consumables.find((c) => c.id === target.key && c.count > 0);
    return Boolean(stack && lookupConsumable(stack.id));
  }

  private ensureValidSelection(): void {
    if (!this.state) {
      this.selectedTarget = null;
      return;
    }
    if (this.selectedTarget && this.targetExists(this.selectedTarget)) {
      return;
    }
    const { player } = this.state;
    const firstBagWeapon = player.weaponsInventory[0];
    if (firstBagWeapon) {
      this.selectedTarget = { kind: 'weapon', key: getWeaponKey(firstBagWeapon), source: 'bag' };
      return;
    }
    const firstBagRelic = player.relicsInventory[0];
    if (firstBagRelic) {
      this.selectedTarget = { kind: 'relic', key: getRelicKey(firstBagRelic), source: 'bag' };
      return;
    }
    const firstConsumable = player.consumables.find((c) => c.count > 0 && lookupConsumable(c.id));
    if (firstConsumable) {
      this.selectedTarget = { kind: 'consumable', key: firstConsumable.id };
      return;
    }
    this.selectedTarget = { kind: 'weapon', key: getWeaponKey(player.primaryWeapon), source: 'primary' };
  }

  private resolveWeapon(player: PlayerCombatState, key: string): WeaponDef | null {
    if (getWeaponKey(player.primaryWeapon) === key) return player.primaryWeapon;
    if (player.secondaryWeapon && getWeaponKey(player.secondaryWeapon) === key) {
      return player.secondaryWeapon;
    }
    return player.weaponsInventory.find((w) => getWeaponKey(w) === key) ?? null;
  }

  private resolveRelic(player: PlayerCombatState, key: string): RelicDef | null {
    if (player.relics[0] && getRelicKey(player.relics[0]) === key) return player.relics[0];
    if (player.relics[1] && getRelicKey(player.relics[1]) === key) return player.relics[1];
    return player.relicsInventory.find((r) => getRelicKey(r) === key) ?? null;
  }

  private getWeaponEquippedSlot(player: PlayerCombatState, weapon: WeaponDef): 0 | 1 | null {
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

  private getRelicEquippedSlot(player: PlayerCombatState, relic: RelicDef): 0 | 1 | null {
    const key = getRelicKey(relic);
    if (player.relics[0] && (player.relics[0] === relic || getRelicKey(player.relics[0]) === key)) {
      return 0;
    }
    if (player.relics[1] && (player.relics[1] === relic || getRelicKey(player.relics[1]) === key)) {
      return 1;
    }
    return null;
  }

  private getActiveWeapon(player: PlayerCombatState): WeaponDef {
    if (player.activeSlot === 1 && player.secondaryWeapon) {
      return player.secondaryWeapon;
    }
    return player.primaryWeapon;
  }

  private syncSelectedClasses(): void {
    const nodes = this.backdrop.querySelectorAll<HTMLElement>('[data-inspect-kind]');
    nodes.forEach((node) => {
      const ref = this.parseInspectElement(node);
      if (this.sameTarget(ref, this.selectedTarget)) {
        node.classList.add('is-selected');
      } else {
        node.classList.remove('is-selected');
      }
    });
  }

  private updateInspectPanelOnly(): void {
    if (!this.state) return;
    const container = this.backdrop.querySelector<HTMLElement>('[data-role="inspect-panel"]');
    if (!container) return;
    container.innerHTML = this.renderInspectPanelInner(this.state);
  }

  private captureScrollPositions(): Map<string, number> {
    const map = new Map<string, number>();
    this.backdrop.querySelectorAll<HTMLElement>('[data-scroll-key]').forEach((el) => {
      const key = el.dataset.scrollKey;
      if (key) map.set(key, el.scrollTop);
    });
    return map;
  }

  private restoreScrollPositions(saved: Map<string, number>): void {
    this.backdrop.querySelectorAll<HTMLElement>('[data-scroll-key]').forEach((el) => {
      const key = el.dataset.scrollKey;
      if (!key) return;
      const top = saved.get(key);
      if (typeof top === 'number') {
        el.scrollTop = top;
      }
    });
  }

  private render(): void {
    if (!this.state) return;
    const scrollPositions = this.captureScrollPositions();
    const s = this.state;
    const { player } = s;
    const title = getCurseTitle(player.level);
    const readCount = ALL_LORE_ENTRIES.filter((entry) => s.readMonoliths.includes(entry.id)).length;
    const activeWeapon = this.getActiveWeapon(player);

    const bodyHtml =
      this.activeTab === 'equipment'
        ? this.renderEquipmentTab(s)
        : this.activeTab === 'character'
          ? this.renderCharacterTab(s)
          : this.renderLoreTab(s);

    this.backdrop.innerHTML = `
      <div class="em-inv-shell">
        <header class="em-inv-header">
          <div class="em-inv-brand">
            <h1 class="em-inv-brand-title">Reliquary of Ash</h1>
            <div class="em-inv-brand-sub">LVL ${player.level} · ${escapeHtml(title)}</div>
          </div>

          <nav class="em-inv-tabs" role="tablist" aria-label="Inventory sections">
            <button
              type="button"
              class="em-inv-tab ${this.activeTab === 'equipment' ? 'is-active' : ''}"
              role="tab"
              aria-selected="${this.activeTab === 'equipment'}"
              data-action="tab"
              data-tab="equipment"
            >
              <span>Arsenal &amp; Relics</span>
            </button>
            <button
              type="button"
              class="em-inv-tab ${this.activeTab === 'character' ? 'is-active' : ''}"
              role="tab"
              aria-selected="${this.activeTab === 'character'}"
              data-action="tab"
              data-tab="character"
            >
              <span>Cursed Knight</span>
              ${
                player.skillPoints > 0
                  ? `<span class="em-inv-tab-badge is-gold-alert">+${player.skillPoints} SP</span>`
                  : ''
              }
            </button>
            <button
              type="button"
              class="em-inv-tab ${this.activeTab === 'lore' ? 'is-active' : ''}"
              role="tab"
              aria-selected="${this.activeTab === 'lore'}"
              data-action="tab"
              data-tab="lore"
            >
              <span>Chronicle &amp; Lore</span>
              <span class="em-inv-tab-badge">${readCount}/${ALL_LORE_ENTRIES.length}</span>
            </button>
          </nav>

          <button type="button" class="em-inv-close-btn" data-action="close" aria-label="Close inventory">
            <span>Close</span>
            <span>✕</span>
          </button>
        </header>

        <main class="em-inv-body">
          ${bodyHtml}
        </main>

        <footer class="em-inv-footer">
          <div class="em-inv-footer-stats">
            <span>Wielding: <strong>${escapeHtml(activeWeapon.name)}</strong></span>
            <span>Soul XP: <strong>${Math.floor(player.xp)} / ${Math.floor(player.xpToNext)}</strong></span>
            <span>Elder Seals: <strong>${s.brokenSealsCount} / ${s.totalSealsCount}</strong></span>
          </div>
          <div>
            <span class="em-inv-kbd">1</span><span class="em-inv-kbd">2</span><span class="em-inv-kbd">3</span> Tabs
            &nbsp;·&nbsp;
            <span class="em-inv-kbd">I</span> / <span class="em-inv-kbd">Tab</span> / <span class="em-inv-kbd">Esc</span> Return
          </div>
        </footer>
      </div>
    `;

    this.restoreScrollPositions(scrollPositions);
  }

  // ===========================================================================
  // TAB 1: ARSENAL & RELICS
  // ===========================================================================
  private renderEquipmentTab(s: InventoryRenderState): string {
    const { player } = s;
    const validConsumables = player.consumables.filter((c) => c.count > 0 && Boolean(lookupConsumable(c.id)));
    const totalCount =
      player.weaponsInventory.length + player.relicsInventory.length + validConsumables.length;

    return `
      <div class="em-inv-eq-layout">
        <!-- LEFT COLUMN: EQUIPPED LOADOUT -->
        <section class="em-inv-panel" aria-label="Equipped loadout">
          <div class="em-inv-panel-head">
            <h2 class="em-inv-panel-title">Equipped Loadout</h2>
            <span class="em-inv-panel-meta">Slot ${player.activeSlot === 0 ? 'I' : 'II'} Drawn</span>
          </div>
          <div class="em-inv-loadout-list em-inv-scroll" data-scroll-key="eq-loadout">
            <div class="em-inv-subhead">Arms of the Vigil</div>
            ${this.renderEquippedWeaponSlot(player.primaryWeapon, 0, player.activeSlot === 0)}
            ${this.renderEquippedWeaponSlot(player.secondaryWeapon, 1, player.activeSlot === 1)}

            <div class="em-inv-subhead">Attuned Relics</div>
            ${this.renderEquippedRelicSlot(player.relics[0], 0)}
            ${this.renderEquippedRelicSlot(player.relics[1], 1)}

            ${
              player.buffs.length > 0
                ? `
                  <div class="em-inv-subhead">Active Oaths &amp; Infusions</div>
                  <div class="em-inv-buff-list">
                    ${player.buffs
                      .map(
                        (buff) => `
                          <div class="em-inv-buff-pill" style="--buff-color:${escapeHtml(hexNumberToCss(buff.color))}">
                            <span>${escapeHtml(buff.name)}</span>
                            <strong>${Math.ceil(buff.remainingSec)}s</strong>
                          </div>
                        `
                      )
                      .join('')}
                  </div>
                `
                : ''
            }
          </div>
        </section>

        <!-- CENTER COLUMN: FILTERABLE INVENTORY GRID -->
        <section class="em-inv-panel" aria-label="Inventory satchel">
          <div class="em-inv-panel-head">
            <h2 class="em-inv-panel-title">Reliquary Satchel</h2>
            <span class="em-inv-panel-meta">${totalCount} Possessions</span>
          </div>
          <div class="em-inv-filter-bar" role="toolbar" aria-label="Filter inventory">
            ${this.renderFilterButton('all', `All (${totalCount})`)}
            ${this.renderFilterButton('weapons', `Weapons (${player.weaponsInventory.length})`)}
            ${this.renderFilterButton('relics', `Relics (${player.relicsInventory.length})`)}
            ${this.renderFilterButton('consumables', `Consumables (${validConsumables.length})`)}
          </div>
          <div class="em-inv-grid-wrap em-inv-scroll" data-scroll-key="eq-grid">
            ${this.renderInventoryGrid(player, validConsumables)}
          </div>
        </section>

        <!-- RIGHT COLUMN: INSPECTION & COMPARISON PANEL -->
        <section class="em-inv-panel em-inv-inspect-panel" data-role="inspect-panel" aria-label="Item inspection">
          ${this.renderInspectPanelInner(s)}
        </section>
      </div>
    `;
  }

  private renderFilterButton(filter: InventoryFilter, label: string): string {
    const active = this.activeFilter === filter ? 'is-active' : '';
    return `
      <button
        type="button"
        class="em-inv-filter-btn ${active}"
        data-action="filter"
        data-filter="${filter}"
      >${escapeHtml(label)}</button>
    `;
  }

  private renderEquippedWeaponSlot(weapon: WeaponDef | null, slot: 0 | 1, isDrawn: boolean): string {
    const slotTitle = slot === 0 ? 'Primary Weapon' : 'Secondary Weapon';
    if (!weapon) {
      return `
        <div class="em-inv-slot-card is-empty">
          <div class="em-inv-slot-icon">
            <span style="color:#52473a;font-size:18px;">⚔</span>
          </div>
          <div class="em-inv-slot-info">
            <div class="em-inv-slot-label-row">
              <span class="em-inv-slot-label">${slotTitle}</span>
            </div>
            <div class="em-inv-slot-name" style="color:#6d6356;">Unarmed Slot</div>
            <div class="em-inv-slot-sub">Select a weapon to bind here</div>
          </div>
        </div>
      `;
    }

    const key = getWeaponKey(weapon);
    const rarityColor = getRarityColor(weapon.rarity);
    const selected = this.sameTarget(this.selectedTarget, { kind: 'weapon', key }) ? 'is-selected' : '';
    const classMeta = WEAPON_CLASS_LABELS[weapon.weaponClass];
    const elMeta = ELEMENT_META[weapon.stats.element];

    return `
      <div
        class="em-inv-slot-card ${selected}"
        style="--rarity-color:${escapeHtml(rarityColor)}"
        data-inspect-kind="weapon"
        data-inspect-key="${escapeHtml(key)}"
        data-inspect-source="${slot === 0 ? 'primary' : 'secondary'}"
      >
        <div class="em-inv-slot-icon">${renderWeaponSvgSafe(weapon)}</div>
        <div class="em-inv-slot-info">
          <div class="em-inv-slot-label-row">
            <span class="em-inv-slot-label">${slotTitle}</span>
            ${isDrawn ? `<span class="em-inv-active-pill">Active</span>` : ''}
          </div>
          <div class="em-inv-slot-name">${escapeHtml(weapon.name)}</div>
          <div class="em-inv-slot-sub">
            ${escapeHtml(classMeta.label)} · DMG ${weapon.stats.damage}${
              weapon.stats.element !== 'none'
                ? ` · <span style="color:${escapeHtml(elMeta.color)}">${escapeHtml(elMeta.label)}</span>`
                : ''
            }
          </div>
        </div>
      </div>
    `;
  }

  private renderEquippedRelicSlot(relic: RelicDef | null, slot: 0 | 1): string {
    const slotTitle = slot === 0 ? 'Relic Slot I' : 'Relic Slot II';
    if (!relic) {
      return `
        <div class="em-inv-slot-card is-empty">
          <div class="em-inv-slot-icon">
            <span style="color:#52473a;font-size:17px;">◈</span>
          </div>
          <div class="em-inv-slot-info">
            <div class="em-inv-slot-label-row">
              <span class="em-inv-slot-label">${slotTitle}</span>
            </div>
            <div class="em-inv-slot-name" style="color:#6d6356;">Unbound Socket</div>
            <div class="em-inv-slot-sub">Attune a cursed relic from satchel</div>
          </div>
        </div>
      `;
    }

    const key = getRelicKey(relic);
    const rarityColor = getRarityColor(relic.rarity);
    const selected = this.sameTarget(this.selectedTarget, { kind: 'relic', key }) ? 'is-selected' : '';

    return `
      <div
        class="em-inv-slot-card ${selected}"
        style="--rarity-color:${escapeHtml(rarityColor)}"
        data-inspect-kind="relic"
        data-inspect-key="${escapeHtml(key)}"
        data-inspect-source="${slot === 0 ? 'slot0' : 'slot1'}"
      >
        <div class="em-inv-slot-icon">${renderItemSvgSafe(relic.iconKey, relic.accentColor)}</div>
        <div class="em-inv-slot-info">
          <div class="em-inv-slot-label-row">
            <span class="em-inv-slot-label">${slotTitle}</span>
          </div>
          <div class="em-inv-slot-name">${escapeHtml(relic.name)}</div>
          <div class="em-inv-slot-sub">${escapeHtml(relic.effectSummary)}</div>
          <button
            type="button"
            class="em-inv-unequip-btn"
            data-action="unequip-relic"
            data-slot="${slot}"
          >Unequip</button>
        </div>
      </div>
    `;
  }

  private renderInventoryGrid(
    player: PlayerCombatState,
    validConsumables: Array<{ id: string; count: number }>
  ): string {
    const tiles: string[] = [];

    if (this.activeFilter === 'all' || this.activeFilter === 'weapons') {
      for (const weapon of player.weaponsInventory) {
        const key = getWeaponKey(weapon);
        const rarityColor = getRarityColor(weapon.rarity);
        const eqSlot = this.getWeaponEquippedSlot(player, weapon);
        const selected = this.sameTarget(this.selectedTarget, { kind: 'weapon', key }) ? 'is-selected' : '';
        const classShort = WEAPON_CLASS_LABELS[weapon.weaponClass].short;
        const elMeta = ELEMENT_META[weapon.stats.element];

        tiles.push(`
          <div
            class="em-inv-tile ${selected}"
            style="--rarity-color:${escapeHtml(rarityColor)}"
            data-inspect-kind="weapon"
            data-inspect-key="${escapeHtml(key)}"
            data-inspect-source="bag"
          >
            <div class="em-inv-tile-top">
              ${
                eqSlot !== null
                  ? `<span class="em-inv-tile-tag is-equipped">${eqSlot === 0 ? 'PRI' : 'SEC'}</span>`
                  : `<span class="em-inv-tile-tag">${escapeHtml(classShort)}</span>`
              }
              ${
                weapon.stats.element !== 'none'
                  ? `<span class="em-inv-tile-el" style="color:${escapeHtml(elMeta.color)}" title="${escapeHtml(elMeta.label)}">${elMeta.glyph}</span>`
                  : `<span class="em-inv-tile-tag">${weapon.stats.damage}</span>`
              }
            </div>
            <div class="em-inv-tile-icon">${renderWeaponSvgSafe(weapon)}</div>
            <div class="em-inv-tile-name">${escapeHtml(weapon.name)}</div>
          </div>
        `);
      }
    }

    if (this.activeFilter === 'all' || this.activeFilter === 'relics') {
      for (const relic of player.relicsInventory) {
        const key = getRelicKey(relic);
        const rarityColor = getRarityColor(relic.rarity);
        const eqSlot = this.getRelicEquippedSlot(player, relic);
        const selected = this.sameTarget(this.selectedTarget, { kind: 'relic', key }) ? 'is-selected' : '';

        tiles.push(`
          <div
            class="em-inv-tile ${selected}"
            style="--rarity-color:${escapeHtml(rarityColor)}"
            data-inspect-kind="relic"
            data-inspect-key="${escapeHtml(key)}"
            data-inspect-source="bag"
          >
            <div class="em-inv-tile-top">
              ${
                eqSlot !== null
                  ? `<span class="em-inv-tile-tag is-equipped">${eqSlot === 0 ? 'R-I' : 'R-II'}</span>`
                  : `<span class="em-inv-tile-tag">RLC</span>`
              }
              <span class="em-inv-tile-el" style="color:${escapeHtml(rarityColor)}">◈</span>
            </div>
            <div class="em-inv-tile-icon">${renderItemSvgSafe(relic.iconKey, relic.accentColor)}</div>
            <div class="em-inv-tile-name">${escapeHtml(relic.name)}</div>
          </div>
        `);
      }
    }

    if (this.activeFilter === 'all' || this.activeFilter === 'consumables') {
      for (const stack of validConsumables) {
        const def = lookupConsumable(stack.id);
        if (!def) continue;
        const rarityColor = getRarityColor(def.rarity);
        const selected = this.sameTarget(this.selectedTarget, { kind: 'consumable', key: def.id })
          ? 'is-selected'
          : '';

        tiles.push(`
          <div
            class="em-inv-tile ${selected}"
            style="--rarity-color:${escapeHtml(rarityColor)}"
            data-inspect-kind="consumable"
            data-inspect-key="${escapeHtml(def.id)}"
          >
            <div class="em-inv-tile-top">
              <span class="em-inv-tile-tag">USE</span>
              <span class="em-inv-tile-count">x${stack.count}</span>
            </div>
            <div class="em-inv-tile-icon">${renderItemSvgSafe(def.iconKey, def.accentColor)}</div>
            <div class="em-inv-tile-name">${escapeHtml(def.name)}</div>
          </div>
        `);
      }
    }

    if (tiles.length === 0) {
      const emptyLabel =
        this.activeFilter === 'weapons'
          ? 'No forged arms rest in your satchel.'
          : this.activeFilter === 'relics'
            ? 'No unattuned relics slumber in your keeping.'
            : this.activeFilter === 'consumables'
              ? 'Your pouches of draughts and resin are spent.'
              : 'Your satchel lies hollow and bare.';
      return `<div class="em-inv-empty-state">${escapeHtml(emptyLabel)}</div>`;
    }

    return `<div class="em-inv-grid">${tiles.join('')}</div>`;
  }

  private renderInspectPanelInner(s: InventoryRenderState): string {
    const { player } = s;
    const inspect = this.hoveredTarget ?? this.selectedTarget;

    if (!inspect) {
      return `
        <div class="em-inv-panel-head">
          <h2 class="em-inv-panel-title">Inspection</h2>
        </div>
        <div class="em-inv-empty-state">Select or hover an artifact to examine its lineage.</div>
      `;
    }

    if (inspect.kind === 'weapon') {
      const weapon = this.resolveWeapon(player, inspect.key);
      if (weapon) return this.renderWeaponInspect(player, weapon);
    }

    if (inspect.kind === 'relic') {
      const relic = this.resolveRelic(player, inspect.key);
      if (relic) return this.renderRelicInspect(player, relic);
    }

    if (inspect.kind === 'consumable') {
      const def = lookupConsumable(inspect.key);
      const stack = player.consumables.find((c) => c.id === inspect.key);
      if (def) return this.renderConsumableInspect(player, def, stack?.count ?? 0);
    }

    return `
      <div class="em-inv-panel-head">
        <h2 class="em-inv-panel-title">Inspection</h2>
      </div>
      <div class="em-inv-empty-state">This relic has passed beyond the veil.</div>
    `;
  }

  private renderDelta(
    diff: number,
    options: { decimals?: number; suffix?: string; lowerIsBetter?: boolean; showComparison: boolean }
  ): string {
    if (!options.showComparison) {
      return `<span class="em-inv-stat-delta is-eq"></span>`;
    }
    const decimals = options.decimals ?? 0;
    const suffix = options.suffix ?? '';
    const eps = decimals > 0 ? Math.pow(10, -decimals) * 0.45 : 0.001;

    if (Math.abs(diff) < eps) {
      return `<span class="em-inv-stat-delta is-eq">—</span>`;
    }

    const isPositiveDelta = diff > 0;
    const isBetter = options.lowerIsBetter ? !isPositiveDelta : isPositiveDelta;
    const cls = isBetter ? 'is-up' : 'is-down';
    const arrow = isPositiveDelta ? '▲' : '▼';
    const sign = isPositiveDelta ? '+' : '-';
    const mag = decimals > 0 ? Math.abs(diff).toFixed(decimals) : String(Math.round(Math.abs(diff)));

    return `<span class="em-inv-stat-delta ${cls}">${arrow} ${sign}${mag}${escapeHtml(suffix)}</span>`;
  }

  private renderWeaponInspect(player: PlayerCombatState, weapon: WeaponDef): string {
    const key = getWeaponKey(weapon);
    const rarityColor = getRarityColor(weapon.rarity);
    const classMeta = WEAPON_CLASS_LABELS[weapon.weaponClass];
    const elMeta = ELEMENT_META[weapon.stats.element];
    const eqSlot = this.getWeaponEquippedSlot(player, weapon);
    const activeWeapon = this.getActiveWeapon(player);
    const isActiveWeapon = getWeaponKey(activeWeapon) === key;
    const cmp = activeWeapon.stats;
    const st = weapon.stats;
    const showCmp = !isActiveWeapon;

    const dmgDisplay =
      st.element !== 'none' && st.elementDamage
        ? `${st.damage} <span style="color:${escapeHtml(elMeta.color)};font-size:11px;">+${st.elementDamage}</span>`
        : `${st.damage}`;

    const totalInspectedDmg = st.damage + (st.elementDamage ?? 0);
    const totalActiveDmg = cmp.damage + (cmp.elementDamage ?? 0);

    const lifestealRow =
      (st.lifesteal ?? 0) > 0 || (cmp.lifesteal ?? 0) > 0
        ? `
          <div class="em-inv-stat-row">
            <span class="em-inv-stat-label">Lifesteal</span>
            <span class="em-inv-stat-val">+${st.lifesteal ?? 0} HP</span>
            ${this.renderDelta((st.lifesteal ?? 0) - (cmp.lifesteal ?? 0), {
              decimals: 0,
              showComparison: showCmp,
            })}
          </div>
        `
        : '';

    return `
      <div class="em-inv-panel-head">
        <h2 class="em-inv-panel-title">Weapon Appraisal</h2>
        <span class="em-inv-panel-meta">${escapeHtml(RARITY_LABELS[weapon.rarity])}</span>
      </div>

      <div class="em-inv-inspect-scroll em-inv-scroll" data-scroll-key="eq-inspect">
        <div class="em-inv-inspect-head">
          <div class="em-inv-inspect-icon" style="--rarity-color:${escapeHtml(rarityColor)}">
            ${renderWeaponSvgSafe(weapon)}
          </div>
          <div class="em-inv-inspect-title-block">
            <h3 class="em-inv-inspect-name" style="--rarity-color:${escapeHtml(rarityColor)}">
              ${escapeHtml(weapon.name)}
            </h3>
            <div class="em-inv-badge-row">
              <span class="em-inv-badge is-rarity" style="--rarity-color:${escapeHtml(rarityColor)}">
                ${escapeHtml(weapon.rarity)}
              </span>
              <span class="em-inv-badge">${escapeHtml(classMeta.label)}</span>
              <span class="em-inv-badge is-element" style="--el-color:${escapeHtml(elMeta.color)}">
                <span>${elMeta.glyph}</span>
                <span>${escapeHtml(elMeta.label)}</span>
              </span>
              ${
                eqSlot !== null
                  ? `<span class="em-inv-badge is-equipped">Equipped · ${eqSlot === 0 ? 'Primary' : 'Secondary'}</span>`
                  : ''
              }
            </div>
          </div>
        </div>

        <div class="em-inv-compare-box">
          <div class="em-inv-compare-head">
            <span>${showCmp ? 'Compared vs Active' : 'Currently Wielded'}</span>
            ${showCmp ? `<span class="em-inv-compare-vs">${escapeHtml(activeWeapon.name)}</span>` : ''}
          </div>
          <div class="em-inv-stat-table">
            <div class="em-inv-stat-row">
              <span class="em-inv-stat-label">Damage</span>
              <span class="em-inv-stat-val">${dmgDisplay}</span>
              ${this.renderDelta(totalInspectedDmg - totalActiveDmg, { showComparison: showCmp })}
            </div>
            <div class="em-inv-stat-row">
              <span class="em-inv-stat-label">Attack Speed</span>
              <span class="em-inv-stat-val">${st.speed.toFixed(2)}/s</span>
              ${this.renderDelta(st.speed - cmp.speed, { decimals: 2, showComparison: showCmp })}
            </div>
            <div class="em-inv-stat-row">
              <span class="em-inv-stat-label">Reach</span>
              <span class="em-inv-stat-val">${st.reach.toFixed(1)}m</span>
              ${this.renderDelta(st.reach - cmp.reach, {
                decimals: 1,
                suffix: 'm',
                showComparison: showCmp,
              })}
            </div>
            <div class="em-inv-stat-row">
              <span class="em-inv-stat-label">Crit Chance</span>
              <span class="em-inv-stat-val">${Math.round(st.critChance * 100)}%</span>
              ${this.renderDelta((st.critChance - cmp.critChance) * 100, {
                decimals: 0,
                suffix: '%',
                showComparison: showCmp,
              })}
            </div>
            <div class="em-inv-stat-row">
              <span class="em-inv-stat-label">Poise Break</span>
              <span class="em-inv-stat-val">${st.poiseDamage}</span>
              ${this.renderDelta(st.poiseDamage - cmp.poiseDamage, { showComparison: showCmp })}
            </div>
            <div class="em-inv-stat-row">
              <span class="em-inv-stat-label">Stamina Cost</span>
              <span class="em-inv-stat-val">${st.staminaCost} <span style="color:#857c6f;font-size:10px;">(H:${st.heavyStaminaCost})</span></span>
              ${this.renderDelta(st.staminaCost - cmp.staminaCost, {
                lowerIsBetter: true,
                showComparison: showCmp,
              })}
            </div>
            <div class="em-inv-stat-row">
              <span class="em-inv-stat-label">STR Scaling</span>
              <span class="em-inv-stat-val">${getScalingGrade(st.strScaling)} <span style="color:#9e9483;font-size:11px;">(×${st.strScaling.toFixed(2)})</span></span>
              ${this.renderDelta(st.strScaling - cmp.strScaling, {
                decimals: 2,
                showComparison: showCmp,
              })}
            </div>
            <div class="em-inv-stat-row">
              <span class="em-inv-stat-label">DEX Scaling</span>
              <span class="em-inv-stat-val">${getScalingGrade(st.dexScaling)} <span style="color:#9e9483;font-size:11px;">(×${st.dexScaling.toFixed(2)})</span></span>
              ${this.renderDelta(st.dexScaling - cmp.dexScaling, {
                decimals: 2,
                showComparison: showCmp,
              })}
            </div>
            ${lifestealRow}
          </div>
        </div>

        ${
          weapon.specialDesc
            ? `
              <div class="em-inv-special-box">
                <div class="em-inv-special-title">Cursed Trait</div>
                <div class="em-inv-special-text">${escapeHtml(weapon.specialDesc)}</div>
              </div>
            `
            : ''
        }

        <blockquote class="em-inv-lore-quote">${escapeHtml(weapon.lore)}</blockquote>
      </div>

      <div class="em-inv-inspect-actions">
        <div class="em-inv-action-row">
          <button
            type="button"
            class="em-inv-btn is-primary"
            data-action="equip-weapon"
            data-id="${escapeHtml(key)}"
            data-slot="0"
            ${eqSlot === 0 ? 'disabled' : ''}
          >${eqSlot === 0 ? 'Primary Equipped' : 'Equip Primary'}</button>
          <button
            type="button"
            class="em-inv-btn"
            data-action="equip-weapon"
            data-id="${escapeHtml(key)}"
            data-slot="1"
            ${eqSlot === 1 ? 'disabled' : ''}
          >${eqSlot === 1 ? 'Secondary Equipped' : 'Equip Secondary'}</button>
        </div>
        <button
          type="button"
          class="em-inv-btn is-danger is-full"
          data-action="salvage-weapon"
          data-id="${escapeHtml(key)}"
          ${eqSlot !== null ? 'disabled title="Unequip weapon before transmuting"' : ''}
        >${
          eqSlot !== null
            ? 'Equipped — Cannot Transmute'
            : `Transmute for +${weapon.salvageXp} Soul XP`
        }</button>
      </div>
    `;
  }

  private renderRelicModifiers(relic: RelicDef): string {
    const m = relic.modifiers;
    const pills: string[] = [];
    if (m.maxHpBonus) pills.push(`+${m.maxHpBonus} Max HP`);
    if (m.maxStaminaBonus) pills.push(`+${m.maxStaminaBonus} Max Stamina`);
    if (m.staminaRegenMult) pills.push(`+${Math.round(m.staminaRegenMult * 100)}% Stamina Regen`);
    if (m.damageMult) pills.push(`+${Math.round(m.damageMult * 100)}% Attack Power`);
    if (m.critBonus) pills.push(`+${Math.round(m.critBonus * 100)}% Crit Chance`);
    if (m.damageReduction) pills.push(`+${Math.round(m.damageReduction * 100)}% Mitigation`);
    if (m.hpOnKill) pills.push(`+${m.hpOnKill} HP on Kill`);
    if (m.xpMult) pills.push(`+${Math.round(m.xpMult * 100)}% Soul XP`);
    if (m.lanternRadiusMult) pills.push(`+${Math.round(m.lanternRadiusMult * 100)}% Lantern Sight`);
    if (m.poiseBonus) pills.push(`+${m.poiseBonus} Poise`);

    if (pills.length === 0) return '';
    return `
      <div class="em-inv-mod-pills">
        ${pills.map((p) => `<span class="em-inv-mod-pill">${escapeHtml(p)}</span>`).join('')}
      </div>
    `;
  }

  private renderRelicInspect(player: PlayerCombatState, relic: RelicDef): string {
    const key = getRelicKey(relic);
    const rarityColor = getRarityColor(relic.rarity);
    const eqSlot = this.getRelicEquippedSlot(player, relic);

    return `
      <div class="em-inv-panel-head">
        <h2 class="em-inv-panel-title">Relic Appraisal</h2>
        <span class="em-inv-panel-meta">${escapeHtml(RARITY_LABELS[relic.rarity])}</span>
      </div>

      <div class="em-inv-inspect-scroll em-inv-scroll" data-scroll-key="eq-inspect">
        <div class="em-inv-inspect-head">
          <div class="em-inv-inspect-icon" style="--rarity-color:${escapeHtml(rarityColor)}">
            ${renderItemSvgSafe(relic.iconKey, relic.accentColor)}
          </div>
          <div class="em-inv-inspect-title-block">
            <h3 class="em-inv-inspect-name" style="--rarity-color:${escapeHtml(rarityColor)}">
              ${escapeHtml(relic.name)}
            </h3>
            <div class="em-inv-badge-row">
              <span class="em-inv-badge is-rarity" style="--rarity-color:${escapeHtml(rarityColor)}">
                ${escapeHtml(relic.rarity)}
              </span>
              <span class="em-inv-badge">Cursed Relic</span>
              ${
                eqSlot !== null
                  ? `<span class="em-inv-badge is-equipped">Attuned · Slot ${eqSlot === 0 ? 'I' : 'II'}</span>`
                  : ''
              }
            </div>
          </div>
        </div>

        <div class="em-inv-special-box">
          <div class="em-inv-special-title">Relic Blessing</div>
          <div class="em-inv-special-text">${escapeHtml(relic.effectSummary)}</div>
          ${this.renderRelicModifiers(relic)}
        </div>

        <blockquote class="em-inv-lore-quote">${escapeHtml(relic.lore)}</blockquote>
      </div>

      <div class="em-inv-inspect-actions">
        <div class="em-inv-action-row">
          ${
            eqSlot === 0
              ? `<button type="button" class="em-inv-btn" data-action="unequip-relic" data-slot="0">Unequip Slot I</button>`
              : `<button type="button" class="em-inv-btn is-primary" data-action="equip-relic" data-id="${escapeHtml(key)}" data-slot="0">Equip Slot I</button>`
          }
          ${
            eqSlot === 1
              ? `<button type="button" class="em-inv-btn" data-action="unequip-relic" data-slot="1">Unequip Slot II</button>`
              : `<button type="button" class="em-inv-btn" data-action="equip-relic" data-id="${escapeHtml(key)}" data-slot="1">Equip Slot II</button>`
          }
        </div>
        <button
          type="button"
          class="em-inv-btn is-danger is-full"
          data-action="salvage-relic"
          data-id="${escapeHtml(key)}"
          ${eqSlot !== null ? 'disabled title="Unequip relic before transmuting"' : ''}
        >${
          eqSlot !== null
            ? 'Attuned — Cannot Transmute'
            : `Transmute for +${relic.salvageXp} Soul XP`
        }</button>
      </div>
    `;
  }

  private renderConsumableInspect(
    player: PlayerCombatState,
    def: ConsumableDef,
    count: number
  ): string {
    const rarityColor = getRarityColor(def.rarity);
    const metaPills: string[] = [`Held: ${count} / ${def.maxStack}`];
    if (def.durationSec && def.durationSec > 0) {
      metaPills.push(`Duration: ${def.durationSec}s`);
    }

    return `
      <div class="em-inv-panel-head">
        <h2 class="em-inv-panel-title">Provision</h2>
        <span class="em-inv-panel-meta">Consumable</span>
      </div>

      <div class="em-inv-inspect-scroll em-inv-scroll" data-scroll-key="eq-inspect">
        <div class="em-inv-inspect-head">
          <div class="em-inv-inspect-icon" style="--rarity-color:${escapeHtml(rarityColor)}">
            ${renderItemSvgSafe(def.iconKey, def.accentColor)}
          </div>
          <div class="em-inv-inspect-title-block">
            <h3 class="em-inv-inspect-name" style="--rarity-color:${escapeHtml(rarityColor)}">
              ${escapeHtml(def.name)}
            </h3>
            <div class="em-inv-badge-row">
              <span class="em-inv-badge is-rarity" style="--rarity-color:${escapeHtml(rarityColor)}">
                ${escapeHtml(def.rarity)}
              </span>
              ${metaPills.map((p) => `<span class="em-inv-badge">${escapeHtml(p)}</span>`).join('')}
            </div>
          </div>
        </div>

        <div class="em-inv-special-box">
          <div class="em-inv-special-title">Effect</div>
          <div class="em-inv-special-text">${escapeHtml(def.effectSummary)}</div>
        </div>

        <blockquote class="em-inv-lore-quote">${escapeHtml(def.lore)}</blockquote>
      </div>

      <div class="em-inv-inspect-actions">
        <button
          type="button"
          class="em-inv-btn is-primary is-full"
          data-action="use-consumable"
          data-id="${escapeHtml(def.id)}"
          ${count <= 0 || player.isDead ? 'disabled' : ''}
        >${count <= 0 ? 'Depleted' : 'Use Now'}</button>
      </div>
    `;
  }

  // ===========================================================================
  // TAB 2: CURSED KNIGHT
  // ===========================================================================
  private renderCharacterTab(s: InventoryRenderState): string {
    const { player, computedStats, stats } = s;
    const title = getCurseTitle(player.level);
    const xpPct = player.xpToNext > 0 ? Math.min(100, Math.max(0, (player.xp / player.xpToNext) * 100)) : 0;
    const hasSp = player.skillPoints > 0;
    const activeWeapon = this.getActiveWeapon(player);

    return `
      <div class="em-inv-char-layout">
        <!-- LEFT: KNIGHT CREST, XP & ATTRIBUTES -->
        <section class="em-inv-panel" aria-label="Knight status and attributes">
          <div class="em-inv-panel-head">
            <h2 class="em-inv-panel-title">Oathbound Vessel</h2>
            <span class="em-inv-panel-meta">Total Soul XP: ${Math.floor(player.totalXpEarned).toLocaleString()}</span>
          </div>
          <div class="em-inv-char-col em-inv-scroll" data-scroll-key="char-left">
            <div class="em-inv-knight-banner">
              ${renderKnightCrestSvg(player.level)}
              <div class="em-inv-knight-meta">
                <div class="em-inv-knight-kicker">The Ancient Cursed Knight</div>
                <h2 class="em-inv-knight-title">${escapeHtml(title)}</h2>
                <div class="em-inv-knight-level-row">
                  <strong>Level ${player.level}</strong>
                  <span>Soul XP: ${Math.floor(player.xp)} / ${Math.floor(player.xpToNext)} (${Math.round(xpPct)}%)</span>
                </div>
                <div class="em-inv-xp-track" aria-label="Soul XP progress">
                  <div class="em-inv-xp-fill" style="width:${xpPct.toFixed(1)}%"></div>
                </div>
              </div>
            </div>

            <div class="em-inv-sp-banner ${hasSp ? 'has-points' : ''}">
              <span>
                ${
                  hasSp
                    ? '✦ Unspent Skill Points — Strengthen Your Curse'
                    : 'No Skill Points Available — Harvest Soul XP to Ascend'
                }
              </span>
              <span class="em-inv-sp-count">${player.skillPoints} SP</span>
            </div>

            <div class="em-inv-attr-list">
              ${ATTRIBUTE_ROWS.map((row) => {
                const value = player.attributes[row.key];
                return `
                  <div class="em-inv-attr-row">
                    <div class="em-inv-attr-glyph" aria-hidden="true">${row.glyph}</div>
                    <div class="em-inv-attr-copy">
                      <div class="em-inv-attr-name">${escapeHtml(row.name)} <span style="color:#8b7f6e;font-size:11px;">(${row.abbr})</span></div>
                      <div class="em-inv-attr-desc">${escapeHtml(row.description)}</div>
                      <div class="em-inv-attr-hint">${escapeHtml(row.gainHint)}</div>
                    </div>
                    <div class="em-inv-attr-val">${value}</div>
                    <button
                      type="button"
                      class="em-inv-attr-plus"
                      data-action="allocate-attr"
                      data-attr="${row.key}"
                      aria-label="Increase ${escapeHtml(row.name)}"
                      title="${hasSp ? `Spend 1 Skill Point on ${row.name}` : 'No Skill Points available'}"
                      ${hasSp ? '' : 'disabled'}
                    >+</button>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </section>

        <!-- RIGHT: DERIVED COMBAT STATS & CRUSADE RECORD -->
        <section class="em-inv-panel" aria-label="Combat prowess and crusade record">
          <div class="em-inv-panel-head">
            <h2 class="em-inv-panel-title">Combat Prowess &amp; Record</h2>
            <span class="em-inv-panel-meta">Derived Stats</span>
          </div>
          <div class="em-inv-char-col em-inv-scroll" data-scroll-key="char-right">
            <div class="em-inv-subhead">Derived Combat Readout</div>
            <div class="em-inv-derived-grid">
              <div class="em-inv-derived-card">
                <span class="em-inv-derived-label">Attack Power</span>
                <span class="em-inv-derived-val">${Math.round(computedStats.attackPower)}</span>
                <span class="em-inv-derived-sub">${escapeHtml(activeWeapon.name)}</span>
              </div>
              <div class="em-inv-derived-card">
                <span class="em-inv-derived-label">Max Health</span>
                <span class="em-inv-derived-val">${Math.round(computedStats.maxHp)}</span>
                <span class="em-inv-derived-sub">Current: ${Math.round(player.hp)} HP</span>
              </div>
              <div class="em-inv-derived-card">
                <span class="em-inv-derived-label">Max Stamina</span>
                <span class="em-inv-derived-val">${Math.round(computedStats.maxStamina)}</span>
                <span class="em-inv-derived-sub">Current: ${Math.round(player.stamina)} ST</span>
              </div>
              <div class="em-inv-derived-card">
                <span class="em-inv-derived-label">Stamina Regen</span>
                <span class="em-inv-derived-val">${computedStats.staminaRegen.toFixed(1)}/s</span>
                <span class="em-inv-derived-sub">Recovery cadence</span>
              </div>
              <div class="em-inv-derived-card">
                <span class="em-inv-derived-label">Crit Chance</span>
                <span class="em-inv-derived-val">${(computedStats.critChance * 100).toFixed(1)}%</span>
                <span class="em-inv-derived-sub">Fatal strike odds</span>
              </div>
              <div class="em-inv-derived-card">
                <span class="em-inv-derived-label">Damage Mitigation</span>
                <span class="em-inv-derived-val">${(computedStats.damageReduction * 100).toFixed(1)}%</span>
                <span class="em-inv-derived-sub">Armor &amp; relic ward</span>
              </div>
              <div class="em-inv-derived-card">
                <span class="em-inv-derived-label">Life on Kill</span>
                <span class="em-inv-derived-val">+${Math.round(computedStats.hpOnKill)} HP</span>
                <span class="em-inv-derived-sub">Siphoned per foe slain</span>
              </div>
              <div class="em-inv-derived-card">
                <span class="em-inv-derived-label">Soul XP Multiplier</span>
                <span class="em-inv-derived-val">×${computedStats.xpMult.toFixed(2)}</span>
                <span class="em-inv-derived-sub">Essence harvest rate</span>
              </div>
            </div>

            <div class="em-inv-subhead" style="margin-top:6px;">Crusade Record</div>
            <div class="em-inv-record-list">
              <div class="em-inv-record-row">
                <span class="em-inv-record-label">Enemies Slain</span>
                <span class="em-inv-record-val">${stats.enemiesSlain.toLocaleString()}</span>
              </div>
              <div class="em-inv-record-row">
                <span class="em-inv-record-label">Parries Landed</span>
                <span class="em-inv-record-val">${stats.parriesLanded.toLocaleString()}</span>
              </div>
              <div class="em-inv-record-row">
                <span class="em-inv-record-label">Elder Seals Broken</span>
                <span class="em-inv-record-val">${s.brokenSealsCount} / ${s.totalSealsCount}</span>
              </div>
              <div class="em-inv-record-row">
                <span class="em-inv-record-label">Bosses Vanquished</span>
                <span class="em-inv-record-val">${s.defeatedBosses.length} / ${BOSS_ROSTER.length}</span>
              </div>
              <div class="em-inv-record-row">
                <span class="em-inv-record-label">Deaths Endured</span>
                <span class="em-inv-record-val">${stats.deaths.toLocaleString()}</span>
              </div>
              <div class="em-inv-record-row">
                <span class="em-inv-record-label">Time in Vigil</span>
                <span class="em-inv-record-val">${escapeHtml(formatPlayTime(stats.playTimeSec))}</span>
              </div>
            </div>
          </div>
        </section>
      </div>
    `;
  }

  // ===========================================================================
  // TAB 3: CHRONICLE & LORE
  // ===========================================================================
  private renderLoreTab(s: InventoryRenderState): string {
    const readSet = new Set(s.readMonoliths);
    const discoveredSet = new Set(s.discoveredLandmarks);
    const defeatedSet = new Set(s.defeatedBosses);

    const readCount = ALL_LORE_ENTRIES.filter((entry) => readSet.has(entry.id)).length;
    const discoveredCount = LANDMARKS.filter((lm) => discoveredSet.has(lm.id)).length;
    const slainBossCount = BOSS_ROSTER.filter((b) => defeatedSet.has(b.id)).length;

    const sealPips = Array.from({ length: Math.max(0, s.totalSealsCount) }, (_, idx) => {
      const broken = idx < s.brokenSealsCount;
      return `<span class="em-inv-seal-pip ${broken ? 'is-broken' : ''}" title="${broken ? 'Seal Broken' : 'Seal Intact'}"></span>`;
    }).join('');

    return `
      <div class="em-inv-lore-layout">
        <!-- LEFT: 12 ANCIENT MONOLITHS -->
        <section class="em-inv-panel" aria-label="Ancient monoliths chronicle">
          <div class="em-inv-panel-head">
            <h2 class="em-inv-panel-title">The Twelve Ancient Monoliths</h2>
            <span class="em-inv-panel-meta">${readCount} / ${ALL_LORE_ENTRIES.length} Deciphered</span>
          </div>
          <div class="em-inv-lore-list em-inv-scroll" data-scroll-key="lore-monoliths">
            ${ALL_LORE_ENTRIES.map((entry: LoreEntry, idx: number) => {
              const isRead = readSet.has(entry.id);
              const regionName = BIOMES[entry.region]?.name ?? entry.region;
              const roman = toRoman(idx + 1);

              if (isRead) {
                return `
                  <article class="em-inv-monolith-card">
                    <div class="em-inv-monolith-head">
                      <div class="em-inv-monolith-title-wrap">
                        <span class="em-inv-monolith-num">${roman}</span>
                        <span class="em-inv-monolith-title">${escapeHtml(entry.title)}</span>
                      </div>
                      <span class="em-inv-region-tag">${escapeHtml(regionName)}</span>
                    </div>
                    <p class="em-inv-monolith-text">${escapeHtml(entry.inscription)}</p>
                  </article>
                `;
              }

              return `
                <article class="em-inv-monolith-card is-unread">
                  <div class="em-inv-monolith-head">
                    <div class="em-inv-monolith-title-wrap">
                      <span class="em-inv-monolith-num">${roman}</span>
                      <span class="em-inv-monolith-title">??? — Unread Monolith in ${escapeHtml(regionName)}</span>
                    </div>
                    <span class="em-inv-region-tag">${escapeHtml(regionName)}</span>
                  </div>
                  <div class="em-inv-monolith-hint">
                    Seek this weathered obelisk amidst ${escapeHtml(regionName)} to transcribe its verse.
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        </section>

        <!-- RIGHT: SLAIN BOSSES & DISCOVERED LANDMARKS -->
        <section class="em-inv-panel" aria-label="Bosses and landmarks">
          <div class="em-inv-panel-head">
            <h2 class="em-inv-panel-title">Chronicle of Eldermire</h2>
            <span class="em-inv-panel-meta">${discoveredCount}/${LANDMARKS.length} Sites</span>
          </div>
          <div class="em-inv-checklist-col em-inv-scroll" data-scroll-key="lore-checklist">
            <div class="em-inv-seal-bar">
              <div>
                <div style="font-size:11px;font-weight:700;letter-spacing:0.13em;text-transform:uppercase;color:#ebd3a2;">
                  Elder Seals Shattered
                </div>
                <div style="font-family:'Crimson Text',Garamond,Georgia,serif;font-size:13px;color:#a99b8a;">
                  ${s.brokenSealsCount} of ${s.totalSealsCount} wards unmade
                </div>
              </div>
              <div class="em-inv-seal-pips">${sealPips}</div>
            </div>

            <div>
              <div class="em-inv-subhead" style="margin-bottom:8px;">
                Slain Bosses (${slainBossCount} / ${BOSS_ROSTER.length})
              </div>
              <div class="em-inv-check-list">
                ${BOSS_ROSTER.map((boss) => {
                  const slain = defeatedSet.has(boss.id);
                  const regionName = BIOMES[boss.biome]?.name ?? boss.biome;
                  return `
                    <div class="em-inv-check-item ${slain ? 'is-boss-slain' : ''}">
                      <span class="em-inv-check-mark" aria-hidden="true">${slain ? '✦' : '◇'}</span>
                      <div class="em-inv-check-info">
                        <span class="em-inv-check-name">${escapeHtml(boss.name)}</span>
                        <span class="em-inv-check-sub">${escapeHtml(boss.epithet)} · ${escapeHtml(regionName)}</span>
                      </div>
                      <span class="em-inv-status-pill ${slain ? 'is-slain' : ''}">
                        ${slain ? 'Slain' : 'Awaits'}
                      </span>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>

            <div>
              <div class="em-inv-subhead" style="margin-bottom:8px;">
                Discovered Landmarks (${discoveredCount} / ${LANDMARKS.length})
              </div>
              <div class="em-inv-check-list">
                ${LANDMARKS.map((lm) => {
                  const found = discoveredSet.has(lm.id);
                  const regionName = BIOMES[lm.biome]?.name ?? lm.biome;
                  return `
                    <div class="em-inv-check-item ${found ? 'is-done' : ''}">
                      <span class="em-inv-check-mark" aria-hidden="true">${found ? '◈' : '◇'}</span>
                      <div class="em-inv-check-info">
                        <span class="em-inv-check-name">
                          ${found ? escapeHtml(lm.name) : `??? — Uncharted Landmark`}
                        </span>
                        <span class="em-inv-check-sub">
                          ${escapeHtml(regionName)}${lm.isBossArena ? ' · Boss Domain' : ''}
                        </span>
                      </div>
                      <span class="em-inv-status-pill ${found ? 'is-found' : ''}">
                        ${found ? 'Found' : 'Hidden'}
                      </span>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          </div>
        </section>
      </div>
    `;
  }
}
