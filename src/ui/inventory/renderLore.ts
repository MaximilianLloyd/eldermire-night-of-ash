import { BIOMES, LANDMARKS } from '../../game/config';
import type { LoreEntry } from '../../game/types';
import { ALL_LORE_ENTRIES, BOSS_ROSTER } from './constants';
import { escapeHtml, toRoman } from './formatters';
import type { InventoryRenderState } from './types';

export function renderLoreTab(s: InventoryRenderState): string {
  const readSet = new Set(s.readMonoliths);
  const discoveredSet = new Set(s.discoveredLandmarks);
  const defeatedSet = new Set(s.defeatedBosses);

  const readCount = ALL_LORE_ENTRIES.filter((entry) => readSet.has(entry.id)).length;
  const discoveredCount = LANDMARKS.filter((lm) => discoveredSet.has(lm.id)).length;
  const slainBossCount = BOSS_ROSTER.filter((b) => defeatedSet.has(b.id)).length;

  const sealPips = Array.from({ length: Math.max(0, s.totalSealsCount) }, (_, idx) => {
    const broken = idx < s.brokenSealsCount;
    return `<span class="em-inv-seal-pip ${broken ? 'is-broken' : ''}" title="${broken ? 'Seal Broken' : 'Seal Intact'}"></span>`;
  }).join('');

  return `
    <div class="em-inv-lore-layout">
      <section class="em-inv-panel" aria-label="Ancient monoliths chronicle">
        <div class="em-inv-panel-head">
          <h2 class="em-inv-panel-title">The Twelve Ancient Monoliths</h2>
          <span class="em-inv-panel-meta">${readCount} / ${ALL_LORE_ENTRIES.length} Deciphered</span>
        </div>
        <div class="em-inv-lore-list em-inv-scroll" data-scroll-key="lore-monoliths">
          ${ALL_LORE_ENTRIES.map((entry: LoreEntry, idx: number) => {
            const isRead = readSet.has(entry.id);
            const regionName = BIOMES[entry.region]?.name ?? entry.region;
            const roman = toRoman(idx + 1);

            if (isRead) {
              return `
                <article class="em-inv-monolith-card">
                  <div class="em-inv-monolith-head">
                    <div class="em-inv-monolith-title-wrap">
                      <span class="em-inv-monolith-num">${roman}</span>
                      <span class="em-inv-monolith-title">${escapeHtml(entry.title)}</span>
                    </div>
                    <span class="em-inv-region-tag">${escapeHtml(regionName)}</span>
                  </div>
                  <p class="em-inv-monolith-text">${escapeHtml(entry.inscription)}</p>
                </article>
              `;
            }

            return `
              <article class="em-inv-monolith-card is-unread">
                <div class="em-inv-monolith-head">
                  <div class="em-inv-monolith-title-wrap">
                    <span class="em-inv-monolith-num">${roman}</span>
                    <span class="em-inv-monolith-title">??? — Unread Monolith in ${escapeHtml(regionName)}</span>
                  </div>
                  <span class="em-inv-region-tag">${escapeHtml(regionName)}</span>
                </div>
                <div class="em-inv-monolith-hint">
                  Seek this weathered obelisk amidst ${escapeHtml(regionName)} to transcribe its verse.
                </div>
              </article>
            `;
          }).join('')}
        </div>
      </section>

      <section class="em-inv-panel" aria-label="Bosses and landmarks">
        <div class="em-inv-panel-head">
          <h2 class="em-inv-panel-title">Chronicle of Eldermire</h2>
          <span class="em-inv-panel-meta">${discoveredCount}/${LANDMARKS.length} Sites</span>
        </div>
        <div class="em-inv-checklist-col em-inv-scroll" data-scroll-key="lore-checklist">
          <div class="em-inv-seal-bar">
            <div>
              <div style="font-size:11px;font-weight:700;letter-spacing:0.13em;text-transform:uppercase;color:#ebd3a2;">
                Elder Seals Shattered
              </div>
              <div style="font-family:'Crimson Text',Garamond,Georgia,serif;font-size:13px;color:#a99b8a;">
                ${s.brokenSealsCount} of ${s.totalSealsCount} wards unmade
              </div>
            </div>
            <div class="em-inv-seal-pips">${sealPips}</div>
          </div>

          <div>
            <div class="em-inv-subhead" style="margin-bottom:8px;">
              Slain Bosses (${slainBossCount} / ${BOSS_ROSTER.length})
            </div>
            <div class="em-inv-check-list">
              ${BOSS_ROSTER.map((boss) => {
                const slain = defeatedSet.has(boss.id);
                const regionName = BIOMES[boss.biome]?.name ?? boss.biome;
                return `
                  <div class="em-inv-check-item ${slain ? 'is-boss-slain' : ''}">
                    <span class="em-inv-check-mark" aria-hidden="true">${slain ? '✦' : '◇'}</span>
                    <div class="em-inv-check-info">
                      <span class="em-inv-check-name">${escapeHtml(boss.name)}</span>
                      <span class="em-inv-check-sub">${escapeHtml(boss.epithet)} · ${escapeHtml(regionName)}</span>
                    </div>
                    <span class="em-inv-status-pill ${slain ? 'is-slain' : ''}">
                      ${slain ? 'Slain' : 'Awaits'}
                    </span>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div>
            <div class="em-inv-subhead" style="margin-bottom:8px;">
              Discovered Landmarks (${discoveredCount} / ${LANDMARKS.length})
            </div>
            <div class="em-inv-check-list">
              ${LANDMARKS.map((lm) => {
                const found = discoveredSet.has(lm.id);
                const regionName = BIOMES[lm.biome]?.name ?? lm.biome;
                return `
                  <div class="em-inv-check-item ${found ? 'is-done' : ''}">
                    <span class="em-inv-check-mark" aria-hidden="true">${found ? '◈' : '◇'}</span>
                    <div class="em-inv-check-info">
                      <span class="em-inv-check-name">
                        ${found ? escapeHtml(lm.name) : `??? — Uncharted Landmark`}
                      </span>
                      <span class="em-inv-check-sub">
                        ${escapeHtml(regionName)}${lm.isBossArena ? ' · Boss Domain' : ''}
                      </span>
                    </div>
                    <span class="em-inv-status-pill ${found ? 'is-found' : ''}">
                      ${found ? 'Found' : 'Hidden'}
                    </span>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      </section>
    </div>
  `;
}
