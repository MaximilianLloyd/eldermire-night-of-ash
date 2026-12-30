/**
 * Megabonk-style Level-Up Cursed Boon definitions, draft roller, and modifier aggregator
 * for ELDERMIRE: NIGHT OF ASH.
 */

export type BoonCategory = 'wrath' | 'agility' | 'occult' | 'blood';
export type BoonRarity = 'common' | 'rare' | 'cursed';

export type BoonId =
  | 'vampiric_edge'
  | 'stormstep_roll'
  | 'titan_cleave'
  | 'bloodlust_haste'
  | 'ashen_thorns'
  | 'moonlit_greed'
  | 'phantom_echo'
  | 'stamina_well'
  | 'iron_bastion'
  | 'parry_executioner'
  | 'ember_strikes'
  | 'rite_conduit'
  | 'bouncy_momentum'
  | 'predator_crit'
  | 'scavenger_luck'
  | 'execution_rush'
  | 'crimson_pact'
  | 'abyssal_ward';

export interface BoonStatDelta {
  label: string;
  perRank: number;
  unit: '%' | '' | 's';
  base?: number;
  cap?: number;
  isNegative?: boolean;
}

export interface BoonDef {
  id: BoonId;
  name: string;
  category: BoonCategory;
  rarity: BoonRarity;
  maxRank: number;
  iconKey: BoonId;
  accentColor: string;
  description: string;
  statSummary: string;
  flavor: string;
  curseNote?: string;
  deltas: readonly BoonStatDelta[];
}

export interface BoonState {
  owned: Record<string, number>;
  pendingDrafts: number;
  activeChoices: BoonId[] | null;
  deathlessChargesUsed: number;
  totalDraftsClaimed: number;
}

/**
 * Aggregated runtime combat & progression modifiers from all owned boon stacks.
 * `*Mult` fields default to 1 (multiplicative); bonus/flat/chance fields default to 0.
 */
export interface BoonModifiers {
  totalRanks: number;
  // Core offense & vitals
  damageMult: number;
  maxHpBonus: number;
  maxHpMult: number; // floor 0.4 under Pact of Glass
  maxStaminaBonus: number;
  staminaRegenMult: number;
  attackSpeedMult: number;
  moveSpeedMult: number;
  // Reach, dodge & jump kinetics
  meleeReachMult: number;
  cleaveArcMult: number;
  rollDistanceMult: number;
  rollShockwaveDamage: number;
  rollShockwaveRadius: number;
  jumpHeightMult: number;
  jumpSlamDamage: number;
  jumpSlamRadius: number;
  // Sustain, defense & thorns
  lifestealPct: number; // capped at 0.45
  hpOnKill: number;
  thornsReflectPct: number;
  poiseMult: number;
  damageReduction: number; // diminishing stacks, capped at 0.65
  // Crits, ripostes & procs
  critChanceBonus: number;
  critDamageBonus: number;
  riposteDamageMult: number;
  phantomEchoChance: number; // capped at 0.85
  phantomEchoDamageMult: number;
  burnDamageTotal: number;
  burnDurationSec: number;
  // Occult rites & momentum
  ritePowerMult: number;
  essenceGainMult: number;
  staminaOnKill: number;
  killRushSpeedBonus: number;
  killRushDurationSec: number;
  // Progression & loot
  xpMult: number;
  ashShardMult: number;
  rareLootWeightMult: number;
  bonusShardDrops: number;
  // Deathless Omen (cursed)
  deathlessChargesPerRest: number;
  deathlessReviveHpPct: number;
  deathlessShockwaveDamage: number;
  deathlessShockwaveRadius: number;
}

const d = (
  label: string,
  perRank: number,
  unit: '%' | '' | 's' = '%',
  opts?: { base?: number; cap?: number; isNegative?: boolean },
): BoonStatDelta => ({ label, perRank, unit, ...opts });

const boon = (
  id: BoonId,
  name: string,
  category: BoonCategory,
  rarity: BoonRarity,
  maxRank: number,
  accentColor: string,
  description: string,
  statSummary: string,
  flavor: string,
  deltas: readonly BoonStatDelta[],
  curseNote?: string,
): BoonDef => ({
  id,
  name,
  category,
  rarity,
  maxRank,
  iconKey: id,
  accentColor,
  description,
  statSummary,
  flavor,
  deltas,
  ...(curseNote ? { curseNote } : {}),
});

