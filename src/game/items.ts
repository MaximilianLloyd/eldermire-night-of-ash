import type {
  ConsumableDef,
  ConsumableStack,
  ItemRarity,
  LoreEntry,
  RelicDef,
} from './types';
import type { SeededRNG } from './rng';

/**
 * ELDERMIRE: NIGHT OF ASH
 * Relics, Consumables, Lore Monolith Inscriptions, and Gothic Pixel-Art SVG Icons
 * forged around the vigil of the Ancient Cursed Knight.
 */

// ---------------------------------------------------------------------------
// 1. RELIC CATALOG (12 Distinct Relics)
// ---------------------------------------------------------------------------

export const RELIC_CATALOG: Record<string, RelicDef> = {
  ring_pale_moon: {
    id: 'ring_pale_moon',
    name: 'Ring of the Pale Moon',
    rarity: 'uncommon',
    lore: 'Hammered from drowned silver during the first nightfall of Eldermire. Its frost-bitten band steadies the Cursed Knight’s breath beneath a sky that has long forgotten the dawn.',
    effectSummary: '+22% Stamina Regen',
    accentColor: 0xa4c8ff,
    iconKey: 'moon_ring',
    modifiers: {
      staminaRegenMult: 0.22,
    },
    salvageXp: 95,
  },

  wolf_tooth_talisman: {
    id: 'wolf_tooth_talisman',
    name: 'Blighted Wolf-Tooth Talisman',
    rarity: 'uncommon',
    lore: 'A blackened fang bound in tarred hemp, pried from a timber-wolf that fed beneath the Gallows Road. Even severed from the beast, it trembles whenever steel splits bone.',
    effectSummary: '+12% Crit Chance, +8% Attack Damage',
    accentColor: 0x8cd97c,
    iconKey: 'fang',
    modifiers: {
      critBonus: 0.12,
      damageMult: 0.08,
    },
    salvageXp: 110,
  },

  moss_stone_charm: {
    id: 'moss_stone_charm',
    name: 'Moss-Bound Hearth Charm',
    rarity: 'common',
    lore: 'A thumb-worn river pebble lashed in damp emerald moss from the Lantern Clearing. Old watchmen pressed it inside their gorgets so the grave-chill would not seize their hearts.',
    effectSummary: '+45 Max HP',
    accentColor: 0x6fd18b,
    iconKey: 'charm',
    modifiers: {
      maxHpBonus: 45,
    },
    salvageXp: 75,
  },

  vampiric_fang: {
    id: 'vampiric_fang',
    name: 'Cursed Leech-Fang',
    rarity: 'rare',
    lore: 'A hollow needle of pale ivory harvested from the blackwater leeches of the sunken fen. It drinks the parting spark of fallen foes and forces stolen warmth back into dead veins.',
    effectSummary: '+10 HP restored per slain enemy',
    accentColor: 0xd93b4b,
    iconKey: 'leech_fang',
    modifiers: {
      hpOnKill: 10,
    },
    salvageXp: 145,
  },

  lantern_piercing_sight: {
    id: 'lantern_piercing_sight',
    name: 'Oil of Piercing Sight',
    rarity: 'uncommon',
    lore: 'Clear tallow distilled with crushed glow-moth wings and sanctum ash. Fed to a knight’s hip lantern, its pale flame shears deep through the forest murk and lays bare lingering souls.',
    effectSummary: '+55% Hip Lantern Radius, +15% Soul XP',
    accentColor: 0xf7d070,
    iconKey: 'oil',
    modifiers: {
      lanternRadiusMult: 0.55,
      xpMult: 0.15,
    },
    salvageXp: 105,
  },

  iron_oath_seal: {
    id: 'iron_oath_seal',
    name: 'Broken Oath-Seal',
    rarity: 'rare',
    lore: 'Half of a riveted iron wax-stamp once worn by paladins of the First Order. Though the vow it bound was shattered on the Night of Ash, its dead weight still anchors a knight against ruinous blows.',
    effectSummary: '16% Damage Reduction, +15 Poise',
    accentColor: 0x9aa6ba,
    iconKey: 'seal',
    modifiers: {
      damageReduction: 0.16,
      poiseBonus: 15,
    },
    salvageXp: 160,
  },

  ashen_band: {
    id: 'ashen_band',
    name: 'Ashen Knuckle Band',
    rarity: 'rare',
    lore: 'A scarred ring of kiln-blackened iron riveted with dying embers from the Citadel bridge. Each clenched gauntlet rekindles a fierce, punishing fury in the Cursed Knight’s swing.',
    effectSummary: '+18% Attack Damage, +20 Max Stamina',
    accentColor: 0xff7b36,
    iconKey: 'ashen_ring',
    modifiers: {
      damageMult: 0.18,
      maxStaminaBonus: 20,
    },
    salvageXp: 165,
  },

  soul_harvester_signet: {
    id: 'soul_harvester_signet',
    name: 'Signet of the Hollow Choir',
    rarity: 'rare',
    lore: 'A pointed silver signet worn by the silent bell-ringers of the Hanged Chapel. Its hollow bezel hums when a soul leaves its shell, drawing stray echoes straight into the bearer.',
    effectSummary: '+35% Soul XP gained',
    accentColor: 0xb980ff,
    iconKey: 'signet',
    modifiers: {
      xpMult: 0.35,
    },
    salvageXp: 150,
  },

  drowned_knights_crest: {
    id: 'drowned_knights_crest',
    name: 'Drowned Legion Crest',
    rarity: 'epic',
    lore: 'A peat-stained steel badge cut from the breastplate of the Third Vanguard after the river-dikes broke. Heavy with cold bog-iron, it shields the living and the cursed alike.',
    effectSummary: '+35 Max HP, 12% Damage Reduction',
    accentColor: 0x4ec4b2,
    iconKey: 'crest',
    modifiers: {
      maxHpBonus: 35,
      damageReduction: 0.12,
    },
    salvageXp: 230,
  },

  briar_heart_brooch: {
    id: 'briar_heart_brooch',
    name: 'Briar-Heart Brooch',
    rarity: 'epic',
    lore: 'Living black thorns twisted into a clasp around a pulsing crimson spore-gem from Briar Hollow. Its needles prick the wearer’s collar, demanding blood in exchange for ruthless precision.',
    effectSummary: '+14 HP on kill, +10% Crit Chance',
    accentColor: 0xd94b8c,
    iconKey: 'brooch',
    modifiers: {
      hpOnKill: 14,
      critBonus: 0.1,
    },
    salvageXp: 245,
  },

  crow_feather_anklet: {
    id: 'crow_feather_anklet',
    name: 'Night-Crow Anklet',
    rarity: 'rare',
    lore: 'Fine blackened chain hung with three moulted pinions of the barrow-crows that watch Eldermire’s dead. It lends an eerie, tireless lightness to rusted greaves.',
    effectSummary: '+35 Max Stamina, +18% Stamina Regen',
    accentColor: 0x7a96d6,
    iconKey: 'anklet',
    modifiers: {
      maxStaminaBonus: 35,
      staminaRegenMult: 0.18,
    },
    salvageXp: 155,
  },

  sovereigns_crown_shard: {
    id: 'sovereigns_crown_shard',
    name: 'Shard of the Ashen Crown',
    rarity: 'legendary',
    lore: 'A jagged spire splintered from the Ashen Sovereign’s own diadem when he broke his oath upon the obsidian altar. Still fever-hot to the touch, it crowns the Cursed Knight with terrible majesty.',
    effectSummary: '+22% Damage, +50 Max HP, +15% Crit, 10% Damage Reduction',
    accentColor: 0xffb84d,
    iconKey: 'crown',
    modifiers: {
      damageMult: 0.22,
      maxHpBonus: 50,
      critBonus: 0.15,
      damageReduction: 0.1,
    },
    salvageXp: 420,
  },
};

