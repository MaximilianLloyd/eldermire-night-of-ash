import { RARITY_COLORS } from '../../game/config';
import { getWeaponIconSvg } from '../../game/weapons';
import type { ActiveBuff, PlayerCombatState, WeaponDef } from '../../game/types';
import {
  RARITY_CLASSES,
  clamp,
  createEl,
  formatElementTag,
  hexNumberToCss,
  type BuffDomNode,
  type HudDomRefs,
  type WeaponCardNodes,
} from './types';

export class HudVitalsAndLoadoutUpdater {
  private readonly buffNodes = new Map<string, BuffDomNode>();

  private lastLevel = -1;
  private lastSkillPoints = -1;
  private lastStance = '';
  private lastHpText = '';
  private lastHpPct = -1;
  private lastLowHp = false;
  private lastStamText = '';
  private lastStamPct = -1;
  private lastXpText = '';
  private lastXpPct = -1;

  public updateVitals(dom: HudDomRefs, player: PlayerCombatState): void {
    if (player.level !== this.lastLevel) {
      this.lastLevel = player.level;
      dom.levelValueEl.textContent = String(player.level);
    }

    if (player.skillPoints !== this.lastSkillPoints) {
      this.lastSkillPoints = player.skillPoints;
      const hasPts = player.skillPoints > 0;
      dom.crestWrapEl.classList.toggle('has-skill-points', hasPts);
      dom.levelUpBadgeEl.classList.toggle('hidden', !hasPts);
      dom.crestWrapEl.title = hasPts
        ? `${player.skillPoints} Attribute Point${player.skillPoints > 1 ? 's' : ''} Available — Press [I]`
        : '';
    }

    let stance = '';
    let stanceClass = 'hud-stance-tag';
    if (player.isParryWindow) {
      stance = 'PARRY';
      stanceClass = 'hud-stance-tag stance-parry';
    } else if (player.isBlocking) {
      stance = 'GUARD';
      stanceClass = 'hud-stance-tag stance-block';
    } else if (player.firstPerson) {
      stance = '1ST VIEW';
    }
    if (stance !== this.lastStance) {
      this.lastStance = stance;
      dom.stanceTagEl.textContent = stance;
      dom.stanceTagEl.className = stanceClass;
    }

    // HP Bar + Trail
    const safeMaxHp = Math.max(1, player.maxHp);
    const safeHp = clamp(player.hp, 0, safeMaxHp);
    const hpPct = Math.round((safeHp / safeMaxHp) * 1000) / 10;
    const hpText = `${Math.ceil(safeHp)} / ${Math.ceil(safeMaxHp)}`;
    const isLowHp = safeHp > 0 && safeHp / safeMaxHp <= 0.28;

    if (hpText !== this.lastHpText) {
      this.lastHpText = hpText;
      dom.hpNumEl.textContent = hpText;
    }
    if (hpPct !== this.lastHpPct) {
      const healed = this.lastHpPct >= 0 && hpPct > this.lastHpPct;
      this.lastHpPct = hpPct;
      const pctStr = `${hpPct}%`;
      dom.hpFillEl.style.width = pctStr;
      if (healed) {
        dom.hpTrailEl.style.transition = 'none';
        dom.hpTrailEl.style.width = pctStr;
        void dom.hpTrailEl.offsetWidth;
        dom.hpTrailEl.style.transition = '';
      } else {
        dom.hpTrailEl.style.width = pctStr;
      }
    }
    if (isLowHp !== this.lastLowHp) {
      this.lastLowHp = isLowHp;
      dom.hpFillEl.classList.toggle('low-hp', isLowHp);
    }

    // Stamina Bar
    const safeMaxStam = Math.max(1, player.maxStamina);
    const safeStam = clamp(player.stamina, 0, safeMaxStam);
    const stamPct = Math.round((safeStam / safeMaxStam) * 1000) / 10;
    const stamText = `${Math.floor(safeStam)} / ${Math.floor(safeMaxStam)}`;
    if (stamText !== this.lastStamText) {
      this.lastStamText = stamText;
      dom.stamNumEl.textContent = stamText;
    }
    if (stamPct !== this.lastStamPct) {
      this.lastStamPct = stamPct;
      dom.stamFillEl.style.width = `${stamPct}%`;
    }

    // Soul XP Bar
    const safeXpMax = Math.max(1, player.xpToNext);
    const safeXp = clamp(player.xp, 0, safeXpMax);
    const xpPct = Math.round((safeXp / safeXpMax) * 1000) / 10;
    const xpText = `${Math.floor(player.xp)} / ${Math.floor(safeXpMax)}`;
    if (xpText !== this.lastXpText) {
      this.lastXpText = xpText;
      dom.xpNumEl.textContent = xpText;
    }
    if (xpPct !== this.lastXpPct) {
      this.lastXpPct = xpPct;
      dom.xpFillEl.style.width = `${xpPct}%`;
    }
  }

