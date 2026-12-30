import { BIOMES, RARITY_COLORS } from '../config';
import { CONSUMABLE_CATALOG, getItemIconSvg } from '../items';
import type { PlayerCombatState, WeaponDef } from '../types';
import { getWeaponIconSvg } from '../weapons';
import {
  MAX_WEAPON_UPGRADE,
  getNpcDialogue,
  getNpcPortraitSvg,
  hasClaimedGift,
  previewWeaponUpgrade,
  type NpcDefinition,
  type NpcId,
} from './npcData';
import type { NpcRuntime } from './npcManager';

export interface NpcModalContext {
  player: PlayerCombatState;
  brokenSealsCount: number;
  totalSealsCount: number;
  defeatedBosses: string[];
  claimedGifts: string[] | Set<string>;
}

export interface NpcModalCallbacks {
  onUpgradeWeapon: (instanceId: string, xpCost: number) => boolean | void;
  onForgeWeapon?: (weapon: WeaponDef, newLevel: number, xpCost: number) => void;
  onBuyConsumable: (consumableId: string, xpCost: number) => boolean | void;
  onClaimGift: (npcId: NpcId) => boolean | void;
  onClose: () => void;
  onUiClick?: () => void;
}

type ModalTab = 'dialogue' | 'forge' | 'shop';
const STYLE_ID = 'eldermire-npc-modal-styles';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function weaponKey(w: WeaponDef): string {
  return w.instanceId ?? w.id;
}

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = `.npc-panel{width:min(820px,94vw);max-height:min(86vh,720px);display:flex;flex-direction:column;padding:18px 20px;overflow:hidden}
.npc-hl{display:flex;align-items:center;gap:14px;min-width:0}
.npc-port{width:56px;height:56px;flex-shrink:0;display:flex;align-items:center;justify-content:center;background:#08090c;border:2px solid var(--npc-accent,var(--gold-antique));box-shadow:inset 0 0 12px rgba(0,0,0,.9)}
.npc-port svg{width:48px;height:48px;image-rendering:pixelated}
.npc-meta{display:flex;flex-direction:column;gap:3px;min-width:0}
.npc-hr{display:flex;align-items:center;gap:10px;flex-shrink:0}
.npc-xp{padding:5px 11px;font-family:var(--font-mono);font-size:12px;font-weight:700;color:#7ce8ff;background:rgba(13,26,34,.92);border:1px solid #3a8aa3}
.npc-quote{padding:9px 13px;margin-bottom:11px;font-style:italic;font-size:13.5px;line-height:1.5;color:var(--ink-parchment);background:rgba(6,7,11,.85);border:1px solid var(--bronze-dark);border-left:3px solid var(--npc-accent,var(--gold-antique))}
.npc-body{flex:1;overflow-y:auto;padding-right:4px;display:flex;flex-direction:column;gap:11px}
.npc-toast{padding:8px 12px;font:700 12px var(--font-mono);color:var(--gold-bright);background:rgba(48,34,14,.92);border:1px solid var(--gold-antique)}
.npc-lore{padding:14px 16px;display:flex;flex-direction:column;gap:9px}
.npc-h3{font-size:14px;letter-spacing:.12em;text-transform:uppercase;color:var(--npc-accent,var(--gold-antique))}
.npc-p{font-size:13.5px;line-height:1.6;color:var(--ink-parchment)}
.npc-hint{padding:10px 12px;background:rgba(12,15,22,.9);border:1px solid var(--bronze-mid);font-size:12.5px;line-height:1.55;color:#cfc7b6;white-space:pre-line}
.npc-ht{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--gold-bright);margin-bottom:4px}
.npc-gift{padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:14px;background:linear-gradient(90deg,rgba(36,28,16,.88),rgba(12,13,18,.92));border:1px solid var(--gold-dim)}
.npc-list{display:flex;flex-direction:column;gap:8px}
.npc-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px}
.npc-rl{display:flex;align-items:center;gap:12px;min-width:0;flex:1}
.npc-ico{width:44px;height:44px;flex-shrink:0;display:flex;align-items:center;justify-content:center;background:#08090c;border:1px solid var(--bronze-mid)}
.npc-ico svg{width:34px;height:34px;image-rendering:pixelated}
.npc-info{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1}
.npc-rt{display:flex;align-items:center;gap:7px;flex-wrap:wrap;font-size:14px;font-weight:600}
.npc-stats{display:flex;flex-wrap:wrap;gap:10px;font-family:var(--font-mono);font-size:11.5px;color:var(--ink-muted)}
.npc-up{color:#7ee8a3;font-weight:700}
.npc-desc{font-size:12px;color:var(--ink-muted);line-height:1.4}
.npc-ra{display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex-shrink:0}
.npc-own{font-family:var(--font-mono);font-size:10.5px;color:var(--ink-muted)}
.npc-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:11px;margin-top:11px;border-top:1px solid var(--bronze-dark)}
.npc-fh{font-size:11px;color:var(--ink-faint);letter-spacing:.08em;text-transform:uppercase}`;
  document.head.appendChild(el);
}