// ---------------------------------------------------------------------------
// 2. CONSUMABLE CATALOG (6 Consumables)
// ---------------------------------------------------------------------------

export const CONSUMABLE_CATALOG: Record<string, ConsumableDef> = {
  crimson_draught: {
    id: 'crimson_draught',
    name: 'Crimson Draught',
    rarity: 'common',
    lore: 'Bitter, iron-rich ichor steeped over consecrated shrine braziers. It mends the Cursed Knight’s sundered flesh and refills to three drafts whenever you rest at a Sanctuary Shrine.',
    effectSummary: 'Restores 55 HP (refills to 3 at Sanctuary Shrines)',
    effectType: 'heal',
    potency: 55,
    accentColor: 0xd9383a,
    iconKey: 'vial',
    maxStack: 5,
  },

  moondew_tonic: {
    id: 'moondew_tonic',
    name: 'Moondew Tonic',
    rarity: 'uncommon',
    lore: 'Pale silver condensation shaken from night-ferns before the fog thickens. A single bitter draught floods iron-heavy limbs with relentless breath.',
    effectSummary: '+80% Stamina Regen for 25s',
    effectType: 'stamina_regen',
    potency: 0.8,
    durationSec: 25,
    accentColor: 0x5fe3b0,
    iconKey: 'tonic',
    maxStack: 5,
  },

  ember_resin: {
    id: 'ember_resin',
    name: 'Ember Pine Resin',
    rarity: 'uncommon',
    lore: 'Tar-black sap tapped from lightning-charred pines near the Obsidian Citadel. Smeared along a blade, it catches into hungry cinders that sear rot and bone alike.',
    effectSummary: 'Coats blade in scorching cinders (+32% Damage for 45s)',
    effectType: 'weapon_ember',
    potency: 0.32,
    durationSec: 45,
    accentColor: 0xff7a2f,
    iconKey: 'ember_oil',
    maxStack: 5,
  },

  soul_frost_oil: {
    id: 'soul_frost_oil',
    name: 'Pale Frost Oil',
    rarity: 'rare',
    lore: 'Cold oil pressed from barrow-rime and crushed silver lichen. Steel brushed with this unguent bites like grave-winter, stiffening limbs and breaking a foe’s stance.',
    effectSummary: 'Coats blade in lunar frost (+28% Damage & extra stagger for 45s)',
    effectType: 'weapon_frost',
    potency: 0.28,
    durationSec: 45,
    accentColor: 0x72c8ff,
    iconKey: 'frost_oil',
    maxStack: 5,
  },

  cracked_soul_vessel: {
    id: 'cracked_soul_vessel',
    name: 'Cracked Soul Vessel',
    rarity: 'rare',
    lore: 'A funerary clay reliquary veined with pale fissures, humming softly with the trapped resolve of fallen watchmen. Crush it in your gauntlet to absorb their lingering strength.',
    effectSummary: 'Shatter to absorb 180 Soul XP immediately',
    effectType: 'soul_xp',
    potency: 180,
    accentColor: 0xb982ff,
    iconKey: 'vessel',
    maxStack: 9,
  },

  homeward_ash: {
    id: 'homeward_ash',
    name: 'Homeward Cinder',
    rarity: 'uncommon',
    lore: 'Warm grey bone-ash swept from a Sanctuary Hearth. Cast it into the night air, and the memory of the flame drags the Cursed Knight home through the gloom.',
    effectSummary: 'Returns immediately to the last kindled Sanctuary Shrine',
    effectType: 'homeward',
    potency: 1,
    accentColor: 0xf0c27b,
    iconKey: 'ash',
    maxStack: 5,
  },
};

// ---------------------------------------------------------------------------
// 3. LORE MONOLITH INSCRIPTIONS (12 Monoliths across all 7 Biomes)
// ---------------------------------------------------------------------------

