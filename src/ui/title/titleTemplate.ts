import type { GameSettings } from '../../game/types';

export interface TitleScreenCallbacks {
  onContinue: () => void;
  onNewGame: () => void;
  onSettingsChange: (settings: GameSettings) => void;
}

interface ControlBinding {
  key: string;
  action: string;
}

const CONTROL_GROUPS: ReadonlyArray<{ title: string; items: readonly ControlBinding[] }> = [
  {
    title: 'Combat Arts',
    items: [
      { key: 'LMB', action: 'Light Attack Combo' },
      { key: 'RMB', action: 'Heavy Attack' },
      { key: 'F', action: 'Guard / Timed Parry' },
      { key: 'G / Z', action: 'Cast / Cycle Rite' },
      { key: 'Space', action: 'Dodge Roll' },
      { key: 'Q', action: 'Lock-On Target' },
    ],
  },
  {
    title: 'Movement & Arms',
    items: [
      { key: 'WASD', action: 'Move' },
      { key: 'R', action: 'Jump' },
      { key: 'E', action: 'Interact / Loot' },
      { key: 'X', action: 'Swap Weapons' },
      { key: '1 – 6', action: 'Use Consumables' },
    ],
  },
  {
    title: 'Atlas & Vigil',
    items: [
      { key: 'I / Tab', action: 'Inventory & Level-Up' },
      { key: 'B', action: 'Bestiary Codex' },
      { key: 'M', action: 'Parchment Map' },
      { key: 'V', action: 'First / Third-Person' },
      { key: 'Esc / P', action: 'Pause Menu' },
      { key: 'F1', action: 'Toggle Controls Bar' },
    ],
  },
];

function buildEmberParticlesHtml(): string {
  const specs: ReadonlyArray<{ left: number; size: number; dur: number; delay: number }> = [
    { left: 8, size: 3, dur: 9.5, delay: 0.4 },
    { left: 19, size: 2.5, dur: 11.2, delay: 3.1 },
    { left: 31, size: 3.5, dur: 8.8, delay: 1.8 },
    { left: 46, size: 2, dur: 10.6, delay: 4.5 },
    { left: 58, size: 3, dur: 9.1, delay: 0.9 },
    { left: 72, size: 2.5, dur: 12.0, delay: 2.6 },
    { left: 84, size: 3.5, dur: 8.4, delay: 5.2 },
    { left: 93, size: 2, dur: 10.1, delay: 1.3 },
  ];
  return specs
    .map(
      (s) =>
        `<span class="em-title-ember" style="left:${s.left}%;width:${s.size}px;height:${s.size}px;animation-duration:${s.dur}s;animation-delay:-${s.delay}s;"></span>`
    )
    .join('');
}

export function buildTitleMarkup(): string {
  const embersHtml = buildEmberParticlesHtml();
  const codexGroupsHtml = CONTROL_GROUPS.map(
    (group) => `
      <div>
        <div class="em-codex-group-title">${group.title}</div>
        <div class="em-codex-list">
          ${group.items
            .map(
              (item) => `
                <div class="em-codex-row">
                  <span class="em-codex-key">${item.key}</span>
                  <span class="em-codex-action">${item.action}</span>
                </div>
              `
            )
            .join('')}
        </div>
      </div>
    `
  ).join('');

  return `
    <div class="em-title-embers" aria-hidden="true">${embersHtml}</div>

    <header class="em-title-header">
      <svg class="em-title-crest" viewBox="0 0 48 48" aria-hidden="true">
        <path d="M24 3 L27 17 L24 44 L21 17 Z" fill="#dfd0b2" stroke="#181210" stroke-width="1.2"/>
        <path d="M13 17 L35 17 L32 20 L16 20 Z" fill="#c9954c" stroke="#181210" stroke-width="1"/>
        <circle cx="24" cy="18.5" r="2.6" fill="#ff9f3c"/>
        <path d="M10 9 Q24 2 38 9" fill="none" stroke="rgba(222,172,96,0.55)" stroke-width="1.1"/>
        <path d="M15 35 Q24 42 33 35" fill="none" stroke="rgba(222,172,96,0.45)" stroke-width="1.1"/>
      </svg>
      <h1 class="em-title-main">ELDERMIRE</h1>
      <div class="em-title-rule-row">
        <span class="em-title-rule"></span>
        <p class="em-title-sub">NIGHT OF ASH</p>
        <span class="em-title-rule"></span>
      </div>
      <p class="em-title-tagline">Chronicle of the Ancient Cursed Knight</p>
    </header>

    <main class="em-title-middle">
      <nav class="em-title-menu" aria-label="Main Menu">
        <button type="button" class="em-title-btn em-hidden" data-role="continue-btn">
          <span class="em-title-btn-label">Continue Vigil</span>
          <span class="em-title-btn-arrow">›</span>
        </button>

        <div class="em-title-save-summary em-hidden" data-role="save-summary"></div>

        <button type="button" class="em-title-btn em-primary" data-role="new-game-btn">
          <span class="em-title-btn-label" data-role="new-game-label">Begin New Vigil</span>
          <span class="em-title-btn-arrow" data-role="new-game-arrow">›</span>
        </button>

        <button
          type="button"
          class="em-title-btn"
          data-role="codex-btn"
          aria-expanded="false"
        >
          <span class="em-title-btn-label">Combat &amp; Controls Codex</span>
          <span class="em-title-btn-arrow" data-role="codex-arrow">+</span>
        </button>
      </nav>

      <section class="em-codex-panel" data-role="codex-panel" aria-label="Combat and Controls Reference">
        <div class="em-codex-header">
          <h2 class="em-codex-title">Combat &amp; Controls Codex</h2>
          <span class="em-codex-sub">Rites of the Cursed Knight</span>
        </div>
        <div class="em-codex-columns">
          ${codexGroupsHtml}
        </div>
        <div class="em-codex-oath">
          Shatter the 3 Elder Seals hidden across the moonlit wilds to unbar the Obsidian Citadel.
          Raise your Guard (F) at the moment of impact for a Timed Parry that staggers foes,
          and kindle Sanctuary Shrines to unlock Fast Travel upon your Parchment Map (M).
        </div>
      </section>
    </main>

    <footer class="em-title-footer">
      <div class="em-title-footnote" data-role="footnote">
        Press [Enter] or [Space] to Begin New Vigil
      </div>
    </footer>
  `;
}
