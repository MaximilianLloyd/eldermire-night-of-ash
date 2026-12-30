import {
  evaluateBoonDeltaValue,
  type BoonDef,
  type BoonId,
  type BoonRarity,
} from '../game/progression/boonDefs';

export interface BoonDraftModalOptions {
  onSelect: (boonId: string) => void;
  onClose?: () => void;
  onOpenPending?: () => void;
}

const STYLE_ID = 'em-boon-draft-css';
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'] as const;

const RARITY_COLOR: Record<BoonRarity, [string, string]> = {
  common: ['#8a9ba8', '#8a9ba861'],
  rare: ['#6da8ff', '#6da8ff7a'],
  cursed: ['#d44a6a', '#d44a6a94'],
};

const SLOT_KEYS: Record<string, number> = { '1': 0, Digit1: 0, Numpad1: 0, '2': 1, Digit2: 1, Numpad2: 1, '3': 2, Digit3: 2, Numpad3: 2 };

// Path `d` strings (entries starting with `<` are raw SVG fragments) on a 48x48 viewBox.
const SIGILS: Record<BoonId, string> = {
  vampiric_edge: 'M24 6S12 20 12 29a12 12 0 0 0 24 0C36 20 24 6 24 6Zm-6 24a6 6 0 0 0 6 6',
  stormstep_roll: 'M27 6 13 25h10l-3 17 15-21H25l2-15Z',
  titan_cleave: 'M8 34A22 22 0 0 1 39 11M14 39 38 15M11 33l6 6',
  bloodlust_haste: 'M7 24h9l4-11 6 22 4-11h11m-6-5 6 5-6 5',
  ashen_thorns: 'M24 7 38 13v11c0 9-6 15-14 18-8-3-14-9-14-18V13l14-6Zm-6 15 6-6 6 6m-12 8 6-6 6 6',
  moonlit_greed: 'M29 9a15 15 0 1 0 10 25 12 12 0 1 1-10-25Zm1 11 4 5-4 5-4-5 4-5Z',
  phantom_echo: 'M18 11c-5 0-8 4-8 10v16l4-3 4 3 4-3V21m8-12c5 0 8 4 8 10v17l-4-3-4 3-4-3V19c0-6 2-10 4-10Z',
  stamina_well: '<path d="M10 19c6-6 12-6 18 0s12 6 10-2M8 29c7-6 14-6 20 0s10 5 12-1"/><circle cx="24" cy="11" r="3"/>',
  iron_bastion: 'M24 6 39 11v12c0 10-6 16-15 20-9-4-15-10-15-20V11l15-5Zm0 6v24M14 21h20',
  parry_executioner: 'M12 37 36 11M36 37 12 11M19 8h10l-5 8-5-8Z',
  ember_strikes: 'M25 6c4 8-3 11-1 18 2 4 6 2 7-2 5 6 4 19-7 20-10 1-14-9-9-19 2-4 5-9 10-17Z',
  rite_conduit: '<circle cx="24" cy="24" r="15"/><polygon points="24,10 36,31 12,31"/><circle cx="24" cy="24" r="3.5"/>',
  bouncy_momentum: 'M24 7v19m-8-11 8-8 8 8M9 32c4 5 10 8 15 8s11-3 15-8M14 37h20',
  predator_crit: '<circle cx="24" cy="24" r="13"/><path d="M24 6v7m0 22v7M6 24h7m22 0h7"/><circle cx="24" cy="24" r="3"/>',
  scavenger_luck: 'M24 8 37 18l-5 21H16l-5-21L24 8Zm-7 12h14M24 14v19',
  execution_rush: 'M9 17h19l-4-6M9 25h25l-5-6M9 33h30l-6-6',
  crimson_pact: 'M24 6 38 24 24 42 10 24 24 6Zm0 4-4 11 7 4-5 13',
  abyssal_ward: '<path d="M13 24c0-8 5-14 11-14s11 6 11 14c0 5-3 8-4 11v4H17v-4c-1-3-4-6-4-11Zm8 11v4m3-4v4m3-4v4"/><circle cx="20" cy="22" r="2.2"/><circle cx="28" cy="22" r="2.2"/>',
};