export const LORE_ENTRIES: Record<string, LoreEntry> = {
  lore_01: {
    id: 'lore_01',
    title: 'Vigil of the Cursed Knight',
    region: 'lantern_clearing',
    inscription:
      'Hear the last edict of the Lantern Clearing: beneath this hearth-stone we laid our Nameless Champion, helm riveted in cold iron and oath-blade clasped to his breast. When the Night of Ash refuses to break and the Three Elder Seals begin to bleed, wake him with oil and ember. Though his name is scoured from stone and his flesh turns to dust, his vigil shall not end until the Black Throne cools.',
  },

  lore_02: {
    id: 'lore_02',
    title: 'The Pact of Three Elder Seals',
    region: 'lantern_clearing',
    inscription:
      'No blade of mortal temper could unmake the Ashen Sovereign, so the surviving elders chained him behind the Citadel chasm with three living wards: the Seal of Stone in the western ruins, the Seal of Bone among the moonlit barrows, and the Seal of Root deep in Briar Hollow. While they stand, the Sovereign slumbers in cinder; shatter all three, and the Bridge of Cinders shall open for the final reckoning.',
  },

  lore_03: {
    id: 'lore_03',
    title: 'Edict of the Gallows Road',
    region: 'whispering_pines',
    inscription:
      'Along these whispering pines the Magistrate strung every deserter who fled the ash-fall, sealing them in iron cages above the cart ruts so the forest might learn obedience. By the seventh moonless week, the crows stopped landing on the gibbets—for the hanged men had begun whispering prayers back to the trees.',
  },

  lore_04: {
    id: 'lore_04',
    title: 'Confession of the Hanged Chapel',
    region: 'whispering_pines',
    inscription:
      'I, last Abbot of the Pine Chapel, surrendered the bell-rope to the Butcher of the Gallows when the ash drifted waist-high against our nave. He promised that penance by cleaver would keep the Sovereign’s ember from our doors. Now the choir sways beneath the rafters, the altar runs black with pine-tar, and the bell tolls only for knights foolish enough to carry a flame.',
  },

  lore_05: {
    id: 'lore_05',
    title: 'Fall of the First Order',
    region: 'moss_ruins',
    inscription:
      'Here stood the High Cloister where you and your sworn brothers once took the iron vigil. When cinders rained through the stained glass and madness crept into the barracks, the chapter barred the sunken colonnade from within. They chose moss, silence, and stone over serving a burning king—leaving only one cursed brother buried outside to finish their work.',
  },

  lore_06: {
    id: 'lore_06',
    title: 'Rite of the Seal of Stone',
    region: 'moss_ruins',
    inscription:
      'Twelve blind masons raised the First Elder Seal from granite quarried beneath the weeping nave. Before laying the capstone, each mason chiseled his own name from the pillar so the Sovereign could never speak them into servitude. Break this stone, Cursed Knight, and carry their mute resolve northward.',
  },

  lore_07: {
    id: 'lore_07',
    title: 'March of the Drowned Legion',
    region: 'blackwater_marsh',
    inscription:
      'Three hundred knights of the Third Vanguard rode through the northern valley to flank the Obsidian Citadel before the ash-gates shut. The Sovereign answered by splitting the blackwater dikes at midnight. Heavy in fluted plate, horses and standard-bearers vanished beneath the reeds; even now their rusted helms rise from the peat whenever a lantern passes.',
  },

  lore_08: {
    id: 'lore_08',
    title: 'Litany of the Witches’ Circle',
    region: 'blackwater_marsh',
    inscription:
      'When the sun failed, the bog-seers gathered within this ring of drowned monoliths and poured ash-water over moonlit roots to bargain with the Mire Lord. They begged for bodies that fire could never claim. The fen granted their prayer by turning their marrow into cold peat and stagnant water.',
  },

  lore_09: {
    id: 'lore_09',
    title: 'Elegy of the Moonlit Kings',
    region: 'moonlit_barrows',
    inscription:
      'Seven kings of old Eldermire sleep beneath these pale turf hills, crowned in hammered silver from an age before embers poisoned the soil. They ruled by quiet winter-law and left no statues of gold. Yet since the Night of Ash fell, the barrow-doors stand ajar, and hollow monarchs pace the ridge guarding treasures nobody remembers naming.',
  },

  lore_10: {
    id: 'lore_10',
    title: 'Oath of the Seal of Bone',
    region: 'moonlit_barrows',
    inscription:
      'The Forgotten King would not suffer the Sovereign’s cinders to cross his ancestral cairns. He surrendered his own signet and bone-marrow to lock the Second Elder Seal across the eastern hills. Should an oath-bound knight break his ward, let him bear the king’s cold silver judgment across the ravine.',
  },

  lore_11: {
    id: 'lore_11',
    title: 'Gospel of the Dreaming Rot',
    region: 'briar_hollow',
    inscription:
      'Far east of the ash-roads, the great World-Root drank cinders carried down by the midnight wind and began to dream. Luminous fungi split the ancient bark, and blood-briars knitted themselves over shrine and skull alike. Beneath its pulsing canopy, the Third Elder Seal beats like a tangled heart—lulling any wanderer who listens too long into becoming soil.',
  },

  lore_12: {
    id: 'lore_12',
    title: 'The Night of Ash',
    region: 'obsidian_citadel',
    inscription:
      'Here upon the Obsidian Bridge the age of dawn ended. Refusing to watch his realm grow dim and forgotten, the Sovereign shattered his own crown upon the high altar and kindled the sky with undying ash. His first champion knelt to stop him and was cursed to walk between death and duty forever. Cross the cinders, Ancient Knight—only one ember may remain at the end of this night.',
  },
};

// ---------------------------------------------------------------------------
// 4. HELPER FUNCTIONS
// ---------------------------------------------------------------------------

let relicInstanceSeq = 0;

const RELIC_LIST: readonly RelicDef[] = Object.values(RELIC_CATALOG);

const TIER_RARITY_WEIGHTS: Record<number, Record<ItemRarity, number>> = {
  1: { common: 42, uncommon: 44, rare: 14, epic: 0, legendary: 0 },
  2: { common: 18, uncommon: 44, rare: 32, epic: 6, legendary: 0 },
  3: { common: 6, uncommon: 24, rare: 48, epic: 20, legendary: 2 },
  4: { common: 0, uncommon: 10, rare: 42, epic: 38, legendary: 10 },
  5: { common: 0, uncommon: 0, rare: 25, epic: 50, legendary: 25 },
};

const RARITY_ORDER: readonly ItemRarity[] = [
  'common',
  'uncommon',
  'rare',
  'epic',
  'legendary',
];

function createRelicInstance(template: RelicDef): RelicDef {
  relicInstanceSeq += 1;
  const suffix = Date.now().toString(36);
  return {
    ...template,
    modifiers: { ...template.modifiers },
    instanceId: `${template.id}_${relicInstanceSeq}_${suffix}`,
  };
}

