export interface CombatJuiceHudState {
  essence: number;
  maxEssence: number;
  activeSpellName: string;
  activeSpellCost: number;
  activeSpellIconSvg: string;
  activeSpellColor: string;
  cooldownRatio: number;
  weatherLabel: string;
  comboCount: number;
  comboTimerRatio: number;
  comboBonusPct: number;
}

interface ComboRankSpec {
  id: string;
  title: string;
  color: string;
  glow: string;
}

interface WeatherVisualSpec {
  accent: string;
  border: string;
  svg: string;
}

const STYLE_ID = 'eldermire-combat-juice-hud-styles';

const WEATHER_VISUALS: Record<string, WeatherVisualSpec> = {
  'moonlit mist': {
    accent: '#a9cce8',
    border: 'rgba(148,186,224,.45)',
    svg: '<svg viewBox="0 0 18 18" fill="none"><path d="M11.8 2.6a6.2 6.2 0 1 0 3.6 10.7A5.2 5.2 0 0 1 11.8 2.6Z" fill="currentColor" opacity=".9"/><path d="M2 13.4h9.5M4.5 15.8h10.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" opacity=".75"/></svg>',
  },
  'night storm': {
    accent: '#7cd8ff',
    border: 'rgba(104,198,245,.52)',
    svg: '<svg viewBox="0 0 18 18" fill="none"><path d="M10.4 1.8 5.2 9.5h3.5l-1.3 6.7 5.8-8.2H9.5l.9-6.2Z" fill="currentColor"/></svg>',
  },
  'ashen snow': {
    accent: '#dfd2c0',
    border: 'rgba(206,188,164,.48)',
    svg: '<svg viewBox="0 0 18 18" fill="none"><path d="M9 2.2v13.6M3.1 5.6l11.8 6.8M14.9 5.6 3.1 12.4" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/><circle cx="9" cy="9" r="1.7" fill="currentColor"/></svg>',
  },
  'blood eclipse': {
    accent: '#f05460',
    border: 'rgba(232,72,86,.68)',
    svg: '<svg viewBox="0 0 18 18" fill="none"><circle cx="9" cy="9" r="5.6" stroke="currentColor" stroke-width="1.8"/><circle cx="9" cy="9" r="3.9" fill="#140608"/><path d="M9 1.3v1.6M9 15.1v1.6M1.3 9h1.6M15.1 9h1.6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>',
  },
};

const FALLBACK_WEATHER: WeatherVisualSpec = {
  accent: '#d4a957',
  border: 'rgba(154,131,98,.48)',
  svg: '<svg viewBox="0 0 18 18" fill="none"><path d="M9 2.5 14 9l-5 6.5L4 9 9 2.5Z" stroke="currentColor" stroke-width="1.4" fill="currentColor" fill-opacity=".28"/></svg>',
};

const DEFAULT_SPELL_SVG =
  '<svg viewBox="0 0 28 28" fill="none"><circle cx="14" cy="14" r="9.5" stroke="currentColor" stroke-width="1.6" opacity=".8"/><path d="M14 4.5 17.5 14 14 23.5 10.5 14 14 4.5Z" fill="currentColor" opacity=".85"/><circle cx="14" cy="14" r="2.4" fill="#eefbff"/></svg>';

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

function getComboRank(count: number): ComboRankSpec {
  if (count >= 15) return { id: 'sovereign', title: 'CURSED SOVEREIGN', color: '#e59eff', glow: 'rgba(196,108,255,.72)' };
  if (count >= 9) return { id: 'blood', title: 'BLOOD-DRUNK', color: '#ff5c69', glow: 'rgba(235,58,72,.68)' };
  if (count >= 5) return { id: 'oathbreaker', title: 'OATHBREAKER', color: '#ff9d4d', glow: 'rgba(245,132,52,.62)' };
  return { id: 'relentless', title: 'RELENTLESS', color: '#f2cf84', glow: 'rgba(212,169,87,.56)' };
}

function injectStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = `.cjh-root{position:fixed;inset:0;z-index:32;pointer-events:none;transition:opacity .22s}
.cjh-root.cjh-hidden{opacity:0;visibility:hidden}
.cjh-rite-cluster{position:fixed;right:18px;bottom:22px;display:flex;flex-direction:column;align-items:flex-end;gap:7px;max-width:316px}
.cjh-weather{display:inline-flex;align-items:center;gap:7px;padding:4px 10px 4px 8px;background:rgba(10,12,18,.9);border:1px solid var(--bronze-mid);box-shadow:0 3px 12px rgba(0,0,0,.78);font:600 10px var(--font-serif);letter-spacing:.14em;text-transform:uppercase;text-shadow:0 1px 3px #000;transition:border-color .25s,color .25s}
.cjh-weather.is-eclipse{background:linear-gradient(180deg,rgba(40,10,16,.93),rgba(14,5,8,.94));box-shadow:inset 0 0 10px rgba(232,64,80,.24),0 0 14px rgba(214,46,62,.3)}
.cjh-w-ico{width:15px;height:15px;flex-shrink:0;display:flex;filter:drop-shadow(0 0 4px currentColor)}
.cjh-w-ico svg,.cjh-s-ico svg{width:100%;height:100%;display:block}
.cjh-w-dot{width:4px;height:4px;transform:rotate(45deg);background:currentColor;opacity:.7}
.cjh-rite{display:flex;gap:11px;min-width:284px;padding:9px 12px 9px 10px;background-image:linear-gradient(135deg,rgba(114,62,214,.16),transparent 48%,rgba(44,198,240,.12))}
.cjh-s-frame{position:relative;width:54px;height:54px;flex-shrink:0;align-self:center;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 35%,rgba(46,26,78,.74),#07080d 78%);border:2px solid var(--bronze-mid);box-shadow:inset 0 0 12px rgba(0,0,0,.9),0 0 10px rgba(0,0,0,.85);overflow:hidden;transition:border-color .2s,box-shadow .2s,opacity .2s}
.cjh-s-frame.is-ready{box-shadow:inset 0 0 12px rgba(124,232,255,.22),0 0 14px var(--cjh-sc,rgba(145,92,255,.5))}
.cjh-s-frame.is-starved{opacity:.6;filter:saturate(.5)}
.cjh-s-ico{width:34px;height:34px;color:var(--cjh-sc,#b78cff);filter:drop-shadow(0 0 6px var(--cjh-sc,rgba(160,108,255,.65)))}
.cjh-cd{position:absolute;inset:auto 0 0;height:0;background:linear-gradient(180deg,rgba(10,8,18,.82),rgba(5,6,10,.92));border-top:1px solid rgba(124,232,255,.8);transition:height .06s linear}
.cjh-cd.is-clear{display:none}
.cjh-body{display:flex;flex-direction:column;justify-content:space-between;gap:5px;flex:1;min-width:194px}
.cjh-row{display:flex;align-items:center;justify-content:space-between;gap:8px}
.cjh-sname{font:700 13px var(--font-serif);letter-spacing:.08em;text-transform:uppercase;color:var(--ink-parchment);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 1px 4px #000}
.cjh-cost{font:700 10px var(--font-mono);padding:1px 5px;color:#9bf2ff;background:rgba(34,18,62,.9);border:1px solid rgba(132,92,230,.65);white-space:nowrap}
.cjh-cost.is-starved{color:#f0888e;background:rgba(48,14,18,.88);border-color:rgba(196,62,72,.65)}
.cjh-emeta{font-size:9px;line-height:1;margin-bottom:2px}
.cjh-elbl{letter-spacing:.14em;text-transform:uppercase;color:#b7a8d6}
.cjh-enum{font:700 10px var(--font-mono);color:#d6f7ff;text-shadow:0 1px 2px #000}
.cjh-etrack{position:relative;height:11px;background:#07060d;border:1px solid #594b78;box-shadow:inset 0 2px 6px rgba(0,0,0,.94),0 0 8px rgba(108,62,224,.24);overflow:hidden}
.cjh-etrack::after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(255,255,255,.18),transparent 44%,rgba(0,0,0,.32)),repeating-linear-gradient(90deg,transparent 0 19px,rgba(0,0,0,.38) 19px 20px)}
.cjh-efill{position:relative;height:100%;width:0;background:linear-gradient(90deg,#4b1d8c,#863eff 48%,#48c9ff 86%,#aefbff);box-shadow:0 0 12px rgba(96,206,255,.65);transition:width .08s linear}
.cjh-efill::before{content:'';position:absolute;inset:0;background:linear-gradient(110deg,transparent 20%,rgba(255,255,255,.28) 48%,transparent 74%);background-size:200% 100%;animation:cjhShim 2.8s linear infinite}
.cjh-etick{position:absolute;inset:0 auto;width:2px;background:rgba(255,240,196,.85);box-shadow:0 0 4px rgba(255,220,140,.9);z-index:2}
.cjh-keys{font:400 9.5px var(--font-mono);color:var(--ink-muted);background:rgba(7,8,12,.82);border:1px solid rgba(90,76,58,.68);padding:2px 6px;white-space:nowrap}
.cjh-keys kbd{font:700 9.5px var(--font-mono);color:var(--gold-bright)}
.cjh-state{font:700 9px var(--font-mono);letter-spacing:.1em;text-transform:uppercase;color:#7eeeff}
.cjh-state.is-cooling{color:#c8a2ff}.cjh-state.is-starved{color:#d9767c}
.cjh-combo{position:fixed;right:22px;top:44%;transform:translateY(-50%) translateX(26px) scale(.9);opacity:0;display:flex;flex-direction:column;align-items:flex-end;min-width:196px;padding:10px 14px 11px 18px;background:linear-gradient(270deg,rgba(11,11,17,.9),rgba(11,11,17,.7) 72%,transparent);border-right:3px solid var(--cjh-rc,var(--gold-bright));box-shadow:4px 0 22px rgba(0,0,0,.72);transition:opacity .24s,transform .26s cubic-bezier(.22,1,.36,1),border-color .2s}
.cjh-combo.is-active{opacity:1;transform:translateY(-50%) scale(1)}
.cjh-combo.is-pulsing{animation:cjhPulse .24s cubic-bezier(.18,.89,.32,1.28)}
.cjh-chits{display:flex;align-items:baseline;gap:7px;line-height:.95}
.cjh-cnum{font:700 40px var(--font-serif);color:var(--cjh-rc,var(--gold-bright));text-shadow:0 2px 0 #140d07,0 4px 12px rgba(0,0,0,.95),0 0 18px var(--cjh-rg,rgba(212,169,87,.6))}
.cjh-cunit{font:700 14px var(--font-serif);letter-spacing:.2em;color:var(--ink-parchment);text-shadow:0 2px 6px #000}
.cjh-crule{width:100%;height:1px;margin:5px 0 4px;background:linear-gradient(90deg,transparent,var(--bronze-mid) 35%,var(--cjh-rc,var(--gold-antique)))}
.cjh-crank-row{display:flex;align-items:center;gap:8px}
.cjh-crank{font:700 12px var(--font-serif);letter-spacing:.2em;text-transform:uppercase;color:var(--cjh-rc,var(--gold-bright));text-shadow:0 1px 6px #000,0 0 10px var(--cjh-rg,rgba(212,169,87,.45))}
.cjh-cxp{font:700 10px var(--font-mono);padding:2px 6px;color:#161006;background:linear-gradient(180deg,var(--gold-bright),var(--gold-antique));border:1px solid #fff2c8;box-shadow:0 0 10px rgba(212,169,87,.55);white-space:nowrap}
.cjh-dtrack{width:168px;height:5px;margin-top:7px;background:rgba(7,8,12,.92);border:1px solid var(--bronze-dark);overflow:hidden}
.cjh-dfill{height:100%;width:100%;margin-left:auto;background:linear-gradient(90deg,#9a6c24,#d4a957 48%,#ffeaad);box-shadow:0 0 8px rgba(242,207,132,.65);transition:width .05s linear}
.cjh-dfill.is-urgent{background:linear-gradient(90deg,#9e2329,#e06b3c 60%,#ffd27d);animation:cjhUrg .45s ease-in-out infinite}
@keyframes cjhShim{0%{background-position:180% 0}100%{background-position:-120% 0}}
@keyframes cjhPulse{0%,100%{transform:translateY(-50%) scale(1)}38%{transform:translateY(-50%) translateX(-5px) scale(1.11)}}
@keyframes cjhUrg{0%,100%{opacity:1}50%{opacity:.46}}`;
  document.head.appendChild(s);
}

