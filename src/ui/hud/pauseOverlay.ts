import type { GameSettings } from '../../game/types';
import {
  clamp,
  createEl,
  formatPlayTime,
  type HudDomRefs,
  type HudVictoryStats,
  type PauseMenuCallbacks,
} from './types';

export class HudOverlaysController {
  private readonly dom: HudDomRefs;
  private readonly onModalStateChange: () => void;

  private loreModalOpen = false;
  private pauseMenuOpen = false;
  private deathOverlayOpen = false;
  private victoryOverlayOpen = false;
  private loreKeyHandler: ((ev: KeyboardEvent) => void) | null = null;

  constructor(dom: HudDomRefs, onModalStateChange: () => void) {
    this.dom = dom;
    this.onModalStateChange = onModalStateChange;
  }

  public isBlockingModalOpen(): boolean {
    return (
      this.pauseMenuOpen ||
      this.loreModalOpen ||
      this.deathOverlayOpen ||
      this.victoryOverlayOpen
    );
  }

  public showLoreModal(title: string, inscription: string, onClose: () => void): void {
    this.clearLoreKeyHandler();
    this.dom.loreModalEl.innerHTML = '';

    let closed = false;
    const finishClose = (): void => {
      if (closed) return;
      closed = true;
      this.clearLoreKeyHandler();
      this.loreModalOpen = false;
      this.dom.loreModalEl.classList.add('hidden');
      this.dom.loreModalEl.innerHTML = '';
      this.onModalStateChange();
      onClose();
    };

    const card = createEl('div', 'gothic-panel hud-lore-card');
    card.addEventListener('click', (ev) => ev.stopPropagation());

    card.appendChild(createEl('div', 'hud-lore-kicker', 'Monolith Inscription'));
    card.appendChild(createEl('h2', 'hud-lore-title', title));
    card.appendChild(createEl('div', 'gothic-divider'));
    card.appendChild(createEl('div', 'hud-lore-body', inscription));
    card.appendChild(createEl('div', 'gothic-divider'));

    const footer = createEl('div', 'hud-lore-footer');
    const closeBtn = createEl('button', 'gothic-btn gothic-btn-primary', 'Close Inscription');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', finishClose);
    footer.appendChild(closeBtn);
    card.appendChild(footer);

    this.dom.loreModalEl.onclick = finishClose;
    this.dom.loreModalEl.appendChild(card);
    this.dom.loreModalEl.classList.remove('hidden');
    this.loreModalOpen = true;
    this.onModalStateChange();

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

    this.dom.deathOverlayEl.innerHTML = '';

    const banner = createEl('div', 'hud-death-banner');
    banner.appendChild(createEl('div', 'hud-death-title', 'THE CURSE RECLAIMS YOU'));
    banner.appendChild(
      createEl(
        'div',
        'hud-death-sub',
        'Your oath binds you to the night — rise again beside the Sanctuary flame.'
      )
    );
    this.dom.deathOverlayEl.appendChild(banner);

    const respawnBtn = createEl('button', 'gothic-btn gothic-btn-danger', 'Respawn at Sanctuary');
    respawnBtn.type = 'button';
    respawnBtn.addEventListener('click', () => {
      this.deathOverlayOpen = false;
      this.dom.deathOverlayEl.classList.add('hidden');
      this.dom.deathOverlayEl.innerHTML = '';
      this.onModalStateChange();
      onRespawn();
    });
    this.dom.deathOverlayEl.appendChild(respawnBtn);

    this.dom.deathOverlayEl.classList.remove('hidden');
    this.deathOverlayOpen = true;
    this.onModalStateChange();
  }

  public showVictoryOverlay(stats: HudVictoryStats, onContinue: () => void): void {
    this.hidePauseMenu();
    this.closeLoreSilently();
    this.deathOverlayOpen = false;
    this.dom.deathOverlayEl.classList.add('hidden');

    this.dom.victoryOverlayEl.innerHTML = '';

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
      this.dom.victoryOverlayEl.classList.add('hidden');
      this.dom.victoryOverlayEl.innerHTML = '';
      this.onModalStateChange();
      onContinue();
    });
    panel.appendChild(continueBtn);

    this.dom.victoryOverlayEl.appendChild(panel);
    this.dom.victoryOverlayEl.classList.remove('hidden');
    this.victoryOverlayOpen = true;
    this.onModalStateChange();
  }

  public showPauseMenu(settings: GameSettings, callbacks: PauseMenuCallbacks): void {
    const draft: GameSettings = { ...settings };
    this.dom.pauseModalEl.innerHTML = '';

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

    // --- Audio & Camera Section (single locked PS1/PS2 graphic style; no preset toggles) ---
    const controlsSection = createEl('div', 'hud-pause-section');
    controlsSection.appendChild(createEl('div', 'hud-pause-section-title', 'Audio & Camera'));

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

    this.dom.pauseModalEl.appendChild(panel);
    this.dom.pauseModalEl.classList.remove('hidden');
    this.pauseMenuOpen = true;
    this.onModalStateChange();
  }

  public hidePauseMenu(): void {
    if (!this.pauseMenuOpen) return;
    this.pauseMenuOpen = false;
    this.dom.pauseModalEl.classList.add('hidden');
    this.dom.pauseModalEl.innerHTML = '';
    this.onModalStateChange();
  }

  public dispose(): void {
    this.clearLoreKeyHandler();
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
    this.dom.loreModalEl.classList.add('hidden');
    this.dom.loreModalEl.innerHTML = '';
  }
}