export const BOON_DEFS: readonly BoonDef[] = [
  boon(
    'vampiric_edge',
    'Blood Siphon',
    'blood',
    'rare',
    5,
    '#c9495c',
    'Drink vitality from every steel wound and claim crimson marrow upon each kill.',
    '+6% Lifesteal on hit · +2 HP per kill',
    'The blade remembers thirst long after its wielder forgets.',
    [d('Lifesteal', 6, '%', { cap: 45 }), d('HP / Kill', 2, '')],
  ),
  boon(
    'stormstep_roll',
    'Stormstep Dodge',
    'agility',
    'rare',
    5,
    '#6da8ff',
    'Vault farther across ash and mud, discharging a crackling shockwave as your roll ends.',
    '+18% Roll Distance · Shockwave on roll end',
    'Static clings to boots that outrun the gallows bell.',
    [d('Roll Distance', 18, '%'), d('Roll Shockwave', 22, '')],
  ),
  boon(
    'titan_cleave',
    'Colossal Arc',
    'wrath',
    'common',
    5,
    '#d49457',
    'Extend the phantom reach of every swing, carving wider arcs through crowded dead.',
    '+22% Melee Range & Cleave Width',
    'Iron ends at the tip; wrath does not.',
    [d('Melee Reach', 22, '%'), d('Cleave Width', 22, '%')],
  ),
  boon(
    'bloodlust_haste',
    'Frenzied Tempo',
    'agility',
    'common',
    5,
    '#d97b54',
    'Whip sinew into feverish cadence, quickening both steel strikes and footwork.',
    '+14% Attack Speed · +8% Move Speed',
    'The heart drums faster when night closes in.',
    [d('Attack Speed', 14, '%'), d('Move Speed', 8, '%')],
  ),
  boon(
    'ashen_thorns',
    'Iron Maiden Plates',
    'blood',
    'common',
    5,
    '#a68d7a',
    'Jagged barbs erupt from guard and mail, punishing melee foes with reflected agony.',
    'Reflect 35% blocked or taken melee damage',
    'Every blow against iron draws a tithe of flesh.',
    [d('Melee Reflect', 35, '%')],
  ),
  boon(
    'moonlit_greed',
    'Soul Harvester',
    'occult',
    'common',
    5,
    '#7ce0d3',
    'Draw richer pale remnants and Ash Shards from every slain hollow and shattered crate.',
    '+25% XP · +30% Ash Shards from kills & crates',
    'Nothing in Eldermire dies without leaving a coin of ash.',
    [d('XP Gain', 25, '%'), d('Ash Shards', 30, '%')],
  ),
  boon(
    'phantom_echo',
    'Spectral Twin',
    'occult',
    'rare',
    4,
    '#9c86ff',
    'Your shadow lags a heartbeat behind, repeating strikes as an echoing spectral slash.',
    '20% chance on hit for +45% dmg Phantom Strike',
    'Two silhouettes swing where only one corpse stands.',
    [d('Echo Chance', 20, '%', { cap: 85 }), d('Echo Damage', 10, '%', { base: 45 })],
  ),
  boon(
    'stamina_well',
    'Relentless Lung',
    'agility',
    'common',
    5,
    '#58c488',
    'Deepen ash-scarred lungs to chain relentless combos, rolls, and iron guards.',
    '+22 Max Stamina · +22% Stamina Regen',
    'Breathe soot, exhale thunder.',
    [d('Max Stamina', 22, ''), d('Stamina Regen', 22, '%')],
  ),
  boon(
    'iron_bastion',
    'Cursed Aegis',
    'blood',
    'common',
    5,
    '#9aa7b8',
    'Flesh knits like riveted iron, hardening max vitality, poise, and damage resistance.',
    '+28 Max HP · +18% Poise & Defense',
    'Stand firm while the bell tower cracks.',
    [d('Max HP', 28, ''), d('Poise / Defense', 18, '%')],
  ),
  boon(
    'parry_executioner',
    'Guillotine Riposte',
    'wrath',
    'rare',
    5,
    '#e8b059',
    'Turn deflected steel into a headsman verdict, magnifying ripostes and counter-crits.',
    '+45% Riposte & Counterattack Crit Damage',
    'A clean parry is already a sentence signed in iron.',
    [d('Riposte Crit Dmg', 45, '%')],
  ),
  boon(
    'ember_strikes',
    'Ashen Ignition',
    'occult',
    'common',
    5,
    '#ef7d45',
    'Cinder-coated strikes sear bone and shroud, scorching foes over three seconds.',
    'Hits deal +12 bonus Burn damage over 3s',
    'Even wet marsh-rot catches when kissed by shrine embers.',
    [d('Burn Dmg (3s)', 12, '')],
  ),
  boon(
    'rite_conduit',
    'Abyssal Conduit',
    'occult',
    'rare',
    5,
    '#7f9cff',
    'Channel deeper wells of forbidden Essence to supercharge every Cursed Rite cast.',
    '+30% Cursed Rite Power · +25% Essence Gain',
    'Carve the sigil wider and the mire answers louder.',
    [d('Rite Power', 30, '%'), d('Essence Gain', 25, '%')],
  ),
  boon(
    'bouncy_momentum',
    'Megabonk Spring',
    'agility',
    'rare',
    5,
    '#7de08b',
    'Vault skyward with cursed kinetic spring—crashing down unleashes a bone-rattling AoE slam!',
    '+20% Jump Height · Jump Slams trigger AoE Shockwave',
    'Gravity is merely a hammer waiting for an anvil.',
    [d('Jump Height', 20, '%'), d('Slam Shockwave', 28, '')],
  ),
  boon(
    'predator_crit',
    'Heartseeker',
    'wrath',
    'common',
    5,
    '#e56d5c',
    'Seek seams in cracked armor with lethal precision and devastating critical follow-through.',
    '+12% Crit Chance · +25% Crit Multiplier',
    'Every ribcage keeps a gap for a patient point.',
    [d('Crit Chance', 12, '%'), d('Crit Multiplier', 25, '%')],
  ),
  boon(
    'scavenger_luck',
    'Gilded Grave',
    'occult',
    'common',
    5,
    '#e2bd62',
    'Bend grave-fortune toward rare arms, relics, and gleaming extra shard drops.',
    '+30% Rare Loot Weight · Extra Ash Shard drops',
    'Crows know which barrows still hide silver.',
    [d('Rare Loot Weight', 30, '%'), d('Extra Shard Drops', 1, '')],
  ),
  boon(
    'execution_rush',
    'Killing Spree',
    'wrath',
    'common',
    5,
    '#e08b4f',
    'Slaying a foe surges fresh wind into your stride and propels a ferocious rush.',
    'Kills restore 18 Stamina & grant +15% Speed (4s)',
    'Momentum is mercy denied to the next foe in line.',
    [d('Stamina / Kill', 18, ''), d('Kill Speed (4s)', 15, '%')],
  ),
  boon(
    'crimson_pact',
    'Pact of Glass',
    'blood',
    'cursed',
    3,
    '#d44a6a',
    'Shatter mortal restraint for terrifying raw devastation—at the price of brittle lifeblood.',
    '+38% All Damage · -12% Max HP',
    'Sign in marrow; strike like a falling spire.',
    [d('All Damage', 38, '%'), d('Max HP', -12, '%', { isNegative: true })],
    'CURSE: Permanently shaves 12% Max HP per rank.',
  ),
  boon(
    'abyssal_ward',
    'Deathless Omen',
    'blood',
    'cursed',
    3,
    '#d44a6a',
    'Defy the reaper once per shrine rest—survive a lethal blow at 25% HP in a violent blast!',
    'Survive lethal blow once/rest at 25% HP + Shockwave',
    'The bell tolls your name, yet the grave spits you back.',
    [d('Death Defy / Rest', 1, ''), d('Revive HP', 10, '%', { base: 25, cap: 55 })],
    'CURSE: Recharges only upon resting at a kindled Shrine.',
  ),
] as const;