export class CombatJuiceHud {
  private readonly el: HTMLDivElement;
  private readonly refs: {
    wPill: HTMLDivElement; wIco: HTMLDivElement; wLbl: HTMLSpanElement;
    sFrame: HTMLDivElement; sIco: HTMLDivElement; cd: HTMLDivElement;
    sName: HTMLDivElement; sCost: HTMLSpanElement; eNum: HTMLSpanElement;
    eFill: HTMLDivElement; eTick: HTMLDivElement; state: HTMLSpanElement;
    combo: HTMLDivElement; cNum: HTMLSpanElement; cRank: HTMLSpanElement;
    cXp: HTMLSpanElement; dFill: HTMLDivElement;
  };
  private pulseTimer: number | null = null;
  private visible = true;
  private c = {
    eTxt: '', ePct: -1, tPct: -1, sName: '', sCost: -1, sSvg: '', sCol: '',
    cdPct: -1, rSt: '', w: '', cAct: false, cCnt: -1, cRnk: '', cXp: -1, cDec: -1, cUrg: false,
  };

  constructor(root: HTMLElement) {
    injectStyles();
    this.el = document.createElement('div');
    this.el.className = 'cjh-root';
    this.el.innerHTML = `<div class="cjh-rite-cluster">
      <div class="cjh-weather"><div class="cjh-w-ico"></div><span class="cjh-w-dot"></span><span class="cjh-w-lbl">Moonlit Mist</span></div>
      <div class="gothic-panel cjh-rite">
        <div class="cjh-s-frame"><div class="cjh-s-ico">${DEFAULT_SPELL_SVG}</div><div class="cjh-cd is-clear"></div></div>
        <div class="cjh-body">
          <div class="cjh-row"><div class="cjh-sname">Cursed Rite</div><span class="cjh-cost">25 ESS</span></div>
          <div>
            <div class="cjh-row cjh-emeta"><span class="cjh-elbl">Curse Essence</span><span class="cjh-enum">0 / 100</span></div>
            <div class="cjh-etrack"><div class="cjh-efill"></div><div class="cjh-etick"></div></div>
          </div>
          <div class="cjh-row"><div class="cjh-keys"><kbd>[G]</kbd> Cast · <kbd>[Z]</kbd> Cycle</div><span class="cjh-state">READY</span></div>
        </div>
      </div>
    </div>
    <div class="cjh-combo">
      <div class="cjh-chits"><span class="cjh-cnum">0</span><span class="cjh-cunit">HITS</span></div>
      <div class="cjh-crule"></div>
      <div class="cjh-crank-row"><span class="cjh-cxp hidden">+0% XP</span><span class="cjh-crank">RELENTLESS</span></div>
      <div class="cjh-dtrack"><div class="cjh-dfill"></div></div>
    </div>`;

    const q = <T extends HTMLElement>(sel: string): T => this.el.querySelector(sel) as T;
    this.refs = {
      wPill: q('.cjh-weather'), wIco: q('.cjh-w-ico'), wLbl: q('.cjh-w-lbl'),
      sFrame: q('.cjh-s-frame'), sIco: q('.cjh-s-ico'), cd: q('.cjh-cd'),
      sName: q('.cjh-sname'), sCost: q('.cjh-cost'), eNum: q('.cjh-enum'),
      eFill: q('.cjh-efill'), eTick: q('.cjh-etick'), state: q('.cjh-state'),
      combo: q('.cjh-combo'), cNum: q('.cjh-cnum'), cRank: q('.cjh-crank'),
      cXp: q('.cjh-cxp'), dFill: q('.cjh-dfill'),
    };
    root.appendChild(this.el);
    this.applyWeather('Moonlit Mist');
  }

