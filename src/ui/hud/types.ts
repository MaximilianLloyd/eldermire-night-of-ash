import { RARITY_COLORS } from '../../game/config';
import { CONSUMABLE_CATALOG } from '../../game/items';
import type {
  BiomeId,
  ConsumableDef,
  ConsumableEffectType,
  ElderSealInfo,
  EnemyHudInfo,
  GameSettings,
  InteractablePoint,
  ItemRarity,
  PlayerCombatState,
  ShrineInfo,
  WeaponElement,
} from '../../game/types';

export interface HudUpdatePayload {
  player: PlayerCombatState;
  biome: BiomeId;
  playerYaw: number;
  playerPos: { x: number; z: number };
  shrines: ShrineInfo[];
  elderSeals: ElderSealInfo[];
  activeInteractable: InteractablePoint | null;
  activeBoss: EnemyHudInfo | null;
  nearbyEnemies: EnemyHudInfo[];
  lockedTargetScreen: { x: number; y: number; name: string } | null;
  enemyBarsScreen: Array<{
    x: number;
    y: number;
    hp: number;
    maxHp: number;
    name: string;
    staggered: boolean;
  }>;
  sealsBrokenCount: number;
  totalSealsCount: number;
  fps?: number;
}

export interface PauseMenuCallbacks {
  onResume: () => void;
  onSettingsChange: (settings: GameSettings) => void;
  onManualSave: () => void;
  onRespawnAtShrine: () => void;
  onReturnToTitle: () => void;
}

export interface HudVictoryStats {
  level: number;
  enemiesSlain: number;
  parriesLanded: number;
  playTimeSec: number;
}

export interface CompassCardinalNode {
  bearing: number;
  el: HTMLDivElement;
}

export interface BuffDomNode {
  el: HTMLDivElement;
  timerEl: HTMLSpanElement;
  lastSec: number;
}

export interface WeaponCardNodes {
  card: HTMLDivElement;
  iconEl: HTMLDivElement;
  slotTagEl: HTMLDivElement;
  nameEl: HTMLDivElement;
  metaEl: HTMLDivElement;
  lastKey: string;
  lastActive: boolean | null;
}

export interface ConsumableSlotNodes {
  def: ConsumableDef | null;
  consumableId: string;
  dynamic: boolean;
  slotEl: HTMLDivElement;
  countEl: HTMLSpanElement;
  lastCount: number;
}

export interface EnemyBarPoolNode {
  root: HTMLDivElement;
  nameEl: HTMLDivElement;
  fillEl: HTMLDivElement;
  visible: boolean;
  lastName: string;
  lastPct: number;
  lastStaggered: boolean;
}

export interface QuickConsumableSpec {
  keyLabel: string;
  preferredId: string;
  effectType: ConsumableEffectType;
  fallbackName: string;
  dynamic?: boolean;
}

export interface HudDomRefs {
  hudRoot: HTMLDivElement;
  worldLayer: HTMLDivElement;
  lockReticleEl: HTMLDivElement;
  lockNameEl: HTMLDivElement;
  enemyBarsLayer: HTMLDivElement;

  crestWrapEl: HTMLDivElement;
  levelValueEl: HTMLDivElement;
  levelUpBadgeEl: HTMLDivElement;
  stanceTagEl: HTMLSpanElement;
  hpNumEl: HTMLSpanElement;
  hpTrailEl: HTMLDivElement;
  hpFillEl: HTMLDivElement;
  stamNumEl: HTMLSpanElement;
  stamFillEl: HTMLDivElement;
  xpNumEl: HTMLSpanElement;
  xpFillEl: HTMLDivElement;
  boonReadyEl: HTMLDivElement;
  boonReadyTextEl: HTMLSpanElement;
  buffsRowEl: HTMLDivElement;

  compassTrackEl: HTMLDivElement;
  cardinalNodes: CompassCardinalNode[];
  biomeNameEl: HTMLSpanElement;
  sealsCounterEl: HTMLSpanElement;

  fpsEl: HTMLDivElement;
  pointerHintEl: HTMLDivElement;
  toastStackEl: HTMLDivElement;

  weaponSlot0: WeaponCardNodes;
  weaponSlot1: WeaponCardNodes;
  consumableSlots: ConsumableSlotNodes[];
  controlsLegendEl: HTMLDivElement;

  bossBarEl: HTMLDivElement;
  bossNameEl: HTMLDivElement;
  bossSubtitleEl: HTMLDivElement;
  bossStaggerEl: HTMLSpanElement;
  bossHpNumEl: HTMLSpanElement;
  bossTrailEl: HTMLDivElement;
  bossFillEl: HTMLDivElement;