export const BOON_BY_ID: Readonly<Record<string, BoonDef>> = Object.fromEntries(
  BOON_DEFS.map((b) => [b.id, b]),
);

const RARITY_WEIGHTS: Record<BoonRarity, number> = { common: 1.0, rare: 0.6, cursed: 0.3 };

export function getBoonDef(id: string): BoonDef | undefined {
  return BOON_BY_ID[id];
}

export function createInitialBoonState(): BoonState {
  return {
    owned: {},
    pendingDrafts: 0,
    activeChoices: null,
    deathlessChargesUsed: 0,
    totalDraftsClaimed: 0,
  };
}

/**
 * Roll `count` unique eligible Cursed Boons for a level-up draft.
 * Respects `maxRank`, weights by rarity, gently boosts owned boons for Megabonk stacking,
 * diversifies categories, and caps cursed cards at 1 per draft when non-cursed options exist.
 */
export function rollBoonChoices(
  owned: Record<string, number>,
  count = 3,
  rng: () => number = Math.random,
): BoonDef[] {
  const pool = BOON_DEFS.filter((b) => (owned[b.id] ?? 0) < b.maxRank);
  if (pool.length <= count) return [...pool];

  const remaining = [...pool];
  const picked: BoonDef[] = [];
  const seenCats = new Set<BoonCategory>();
  let hasCursed = false;

  for (let i = 0; i < count && remaining.length > 0; i++) {
    const canAvoidCursed = hasCursed && remaining.some((b) => b.rarity !== 'cursed');
    const cands = canAvoidCursed ? remaining.filter((b) => b.rarity !== 'cursed') : remaining;

    let total = 0;
    const weights = cands.map((b) => {
      let w = RARITY_WEIGHTS[b.rarity];
      if ((owned[b.id] ?? 0) > 0) w *= 1.22;
      if (seenCats.has(b.category)) w *= 0.62;
      total += w;
      return w;
    });

    let roll = rng() * total;
    let pickIdx = cands.length - 1;
    for (let j = 0; j < cands.length; j++) {
      roll -= weights[j];
      if (roll <= 0) {
        pickIdx = j;
        break;
      }
    }

    const chosen = cands[pickIdx];
    picked.push(chosen);
    seenCats.add(chosen.category);
    if (chosen.rarity === 'cursed') hasCursed = true;
    const remIdx = remaining.indexOf(chosen);
    if (remIdx >= 0) remaining.splice(remIdx, 1);
  }

  return picked;
}

