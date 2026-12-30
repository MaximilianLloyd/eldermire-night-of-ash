import type * as THREE from 'three';

export type SpellId =
  | 'soul_crescent'
  | 'cursed_flame_nova'
  | 'phantom_step'
  | 'blood_moon_judgment';

export interface SpellDef {
  id: SpellId;
  name: string;
  shortName: string;
  riteTitle: string;
  description: string;
  lore: string;
  cost: number;
  cooldownSec: number;
  damageMult: number;
  baseDamage: number;
  poiseDamage: number;
  range: number;
  radius: number;
  accentColor: number;
  secondaryColor: number;
  accentHex: string;
  sfxId: string;
  unlockLevel: number;
  unlockHint: string;
}

export interface SpellHitRequest {
  origin: THREE.Vector3;
  radius: number;
  damage: number;
  poiseDamage: number;
  isAoE: boolean;
  spellId: SpellId;
  hitSet: Set<string>;
}

export interface SpellCastResult {
  cast: boolean;
  spell: SpellDef;
  dashDelta?: THREE.Vector3;
  sfxId?: string;
  invulnSec?: number;
  damageBuffSec?: number;
  damageBuffMult?: number;
  reason?: 'ok' | 'locked' | 'cooldown' | 'essence';
}

export const CURSE_ESSENCE_CONFIG = {
  maxEssence: 100,
  initialEssence: 60,
  respawnMinEssence: 45,
  onMeleeHit: 10,
  onParry: 35,
  onKill: 18,
  passivePerSec: 2.0,
  phantomStepDist: 6.2,
  phantomStepIframeSec: 0.42,
  phantomStepBuffSec: 5.0,
  phantomStepDamageMult: 1.3,
} as const;

export const SPELL_CATALOG: Record<SpellId, SpellDef> = {
  soul_crescent: {
    id: 'soul_crescent',
    name: 'Soul Crescent Wave',
    shortName: 'Crescent',
    riteTitle: 'First Cursed Rite',
    description:
      'Unleashes a wide piercing cyan-silver astral arc that slices cleanly through every foe in its path.',
    lore: 'Carved into the knight\'s gauntlets before the Night of Ash; the blade remembers the moon even in ruin.',
    cost: 25,
    cooldownSec: 1.4,
    damageMult: 1.45,
    baseDamage: 16,
    poiseDamage: 28,
    range: 20.0,
    radius: 1.85,
    accentColor: 0x7ceeff,
    secondaryColor: 0xdff8ff,
    accentHex: '#7ceeff',
    sfxId: 'spell_crescent',
    unlockLevel: 1,
    unlockHint: 'Innate Rite',
  },
  cursed_flame_nova: {
    id: 'cursed_flame_nova',
    name: 'Cursed Flame Nova',
    shortName: 'Flame Nova',
    riteTitle: 'Second Cursed Rite',
    description:
      'Detonates a blistering ring of black-amber flame around the knight, scorching and heavily staggering all nearby foes.',
    lore: 'Cinders of the First Brazier never die—they wait inside the cursed armor for a heartbeat of wrath.',
    cost: 35,
    cooldownSec: 3.0,
    damageMult: 1.85,
    baseDamage: 24,
    poiseDamage: 64,
    range: 5.4,
    radius: 5.4,
    accentColor: 0xff8a24,
    secondaryColor: 0x1b100b,
    accentHex: '#ff8a24',
    sfxId: 'spell_flame_nova',
    unlockLevel: 1,
    unlockHint: 'Innate Rite',
  },
  phantom_step: {
    id: 'phantom_step',
    name: 'Phantom Step',
    shortName: 'Phantom',
    riteTitle: 'Third Cursed Rite',
    description:
      'Blinks through shadow leaving a spectral knight afterimage, granting brief invulnerability and +30% strike power.',
    lore: 'Half-bound to the grave, the Cursed Knight slips between candle-flickers where steel cannot bite.',
    cost: 20,
    cooldownSec: 2.0,
    damageMult: 0.7,
    baseDamage: 10,
    poiseDamage: 20,
    range: 6.2,
    radius: 2.0,
    accentColor: 0x55e6ff,
    secondaryColor: 0x1f3d59,
    accentHex: '#55e6ff',
    sfxId: 'spell_phantom_step',
    unlockLevel: 1,
    unlockHint: 'Innate Rite',
  },
  blood_moon_judgment: {
    id: 'blood_moon_judgment',
    name: 'Blood Moon Judgment',
    shortName: 'Judgment',
    riteTitle: 'Fourth Cursed Rite',
    description:
      'Calls down a towering crimson-violet pillar of lunar lightning upon the locked foe (within 18m) for devastating AoE ruin.',
    lore: 'When the pale moon bleeds over Eldermire, even the old kings kneel before its thunderous verdict.',
    cost: 50,
    cooldownSec: 5.5,
    damageMult: 3.1,
    baseDamage: 42,
    poiseDamage: 96,
    range: 18.0,
    radius: 4.3,
    accentColor: 0xd9265a,
    secondaryColor: 0x7d2eff,
    accentHex: '#d9265a',
    sfxId: 'spell_moon_judgment',
    unlockLevel: 2,
    unlockHint: 'Unlocks at Level 2, or by breaking an Elder Seal / slaying a Boss',
  },
};

