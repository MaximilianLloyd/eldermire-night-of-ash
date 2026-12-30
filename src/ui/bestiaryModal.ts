import {
  BESTIARY_ENTRIES,
  BESTIARY_TROPHY_COUNT,
  ELEMENT_BADGE_META,
  type BestiaryCategory,
  type BestiaryEntry,
} from './bestiaryData';

export type BestiaryFilterTab = 'all' | 'creature' | 'boss' | 'horror';

const STYLE_ID = 'eldermire-bestiary-modal-styles';
const ROMAN = ['I', 'II', 'III', 'IV', 'V'] as const;

const FILTER_TABS: ReadonlyArray<{ id: BestiaryFilterTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'creature', label: 'Creatures' },
  { id: 'boss', label: 'Bosses' },
  { id: 'horror', label: 'Horrors' },
];

const CAT_LABELS: Record<BestiaryCategory, string> = {
  creature: 'Creature',
  boss: 'Arena Boss',
  horror: 'Night-Horror',
};

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function injectStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = `.bst-modal{display:none;z-index:520}.bst-modal.is-open{display:flex}
.bst-shell{width:min(1040px,95vw);height:min(716px,90vh);display:flex;flex-direction:column;padding:18px 20px 14px;overflow:hidden}
.bst-hright,.bst-tags{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.bst-tbox{display:flex;flex-direction:column;gap:5px;padding:6px 12px;background:rgba(8,9,14,.9);border:1px solid var(--bronze-mid);box-shadow:inset 0 0 12px rgba(0,0,0,.85)}
.bst-trow,.bst-tbar,.bst-foot{display:flex;align-items:center;justify-content:space-between;gap:10px}
.bst-trow{font:700 11px var(--font-mono)}.bst-tlbl{color:var(--gold-bright)}.bst-tmeta{color:var(--ink-muted);font-size:10px}
.bst-pips,.bst-tabs{display:flex;gap:5px}
.bst-pip{width:9px;height:9px;transform:rotate(45deg);border:1px solid var(--bronze-mid);background:#100f13}
.bst-pip.is-boss.is-slain{border-color:#ffe8a8;background:linear-gradient(135deg,#ffe294,#c98a32);box-shadow:0 0 8px rgba(242,207,132,.8)}
.bst-pip.is-horror{border-color:rgba(180,92,132,.72)}
.bst-pip.is-horror.is-slain{border-color:#ffb8d0;background:linear-gradient(135deg,#ff6478,#a944e6);box-shadow:0 0 9px rgba(235,76,128,.85)}
.bst-tbar{align-items:flex-end;border-bottom:1px solid var(--bronze-mid)}
.bst-tcnt{font:400 10px var(--font-mono);margin-left:6px;opacity:.78}
.bst-sum{font:400 11px var(--font-mono);color:var(--ink-muted);padding-bottom:7px}.bst-sum strong{color:var(--ink-parchment)}
.bst-body{display:grid;grid-template-columns:338px 1fr;gap:16px;flex:1;min-height:0;margin-top:14px}
.bst-list{display:flex;flex-direction:column;gap:6px;overflow-y:auto;padding-right:6px}
.bst-row{display:flex;align-items:center;gap:10px;width:100%;padding:8px 10px;text-align:left;color:var(--ink-parchment);background:rgba(8,10,14,.88);border:1px solid var(--bronze-dark);cursor:pointer;transition:border-color .14s,background .14s}
.bst-row:hover{border-color:var(--bronze-light);background:rgba(24,22,24,.92)}
.bst-row.is-sel{border-color:var(--gold-antique);background:linear-gradient(90deg,rgba(56,44,26,.56),rgba(16,15,20,.94));box-shadow:inset 2px 0 0 var(--gold-bright)}
.bst-row.is-lock{opacity:.72}
.bst-thumb,.bst-emblem{position:relative;flex-shrink:0;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 40%,rgba(44,38,40,.55),#06070a 80%)}
.bst-thumb{width:40px;height:40px;border:1px solid var(--bronze-dark)}.bst-thumb svg{width:30px;height:30px}
.bst-emblem{width:96px;height:96px;border:2px solid var(--bronze-mid);box-shadow:inset 0 0 18px rgba(0,0,0,.92),0 4px 16px rgba(0,0,0,.8)}.bst-emblem svg{width:72px;height:72px}
.bst-row.is-lock .bst-thumb svg,.bst-emblem.is-lock svg{color:#12141b!important;filter:drop-shadow(0 0 4px rgba(154,131,98,.38))}
.bst-rq,.bst-eq{position:absolute;font:700 13px var(--font-serif);color:var(--gold-antique);text-shadow:0 2px 8px #000}.bst-eq{font-size:26px}
.bst-rinfo,.bst-hcopy{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.bst-rname{font:600 13px var(--font-serif);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bst-rmeta{display:flex;align-items:center;gap:6px;font:400 9.5px var(--font-mono);text-transform:uppercase;color:var(--ink-muted)}
.bst-cpill{padding:1px 4px;border:1px solid var(--bronze-dark);background:rgba(18,16,15,.85)}
.bst-cpill.cat-boss{color:var(--gold-bright);border-color:rgba(212,169,87,.6)}
.bst-cpill.cat-horror{color:#ff8aa4;border-color:rgba(226,78,118,.65);background:rgba(42,10,22,.72)}
.bst-rkills{font:700 10px var(--font-mono);color:var(--gold-antique);white-space:nowrap}.bst-rkills.is-zero{color:var(--ink-faint);font-weight:400}
.bst-detail{display:flex;flex-direction:column;gap:12px;padding:16px 18px;overflow-y:auto;background:linear-gradient(180deg,rgba(16,15,19,.92),rgba(8,9,13,.95));border:1px solid var(--bronze-mid);box-shadow:inset 0 0 24px rgba(0,0,0,.75)}
.bst-hero{display:flex;align-items:center;gap:16px}
.bst-tag{font:700 10px var(--font-mono);letter-spacing:.08em;text-transform:uppercase;padding:2px 7px;border:1px solid var(--bronze-mid);background:rgba(16,15,19,.9);color:var(--ink-parchment)}
.bst-tag.is-stamp{color:var(--gold-bright);border-color:var(--gold-antique);background:rgba(54,40,18,.65)}
.bst-hname{font:700 22px var(--font-serif);letter-spacing:.08em;text-transform:uppercase;text-shadow:0 2px 8px #000}
.bst-hsub{font:italic 13px var(--font-serif);color:var(--gold-antique)}
.bst-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.bst-scard{padding:8px 10px;background:rgba(7,8,12,.86);border:1px solid var(--bronze-dark)}
.bst-sk{font:400 9px var(--font-mono);letter-spacing:.12em;text-transform:uppercase;color:var(--ink-muted);margin-bottom:3px}
.bst-sv{font:600 13px var(--font-serif)}
.bst-stitle{font:700 11px var(--font-serif);letter-spacing:.16em;text-transform:uppercase;color:var(--gold-antique);margin-bottom:6px}
.bst-ebadge{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;font:700 11px var(--font-mono);letter-spacing:.06em;text-transform:uppercase;border:1px solid currentColor}
.bst-drop{padding:4px 9px;font-size:11.5px;background:rgba(20,18,16,.9);border:1px solid var(--bronze-mid)}
.bst-lore{padding:12px 14px;background:rgba(6,7,11,.88);border:1px solid var(--bronze-dark);border-left:3px solid var(--bronze-mid);font-size:13.5px;line-height:1.6;color:#d6cebd}
.bst-tactic{padding:9px 12px;background:rgba(30,24,15,.52);border:1px solid rgba(154,131,98,.55);font-size:12px;line-height:1.45;color:#e6d5b3}
.bst-tactic strong{color:var(--gold-bright);letter-spacing:.08em;text-transform:uppercase;font-size:10.5px;margin-right:6px}
.bst-sealed{padding:16px;text-align:center;font-style:italic;font-size:13px;line-height:1.6;color:var(--ink-muted);background:rgba(6,7,11,.84);border:1px dashed var(--bronze-mid)}
.bst-foot{padding-top:10px;margin-top:10px;border-top:1px solid var(--bronze-dark);font:400 10.5px var(--font-mono);color:var(--ink-muted)}
@media(max-width:820px){.bst-body{grid-template-columns:1fr}.bst-list{max-height:220px}}`;
  document.head.appendChild(s);
}