/**
 * Compute aggregate combat & progression modifiers from owned boon ranks.
 */
export function computeBoonModifiers(owned: Record<string, number>): BoonModifiers {
  const r = (id: BoonId): number => Math.max(0, Math.floor(owned[id] ?? 0));
  const vamp = r('vampiric_edge');
  const storm = r('stormstep_roll');
  const titan = r('titan_cleave');
  const haste = r('bloodlust_haste');
  const thorns = r('ashen_thorns');
  const greed = r('moonlit_greed');
  const echo = r('phantom_echo');
  const stam = r('stamina_well');
  const bastion = r('iron_bastion');
  const parry = r('parry_executioner');
  const ember = r('ember_strikes');
  const conduit = r('rite_conduit');
  const bouncy = r('bouncy_momentum');
  const crit = r('predator_crit');
  const scav = r('scavenger_luck');
  const rush = r('execution_rush');
  const pact = r('crimson_pact');
  const ward = r('abyssal_ward');

  return {
    totalRanks:
      vamp + storm + titan + haste + thorns + greed + echo + stam + bastion +
      parry + ember + conduit + bouncy + crit + scav + rush + pact + ward,
    damageMult: 1 + pact * 0.38,
    maxHpBonus: bastion * 28,
    maxHpMult: Math.max(0.4, 1 - pact * 0.12),
    maxStaminaBonus: stam * 22,
    staminaRegenMult: 1 + stam * 0.22,
    attackSpeedMult: 1 + haste * 0.14,
    moveSpeedMult: 1 + haste * 0.08,
    meleeReachMult: 1 + titan * 0.22,
    cleaveArcMult: 1 + titan * 0.22,
    rollDistanceMult: 1 + storm * 0.18,
    rollShockwaveDamage: storm > 0 ? storm * 22 : 0,
    rollShockwaveRadius: storm > 0 ? 2.8 + (storm - 1) * 0.45 : 0,
    lifestealPct: Math.min(0.45, vamp * 0.06),
    hpOnKill: vamp * 2,
    thornsReflectPct: thorns * 0.35,
    xpMult: 1 + greed * 0.25,
    ashShardMult: 1 + greed * 0.3,
    phantomEchoChance: Math.min(0.85, echo * 0.2),
    phantomEchoDamageMult: echo > 0 ? 0.45 + (echo - 1) * 0.1 : 0,
    poiseMult: 1 + bastion * 0.18,
    damageReduction: bastion > 0 ? Math.min(0.65, 1 - Math.pow(0.82, bastion)) : 0,
    riposteDamageMult: 1 + parry * 0.45,
    burnDamageTotal: ember * 12,
    burnDurationSec: ember > 0 ? 3 : 0,
    ritePowerMult: 1 + conduit * 0.3,
    essenceGainMult: 1 + conduit * 0.25,
    jumpHeightMult: 1 + bouncy * 0.2,
    jumpSlamDamage: bouncy > 0 ? bouncy * 28 : 0,
    jumpSlamRadius: bouncy > 0 ? 3.2 + (bouncy - 1) * 0.5 : 0,
    critChanceBonus: crit * 0.12,
    critDamageBonus: crit * 0.25,
    rareLootWeightMult: 1 + scav * 0.3,
    bonusShardDrops: scav,
    staminaOnKill: rush * 18,
    killRushSpeedBonus: rush * 0.15,
    killRushDurationSec: rush > 0 ? 4 : 0,
    deathlessChargesPerRest: ward,
    deathlessReviveHpPct: ward > 0 ? Math.min(0.55, 0.25 + (ward - 1) * 0.1) : 0,
    deathlessShockwaveDamage: ward > 0 ? ward * 45 : 0,
    deathlessShockwaveRadius: ward > 0 ? 4.8 + (ward - 1) * 0.6 : 0,
  };
}

export function evaluateBoonDeltaValue(delta: BoonStatDelta, rank: number): number {
  if (rank <= 0) return 0;
  const raw = delta.base !== undefined ? delta.base + (rank - 1) * delta.perRank : rank * delta.perRank;
  return delta.cap !== undefined ? Math.min(delta.cap, raw) : raw;
}
