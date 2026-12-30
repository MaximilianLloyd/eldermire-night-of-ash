import type { ItemRarity, PlayerCombatState, WeaponDef } from '../../game/types';
import { ELEMENT_META, RARITY_LABELS, WEAPON_CLASS_LABELS } from './constants';
import {
  escapeHtml,
  getActiveWeapon,
  getRarityColor,
  getScalingGrade,
  getWeaponEquippedSlot,
  getWeaponForgeLevel,
  getWeaponKey,
  isProtectedRarity,
  renderWeaponNameHtml,
} from './formatters';
import { renderWeaponSvgSafe } from './svgIcons';
import type { PendingSalvageConfirm } from './types';

export function renderDelta(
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

export function renderPreviewBanner(isHoverPreview: boolean): string {
  if (!isHoverPreview) return '';
  return `<div class="em-inv-preview-banner">Hover Preview · Click Item to Select</div>`;
}

export function renderSalvageControls(opts: {
  kind: 'weapon' | 'relic';
  key: string;
  rarity: ItemRarity;
  salvageXp: number;
  isEquipped: boolean;
  equippedLabel: string;
  equippedTooltip: string;
  pendingSalvageConfirm: PendingSalvageConfirm | null;
}): string {
  const action = opts.kind === 'weapon' ? 'salvage-weapon' : 'salvage-relic';
  if (opts.isEquipped) {
    return `
      <button
        type="button"
        class="em-inv-btn is-danger is-full"
        data-action="${action}"
        data-id="${escapeHtml(opts.key)}"
        disabled
        title="${escapeHtml(opts.equippedTooltip)}"
      >${escapeHtml(opts.equippedLabel)}</button>
    `;
  }

  const needsConfirm = isProtectedRarity(opts.rarity);
  const isArmed =
    needsConfirm &&
    opts.pendingSalvageConfirm?.kind === opts.kind &&
    opts.pendingSalvageConfirm.key === opts.key;

  if (isArmed) {
    return `
      <button
        type="button"
        class="em-inv-btn is-danger is-confirm-armed is-full"
        data-action="${action}"
        data-id="${escapeHtml(opts.key)}"
      >Confirm Transmute? (+${opts.salvageXp} Soul XP)</button>
      <button
        type="button"
        class="em-inv-btn is-cancel-confirm is-full"
        data-action="cancel-salvage-confirm"
      >Cancel</button>
    `;
  }

  const protectHint = needsConfirm
    ? 'Protected rarity — requires confirmation click before transmuting'
    : `Transmute for +${opts.salvageXp} Soul XP`;

  return `
    <button
      type="button"
      class="em-inv-btn is-danger is-full"
      data-action="${action}"
      data-id="${escapeHtml(opts.key)}"
      title="${escapeHtml(protectHint)}"
    >Transmute for +${opts.salvageXp} Soul XP</button>
  `;
}

export function renderWeaponInspect(
  player: PlayerCombatState,
  weapon: WeaponDef,
  isHoverPreview: boolean,
  pendingSalvageConfirm: PendingSalvageConfirm | null
): string {
  const key = getWeaponKey(weapon);
  const rarityColor = getRarityColor(weapon.rarity);
  const classMeta = WEAPON_CLASS_LABELS[weapon.weaponClass];
  const elMeta = ELEMENT_META[weapon.stats.element];
  const eqSlot = getWeaponEquippedSlot(player, weapon);
  const activeWeapon = getActiveWeapon(player);
  const isActiveWeapon = getWeaponKey(activeWeapon) === key;
  const cmp = activeWeapon.stats;
  const st = weapon.stats;
  const showCmp = !isActiveWeapon;
  const forgeLevel = getWeaponForgeLevel(weapon);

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
          ${renderDelta((st.lifesteal ?? 0) - (cmp.lifesteal ?? 0), {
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
    ${renderPreviewBanner(isHoverPreview)}

    <div class="em-inv-inspect-scroll em-inv-scroll" data-scroll-key="eq-inspect">
      <div class="em-inv-inspect-head">
        <div class="em-inv-inspect-icon" style="--rarity-color:${escapeHtml(rarityColor)}">
          ${renderWeaponSvgSafe(weapon)}
        </div>
        <div class="em-inv-inspect-title-block">
          <h3 class="em-inv-inspect-name" style="--rarity-color:${escapeHtml(rarityColor)}">
            ${renderWeaponNameHtml(weapon)}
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
              forgeLevel > 0
                ? `<span class="em-inv-badge is-forge">⚒ Forged +${forgeLevel}</span>`
                : ''
            }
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
          ${showCmp ? `<span class="em-inv-compare-vs">${renderWeaponNameHtml(activeWeapon)}</span>` : ''}
        </div>
        <div class="em-inv-stat-table">
          <div class="em-inv-stat-row">
            <span class="em-inv-stat-label">Damage</span>
            <span class="em-inv-stat-val">${dmgDisplay}</span>
            ${renderDelta(totalInspectedDmg - totalActiveDmg, { showComparison: showCmp })}
          </div>
          <div class="em-inv-stat-row">
            <span class="em-inv-stat-label">Attack Speed</span>
            <span class="em-inv-stat-val">${st.speed.toFixed(2)}/s</span>
            ${renderDelta(st.speed - cmp.speed, { decimals: 2, showComparison: showCmp })}
          </div>
          <div class="em-inv-stat-row">
            <span class="em-inv-stat-label">Reach</span>
            <span class="em-inv-stat-val">${st.reach.toFixed(1)}m</span>
            ${renderDelta(st.reach - cmp.reach, {
              decimals: 1,
              suffix: 'm',
              showComparison: showCmp,
            })}
          </div>
          <div class="em-inv-stat-row">
            <span class="em-inv-stat-label">Crit Chance</span>
            <span class="em-inv-stat-val">${Math.round(st.critChance * 100)}%</span>
            ${renderDelta((st.critChance - cmp.critChance) * 100, {
              decimals: 0,
              suffix: '%',
              showComparison: showCmp,
            })}
          </div>
          <div class="em-inv-stat-row">
            <span class="em-inv-stat-label">Poise Break</span>
            <span class="em-inv-stat-val">${st.poiseDamage}</span>
            ${renderDelta(st.poiseDamage - cmp.poiseDamage, { showComparison: showCmp })}
          </div>
          <div class="em-inv-stat-row">
            <span class="em-inv-stat-label">Stamina Cost</span>
            <span class="em-inv-stat-val">${st.staminaCost} <span style="color:#857c6f;font-size:10px;">(H:${st.heavyStaminaCost})</span></span>
            ${renderDelta(st.staminaCost - cmp.staminaCost, {
              lowerIsBetter: true,
              showComparison: showCmp,
            })}
          </div>
          <div class="em-inv-stat-row">
            <span class="em-inv-stat-label">STR Scaling</span>
            <span class="em-inv-stat-val">${getScalingGrade(st.strScaling)} <span style="color:#9e9483;font-size:11px;">(×${st.strScaling.toFixed(2)})</span></span>
            ${renderDelta(st.strScaling - cmp.strScaling, {
              decimals: 2,
              showComparison: showCmp,
            })}
          </div>
          <div class="em-inv-stat-row">
            <span class="em-inv-stat-label">DEX Scaling</span>
            <span class="em-inv-stat-val">${getScalingGrade(st.dexScaling)} <span style="color:#9e9483;font-size:11px;">(×${st.dexScaling.toFixed(2)})</span></span>
            ${renderDelta(st.dexScaling - cmp.dexScaling, {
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
      ${renderSalvageControls({
        kind: 'weapon',
        key,
        rarity: weapon.rarity,
        salvageXp: weapon.salvageXp,
        isEquipped: eqSlot !== null,
        equippedLabel: 'Equipped — Cannot Transmute',
        equippedTooltip: 'Unequip weapon before transmuting',
        pendingSalvageConfirm: isHoverPreview ? null : pendingSalvageConfirm,
      })}
    </div>
  `;
}
