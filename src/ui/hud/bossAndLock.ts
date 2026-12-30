import type { EnemyHudInfo, InteractablePoint } from '../../game/types';
import {
  clamp,
  createEl,
  resolveInteractAccent,
  type EnemyBarPoolNode,
  type HudDomRefs,
} from './types';

export class HudBossAndLockUpdater {
  private readonly enemyBarPool: EnemyBarPoolNode[] = [];

  private lastLockVisible = false;
  private lastLockName = '';
  private lastFps = -1;
  private lastInteractKey = '';
  private lastBossId = '';
  private lastBossHpText = '';
  private lastBossHpPct = -1;
  private lastBossStagger = false;

  /** Updates the bottom-center boss health bar and returns whether a boss bar is active. */
  public updateBossBar(dom: HudDomRefs, boss: EnemyHudInfo | null): boolean {
    if (!boss || boss.hp <= 0) {
      if (this.lastBossId !== '') {
        this.lastBossId = '';
        dom.bossBarEl.classList.add('hidden');
      }
      return false;
    }

    const switchedBoss = boss.id !== this.lastBossId;
    if (switchedBoss) {
      this.lastBossId = boss.id;
      dom.bossNameEl.textContent = boss.name;
      dom.bossSubtitleEl.textContent = boss.subtitle ?? '';
      dom.bossSubtitleEl.classList.toggle('hidden', !boss.subtitle);
      dom.bossBarEl.classList.remove('hidden');
    }

    const safeMax = Math.max(1, boss.maxHp);
    const safeHp = clamp(boss.hp, 0, safeMax);
    const hpPct = Math.round((safeHp / safeMax) * 1000) / 10;
    const hpText = `${Math.ceil(safeHp)} / ${Math.ceil(safeMax)}`;

    if (hpText !== this.lastBossHpText || switchedBoss) {
      this.lastBossHpText = hpText;
      dom.bossHpNumEl.textContent = hpText;
    }

    if (hpPct !== this.lastBossHpPct || switchedBoss) {
      const snapTrail = switchedBoss || (this.lastBossHpPct >= 0 && hpPct > this.lastBossHpPct);
      this.lastBossHpPct = hpPct;
      const pctStr = `${hpPct}%`;
      dom.bossFillEl.style.width = pctStr;
      if (snapTrail) {
        dom.bossTrailEl.style.transition = 'none';
        dom.bossTrailEl.style.width = pctStr;
        void dom.bossTrailEl.offsetWidth;
        dom.bossTrailEl.style.transition = '';
      } else {
        dom.bossTrailEl.style.width = pctStr;
      }
    }

    if (boss.staggered !== this.lastBossStagger || switchedBoss) {
      this.lastBossStagger = boss.staggered;
      dom.bossStaggerEl.classList.toggle('hidden', !boss.staggered);
    }

    return true;
  }

  public updateInteractable(dom: HudDomRefs, point: InteractablePoint | null): void {
    if (!point) {
      if (this.lastInteractKey !== '') {
        this.lastInteractKey = '';
        dom.interactEl.classList.add('hidden');
      }
      return;
    }

    const key = `${point.id}|${point.label}|${point.sublabel ?? ''}|${point.rarity ?? ''}|${point.type}`;
    if (key === this.lastInteractKey) return;
    this.lastInteractKey = key;

    const accent = resolveInteractAccent(point);
    dom.interactEl.style.borderColor = accent;
    dom.interactKeyEl.style.borderColor = accent;
    dom.interactLabelEl.textContent = point.label;
    dom.interactLabelEl.style.color = point.rarity ? accent : '';

    if (point.sublabel) {
      dom.interactSublabelEl.textContent = point.sublabel;
      dom.interactSublabelEl.classList.remove('hidden');
    } else {
      dom.interactSublabelEl.classList.add('hidden');
    }
    dom.interactEl.classList.remove('hidden');
  }

  public updateLockOnReticle(
    dom: HudDomRefs,
    target: { x: number; y: number; name: string } | null
  ): void {
    if (!target) {
      if (this.lastLockVisible) {
        this.lastLockVisible = false;
        dom.lockReticleEl.classList.add('hidden');
      }
      return;
    }

    if (!this.lastLockVisible) {
      this.lastLockVisible = true;
      dom.lockReticleEl.classList.remove('hidden');
    }

    dom.lockReticleEl.style.transform = `translate3d(${target.x.toFixed(1)}px, ${target.y.toFixed(1)}px, 0)`;

    const trimmedName = target.name.trim();
    if (trimmedName !== this.lastLockName) {
      this.lastLockName = trimmedName;
      dom.lockNameEl.textContent = trimmedName;
      dom.lockNameEl.style.display = trimmedName.length > 0 ? '' : 'none';
    }
  }

  public updateEnemyBars(
    dom: HudDomRefs,
    bars: Array<{ x: number; y: number; hp: number; maxHp: number; name: string; staggered: boolean }>
  ): void {
    const count = bars.length;

    while (this.enemyBarPool.length < count) {
      const root = createEl('div', 'hud-enemy-bar hidden');
      const nameEl = createEl('div', 'hud-enemy-bar-name');
      const track = createEl('div', 'hud-enemy-bar-track');
      const fillEl = createEl('div', 'hud-enemy-bar-fill');
      track.appendChild(fillEl);
      root.appendChild(nameEl);
      root.appendChild(track);
      dom.enemyBarsLayer.appendChild(root);

      this.enemyBarPool.push({
        root,
        nameEl,
        fillEl,
        visible: false,
        lastName: '',
        lastPct: -1,
        lastStaggered: false,
      });
    }

    for (let i = 0; i < count; i++) {
      const item = bars[i];
      const node = this.enemyBarPool[i];

      if (!node.visible) {
        node.visible = true;
        node.root.classList.remove('hidden');
      }

      node.root.style.transform = `translate3d(${item.x.toFixed(1)}px, ${item.y.toFixed(1)}px, 0)`;

      const pct = Math.round(clamp(item.hp / Math.max(1, item.maxHp), 0, 1) * 1000) / 10;
      if (pct !== node.lastPct) {
        node.lastPct = pct;
        node.fillEl.style.width = `${pct}%`;
      }

      if (item.name !== node.lastName) {
        node.lastName = item.name;
        node.nameEl.textContent = item.name;
      }

      if (item.staggered !== node.lastStaggered) {
        node.lastStaggered = item.staggered;
        node.root.classList.toggle('is-staggered', item.staggered);
      }
    }

    for (let i = count; i < this.enemyBarPool.length; i++) {
      const node = this.enemyBarPool[i];
      if (node.visible) {
        node.visible = false;
        node.root.classList.add('hidden');
      }
    }
  }

  public updateFps(dom: HudDomRefs, fps?: number): void {
    if (fps === undefined || !Number.isFinite(fps)) {
      if (this.lastFps !== -1) {
        this.lastFps = -1;
        dom.fpsEl.classList.add('hidden');
      }
      return;
    }

    const rounded = Math.max(0, Math.round(fps));
    if (rounded !== this.lastFps) {
      if (this.lastFps === -1) {
        dom.fpsEl.classList.remove('hidden');
      }
      this.lastFps = rounded;
      dom.fpsEl.textContent = `${rounded} FPS`;
    }
  }
}
