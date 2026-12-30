import { BIOMES } from '../../game/config';
import { getItemIconSvg } from '../../game/items';
import {
  COMPASS_CARDINALS,
  QUICK_CONSUMABLE_SPECS,
  createEl,
  resolveConsumableDef,
  type CompassCardinalNode,
  type ConsumableSlotNodes,
  type HudDomRefs,
  type WeaponCardNodes,
} from './types';

const HUD_ENHANCEMENT_STYLE_ID = 'eldermire-hud-enhancements';

const CONTROLS_LEGEND_HTML =
  '<kbd>WASD</kbd> Move · <kbd>Space</kbd> Roll · <kbd>R</kbd> Jump · <kbd>LMB/RMB</kbd> Attack · <kbd>F</kbd> Parry · <kbd>G</kbd> Rite · <kbd>Z</kbd> Cycle · <kbd>E</kbd> Use · <kbd>B</kbd> Bestiary · <kbd>I</kbd> Inv · <kbd>M</kbd> Map · <kbd>P</kbd> Pause';

function injectHudEnhancementStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(HUD_ENHANCEMENT_STYLE_ID)) {
    return;
  }

  const style = document.createElement('style');
  style.id = HUD_ENHANCEMENT_STYLE_ID;
  style.textContent = `
    .hud-boon-ready-pill {
      display: inline-flex;
      align-items: center;
      align-self: flex-start;
      gap: 7px;
      padding: 4px 11px;
      font-family: var(--font-mono, 'Courier New', monospace);
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.09em;
      text-transform: uppercase;
      color: #ffe6a8;
      background: linear-gradient(90deg, rgba(64, 42, 18, 0.92), rgba(22, 16, 14, 0.9));
      border: 1px solid rgba(242, 207, 132, 0.78);
      box-shadow:
        inset 0 0 10px rgba(255, 198, 92, 0.16),
        0 0 14px rgba(212, 169, 87, 0.34),
        0 2px 10px rgba(0, 0, 0, 0.8);
      text-shadow: 0 1px 3px #000;
      animation: hudBoonReadyPulse 2s ease-in-out infinite;
    }

    .hud-boon-ready-sigil {
      color: #ffd06b;
      font-size: 11px;
      line-height: 1;
      text-shadow: 0 0 8px rgba(255, 208, 107, 0.85);
    }

    .hud-boon-ready-key {
      padding: 1px 5px;
      font-size: 10px;
      color: #161006;
      background: linear-gradient(180deg, #ffe29a, #d4a957);
      border: 1px solid #fff0c2;
      text-shadow: none;
    }

    .hud-controls-legend {
      max-width: min(760px, calc(100vw - 36px));
      white-space: normal;
      line-height: 1.45;
    }

    @keyframes hudBoonReadyPulse {
      0%, 100% {
        border-color: rgba(212, 169, 87, 0.62);
        box-shadow:
          inset 0 0 8px rgba(255, 198, 92, 0.12),
          0 0 10px rgba(212, 169, 87, 0.24),
          0 2px 10px rgba(0, 0, 0, 0.8);
      }
      50% {
        border-color: rgba(255, 224, 148, 0.96);
        box-shadow:
          inset 0 0 14px rgba(255, 210, 112, 0.28),
          0 0 18px rgba(242, 207, 132, 0.56),
          0 2px 10px rgba(0, 0, 0, 0.85);
      }
    }
  `;
  document.head.appendChild(style);
}