export class NpcModal {
  private readonly callbacks: NpcModalCallbacks;
  private readonly overlay: HTMLDivElement;

  private openState = false;
  private activeNpc: NpcDefinition | null = null;
  private context: NpcModalContext | null = null;
  private activeTab: ModalTab = 'dialogue';
  private feedbackText: string | null = null;
  private feedbackTimer = 0;
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;

  constructor(root: HTMLElement, callbacks: NpcModalCallbacks) {
    ensureStyles();
    this.callbacks = callbacks;
    this.overlay = document.createElement('div');
    this.overlay.className = 'gothic-modal hidden';
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-modal', 'true');
    root.appendChild(this.overlay);

    this.overlay.addEventListener('click', (ev) => this.handleClick(ev));
    this.onKeyDownBound = (ev: KeyboardEvent) => {
      if (this.openState && ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation();
        this.close();
      }
    };
    window.addEventListener('keydown', this.onKeyDownBound, true);
  }

  public isOpen(): boolean {
    return this.openState;
  }

  public getActiveNpc(): NpcDefinition | null {
    return this.activeNpc;
  }

  public open(npc: NpcRuntime | NpcDefinition, context: NpcModalContext): void {
    const def = 'def' in npc ? npc.def : npc;
    this.activeNpc = def;
    this.context = context;
    this.openState = true;
    this.feedbackText = null;
    this.activeTab = def.hasForge ? 'forge' : 'dialogue';
    this.overlay.classList.remove('hidden');
    this.render();
  }