/**
 * Returns a fresh cloned copy of the requested Relic with a unique `instanceId`.
 * Falls back to `moss_stone_charm` if an unknown ID is supplied.
 */
export function getRelicById(id: string): RelicDef {
  const template = RELIC_CATALOG[id] ?? RELIC_CATALOG.moss_stone_charm;
  return createRelicInstance(template);
}

/**
 * Rolls a random Relic drop scaled by biome/enemy dangerTier (1..5).
 * Uses `rng` deterministically when provided, otherwise falls back to `Math.random`.
 */
export function rollEnemyRelicDrop(dangerTier: number, rng?: SeededRNG): RelicDef {
  const rand = (): number => (rng ? rng.next() : Math.random());
  const clampedTier = Math.max(1, Math.min(5, Math.round(dangerTier || 1)));
  const weights = TIER_RARITY_WEIGHTS[clampedTier] ?? TIER_RARITY_WEIGHTS[1];

  let totalWeight = 0;
  for (const rarity of RARITY_ORDER) {
    totalWeight += weights[rarity];
  }

  let roll = rand() * totalWeight;
  let chosenRarity: ItemRarity = 'uncommon';
  for (const rarity of RARITY_ORDER) {
    const w = weights[rarity];
    if (w <= 0) continue;
    if (roll < w) {
      chosenRarity = rarity;
      break;
    }
    roll -= w;
  }

  const pool = RELIC_LIST.filter((r) => r.rarity === chosenRarity);
  const candidates = pool.length > 0 ? pool : RELIC_LIST;
  const index = Math.min(candidates.length - 1, Math.floor(rand() * candidates.length));
  const picked = candidates[index] ?? RELIC_CATALOG.moss_stone_charm;

  return createRelicInstance(picked);
}

/**
 * Returns the Cursed Knight's starting consumables:
 * 3 Crimson Draughts, 1 Moondew Tonic, 1 Ember Pine Resin.
 */
export function getStarterConsumables(): ConsumableStack[] {
  return [
    { id: 'crimson_draught', count: 3 },
    { id: 'moondew_tonic', count: 1 },
    { id: 'ember_resin', count: 1 },
  ];
}

// ---------------------------------------------------------------------------
// 5. RETRO 32x32 GOTHIC PIXEL-STYLE SVG ICONS
// ---------------------------------------------------------------------------

function hexToRgb(color: number): [number, number, number] {
  const safe = (Number.isFinite(color) ? Math.floor(color) : 0xb8b2a6) & 0xffffff;
  return [(safe >> 16) & 0xff, (safe >> 8) & 0xff, safe & 0xff];
}

function rgbToHex(r: number, g: number, b: number): string {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return (
    '#' +
    cr.toString(16).padStart(2, '0') +
    cg.toString(16).padStart(2, '0') +
    cb.toString(16).padStart(2, '0')
  );
}

function shadeColor(color: number, factor: number): string {
  const [r, g, b] = hexToRgb(color);
  return rgbToHex(r * factor, g * factor, b * factor);
}

function tintColor(color: number, amount: number): string {
  const [r, g, b] = hexToRgb(color);
  return rgbToHex(
    r + (255 - r) * amount,
    g + (255 - g) * amount,
    b + (255 - b) * amount,
  );
}

function wrapSvg(body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32" shape-rendering="crispEdges">${body}</svg>`;
}

/**
 * Generates a crisp inline 32x32 gothic pixel-style SVG icon tinted with `accentColor`.
 * Supports all relic & consumable icon keys plus generic families:
 * rings, charms, fangs, brooches, anklets, vials, tonics, oils, vessels, ash, seals, crests, skulls, crowns.
 */