  public setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    this.el.classList.toggle('cjh-hidden', !visible);
  }

  public update(state: CombatJuiceHudState): void {
    if (!this.visible) return;
    const { c, refs: r } = this;

    const maxEss = Math.max(1, state.maxEssence || 100);
    const ess = clamp(state.essence, 0, maxEss);
    const ePct = Math.round((ess / maxEss) * 1000) / 10;
    const eTxt = `${Math.floor(ess)} / ${Math.round(maxEss)}`;
    if (eTxt !== c.eTxt) { c.eTxt = eTxt; r.eNum.textContent = eTxt; }
    if (ePct !== c.ePct) { c.ePct = ePct; r.eFill.style.width = `${ePct}%`; }

    const tPct = Math.round(clamp((state.activeSpellCost / maxEss) * 100, 0, 100) * 10) / 10;
    if (tPct !== c.tPct) {
      c.tPct = tPct;
      r.eTick.style.left = `${tPct}%`;
      r.eTick.style.display = tPct > 0 && tPct < 100 ? 'block' : 'none';
    }

    if (state.activeSpellName !== c.sName) { c.sName = state.activeSpellName; r.sName.textContent = state.activeSpellName || 'Cursed Rite'; }
    const cost = Math.max(0, Math.round(state.activeSpellCost));
    if (cost !== c.sCost) { c.sCost = cost; r.sCost.textContent = `${cost} ESS`; }
    const svg = state.activeSpellIconSvg || DEFAULT_SPELL_SVG;
    if (svg !== c.sSvg) { c.sSvg = svg; r.sIco.innerHTML = svg; }
    const col = state.activeSpellColor || '#b78cff';
    if (col !== c.sCol) { c.sCol = col; r.sFrame.style.setProperty('--cjh-sc', col); r.sFrame.style.borderColor = col; }

    const cdRatio = clamp(state.cooldownRatio, 0, 1);
    const cdPct = Math.round(cdRatio * 1000) / 10;
    if (cdPct !== c.cdPct) {
      c.cdPct = cdPct;
      const clear = cdPct <= 0.1;
      r.cd.classList.toggle('is-clear', clear);
      r.cd.style.height = clear ? '0%' : `${cdPct}%`;
    }

    const isCool = cdRatio > 0.005;
    const isStarved = ess + 0.001 < state.activeSpellCost;
    const rSt = isCool ? 'cooling' : isStarved ? 'starved' : 'ready';
    if (rSt !== c.rSt) {
      c.rSt = rSt;
      r.sFrame.classList.toggle('is-ready', rSt === 'ready');
      r.sFrame.classList.toggle('is-starved', isStarved);
      r.sCost.classList.toggle('is-starved', isStarved);
      r.state.classList.toggle('is-cooling', rSt === 'cooling');
      r.state.classList.toggle('is-starved', rSt === 'starved');
      r.state.textContent = rSt === 'cooling' ? 'COOLING' : rSt === 'starved' ? 'LOW ESS' : 'READY';
    }

    const weather = (state.weatherLabel || 'Moonlit Mist').trim();
    if (weather !== c.w) this.applyWeather(weather);

    const tRatio = clamp(state.comboTimerRatio, 0, 1);
    const count = Math.max(0, Math.floor(state.comboCount));
    const active = count >= 2 && tRatio > 0.001;
    if (active !== c.cAct) { c.cAct = active; r.combo.classList.toggle('is-active', active); }
    if (!active) return;

    if (count !== c.cCnt) { c.cCnt = count; r.cNum.textContent = String(count); }
    const rank = getComboRank(count);
    if (rank.id !== c.cRnk) {
      c.cRnk = rank.id;
      r.cRank.textContent = rank.title;
      r.combo.style.setProperty('--cjh-rc', rank.color);
      r.combo.style.setProperty('--cjh-rg', rank.glow);
    }
    const xp = Math.max(0, Math.round(state.comboBonusPct));
    if (xp !== c.cXp) {
      c.cXp = xp;
      r.cXp.classList.toggle('hidden', xp <= 0);
      if (xp > 0) r.cXp.textContent = `+${xp}% XP`;
    }
    const decPct = Math.round(tRatio * 1000) / 10;
    if (decPct !== c.cDec) { c.cDec = decPct; r.dFill.style.width = `${decPct}%`; }
    const urg = tRatio < 0.28;
    if (urg !== c.cUrg) { c.cUrg = urg; r.dFill.classList.toggle('is-urgent', urg); }
  }

  public pulseCombo(): void {
    if (this.pulseTimer !== null) window.clearTimeout(this.pulseTimer);
    this.refs.combo.classList.remove('is-pulsing');
    void this.refs.combo.offsetWidth;
    this.refs.combo.classList.add('is-pulsing');
    this.pulseTimer = window.setTimeout(() => {
      this.refs.combo.classList.remove('is-pulsing');
      this.pulseTimer = null;
    }, 250);
  }

  public dispose(): void {
    if (this.pulseTimer !== null) window.clearTimeout(this.pulseTimer);
    this.pulseTimer = null;
    this.el.remove();
  }

  private applyWeather(label: string): void {
    this.c.w = label;
    const key = label.toLowerCase();
    const spec = WEATHER_VISUALS[key] ?? FALLBACK_WEATHER;
    this.refs.wLbl.textContent = label;
    this.refs.wIco.innerHTML = spec.svg;
    this.refs.wPill.style.color = spec.accent;
    this.refs.wPill.style.borderColor = spec.border;
    this.refs.wPill.classList.toggle('is-eclipse', key === 'blood eclipse');
  }
}
