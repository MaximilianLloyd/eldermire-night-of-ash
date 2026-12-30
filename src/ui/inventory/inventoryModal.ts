import type { PlayerAttributes } from '../../game/types';
import {
  getRelicEquippedSlot,
  getRelicKey,
  getUnequippedCommonSummary,
  getWeaponEquippedSlot,
  getWeaponKey,
  isProtectedRarity,
  lookupConsumable,
  resolveRelic,
  resolveWeapon,
  sameTarget,
} from './formatters';
import { renderCharacterTab } from './renderCharacter';
import { renderEquipmentTab } from './renderEquipment';
import { renderInspectPanelInner } from './renderInspect';
import { renderLoreTab } from './renderLore';
import { renderModalShell } from './renderShell';
import { injectStylesOnce } from './stylesTabs';
import type {
  InspectTarget,
  InventoryCallbacks,
  InventoryFilter,
  InventoryRenderState,
  InventorySortMode,
  InventoryTab,
  PendingSalvageConfirm,
} from './types';

const NEXT_SORT_MODE: Record<InventorySortMode, InventorySortMode> = {
  default: 'rarity',
  rarity: 'power',
  power: 'default',
};

export class InventoryModal {
  private readonly root: HTMLElement;
  private readonly callbacks: InventoryCallbacks;
  private readonly backdrop: HTMLDivElement;

  private openFlag = false;
  private activeTab: InventoryTab = 'equipment';
  private activeFilter: InventoryFilter = 'all';
  private sortMode: InventorySortMode = 'default';
  private state: InventoryRenderState | null = null;
  private selectedTarget: InspectTarget | null = null;
  private hoveredTarget: InspectTarget | null = null;
  private pendingSalvageConfirm: PendingSalvageConfirm | null = null;
  private suppressBatchRender = false;

  private readonly boundKeyDown: (e: KeyboardEvent) => void;
  private readonly boundClick: (e: MouseEvent) => void;
  private readonly boundMouseOver: (e: MouseEvent) => void;
  private readonly boundMouseLeave: () => void;

  constructor(root: HTMLElement, callbacks: InventoryCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    injectStylesOnce();

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'em-inv-backdrop';
    this.backdrop.setAttribute('role', 'dialog');
    this.backdrop.setAttribute('aria-modal', 'true');
    this.backdrop.setAttribute('aria-label', 'Reliquary & Character Ledger');

    this.boundKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);
    this.boundClick = (e: MouseEvent) => this.handleClick(e);
    this.boundMouseOver = (e: MouseEvent) => this.handleMouseOver(e);
    this.boundMouseLeave = () => this.handleMouseLeave();

    this.backdrop.addEventListener('click', this.boundClick);
    this.backdrop.addEventListener('mouseover', this.boundMouseOver);
    this.backdrop.addEventListener('mouseleave', this.boundMouseLeave);

