import { STYLE_ELEMENT_ID } from './constants';
import { INVENTORY_BASE_CSS } from './stylesBase';
import { INVENTORY_EQUIPMENT_CSS } from './stylesEquipment';

export const INVENTORY_TABS_CSS = `
  .em-inv-char-layout {
    width: 100%;
    height: 100%;
    display: grid;
    grid-template-columns: 1.08fr 0.92fr;
    gap: 16px;
    min-height: 0;
  }

  .em-inv-char-col {
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    flex: 1;
    min-height: 0;
  }

  .em-inv-knight-banner {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 14px 16px;
    background:
      radial-gradient(ellipse at 18% 50%, rgba(164, 126, 66, 0.14) 0%, rgba(12, 11, 16, 0.95) 68%);
    border: 1px solid #634d32;
    box-shadow: inset 0 1px 0 rgba(232, 198, 134, 0.18);
  }

  .em-inv-crest-svg {
    width: 78px;
    height: 88px;
    flex-shrink: 0;
    filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.85));
  }

  .em-inv-knight-meta {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .em-inv-knight-kicker {
    font-size: 10px;
    letter-spacing: 0.2em;
    text-transform: uppercase;
    color: #a48e6c;
  }

  .em-inv-knight-title {
    margin: 0;
    font-size: 21px;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: #f0d7a0;
    text-shadow: 0 2px 8px rgba(0, 0, 0, 0.9);
  }

  .em-inv-knight-level-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    font-size: 12px;
    color: #c2b6a1;
    font-variant-numeric: tabular-nums;
  }

  .em-inv-xp-track {
    position: relative;
    height: 11px;
    background: #09080c;
    border: 1px solid #59462f;
    overflow: hidden;
    margin-top: 2px;
  }

  .em-inv-xp-fill {
    height: 100%;
    background: linear-gradient(90deg, #7f5d2b 0%, #cf9f4c 60%, #f4d284 100%);
    box-shadow: 0 0 10px rgba(235, 193, 102, 0.45);
    transition: width 220ms ease;
  }

  .em-inv-sp-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 11px 14px;
    background: rgba(15, 13, 19, 0.9);
    border: 1px solid #443626;
    color: #968b7a;
    font-size: 12px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }

  .em-inv-sp-banner.has-points {
    background: linear-gradient(90deg, rgba(66, 48, 22, 0.85) 0%, rgba(36, 26, 15, 0.92) 100%);
    border: 1px solid #d7ae5b;
    color: #ffe5a3;
    font-weight: 700;
    animation: emInvGoldPulse 2s infinite ease-in-out;
  }

  .em-inv-sp-count {
    padding: 3px 10px;
    background: rgba(0, 0, 0, 0.45);
    border: 1px solid currentColor;
    font-size: 13px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .em-inv-attr-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .em-inv-attr-row {
    display: grid;
    grid-template-columns: 44px 1fr auto auto;
    align-items: center;
    gap: 12px;
    padding: 11px 13px;
    background: linear-gradient(180deg, rgba(22, 19, 27, 0.92) 0%, rgba(12, 11, 16, 0.96) 100%);
    border: 1px solid #473826;
  }

  .em-inv-attr-glyph {
    width: 42px;
    height: 42px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 18px;
    color: #dfc184;
    background: radial-gradient(circle, rgba(168, 130, 72, 0.2) 0%, rgba(10, 9, 13, 0.95) 75%);
    border: 1px solid #6b5436;
  }

  .em-inv-attr-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .em-inv-attr-name {
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.11em;
    text-transform: uppercase;
    color: #ebd6ab;
  }

  .em-inv-attr-desc {
    font-family: 'Crimson Text', Garamond, Georgia, serif;
    font-size: 13.5px;
    line-height: 1.3;
    color: #a99f8f;
  }

  .em-inv-attr-hint {
    font-size: 10.5px;
    letter-spacing: 0.04em;
    color: #88a987;
  }

  .em-inv-attr-bonus-tag {
    color: #ebd28f;
    font-weight: 700;
  }

  .em-inv-attr-val {
    min-width: 40px;
    text-align: center;
    font-size: 22px;
    font-weight: 700;
    color: #f4e1b6;
    font-variant-numeric: tabular-nums;
    text-shadow: 0 2px 6px rgba(0, 0, 0, 0.85);
  }

  .em-inv-attr-plus {
    width: 38px;
    height: 38px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-family: inherit;
    font-size: 20px;
    font-weight: 700;
    background: linear-gradient(180deg, #3c2e1c 0%, #1e160d 100%);
    border: 1px solid #cfa557;
    color: #ffe5a5;
    cursor: pointer;
    transition: all 110ms ease;
  }

  .em-inv-attr-plus:hover:not(:disabled) {
    background: linear-gradient(180deg, #544024 0%, #2d2011 100%);
    border-color: #f7da92;
    box-shadow: 0 0 14px rgba(235, 193, 102, 0.45);
    transform: scale(1.04);
  }

  .em-inv-attr-plus:disabled {
    opacity: 0.28;
    border-color: #463a2b;
    color: #7d7467;
    background: #131117;
    cursor: not-allowed;
  }

  .em-inv-derived-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 9px;
  }

  .em-inv-derived-card {
    padding: 10px 12px;
    background: rgba(11, 10, 15, 0.88);
    border: 1px solid #3f3223;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .em-inv-derived-card.is-hero {
    grid-column: 1 / -1;
    border-color: #6b5334;
    background: linear-gradient(90deg, rgba(36, 28, 19, 0.72) 0%, rgba(13, 11, 17, 0.94) 75%);
  }

  .em-inv-derived-label {
    font-size: 10px;
    letter-spacing: 0.13em;
    text-transform: uppercase;
    color: #968975;
  }

  .em-inv-derived-val {
    font-size: 18px;
    font-weight: 700;
    color: #efe2c6;
    font-variant-numeric: tabular-nums;
    display: flex;
    align-items: baseline;
    gap: 8px;
    flex-wrap: wrap;
  }

  .em-inv-derived-accent {
    font-size: 12px;
    font-weight: 700;
    color: #8fd69f;
  }

  .em-inv-derived-sub {
    font-family: 'Crimson Text', Garamond, Georgia, serif;
    font-size: 12.5px;
    color: #8b8273;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .em-inv-boons-list {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .em-inv-boon-card {
    padding: 9px 11px;
    background: linear-gradient(90deg, rgba(46, 20, 29, 0.62) 0%, rgba(14, 11, 17, 0.92) 78%);
    border: 1px solid #6e3545;
    border-left: 3px solid #d45071;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .em-inv-boon-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .em-inv-boon-name {
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.06em;
    color: #f4d8c0;
  }

  .em-inv-boon-rank {
    padding: 1px 7px;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    color: #ffd982;
    background: rgba(196, 138, 48, 0.22);
    border: 1px solid rgba(226, 176, 86, 0.55);
    flex-shrink: 0;
  }

  .em-inv-boon-summary {
    font-family: 'Crimson Text', Garamond, Georgia, serif;
    font-size: 13.5px;
    line-height: 1.35;
    color: #c8bdb0;
  }

  .em-inv-boons-empty {
    padding: 10px 12px;
    background: rgba(12, 11, 16, 0.72);
    border: 1px dashed #4a353b;
    font-family: 'Crimson Text', Garamond, Georgia, serif;
    font-size: 13.5px;
    font-style: italic;
    color: #8f827c;
  }

  .em-inv-record-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .em-inv-record-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 12px;
    background: rgba(11, 10, 15, 0.82);
    border: 1px solid #352b1f;
    font-size: 12px;
  }

  .em-inv-record-label {
    color: #afa493;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    font-size: 11px;
  }

  .em-inv-record-val {
    color: #ead4a3;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .em-inv-lore-layout {
    width: 100%;
    height: 100%;
    display: grid;
    grid-template-columns: 1.38fr 0.82fr;
    gap: 16px;
    min-height: 0;
  }

  .em-inv-lore-list {
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 11px;
    flex: 1;
    min-height: 0;
  }

  .em-inv-monolith-card {
    padding: 13px 15px;
    background: linear-gradient(180deg, rgba(23, 20, 27, 0.94) 0%, rgba(12, 11, 16, 0.96) 100%);
    border: 1px solid #59462f;
    box-shadow: inset 0 1px 0 rgba(230, 198, 134, 0.14);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .em-inv-monolith-card.is-unread {
    background: rgba(12, 11, 16, 0.62);
    border: 1px dashed #3a3025;
    opacity: 0.72;
  }

  .em-inv-monolith-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }

  .em-inv-monolith-title-wrap {
    display: flex;
    align-items: center;
    gap: 9px;
  }

  .em-inv-monolith-num {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 30px;
    height: 22px;
    padding: 0 6px;
    font-size: 11px;
    font-weight: 700;
    color: #e6c680;
    background: rgba(154, 123, 79, 0.18);
    border: 1px solid #755c3a;
  }

  .em-inv-monolith-card.is-unread .em-inv-monolith-num {
    color: #776d5f;
    background: rgba(60, 52, 44, 0.2);
    border-color: #3d342a;
  }

  .em-inv-monolith-title {
    font-size: 13.5px;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: #edd8aa;
  }

  .em-inv-monolith-card.is-unread .em-inv-monolith-title {
    color: #8b8172;
    font-weight: 600;
  }

  .em-inv-region-tag {
    padding: 2px 8px;
    font-size: 10px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: #b7a88f;
    background: rgba(10, 9, 14, 0.85);
    border: 1px solid #483928;
  }

  .em-inv-monolith-text {
    margin: 0;
    padding-left: 12px;
    border-left: 2px solid #7c623d;
    font-family: 'Crimson Text', Garamond, Georgia, serif;
    font-size: 15px;
    line-height: 1.55;
    color: #cfc5b3;
    white-space: pre-line;
  }

  .em-inv-monolith-hint {
    font-family: 'Crimson Text', Garamond, Georgia, serif;
    font-size: 13.5px;
    font-style: italic;
    color: #756c5f;
  }

  .em-inv-checklist-col {
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    flex: 1;
    min-height: 0;
  }

  .em-inv-seal-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 12px;
    background: linear-gradient(180deg, rgba(35, 22, 24, 0.7) 0%, rgba(16, 12, 15, 0.9) 100%);
    border: 1px solid #6b433c;
  }

  .em-inv-seal-pips {
    display: flex;
    gap: 7px;
    align-items: center;
  }

  .em-inv-seal-pip {
    width: 14px;
    height: 14px;
    transform: rotate(45deg);
    border: 1px solid #7e5a42;
    background: #141015;
  }

  .em-inv-seal-pip.is-broken {
    border-color: #f3c66f;
    background: radial-gradient(circle, #ffe5a2 0%, #c85838 75%);
    box-shadow: 0 0 9px rgba(235, 134, 72, 0.7);
  }

  .em-inv-check-list {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .em-inv-check-item {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 9px 11px;
    background: rgba(13, 12, 17, 0.88);
    border: 1px solid #3c3022;
  }

  .em-inv-check-item.is-done {
    border-color: #6c5739;
    background: linear-gradient(90deg, rgba(36, 29, 20, 0.72) 0%, rgba(15, 13, 18, 0.92) 100%);
  }

  .em-inv-check-item.is-boss-slain {
    border-color: #8c4a40;
    background: linear-gradient(90deg, rgba(50, 22, 24, 0.65) 0%, rgba(16, 12, 16, 0.92) 100%);
  }

  .em-inv-check-mark {
    font-size: 13px;
    line-height: 1.2;
    flex-shrink: 0;
    color: #6b6256;
  }

  .em-inv-check-item.is-done .em-inv-check-mark { color: #e6c37a; }
  .em-inv-check-item.is-boss-slain .em-inv-check-mark { color: #f0866e; }

  .em-inv-check-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .em-inv-check-name {
    font-size: 12px;
    font-weight: 700;
    color: #e4d6bb;
  }

  .em-inv-check-item:not(.is-done):not(.is-boss-slain) .em-inv-check-name {
    color: #8e8476;
    font-weight: 600;
  }

  .em-inv-check-sub {
    font-family: 'Crimson Text', Garamond, Georgia, serif;
    font-size: 13px;
    color: #93897a;
  }

  .em-inv-status-pill {
    align-self: center;
    padding: 2px 7px;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    border: 1px solid #483d31;
    color: #867c6f;
    flex-shrink: 0;
  }

  .em-inv-status-pill.is-slain {
    border-color: #b5574d;
    color: #f6b0a6;
    background: rgba(154, 48, 42, 0.25);
  }

  .em-inv-status-pill.is-found {
    border-color: #a18249;
    color: #ebd096;
    background: rgba(164, 128, 60, 0.18);
  }
`;

export function injectStylesOnce(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ELEMENT_ID)) return;

  const style = document.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = `${INVENTORY_BASE_CSS}\n${INVENTORY_EQUIPMENT_CSS}\n${INVENTORY_TABS_CSS}`;
  document.head.appendChild(style);
}