function createWeaponCard(): WeaponCardNodes {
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

export function buildHudDom(root: HTMLElement): HudDomRefs {
  injectHudEnhancementStyles();

  const hudRoot = createEl('div', 'hud-root');

  // --- World-Projected Layer ---
  const worldLayer = createEl('div', 'hud-world-layer');
  const enemyBarsLayer = createEl('div');
  worldLayer.appendChild(enemyBarsLayer);

  const lockReticleEl = createEl('div', 'hud-lock-reticle hidden');
  lockReticleEl.appendChild(createEl('div', 'hud-lock-diamond-outer'));
  lockReticleEl.appendChild(createEl('div', 'hud-lock-diamond-inner'));
  lockReticleEl.appendChild(createEl('div', 'hud-lock-core'));
  const lockNameEl = createEl('div', 'hud-lock-name');
  lockNameEl.style.display = 'none';
  lockReticleEl.appendChild(lockNameEl);
  worldLayer.appendChild(lockReticleEl);
  hudRoot.appendChild(worldLayer);

  // --- Top-Left: Cursed Knight Crest, Vitals, Boon Indicator & Buffs ---
  const topLeft = createEl('div', 'hud-top-left');
  const vitalsFrame = createEl('div', 'hud-vitals-frame gothic-panel');

  const crestWrapEl = createEl('div', 'hud-level-crest-wrap');
  const crest = createEl('div', 'hud-level-crest');
  crest.appendChild(createEl('div', 'hud-level-label', 'LVL'));
  const levelValueEl = createEl('div', 'hud-level-value', '1');
  crest.appendChild(levelValueEl);
  crestWrapEl.appendChild(crest);

  const levelUpBadgeEl = createEl('div', 'hud-levelup-badge hidden', '[I] LEVEL UP');
  crestWrapEl.appendChild(levelUpBadgeEl);
  vitalsFrame.appendChild(crestWrapEl);

  const barsCol = createEl('div', 'hud-bars-col');
  const titleRow = createEl('div', 'hud-knight-title-row');
  titleRow.appendChild(createEl('span', 'hud-knight-name', 'Ancient Cursed Knight'));
  const stanceTagEl = createEl('span', 'hud-stance-tag');
  titleRow.appendChild(stanceTagEl);
  barsCol.appendChild(titleRow);

  // HP Bar
  const hpGroup = createEl('div', 'hud-bar-group');
  const hpMeta = createEl('div', 'hud-bar-meta');
  hpMeta.appendChild(createEl('span', 'hud-bar-label', 'Vitality'));
  const hpNumEl = createEl('span', 'hud-bar-num', '110 / 110');
  hpMeta.appendChild(hpNumEl);
  const hpTrack = createEl('div', 'hud-bar-track');
  const hpTrailEl = createEl('div', 'hud-bar-trail');
  const hpFillEl = createEl('div', 'hud-bar-fill fill-hp');
  hpTrack.appendChild(hpTrailEl);
  hpTrack.appendChild(hpFillEl);
  hpGroup.appendChild(hpMeta);
  hpGroup.appendChild(hpTrack);
  barsCol.appendChild(hpGroup);

  // Stamina Bar
  const stamGroup = createEl('div', 'hud-bar-group');
  const stamMeta = createEl('div', 'hud-bar-meta');
  stamMeta.appendChild(createEl('span', 'hud-bar-label', 'Stamina'));
  const stamNumEl = createEl('span', 'hud-bar-num', '95 / 95');
  stamMeta.appendChild(stamNumEl);
  const stamTrack = createEl('div', 'hud-bar-track track-stamina');
  const stamFillEl = createEl('div', 'hud-bar-fill fill-stamina');
  stamTrack.appendChild(stamFillEl);
  stamGroup.appendChild(stamMeta);
  stamGroup.appendChild(stamTrack);
  barsCol.appendChild(stamGroup);

  // Soul XP Bar
  const xpGroup = createEl('div', 'hud-bar-group');
  const xpMeta = createEl('div', 'hud-bar-meta');
  xpMeta.appendChild(createEl('span', 'hud-bar-label', 'Soul XP'));
  const xpNumEl = createEl('span', 'hud-bar-num', '0 / 100');
  xpMeta.appendChild(xpNumEl);
  const xpTrack = createEl('div', 'hud-bar-track track-xp');
  const xpFillEl = createEl('div', 'hud-bar-fill fill-xp');
  xpTrack.appendChild(xpFillEl);
  xpGroup.appendChild(xpMeta);
  xpGroup.appendChild(xpTrack);
  barsCol.appendChild(xpGroup);

  vitalsFrame.appendChild(barsCol);
  topLeft.appendChild(vitalsFrame);

  // Deferred Level-Up Boon Ready [K] Indicator
  const boonReadyEl = createEl('div', 'hud-boon-ready-pill hidden');
  boonReadyEl.appendChild(createEl('span', 'hud-boon-ready-sigil', '✦'));
  const boonReadyTextEl = createEl('span', undefined, 'Level-Up Boon Ready');
  boonReadyEl.appendChild(boonReadyTextEl);
  boonReadyEl.appendChild(createEl('span', 'hud-boon-ready-key', 'K'));
  topLeft.appendChild(boonReadyEl);

  const buffsRowEl = createEl('div', 'hud-buffs-row');
  topLeft.appendChild(buffsRowEl);
  hudRoot.appendChild(topLeft);

  // --- Top-Center: Gothic Compass, Biome & Elder Seals ---
  const topCenter = createEl('div', 'hud-top-center');
  const compassShell = createEl('div', 'hud-compass-shell');
  compassShell.appendChild(createEl('div', 'hud-compass-needle'));
  const compassTrackEl = createEl('div', 'hud-compass-track');
  const cardinalNodes: CompassCardinalNode[] = [];

  for (const c of COMPASS_CARDINALS) {
    const cls = [
      'hud-compass-cardinal',
      c.primary ? 'is-primary' : '',
      c.north ? 'is-north' : '',
    ]
      .filter(Boolean)
      .join(' ');
    const el = createEl('div', cls, c.label);
    compassTrackEl.appendChild(el);
    cardinalNodes.push({ bearing: c.bearing, el });
  }
  compassShell.appendChild(compassTrackEl);
  topCenter.appendChild(compassShell);

  const biomeBar = createEl('div', 'hud-biome-bar');
  const biomeNameEl = createEl('span', 'hud-biome-name', BIOMES.lantern_clearing.name);
  biomeBar.appendChild(biomeNameEl);
  biomeBar.appendChild(createEl('span', 'hud-biome-sep', '◆'));
  const sealsCounterEl = createEl('span', 'hud-seals-counter', 'Seals Broken: 0 / 3');
  biomeBar.appendChild(sealsCounterEl);
  topCenter.appendChild(biomeBar);
  hudRoot.appendChild(topCenter);

  // --- Top-Right: FPS, Pointer Lock Hint & Toast Stack ---
  const topRight = createEl('div', 'hud-top-right');
  const metaPills = createEl('div', 'hud-meta-pills');
  const fpsEl = createEl('div', 'hud-fps-pill hidden', '60 FPS');
  const pointerHintEl = createEl('div', 'hud-pointer-hint hidden');
  pointerHintEl.appendChild(createEl('span', 'hud-pointer-dot'));
  pointerHintEl.appendChild(createEl('span', undefined, 'Click Viewport to Lock Mouse'));
  metaPills.appendChild(fpsEl);
  metaPills.appendChild(pointerHintEl);
  topRight.appendChild(metaPills);

  const toastStackEl = createEl('div', 'hud-toast-stack');
  topRight.appendChild(toastStackEl);
  hudRoot.appendChild(topRight);

  // --- Bottom-Left: Equipped Weapons, Consumables & Control Legend ---
  const bottomLeft = createEl('div', 'hud-bottom-left');
  const loadoutRow = createEl('div', 'hud-loadout-row');
  const weaponsStack = createEl('div', 'hud-weapons-stack');
  const weaponSlot0 = createWeaponCard();
  const weaponSlot1 = createWeaponCard();
  weaponsStack.appendChild(weaponSlot0.card);
  weaponsStack.appendChild(weaponSlot1.card);
  loadoutRow.appendChild(weaponsStack);

  const consumablesRow = createEl('div', 'hud-consumables-row');
  const consumableSlots: ConsumableSlotNodes[] = [];
  for (const spec of QUICK_CONSUMABLE_SPECS) {
    const def = resolveConsumableDef(spec.preferredId, spec.effectType);
    const dynamic = Boolean(spec.dynamic);
    const slotEl = createEl(
      'div',
      dynamic ? 'hud-consumable-slot is-empty hidden' : 'hud-consumable-slot is-empty'
    );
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
    consumableSlots.push({
      def,
      consumableId: def ? def.id : spec.preferredId,
      dynamic,
      slotEl,
      countEl,
      lastCount: -1,
    });
  }
  bottomLeft.appendChild(loadoutRow);
  bottomLeft.appendChild(consumablesRow);

  const controlsLegendEl = createEl('div', 'hud-controls-legend');
  controlsLegendEl.innerHTML = CONTROLS_LEGEND_HTML;
  bottomLeft.appendChild(controlsLegendEl);
  hudRoot.appendChild(bottomLeft);

  // --- Bottom-Center: Boss Health Bar ---
  const bossBarEl = createEl('div', 'hud-boss-bar gothic-panel hidden');
  const bossHeader = createEl('div', 'hud-boss-header');
  const bossTitles = createEl('div', 'hud-boss-titles');
  const bossNameEl = createEl('div', 'hud-boss-name');
  const bossSubtitleEl = createEl('div', 'hud-boss-subtitle');
  bossTitles.appendChild(bossNameEl);
  bossTitles.appendChild(bossSubtitleEl);
  bossHeader.appendChild(bossTitles);

  const bossRight = createEl('div', 'hud-boss-right');
  const bossStaggerEl = createEl('span', 'hud-boss-stagger hidden', 'STAGGERED');
  const bossHpNumEl = createEl('span', 'hud-boss-hp-num');
  bossRight.appendChild(bossStaggerEl);
  bossRight.appendChild(bossHpNumEl);
  bossHeader.appendChild(bossRight);
  bossBarEl.appendChild(bossHeader);

  const bossTrack = createEl('div', 'hud-boss-track');
  const bossTrailEl = createEl('div', 'hud-boss-trail');
  const bossFillEl = createEl('div', 'hud-boss-fill');
  bossTrack.appendChild(bossTrailEl);
  bossTrack.appendChild(bossFillEl);
  bossBarEl.appendChild(bossTrack);
  hudRoot.appendChild(bossBarEl);

  // --- Center: Contextual Interact Prompt ---
  const interactEl = createEl('div', 'hud-interact-prompt gothic-panel-compact hidden');
  const interactKeyEl = createEl('div', 'hud-interact-key', 'E');
  const interactCopy = createEl('div', 'hud-interact-copy');
  const interactLabelEl = createEl('div', 'hud-interact-label');
  const interactSublabelEl = createEl('div', 'hud-interact-sublabel hidden');
  interactCopy.appendChild(interactLabelEl);
  interactCopy.appendChild(interactSublabelEl);
  interactEl.appendChild(interactKeyEl);
  interactEl.appendChild(interactCopy);
  hudRoot.appendChild(interactEl);

  // --- Region Discovery Banner ---
  const regionBannerEl = createEl('div', 'hud-region-banner hidden');
  regionBannerEl.appendChild(createEl('div', 'hud-region-rule'));
  const regionTitleEl = createEl('div', 'hud-region-title');
  const regionSubtitleEl = createEl('div', 'hud-region-subtitle');
  regionBannerEl.appendChild(regionTitleEl);
  regionBannerEl.appendChild(regionSubtitleEl);
  regionBannerEl.appendChild(createEl('div', 'hud-region-rule'));
  hudRoot.appendChild(regionBannerEl);

  // --- Modals & Overlays (mounted directly on root above HUD) ---
  const loreModalEl = createEl('div', 'gothic-modal hud-lore-modal hidden');
  const pauseModalEl = createEl('div', 'gothic-modal hud-pause-modal hidden');
  const deathOverlayEl = createEl('div', 'hud-death-overlay hidden');
  const victoryOverlayEl = createEl('div', 'hud-victory-overlay hidden');

  root.appendChild(hudRoot);
  root.appendChild(loreModalEl);
  root.appendChild(pauseModalEl);
  root.appendChild(deathOverlayEl);
  root.appendChild(victoryOverlayEl);

  return {
    hudRoot,
    worldLayer,
    lockReticleEl,
    lockNameEl,
    enemyBarsLayer,
    crestWrapEl,
    levelValueEl,
    levelUpBadgeEl,
    stanceTagEl,
    hpNumEl,
    hpTrailEl,
    hpFillEl,
    stamNumEl,
    stamFillEl,
    xpNumEl,
    xpFillEl,
    boonReadyEl,
    boonReadyTextEl,
    buffsRowEl,
    compassTrackEl,
    cardinalNodes,
    biomeNameEl,
    sealsCounterEl,
    fpsEl,
    pointerHintEl,
    toastStackEl,
    weaponSlot0,
    weaponSlot1,
    consumableSlots,
    controlsLegendEl,
    bossBarEl,
    bossNameEl,
    bossSubtitleEl,
    bossStaggerEl,
    bossHpNumEl,
    bossTrailEl,
    bossFillEl,
    interactEl,
    interactKeyEl,
    interactLabelEl,
    interactSublabelEl,
    regionBannerEl,
    regionTitleEl,
    regionSubtitleEl,
    loreModalEl,
    pauseModalEl,
    deathOverlayEl,
    victoryOverlayEl,
  };
}