export const SPELL_LIST: readonly SpellDef[] = [
  SPELL_CATALOG.soul_crescent,
  SPELL_CATALOG.cursed_flame_nova,
  SPELL_CATALOG.phantom_step,
  SPELL_CATALOG.blood_moon_judgment,
];

function wrapSpellSvg(body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32" shape-rendering="crispEdges">${body}</svg>`;
}

/**
 * Generates crisp 32x32 gothic pixel-art SVG icons for each of the 4 Cursed Rites.
 */
export function getSpellIconSvg(id: SpellId): string {
  const ink = '#09090f';
  switch (id) {
    case 'soul_crescent':
      return wrapSpellSvg(`
        <rect x="14" y="3" width="8" height="2" fill="${ink}"/>
        <rect x="18" y="5" width="8" height="4" fill="${ink}"/>
        <rect x="21" y="9" width="7" height="14" fill="${ink}"/>
        <rect x="18" y="23" width="8" height="4" fill="${ink}"/>
        <rect x="14" y="27" width="8" height="2" fill="${ink}"/>
        <rect x="15" y="4" width="6" height="2" fill="#2d7a99"/>
        <rect x="19" y="6" width="6" height="4" fill="#46b6d8"/>
        <rect x="22" y="10" width="5" height="12" fill="#7ceeff"/>
        <rect x="19" y="22" width="6" height="4" fill="#46b6d8"/>
        <rect x="15" y="26" width="6" height="2" fill="#2d7a99"/>
        <rect x="21" y="7" width="2" height="4" fill="#dff8ff"/>
        <rect x="23" y="10" width="2" height="12" fill="#ffffff"/>
        <rect x="21" y="21" width="2" height="4" fill="#dff8ff"/>
        <rect x="13" y="11" width="6" height="2" fill="#3a89a8"/>
        <rect x="9" y="15" width="11" height="2" fill="#63d7f2"/>
        <rect x="13" y="19" width="6" height="2" fill="#3a89a8"/>
        <rect x="5" y="15" width="3" height="2" fill="#2d6e8a"/>
        <rect x="8" y="9" width="2" height="2" fill="#9cf2ff"/>
        <rect x="7" y="21" width="2" height="2" fill="#7ceeff"/>
        <rect x="12" y="6" width="2" height="2" fill="#5ecde8"/>
      `);

    case 'cursed_flame_nova':
      return wrapSpellSvg(`
        <rect x="13" y="3" width="6" height="4" fill="${ink}"/>
        <rect x="7" y="7" width="18" height="18" fill="${ink}"/>
        <rect x="3" y="12" width="26" height="8" fill="${ink}"/>
        <rect x="12" y="25" width="8" height="4" fill="${ink}"/>
        <rect x="14" y="4" width="4" height="4" fill="#ff7318"/>
        <rect x="8" y="8" width="4" height="4" fill="#e6530f"/>
        <rect x="20" y="8" width="4" height="4" fill="#e6530f"/>
        <rect x="4" y="13" width="5" height="6" fill="#ff8a24"/>
        <rect x="23" y="13" width="5" height="6" fill="#ff8a24"/>
        <rect x="8" y="20" width="4" height="4" fill="#d94a0e"/>
        <rect x="20" y="20" width="4" height="4" fill="#d94a0e"/>
        <rect x="13" y="24" width="6" height="4" fill="#ff7318"/>
        <rect x="9" y="10" width="14" height="12" fill="#ffb84d"/>
        <rect x="11" y="8" width="10" height="16" fill="#ff962e"/>
        <rect x="12" y="12" width="8" height="8" fill="#1a0f0c"/>
        <rect x="14" y="14" width="4" height="4" fill="#ffe79e"/>
        <rect x="15" y="6" width="2" height="3" fill="#ffe082"/>
        <rect x="6" y="15" width="3" height="2" fill="#ffe082"/>
        <rect x="23" y="15" width="3" height="2" fill="#ffe082"/>
        <rect x="15" y="23" width="2" height="3" fill="#ffe082"/>
      `);

    case 'phantom_step':
      return wrapSpellSvg(`
        <rect x="17" y="4" width="8" height="7" fill="${ink}"/>
        <rect x="15" y="11" width="12" height="11" fill="${ink}"/>
        <rect x="16" y="22" width="10" height="7" fill="${ink}"/>
        <rect x="18" y="5" width="6" height="6" fill="#55e6ff"/>
        <rect x="19" y="7" width="4" height="2" fill="#0d2233"/>
        <rect x="20" y="7" width="2" height="1" fill="#e6fcff"/>
        <rect x="16" y="12" width="10" height="9" fill="#319ec2"/>
        <rect x="18" y="13" width="6" height="7" fill="#7cf0ff"/>
        <rect x="17" y="22" width="3" height="6" fill="#2b7e9c"/>
        <rect x="22" y="22" width="3" height="6" fill="#46c2e0"/>
        <rect x="10" y="7" width="6" height="2" fill="#2e7f9e"/>
        <rect x="6" y="13" width="9" height="2" fill="#55e6ff"/>
        <rect x="4" y="17" width="11" height="2" fill="#8df5ff"/>
        <rect x="8" y="21" width="7" height="2" fill="#3ba5c7"/>
        <rect x="5" y="25" width="9" height="2" fill="#235c75"/>
        <rect x="26" y="8" width="2" height="10" fill="#b8f7ff"/>
        <rect x="24" y="16" width="5" height="2" fill="#7cf0ff"/>
      `);

    case 'blood_moon_judgment':
      return wrapSpellSvg(`
        <rect x="11" y="2" width="10" height="8" fill="${ink}"/>
        <rect x="12" y="3" width="8" height="6" fill="#c91c4b"/>
        <rect x="13" y="4" width="6" height="4" fill="#ff4778"/>
        <rect x="15" y="4" width="3" height="3" fill="#290717"/>
        <rect x="12" y="10" width="8" height="15" fill="${ink}"/>
        <rect x="13" y="10" width="6" height="15" fill="#7d2eff"/>
        <rect x="15" y="10" width="2" height="15" fill="#ff5487"/>
        <rect x="14" y="12" width="2" height="4" fill="#ffd9e6"/>
        <rect x="16" y="16" width="2" height="4" fill="#ffd9e6"/>
        <rect x="14" y="20" width="2" height="4" fill="#ffffff"/>
        <rect x="9" y="14" width="3" height="2" fill="#a84dff"/>
        <rect x="20" y="17" width="3" height="2" fill="#a84dff"/>
        <rect x="6" y="24" width="20" height="5" fill="${ink}"/>
        <rect x="7" y="25" width="18" height="3" fill="#9c1942"/>
        <rect x="9" y="26" width="14" height="2" fill="#e6356b"/>
        <rect x="12" y="26" width="8" height="1" fill="#ffc4d6"/>
      `);
  }
}