const toRoman = (n: number): string => ROMAN[n] ?? String(n);
const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (v: number, u: '%' | '' | 's'): string => `${v > 0 ? '+' : ''}${v}${u}`;

function renderDeltas(boon: BoonDef, rank: number): string {
  return boon.deltas
    .map((d) => {
      const next = evaluateBoonDeltaValue(d, rank + 1);
      const cls = d.isNegative ? 'bd-dr cur' : 'bd-dr';
      const val =
        rank <= 0
          ? fmt(next, d.unit)
          : `${fmt(evaluateBoonDeltaValue(d, rank), d.unit)} <span class="bd-ar">&rarr;</span> ${fmt(next, d.unit)}`;
      return `<li class="${cls}"><span class="bd-dl">${esc(d.label)}</span><span class="bd-dv">${val}</span></li>`;
    })
    .join('');
}

function renderSigil(boon: BoonDef): string {
  const raw = SIGILS[boon.iconKey] ?? SIGILS.rite_conduit;
  const inner = raw.startsWith('<') ? raw : `<path d="${raw}"/>`;
  return `<svg class="bd-svg" viewBox="0 0 48 48" stroke="${boon.accentColor}" aria-hidden="true">${inner}</svg>`;
}

function injectStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = `
.bd-ov{position:fixed;inset:0;z-index:68;display:none;padding:20px 16px;pointer-events:auto;background:radial-gradient(ellipse at 50% 34%,#221418c7,#06070af0 72%,#020204fa);backdrop-filter:blur(4px);font-family:'Palatino Linotype','Book Antiqua',Georgia,serif;color:#dfd6c3}
.bd-ov.open{display:flex;animation:bd-fade .2s ease-out both}
.bd-ov,.bd-key,.bd-med{align-items:center;justify-content:center}
.bd-box,.bd-hd,.bd-card,.bd-nw,.bd-dls{display:flex;flex-direction:column}
.bd-box{width:min(1020px,100%);max-height:94vh;overflow-y:auto;align-items:center;gap:16px;padding:20px 18px 15px;background:linear-gradient(180deg,#13100ef2,#0a0a0dfa);border:1px solid #4e4234;box-shadow:0 0 0 1px #171310,inset 0 0 0 2px #9a836229,0 24px 64px #000d}
.bd-hd{text-align:center;width:100%;align-items:center;gap:5px}
.bd-kick,.bd-pill,.bd-key,.bd-tag,.bd-rk,.bd-cn,.bd-dls,.bd-hint,.bd-def,.bd-badge{font-family:'Courier New',monospace}
.bd-kick,.bd-ttl,.bd-pill,.bd-tag,.bd-rk,.bd-def,.bd-badge{text-transform:uppercase}
.bd-kick{font-size:11px;letter-spacing:.26em;color:#d4a957;display:flex;align-items:center;gap:10px}
.bd-kick::before,.bd-kick::after{content:'';width:34px;height:1px;background:linear-gradient(90deg,transparent,#9a8362,transparent)}
.bd-ttl{font-size:clamp(22px,3vw,30px);font-weight:700;letter-spacing:.14em;color:#f1e4c6;text-shadow:0 2px 14px #d4a95742,0 2px 0 #080709}
.bd-sub{font-size:13px;color:#9e9584;letter-spacing:.04em}
.bd-pill{margin-top:2px;padding:2px 10px;font-size:11px;letter-spacing:.12em;color:#f2cf84;background:#8a6d382e;border:1px solid #d4a9576b}
.bd-grid{width:100%;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:15px}
.bd-card{position:relative;gap:10px;text-align:left;cursor:pointer;padding:15px 14px 13px;color:#dfd6c3;font-family:inherit;background:repeating-linear-gradient(180deg,#fff4dc05 0 2px,transparent 2px 5px),linear-gradient(180deg,#1d1915,#121114 54%,#0a090c);border:1.5px solid var(--rc);box-shadow:inset 0 0 22px #000a,0 0 18px -4px var(--rg),0 14px 28px #000a;transition:.16s;opacity:0;animation:bd-in .26s ease-out forwards;animation-delay:calc(var(--i,0)*60ms)}
.bd-card::before,.bd-card::after{content:'';position:absolute;width:10px;height:10px;border:1.5px solid var(--rc);pointer-events:none;opacity:.82}
.bd-card::before{top:5px;left:5px;border-right:0;border-bottom:0}
.bd-card::after{bottom:5px;right:5px;border-left:0;border-top:0}
.bd-card:hover,.bd-card:focus-visible,.bd-card.foc{outline:none;transform:translateY(-6px) scale(1.015);box-shadow:inset 0 0 24px #0007,0 0 28px 1px var(--rg),0 20px 36px #000c;filter:brightness(1.06)}
.bd-card.r-cursed{background:repeating-linear-gradient(135deg,#d44a6a0e 0 6px,transparent 6px 14px),linear-gradient(180deg,#231218,#140c10 56%,#0b0709);animation:bd-in .26s ease-out forwards,bd-pulse 2.5s ease-in-out .35s infinite}
.bd-top,.bd-dr,.bd-ft{display:flex;align-items:center;justify-content:space-between;gap:8px}
.bd-key{min-width:26px;height:24px;padding:0 6px;display:inline-flex;font-size:12px;font-weight:700;color:#f2cf84;background:#100e0d;border:1px solid #7d6747}
.bd-card:hover .bd-key,.bd-card.foc .bd-key{background:#342717;border-color:#f2cf84;color:#fff4d4}
.bd-tags{display:flex;gap:5px}
.bd-tag{font-size:10px;letter-spacing:.11em;padding:2px 6px;border:1px solid #9a836259;background:#08090cb8;color:#b5ab98}
.bd-tag.rar{color:var(--rc);border-color:var(--rc);font-weight:700}
.bd-emb{display:flex;align-items:center;gap:11px;padding:3px 0}
.bd-med{width:54px;height:54px;flex:0 0 54px;display:flex;background:radial-gradient(circle at 38% 32%,#ffffff12,#06070aeb 74%);border:1.5px solid var(--rc);box-shadow:inset 0 0 12px #000d,0 0 14px -2px var(--rg)}
.bd-svg{width:36px;height:36px;fill:none;stroke-width:2.1;stroke-linecap:round;stroke-linejoin:round;filter:drop-shadow(0 0 6px var(--rg))}
.bd-nw{min-width:0;gap:3px}
.bd-nm{font-size:17px;font-weight:700;letter-spacing:.05em;color:#f3ead5;line-height:1.18}
.bd-rk{font-size:11px;letter-spacing:.08em;color:#d4a957}
.bd-rk.new{color:#8dd1a3}
.bd-desc{font-size:13px;line-height:1.44;color:#cfc5b1;flex:1}
.bd-cn{font-size:11px;line-height:1.35;color:#f07e96;padding:6px 8px;background:#d44a6a1f;border-left:2px solid #d44a6a}
.bd-dls{list-style:none;gap:4px;padding:8px 9px;background:#050609b8;border:1px solid #6e5d4661}
.bd-dr{font-size:11.5px;color:#d8e6c8}
.bd-dr.cur{color:#f27c93}
.bd-dv{font-weight:700;white-space:nowrap}
.bd-dl{color:#b7ad9a;font-size:11px}
.bd-ar{color:#d4a957}
.bd-fl{font-size:11.5px;font-style:italic;color:#827a6d;border-top:1px solid #6e5d463d;padding-top:6px;line-height:1.3}
.bd-ft{width:100%;flex-wrap:wrap;padding-top:6px;border-top:1px solid #6e5d464d}
.bd-hint{font-size:11px;color:#9e9584;letter-spacing:.06em}
.bd-def{cursor:pointer;padding:7px 13px;font-size:11.5px;letter-spacing:.12em;color:#d5cbb7;background:#141214;border:1px solid #6e5d46;transition:.15s}
.bd-def:hover{background:#241e19;border-color:#d4a957;color:#f5e6c4}
.bd-badge{position:fixed;right:20px;bottom:86px;z-index:42;display:none;align-items:center;gap:8px;padding:8px 13px;cursor:pointer;pointer-events:auto;font-size:12px;letter-spacing:.1em;color:#f6e2b3;background:linear-gradient(180deg,#241418f0,#0e0a0cf5);border:1.5px solid #d44a6a;box-shadow:0 0 18px #d44a6a6b,0 6px 18px #000b;animation:bd-pulse 2.2s ease-in-out infinite}
.bd-badge.vis{display:inline-flex}
.bd-bcnt{padding:1px 6px;background:#d44a6a;color:#fff;font-weight:700;font-size:11px}
@keyframes bd-fade{from{opacity:0}to{opacity:1}}
@keyframes bd-in{from{opacity:0;transform:translateY(14px) scale(.97)}to{opacity:1;transform:none}}
@keyframes bd-pulse{0%,100%{box-shadow:0 0 18px -2px #d44a6a73,0 14px 28px #000b}50%{box-shadow:0 0 30px 2px #d44a6abd,0 14px 28px #000b}}
@media (max-width:820px){.bd-grid{grid-template-columns:1fr}.bd-box{padding:15px 12px}}
`;
  document.head.appendChild(s);
}

