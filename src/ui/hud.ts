import { BIOMES, RARITY_COLORS } from '../game/config';
import { CONSUMABLE_CATALOG, getItemIconSvg } from '../game/items';
import { getWeaponIconSvg } from '../game/weapons';
import type {
  ActiveBuff,
  BiomeId,
  ConsumableDef,
  ConsumableEffectType,
  ElderSealInfo,
  EnemyHudInfo,
  GameSettings,
  GraphicsPreset,
  InteractablePoint,
  ItemRarity,
  PlayerCombatState,
  ShrineInfo,
  WeaponDef,
  WeaponElement,
} from '../game/types';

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

interface CompassCardinalNode {
  bearing: number;
  el: HTMLDivElement;
}

interface BuffDomNode {
  el: HTMLDivElement;
  timerEl: HTMLSpanElement;
  lastSec: number;
}

interface WeaponCardNodes {
  card: HTMLDivElement;
  iconEl: HTMLDivElement;
  slotTagEl: HTMLDivElement;
  nameEl: HTMLDivElement;
  metaEl: HTMLDivElement;
  lastKey: string;
  lastActive: boolean | null;
}

interface ConsumableSlotNodes {
  def: ConsumableDef | null;
  consumableId: string;
  slotEl: HTMLDivElement;
  countEl: HTMLSpanElement;
  lastCount: number;
}

interface EnemyBarPoolNode {
  root: HTMLDivElement;
  nameEl: HTMLDivElement;
  fillEl: HTMLDivElement;
  visible: boolean;
  lastName: string;
  lastPct: number;
  lastStaggered: boolean;
}

const COMPASS_HALF_FOV = Math.PI * 0.65;
const MAX_VISIBLE_TOASTS = 5;
const RARITY_CLASSES: readonly ItemRarity[] = [
  'common',
  'uncommon',
  'rare',
  'epic',
  'legendary',
];

const QUICK_CONSUMABLE_SPECS: ReadonlyArray<{
  keyLabel: string;
  preferredId: string;
  effectType: ConsumableEffectType;
  fallbackName: string;
}> = [
  { keyLabel: '1', preferredId: 'crimson_draught', effectType: 'heal', fallbackName: 'Crimson Draught' },
  { keyLabel: '2', preferredId: 'moondew_tonic', effectType: 'stamina_regen', fallbackName: 'Moondew Tonic' },
  { keyLabel: '3', preferredId: 'ember_resin', effectType: 'weapon_ember', fallbackName: 'Ember Resin' },
  { keyLabel: '4', preferredId: 'soul_frost_oil', effectType: 'weapon_frost', fallbackName: 'Frost Oil' },
];

const COMPASS_CARDINALS: ReadonlyArray<{ label: string; bearing: number; primary: boolean; north?: boolean }> = [
  { label: 'N', bearing: 0, primary: true, north: true },
  { label: 'NE', bearing: Math.PI * 0.25, primary: false },
  { label: 'E', bearing: Math.PI * 0.5, primary: true },
  { label: 'SE', bearing: Math.PI * 0.75, primary: false },
  { label: 'S', bearing: Math.PI, primary: true },
  { label: 'SW', bearing: -Math.PI * 0.75, primary: false },
  { label: 'W', bearing: -Math.PI * 0.5, primary: true },
  { label: 'NW', bearing: -Math.PI * 0.25, primary: false },
];

function createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function wrapAngle(rad: number): number {
  let a = (rad + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

function hexNumberToCss(color: number): string {
  const safe = (Number.isFinite(color) ? Math.floor(color) : 0xd4a957) & 0xffffff;
  return `#${safe.toString(16).padStart(6, '0')}`;
}

function formatPlayTime(totalSeconds: number): string {
  const secs = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const rem = secs % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(rem).padStart(2, '0');
  return hrs > 0 ? `${String(hrs).padStart(2, '0')}:${mm}:${ss}` : `${mm}:${ss}`;
}

function formatElementTag(element: WeaponElement): string {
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

function resolveConsumableDef(preferredId: string, effectType: ConsumableEffectType): ConsumableDef | null {
  const direct = CONSUMABLE_CATALOG[preferredId];
  if (direct) return direct;
  const all = Object.values(CONSUMABLE_CATALOG);
  return all.find((c) => c.effectType === effectType) ?? null;
}

function resolveInteractAccent(point: InteractablePoint): string {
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

export class HudController {
  private readonly root: HTMLElement;
  private readonly hudRoot: HTMLDivElement;

  // World-projected layer (Lock-on reticle + enemy miniature HP bars)
  private readonly worldLayer: HTMLDivElement;
  private readonly lockReticleEl: HTMLDivElement;
  private readonly lockNameEl: HTMLDivElement;
  private readonly enemyBarsLayer: HTMLDivElement;
  private readonly enemyBarPool: EnemyBarPoolNode[] = [];
  private lastLockVisible = false;
  private lastLockName = '';

  // Top-Left: Vitals, Level Crest & Buffs
  private readonly crestWrapEl: HTMLDivElement;
  private readonly levelValueEl: HTMLDivElement;
  private readonly levelUpBadgeEl: HTMLDivElement;
  private readonly stanceTagEl: HTMLSpanElement;
  private readonly hpNumEl: HTMLSpanElement;
  private readonly hpTrailEl: HTMLDivElement;
  private readonly hpFillEl: HTMLDivElement;
  private readonly stamNumEl: HTMLSpanElement;
  private readonly stamFillEl: HTMLDivElement;
  private readonly xpNumEl: HTMLSpanElement;
  private readonly xpFillEl: HTMLDivElement;
  private readonly buffsRowEl: HTMLDivElement;
  private readonly buffNodes = new Map<string, BuffDomNode>();

  // Top-Center: Compass, Biome & Seals
  private readonly compassTrackEl: HTMLDivElement;
  private readonly cardinalNodes: CompassCardinalNode[] = [];
  private readonly compassMarkers = new Map<string, HTMLDivElement>();
  private readonly biomeNameEl: HTMLSpanElement;
  private readonly sealsCounterEl: HTMLSpanElement;

  // Top-Right: FPS, Pointer Lock Hint & Toasts
  private readonly fpsEl: HTMLDivElement;
  private readonly pointerHintEl: HTMLDivElement;
  private readonly toastStackEl: HTMLDivElement;

  // Bottom-Left: Weapons & Quick Consumables
  private readonly weaponSlot0: WeaponCardNodes;
  private readonly weaponSlot1: WeaponCardNodes;
  private readonly consumableSlots: ConsumableSlotNodes[] = [];

  // Bottom-Center: Boss Bar
  private readonly bossBarEl: HTMLDivElement;
  private readonly bossNameEl: HTMLDivElement;
  private readonly bossSubtitleEl: HTMLDivElement;
  private readonly bossStaggerEl: HTMLSpanElement;
  private readonly bossHpNumEl: HTMLSpanElement;
  private readonly bossTrailEl: HTMLDivElement;
  private readonly bossFillEl: HTMLDivElement;

  // Center: Interact Prompt & Region Banner
  private readonly interactEl: HTMLDivElement;
  private readonly interactKeyEl: HTMLDivElement;
  private readonly interactLabelEl: HTMLDivElement;
  private readonly interactSublabelEl: HTMLDivElement;
  private readonly regionBannerEl: HTMLDivElement;
  private readonly regionTitleEl: HTMLDivElement;
  private readonly regionSubtitleEl: HTMLDivElement;
  private regionBannerTimer: number | null = null;

  // Blocking Modals & Overlays
  private readonly loreModalEl: HTMLDivElement;
  private readonly pauseModalEl: HTMLDivElement;
  private readonly deathOverlayEl: HTMLDivElement;
  private readonly victoryOverlayEl: HTMLDivElement;

  private loreModalOpen = false;
  private pauseMenuOpen = false;
  private deathOverlayOpen = false;
  private victoryOverlayOpen = false;
  private loreKeyHandler: ((ev: KeyboardEvent) => void) | null = null;

  private visible = true;
  private pointerLocked = false;

  // Dirty-check caches for zero-thrash 60fps updates
  private lastLevel = -1;
  private lastSkillPoints = -1;
  private lastStance = '';
  private lastHpText = '';
  private lastHpPct = -1;
  private lastLowHp = false;
  private lastStamText = '';
  private lastStamPct = -1;
  private lastXpText = '';
  private lastXpPct = -1;
  private lastBiome: BiomeId | null = null;
  private lastSealsKey = '';
  private lastFps = -1;
  private lastInteractKey = '';
  private lastBossId = '';
  private lastBossHpText = '';
  private lastBossHpPct = -1;
  private lastBossStagger = false;

  constructor(root: HTMLElement) {
    this.root = root;

    this.hudRoot = createEl('div', 'hud-root');

    // --- World-Projected Layer ---
    this.worldLayer = createEl('div', 'hud-world-layer');
    this.enemyBarsLayer = createEl('div');
    this.worldLayer.appendChild(this.enemyBarsLayer);

    this.lockReticleEl = createEl('div', 'hud-lock-reticle hidden');
    this.lockReticleEl.appendChild(createEl('div', 'hud-lock-diamond-outer'));
    this.lockReticleEl.appendChild(createEl('div', 'hud-lock-diamond-inner'));
    this.lockReticleEl.appendChild(createEl('div', 'hud-lock-core'));
    this.lockNameEl = createEl('div', 'hud-lock-name');
    this.lockReticleEl.appendChild(this.lockNameEl);
    this.worldLayer.appendChild(this.lockReticleEl);
    this.hudRoot.appendChild(this.worldLayer);

    // --- Top-Left: Cursed Knight Crest, Vitals & Buffs ---
    const topLeft = createEl('div', 'hud-top-left');
    const vitalsFrame = createEl('div', 'hud-vitals-frame gothic-panel');

    this.crestWrapEl = createEl('div', 'hud-level-crest-wrap');
    const crest = createEl('div', 'hud-level-crest');
    crest.appendChild(createEl('div', 'hud-level-label', 'LVL'));
    this.levelValueEl = createEl('div', 'hud-level-value', '1');
    crest.appendChild(this.levelValueEl);
    this.crestWrapEl.appendChild(crest);

    this.levelUpBadgeEl = createEl('div', 'hud-levelup-badge hidden', '[I] LEVEL UP');
    this.crestWrapEl.appendChild(this.levelUpBadgeEl);
    vitalsFrame.appendChild(this.crestWrapEl);

    const barsCol = createEl('div', 'hud-bars-col');
    const titleRow = createEl('div', 'hud-knight-title-row');
    titleRow.appendChild(createEl('span', 'hud-knight-name', 'Ancient Cursed Knight'));
    this.stanceTagEl = createEl('span', 'hud-stance-tag');
    titleRow.appendChild(this.stanceTagEl);
    barsCol.appendChild(titleRow);

    // HP Bar
    const hpGroup = createEl('div', 'hud-bar-group');
    const hpMeta = createEl('div', 'hud-bar-meta');
    hpMeta.appendChild(createEl('span', 'hud-bar-label', 'Vitality'));
    this.hpNumEl = createEl('span', 'hud-bar-num', '110 / 110');
    hpMeta.appendChild(this.hpNumEl);
    const hpTrack = createEl('div', 'hud-bar-track');
    this.hpTrailEl = createEl('div', 'hud-bar-trail');
    this.hpFillEl = createEl('div', 'hud-bar-fill fill-hp');
    hpTrack.appendChild(this.hpTrailEl);
    hpTrack.appendChild(this.hpFillEl);
    hpGroup.appendChild(hpMeta);
    hpGroup.appendChild(hpTrack);
    barsCol.appendChild(hpGroup);

    // Stamina Bar
    const stamGroup = createEl('div', 'hud-bar-group');
    const stamMeta = createEl('div', 'hud-bar-meta');
    stamMeta.appendChild(createEl('span', 'hud-bar-label', 'Stamina'));
    this.stamNumEl = createEl('span', 'hud-bar-num', '95 / 95');
    stamMeta.appendChild(this.stamNumEl);
    const stamTrack = createEl('div', 'hud-bar-track track-stamina');
    this.stamFillEl = createEl('div', 'hud-bar-fill fill-stamina');
    stamTrack.appendChild(this.stamFillEl);
    stamGroup.appendChild(stamMeta);
    stamGroup.appendChild(stamTrack);
    barsCol.appendChild(stamGroup);

    // Soul XP Bar
    const xpGroup = createEl('div', 'hud-bar-group');
    const xpMeta = createEl('div', 'hud-bar-meta');
    xpMeta.appendChild(createEl('span', 'hud-bar-label', 'Soul XP'));
    this.xpNumEl = createEl('span', 'hud-bar-num', '0 / 100');
    xpMeta.appendChild(this.xpNumEl);
    const xpTrack = createEl('div', 'hud-bar-track track-xp');
    this.xpFillEl = createEl('div', 'hud-bar-fill fill-xp');
    xpTrack.appendChild(this.xpFillEl);
    xpGroup.appendChild(xpMeta);
    xpGroup.appendChild(xpTrack);
    barsCol.appendChild(xpGroup);

    vitalsFrame.appendChild(barsCol);
    topLeft.appendChild(vitalsFrame);

    this.buffsRowEl = createEl('div', 'hud-buffs-row');
    topLeft.appendChild(this.buffsRowEl);
    this.hudRoot.appendChild(topLeft);

    // --- Top-Center: Gothic Compass, Biome & Elder Seals ---
    const topCenter = createEl('div', 'hud-top-center');
    const compassShell = createEl('div', 'hud-compass-shell');
    compassShell.appendChild(createEl('div', 'hud-compass-needle'));
    this.compassTrackEl = createEl('div', 'hud-compass-track');

    for (const c of COMPASS_CARDINALS) {
      const cls = [
        'hud-compass-cardinal',
        c.primary ? 'is-primary' : '',
        c.north ? 'is-north' : '',
      ]
        .filter(Boolean)
        .join(' ');
      const el = createEl('div', cls, c.label);
      this.compassTrackEl.appendChild(el);
      this.cardinalNodes.push({ bearing: c.bearing, el });
    }
    compassShell.appendChild(this.compassTrackEl);
    topCenter.appendChild(compassShell);

    const biomeBar = createEl('div', 'hud-biome-bar');
    this.biomeNameEl = createEl('span', 'hud-biome-name', BIOMES.lantern_clearing.name);
    biomeBar.appendChild(this.biomeNameEl);
    biomeBar.appendChild(createEl('span', 'hud-biome-sep', '◆'));
    this.sealsCounterEl = createEl('span', 'hud-seals-counter', 'Seals Broken: 0 / 3');
    biomeBar.appendChild(this.sealsCounterEl);
    topCenter.appendChild(biomeBar);
    this.hudRoot.appendChild(topCenter);

    // --- Top-Right: FPS, Pointer Lock Hint & Toast Stack ---
    const topRight = createEl('div', 'hud-top-right');
    const metaPills = createEl('div', 'hud-meta-pills');
    this.fpsEl = createEl('div', 'hud-fps-pill hidden', '60 FPS');
    this.pointerHintEl = createEl('div', 'hud-pointer-hint hidden');
    this.pointerHintEl.appendChild(createEl('span', 'hud-pointer-dot'));
    this.pointerHintEl.appendChild(createEl('span', undefined, 'Click Viewport to Lock Mouse'));
    metaPills.appendChild(this.fpsEl);
    metaPills.appendChild(this.pointerHintEl);
    topRight.appendChild(metaPills);

    this.toastStackEl = createEl('div', 'hud-toast-stack');
    topRight.appendChild(this.toastStackEl);
    this.hudRoot.appendChild(topRight);

    // --- Bottom-Left: Equipped Weapons, Consumables & Control Legend ---
    const bottomLeft = createEl('div', 'hud-bottom-left');
    const loadoutRow = createEl('div', 'hud-loadout-row');
    const weaponsStack = createEl('div', 'hud-weapons-stack');
    this.weaponSlot0 = this.createWeaponCard();
    this.weaponSlot1 = this.createWeaponCard();
    weaponsStack.appendChild(this.weaponSlot0.card);
    weaponsStack.appendChild(this.weaponSlot1.card);
    loadoutRow.appendChild(weaponsStack);

    const consumablesRow = createEl('div', 'hud-consumables-row');
    for (const spec of QUICK_CONSUMABLE_SPECS) {
      const def = resolveConsumableDef(spec.preferredId, spec.effectType);
      const slotEl = createEl('div', 'hud-consumable-slot is-empty');
      slotEl.title = def
        ? `[${spec.keyLabel}] ${def.name} — ${def.effectSummary}`
        : `[${spec.keyLabel}] ${spec.fallbackName}`;
      slotEl.appendChild(createEl('span', 'hud-consumable-key', `[${spec.keyLabel}]`));
      const iconWrap = createEl('div', 'hud-consumable-icon');
      if (def) {
        iconWrap.innerHTML = getItemIconSvg(def.iconKey, def.accentColor);
      }
      slotEl.appendChild(iconWrap);
      const countEl = createEl('span', 'hud-consumable-count', '0');
      slotEl.appendChild(countEl);
      consumablesRow.appendChild(slotEl);
      this.consumableSlots.push({
        def,
        consumableId: def ? def.id : spec.preferredId,
        slotEl,
        countEl,
        lastCount: -1,
      });
    }
    bottomLeft.appendChild(loadoutRow);
    bottomLeft.appendChild(consumablesRow);

    const legend = createEl('div', 'hud-controls-legend');
    legend.innerHTML =
      '<kbd>LMB/RMB</kbd> Atk | <kbd>F</kbd> Parry | <kbd>Space</kbd> Dodge | <kbd>Q</kbd> Lock | <kbd>I</kbd> Bag | <kbd>M</kbd> Map | <kbd>V</kbd> View | <kbd>Esc</kbd> Pause';
    bottomLeft.appendChild(legend);
    this.hudRoot.appendChild(bottomLeft);

    // --- Bottom-Center: Boss Health Bar ---
    this.bossBarEl = createEl('div', 'hud-boss-bar gothic-panel hidden');
    const bossHeader = createEl('div', 'hud-boss-header');
    const bossTitles = createEl('div', 'hud-boss-titles');
    this.bossNameEl = createEl('div', 'hud-boss-name');
    this.bossSubtitleEl = createEl('div', 'hud-boss-subtitle');
    bossTitles.appendChild(this.bossNameEl);
    bossTitles.appendChild(this.bossSubtitleEl);
    bossHeader.appendChild(bossTitles);

    const bossRight = createEl('div', 'hud-boss-right');
    this.bossStaggerEl = createEl('span', 'hud-boss-stagger hidden', 'STAGGERED');
    this.bossHpNumEl = createEl('span', 'hud-boss-hp-num');
    bossRight.appendChild(this.bossStaggerEl);
    bossRight.appendChild(this.bossHpNumEl);
    bossHeader.appendChild(bossRight);
    this.bossBarEl.appendChild(bossHeader);

    const bossTrack = createEl('div', 'hud-boss-track');
    this.bossTrailEl = createEl('div', 'hud-boss-trail');
    this.bossFillEl = createEl('div', 'hud-boss-fill');
    bossTrack.appendChild(this.bossTrailEl);
    bossTrack.appendChild(this.bossFillEl);
    this.bossBarEl.appendChild(bossTrack);
    this.hudRoot.appendChild(this.bossBarEl);

    // --- Center: Contextual Interact Prompt ---
    this.interactEl = createEl('div', 'hud-interact-prompt gothic-panel-compact hidden');
    this.interactKeyEl = createEl('div', 'hud-interact-key', 'E');
    const interactCopy = createEl('div', 'hud-interact-copy');
    this.interactLabelEl = createEl('div', 'hud-interact-label');
    this.interactSublabelEl = createEl('div', 'hud-interact-sublabel hidden');
    interactCopy.appendChild(this.interactLabelEl);
    interactCopy.appendChild(this.interactSublabelEl);
    this.interactEl.appendChild(this.interactKeyEl);
    this.interactEl.appendChild(interactCopy);
    this.hudRoot.appendChild(this.interactEl);

    // --- Region Discovery Banner ---
    this.regionBannerEl = createEl('div', 'hud-region-banner hidden');
    this.regionBannerEl.appendChild(createEl('div', 'hud-region-rule'));
    this.regionTitleEl = createEl('div', 'hud-region-title');
    this.regionSubtitleEl = createEl('div', 'hud-region-subtitle');
    this.regionBannerEl.appendChild(this.regionTitleEl);
    this.regionBannerEl.appendChild(this.regionSubtitleEl);
    this.regionBannerEl.appendChild(createEl('div', 'hud-region-rule'));
    this.hudRoot.appendChild(this.regionBannerEl);

    // --- Modals & Overlays (mounted directly on root above HUD) ---
    this.loreModalEl = createEl('div', 'gothic-modal hud-lore-modal hidden');
    this.pauseModalEl = createEl('div', 'gothic-modal hud-pause-modal hidden');
    this.deathOverlayEl = createEl('div', 'hud-death-overlay hidden');
    this.victoryOverlayEl = createEl('div', 'hud-victory-overlay hidden');

    this.root.appendChild(this.hudRoot);
    this.root.appendChild(this.loreModalEl);
    this.root.appendChild(this.pauseModalEl);
    this.root.appendChild(this.deathOverlayEl);
    this.root.appendChild(this.victoryOverlayEl);

    this.refreshPointerHint();
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.hudRoot.classList.toggle('hud-hidden', !visible);
    this.refreshPointerHint();
  }

  public setPointerLockHint(locked: boolean): void {
    this.pointerLocked = locked;
    this.refreshPointerHint();
  }

  public isBlockingModalOpen(): boolean {
    return (
      this.pauseMenuOpen ||
      this.loreModalOpen ||
      this.deathOverlayOpen ||
      this.victoryOverlayOpen
    );
  }

  public update(data: HudUpdatePayload): void {
    if (!this.visible) return;

    this.updateVitals(data.player);
    this.updateBuffs(data.player.buffs);
    this.updateCompass(data.playerYaw, data.playerPos, data.shrines, data.elderSeals);
    this.updateBiomeAndSeals(data.biome, data.sealsBrokenCount, data.totalSealsCount);
    this.updateWeapons(data.player);
    this.updateConsumables(data.player);
    this.updateBossBar(data.activeBoss);
    this.updateInteractable(data.activeInteractable);
    this.updateLockOnReticle(data.lockedTargetScreen);
    this.updateEnemyBars(data.enemyBarsScreen);
    this.updateFps(data.fps);
  }

  public showRegionBanner(title: string, subtitle: string): void {
    if (this.regionBannerTimer !== null) {
      window.clearTimeout(this.regionBannerTimer);
      this.regionBannerTimer = null;
    }

    this.regionTitleEl.textContent = title;
    this.regionSubtitleEl.textContent = subtitle;
    this.regionSubtitleEl.classList.toggle('hidden', subtitle.trim().length === 0);

    this.regionBannerEl.classList.remove('hidden', 'is-showing');
    // Force reflow so rapid consecutive region entries cleanly restart the banner fade
    void this.regionBannerEl.offsetWidth;
    this.regionBannerEl.classList.add('is-showing');

    this.regionBannerTimer = window.setTimeout(() => {
      this.regionBannerEl.classList.remove('is-showing');
      this.regionBannerEl.classList.add('hidden');
      this.regionBannerTimer = null;
    }, 4300);
  }

  public showToast(text: string, rarityColor?: string, iconSvg?: string): void {
    while (this.toastStackEl.children.length >= MAX_VISIBLE_TOASTS) {
      this.toastStackEl.firstElementChild?.remove();
    }

    const toast = createEl('div', 'hud-toast');
    const accent = rarityColor ?? '#d4a957';
    toast.style.borderLeftColor = accent;

    if (iconSvg) {
      const iconBox = createEl('div', 'hud-toast-icon');
      iconBox.innerHTML = iconSvg;
      toast.appendChild(iconBox);
    }

    const textEl = createEl('div', 'hud-toast-text', text);
    if (rarityColor) {
      textEl.style.color = rarityColor;
    }
    toast.appendChild(textEl);

    this.toastStackEl.appendChild(toast);

    window.setTimeout(() => {
      toast.classList.add('toast-leaving');
      window.setTimeout(() => {
        toast.remove();
      }, 400);
    }, 3600);
  }

  public showLoreModal(title: string, inscription: string, onClose: () => void): void {
    this.clearLoreKeyHandler();
    this.loreModalEl.innerHTML = '';

    let closed = false;
    const finishClose = (): void => {
      if (closed) return;
      closed = true;
      this.clearLoreKeyHandler();
      this.loreModalOpen = false;
      this.loreModalEl.classList.add('hidden');
      this.loreModalEl.innerHTML = '';
      this.refreshPointerHint();
      onClose();
    };

    const card = createEl('div', 'gothic-panel hud-lore-card');
    card.addEventListener('click', (ev) => ev.stopPropagation());

    card.appendChild(createEl('div', 'hud-lore-kicker', 'Monolith Inscription'));
    card.appendChild(createEl('h2', 'hud-lore-title', title));
    card.appendChild(createEl('div', 'gothic-divider'));

    const body = createEl('div', 'hud-lore-body', inscription);
    card.appendChild(body);
    card.appendChild(createEl('div', 'gothic-divider'));

    const footer = createEl('div', 'hud-lore-footer');
    const closeBtn = createEl('button', 'gothic-btn gothic-btn-primary', 'Close Inscription');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', finishClose);
    footer.appendChild(closeBtn);
    card.appendChild(footer);

    this.loreModalEl.onclick = finishClose;
    this.loreModalEl.appendChild(card);
    this.loreModalEl.classList.remove('hidden');
    this.loreModalOpen = true;
    this.refreshPointerHint();

    this.loreKeyHandler = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' || ev.key === 'Enter' || ev.key === 'e' || ev.key === 'E') {
        ev.preventDefault();
        ev.stopPropagation();
        finishClose();
      }
    };
    window.addEventListener('keydown', this.loreKeyHandler, true);
  }

  public showDeathOverlay(onRespawn: () => void): void {
    this.hidePauseMenu();
    this.closeLoreSilently();

    this.deathOverlayEl.innerHTML = '';

    const banner = createEl('div', 'hud-death-banner');
    banner.appendChild(createEl('div', 'hud-death-title', 'THE CURSE RECLAIMS YOU'));
    banner.appendChild(
      createEl(
        'div',
        'hud-death-sub',
        'Your oath binds you to the night — rise again beside the Sanctuary flame.'
      )
    );
    this.deathOverlayEl.appendChild(banner);

    const respawnBtn = createEl('button', 'gothic-btn gothic-btn-danger', 'Respawn at Sanctuary');
    respawnBtn.type = 'button';
    respawnBtn.addEventListener('click', () => {
      this.deathOverlayOpen = false;
      this.deathOverlayEl.classList.add('hidden');
      this.deathOverlayEl.innerHTML = '';
      this.refreshPointerHint();
      onRespawn();
    });
    this.deathOverlayEl.appendChild(respawnBtn);

    this.deathOverlayEl.classList.remove('hidden');
    this.deathOverlayOpen = true;
    this.refreshPointerHint();
  }

  public showVictoryOverlay(
    stats: { level: number; enemiesSlain: number; parriesLanded: number; playTimeSec: number },
    onContinue: () => void
  ): void {
    this.hidePauseMenu();
    this.closeLoreSilently();
    this.deathOverlayOpen = false;
    this.deathOverlayEl.classList.add('hidden');

    this.victoryOverlayEl.innerHTML = '';

    const panel = createEl('div', 'gothic-panel hud-victory-panel');
    panel.appendChild(createEl('div', 'hud-victory-kicker', 'The Night of Ash Ends'));
    panel.appendChild(createEl('h1', 'hud-victory-title', 'THE ASHEN SOVEREIGN FALLS'));
    panel.appendChild(createEl('div', 'gothic-divider'));
    panel.appendChild(
      createEl(
        'p',
        'hud-victory-epitaph',
        'The black throne cools beneath pale starlight. Your ancient curse loosens, yet Eldermire’s shadowed wilds still await your vigil.'
      )
    );

    const statGrid = createEl('div', 'hud-victory-stats');
    const statItems: Array<[string, string]> = [
      ['Knight Level', String(stats.level)],
      ['Foes Vanquished', String(stats.enemiesSlain)],
      ['Parries Landed', String(stats.parriesLanded)],
      ['Time of Vigil', formatPlayTime(stats.playTimeSec)],
    ];

    for (const [label, value] of statItems) {
      const box = createEl('div', 'hud-victory-stat-box');
      box.appendChild(createEl('span', 'hud-victory-stat-label', label));
      box.appendChild(createEl('span', 'hud-victory-stat-val', value));
      statGrid.appendChild(box);
    }
    panel.appendChild(statGrid);

    const continueBtn = createEl(
      'button',
      'gothic-btn gothic-btn-primary',
      'Continue Exploring Eldermire'
    );
    continueBtn.type = 'button';
    continueBtn.addEventListener('click', () => {
      this.victoryOverlayOpen = false;
      this.victoryOverlayEl.classList.add('hidden');
      this.victoryOverlayEl.innerHTML = '';
      this.refreshPointerHint();
      onContinue();
    });
    panel.appendChild(continueBtn);

    this.victoryOverlayEl.appendChild(panel);
    this.victoryOverlayEl.classList.remove('hidden');
    this.victoryOverlayOpen = true;
    this.refreshPointerHint();
  }

  public showPauseMenu(settings: GameSettings, callbacks: PauseMenuCallbacks): void {
    const draft: GameSettings = { ...settings };
    this.pauseModalEl.innerHTML = '';

    const emitSettings = (): void => {
      callbacks.onSettingsChange({ ...draft });
    };

    const panel = createEl('div', 'gothic-panel hud-pause-panel');

    const header = createEl('div', 'gothic-header');
    const titleWrap = createEl('div');
    titleWrap.appendChild(createEl('div', 'gothic-title', 'Vigil Suspended'));
    titleWrap.appendChild(createEl('div', 'gothic-subtitle', 'Eldermire: Night of Ash'));
    header.appendChild(titleWrap);
    panel.appendChild(header);

    // --- Audio & Controls Section ---
    const controlsSection = createEl('div', 'hud-pause-section');
    controlsSection.appendChild(createEl('div', 'hud-pause-section-title', 'Audio & Camera'));

    // Master Volume Slider
    controlsSection.appendChild(
      this.createSliderRow(
        'Master Volume',
        0,
        100,
        1,
        Math.round(clamp(draft.masterVolume, 0, 1) * 100),
        (v) => `${v}%`,
        (v) => {
          draft.masterVolume = clamp(v / 100, 0, 1);
          emitSettings();
        }
      )
    );

    // Mouse Sensitivity Slider
    controlsSection.appendChild(
      this.createSliderRow(
        'Mouse Sensitivity',
        20,
        250,
        5,
        Math.round(clamp(draft.mouseSensitivity, 0.2, 2.5) * 100),
        (v) => `${(v / 100).toFixed(2)}x`,
        (v) => {
          draft.mouseSensitivity = clamp(v / 100, 0.2, 2.5);
          emitSettings();
        }
      )
    );

    // Invert Y Toggle
    controlsSection.appendChild(
      this.createToggleRow('Invert Camera Y', draft.invertY, (next) => {
        draft.invertY = next;
        emitSettings();
      })
    );

    panel.appendChild(controlsSection);
    panel.appendChild(createEl('div', 'gothic-divider'));

    // --- Action Buttons ---
    const actions = createEl('div', 'hud-pause-actions');

    const resumeBtn = createEl('button', 'gothic-btn gothic-btn-primary span-full', 'Resume Vigil');
    resumeBtn.type = 'button';
    resumeBtn.addEventListener('click', () => {
      this.hidePauseMenu();
      callbacks.onResume();
    });
    actions.appendChild(resumeBtn);

    const saveBtn = createEl('button', 'gothic-btn', 'Save Chronicle');
    saveBtn.type = 'button';
    saveBtn.addEventListener('click', () => {
      callbacks.onManualSave();
      saveBtn.textContent = 'Chronicle Saved';
      window.setTimeout(() => {
        if (saveBtn.isConnected) {
          saveBtn.textContent = 'Save Chronicle';
        }
      }, 1500);
    });
    actions.appendChild(saveBtn);

    const shrineBtn = createEl('button', 'gothic-btn', 'Return to Shrine');
    shrineBtn.type = 'button';
    shrineBtn.addEventListener('click', () => {
      this.hidePauseMenu();
      callbacks.onRespawnAtShrine();
    });
    actions.appendChild(shrineBtn);

    const titleBtn = createEl('button', 'gothic-btn gothic-btn-danger span-full', 'Return to Title');
    titleBtn.type = 'button';
    titleBtn.addEventListener('click', () => {
      this.hidePauseMenu();
      callbacks.onReturnToTitle();
    });
    actions.appendChild(titleBtn);

    panel.appendChild(actions);

    this.pauseModalEl.appendChild(panel);
    this.pauseModalEl.classList.remove('hidden');
    this.pauseMenuOpen = true;
    this.refreshPointerHint();
  }

  public hidePauseMenu(): void {
    if (!this.pauseMenuOpen) return;
    this.pauseMenuOpen = false;
    this.pauseModalEl.classList.add('hidden');
    this.pauseModalEl.innerHTML = '';
    this.refreshPointerHint();
  }

  // -------------------------------------------------------------------------
  // Private Update Helpers (Diffed / Zero-Thrash)
  // -------------------------------------------------------------------------

  private updateVitals(player: PlayerCombatState): void {
    if (player.level !== this.lastLevel) {
      this.lastLevel = player.level;
      this.levelValueEl.textContent = String(player.level);
    }

    if (player.skillPoints !== this.lastSkillPoints) {
      this.lastSkillPoints = player.skillPoints;
      const hasPts = player.skillPoints > 0;
      this.crestWrapEl.classList.toggle('has-skill-points', hasPts);
      this.levelUpBadgeEl.classList.toggle('hidden', !hasPts);
      this.crestWrapEl.title = hasPts
        ? `${player.skillPoints} Attribute Point${player.skillPoints > 1 ? 's' : ''} Available — Press [I]`
        : '';
    }

    let stance = '';
    let stanceClass = 'hud-stance-tag';
    if (player.isParryWindow) {
      stance = 'PARRY';
      stanceClass = 'hud-stance-tag stance-parry';
    } else if (player.isBlocking) {
      stance = 'GUARD';
      stanceClass = 'hud-stance-tag stance-block';
    } else if (player.firstPerson) {
      stance = '1ST VIEW';
    }
    if (stance !== this.lastStance) {
      this.lastStance = stance;
      this.stanceTagEl.textContent = stance;
      this.stanceTagEl.className = stanceClass;
    }

    // HP Bar + Trail
    const safeMaxHp = Math.max(1, player.maxHp);
    const safeHp = clamp(player.hp, 0, safeMaxHp);
    const hpPct = Math.round((safeHp / safeMaxHp) * 1000) / 10;
    const hpText = `${Math.ceil(safeHp)} / ${Math.ceil(safeMaxHp)}`;
    const isLowHp = safeHp > 0 && safeHp / safeMaxHp <= 0.28;

    if (hpText !== this.lastHpText) {
      this.lastHpText = hpText;
      this.hpNumEl.textContent = hpText;
    }
    if (hpPct !== this.lastHpPct) {
      const healed = this.lastHpPct >= 0 && hpPct > this.lastHpPct;
      this.lastHpPct = hpPct;
      const pctStr = `${hpPct}%`;
      this.hpFillEl.style.width = pctStr;
      if (healed) {
        this.hpTrailEl.style.transition = 'none';
        this.hpTrailEl.style.width = pctStr;
        void this.hpTrailEl.offsetWidth;
        this.hpTrailEl.style.transition = '';
      } else {
        this.hpTrailEl.style.width = pctStr;
      }
    }
    if (isLowHp !== this.lastLowHp) {
      this.lastLowHp = isLowHp;
      this.hpFillEl.classList.toggle('low-hp', isLowHp);
    }

    // Stamina Bar
    const safeMaxStam = Math.max(1, player.maxStamina);
    const safeStam = clamp(player.stamina, 0, safeMaxStam);
    const stamPct = Math.round((safeStam / safeMaxStam) * 1000) / 10;
    const stamText = `${Math.floor(safeStam)} / ${Math.floor(safeMaxStam)}`;
    if (stamText !== this.lastStamText) {
      this.lastStamText = stamText;
      this.stamNumEl.textContent = stamText;
    }
    if (stamPct !== this.lastStamPct) {
      this.lastStamPct = stamPct;
      this.stamFillEl.style.width = `${stamPct}%`;
    }

    // Soul XP Bar
    const safeXpMax = Math.max(1, player.xpToNext);
    const safeXp = clamp(player.xp, 0, safeXpMax);
    const xpPct = Math.round((safeXp / safeXpMax) * 1000) / 10;
    const xpText = `${Math.floor(player.xp)} / ${Math.floor(safeXpMax)}`;
    if (xpText !== this.lastXpText) {
      this.lastXpText = xpText;
      this.xpNumEl.textContent = xpText;
    }
    if (xpPct !== this.lastXpPct) {
      this.lastXpPct = xpPct;
      this.xpFillEl.style.width = `${xpPct}%`;
    }
  }

  private updateBuffs(buffs: ActiveBuff[]): void {
    const activeIds = new Set<string>();

    for (let i = 0; i < buffs.length; i++) {
      const buff = buffs[i];
      if (buff.remainingSec <= 0) continue;
      const key = `${buff.id}:${buff.type}`;
      activeIds.add(key);

      const secLeft = Math.max(1, Math.ceil(buff.remainingSec));
      let node = this.buffNodes.get(key);
      if (!node) {
        const chip = createEl('div', 'hud-buff-chip');
        const accentCss = hexNumberToCss(buff.color);
        chip.style.borderColor = accentCss;

        const dot = createEl('span', 'hud-buff-dot');
        dot.style.backgroundColor = accentCss;
        dot.style.boxShadow = `0 0 6px ${accentCss}`;
        chip.appendChild(dot);

        chip.appendChild(createEl('span', 'hud-buff-name', buff.name));
        const timerEl = createEl('span', 'hud-buff-timer', `${secLeft}s`);
        chip.appendChild(timerEl);

        this.buffsRowEl.appendChild(chip);
        node = { el: chip, timerEl, lastSec: secLeft };
        this.buffNodes.set(key, node);
      } else if (node.lastSec !== secLeft) {
        node.lastSec = secLeft;
        node.timerEl.textContent = `${secLeft}s`;
      }
    }

    for (const [key, node] of this.buffNodes.entries()) {
      if (!activeIds.has(key)) {
        node.el.remove();
        this.buffNodes.delete(key);
      }
    }
  }

  private updateCompass(
    playerYaw: number,
    playerPos: { x: number; z: number },
    shrines: ShrineInfo[],
    elderSeals: ElderSealInfo[]
  ): void {
    // In Three.js Y-up, yaw=0 faces North (-Z); clockwise compass heading = -playerYaw
    const heading = -playerYaw;

    for (let i = 0; i < this.cardinalNodes.length; i++) {
      const c = this.cardinalNodes[i];
      const delta = wrapAngle(c.bearing - heading);
      if (Math.abs(delta) > COMPASS_HALF_FOV) {
        c.el.style.display = 'none';
      } else {
        const pct = 50 + (delta / COMPASS_HALF_FOV) * 50;
        c.el.style.display = '';
        c.el.style.left = `${pct.toFixed(2)}%`;
      }
    }

    const seenMarkerIds = new Set<string>();

    // Elder Seals (always guide the Cursed Knight toward unbroken seals)
    for (let i = 0; i < elderSeals.length; i++) {
      const seal = elderSeals[i];
      const key = `seal:${seal.id}`;
      seenMarkerIds.add(key);

      let marker = this.compassMarkers.get(key);
      if (!marker) {
        marker = createEl('div', 'hud-compass-marker marker-seal', '✦');
        marker.title = seal.name;
        this.compassTrackEl.appendChild(marker);
        this.compassMarkers.set(key, marker);
      }

      marker.classList.toggle('is-broken', seal.broken);
      if (seal.broken) {
        marker.style.display = 'none';
        continue;
      }

      const dx = seal.x - playerPos.x;
      const dz = seal.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 5) {
        marker.style.display = 'none';
        continue;
      }

      const bearing = Math.atan2(dx, -dz);
      const delta = wrapAngle(bearing - heading);
      if (Math.abs(delta) > COMPASS_HALF_FOV) {
        marker.style.display = 'none';
      } else {
        const pct = 50 + (delta / COMPASS_HALF_FOV) * 50;
        marker.style.display = '';
        marker.style.left = `${pct.toFixed(2)}%`;
        marker.style.opacity = clamp(1.15 - dist / 420, 0.52, 1).toFixed(2);
      }
    }

    // Sanctuary Shrines (nearby within 190 world units, or kindled shrines within 260)
    for (let i = 0; i < shrines.length; i++) {
      const shrine = shrines[i];
      const key = `shrine:${shrine.id}`;
      seenMarkerIds.add(key);

      let marker = this.compassMarkers.get(key);
      if (!marker) {
        marker = createEl('div', 'hud-compass-marker marker-shrine', '❖');
        marker.title = shrine.name;
        this.compassTrackEl.appendChild(marker);
        this.compassMarkers.set(key, marker);
      }

      marker.classList.toggle('is-unlit', !shrine.kindled);

      const dx = shrine.x - playerPos.x;
      const dz = shrine.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      const maxRange = shrine.kindled ? 240 : 165;
      if (dist < 5 || dist > maxRange) {
        marker.style.display = 'none';
        continue;
      }

      const bearing = Math.atan2(dx, -dz);
      const delta = wrapAngle(bearing - heading);
      if (Math.abs(delta) > COMPASS_HALF_FOV) {
        marker.style.display = 'none';
      } else {
        const pct = 50 + (delta / COMPASS_HALF_FOV) * 50;
        marker.style.display = '';
        marker.style.left = `${pct.toFixed(2)}%`;
        marker.style.opacity = clamp(1.1 - dist / maxRange, 0.35, 1).toFixed(2);
      }
    }

    // Clean up any stale markers if arrays shrank
    for (const [key, marker] of this.compassMarkers.entries()) {
      if (!seenMarkerIds.has(key)) {
        marker.remove();
        this.compassMarkers.delete(key);
      }
    }
  }

  private updateBiomeAndSeals(biome: BiomeId, broken: number, total: number): void {
    if (biome !== this.lastBiome) {
      this.lastBiome = biome;
      const meta = BIOMES[biome];
      this.biomeNameEl.textContent = meta ? meta.name : biome;
    }

    const sealsKey = `${broken}/${total}`;
    if (sealsKey !== this.lastSealsKey) {
      this.lastSealsKey = sealsKey;
      this.sealsCounterEl.textContent = `Seals Broken: ${broken} / ${total}`;
      this.sealsCounterEl.classList.toggle('all-broken', total > 0 && broken >= total);
    }
  }

  private updateWeapons(player: PlayerCombatState): void {
    const primaryActive = player.activeSlot === 0 || player.secondaryWeapon === null;
    this.syncWeaponCard(this.weaponSlot0, player.primaryWeapon, primaryActive, 'PRIMARY');
    this.syncWeaponCard(this.weaponSlot1, player.secondaryWeapon, !primaryActive, 'SECONDARY');
  }

  private syncWeaponCard(
    nodes: WeaponCardNodes,
    weapon: WeaponDef | null,
    isActive: boolean,
    slotLabel: string
  ): void {
    if (nodes.lastActive !== isActive) {
      nodes.lastActive = isActive;
      nodes.card.classList.toggle('is-active', isActive);
      nodes.card.classList.toggle('is-secondary', !isActive);
      nodes.slotTagEl.textContent = isActive ? `◆ ${slotLabel}` : '[X] SWAP';
    }

    const key = weapon
      ? `${weapon.id}|${weapon.instanceId ?? ''}|${weapon.name}|${weapon.rarity}|${weapon.stats.damage}|${weapon.stats.element}|${weapon.accentColor}`
      : '__EMPTY__';

    if (key === nodes.lastKey) return;
    nodes.lastKey = key;

    for (const r of RARITY_CLASSES) {
      nodes.card.classList.remove(`rarity-${r}`);
    }

    if (!weapon) {
      nodes.iconEl.innerHTML = '';
      nodes.iconEl.style.borderColor = '';
      nodes.nameEl.textContent = 'Empty Slot';
      nodes.nameEl.style.color = '#6c6558';
      nodes.metaEl.textContent = 'Equip in [I] Bag';
      return;
    }

    nodes.card.classList.add(`rarity-${weapon.rarity}`);
    const rarityHex = RARITY_COLORS[weapon.rarity] ?? '#b8b2a6';
    nodes.iconEl.style.borderColor = rarityHex;
    nodes.iconEl.innerHTML = getWeaponIconSvg(weapon);
    nodes.nameEl.textContent = weapon.name;
    nodes.nameEl.style.color = rarityHex;

    const elem = formatElementTag(weapon.stats.element);
    nodes.metaEl.textContent = elem
      ? `DMG ${Math.round(weapon.stats.damage)} · ${elem}`
      : `DMG ${Math.round(weapon.stats.damage)} · ${weapon.weaponClass.toUpperCase()}`;
  }

  private updateConsumables(player: PlayerCombatState): void {
    for (let i = 0; i < this.consumableSlots.length; i++) {
      const slot = this.consumableSlots[i];
      let count = 0;
      for (let j = 0; j < player.consumables.length; j++) {
        if (player.consumables[j].id === slot.consumableId) {
          count = player.consumables[j].count;
          break;
        }
      }
      if (count !== slot.lastCount) {
        slot.lastCount = count;
        slot.countEl.textContent = String(count);
        slot.slotEl.classList.toggle('is-empty', count <= 0);
      }
    }
  }

  private updateBossBar(boss: EnemyHudInfo | null): void {
    if (!boss || boss.hp <= 0) {
      if (this.lastBossId !== '') {
        this.lastBossId = '';
        this.bossBarEl.classList.add('hidden');
      }
      return;
    }

    const switchedBoss = boss.id !== this.lastBossId;
    if (switchedBoss) {
      this.lastBossId = boss.id;
      this.bossNameEl.textContent = boss.name;
      this.bossSubtitleEl.textContent = boss.subtitle ?? '';
      this.bossSubtitleEl.classList.toggle('hidden', !boss.subtitle);
      this.bossBarEl.classList.remove('hidden');
    }

    const safeMax = Math.max(1, boss.maxHp);
    const safeHp = clamp(boss.hp, 0, safeMax);
    const hpPct = Math.round((safeHp / safeMax) * 1000) / 10;
    const hpText = `${Math.ceil(safeHp)} / ${Math.ceil(safeMax)}`;

    if (hpText !== this.lastBossHpText || switchedBoss) {
      this.lastBossHpText = hpText;
      this.bossHpNumEl.textContent = hpText;
    }

    if (hpPct !== this.lastBossHpPct || switchedBoss) {
      const snapTrail = switchedBoss || (this.lastBossHpPct >= 0 && hpPct > this.lastBossHpPct);
      this.lastBossHpPct = hpPct;
      const pctStr = `${hpPct}%`;
      this.bossFillEl.style.width = pctStr;
      if (snapTrail) {
        this.bossTrailEl.style.transition = 'none';
        this.bossTrailEl.style.width = pctStr;
        void this.bossTrailEl.offsetWidth;
        this.bossTrailEl.style.transition = '';
      } else {
        this.bossTrailEl.style.width = pctStr;
      }
    }

    if (boss.staggered !== this.lastBossStagger || switchedBoss) {
      this.lastBossStagger = boss.staggered;
      this.bossStaggerEl.classList.toggle('hidden', !boss.staggered);
    }
  }

  private updateInteractable(point: InteractablePoint | null): void {
    if (!point) {
      if (this.lastInteractKey !== '') {
        this.lastInteractKey = '';
        this.interactEl.classList.add('hidden');
      }
      return;
    }

    const key = `${point.id}|${point.label}|${point.sublabel ?? ''}|${point.rarity ?? ''}|${point.type}`;
    if (key === this.lastInteractKey) return;
    this.lastInteractKey = key;

    const accent = resolveInteractAccent(point);
    this.interactEl.style.borderColor = accent;
    this.interactKeyEl.style.borderColor = accent;
    this.interactLabelEl.textContent = point.label;
    this.interactLabelEl.style.color = point.rarity ? accent : '';

    if (point.sublabel) {
      this.interactSublabelEl.textContent = point.sublabel;
      this.interactSublabelEl.classList.remove('hidden');
    } else {
      this.interactSublabelEl.classList.add('hidden');
    }
    this.interactEl.classList.remove('hidden');
  }

  private updateLockOnReticle(
    target: { x: number; y: number; name: string } | null
  ): void {
    if (!target) {
      if (this.lastLockVisible) {
        this.lastLockVisible = false;
        this.lockReticleEl.classList.add('hidden');
      }
      return;
    }

    if (!this.lastLockVisible) {
      this.lastLockVisible = true;
      this.lockReticleEl.classList.remove('hidden');
    }

    this.lockReticleEl.style.transform = `translate3d(${target.x.toFixed(1)}px, ${target.y.toFixed(1)}px, 0)`;

    if (target.name !== this.lastLockName) {
      this.lastLockName = target.name;
      this.lockNameEl.textContent = target.name;
    }
  }

  private updateEnemyBars(
    bars: Array<{ x: number; y: number; hp: number; maxHp: number; name: string; staggered: boolean }>
  ): void {
    const count = bars.length;

    while (this.enemyBarPool.length < count) {
      const root = createEl('div', 'hud-enemy-bar hidden');
      const nameEl = createEl('div', 'hud-enemy-bar-name');
      const track = createEl('div', 'hud-enemy-bar-track');
      const fillEl = createEl('div', 'hud-enemy-bar-fill');
      track.appendChild(fillEl);
      root.appendChild(nameEl);
      root.appendChild(track);
      this.enemyBarsLayer.appendChild(root);

      this.enemyBarPool.push({
        root,
        nameEl,
        fillEl,
        visible: false,
        lastName: '',
        lastPct: -1,
        lastStaggered: false,
      });
    }

    for (let i = 0; i < count; i++) {
      const item = bars[i];
      const node = this.enemyBarPool[i];

      if (!node.visible) {
        node.visible = true;
        node.root.classList.remove('hidden');
      }

      node.root.style.transform = `translate3d(${item.x.toFixed(1)}px, ${item.y.toFixed(1)}px, 0)`;

      const pct = Math.round(clamp(item.hp / Math.max(1, item.maxHp), 0, 1) * 1000) / 10;
      if (pct !== node.lastPct) {
        node.lastPct = pct;
        node.fillEl.style.width = `${pct}%`;
      }

      if (item.name !== node.lastName) {
        node.lastName = item.name;
        node.nameEl.textContent = item.name;
      }

      if (item.staggered !== node.lastStaggered) {
        node.lastStaggered = item.staggered;
        node.root.classList.toggle('is-staggered', item.staggered);
      }
    }

    for (let i = count; i < this.enemyBarPool.length; i++) {
      const node = this.enemyBarPool[i];
      if (node.visible) {
        node.visible = false;
        node.root.classList.add('hidden');
      }
    }
  }

  private updateFps(fps?: number): void {
    if (fps === undefined || !Number.isFinite(fps)) {
      if (this.lastFps !== -1) {
        this.lastFps = -1;
        this.fpsEl.classList.add('hidden');
      }
      return;
    }

    const rounded = Math.max(0, Math.round(fps));
    if (rounded !== this.lastFps) {
      if (this.lastFps === -1) {
        this.fpsEl.classList.remove('hidden');
      }
      this.lastFps = rounded;
      this.fpsEl.textContent = `${rounded} FPS`;
    }
  }

  // -------------------------------------------------------------------------
  // Private UI Construction & State Helpers
  // -------------------------------------------------------------------------

  private createWeaponCard(): WeaponCardNodes {
    const card = createEl('div', 'hud-weapon-card');
    const iconEl = createEl('div', 'hud-weapon-icon');
    const info = createEl('div', 'hud-weapon-info');
    const slotTagEl = createEl('div', 'hud-weapon-slot-tag');
    const nameEl = createEl('div', 'hud-weapon-name');
    const metaEl = createEl('div', 'hud-weapon-meta');

    info.appendChild(slotTagEl);
    info.appendChild(nameEl);
    info.appendChild(metaEl);
    card.appendChild(iconEl);
    card.appendChild(info);

    return {
      card,
      iconEl,
      slotTagEl,
      nameEl,
      metaEl,
      lastKey: '',
      lastActive: null,
    };
  }

  private createToggleRow(
    label: string,
    initialValue: boolean,
    onChange: (next: boolean) => void
  ): HTMLDivElement {
    let state = initialValue;
    const row = createEl('div', 'hud-setting-row');
    row.appendChild(createEl('span', 'hud-setting-label', label));

    const btn = createEl('button', `hud-toggle-btn${state ? ' is-on' : ''}`, state ? 'ON' : 'OFF');
    btn.type = 'button';
    btn.addEventListener('click', () => {
      state = !state;
      btn.textContent = state ? 'ON' : 'OFF';
      btn.classList.toggle('is-on', state);
      onChange(state);
    });

    row.appendChild(btn);
    return row;
  }

  private createSliderRow(
    label: string,
    min: number,
    max: number,
    step: number,
    initialValue: number,
    formatValue: (v: number) => string,
    onChange: (v: number) => void
  ): HTMLDivElement {
    const row = createEl('div', 'hud-setting-row');
    row.appendChild(createEl('span', 'hud-setting-label', label));

    const wrap = createEl('div', 'hud-slider-wrap');
    const input = createEl('input', 'gothic-slider');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(initialValue);

    const valLabel = createEl('span', 'hud-slider-val', formatValue(initialValue));
    input.addEventListener('input', () => {
      const numeric = Number(input.value);
      valLabel.textContent = formatValue(numeric);
      onChange(numeric);
    });

    wrap.appendChild(input);
    wrap.appendChild(valLabel);
    row.appendChild(wrap);
    return row;
  }

  private refreshPointerHint(): void {
    const show = this.visible && !this.pointerLocked && !this.isBlockingModalOpen();
    this.pointerHintEl.classList.toggle('hidden', !show);
  }

  private clearLoreKeyHandler(): void {
    if (this.loreKeyHandler) {
      window.removeEventListener('keydown', this.loreKeyHandler, true);
      this.loreKeyHandler = null;
    }
  }

  private closeLoreSilently(): void {
    if (!this.loreModalOpen) return;
    this.clearLoreKeyHandler();
    this.loreModalOpen = false;
    this.loreModalEl.classList.add('hidden');
    this.loreModalEl.innerHTML = '';
  }
}