  public updateBuffs(dom: HudDomRefs, buffs: ActiveBuff[]): void {
    const activeIds = new Set<string>();

    for (let i = 0; i < buffs.length; i++) {
      const buff = buffs[i];
      if (buff.remainingSec <= 0) continue;
      const key = `${buff.id}:${buff.type}`;
      activeIds.add(key);

      const secLeft = Math.max(1, Math.ceil(buff.remainingSec));
      let node = this.buffNodes.get(key);
      if (!node) {
        const chip = createEl('div', 'hud-buff-chip');
        const accentCss = hexNumberToCss(buff.color);
        chip.style.borderColor = accentCss;

        const dot = createEl('span', 'hud-buff-dot');
        dot.style.backgroundColor = accentCss;
        dot.style.boxShadow = `0 0 6px ${accentCss}`;
        chip.appendChild(dot);

        chip.appendChild(createEl('span', 'hud-buff-name', buff.name));
        const timerEl = createEl('span', 'hud-buff-timer', `${secLeft}s`);
        chip.appendChild(timerEl);

        dom.buffsRowEl.appendChild(chip);
        node = { el: chip, timerEl, lastSec: secLeft };
        this.buffNodes.set(key, node);
      } else if (node.lastSec !== secLeft) {
        node.lastSec = secLeft;
        node.timerEl.textContent = `${secLeft}s`;
      }
    }

    for (const [key, node] of this.buffNodes.entries()) {
      if (!activeIds.has(key)) {
        node.el.remove();
        this.buffNodes.delete(key);
      }
    }
  }

  public updateWeapons(dom: HudDomRefs, player: PlayerCombatState): void {
    const primaryActive = player.activeSlot === 0 || player.secondaryWeapon === null;
    this.syncWeaponCard(dom.weaponSlot0, player.primaryWeapon, primaryActive, 'PRIMARY');
    this.syncWeaponCard(dom.weaponSlot1, player.secondaryWeapon, !primaryActive, 'SECONDARY');
  }

  public updateConsumables(dom: HudDomRefs, player: PlayerCombatState): void {
    for (let i = 0; i < dom.consumableSlots.length; i++) {
      const slot = dom.consumableSlots[i];
      let count = 0;
      for (let j = 0; j < player.consumables.length; j++) {
        if (player.consumables[j].id === slot.consumableId) {
          count = player.consumables[j].count;
          break;
        }
      }
      if (count !== slot.lastCount) {
        slot.lastCount = count;
        slot.countEl.textContent = String(count);
        const empty = count <= 0;
        slot.slotEl.classList.toggle('is-empty', empty);
        if (slot.dynamic) {
          slot.slotEl.classList.toggle('hidden', empty);
        }
      }
    }
  }

  private syncWeaponCard(
    nodes: WeaponCardNodes,
    weapon: WeaponDef | null,
    isActive: boolean,
    slotLabel: string
  ): void {
    if (nodes.lastActive !== isActive) {
      nodes.lastActive = isActive;
      nodes.card.classList.toggle('is-active', isActive);
      nodes.card.classList.toggle('is-secondary', !isActive);
      nodes.slotTagEl.textContent = isActive ? `◆ ${slotLabel}` : '[X] SWAP';
    }

    const key = weapon
      ? `${weapon.id}|${weapon.instanceId ?? ''}|${weapon.name}|${weapon.rarity}|${weapon.stats.damage}|${weapon.stats.element}|${weapon.accentColor}`
      : '__EMPTY__';

    if (key === nodes.lastKey) return;
    nodes.lastKey = key;

    for (const r of RARITY_CLASSES) {
      nodes.card.classList.remove(`rarity-${r}`);
    }

    if (!weapon) {
      nodes.iconEl.innerHTML = '';
      nodes.iconEl.style.borderColor = '';
      nodes.nameEl.textContent = 'Empty Slot';
      nodes.nameEl.style.color = '#6c6558';
      nodes.metaEl.textContent = 'Equip in [I] Bag';
      return;
    }

    nodes.card.classList.add(`rarity-${weapon.rarity}`);
    const rarityHex = RARITY_COLORS[weapon.rarity] ?? '#b8b2a6';
    nodes.iconEl.style.borderColor = rarityHex;
    nodes.iconEl.innerHTML = getWeaponIconSvg(weapon);
    nodes.nameEl.textContent = weapon.name;
    nodes.nameEl.style.color = rarityHex;

    const elem = formatElementTag(weapon.stats.element);
    nodes.metaEl.textContent = elem
      ? `DMG ${Math.round(weapon.stats.damage)} · ${elem}`
      : `DMG ${Math.round(weapon.stats.damage)} · ${weapon.weaponClass.toUpperCase()}`;
  }
}
