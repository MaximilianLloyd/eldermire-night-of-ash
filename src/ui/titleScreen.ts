import { DEFAULT_SETTINGS } from '../game/config';
import type { GameSettings, GraphicsPreset } from '../game/types';

export interface TitleScreenCallbacks {
  onContinue: () => void;
  onNewGame: () => void;
  onSettingsChange: (settings: GameSettings) => void;
}

interface PresetOption {
  id: GraphicsPreset;
  label: string;
  desc: string;
  vertexJitter: boolean;
  dithering: boolean;
  scanlines: boolean;
}

interface ControlBinding {
  key: string;
  action: string;
}

const STYLE_ELEMENT_ID = 'eldermire-title-screen-styles';

const PRESET_OPTIONS: readonly PresetOption[] = [
  {
    id: 'ps1',
    label: 'PS1 270p',
    desc: 'Raw 1998 low-res · vertex jitter, dithering & scanlines',
    vertexJitter: true,
    dithering: true,
    scanlines: true,
  },
  {
    id: 'ps2',
    label: 'PS2 400p',
    desc: 'Atmospheric 2001 dark-fantasy fidelity · subtle CRT grain',
    vertexJitter: true,
    dithering: true,
    scanlines: true,
  },
  {
    id: 'crisp',
    label: 'Crisp 720p',
    desc: 'Clean modern sharpness · post-process retro filters off',
    vertexJitter: false,
    dithering: false,
    scanlines: false,
  },
];

const CONTROL_GROUPS: ReadonlyArray<{ title: string; items: readonly ControlBinding[] }> = [
  {
    title: 'Combat Arts',
    items: [
      { key: 'LMB', action: 'Light Attack Combo' },
      { key: 'RMB', action: 'Heavy Attack' },
      { key: 'F', action: 'Guard / Timed Parry' },
      { key: 'Space', action: 'Dodge Roll' },
      { key: 'Q', action: 'Lock-On Target' },
    ],
  },
  {
    title: 'Movement & Arms',
    items: [
      { key: 'WASD', action: 'Move' },
      { key: 'Mouse', action: 'Look / Camera' },
      { key: 'E', action: 'Interact / Loot' },
      { key: 'X', action: 'Swap Weapons' },
      { key: '1 – 4', action: 'Use Consumables' },
    ],
  },
  {
    title: 'Atlas & Vigil',
    items: [
      { key: 'I / Tab', action: 'Inventory & Level-Up' },
      { key: 'M', action: 'Parchment Map' },
      { key: 'V', action: 'First / Third-Person' },
      { key: 'Esc', action: 'Pause Menu' },
    ],
  },
];

function injectTitleStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ELEMENT_ID)) {
    return;
  }

  const style = document.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = `
    .em-title-overlay {
      position: fixed;
      inset: 0;
      z-index: 50;
      display: none;
      flex-direction: column;
      justify-content: space-between;
      padding: clamp(18px, 3.6vh, 38px) clamp(20px, 4.5vw, 56px);
      box-sizing: border-box;
      pointer-events: auto;
      user-select: none;
      font-family: 'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif;
      color: #e7dbc4;
      /* Translucent gothic vignette: lets the live 3D blood moon, pines, hearth & Knight shine through */
      background:
        radial-gradient(ellipse 68% 60% at 54% 46%, rgba(8, 10, 16, 0.04) 0%, rgba(7, 8, 13, 0.34) 64%, rgba(4, 4, 7, 0.78) 100%),
        linear-gradient(90deg, rgba(6, 6, 10, 0.62) 0%, rgba(6, 6, 10, 0.24) 38%, rgba(6, 6, 10, 0.04) 72%, rgba(6, 6, 10, 0.28) 100%),
        linear-gradient(180deg, rgba(5, 5, 9, 0.56) 0%, rgba(5, 5, 9, 0.06) 28%, rgba(5, 5, 9, 0.08) 70%, rgba(5, 4, 7, 0.72) 100%);
      overflow-y: auto;
    }

    .em-title-overlay.em-title-visible {
      display: flex;
      animation: emTitleReveal 340ms ease-out forwards;
    }

    @keyframes emTitleReveal {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    /* Atmospheric subtle drifting ash & ember motes */
    .em-title-embers {
      position: fixed;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
      z-index: 0;
    }

    .em-title-ember {
      position: absolute;
      bottom: -12px;
      border-radius: 50%;
      background: radial-gradient(circle, #ffe4a6 0%, #f08a2c 55%, rgba(200, 56, 18, 0) 100%);
      opacity: 0;
      animation: emEmberRise linear infinite;
    }

    @keyframes emEmberRise {
      0% { transform: translateY(0) translateX(0) scale(0.7); opacity: 0; }
      14% { opacity: 0.75; }
      72% { opacity: 0.35; }
      100% { transform: translateY(-76vh) translateX(36px) scale(0.25); opacity: 0; }
    }

    .em-title-header {
      position: relative;
      z-index: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      margin-top: clamp(4px, 1.5vh, 18px);
      pointer-events: none;
    }

    .em-title-crest {
      width: 44px;
      height: 44px;
      margin-bottom: 6px;
      opacity: 0.88;
      filter: drop-shadow(0 0 12px rgba(214, 114, 52, 0.45));
    }

    .em-title-main {
      margin: 0;
      font-size: clamp(38px, 6.4vw, 76px);
      font-weight: 700;
      letter-spacing: 0.24em;
      padding-left: 0.24em;
      line-height: 1.02;
      text-transform: uppercase;
      background: linear-gradient(180deg, #faf1de 0%, #dfd0b4 48%, #a99272 82%, #7d6854 100%);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      filter:
        drop-shadow(0 4px 18px rgba(0, 0, 0, 0.94))
        drop-shadow(0 0 28px rgba(176, 54, 42, 0.28));
    }

    .em-title-rule-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 14px;
      margin-top: 8px;
      width: min(470px, 86vw);
    }

    .em-title-rule {
      flex: 1;
      height: 1px;
      background: linear-gradient(90deg, rgba(192, 146, 86, 0), rgba(214, 162, 92, 0.72), rgba(192, 146, 86, 0));
    }

    .em-title-sub {
      margin: 0;
      font-size: clamp(13px, 1.75vw, 19px);
      font-weight: 600;
      letter-spacing: 0.36em;
      padding-left: 0.36em;
      text-transform: uppercase;
      color: #e8b367;
      text-shadow:
        0 2px 10px rgba(0, 0, 0, 0.96),
        0 0 18px rgba(214, 96, 38, 0.42);
    }

    .em-title-tagline {
      margin: 8px 0 0;
      font-size: clamp(12px, 1.25vw, 15px);
      font-style: italic;
      letter-spacing: 0.14em;
      color: rgba(218, 206, 192, 0.84);
      text-shadow: 0 2px 10px rgba(0, 0, 0, 0.95);
    }

    .em-title-middle {
      position: relative;
      z-index: 1;
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 24px;
      margin: auto 0 14px;
      width: 100%;
      flex-wrap: wrap;
    }

    .em-title-menu {
      display: flex;
      flex-direction: column;
      gap: 10px;
      width: min(330px, 100%);
      padding: 16px 18px;
      background: linear-gradient(165deg, rgba(14, 12, 15, 0.68), rgba(9, 8, 12, 0.78));
      border: 1px solid rgba(182, 144, 88, 0.34);
      box-shadow:
        0 14px 36px rgba(0, 0, 0, 0.65),
        inset 0 0 0 1px rgba(255, 226, 172, 0.05);
      backdrop-filter: blur(3px);
      border-radius: 2px;
      box-sizing: border-box;
    }

    .em-title-btn {
      position: relative;
      appearance: none;
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 12px 16px;
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.2em;
      text-transform: uppercase;
      color: #eadbc2;
      background: linear-gradient(90deg, rgba(32, 25, 22, 0.76), rgba(18, 15, 18, 0.76));
      border: 1px solid rgba(174, 140, 92, 0.36);
      border-radius: 2px;
      cursor: pointer;
      text-align: left;
      transition: border-color 150ms, background 150ms, color 150ms, transform 120ms, box-shadow 150ms;
      box-sizing: border-box;
    }

    .em-title-btn::before {
      content: '✦';
      font-size: 10px;
      color: rgba(214, 168, 96, 0.55);
      transition: color 150ms, transform 150ms;
    }

    .em-title-btn-label {
      flex: 1;
    }

    .em-title-btn-arrow {
      font-size: 11px;
      color: rgba(214, 176, 114, 0.52);
      letter-spacing: 0;
      transition: transform 150ms, color 150ms;
    }

    .em-title-btn:hover {
      border-color: #f0bf68;
      color: #fff5de;
      background: linear-gradient(90deg, rgba(64, 42, 24, 0.88), rgba(28, 20, 20, 0.86));
      box-shadow: 0 0 18px rgba(235, 154, 56, 0.24);
      transform: translateX(3px);
    }

    .em-title-btn:hover::before,
    .em-title-btn:hover .em-title-btn-arrow {
      color: #ffd37d;
    }

    .em-title-btn.em-primary {
      border-color: rgba(238, 174, 78, 0.72);
      color: #fff1d0;
      background: linear-gradient(90deg, rgba(84, 48, 20, 0.86), rgba(38, 22, 18, 0.86));
      box-shadow:
        0 0 22px rgba(232, 134, 42, 0.24),
        inset 0 0 16px rgba(255, 184, 74, 0.10);
    }

    .em-title-btn.em-primary::before {
      color: #ffc55c;
    }

    .em-title-btn.em-primary:hover {
      border-color: #ffd984;
      background: linear-gradient(90deg, rgba(110, 62, 24, 0.92), rgba(48, 26, 20, 0.90));
      box-shadow: 0 0 26px rgba(248, 162, 54, 0.36);
    }

    .em-title-btn.em-codex-active {
      border-color: rgba(212, 166, 98, 0.78);
      background: linear-gradient(90deg, rgba(52, 38, 26, 0.86), rgba(26, 20, 22, 0.86));
    }

    .em-title-btn.em-hidden {
      display: none;
    }

    /* Inline dark-parchment Combat & Controls Codex */
    .em-codex-panel {
      display: none;
      flex: 1;
      min-width: min(460px, 100%);
      max-width: 640px;
      max-height: 54vh;
      overflow-y: auto;
      padding: 16px 20px;
      background:
        linear-gradient(160deg, rgba(25, 20, 17, 0.90) 0%, rgba(14, 11, 14, 0.92) 100%);
      border: 1px solid rgba(190, 150, 92, 0.46);
      box-shadow:
        0 18px 46px rgba(0, 0, 0, 0.78),
        inset 0 0 28px rgba(0, 0, 0, 0.56);
      backdrop-filter: blur(5px);
      border-radius: 2px;
      box-sizing: border-box;
      scrollbar-width: thin;
      scrollbar-color: rgba(182, 144, 88, 0.45) rgba(12, 10, 12, 0.5);
    }

    .em-codex-panel.em-codex-open {
      display: block;
      animation: emCodexUnfurl 180ms ease-out forwards;
    }

    @keyframes emCodexUnfurl {
      from { opacity: 0; transform: translateY(8px); }
      to { opacity: 1; transform: translateY(0); }
    }

    .em-codex-header {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 8px;
      margin-bottom: 12px;
      border-bottom: 1px solid rgba(186, 148, 92, 0.28);
    }

    .em-codex-title {
      margin: 0;
      font-size: 13px;
      letter-spacing: 0.2em;
      text-transform: uppercase;
      color: #f0d7a6;
    }

    .em-codex-sub {
      font-size: 10px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: rgba(198, 176, 142, 0.65);
    }

    .em-codex-columns {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
    }

    @media (max-width: 720px) {
      .em-codex-columns {
        grid-template-columns: 1fr;
      }
    }

    .em-codex-group-title {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: #d9ac64;
      margin-bottom: 7px;
      padding-bottom: 4px;
      border-bottom: 1px solid rgba(186, 148, 92, 0.18);
    }

    .em-codex-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .em-codex-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 11.5px;
      color: rgba(230, 216, 194, 0.9);
    }

    .em-codex-key {
      display: inline-block;
      padding: 2px 6px;
      min-width: 34px;
      text-align: center;
      font-family: ui-monospace, 'Cascadia Mono', 'SFMono-Regular', Menlo, monospace;
      font-size: 10px;
      font-weight: 700;
      color: #f8dfa4;
      background: rgba(42, 32, 24, 0.85);
      border: 1px solid rgba(196, 156, 96, 0.42);
      border-radius: 2px;
      flex-shrink: 0;
    }

    .em-codex-action {
      text-align: right;
      color: rgba(220, 206, 184, 0.86);
      font-size: 11px;
    }

    .em-codex-oath {
      margin-top: 12px;
      padding-top: 9px;
      border-top: 1px solid rgba(186, 148, 92, 0.22);
      font-size: 11px;
      font-style: italic;
      line-height: 1.45;
      color: rgba(208, 190, 162, 0.78);
    }

    /* Footer bar with Visual Preset quick selector */
    .em-title-footer {
      position: relative;
      z-index: 1;
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 18px;
      flex-wrap: wrap;
      padding-top: 10px;
      border-top: 1px solid rgba(178, 142, 88, 0.22);
    }

    .em-preset-box {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .em-preset-label-row {
      display: flex;
      align-items: baseline;
      gap: 12px;
      flex-wrap: wrap;
    }

    .em-preset-label {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.22em;
      text-transform: uppercase;
      color: #dfb976;
    }

    .em-preset-desc {
      font-size: 11px;
      font-style: italic;
      color: rgba(208, 192, 168, 0.74);
    }

    .em-preset-segment {
      display: inline-flex;
      gap: 5px;
      padding: 4px;
      background: rgba(10, 9, 13, 0.74);
      border: 1px solid rgba(176, 140, 86, 0.34);
      border-radius: 2px;
      backdrop-filter: blur(3px);
    }

    .em-preset-btn {
      appearance: none;
      padding: 6px 13px;
      font-family: inherit;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: rgba(212, 196, 170, 0.76);
      background: transparent;
      border: 1px solid transparent;
      border-radius: 2px;
      cursor: pointer;
      transition: color 140ms, background 140ms, border-color 140ms, box-shadow 140ms;
    }

    .em-preset-btn:hover {
      color: #fff0d0;
      background: rgba(58, 42, 28, 0.45);
    }

    .em-preset-btn.em-active {
      color: #fff3d4;
      background: linear-gradient(180deg, rgba(94, 58, 26, 0.85), rgba(48, 28, 18, 0.90));
      border-color: rgba(242, 182, 86, 0.72);
      box-shadow: 0 0 12px rgba(240, 158, 52, 0.25);
    }

    .em-title-footnote {
      font-size: 10px;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: rgba(190, 174, 150, 0.56);
      text-shadow: 0 1px 6px rgba(0, 0, 0, 0.9);
      text-align: right;
    }
  `;
  document.head.appendChild(style);
}

