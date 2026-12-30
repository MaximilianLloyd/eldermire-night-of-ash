import type { ConsumableStack, PlayerCombatState, RelicDef, WeaponDef } from '../../game/types';
import { ELEMENT_META, WEAPON_CLASS_LABELS } from './constants';
import {
  escapeHtml,
  getRarityColor,
  getRelicEquippedSlot,
  getRelicKey,
  getUnequippedCommonSummary,
  getWeaponEquippedSlot,
  getWeaponKey,
  hexNumberToCss,
  lookupConsumable,
  renderWeaponNameHtml,
  sameTarget,
  sortConsumables,
  sortRelics,
  sortWeapons,
} from './formatters';
import { renderInspectPanelInner, type InspectRenderContext } from './renderInspect';
import { renderItemSvgSafe, renderWeaponSvgSafe } from './svgIcons';
import type {
  InspectTarget,
  InventoryFilter,
  InventoryRenderState,
  InventorySortMode,
  PendingSalvageConfirm,
} from './types';

export interface EquipmentRenderContext {
  state: InventoryRenderState;
  activeFilter: InventoryFilter;
  sortMode: InventorySortMode;
  selectedTarget: InspectTarget | null;
  hoveredTarget: InspectTarget | null;
  pendingSalvageConfirm: PendingSalvageConfirm | null;
}

function renderFilterButton(
  activeFilter: InventoryFilter,
  filter: InventoryFilter,
  label: string
): string {
  const active = activeFilter === filter ? 'is-active' : '';
  return `
    <button
      type="button"
      class="em-inv-filter-btn ${active}"
      data-action="filter"
      data-filter="${filter}"
    >${escapeHtml(label)}</button>
  `;
}

function getSortLabel(sortMode: InventorySortMode): string {
  if (sortMode === 'rarity') return '⇅ Sort: Rarity ↓';
  if (sortMode === 'power') return '⇅ Sort: Power ↓';
  return '⇅ Sort: Default';
}