  interactEl: HTMLDivElement;
  interactKeyEl: HTMLDivElement;
  interactLabelEl: HTMLDivElement;
  interactSublabelEl: HTMLDivElement;
  regionBannerEl: HTMLDivElement;
  regionTitleEl: HTMLDivElement;
  regionSubtitleEl: HTMLDivElement;

  loreModalEl: HTMLDivElement;
  pauseModalEl: HTMLDivElement;
  deathOverlayEl: HTMLDivElement;
  victoryOverlayEl: HTMLDivElement;
}

export const COMPASS_HALF_FOV = Math.PI * 0.65;
export const MAX_VISIBLE_TOASTS = 5;

export const RARITY_CLASSES: readonly ItemRarity[] = [
  'common',
  'uncommon',
  'rare',
  'epic',
  'legendary',
];

export const QUICK_CONSUMABLE_SPECS: readonly QuickConsumableSpec[] = [
  { keyLabel: '1', preferredId: 'crimson_draught', effectType: 'heal', fallbackName: 'Crimson Draught' },
  { keyLabel: '2', preferredId: 'moondew_tonic', effectType: 'stamina_regen', fallbackName: 'Moondew Tonic' },
  { keyLabel: '3', preferredId: 'ember_resin', effectType: 'weapon_ember', fallbackName: 'Ember Resin' },
  { keyLabel: '4', preferredId: 'soul_frost_oil', effectType: 'weapon_frost', fallbackName: 'Frost Oil' },
  {
    keyLabel: '5',
    preferredId: 'cracked_soul_vessel',
    effectType: 'soul_xp',
    fallbackName: 'Cracked Soul Vessel',
    dynamic: true,
  },
  {
    keyLabel: '6',
    preferredId: 'homeward_ash',
    effectType: 'homeward',
    fallbackName: 'Homeward Cinder',
    dynamic: true,
  },
];

export const COMPASS_CARDINALS: ReadonlyArray<{
  label: string;
  bearing: number;
  primary: boolean;
  north?: boolean;
}> = [
  { label: 'N', bearing: 0, primary: true, north: true },
  { label: 'NE', bearing: Math.PI * 0.25, primary: false },
  { label: 'E', bearing: Math.PI * 0.5, primary: true },
  { label: 'SE', bearing: Math.PI * 0.75, primary: false },
  { label: 'S', bearing: Math.PI, primary: true },
  { label: 'SW', bearing: -Math.PI * 0.75, primary: false },
  { label: 'W', bearing: -Math.PI * 0.5, primary: true },
  { label: 'NW', bearing: -Math.PI * 0.25, primary: false },
];

export function createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function wrapAngle(rad: number): number {
  let a = (rad + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

export function hexNumberToCss(color: number): string {
  const safe = (Number.isFinite(color) ? Math.floor(color) : 0xd4a957) & 0xffffff;
  return `#${safe.toString(16).padStart(6, '0')}`;
}

export function formatPlayTime(totalSeconds: number): string {
  const secs = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const rem = secs % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(rem).padStart(2, '0');
  return hrs > 0 ? `${String(hrs).padStart(2, '0')}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatElementTag(element: WeaponElement): string {
  switch (element) {
    case 'silver':
      return 'SILVER';
    case 'venom':
      return 'VENOM';
    case 'frost':
      return 'FROST';
    case 'ember':
      return 'EMBER';
    case 'abyssal':
      return 'ABYSSAL';
    default:
      return '';
  }
}

export function resolveConsumableDef(
  preferredId: string,
  effectType: ConsumableEffectType
): ConsumableDef | null {
  const direct = CONSUMABLE_CATALOG[preferredId];
  if (direct) return direct;
  const all = Object.values(CONSUMABLE_CATALOG);
  return all.find((c) => c.effectType === effectType) ?? null;
}

export function resolveInteractAccent(point: InteractablePoint): string {
  if (point.rarity && RARITY_COLORS[point.rarity]) {
    return RARITY_COLORS[point.rarity];
  }
  switch (point.type) {
    case 'shrine':
      return '#ffb84d';
    case 'elder_seal':
      return '#c07bff';
    case 'chest':
      return '#d4a957';
    case 'world_weapon':
      return '#6aa9ff';
    case 'monolith':
      return '#b8b2a6';
    case 'loot_drop':
      return '#6fd18b';
    default:
      return '#d4a957';
  }
}
