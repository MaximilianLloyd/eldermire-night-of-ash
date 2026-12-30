import type { GameSettings } from '../../game/types';
import { HudBossAndLockUpdater } from './bossAndLock';
import { HudCompassUpdater } from './compass';
import { buildHudDom } from './domBuilder';
import { HudOverlaysController } from './pauseOverlay';
import {
  MAX_VISIBLE_TOASTS,
  createEl,
  type HudDomRefs,
  type HudUpdatePayload,
  type HudVictoryStats,
  type PauseMenuCallbacks,
} from './types';
import { HudVitalsAndLoadoutUpdater } from './vitalsAndLoadout';

export class HudController {
  private readonly dom: HudDomRefs;
  private readonly vitals = new HudVitalsAndLoadoutUpdater();
  private readonly compass = new HudCompassUpdater();
  private readonly bossAndLock = new HudBossAndLockUpdater();
  private readonly overlays: HudOverlaysController;

  private regionBannerTimer: number | null = null;
  private visible = true;
  private pointerLocked = false;
  private controlsLegendUserVisible = true;
  private bossBarActive = false;
  private lastPendingBoons = 0;

  constructor(root: HTMLElement) {
    this.dom = buildHudDom(root);
    this.overlays = new HudOverlaysController(this.dom, () => this.refreshPointerHint());
    this.refreshPointerHint();
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.dom.hudRoot.classList.toggle('hud-hidden', !visible);
    this.refreshPointerHint();
  }

  public setPointerLockHint(locked: boolean): void {
    this.pointerLocked = locked;
    this.refreshPointerHint();
  }

  public isBlockingModalOpen(): boolean {
    return this.overlays.isBlockingModalOpen();
  }

  /** Toggles the bottom-left controls legend (intended for [F1]). Auto-hides while a boss bar is active. */
  public toggleControlsLegend(): boolean {
    this.controlsLegendUserVisible = !this.controlsLegendUserVisible;
    this.syncControlsLegendVisibility();
    return this.controlsLegendUserVisible;
  }

  /** Displays or hides the pulsing "Level-Up Boon Ready [K]" badge for deferred Boon Drafts. */
  public setPendingBoons(count: number): void {
    const safeCount = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
    if (safeCount === this.lastPendingBoons) return;
    this.lastPendingBoons = safeCount;

    if (safeCount <= 0) {
      this.dom.boonReadyEl.classList.add('hidden');
      return;
    }

    this.dom.boonReadyTextEl.textContent =
      safeCount > 1 ? `Level-Up Boon Ready (×${safeCount})` : 'Level-Up Boon Ready';
    this.dom.boonReadyEl.classList.remove('hidden');
  }

  public update(data: HudUpdatePayload): void {
    if (!this.visible) return;

    this.vitals.updateVitals(this.dom, data.player);
    this.vitals.updateBuffs(this.dom, data.player.buffs);
    this.compass.updateCompass(
      this.dom,
      data.playerYaw,
      data.playerPos,
      data.shrines,
      data.elderSeals
    );
    this.compass.updateBiomeAndSeals(
      this.dom,
      data.biome,
      data.sealsBrokenCount,
      data.totalSealsCount
    );
    this.vitals.updateWeapons(this.dom, data.player);
    this.vitals.updateConsumables(this.dom, data.player);

    const bossActive = this.bossAndLock.updateBossBar(this.dom, data.activeBoss);
    if (bossActive !== this.bossBarActive) {
      this.bossBarActive = bossActive;
      this.syncControlsLegendVisibility();
    }

    this.bossAndLock.updateInteractable(this.dom, data.activeInteractable);
    this.bossAndLock.updateLockOnReticle(this.dom, data.lockedTargetScreen);
    this.bossAndLock.updateEnemyBars(this.dom, data.enemyBarsScreen);
    this.bossAndLock.updateFps(this.dom, data.fps);
  }

  public showRegionBanner(title: string, subtitle: string): void {
    if (this.regionBannerTimer !== null) {
      window.clearTimeout(this.regionBannerTimer);
      this.regionBannerTimer = null;
    }

    this.dom.regionTitleEl.textContent = title;
    this.dom.regionSubtitleEl.textContent = subtitle;
    this.dom.regionSubtitleEl.classList.toggle('hidden', subtitle.trim().length === 0);

    this.dom.regionBannerEl.classList.remove('hidden', 'is-showing');
    void this.dom.regionBannerEl.offsetWidth;
    this.dom.regionBannerEl.classList.add('is-showing');

    this.regionBannerTimer = window.setTimeout(() => {
      this.dom.regionBannerEl.classList.remove('is-showing');
      this.dom.regionBannerEl.classList.add('hidden');
      this.regionBannerTimer = null;
    }, 4300);
  }

  public showToast(text: string, rarityColor?: string, iconSvg?: string): void {
    while (this.dom.toastStackEl.children.length >= MAX_VISIBLE_TOASTS) {
      this.dom.toastStackEl.firstElementChild?.remove();
    }

    const toast = createEl('div', 'hud-toast');
    const accent = rarityColor ?? '#d4a957';
    toast.style.borderLeftColor = accent;

    if (iconSvg) {
      const iconBox = createEl('div', 'hud-toast-icon');
      iconBox.innerHTML = iconSvg;
      toast.appendChild(iconBox);
    }

    const textEl = createEl('div', 'hud-toast-text', text);
    if (rarityColor) {
      textEl.style.color = rarityColor;
    }
    toast.appendChild(textEl);

    this.dom.toastStackEl.appendChild(toast);

    window.setTimeout(() => {
      toast.classList.add('toast-leaving');
      window.setTimeout(() => {
        toast.remove();
      }, 400);
    }, 3600);
  }

  public showLoreModal(title: string, inscription: string, onClose: () => void): void {
    this.overlays.showLoreModal(title, inscription, onClose);
  }

  public showDeathOverlay(onRespawn: () => void): void {
    this.overlays.showDeathOverlay(onRespawn);
  }

  public showVictoryOverlay(stats: HudVictoryStats, onContinue: () => void): void {
    this.overlays.showVictoryOverlay(stats, onContinue);
  }

  public showPauseMenu(settings: GameSettings, callbacks: PauseMenuCallbacks): void {
    this.overlays.showPauseMenu(settings, callbacks);
  }

  public hidePauseMenu(): void {
    this.overlays.hidePauseMenu();
  }

  public dispose(): void {
    if (this.regionBannerTimer !== null) {
      window.clearTimeout(this.regionBannerTimer);
      this.regionBannerTimer = null;
    }
    this.overlays.dispose();
  }

  private syncControlsLegendVisibility(): void {
    const show = this.controlsLegendUserVisible && !this.bossBarActive;
    this.dom.controlsLegendEl.classList.toggle('hidden', !show);
  }

  private refreshPointerHint(): void {
    const show = this.visible && !this.pointerLocked && !this.isBlockingModalOpen();
    this.dom.pointerHintEl.classList.toggle('hidden', !show);
  }
}