export class TitleScreen {
  private readonly callbacks: TitleScreenCallbacks;

  private readonly overlayEl: HTMLDivElement;
  private readonly continueBtn: HTMLButtonElement;
  private readonly newGameBtn: HTMLButtonElement;
  private readonly codexBtn: HTMLButtonElement;
  private readonly codexArrowEl: HTMLSpanElement;
  private readonly codexPanelEl: HTMLDivElement;

  private visible = false;
  private codexOpen = false;
  private currentSettings: GameSettings = { ...DEFAULT_SETTINGS };

  constructor(root: HTMLElement, callbacks: TitleScreenCallbacks) {
    this.callbacks = callbacks;

    injectTitleStyles();

    this.overlayEl = document.createElement('div');
    this.overlayEl.className = 'em-title-overlay';
    this.overlayEl.setAttribute('role', 'region');
    this.overlayEl.setAttribute('aria-label', 'Eldermire Title Screen');

    const embersHtml = this.buildEmberParticlesHtml();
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

    this.overlayEl.innerHTML = `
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

          <button type="button" class="em-title-btn em-primary" data-role="new-game-btn">
            <span class="em-title-btn-label">Begin New Vigil</span>
            <span class="em-title-btn-arrow">›</span>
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
        <div class="em-title-footnote">
          Press Any Action to Enter the Dark Forest
        </div>
      </footer>
    `;

    const continueBtn = this.overlayEl.querySelector<HTMLButtonElement>('[data-role="continue-btn"]');
    const newGameBtn = this.overlayEl.querySelector<HTMLButtonElement>('[data-role="new-game-btn"]');
    const codexBtn = this.overlayEl.querySelector<HTMLButtonElement>('[data-role="codex-btn"]');
    const codexArrow = this.overlayEl.querySelector<HTMLSpanElement>('[data-role="codex-arrow"]');
    const codexPanel = this.overlayEl.querySelector<HTMLDivElement>('[data-role="codex-panel"]');

    if (!continueBtn || !newGameBtn || !codexBtn || !codexArrow || !codexPanel) {
      throw new Error('TitleScreen: Failed to initialize DOM elements');
    }

    this.continueBtn = continueBtn;
    this.newGameBtn = newGameBtn;
    this.codexBtn = codexBtn;
    this.codexArrowEl = codexArrow;
    this.codexPanelEl = codexPanel;

    this.continueBtn.addEventListener('click', () => {
      this.callbacks.onContinue();
    });

    this.newGameBtn.addEventListener('click', () => {
      this.callbacks.onNewGame();
    });

    this.codexBtn.addEventListener('click', () => {
      this.setCodexOpen(!this.codexOpen);
    });

    root.appendChild(this.overlayEl);
  }

  public show(hasSave: boolean, settings: GameSettings): void {
    this.currentSettings = { ...settings };
    this.visible = true;

    this.continueBtn.classList.toggle('em-hidden', !hasSave);
    this.continueBtn.classList.toggle('em-primary', hasSave);
    this.newGameBtn.classList.toggle('em-primary', !hasSave);

    this.overlayEl.classList.add('em-title-visible');
  }

  public hide(): void {
    this.visible = false;
    this.setCodexOpen(false);
    this.overlayEl.classList.remove('em-title-visible');
  }

  public isVisible(): boolean {
    return this.visible;
  }

  private setCodexOpen(open: boolean): void {
    this.codexOpen = open;
    this.codexPanelEl.classList.toggle('em-codex-open', open);
    this.codexBtn.classList.toggle('em-codex-active', open);
    this.codexBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    this.codexArrowEl.textContent = open ? '−' : '+';
  }

  private buildEmberParticlesHtml(): string {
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
}