export class BestiaryModal {
  private readonly onClose: () => void;
  private readonly backdrop: HTMLDivElement;
  private readonly els: {
    tLbl: HTMLSpanElement; tMeta: HTMLSpanElement; pips: HTMLDivElement;
    tabs: HTMLDivElement; sum: HTMLDivElement; list: HTMLDivElement; detail: HTMLDivElement;
  };
  private openFlag = false;
  private activeTab: BestiaryFilterTab = 'all';
  private selectedId: string = BESTIARY_ENTRIES[0].id;
  private killCounts: Record<string, number> = {};
  private defeatedSet = new Set<string>();
  private encounteredSet = new Set<string>();
  private readonly boundKeyDown: (e: KeyboardEvent) => void;

  constructor(root: HTMLElement, onClose: () => void) {
    injectStyles();
    this.onClose = onClose;

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'gothic-modal bst-modal';
    this.backdrop.innerHTML = `<div class="gothic-panel bst-shell">
      <div class="gothic-header">
        <div><div class="gothic-title">Bestiary of Eldermire</div><div class="gothic-subtitle">Tome of Creatures, Arena Bosses &amp; Night-Horrors</div></div>
        <div class="bst-hright">
          <div class="bst-tbox"><div class="bst-trow"><span class="bst-tlbl"></span><span class="bst-tmeta"></span></div><div class="bst-pips"></div></div>
          <button type="button" class="gothic-btn gothic-btn-sm bst-close">Close [B]</button>
        </div>
      </div>
      <div class="bst-tbar"><div class="bst-tabs"></div><div class="bst-sum"></div></div>
      <div class="bst-body"><div class="bst-list"></div><div class="bst-detail"></div></div>
      <div class="bst-foot"><span>[↑/↓] Browse · [1-4] Filter</span><span>[B / Esc] Close</span></div>
    </div>`;

    const q = <T extends HTMLElement>(sel: string): T => this.backdrop.querySelector(sel) as T;
    q('.bst-shell').addEventListener('click', (e) => e.stopPropagation());
    q('.bst-close').addEventListener('click', () => this.requestClose());
    this.backdrop.addEventListener('click', () => this.requestClose());
    this.els = {
      tLbl: q('.bst-tlbl'), tMeta: q('.bst-tmeta'), pips: q('.bst-pips'),
      tabs: q('.bst-tabs'), sum: q('.bst-sum'), list: q('.bst-list'), detail: q('.bst-detail'),
    };
    root.appendChild(this.backdrop);
    this.boundKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);
  }

  public isOpen(): boolean {
    return this.openFlag;
  }

  public open(
    killCounts: Record<string, number>,
    defeatedBosses: string[],
    encounteredIds?: ReadonlyArray<string>
  ): void {
    this.killCounts = { ...killCounts };
    this.defeatedSet = new Set(defeatedBosses);
    this.encounteredSet = new Set(encounteredIds ?? []);

    if (!this.openFlag) {
      this.openFlag = true;
      this.backdrop.classList.add('is-open');
      window.addEventListener('keydown', this.boundKeyDown, true);
    }
    this.render();
  }

  public close(): void {
    if (!this.openFlag) return;
    this.openFlag = false;
    this.backdrop.classList.remove('is-open');
    window.removeEventListener('keydown', this.boundKeyDown, true);
  }

  public dispose(): void {
    this.close();
    this.backdrop.remove();
  }

  private requestClose(): void {
    if (!this.openFlag) return;
    this.close();
    this.onClose();
  }

  private slainOf(e: BestiaryEntry): number {
    const n = Math.max(0, Math.floor(this.killCounts[e.id] ?? 0));
    return this.defeatedSet.has(e.id) ? Math.max(n, 1) : n;
  }

  private discoveredOf(e: BestiaryEntry): boolean {
    return this.slainOf(e) > 0 || this.defeatedSet.has(e.id) || this.encounteredSet.has(e.id);
  }

  private filtered(): BestiaryEntry[] {
    return this.activeTab === 'all'
      ? [...BESTIARY_ENTRIES]
      : BESTIARY_ENTRIES.filter((e) => e.category === this.activeTab);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.openFlag) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.key === 'Escape' || e.key === 'b' || e.key === 'B') {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      this.requestClose();
      return;
    }
    if (e.key >= '1' && e.key <= '4') {
      const tab = FILTER_TABS[Number(e.key) - 1];
      if (tab) {
        e.preventDefault();
        this.activeTab = tab.id;
        this.render();
      }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const list = this.filtered();
      if (!list.length) return;
      e.preventDefault();
      const idx = list.findIndex((x) => x.id === this.selectedId);
      this.selectedId = list[(idx + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length].id;
      this.renderBody(list);
    }
  }

  private render(): void {
    const trophies = BESTIARY_ENTRIES.filter((e) => e.isTrophy);
    const bossesSlain = trophies.filter((e) => this.slainOf(e) > 0).length;
    const discovered = BESTIARY_ENTRIES.filter((e) => this.discoveredOf(e)).length;
    const totalSlain = BESTIARY_ENTRIES.reduce((acc, e) => acc + this.slainOf(e), 0);

    this.els.tLbl.textContent = `Bosses Slain: ${bossesSlain} / ${BESTIARY_TROPHY_COUNT}`;
    this.els.tMeta.textContent = `Codex ${discovered}/${BESTIARY_ENTRIES.length}`;
    this.els.pips.innerHTML = trophies
      .map((e) => {
        const slain = this.slainOf(e) > 0;
        const kind = e.category === 'horror' ? 'is-horror' : 'is-boss';
        return `<span class="bst-pip ${kind}${slain ? ' is-slain' : ''}" title="${esc(slain ? `${e.name} (Slain)` : 'Undefeated Trophy')}"></span>`;
      })
      .join('');
    this.els.sum.innerHTML = `Total Slain: <strong>${totalSlain}</strong>`;

    this.els.tabs.innerHTML = '';
    for (const tab of FILTER_TABS) {
      const items = tab.id === 'all' ? BESTIARY_ENTRIES : BESTIARY_ENTRIES.filter((e) => e.category === tab.id);
      const disc = items.filter((e) => this.discoveredOf(e)).length;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `gothic-tab${this.activeTab === tab.id ? ' active' : ''}`;
      btn.innerHTML = `${tab.label}<span class="bst-tcnt">${disc}/${items.length}</span>`;
      btn.addEventListener('click', () => {
        if (this.activeTab === tab.id) return;
        this.activeTab = tab.id;
        this.render();
      });
      this.els.tabs.appendChild(btn);
    }

    const list = this.filtered();
    if (!list.some((e) => e.id === this.selectedId) && list.length > 0) this.selectedId = list[0].id;
    this.renderBody(list);
  }

  private renderBody(list: BestiaryEntry[]): void {
    this.els.list.innerHTML = '';
    for (const e of list) {
      const disc = this.discoveredOf(e);
      const kills = this.slainOf(e);
      const row = document.createElement('button');
      row.type = 'button';
      row.className = `bst-row${e.id === this.selectedId ? ' is-sel' : ''}${disc ? '' : ' is-lock'}`;
      row.innerHTML = `<div class="bst-thumb" style="color:${disc ? e.accentColor : '#161820'}">${e.silhouetteSvg}${disc ? '' : '<span class="bst-rq">?</span>'}</div>
        <div class="bst-rinfo">
          <div class="bst-rname">${disc ? esc(e.name) : '???'}</div>
          <div class="bst-rmeta"><span class="bst-cpill cat-${e.category}">${CAT_LABELS[e.category]}</span><span>Tier ${ROMAN[e.threatTier - 1]}</span></div>
        </div>
        <div class="bst-rkills${kills ? '' : ' is-zero'}">${kills ? (e.isTrophy ? `SLAIN ×${kills}` : `Slain: ${kills}`) : '—'}</div>`;
      row.addEventListener('click', () => {
        this.selectedId = e.id;
        this.renderBody(list);
      });
      this.els.list.appendChild(row);
    }
    const active = list.find((e) => e.id === this.selectedId) ?? list[0];
    if (active) this.renderDetail(active);
  }

  private renderDetail(e: BestiaryEntry): void {
    const disc = this.discoveredOf(e);
    const kills = this.slainOf(e);
    const tier = ROMAN[e.threatTier - 1];
    const pips = '◆'.repeat(e.threatTier) + '◇'.repeat(5 - e.threatTier);

    if (!disc) {
      this.els.detail.innerHTML = `<div class="bst-hero">
          <div class="bst-emblem is-lock">${e.silhouetteSvg}<span class="bst-eq">???</span></div>
          <div class="bst-hcopy">
            <div class="bst-tags"><span class="bst-tag bst-cpill cat-${e.category}">${CAT_LABELS[e.category]}</span><span class="bst-tag">Threat Tier ${tier}</span><span class="bst-tag">Undiscovered</span></div>
            <div class="bst-hname">???</div><div class="bst-hsub">Uncharted Quarry of Eldermire</div>
          </div>
        </div><div class="gothic-divider"></div>
        <div class="bst-grid">
          <div class="bst-scard"><div class="bst-sk">Rumored Territory</div><div class="bst-sv">${esc(e.region)}</div></div>
          <div class="bst-scard"><div class="bst-sk">Threat Tier</div><div class="bst-sv">Tier ${tier} (${pips})</div></div>
          <div class="bst-scard"><div class="bst-sk">Tally Slain</div><div class="bst-sv mono">0</div></div>
        </div>
        <div class="bst-sealed">This folio remains dark and unsealed.<br/>Confront or slay this foe in <strong>${esc(e.region)}</strong> to reveal its weaknesses, drops, and chronicle.</div>`;
      return;
    }

    const w = ELEMENT_BADGE_META[e.weakness];
    const r = e.resistance ? ELEMENT_BADGE_META[e.resistance] : null;
    const drops = e.drops.map((d) => `<span class="bst-drop">${esc(d)}</span>`).join('');
    this.els.detail.innerHTML = `<div class="bst-hero">
        <div class="bst-emblem" style="color:${e.accentColor};border-color:${e.accentColor}">${e.silhouetteSvg}</div>
        <div class="bst-hcopy">
          <div class="bst-tags"><span class="bst-tag bst-cpill cat-${e.category}">${CAT_LABELS[e.category]}</span><span class="bst-tag">${e.isUndead ? 'Undead' : 'Living Blight'}</span><span class="bst-tag is-stamp">Slain: ${kills}</span></div>
          <div class="bst-hname">${esc(e.name)}</div><div class="bst-hsub">${esc(e.subtitle)}</div>
        </div>
      </div><div class="gothic-divider"></div>
      <div class="bst-grid">
        <div class="bst-scard"><div class="bst-sk">Region</div><div class="bst-sv">${esc(e.region)}</div></div>
        <div class="bst-scard"><div class="bst-sk">Threat Tier</div><div class="bst-sv">Tier ${tier} · <span style="color:${e.accentColor}">${pips}</span></div></div>
        <div class="bst-scard"><div class="bst-sk">Vitality / Soul Yield</div><div class="bst-sv mono">${e.baseHp} HP · ${e.xpReward} XP</div></div>
      </div>
      <div><div class="bst-stitle">Elemental Affinity</div><div class="bst-tags">
        <span class="bst-ebadge" style="color:${w.color};background:${w.bg}">${w.glyph} Weak to ${w.label}</span>
        ${r ? `<span class="bst-ebadge" style="color:${r.color};background:${r.bg};opacity:.84">${r.glyph} Resists ${r.label}</span>` : ''}
      </div></div>
      <div><div class="bst-stitle">Notable Drops</div><div class="bst-tags">${drops}</div></div>
      <div><div class="bst-stitle">Chronicle &amp; Lore</div><div class="bst-lore">${esc(e.lore)}</div></div>
      <div class="bst-tactic"><strong>Vigil Note:</strong>${esc(e.tacticHint)}</div>`;
  }
}