function renderEquippedWeaponSlot(
  weapon: WeaponDef | null,
  slot: 0 | 1,
  isDrawn: boolean,
  selectedTarget: InspectTarget | null
): string {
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
  const selected = sameTarget(selectedTarget, { kind: 'weapon', key }) ? 'is-selected' : '';
  const classMeta = WEAPON_CLASS_LABELS[weapon.weaponClass];
  const elMeta = ELEMENT_META[weapon.stats.element];
  const totalDmg = weapon.stats.damage + (weapon.stats.elementDamage ?? 0);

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
        <div class="em-inv-slot-name">${renderWeaponNameHtml(weapon)}</div>
        <div class="em-inv-slot-sub">
          ${escapeHtml(classMeta.label)} · DMG ${totalDmg}${
            weapon.stats.element !== 'none'
              ? ` · <span style="color:${escapeHtml(elMeta.color)}">${escapeHtml(elMeta.label)}</span>`
              : ''
          }
        </div>
      </div>
    </div>
  `;
}

function renderEquippedRelicSlot(
  relic: RelicDef | null,
  slot: 0 | 1,
  selectedTarget: InspectTarget | null
): string {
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
  const selected = sameTarget(selectedTarget, { kind: 'relic', key }) ? 'is-selected' : '';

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

function renderInventoryGrid(
  player: PlayerCombatState,
  validConsumables: ConsumableStack[],
  activeFilter: InventoryFilter,
  sortMode: InventorySortMode,
  selectedTarget: InspectTarget | null
): string {
  const tiles: string[] = [];

  if (activeFilter === 'all' || activeFilter === 'weapons') {
    const orderedWeapons = sortWeapons(player.weaponsInventory, sortMode, player);
    for (const weapon of orderedWeapons) {
      const key = getWeaponKey(weapon);
      const rarityColor = getRarityColor(weapon.rarity);
      const eqSlot = getWeaponEquippedSlot(player, weapon);
      const selected = sameTarget(selectedTarget, { kind: 'weapon', key }) ? 'is-selected' : '';
      const classShort = WEAPON_CLASS_LABELS[weapon.weaponClass].short;
      const elMeta = ELEMENT_META[weapon.stats.element];
      const totalDmg = weapon.stats.damage + (weapon.stats.elementDamage ?? 0);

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
                ? `<span class="em-inv-tile-el" style="color:${escapeHtml(elMeta.color)}" title="${escapeHtml(elMeta.label)} (${totalDmg} DMG)">${elMeta.glyph}</span>`
                : `<span class="em-inv-tile-tag">${totalDmg}</span>`
            }
          </div>
          <div class="em-inv-tile-icon">${renderWeaponSvgSafe(weapon)}</div>
          <div class="em-inv-tile-name">${renderWeaponNameHtml(weapon)}</div>
        </div>
      `);
    }
  }

  if (activeFilter === 'all' || activeFilter === 'relics') {
    const orderedRelics = sortRelics(player.relicsInventory, sortMode);
    for (const relic of orderedRelics) {
      const key = getRelicKey(relic);
      const rarityColor = getRarityColor(relic.rarity);
      const eqSlot = getRelicEquippedSlot(player, relic);
      const selected = sameTarget(selectedTarget, { kind: 'relic', key }) ? 'is-selected' : '';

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

  if (activeFilter === 'all' || activeFilter === 'consumables') {
    const orderedConsumables = sortConsumables(validConsumables, sortMode);
    for (const stack of orderedConsumables) {
      const def = lookupConsumable(stack.id);
      if (!def) continue;
      const rarityColor = getRarityColor(def.rarity);
      const selected = sameTarget(selectedTarget, { kind: 'consumable', key: def.id })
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
      activeFilter === 'weapons'
        ? 'No forged arms rest in your satchel.'
        : activeFilter === 'relics'
          ? 'No unattuned relics slumber in your keeping.'
          : activeFilter === 'consumables'
            ? 'Your pouches of draughts and resin are spent.'
            : 'Your satchel lies hollow and bare.';
    return `<div class="em-inv-empty-state">${escapeHtml(emptyLabel)}</div>`;
  }

  return `<div class="em-inv-grid">${tiles.join('')}</div>`;
}

export function renderEquipmentTab(ctx: EquipmentRenderContext): string {
  const { state, activeFilter, sortMode, selectedTarget, hoveredTarget, pendingSalvageConfirm } = ctx;
  const { player } = state;
  const validConsumables = player.consumables.filter(
    (c) => c.count > 0 && Boolean(lookupConsumable(c.id))
  );
  const totalCount =
    player.weaponsInventory.length + player.relicsInventory.length + validConsumables.length;
  const commonSummary = getUnequippedCommonSummary(player);
  const inspectCtx: InspectRenderContext = {
    state,
    selectedTarget,
    hoveredTarget,
    pendingSalvageConfirm,
  };

  return `
    <div class="em-inv-eq-layout">
      <section class="em-inv-panel" aria-label="Equipped loadout">
        <div class="em-inv-panel-head">
          <h2 class="em-inv-panel-title">Equipped Loadout</h2>
          <span class="em-inv-panel-meta">Slot ${player.activeSlot === 0 ? 'I' : 'II'} Drawn</span>
        </div>
        <div class="em-inv-loadout-list em-inv-scroll" data-scroll-key="eq-loadout">
          <div class="em-inv-subhead">Arms of the Vigil</div>
          ${renderEquippedWeaponSlot(player.primaryWeapon, 0, player.activeSlot === 0, selectedTarget)}
          ${renderEquippedWeaponSlot(player.secondaryWeapon, 1, player.activeSlot === 1, selectedTarget)}

          <div class="em-inv-subhead">Attuned Relics</div>
          ${renderEquippedRelicSlot(player.relics[0], 0, selectedTarget)}
          ${renderEquippedRelicSlot(player.relics[1], 1, selectedTarget)}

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

      <section class="em-inv-panel" aria-label="Inventory satchel">
        <div class="em-inv-panel-head">
          <h2 class="em-inv-panel-title">Reliquary Satchel</h2>
          <span class="em-inv-panel-meta">${totalCount} Possessions</span>
        </div>
        <div class="em-inv-filter-bar" role="toolbar" aria-label="Filter inventory">
          ${renderFilterButton(activeFilter, 'all', `All (${totalCount})`)}
          ${renderFilterButton(activeFilter, 'weapons', `Weapons (${player.weaponsInventory.length})`)}
          ${renderFilterButton(activeFilter, 'relics', `Relics (${player.relicsInventory.length})`)}
          ${renderFilterButton(activeFilter, 'consumables', `Consumables (${validConsumables.length})`)}
        </div>
        <div class="em-inv-util-bar" role="toolbar" aria-label="Satchel tools">
          <button
            type="button"
            class="em-inv-util-btn ${sortMode !== 'default' ? 'is-active' : ''}"
            data-action="toggle-sort"
            title="Cycle item sorting: Default → Rarity → Power"
          >${escapeHtml(getSortLabel(sortMode))}</button>
          <button
            type="button"
            class="em-inv-util-btn is-batch-salvage"
            data-action="salvage-all-common"
            ${commonSummary.totalCount === 0 ? 'disabled' : ''}
            title="${
              commonSummary.totalCount > 0
                ? `Transmute ${commonSummary.totalCount} unequipped Common item(s) for +${commonSummary.totalXp} Soul XP`
                : 'No unequipped Common items to transmute'
            }"
          >${
            commonSummary.totalCount > 0
              ? `Transmute All Common (${commonSummary.totalCount} · +${commonSummary.totalXp} XP)`
              : 'Transmute All Common'
          }</button>
        </div>
        <div class="em-inv-grid-wrap em-inv-scroll" data-scroll-key="eq-grid">
          ${renderInventoryGrid(player, validConsumables, activeFilter, sortMode, selectedTarget)}
        </div>
      </section>

      <section class="em-inv-panel em-inv-inspect-panel" data-role="inspect-panel" aria-label="Item inspection">
        ${renderInspectPanelInner(inspectCtx)}
      </section>
    </div>
  `;
}
