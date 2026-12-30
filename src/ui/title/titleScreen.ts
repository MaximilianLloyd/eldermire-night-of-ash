import type { GameSettings } from '../../game/types';
import { injectTitleStyles } from './titleStyles';
import { buildTitleMarkup, type TitleScreenCallbacks } from './titleTemplate';

const OVERWRITE_CONFIRM_TIMEOUT_MS = 6000;
const NEW_GAME_DEFAULT_LABEL = 'Begin New Vigil';
const NEW_GAME_CONFIRM_LABEL = 'Overwrite existing vigil? Click again to confirm';

export class TitleScreen {
  private readonly callbacks: TitleScreenCallbacks;

  private readonly overlayEl: HTMLDivElement;
  private readonly continueBtn: HTMLButtonElement;
  private readonly saveSummaryEl: HTMLDivElement;
  private readonly newGameBtn: HTMLButtonElement;
  private readonly newGameLabelEl: HTMLSpanElement;
  private readonly newGameArrowEl: HTMLSpanElement;
  private readonly codexBtn: HTMLButtonElement;
  private readonly codexArrowEl: HTMLSpanElement;
  private readonly codexPanelEl: HTMLDivElement;
  private readonly footnoteEl: HTMLDivElement;

  private visible = false;
  private hasSave = false;
  private codexOpen = false;
  private confirmingOverwrite = false;
  private confirmResetTimer: number | null = null;
  private keyListenerAttached = false;

  constructor(root: HTMLElement, callbacks: TitleScreenCallbacks) {
    this.callbacks = callbacks;

    injectTitleStyles();

    this.overlayEl = document.createElement('div');
    this.overlayEl.className = 'em-title-overlay';
    this.overlayEl.setAttribute('role', 'region');
    this.overlayEl.setAttribute('aria-label', 'Eldermire Title Screen');
    this.overlayEl.innerHTML = buildTitleMarkup();

    const continueBtn = this.overlayEl.querySelector<HTMLButtonElement>('[data-role="continue-btn"]');
    const saveSummaryEl = this.overlayEl.querySelector<HTMLDivElement>('[data-role="save-summary"]');
    const newGameBtn = this.overlayEl.querySelector<HTMLButtonElement>('[data-role="new-game-btn"]');
    const newGameLabel = this.overlayEl.querySelector<HTMLSpanElement>('[data-role="new-game-label"]');
    const newGameArrow = this.overlayEl.querySelector<HTMLSpanElement>('[data-role="new-game-arrow"]');
    const codexBtn = this.overlayEl.querySelector<HTMLButtonElement>('[data-role="codex-btn"]');
    const codexArrow = this.overlayEl.querySelector<HTMLSpanElement>('[data-role="codex-arrow"]');
    const codexPanel = this.overlayEl.querySelector<HTMLDivElement>('[data-role="codex-panel"]');
    const footnote = this.overlayEl.querySelector<HTMLDivElement>('[data-role="footnote"]');

    if (
      !continueBtn ||
      !saveSummaryEl ||
      !newGameBtn ||
      !newGameLabel ||
      !newGameArrow ||
      !codexBtn ||
      !codexArrow ||
      !codexPanel ||
      !footnote
    ) {
      throw new Error('TitleScreen: Failed to initialize DOM elements');
    }

    this.continueBtn = continueBtn;
    this.saveSummaryEl = saveSummaryEl;
    this.newGameBtn = newGameBtn;
    this.newGameLabelEl = newGameLabel;
    this.newGameArrowEl = newGameArrow;
    this.codexBtn = codexBtn;
    this.codexArrowEl = codexArrow;
    this.codexPanelEl = codexPanel;
    this.footnoteEl = footnote;

    this.continueBtn.addEventListener('click', () => {
      this.resetOverwriteConfirm();
      this.callbacks.onContinue();
    });

    this.newGameBtn.addEventListener('click', () => {
      this.handleNewGameClick();
    });

    this.codexBtn.addEventListener('click', () => {
      this.resetOverwriteConfirm();
      this.setCodexOpen(!this.codexOpen);
      this.codexBtn.blur();
    });

    root.appendChild(this.overlayEl);
  }