export class BoonDraftModal {
  private readonly callbacks: BoonDraftModalOptions;
  private readonly root: HTMLDivElement;
  private readonly badge: HTMLButtonElement;
  private openState = false;
  private choices: BoonDef[] = [];
  private focusedIdx = -1;
  private pendingDrafts = 0;
  private disposed = false;

  constructor(options: BoonDraftModalOptions) {
    this.callbacks = options;
    injectStyles();

    const mount = document.getElementById('ui-root') ?? document.body;
    this.root = document.createElement('div');
    this.root.className = 'bd-ov';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Claim a Cursed Boon');
    this.root.addEventListener('click', this.onRootClick);
    mount.appendChild(this.root);

    this.badge = document.createElement('button');
    this.badge.type = 'button';
    this.badge.className = 'bd-badge';
    this.badge.addEventListener('click', this.onBadgeClick);
    mount.appendChild(this.badge);

    window.addEventListener('keydown', this.onKeyDown, true);
  }

  public open(choices: BoonDef[], owned: Record<string, number>, level: number, pendingDrafts?: number): void {
    if (this.disposed || choices.length === 0) return;
    if (typeof document !== 'undefined' && document.pointerLockElement) document.exitPointerLock?.();
    this.choices = choices.slice(0, 3);
    this.focusedIdx = -1;
    if (typeof pendingDrafts === 'number') this.pendingDrafts = Math.max(0, Math.floor(pendingDrafts));
    this.render(owned, level);
    this.openState = true;
    this.root.classList.add('open');
    this.syncBadge();
  }