  public close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.activeNpc = null;
    this.feedbackText = null;
    if (this.feedbackTimer) {
      window.clearTimeout(this.feedbackTimer);
      this.feedbackTimer = 0;
    }
    this.overlay.classList.add('hidden');
    this.overlay.innerHTML = '';
    this.callbacks.onClose();
  }

  public refresh(context: NpcModalContext): void {
    this.context = context;
    if (this.openState && this.activeNpc) this.render();
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.onKeyDownBound, true);
    this.overlay.remove();
  }

  private setFeedback(msg: string): void {
    this.feedbackText = msg;
    if (this.feedbackTimer) window.clearTimeout(this.feedbackTimer);
    this.feedbackTimer = window.setTimeout(() => {
      this.feedbackText = null;
      if (this.openState) this.render();
    }, 3200);
  }

  private collectWeapons(player: PlayerCombatState): Array<{ weapon: WeaponDef; slot?: string }> {
    const out: Array<{ weapon: WeaponDef; slot?: string }> = [];
    const seen = new Set<string>();
    const add = (w: WeaponDef | null | undefined, slot?: string) => {
      if (!w) return;
      const k = weaponKey(w);
      if (seen.has(k)) return;
      seen.add(k);
      out.push({ weapon: w, slot });
    };
    add(player.primaryWeapon, 'EQUIPPED I');
    add(player.secondaryWeapon, 'EQUIPPED II');
    for (const w of player.weaponsInventory) add(w);
    return out;
  }

  private carriedCount(player: PlayerCombatState, id: string): number {
    return player.consumables.find((c) => c.id === id)?.count ?? 0;
  }

  private handleClick(ev: MouseEvent): void {
    if (!this.openState || !this.activeNpc || !this.context) return;
    if (ev.target === this.overlay) {
      this.close();
      return;
    }
    const el = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-act]');
    if (!el) return;

    const act = el.dataset.act;
    this.callbacks.onUiClick?.();

    if (act === 'close') {
      this.close();
    } else if (act === 'tab') {
      const next = el.dataset.tab as ModalTab | undefined;
      if (next) {
        this.activeTab = next;
        this.render();
      }
    } else if (act === 'gift') {
      const res = this.callbacks.onClaimGift(this.activeNpc.id);
      if (res !== false) this.setFeedback(`✦ Received: ${this.activeNpc.gift?.title ?? 'Blessing'}`);
      this.render();
    } else if (act === 'upgrade') {
      const id = el.dataset.wid;
      if (!id) return;
      const match = this.collectWeapons(this.context.player).find((w) => weaponKey(w.weapon) === id);
      if (!match) return;
      const pv = previewWeaponUpgrade(match.weapon);
      if (pv.isMax || this.context.player.xp < pv.xpCost) return;
      const res = this.callbacks.onUpgradeWeapon(id, pv.xpCost);
      if (res !== false) {
        this.callbacks.onForgeWeapon?.(match.weapon, pv.nextLevel, pv.xpCost);
        this.setFeedback(`⚒ Anvil rings true! Tempered ${pv.nextName}!`);
      }
      this.render();
    } else if (act === 'buy') {
      const cid = el.dataset.cid;
      const cost = Number.parseInt(el.dataset.cost ?? '0', 10);
      if (!cid || !Number.isFinite(cost)) return;
      const def = CONSUMABLE_CATALOG[cid];
      if (!def || this.carriedCount(this.context.player, cid) >= def.maxStack || this.context.player.xp < cost) return;
      const res = this.callbacks.onBuyConsumable(cid, cost);
      if (res !== false) this.setFeedback(`✦ Purchased 1× ${def.name}`);
      this.render();
    }
  }

  private render(): void {
    const npc = this.activeNpc;
    const ctx = this.context;
    if (!npc || !ctx) return;

    const biomeName = BIOMES[npc.biome]?.name ?? npc.locationLabel;
    const tabs = npc.hasForge || npc.shopItems.length > 0 ? this.renderTabs(npc) : '';
    const body =
      this.activeTab === 'forge' && npc.hasForge
        ? this.renderForge(ctx.player)
        : this.activeTab === 'shop' && npc.shopItems.length > 0
          ? this.renderShop(npc, ctx.player)
          : this.renderDialogue(npc, ctx);
    const toast = this.feedbackText ? `<div class="npc-toast">${esc(this.feedbackText)}</div>` : '';

    this.overlay.innerHTML = `<div class="gothic-panel npc-panel" style="--npc-accent:${esc(npc.accentCss)}">
<div class="gothic-header">
  <div class="npc-hl">
    <div class="npc-port">${getNpcPortraitSvg(npc.id)}</div>
    <div class="npc-meta">
      <div class="gothic-title" style="color:${esc(npc.accentCss)}">${esc(npc.name)}</div>
      <div class="gothic-subtitle">${esc(npc.title)} · ${esc(biomeName)}</div>
    </div>
  </div>
  <div class="npc-hr">
    <div class="npc-xp">✦ ${Math.floor(ctx.player.xp).toLocaleString()} SOUL XP</div>
    <button type="button" class="gothic-btn gothic-btn-sm" data-act="close">Leave [ESC]</button>
  </div>
</div>
<div class="npc-quote">“${esc(npc.greeting)}”</div>
${tabs}
<div class="npc-body">${toast}${body}</div>
<div class="npc-foot">
  <span class="npc-fh">${esc(npc.locationLabel)} · Seals ${ctx.brokenSealsCount}/${ctx.totalSealsCount}</span>
  <button type="button" class="gothic-btn gothic-btn-sm" data-act="close">Close</button>
</div></div>`;
  }

  private renderTabs(npc: NpcDefinition): string {
    const tab = (id: ModalTab, label: string) =>
      `<button type="button" class="gothic-tab ${this.activeTab === id ? 'active' : ''}" data-act="tab" data-tab="${id}">${label}</button>`;
    const out: string[] = [];
    if (npc.hasForge) out.push(tab('forge', '⚒ Forge Weapons'));
    if (npc.shopItems.length > 0) out.push(tab('shop', npc.hasForge ? '⚗ Supplies' : '⚗ Swamp Wares'));
    out.push(tab('dialogue', '❖ Counsel & Lore'));
    return `<div class="gothic-tabs">${out.join('')}</div>`;
  }

  private renderDialogue(npc: NpcDefinition, ctx: NpcModalContext): string {
    const dlg = getNpcDialogue(npc.id, {
      brokenSealsCount: ctx.brokenSealsCount,
      totalSealsCount: ctx.totalSealsCount,
      defeatedBosses: ctx.defeatedBosses,
      claimedGifts: ctx.claimedGifts,
      playerLevel: ctx.player.level,
    });
    const ps = dlg.paragraphs.map((p) => `<p class="npc-p">${esc(p)}</p>`).join('');
    const hint = dlg.hintBody
      ? `<div class="npc-hint">${dlg.hintTitle ? `<div class="npc-ht">◆ ${esc(dlg.hintTitle)}</div>` : ''}<div>${esc(dlg.hintBody)}</div></div>`
      : '';
    let gift = '';
    if (npc.gift) {
      const claimed = hasClaimedGift(ctx.claimedGifts, npc.id);
      gift = `<div class="npc-gift">
<div><div class="npc-ht">${esc(npc.gift.title)}</div><div class="npc-desc">${esc(npc.gift.summary)}</div></div>
${claimed ? '<span class="gothic-badge">✦ Received</span>' : `<button type="button" class="gothic-btn gothic-btn-primary gothic-btn-sm" data-act="gift">${esc(npc.gift.buttonLabel)}</button>`}
</div>`;
    }
    return `<div class="gothic-panel-compact npc-lore"><div class="npc-h3">${esc(dlg.headline)}</div>${ps}${hint}</div>${gift}`;
  }

  private renderForge(player: PlayerCombatState): string {
    const list = this.collectWeapons(player);
    if (list.length === 0) {
      return '<div class="gothic-panel-compact npc-lore"><p class="npc-p">You carry no steel to reinforce.</p></div>';
    }
    const rows = list
      .map(({ weapon, slot }) => {
        const key = weaponKey(weapon);
        const pv = previewWeaponUpgrade(weapon);
        const col = RARITY_COLORS[weapon.rarity] ?? '#b8b2a6';
        const ok = !pv.isMax && player.xp >= pv.xpCost;
        const c1 = (weapon.stats.critChance * 100).toFixed(1);
        const c2 = (pv.nextCrit * 100).toFixed(1);
        const stats = pv.isMax
          ? `<span>DMG ${weapon.stats.damage}</span><span>POISE ${weapon.stats.poiseDamage}</span><span>CRIT ${c1}%</span><span class="npc-up">MASTERWORK +${MAX_WEAPON_UPGRADE}</span>`
          : `<span>DMG ${weapon.stats.damage} → <span class="npc-up">${pv.nextDamage}</span></span><span>POISE ${weapon.stats.poiseDamage} → <span class="npc-up">${pv.nextPoise}</span></span><span>CRIT ${c1}% → <span class="npc-up">${c2}%</span></span>`;
        const btn = pv.isMax
          ? `<button type="button" class="gothic-btn gothic-btn-sm" disabled>Maxed +${MAX_WEAPON_UPGRADE}</button>`
          : `<button type="button" class="gothic-btn gothic-btn-primary gothic-btn-sm" data-act="upgrade" data-wid="${esc(key)}" ${ok ? '' : 'disabled'}>⚒ Reinforce +${pv.nextLevel} (${pv.xpCost} XP)</button>`;
        return `<div class="gothic-slot rarity-${weapon.rarity} npc-row">
<div class="npc-rl"><div class="npc-ico rarity-${weapon.rarity}">${getWeaponIconSvg(weapon)}</div>
<div class="npc-info"><div class="npc-rt"><span style="color:${esc(col)}">${esc(weapon.name)}</span><span class="gothic-badge">+${pv.currentLevel}/${MAX_WEAPON_UPGRADE}</span>${slot ? `<span class="gothic-badge">${slot}</span>` : ''}</div>
<div class="npc-stats">${stats}</div></div></div>
<div class="npc-ra">${btn}</div></div>`;
      })
      .join('');
    return `<div class="npc-hint"><div class="npc-ht">⚒ Anvil Reinforcement (+1 to +${MAX_WEAPON_UPGRADE})</div><div>Each hammer-tempering increases Damage by +18%, Poise Damage by +10%, and Crit Chance by +1.5%.</div></div><div class="npc-list">${rows}</div>`;
  }

  private renderShop(npc: NpcDefinition, player: PlayerCombatState): string {
    const rows = npc.shopItems
      .map((item) => {
        const def = CONSUMABLE_CATALOG[item.consumableId];
        if (!def) return '';
        const owned = this.carriedCount(player, item.consumableId);
        const full = owned >= def.maxStack;
        const ok = !full && player.xp >= item.xpCost;
        const col = RARITY_COLORS[def.rarity] ?? '#b8b2a6';
        return `<div class="gothic-slot rarity-${def.rarity} npc-row">
<div class="npc-rl"><div class="npc-ico rarity-${def.rarity}">${getItemIconSvg(def.iconKey, def.accentColor)}</div>
<div class="npc-info"><div class="npc-rt"><span style="color:${esc(col)}">${esc(def.name)}</span>${item.tag ? `<span class="gothic-badge">${esc(item.tag)}</span>` : ''}</div>
<div class="npc-desc">${esc(def.effectSummary)}</div></div></div>
<div class="npc-ra"><span class="npc-own">Carried: ${owned} / ${def.maxStack}</span>
<button type="button" class="gothic-btn gothic-btn-primary gothic-btn-sm" data-act="buy" data-cid="${esc(item.consumableId)}" data-cost="${item.xpCost}" ${ok ? '' : 'disabled'}>${full ? 'Pack Full' : `Buy · ${item.xpCost} XP`}</button>
</div></div>`;
      })
      .join('');
    return `<div class="npc-list">${rows}</div>`;
  }
}