    this.root.appendChild(this.backdrop);
  }

  public isOpen(): boolean {
    return this.openFlag;
  }

  public open(state: InventoryRenderState, initialTab: InventoryTab = 'equipment'): void {
    this.state = state;
    this.activeTab = initialTab;
    this.hoveredTarget = null;
    this.pendingSalvageConfirm = null;
    this.ensureValidSelection();

    if (!this.openFlag) {
      this.openFlag = true;
      window.addEventListener('keydown', this.boundKeyDown, true);
    }

    this.backdrop.classList.add('is-open');
    this.render();
  }

  public close(): void {
    if (!this.openFlag) return;
    this.openFlag = false;
    this.hoveredTarget = null;
    this.pendingSalvageConfirm = null;
    this.backdrop.classList.remove('is-open');
    window.removeEventListener('keydown', this.boundKeyDown, true);
  }

  public refresh(state: InventoryRenderState): void {
    this.state = state;
    if (this.hoveredTarget && !this.targetExists(this.hoveredTarget)) {
      this.hoveredTarget = null;
    }
    this.validatePendingConfirm();
    this.ensureValidSelection();
    if (this.openFlag && !this.suppressBatchRender) {
      this.render();
    }
  }

  private playClick(): void {
    this.callbacks.onUiClick?.();
  }

  private validatePendingConfirm(): void {
    if (!this.pendingSalvageConfirm || !this.state) return;
    const { player } = this.state;
    const { kind, key } = this.pendingSalvageConfirm;
    if (kind === 'weapon') {
      const weapon = resolveWeapon(player, key);
      if (!weapon || getWeaponEquippedSlot(player, weapon) !== null) {
        this.pendingSalvageConfirm = null;
      }
      return;
    }
    const relic = resolveRelic(player, key);
    if (!relic || getRelicEquippedSlot(player, relic) !== null) {
      this.pendingSalvageConfirm = null;
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.openFlag) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.playClick();
      this.callbacks.onClose();
      return;
    }

    if (e.key === '1') {
      e.preventDefault();
      this.switchTab('equipment');
    } else if (e.key === '2') {
      e.preventDefault();
      this.switchTab('character');
    } else if (e.key === '3') {
      e.preventDefault();
      this.switchTab('lore');
    }
  }

  private switchTab(tab: InventoryTab): void {
    if (this.activeTab === tab) return;
    this.activeTab = tab;
    this.hoveredTarget = null;
    this.pendingSalvageConfirm = null;
    this.playClick();
    this.render();
  }

  private handleSalvageWeapon(instanceId: string): void {
    if (!this.state) return;
    const { player } = this.state;
    const weapon = resolveWeapon(player, instanceId);
    if (!weapon || getWeaponEquippedSlot(player, weapon) !== null) return;

    if (isProtectedRarity(weapon.rarity)) {
      const isArmed =
        this.pendingSalvageConfirm?.kind === 'weapon' &&
        this.pendingSalvageConfirm.key === instanceId;
      if (!isArmed) {
        this.pendingSalvageConfirm = { kind: 'weapon', key: instanceId };
        this.playClick();
        this.updateInspectPanelOnly();
        return;
      }
    }

    this.pendingSalvageConfirm = null;
    this.playClick();
    this.callbacks.onSalvageWeapon(instanceId);
  }

  private handleSalvageRelic(instanceId: string): void {
    if (!this.state) return;
    const { player } = this.state;
    const relic = resolveRelic(player, instanceId);
    if (!relic || getRelicEquippedSlot(player, relic) !== null) return;

    if (isProtectedRarity(relic.rarity)) {
      const isArmed =
        this.pendingSalvageConfirm?.kind === 'relic' &&
        this.pendingSalvageConfirm.key === instanceId;
      if (!isArmed) {
        this.pendingSalvageConfirm = { kind: 'relic', key: instanceId };
        this.playClick();
        this.updateInspectPanelOnly();
        return;
      }
    }

    this.pendingSalvageConfirm = null;
    this.playClick();
    this.callbacks.onSalvageRelic(instanceId);
  }

  private handleSalvageAllCommon(): void {
    if (!this.state) return;
    const summary = getUnequippedCommonSummary(this.state.player);
    if (summary.totalCount === 0) return;

    this.pendingSalvageConfirm = null;
    this.hoveredTarget = null;
    this.playClick();

    if (this.callbacks.onSalvageCommonBatch) {
      this.callbacks.onSalvageCommonBatch(summary.weaponKeys, summary.relicKeys);
      return;
    }

    this.suppressBatchRender = true;
    try {
      for (const weaponKey of summary.weaponKeys) {
        this.callbacks.onSalvageWeapon(weaponKey);
      }
      for (const relicKey of summary.relicKeys) {
        this.callbacks.onSalvageRelic(relicKey);
      }
    } finally {
      this.suppressBatchRender = false;
    }
    this.ensureValidSelection();
    if (this.openFlag) {
      this.render();
    }
  }

  private handleClick(e: MouseEvent): void {
    if (!this.openFlag || !this.state) return;

    if (e.target === this.backdrop) {
      this.pendingSalvageConfirm = null;
      this.playClick();
      this.callbacks.onClose();
      return;
    }

    const targetEl = e.target as HTMLElement | null;
    if (!targetEl) return;

    const actionEl = targetEl.closest<HTMLElement>('[data-action]');
    if (actionEl) {
      const action = actionEl.dataset.action;
      if (!action) return;

      e.stopPropagation();
      if ((actionEl as HTMLButtonElement).disabled) return;

      switch (action) {
        case 'close':
          this.pendingSalvageConfirm = null;
          this.playClick();
          this.callbacks.onClose();
          return;
        case 'tab': {
          const tab = actionEl.dataset.tab as InventoryTab | undefined;
          if (tab === 'equipment' || tab === 'character' || tab === 'lore') {
            this.switchTab(tab);
          }
          return;
        }
        case 'filter': {
          const filter = actionEl.dataset.filter as InventoryFilter | undefined;
          if (filter && filter !== this.activeFilter) {
            this.activeFilter = filter;
            this.hoveredTarget = null;
            this.pendingSalvageConfirm = null;
            this.playClick();
            this.render();
          }
          return;
        }
        case 'toggle-sort':
          this.sortMode = NEXT_SORT_MODE[this.sortMode];
          this.hoveredTarget = null;
          this.pendingSalvageConfirm = null;
          this.playClick();
          this.render();
          return;
        case 'salvage-all-common':
          this.handleSalvageAllCommon();
          return;
        case 'cancel-salvage-confirm':
          if (this.pendingSalvageConfirm) {
            this.pendingSalvageConfirm = null;
            this.playClick();
            this.updateInspectPanelOnly();
          }
          return;
        case 'equip-weapon': {
          const instanceId = actionEl.dataset.id;
          const slot = actionEl.dataset.slot === '1' ? 1 : 0;
          if (instanceId) {
            this.pendingSalvageConfirm = null;
            this.playClick();
            this.callbacks.onEquipWeapon(instanceId, slot);
          }
          return;
        }
        case 'salvage-weapon': {
          const instanceId = actionEl.dataset.id;
          if (instanceId) this.handleSalvageWeapon(instanceId);
          return;
        }
        case 'equip-relic': {
          const instanceId = actionEl.dataset.id;
          const slot = actionEl.dataset.slot === '1' ? 1 : 0;
          if (instanceId) {
            this.pendingSalvageConfirm = null;
            this.playClick();
            this.callbacks.onEquipRelic(instanceId, slot);
          }
          return;
        }
        case 'unequip-relic': {
          const slot = actionEl.dataset.slot === '1' ? 1 : 0;
          this.pendingSalvageConfirm = null;
          this.playClick();
          this.callbacks.onUnequipRelic(slot);
          return;
        }
        case 'salvage-relic': {
          const instanceId = actionEl.dataset.id;
          if (instanceId) this.handleSalvageRelic(instanceId);
          return;
        }
        case 'use-consumable': {
          const id = actionEl.dataset.id;
          if (id) {
            this.pendingSalvageConfirm = null;
            this.playClick();
            this.callbacks.onUseConsumable(id);
          }
          return;
        }
        case 'allocate-attr': {
          const attr = actionEl.dataset.attr as keyof PlayerAttributes | undefined;
          if (attr === 'vit' || attr === 'str' || attr === 'dex' || attr === 'end') {
            this.playClick();
            this.callbacks.onAllocateAttribute(attr);
          }
          return;
        }
      }
    }

    const inspectEl = targetEl.closest<HTMLElement>('[data-inspect-kind]');
    if (inspectEl) {
      const ref = this.parseInspectElement(inspectEl);
      if (ref) {
        if (!sameTarget(ref, this.selectedTarget)) {
          this.pendingSalvageConfirm = null;
        }
        this.selectedTarget = ref;
        this.hoveredTarget = null;
        this.playClick();
        this.syncSelectedClasses();
        this.updateInspectPanelOnly();
      }
      return;
    }

    if (this.pendingSalvageConfirm) {
      this.pendingSalvageConfirm = null;
      this.updateInspectPanelOnly();
    }
  }

  private handleMouseOver(e: MouseEvent): void {
    if (!this.openFlag || this.activeTab !== 'equipment' || !this.state) return;
    const targetEl = e.target as HTMLElement | null;
    if (!targetEl) return;

    const inspectEl = targetEl.closest<HTMLElement>('[data-inspect-kind]');
    if (inspectEl) {
      const ref = this.parseInspectElement(inspectEl);
      if (ref) {
        const nextHover = sameTarget(ref, this.selectedTarget) ? null : ref;
        if (!sameTarget(nextHover, this.hoveredTarget)) {
          this.hoveredTarget = nextHover;
          this.updateInspectPanelOnly();
        }
      }
      return;
    }

    // Never overwrite sticky selectedTarget when entering [data-role="inspect-panel"]
    // or leaving item tiles; revert any temporary hover preview back to selectedTarget.
    if (this.hoveredTarget) {
      this.hoveredTarget = null;
      this.updateInspectPanelOnly();
    }
  }

  private handleMouseLeave(): void {
    if (!this.openFlag || !this.hoveredTarget) return;
    this.hoveredTarget = null;
    this.updateInspectPanelOnly();
  }

  private parseInspectElement(el: HTMLElement): InspectTarget | null {
    const kind = el.dataset.inspectKind;
    const key = el.dataset.inspectKey;
    const source = el.dataset.inspectSource;
    if (!kind || !key) return null;
    if (kind === 'weapon') {
      return {
        kind: 'weapon',
        key,
        source:
          source === 'primary' || source === 'secondary' || source === 'bag' ? source : undefined,
      };
    }
    if (kind === 'relic') {
      return {
        kind: 'relic',
        key,
        source: source === 'slot0' || source === 'slot1' || source === 'bag' ? source : undefined,
      };
    }
    if (kind === 'consumable') {
      return { kind: 'consumable', key };
    }
    return null;
  }

  private targetExists(target: InspectTarget): boolean {
    if (!this.state) return false;
    const { player } = this.state;
    if (target.kind === 'weapon') return resolveWeapon(player, target.key) !== null;
    if (target.kind === 'relic') return resolveRelic(player, target.key) !== null;
    const stack = player.consumables.find((c) => c.id === target.key && c.count > 0);
    return Boolean(stack && lookupConsumable(stack.id));
  }

  private ensureValidSelection(): void {
    if (!this.state) {
      this.selectedTarget = null;
      return;
    }
    if (this.selectedTarget && this.targetExists(this.selectedTarget)) {
      return;
    }
    const { player } = this.state;
    const firstBagWeapon = player.weaponsInventory[0];
    if (firstBagWeapon) {
      this.selectedTarget = { kind: 'weapon', key: getWeaponKey(firstBagWeapon), source: 'bag' };
      return;
    }
    const firstBagRelic = player.relicsInventory[0];
    if (firstBagRelic) {
      this.selectedTarget = { kind: 'relic', key: getRelicKey(firstBagRelic), source: 'bag' };
      return;
    }
    const firstConsumable = player.consumables.find((c) => c.count > 0 && lookupConsumable(c.id));
    if (firstConsumable) {
      this.selectedTarget = { kind: 'consumable', key: firstConsumable.id };
      return;
    }
    this.selectedTarget = {
      kind: 'weapon',
      key: getWeaponKey(player.primaryWeapon),
      source: 'primary',
    };
  }

  private syncSelectedClasses(): void {
    const nodes = this.backdrop.querySelectorAll<HTMLElement>('[data-inspect-kind]');
    nodes.forEach((node) => {
      const ref = this.parseInspectElement(node);
      if (sameTarget(ref, this.selectedTarget)) {
        node.classList.add('is-selected');
      } else {
        node.classList.remove('is-selected');
      }
    });
  }

  private updateInspectPanelOnly(): void {
    if (!this.state) return;
    const container = this.backdrop.querySelector<HTMLElement>('[data-role="inspect-panel"]');
    if (!container) return;
    container.innerHTML = renderInspectPanelInner({
      state: this.state,
      selectedTarget: this.selectedTarget,
      hoveredTarget: this.hoveredTarget,
      pendingSalvageConfirm: this.pendingSalvageConfirm,
    });
  }

  private captureScrollPositions(): Map<string, number> {
    const map = new Map<string, number>();
    this.backdrop.querySelectorAll<HTMLElement>('[data-scroll-key]').forEach((el) => {
      const key = el.dataset.scrollKey;
      if (key) map.set(key, el.scrollTop);
    });
    return map;
  }

  private restoreScrollPositions(saved: Map<string, number>): void {
    this.backdrop.querySelectorAll<HTMLElement>('[data-scroll-key]').forEach((el) => {
      const key = el.dataset.scrollKey;
      if (!key) return;
      const top = saved.get(key);
      if (typeof top === 'number') {
        el.scrollTop = top;
      }
    });
  }

  private render(): void {
    if (!this.state) return;
    const scrollPositions = this.captureScrollPositions();
    const s = this.state;

    const bodyHtml =
      this.activeTab === 'equipment'
        ? renderEquipmentTab({
            state: s,
            activeFilter: this.activeFilter,
            sortMode: this.sortMode,
            selectedTarget: this.selectedTarget,
            hoveredTarget: this.hoveredTarget,
            pendingSalvageConfirm: this.pendingSalvageConfirm,
          })
        : this.activeTab === 'character'
          ? renderCharacterTab(s)
          : renderLoreTab(s);

    this.backdrop.innerHTML = renderModalShell(s, this.activeTab, bodyHtml);
    this.restoreScrollPositions(scrollPositions);
  }
}