export function getItemIconSvg(iconKey: string, accentColor: number): string {
  const acc = shadeColor(accentColor, 1.0);
  const accDark = shadeColor(accentColor, 0.5);
  const accMid = shadeColor(accentColor, 0.78);
  const accHi = tintColor(accentColor, 0.55);

  const ink = '#0b0a10';
  const ironD = '#353742';
  const ironM = '#676b7c';
  const ironL = '#a4a9bc';
  const silvD = '#596375';
  const silvM = '#97a5bd';
  const silvL = '#dde7f7';
  const boneD = '#6e6456';
  const boneM = '#b6a994';
  const boneL = '#ebe1cc';
  const cord = '#573a25';
  const cork = '#8f643c';
  const corkD = '#5c3c21';
  const glassD = '#1c2633';
  const glassL = '#c6dff2';

  switch (iconKey) {
    // --- RINGS ---
    case 'moon_ring':
      return wrapSvg(`
        <rect x="10" y="10" width="12" height="2" fill="${ink}"/>
        <rect x="8" y="12" width="16" height="14" fill="${ink}"/>
        <rect x="10" y="26" width="12" height="2" fill="${ink}"/>
        <rect x="12" y="14" width="8" height="8" fill="#12141c"/>
        <rect x="10" y="12" width="12" height="2" fill="${silvM}"/>
        <rect x="9" y="14" width="3" height="10" fill="${silvD}"/>
        <rect x="20" y="14" width="3" height="10" fill="${silvM}"/>
        <rect x="10" y="24" width="12" height="2" fill="${silvD}"/>
        <rect x="11" y="23" width="10" height="2" fill="${silvM}"/>
        <rect x="10" y="14" width="1" height="8" fill="${silvL}"/>
        <rect x="21" y="14" width="1" height="8" fill="${silvL}"/>
        <rect x="11" y="4" width="10" height="10" fill="${ink}"/>
        <rect x="12" y="5" width="8" height="8" fill="${accDark}"/>
        <rect x="13" y="6" width="6" height="6" fill="${acc}"/>
        <rect x="16" y="6" width="3" height="5" fill="${ink}"/>
        <rect x="17" y="7" width="2" height="3" fill="${silvD}"/>
        <rect x="13" y="6" width="2" height="3" fill="${accHi}"/>
        <rect x="13" y="10" width="4" height="1" fill="${accHi}"/>
      `);

    case 'ashen_ring':
      return wrapSvg(`
        <rect x="8" y="10" width="16" height="14" fill="${ink}"/>
        <rect x="6" y="12" width="20" height="10" fill="${ink}"/>
        <rect x="8" y="12" width="16" height="10" fill="${ironD}"/>
        <rect x="7" y="14" width="18" height="6" fill="${ironM}"/>
        <rect x="11" y="15" width="10" height="4" fill="${ink}"/>
        <rect x="9" y="11" width="14" height="2" fill="${ironL}"/>
        <rect x="9" y="21" width="14" height="2" fill="${ironD}"/>
        <rect x="10" y="10" width="3" height="4" fill="${accDark}"/>
        <rect x="11" y="11" width="2" height="2" fill="${acc}"/>
        <rect x="11" y="11" width="1" height="1" fill="${accHi}"/>
        <rect x="15" y="9" width="3" height="5" fill="${accDark}"/>
        <rect x="16" y="10" width="2" height="3" fill="${acc}"/>
        <rect x="16" y="10" width="1" height="1" fill="${accHi}"/>
        <rect x="20" y="10" width="3" height="4" fill="${accDark}"/>
        <rect x="21" y="11" width="2" height="2" fill="${acc}"/>
        <rect x="15" y="6" width="1" height="2" fill="${acc}"/>
        <rect x="21" y="7" width="1" height="2" fill="${accHi}"/>
      `);

    case 'signet':
      return wrapSvg(`
        <rect x="9" y="11" width="14" height="15" fill="${ink}"/>
        <rect x="7" y="14" width="18" height="9" fill="${ink}"/>
        <rect x="9" y="13" width="14" height="11" fill="${silvD}"/>
        <rect x="8" y="15" width="16" height="7" fill="${silvM}"/>
        <rect x="12" y="17" width="8" height="5" fill="${ink}"/>
        <rect x="11" y="5" width="10" height="11" fill="${ink}"/>
        <rect x="12" y="6" width="8" height="9" fill="${silvL}"/>
        <rect x="13" y="7" width="6" height="7" fill="${accDark}"/>
        <rect x="14" y="8" width="4" height="5" fill="${acc}"/>
        <rect x="14" y="8" width="2" height="2" fill="${accHi}"/>
        <rect x="15" y="10" width="2" height="2" fill="${ink}"/>
        <rect x="10" y="23" width="12" height="2" fill="${silvD}"/>
      `);

    case 'ring':
      return wrapSvg(`
        <rect x="9" y="11" width="14" height="14" fill="${ink}"/>
        <rect x="10" y="12" width="12" height="12" fill="${silvM}"/>
        <rect x="12" y="14" width="8" height="8" fill="${ink}"/>
        <rect x="10" y="13" width="2" height="8" fill="${silvL}"/>
        <rect x="20" y="13" width="2" height="8" fill="${silvD}"/>
        <rect x="12" y="6" width="8" height="7" fill="${ink}"/>
        <rect x="13" y="7" width="6" height="5" fill="${accDark}"/>
        <rect x="14" y="8" width="4" height="3" fill="${acc}"/>
        <rect x="14" y="8" width="2" height="1" fill="${accHi}"/>
      `);

    // --- CHARMS, FANGS, BROOCHES, ANKLETS ---
    case 'charm':
    case 'hearth_charm':
    case 'talisman':
      return wrapSvg(`
        <rect x="13" y="3" width="6" height="2" fill="${cord}"/>
        <rect x="11" y="5" width="2" height="4" fill="${cord}"/>
        <rect x="19" y="5" width="2" height="4" fill="${cord}"/>
        <rect x="9" y="8" width="14" height="19" fill="${ink}"/>
        <rect x="7" y="11" width="18" height="13" fill="${ink}"/>
        <rect x="10" y="9" width="12" height="17" fill="${ironD}"/>
        <rect x="8" y="12" width="16" height="11" fill="${ironM}"/>
        <rect x="9" y="10" width="5" height="4" fill="${accDark}"/>
        <rect x="19" y="19" width="4" height="5" fill="${accDark}"/>
        <rect x="10" y="11" width="3" height="2" fill="${accMid}"/>
        <rect x="14" y="12" width="4" height="10" fill="${accDark}"/>
        <rect x="15" y="13" width="2" height="8" fill="${acc}"/>
        <rect x="12" y="15" width="8" height="2" fill="${acc}"/>
        <rect x="15" y="13" width="1" height="3" fill="${accHi}"/>
        <rect x="14" y="23" width="4" height="2" fill="${ironL}"/>
      `);

    case 'fang':
    case 'wolf_fang':
      return wrapSvg(`
        <rect x="12" y="3" width="8" height="2" fill="${cord}"/>
        <rect x="10" y="5" width="2" height="4" fill="${cord}"/>
        <rect x="20" y="5" width="2" height="4" fill="${cord}"/>
        <rect x="10" y="8" width="12" height="5" fill="${ink}"/>
        <rect x="11" y="9" width="10" height="3" fill="${cord}"/>
        <rect x="11" y="10" width="10" height="1" fill="${acc}"/>
        <rect x="11" y="13" width="10" height="5" fill="${ink}"/>
        <rect x="12" y="18" width="9" height="4" fill="${ink}"/>
        <rect x="14" y="22" width="7" height="4" fill="${ink}"/>
        <rect x="16" y="26" width="5" height="3" fill="${ink}"/>
        <rect x="12" y="13" width="8" height="5" fill="${boneM}"/>
        <rect x="13" y="18" width="7" height="4" fill="${boneM}"/>
        <rect x="15" y="22" width="5" height="4" fill="${boneL}"/>
        <rect x="17" y="26" width="3" height="2" fill="${boneL}"/>
        <rect x="12" y="13" width="2" height="5" fill="${boneD}"/>
        <rect x="17" y="14" width="2" height="7" fill="${boneL}"/>
        <rect x="14" y="15" width="2" height="5" fill="${acc}"/>
        <rect x="15" y="16" width="1" height="2" fill="${accHi}"/>
      `);

    case 'leech_fang':
      return wrapSvg(`
        <rect x="14" y="4" width="8" height="4" fill="${ink}"/>
        <rect x="12" y="8" width="9" height="5" fill="${ink}"/>
        <rect x="10" y="13" width="8" height="5" fill="${ink}"/>
        <rect x="11" y="18" width="7" height="5" fill="${ink}"/>
        <rect x="14" y="23" width="5" height="3" fill="${ink}"/>
        <rect x="15" y="5" width="6" height="3" fill="${boneD}"/>
        <rect x="13" y="8" width="7" height="5" fill="${boneM}"/>
        <rect x="11" y="13" width="6" height="5" fill="${boneL}"/>
        <rect x="12" y="18" width="5" height="4" fill="${boneL}"/>
        <rect x="15" y="22" width="3" height="3" fill="${acc}"/>
        <rect x="13" y="11" width="2" height="6" fill="${accDark}"/>
        <rect x="14" y="12" width="1" height="5" fill="${acc}"/>
        <rect x="16" y="26" width="4" height="4" fill="${ink}"/>
        <rect x="17" y="27" width="2" height="2" fill="${acc}"/>
        <rect x="17" y="27" width="1" height="1" fill="${accHi}"/>
      `);

    case 'brooch':
      return wrapSvg(`
        <rect x="9" y="6" width="14" height="20" fill="${ink}"/>
        <rect x="6" y="9" width="20" height="14" fill="${ink}"/>
        <rect x="10" y="7" width="12" height="18" fill="${ironD}"/>
        <rect x="7" y="10" width="18" height="12" fill="${ironD}"/>
        <rect x="5" y="12" width="3" height="2" fill="${ironM}"/>
        <rect x="24" y="11" width="3" height="2" fill="${ironM}"/>
        <rect x="7" y="22" width="3" height="2" fill="${ironM}"/>
        <rect x="22" y="22" width="3" height="2" fill="${ironM}"/>
        <rect x="14" y="4" width="4" height="3" fill="${ironM}"/>
        <rect x="14" y="25" width="4" height="3" fill="${ironM}"/>
        <rect x="10" y="10" width="12" height="12" fill="${ink}"/>
        <rect x="11" y="11" width="10" height="10" fill="${accDark}"/>
        <rect x="12" y="12" width="8" height="8" fill="${acc}"/>
        <rect x="13" y="12" width="2" height="3" fill="${accHi}"/>
        <rect x="17" y="12" width="2" height="3" fill="${accHi}"/>
        <rect x="15" y="11" width="2" height="2" fill="${ink}"/>
      `);

    case 'anklet':
      return wrapSvg(`
        <rect x="7" y="7" width="18" height="3" fill="${ink}"/>
        <rect x="6" y="10" width="20" height="4" fill="${ink}"/>
        <rect x="8" y="8" width="16" height="2" fill="${ironM}"/>
        <rect x="7" y="10" width="4" height="2" fill="${ironL}"/>
        <rect x="13" y="10" width="6" height="3" fill="${accDark}"/>
        <rect x="14" y="10" width="4" height="2" fill="${acc}"/>
        <rect x="15" y="10" width="2" height="1" fill="${accHi}"/>
        <rect x="21" y="10" width="4" height="2" fill="${ironL}"/>
        <rect x="8" y="14" width="5" height="12" fill="${ink}"/>
        <rect x="9" y="15" width="3" height="10" fill="${ironD}"/>
        <rect x="10" y="15" width="1" height="9" fill="${ironL}"/>
        <rect x="14" y="14" width="5" height="14" fill="${ink}"/>
        <rect x="15" y="15" width="3" height="12" fill="${ironD}"/>
        <rect x="16" y="15" width="1" height="11" fill="${acc}"/>
        <rect x="20" y="14" width="5" height="11" fill="${ink}"/>
        <rect x="21" y="15" width="3" height="9" fill="${ironD}"/>
        <rect x="22" y="15" width="1" height="8" fill="${ironL}"/>
      `);

    // --- VIALS & TONICS ---
    case 'vial':
    case 'flask':
    case 'potion':
      return wrapSvg(`
        <rect x="13" y="3" width="6" height="4" fill="${ink}"/>
        <rect x="14" y="4" width="4" height="3" fill="${cork}"/>
        <rect x="14" y="6" width="4" height="1" fill="${corkD}"/>
        <rect x="12" y="7" width="8" height="4" fill="${ink}"/>
        <rect x="13" y="8" width="6" height="3" fill="${glassD}"/>
        <rect x="14" y="8" width="2" height="3" fill="${glassL}"/>
        <rect x="9" y="11" width="14" height="4" fill="${ink}"/>
        <rect x="7" y="15" width="18" height="11" fill="${ink}"/>
        <rect x="9" y="26" width="14" height="3" fill="${ink}"/>
        <rect x="10" y="12" width="12" height="3" fill="${glassD}"/>
        <rect x="8" y="15" width="16" height="11" fill="${accDark}"/>
        <rect x="10" y="26" width="12" height="2" fill="${accDark}"/>
        <rect x="9" y="17" width="14" height="9" fill="${acc}"/>
        <rect x="10" y="16" width="12" height="2" fill="${accHi}"/>
        <rect x="10" y="18" width="2" height="6" fill="${accHi}"/>
        <rect x="10" y="13" width="2" height="2" fill="${glassL}"/>
        <rect x="19" y="20" width="2" height="2" fill="${accHi}"/>
      `);

    case 'tonic':
      return wrapSvg(`
        <rect x="13" y="3" width="6" height="4" fill="${ink}"/>
        <rect x="14" y="4" width="4" height="3" fill="${silvM}"/>
        <rect x="12" y="7" width="8" height="5" fill="${ink}"/>
        <rect x="13" y="8" width="6" height="4" fill="${glassD}"/>
        <rect x="10" y="12" width="12" height="14" fill="${ink}"/>
        <rect x="12" y="26" width="8" height="3" fill="${ink}"/>
        <rect x="11" y="13" width="10" height="4" fill="${glassD}"/>
        <rect x="11" y="17" width="10" height="9" fill="${accDark}"/>
        <rect x="12" y="18" width="8" height="8" fill="${acc}"/>
        <rect x="13" y="26" width="6" height="2" fill="${accDark}"/>
        <rect x="12" y="17" width="8" height="1" fill="${accHi}"/>
        <rect x="12" y="14" width="2" height="9" fill="${glassL}"/>
        <rect x="18" y="20" width="1" height="2" fill="${accHi}"/>
        <rect x="7" y="9" width="2" height="2" fill="${accHi}"/>
        <rect x="23" y="12" width="2" height="2" fill="${acc}"/>
      `);

    // --- OILS & RESINS ---
    case 'oil':
    case 'lantern_oil':
      return wrapSvg(`
        <rect x="12" y="3" width="8" height="3" fill="${ink}"/>
        <rect x="13" y="4" width="6" height="2" fill="${cork}"/>
        <rect x="13" y="6" width="6" height="4" fill="${ink}"/>
        <rect x="14" y="7" width="4" height="3" fill="${ironM}"/>
        <rect x="8" y="10" width="16" height="17" fill="${ink}"/>
        <rect x="9" y="11" width="14" height="15" fill="${ironD}"/>
        <rect x="10" y="12" width="12" height="13" fill="${accDark}"/>
        <rect x="11" y="14" width="10" height="10" fill="${acc}"/>
        <rect x="13" y="16" width="6" height="5" fill="${accHi}"/>
        <rect x="15" y="17" width="2" height="3" fill="${ink}"/>
        <rect x="15" y="17" width="1" height="1" fill="#ffffff"/>
        <rect x="10" y="11" width="12" height="1" fill="${ironL}"/>
        <rect x="10" y="25" width="12" height="1" fill="${ironL}"/>
      `);

    case 'ember_oil':
    case 'resin':
      return wrapSvg(`
        <rect x="10" y="6" width="12" height="3" fill="${ink}"/>
        <rect x="11" y="7" width="10" height="2" fill="${ironM}"/>
        <rect x="8" y="9" width="16" height="18" fill="${ink}"/>
        <rect x="9" y="10" width="14" height="16" fill="${ironD}"/>
        <rect x="10" y="11" width="12" height="14" fill="${accDark}"/>
        <rect x="11" y="12" width="10" height="12" fill="${acc}"/>
        <rect x="12" y="11" width="3" height="6" fill="${accHi}"/>
        <rect x="17" y="13" width="3" height="5" fill="${accHi}"/>
        <rect x="14" y="17" width="4" height="5" fill="${accHi}"/>
        <rect x="15" y="19" width="2" height="2" fill="#fff6d6"/>
        <rect x="10" y="4" width="2" height="2" fill="${acc}"/>
        <rect x="16" y="3" width="2" height="3" fill="${accHi}"/>
        <rect x="21" y="5" width="2" height="2" fill="${acc}"/>
      `);

    case 'frost_oil':
      return wrapSvg(`
        <rect x="13" y="4" width="6" height="3" fill="${ink}"/>
        <rect x="14" y="5" width="4" height="2" fill="${silvL}"/>
        <rect x="11" y="7" width="10" height="4" fill="${ink}"/>
        <rect x="12" y="8" width="8" height="3" fill="${silvM}"/>
        <rect x="8" y="11" width="16" height="15" fill="${ink}"/>
        <rect x="10" y="26" width="12" height="3" fill="${ink}"/>
        <rect x="9" y="12" width="14" height="14" fill="${accDark}"/>
        <rect x="10" y="13" width="12" height="12" fill="${acc}"/>
        <rect x="11" y="14" width="3" height="9" fill="${accHi}"/>
        <rect x="15" y="15" width="2" height="8" fill="#ffffff"/>
        <rect x="12" y="18" width="8" height="2" fill="#ffffff"/>
        <rect x="6" y="14" width="2" height="2" fill="${accHi}"/>
        <rect x="24" y="17" width="2" height="2" fill="${accHi}"/>
        <rect x="22" y="8" width="2" height="2" fill="${acc}"/>
      `);

    // --- SOUL VESSEL ---
    case 'vessel':
    case 'urn':
      return wrapSvg(`
        <rect x="11" y="4" width="10" height="4" fill="${ink}"/>
        <rect x="12" y="5" width="8" height="2" fill="${boneM}"/>
        <rect x="12" y="8" width="8" height="3" fill="${ink}"/>
        <rect x="13" y="8" width="6" height="3" fill="${boneD}"/>
        <rect x="8" y="11" width="16" height="14" fill="${ink}"/>
        <rect x="10" y="25" width="12" height="4" fill="${ink}"/>
        <rect x="9" y="12" width="14" height="13" fill="${boneD}"/>
        <rect x="10" y="12" width="11" height="12" fill="${boneM}"/>
        <rect x="11" y="25" width="10" height="3" fill="${boneD}"/>
        <rect x="11" y="13" width="2" height="8" fill="${boneL}"/>
        <rect x="15" y="11" width="2" height="4" fill="${acc}"/>
        <rect x="14" y="15" width="4" height="2" fill="${accHi}"/>
        <rect x="16" y="17" width="3" height="3" fill="${acc}"/>
        <rect x="13" y="19" width="4" height="2" fill="${acc}"/>
        <rect x="15" y="21" width="2" height="3" fill="${accHi}"/>
        <rect x="15" y="2" width="2" height="2" fill="${accHi}"/>
      `);

    // --- HOMEWARD ASH ---
    case 'ash':
    case 'cinder':
      return wrapSvg(`
        <rect x="12" y="14" width="8" height="4" fill="${ink}"/>
        <rect x="8" y="18" width="16" height="5" fill="${ink}"/>
        <rect x="5" y="23" width="22" height="5" fill="${ink}"/>
        <rect x="13" y="15" width="6" height="3" fill="${ironM}"/>
        <rect x="9" y="19" width="14" height="4" fill="${ironM}"/>
        <rect x="6" y="24" width="20" height="3" fill="${ironD}"/>
        <rect x="11" y="18" width="8" height="4" fill="${ironL}"/>
        <rect x="14" y="21" width="4" height="3" fill="${acc}"/>
        <rect x="15" y="22" width="2" height="1" fill="${accHi}"/>
        <rect x="10" y="23" width="2" height="2" fill="${accDark}"/>
        <rect x="20" y="24" width="2" height="2" fill="${acc}"/>
        <rect x="15" y="6" width="2" height="3" fill="${accHi}"/>
        <rect x="12" y="10" width="2" height="2" fill="${acc}"/>
        <rect x="19" y="9" width="2" height="2" fill="${acc}"/>
        <rect x="16" y="12" width="2" height="2" fill="${accHi}"/>
      `);

    // --- SEALS & CRESTS ---
    case 'seal':
      return wrapSvg(`
        <rect x="9" y="5" width="14" height="22" fill="${ink}"/>
        <rect x="5" y="9" width="22" height="14" fill="${ink}"/>
        <rect x="10" y="6" width="12" height="20" fill="${ironD}"/>
        <rect x="6" y="10" width="20" height="12" fill="${ironD}"/>
        <rect x="11" y="7" width="10" height="18" fill="${ironM}"/>
        <rect x="7" y="11" width="18" height="10" fill="${ironM}"/>
        <rect x="14" y="9" width="4" height="14" fill="${accDark}"/>
        <rect x="10" y="14" width="12" height="4" fill="${accDark}"/>
        <rect x="15" y="10" width="2" height="12" fill="${acc}"/>
        <rect x="11" y="15" width="10" height="2" fill="${acc}"/>
        <rect x="15" y="15" width="2" height="2" fill="${accHi}"/>
        <rect x="18" y="8" width="2" height="4" fill="${ink}"/>
        <rect x="16" y="12" width="2" height="3" fill="${ink}"/>
        <rect x="14" y="18" width="2" height="6" fill="${ink}"/>
      `);

    case 'crest':
      return wrapSvg(`
        <rect x="7" y="4" width="18" height="15" fill="${ink}"/>
        <rect x="9" y="19" width="14" height="5" fill="${ink}"/>
        <rect x="12" y="24" width="8" height="4" fill="${ink}"/>
        <rect x="14" y="28" width="4" height="2" fill="${ink}"/>
        <rect x="8" y="5" width="16" height="14" fill="${ironD}"/>
        <rect x="10" y="19" width="12" height="5" fill="${ironD}"/>
        <rect x="13" y="24" width="6" height="3" fill="${ironD}"/>
        <rect x="9" y="6" width="14" height="12" fill="${ironM}"/>
        <rect x="11" y="18" width="10" height="5" fill="${ironM}"/>
        <rect x="10" y="8" width="12" height="3" fill="${accDark}"/>
        <rect x="11" y="9" width="10" height="2" fill="${acc}"/>
        <rect x="14" y="11" width="4" height="11" fill="${acc}"/>
        <rect x="15" y="9" width="2" height="9" fill="${accHi}"/>
        <rect x="9" y="6" width="2" height="10" fill="${ironL}"/>
      `);

    // --- SKULL ---
    case 'skull':
      return wrapSvg(`
        <rect x="8" y="5" width="16" height="14" fill="${ink}"/>
        <rect x="6" y="8" width="20" height="9" fill="${ink}"/>
        <rect x="10" y="19" width="12" height="8" fill="${ink}"/>
        <rect x="9" y="6" width="14" height="13" fill="${boneM}"/>
        <rect x="7" y="9" width="18" height="7" fill="${boneM}"/>
        <rect x="9" y="7" width="12" height="5" fill="${boneL}"/>
        <rect x="11" y="19" width="10" height="7" fill="${boneD}"/>
        <rect x="10" y="12" width="4" height="4" fill="${ink}"/>
        <rect x="18" y="12" width="4" height="4" fill="${ink}"/>
        <rect x="11" y="13" width="2" height="2" fill="${acc}"/>
        <rect x="19" y="13" width="2" height="2" fill="${acc}"/>
        <rect x="11" y="13" width="1" height="1" fill="${accHi}"/>
        <rect x="19" y="13" width="1" height="1" fill="${accHi}"/>
        <rect x="15" y="16" width="2" height="3" fill="${ink}"/>
        <rect x="12" y="21" width="2" height="4" fill="${boneL}"/>
        <rect x="15" y="21" width="2" height="4" fill="${boneL}"/>
        <rect x="18" y="21" width="2" height="4" fill="${boneL}"/>
      `);

    // --- SOVEREIGN CROWN SHARD ---
    case 'crown':
      return wrapSvg(`
        <rect x="5" y="9" width="4" height="16" fill="${ink}"/>
        <rect x="10" y="12" width="4" height="13" fill="${ink}"/>
        <rect x="14" y="4" width="5" height="21" fill="${ink}"/>
        <rect x="19" y="10" width="4" height="15" fill="${ink}"/>
        <rect x="23" y="14" width="4" height="11" fill="${ink}"/>
        <rect x="6" y="10" width="2" height="14" fill="${ironM}"/>
        <rect x="11" y="13" width="2" height="11" fill="${ironD}"/>
        <rect x="15" y="5" width="3" height="19" fill="${ironM}"/>
        <rect x="16" y="6" width="1" height="10" fill="${ironL}"/>
        <rect x="20" y="11" width="2" height="13" fill="${ironD}"/>
        <rect x="24" y="15" width="2" height="9" fill="${ironM}"/>
        <rect x="5" y="19" width="22" height="6" fill="${ironD}"/>
        <rect x="6" y="20" width="20" height="4" fill="${accDark}"/>
        <rect x="7" y="21" width="18" height="2" fill="${acc}"/>
        <rect x="14" y="16" width="5" height="6" fill="${ink}"/>
        <rect x="15" y="17" width="3" height="4" fill="${acc}"/>
        <rect x="16" y="17" width="1" height="2" fill="${accHi}"/>
        <rect x="15" y="2" width="2" height="2" fill="${accHi}"/>
      `);

    // --- FALLBACK RELIQUARY GEM ---
    default:
      return wrapSvg(`
        <rect x="12" y="5" width="8" height="22" fill="${ink}"/>
        <rect x="8" y="9" width="16" height="14" fill="${ink}"/>
        <rect x="13" y="6" width="6" height="20" fill="${ironM}"/>
        <rect x="9" y="10" width="14" height="12" fill="${ironD}"/>
        <rect x="11" y="10" width="10" height="12" fill="${accDark}"/>
        <rect x="12" y="11" width="8" height="10" fill="${acc}"/>
        <rect x="13" y="12" width="3" height="4" fill="${accHi}"/>
      `);
  }
}
