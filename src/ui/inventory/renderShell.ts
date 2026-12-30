import { ALL_LORE_ENTRIES } from './constants';
import {
  escapeHtml,
  getActiveWeapon,
  getCurseTitle,
  renderWeaponNameHtml,
} from './formatters';
import type { InventoryRenderState, InventoryTab } from './types';

export function renderModalShell(
  state: InventoryRenderState,
  activeTab: InventoryTab,
  bodyHtml: string
): string {
  const { player } = state;
  const title = getCurseTitle(player.level);
  const readCount = ALL_LORE_ENTRIES.filter((entry) =>
    state.readMonoliths.includes(entry.id)
  ).length;
  const activeWeapon = getActiveWeapon(player);

  return `
    <div class="em-inv-shell">
      <header class="em-inv-header">
        <div class="em-inv-brand">
          <h1 class="em-inv-brand-title">Reliquary of Ash</h1>
          <div class="em-inv-brand-sub">LVL ${player.level} · ${escapeHtml(title)}</div>
        </div>

        <nav class="em-inv-tabs" role="tablist" aria-label="Inventory sections">
          <button
            type="button"
            class="em-inv-tab ${activeTab === 'equipment' ? 'is-active' : ''}"
            role="tab"
            aria-selected="${activeTab === 'equipment'}"
            data-action="tab"
            data-tab="equipment"
          >
            <span>Arsenal &amp; Relics</span>
          </button>
          <button
            type="button"
            class="em-inv-tab ${activeTab === 'character' ? 'is-active' : ''}"
            role="tab"
            aria-selected="${activeTab === 'character'}"
            data-action="tab"
            data-tab="character"
          >
            <span>Cursed Knight</span>
            ${
              player.skillPoints > 0
                ? `<span class="em-inv-tab-badge is-gold-alert">+${player.skillPoints} SP</span>`
                : ''
            }
          </button>
          <button
            type="button"
            class="em-inv-tab ${activeTab === 'lore' ? 'is-active' : ''}"
            role="tab"
            aria-selected="${activeTab === 'lore'}"
            data-action="tab"
            data-tab="lore"
          >
            <span>Chronicle &amp; Lore</span>
            <span class="em-inv-tab-badge">${readCount}/${ALL_LORE_ENTRIES.length}</span>
          </button>
        </nav>

        <button type="button" class="em-inv-close-btn" data-action="close" aria-label="Close inventory">
          <span>Close</span>
          <span>✕</span>
        </button>
      </header>

      <main class="em-inv-body">
        ${bodyHtml}
      </main>

      <footer class="em-inv-footer">
        <div class="em-inv-footer-stats">
          <span>Wielding: <strong>${renderWeaponNameHtml(activeWeapon)}</strong></span>
          <span>Soul XP: <strong>${Math.floor(player.xp)} / ${Math.floor(player.xpToNext)}</strong></span>
          <span>Elder Seals: <strong>${state.brokenSealsCount} / ${state.totalSealsCount}</strong></span>
        </div>
        <div>
          <span class="em-inv-kbd">1</span><span class="em-inv-kbd">2</span><span class="em-inv-kbd">3</span> Tabs
          &nbsp;·&nbsp;
          <span class="em-inv-kbd">I</span> / <span class="em-inv-kbd">Tab</span> / <span class="em-inv-kbd">Esc</span> Return
        </div>
      </footer>
    </div>
  `;
}