  public close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.choices = [];
    this.focusedIdx = -1;
    this.root.classList.remove('open');
    this.root.innerHTML = '';
    this.syncBadge();
  }

  public isOpen(): boolean { return this.openState; }
  public setPendingDrafts(count: number): void { this.pendingDrafts = Math.max(0, Math.floor(count)); this.syncBadge(); }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.close();
    window.removeEventListener('keydown', this.onKeyDown, true);
    this.root.remove();
    this.badge.remove();
  }

  private render(owned: Record<string, number>, level: number): void {
    const pending =
      this.pendingDrafts > 1 ? `<div class="bd-pill">${this.pendingDrafts} Offerings Queued</div>` : '';

    const cards = this.choices
      .map((boon, i) => {
        const rank = Math.max(0, Math.floor(owned[boon.id] ?? 0));
        const [color, glow] = RARITY_COLOR[boon.rarity];
        const rk =
          rank === 0
            ? `NEW &middot; Rank I / ${toRoman(boon.maxRank)}`
            : `Rank ${toRoman(rank)} &rarr; ${toRoman(rank + 1)} / ${toRoman(boon.maxRank)}`;
        const cn = boon.curseNote ? `<div class="bd-cn">${esc(boon.curseNote)}</div>` : '';

        return `<button type="button" class="bd-card r-${boon.rarity}" data-i="${i}" style="--rc:${color};--rg:${glow};--i:${i}">
<div class="bd-top"><span class="bd-key">[${i + 1}]</span><div class="bd-tags"><span class="bd-tag">${boon.category}</span><span class="bd-tag rar">${boon.rarity}</span></div></div>
<div class="bd-emb"><div class="bd-med">${renderSigil(boon)}</div><div class="bd-nw"><div class="bd-nm">${esc(boon.name)}</div><div class="bd-rk${rank === 0 ? ' new' : ''}">${rk}</div></div></div>
<p class="bd-desc">${esc(boon.description)}</p>${cn}
<ul class="bd-dls">${renderDeltas(boon, rank)}</ul>
<div class="bd-fl">&ldquo;${esc(boon.flavor)}&rdquo;</div>
</button>`;
      })
      .join('');

    this.root.innerHTML = `<div class="bd-box">
<header class="bd-hd"><div class="bd-kick">Vessel Ascended &middot; Level ${Math.max(1, Math.floor(level))}</div><h2 class="bd-ttl">Claim a Cursed Boon</h2><p class="bd-sub">Select one dark blessing to bind into your ash-stained bloodline</p>${pending}</header>
<div class="bd-grid">${cards}</div>
<footer class="bd-ft"><span class="bd-hint">[1] [2] [3] Quick-Select &middot; Click Card &middot; [Esc] Defer</span><button type="button" class="bd-def" data-defer="1">Defer Ritual [Esc]</button></footer>
</div>`;
  }

  private pick(idx: number): void {
    const chosen = this.openState ? this.choices[idx] : undefined;
    if (!chosen) return;
    this.close();
    this.callbacks.onSelect(chosen.id);
  }

  private defer(): void {
    if (!this.openState) return;
    this.close();
    this.callbacks.onClose?.();
  }

  private focusCard(idx: number): void {
    this.focusedIdx = idx;
    this.root.querySelectorAll<HTMLButtonElement>('[data-i]').forEach((c, i) => c.classList.toggle('foc', i === idx));
  }

  private syncBadge(): void {
    // Pending boon pill is rendered by HudController top-left to avoid overlapping the Rite HUD
    this.badge.classList.remove('vis');
  }

  private readonly onRootClick = (e: MouseEvent): void => {
    const el = e.target as HTMLElement | null;
    const card = el?.closest<HTMLButtonElement>('[data-i]');
    if (card) this.pick(Number(card.dataset.i));
    else if (el?.closest('[data-defer]')) this.defer();
  };

  private readonly onBadgeClick = (): void => {
    if (!this.openState && this.pendingDrafts > 0) this.callbacks.onOpenPending?.();
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!this.openState || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    const stop = () => { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); };
    const slot = SLOT_KEYS[e.key] ?? SLOT_KEYS[e.code];
    if (slot !== undefined) { stop(); this.pick(slot); }
    else if (e.key === 'Escape') { stop(); this.defer(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      stop();
      const len = this.choices.length;
      if (len) this.focusCard(this.focusedIdx < 0 ? 0 : (this.focusedIdx + (e.key === 'ArrowRight' ? 1 : -1) + len) % len);
    } else if (e.key === 'Enter' && this.focusedIdx >= 0) { stop(); this.pick(this.focusedIdx); }
  };
}