  public show(hasSave: boolean, settings: GameSettings, saveSummary?: string): void {
    void settings;
    this.hasSave = hasSave;
    this.visible = true;
    this.resetOverwriteConfirm();

    this.continueBtn.classList.toggle('em-hidden', !hasSave);
    this.continueBtn.classList.toggle('em-primary', hasSave);
    this.newGameBtn.classList.toggle('em-primary', !hasSave);

    this.setSaveSummary(saveSummary);
    this.footnoteEl.textContent = hasSave
      ? 'Press [Enter] or [Space] to Continue Vigil'
      : 'Press [Enter] or [Space] to Begin New Vigil';

    this.attachKeyListener();
    this.overlayEl.classList.add('em-title-visible');
  }

  public setSaveSummary(saveSummary?: string): void {
    const trimmed = saveSummary?.trim() ?? '';
    const shouldShow = this.hasSave && trimmed.length > 0;
    this.saveSummaryEl.textContent = shouldShow ? trimmed : '';
    this.saveSummaryEl.classList.toggle('em-hidden', !shouldShow);
  }

  public hide(): void {
    this.visible = false;
    this.detachKeyListener();
    this.resetOverwriteConfirm();
    this.setCodexOpen(false);
    this.overlayEl.classList.remove('em-title-visible');
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public dispose(): void {
    this.hide();
    this.overlayEl.remove();
  }

  private handleNewGameClick(): void {
    if (!this.hasSave) {
      this.callbacks.onNewGame();
      return;
    }

    if (!this.confirmingOverwrite) {
      this.confirmingOverwrite = true;
      this.newGameBtn.classList.add('em-confirm-danger');
      this.newGameLabelEl.textContent = NEW_GAME_CONFIRM_LABEL;
      this.newGameArrowEl.textContent = '!';
      this.clearConfirmTimer();
      this.confirmResetTimer = window.setTimeout(() => {
        this.resetOverwriteConfirm();
      }, OVERWRITE_CONFIRM_TIMEOUT_MS);
      return;
    }

    this.resetOverwriteConfirm();
    this.callbacks.onNewGame();
  }

  private resetOverwriteConfirm(): void {
    this.clearConfirmTimer();
    if (!this.confirmingOverwrite) return;
    this.confirmingOverwrite = false;
    this.newGameBtn.classList.remove('em-confirm-danger');
    this.newGameLabelEl.textContent = NEW_GAME_DEFAULT_LABEL;
    this.newGameArrowEl.textContent = '›';
  }

  private clearConfirmTimer(): void {
    if (this.confirmResetTimer !== null) {
      window.clearTimeout(this.confirmResetTimer);
      this.confirmResetTimer = null;
    }
  }

  private setCodexOpen(open: boolean): void {
    this.codexOpen = open;
    this.codexPanelEl.classList.toggle('em-codex-open', open);
    this.codexBtn.classList.toggle('em-codex-active', open);
    this.codexBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    this.codexArrowEl.textContent = open ? '−' : '+';
  }

  private attachKeyListener(): void {
    if (this.keyListenerAttached) return;
    window.addEventListener('keydown', this.handleKeyDown, true);
    this.keyListenerAttached = true;
  }

  private detachKeyListener(): void {
    if (!this.keyListenerAttached) return;
    window.removeEventListener('keydown', this.handleKeyDown, true);
    this.keyListenerAttached = false;
  }

  private readonly handleKeyDown = (ev: KeyboardEvent): void => {
    if (!this.visible || ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey) {
      return;
    }

    if (ev.key === 'Escape') {
      if (this.confirmingOverwrite) {
        ev.preventDefault();
        ev.stopPropagation();
        this.resetOverwriteConfirm();
      } else if (this.codexOpen) {
        ev.preventDefault();
        ev.stopPropagation();
        this.setCodexOpen(false);
      }
      return;
    }

    if (ev.code === 'Enter' || ev.key === 'Enter' || ev.code === 'Space' || ev.key === ' ') {
      ev.preventDefault();
      ev.stopPropagation();
      this.resetOverwriteConfirm();
      if (this.hasSave) {
        this.callbacks.onContinue();
      } else {
        this.callbacks.onNewGame();
      }
    }
  };
}
