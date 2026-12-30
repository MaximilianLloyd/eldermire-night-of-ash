import { PLAYER_CONSTANTS } from '../../game/config';
import {
  ATTRIBUTE_ROWS,
  BOSS_ROSTER,
  DEX_CRIT_PER_POINT,
  ELEMENT_META,
} from './constants';
import {
  computeEffectiveAttackStats,
  escapeHtml,
  formatPct,
  formatPlayTime,
  getActiveWeapon,
  getCurseTitle,
  renderWeaponNameHtml,
  toRoman,
} from './formatters';
import { renderKnightCrestSvg } from './svgIcons';
import type { AttributeRowMeta, InventoryBoonEntry, InventoryRenderState } from './types';

function buildAttributeTooltip(
  row: AttributeRowMeta,
  value: number,
  dexSpeedBonusPct: number
): string {
  if (row.key === 'vit') {
    return `Vitality (${value}): +${value * PLAYER_CONSTANTS.hpPerVit} Max HP · +${formatPct(value * 3.5)}% Heal Potency`;
  }
  if (row.key === 'str') {
    return `Strength (${value}): Amplifies STR-scaling weapons (+2.4× scaling/pt) · +${formatPct(value * 0.8)} Poise`;
  }
  if (row.key === 'dex') {
    const critPct = formatPct(value * DEX_CRIT_PER_POINT * 100);
    return `Dexterity (${value}): +${formatPct(dexSpeedBonusPct)}% Attack Speed (+1.5%/pt, max +45%) · +${critPct}% Crit Chance · Amplifies DEX-scaling weapons`;
  }
  const stamGain = value * PLAYER_CONSTANTS.staminaPerEnd;
  const regenGain = (value * PLAYER_CONSTANTS.staminaRegenPerEnd).toFixed(1);
  return `Endurance (${value}): +${stamGain} Max Stamina · +${regenGain}/s Stamina Regen`;
}

function renderBoonsSection(boons: InventoryBoonEntry[] | undefined): string {
  if (boons === undefined) return '';
  const totalRanks = boons.reduce((acc, b) => acc + Math.max(1, Math.floor(b.rank)), 0);

  if (boons.length === 0) {
    return `
      <div class="em-inv-subhead" style="margin-top:6px;">Cursed Boons</div>
      <div class="em-inv-boons-empty">
        No Cursed Boons claimed yet — ascend in level to draft Megabonk boons.
      </div>
    `;
  }

  return `
    <div class="em-inv-subhead" style="margin-top:6px;">
      Cursed Boons (${boons.length} Active · ${totalRanks} ${totalRanks === 1 ? 'Rank' : 'Ranks'})
    </div>
    <div class="em-inv-boons-list">
      ${boons
        .map(
          (boon) => `
            <div class="em-inv-boon-card">
              <div class="em-inv-boon-head">
                <span class="em-inv-boon-name">✦ ${escapeHtml(boon.name)}</span>
                <span class="em-inv-boon-rank">Rank ${toRoman(boon.rank)}</span>
              </div>
              <div class="em-inv-boon-summary">${escapeHtml(boon.summary)}</div>
            </div>
          `
        )
        .join('')}
    </div>
  `;
}

export function renderCharacterTab(s: InventoryRenderState): string {
  const { player, computedStats, stats } = s;
  const title = getCurseTitle(player.level);
  const xpPct =
    player.xpToNext > 0 ? Math.min(100, Math.max(0, (player.xp / player.xpToNext) * 100)) : 0;
  const hasSp = player.skillPoints > 0;
  const activeWeapon = getActiveWeapon(player);
  const elMeta = ELEMENT_META[activeWeapon.stats.element];
  const atk = computeEffectiveAttackStats(s);

  const elementBreakdownHtml =
    atk.flatElementDamage > 0
      ? `<span class="em-inv-derived-accent" style="color:${escapeHtml(elMeta.color)}">(${atk.baseAttackPower} Phys + ${atk.flatElementDamage} ${escapeHtml(elMeta.label)})</span>`
      : '';

  const speedSubText =
    atk.totalSpeedBonusPct > atk.dexSpeedBonusPct + 0.05
      ? `${atk.effectiveSwingsPerSec.toFixed(2)}/s swings · DEX +${formatPct(atk.dexSpeedBonusPct)}%`
      : `${atk.effectiveSwingsPerSec.toFixed(2)}/s swings · DEX +${formatPct(atk.dexSpeedBonusPct)}% (max +45%)`;

  return `
    <div class="em-inv-char-layout">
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
              const tooltip = buildAttributeTooltip(row, value, atk.dexSpeedBonusPct);
              const dexLiveTag =
                row.key === 'dex'
                  ? ` <span class="em-inv-attr-bonus-tag">· Current: +${formatPct(atk.dexSpeedBonusPct)}% Attack Speed</span>`
                  : '';

              return `
                <div class="em-inv-attr-row" title="${escapeHtml(tooltip)}">
                  <div class="em-inv-attr-glyph" aria-hidden="true">${row.glyph}</div>
                  <div class="em-inv-attr-copy">
                    <div class="em-inv-attr-name">${escapeHtml(row.name)} <span style="color:#8b7f6e;font-size:11px;">(${row.abbr})</span></div>
                    <div class="em-inv-attr-desc">${escapeHtml(row.description)}</div>
                    <div class="em-inv-attr-hint">${escapeHtml(row.gainHint)}${dexLiveTag}</div>
                  </div>
                  <div class="em-inv-attr-val">${value}</div>
                  <button
                    type="button"
                    class="em-inv-attr-plus"
                    data-action="allocate-attr"
                    data-attr="${row.key}"
                    aria-label="Increase ${escapeHtml(row.name)}"
                    title="${escapeHtml(hasSp ? `Spend 1 Skill Point on ${row.name} — ${tooltip}` : `No Skill Points available — ${tooltip}`)}"
                    ${hasSp ? '' : 'disabled'}
                  >+</button>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </section>

      <section class="em-inv-panel" aria-label="Combat prowess and crusade record">
        <div class="em-inv-panel-head">
          <h2 class="em-inv-panel-title">Combat Prowess &amp; Record</h2>
          <span class="em-inv-panel-meta">Derived Stats</span>
        </div>
        <div class="em-inv-char-col em-inv-scroll" data-scroll-key="char-right">
          <div class="em-inv-subhead">Derived Combat Readout</div>
          <div class="em-inv-derived-grid">
            <div class="em-inv-derived-card is-hero">
              <span class="em-inv-derived-label">Effective Attack Power</span>
              <span class="em-inv-derived-val">
                <span>${atk.totalAttackPower}</span>
                ${elementBreakdownHtml}
              </span>
              <span class="em-inv-derived-sub">Wielding: ${renderWeaponNameHtml(activeWeapon)}</span>
            </div>
            <div class="em-inv-derived-card">
              <span class="em-inv-derived-label">Attack Speed</span>
              <span class="em-inv-derived-val">
                <span>+${formatPct(atk.totalSpeedBonusPct)}% Attack Speed</span>
              </span>
              <span class="em-inv-derived-sub">${escapeHtml(speedSubText)}</span>
            </div>
            <div class="em-inv-derived-card">
              <span class="em-inv-derived-label">Crit Chance</span>
              <span class="em-inv-derived-val">${(computedStats.critChance * 100).toFixed(1)}%</span>
              <span class="em-inv-derived-sub">Fatal strike odds</span>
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

          ${renderBoonsSection(s.boons)}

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
