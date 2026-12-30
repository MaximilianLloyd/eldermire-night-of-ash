import type { ConsumableDef, PlayerCombatState, RelicDef } from '../../game/types';
import { RARITY_LABELS } from './constants';
import {
  escapeHtml,
  getRarityColor,
  getRelicEquippedSlot,
  getRelicKey,
  lookupConsumable,
  resolveRelic,
  resolveWeapon,
  sameTarget,
} from './formatters';
import {
  renderPreviewBanner,
  renderSalvageControls,
  renderWeaponInspect,
} from './renderInspectWeapon';
import { renderItemSvgSafe } from './svgIcons';
import type { InspectTarget, InventoryRenderState, PendingSalvageConfirm } from './types';

export interface InspectRenderContext {
  state: InventoryRenderState;
  selectedTarget: InspectTarget | null;
  hoveredTarget: InspectTarget | null;
  pendingSalvageConfirm: PendingSalvageConfirm | null;
}

function renderRelicModifiers(relic: RelicDef): string {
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

function renderRelicInspect(
  player: PlayerCombatState,
  relic: RelicDef,
  isHoverPreview: boolean,
  pendingSalvageConfirm: PendingSalvageConfirm | null
): string {
  const key = getRelicKey(relic);
  const rarityColor = getRarityColor(relic.rarity);
  const eqSlot = getRelicEquippedSlot(player, relic);

  return `
    <div class="em-inv-panel-head">
      <h2 class="em-inv-panel-title">Relic Appraisal</h2>
      <span class="em-inv-panel-meta">${escapeHtml(RARITY_LABELS[relic.rarity])}</span>
    </div>
    ${renderPreviewBanner(isHoverPreview)}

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
        ${renderRelicModifiers(relic)}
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
      ${renderSalvageControls({
        kind: 'relic',
        key,
        rarity: relic.rarity,
        salvageXp: relic.salvageXp,
        isEquipped: eqSlot !== null,
        equippedLabel: 'Attuned — Cannot Transmute',
        equippedTooltip: 'Unequip relic before transmuting',
        pendingSalvageConfirm: isHoverPreview ? null : pendingSalvageConfirm,
      })}
    </div>
  `;
}

function renderConsumableInspect(
  player: PlayerCombatState,
  def: ConsumableDef,
  count: number,
  isHoverPreview: boolean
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
    ${renderPreviewBanner(isHoverPreview)}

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

export function renderInspectPanelInner(ctx: InspectRenderContext): string {
  const { state, selectedTarget, hoveredTarget, pendingSalvageConfirm } = ctx;
  const { player } = state;
  const isHoverPreview = Boolean(hoveredTarget && !sameTarget(hoveredTarget, selectedTarget));
  const inspect = hoveredTarget ?? selectedTarget;

  if (!inspect) {
    return `
      <div class="em-inv-panel-head">
        <h2 class="em-inv-panel-title">Inspection</h2>
      </div>
      <div class="em-inv-empty-state">Select or hover an artifact to examine its lineage.</div>
    `;
  }

  if (inspect.kind === 'weapon') {
    const weapon = resolveWeapon(player, inspect.key);
    if (weapon) {
      return renderWeaponInspect(player, weapon, isHoverPreview, pendingSalvageConfirm);
    }
  }

  if (inspect.kind === 'relic') {
    const relic = resolveRelic(player, inspect.key);
    if (relic) {
      return renderRelicInspect(player, relic, isHoverPreview, pendingSalvageConfirm);
    }
  }

  if (inspect.kind === 'consumable') {
    const def = lookupConsumable(inspect.key);
    const stack = player.consumables.find((c) => c.id === inspect.key);
    if (def) {
      return renderConsumableInspect(player, def, stack?.count ?? 0, isHoverPreview);
    }
  }

  return `
    <div class="em-inv-panel-head">
      <h2 class="em-inv-panel-title">Inspection</h2>
    </div>
    <div class="em-inv-empty-state">This relic has passed beyond the veil.</div>
  `;
}
