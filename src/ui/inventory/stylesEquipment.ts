export const INVENTORY_EQUIPMENT_CSS = `
  .em-inv-eq-layout {
    width: 100%;
    height: 100%;
    display: grid;
    grid-template-columns: 266px minmax(300px, 1fr) 368px;
    gap: 14px;
    min-height: 0;
  }

  .em-inv-loadout-list {
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    flex: 1;
    min-height: 0;
  }

  .em-inv-slot-card {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 10px;
    background: linear-gradient(180deg, rgba(24, 21, 29, 0.92) 0%, rgba(13, 12, 17, 0.96) 100%);
    border: 1px solid color-mix(in srgb, var(--rarity-color, #5c4b34) 48%, #2e261d);
    cursor: pointer;
    transition: border-color 120ms ease, background 120ms ease, box-shadow 120ms ease;
    text-align: left;
  }

  .em-inv-slot-card:hover {
    border-color: var(--rarity-color, #c4a060);
    background: linear-gradient(180deg, rgba(35, 30, 40, 0.95) 0%, rgba(18, 16, 23, 0.98) 100%);
    box-shadow: 0 0 12px color-mix(in srgb, var(--rarity-color, #c4a060) 24%, transparent);
  }

  .em-inv-slot-card.is-selected {
    border-color: #ebc97c;
    box-shadow:
      0 0 0 1px rgba(235, 201, 124, 0.45),
      0 0 16px rgba(214, 170, 88, 0.25),
      inset 0 0 14px rgba(214, 170, 88, 0.12);
  }

  .em-inv-slot-card.is-empty {
    border: 1px dashed #3d3328;
    background: rgba(12, 11, 16, 0.65);
    cursor: default;
    opacity: 0.72;
  }

  .em-inv-slot-card.is-empty:hover {
    border-color: #4f4132;
    box-shadow: none;
  }

  .em-inv-slot-icon {
    width: 44px;
    height: 44px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: radial-gradient(circle at center, color-mix(in srgb, var(--rarity-color, #7a6343) 18%, #100e15) 0%, #09080d 100%);
    border: 1px solid color-mix(in srgb, var(--rarity-color, #6f583a) 62%, #241e17);
    padding: 4px;
  }

  .em-inv-slot-icon svg {
    width: 100%;
    height: 100%;
    display: block;
    shape-rendering: crispEdges;
    image-rendering: pixelated;
  }

  .em-inv-slot-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .em-inv-slot-label-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .em-inv-slot-label {
    font-size: 9px;
    letter-spacing: 0.15em;
    text-transform: uppercase;
    color: #8f826f;
  }

  .em-inv-active-pill {
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.1em;
    padding: 1px 5px;
    color: #ffe3a3;
    background: rgba(196, 146, 52, 0.24);
    border: 1px solid #cfa355;
    text-transform: uppercase;
  }

  .em-inv-slot-name {
    font-size: 12px;
    font-weight: 700;
    color: var(--rarity-color, #dfd6c7);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .em-inv-slot-sub {
    font-size: 11px;
    color: #9e968a;
    font-family: 'Crimson Text', Garamond, Georgia, serif;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .em-inv-unequip-btn {
    margin-top: 4px;
    align-self: flex-start;
    padding: 2px 7px;
    font-family: inherit;
    font-size: 9px;
    font-weight: 600;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    background: rgba(94, 34, 38, 0.36);
    border: 1px solid #75393d;
    color: #dfabab;
    cursor: pointer;
    transition: all 100ms ease;
  }

  .em-inv-unequip-btn:hover {
    background: rgba(145, 44, 48, 0.56);
    border-color: #c25b5f;
    color: #fff0f0;
  }

  .em-inv-buff-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 2px;
  }

  .em-inv-buff-pill {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 5px 8px;
    font-size: 11px;
    background: rgba(20, 18, 25, 0.85);
    border: 1px solid rgba(154, 123, 79, 0.38);
    border-left: 3px solid var(--buff-color, #d6b26f);
  }

  .em-inv-filter-bar {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 9px 12px 7px;
    border-bottom: 1px solid rgba(58, 46, 32, 0.65);
    background: rgba(14, 13, 18, 0.9);
    flex-wrap: wrap;
    flex-shrink: 0;
  }

  .em-inv-util-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 7px 12px;
    border-bottom: 1px solid #3a2e20;
    background: rgba(11, 10, 15, 0.92);
    flex-wrap: wrap;
    flex-shrink: 0;
  }

  .em-inv-filter-btn {
    padding: 5px 10px;
    background: #141218;
    border: 1px solid #443626;
    color: #9f9484;
    font-family: inherit;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    cursor: pointer;
    transition: all 110ms ease;
  }

  .em-inv-filter-btn:hover:not(:disabled) {
    color: #e6d1a4;
    border-color: #886c44;
  }

  .em-inv-filter-btn.is-active {
    background: linear-gradient(180deg, #2d241b 0%, #191411 100%);
    border-color: #c8a258;
    color: #f4dea8;
    box-shadow: inset 0 1px 0 rgba(255, 224, 160, 0.22);
  }

  .em-inv-util-btn {
    padding: 5px 10px;
    background: linear-gradient(180deg, #1b1720 0%, #100e14 100%);
    border: 1px solid #55432d;
    color: #c6b89f;
    font-family: inherit;
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    cursor: pointer;
    transition: all 110ms ease;
  }

  .em-inv-util-btn:hover:not(:disabled) {
    color: #f4dea8;
    border-color: #b79153;
    background: linear-gradient(180deg, #2a221a 0%, #161210 100%);
  }

  .em-inv-util-btn.is-active {
    border-color: #d4aa5a;
    color: #ffe3a3;
    background: linear-gradient(180deg, #322719 0%, #1a140e 100%);
  }

  .em-inv-util-btn.is-batch-salvage {
    border-color: #6b433a;
    background: linear-gradient(180deg, #271617 0%, #150c0d 100%);
    color: #e2b8ac;
  }

  .em-inv-util-btn.is-batch-salvage:hover:not(:disabled) {
    border-color: #cf6b5c;
    color: #ffe7df;
    background: linear-gradient(180deg, #3c1e1e 0%, #201011 100%);
    box-shadow: 0 0 10px rgba(207, 107, 92, 0.24);
  }

  .em-inv-util-btn:disabled {
    opacity: 0.38;
    cursor: not-allowed;
    filter: grayscale(0.4);
  }

  .em-inv-grid-wrap {
    flex: 1;
    min-height: 0;
    padding: 12px;
  }

  .em-inv-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
    gap: 10px;
    align-content: start;
  }

  .em-inv-tile {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 10px 8px 9px;
    min-height: 120px;
    background:
      radial-gradient(circle at 50% 35%, color-mix(in srgb, var(--rarity-color, #9b8c74) 16%, rgba(20, 18, 25, 0.96)) 0%, rgba(11, 10, 15, 0.98) 76%);
    border: 1px solid color-mix(in srgb, var(--rarity-color, #7a684e) 56%, #2a2219);
    box-shadow: inset 0 0 14px color-mix(in srgb, var(--rarity-color, #7a684e) 12%, transparent);
    cursor: pointer;
    transition: transform 90ms ease, border-color 110ms ease, box-shadow 120ms ease;
    text-align: center;
  }

  .em-inv-tile:hover {
    transform: translateY(-1px);
    border-color: var(--rarity-color, #dfb975);
    box-shadow:
      0 4px 16px rgba(0, 0, 0, 0.65),
      0 0 14px color-mix(in srgb, var(--rarity-color, #dfb975) 32%, transparent);
  }

  .em-inv-tile.is-selected {
    border-color: #f4d68c;
    box-shadow:
      0 0 0 1px rgba(244, 214, 140, 0.55),
      0 0 18px color-mix(in srgb, var(--rarity-color, #f4d68c) 38%, transparent),
      inset 0 0 18px rgba(244, 214, 140, 0.14);
  }

  .em-inv-tile-top {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    font-size: 9px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .em-inv-tile-tag {
    padding: 1px 4px;
    background: rgba(8, 7, 11, 0.78);
    border: 1px solid rgba(130, 108, 76, 0.36);
    color: #a89e8f;
  }

  .em-inv-tile-tag.is-equipped {
    background: rgba(196, 148, 56, 0.25);
    border-color: #d6ac5d;
    color: #ffe29f;
    font-weight: 700;
  }

  .em-inv-tile-count {
    padding: 1px 5px;
    background: rgba(14, 12, 18, 0.88);
    border: 1px solid rgba(205, 174, 118, 0.48);
    color: #f1ddad;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .em-inv-tile-el {
    font-size: 11px;
    line-height: 1;
    text-shadow: 0 0 6px currentColor;
  }

  .em-inv-tile-icon {
    width: 46px;
    height: 46px;
    display: flex;
    align-items: center;
    justify-content: center;
    filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.75));
  }

  .em-inv-tile-icon svg {
    width: 100%;
    height: 100%;
    display: block;
    shape-rendering: crispEdges;
    image-rendering: pixelated;
  }

  .em-inv-tile-name {
    font-size: 11px;
    font-weight: 600;
    line-height: 1.25;
    color: var(--rarity-color, #ddd4c3);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    word-break: break-word;
  }

  .em-inv-empty-state {
    padding: 40px 18px;
    text-align: center;
    color: #847a6c;
    font-family: 'Crimson Text', Garamond, Georgia, serif;
    font-size: 16px;
    font-style: italic;
  }

  .em-inv-inspect-panel {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .em-inv-preview-banner {
    padding: 5px 12px;
    background: linear-gradient(90deg, rgba(84, 68, 36, 0.36) 0%, rgba(28, 22, 16, 0.65) 100%);
    border-bottom: 1px solid rgba(188, 152, 86, 0.42);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.13em;
    text-transform: uppercase;
    color: #ebd096;
    text-align: center;
    flex-shrink: 0;
  }

  .em-inv-inspect-scroll {
    flex: 1;
    min-height: 0;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .em-inv-inspect-head {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    padding-bottom: 12px;
    border-bottom: 1px solid rgba(122, 97, 63, 0.4);
  }

  .em-inv-inspect-icon {
    width: 64px;
    height: 64px;
    flex-shrink: 0;
    padding: 6px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: radial-gradient(circle at center, color-mix(in srgb, var(--rarity-color, #a38654) 24%, #141219) 0%, #09080d 100%);
    border: 1px solid var(--rarity-color, #8c7046);
    box-shadow: 0 0 18px color-mix(in srgb, var(--rarity-color, #a38654) 26%, transparent);
  }

  .em-inv-inspect-icon svg {
    width: 100%;
    height: 100%;
    display: block;
    shape-rendering: crispEdges;
    image-rendering: pixelated;
  }

  .em-inv-inspect-title-block {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .em-inv-inspect-name {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    line-height: 1.25;
    color: var(--rarity-color, #ebd7ae);
    text-shadow: 0 2px 6px rgba(0, 0, 0, 0.85);
  }

  .em-inv-badge-row {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .em-inv-badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 7px;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    background: rgba(16, 14, 20, 0.9);
    border: 1px solid #4d3e2b;
    color: #c9bfa9;
  }

  .em-inv-badge.is-rarity {
    color: var(--rarity-color, #ddd4c3);
    border-color: color-mix(in srgb, var(--rarity-color, #ddd4c3) 60%, #2a2118);
    background: color-mix(in srgb, var(--rarity-color, #ddd4c3) 12%, #110f15);
  }

  .em-inv-badge.is-element {
    color: var(--el-color, #d6ccb8);
    border-color: color-mix(in srgb, var(--el-color, #d6ccb8) 58%, #26201b);
    background: color-mix(in srgb, var(--el-color, #d6ccb8) 12%, #121016);
  }

  .em-inv-badge.is-equipped {
    color: #ffe3a3;
    border-color: #d6ac5d;
    background: rgba(196, 146, 52, 0.22);
  }

  .em-inv-badge.is-forge {
    color: #ffd978;
    border-color: #e0b351;
    background: rgba(212, 162, 54, 0.22);
  }

  .em-inv-compare-box {
    background: rgba(9, 8, 13, 0.78);
    border: 1px solid #3c2f21;
    padding: 10px 11px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .em-inv-compare-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-bottom: 6px;
    border-bottom: 1px solid rgba(111, 88, 58, 0.34);
    font-size: 10px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: #a99778;
  }

  .em-inv-compare-vs {
    color: #d9c39b;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 190px;
  }

  .em-inv-stat-table {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .em-inv-stat-row {
    display: grid;
    grid-template-columns: 1fr auto auto;
    align-items: center;
    gap: 10px;
    padding: 3px 4px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.035);
    font-size: 12px;
  }

  .em-inv-stat-row:last-child {
    border-bottom: none;
  }

  .em-inv-stat-label {
    color: #a69d8e;
    font-size: 11px;
    letter-spacing: 0.05em;
  }

  .em-inv-stat-val {
    color: #ece3d2;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .em-inv-stat-delta {
    min-width: 72px;
    text-align: right;
    font-size: 11px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .em-inv-stat-delta.is-up { color: #6fd18b; }
  .em-inv-stat-delta.is-down { color: #e46363; }
  .em-inv-stat-delta.is-eq { color: #6d665c; }

  .em-inv-special-box {
    padding: 9px 11px;
    background: linear-gradient(180deg, rgba(46, 35, 20, 0.56) 0%, rgba(22, 17, 13, 0.8) 100%);
    border: 1px solid #7c6036;
    border-left: 3px solid #dfb464;
  }

  .em-inv-special-title {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: #e9c57a;
    margin-bottom: 3px;
  }

  .em-inv-special-text {
    font-family: 'Crimson Text', Garamond, Georgia, serif;
    font-size: 14px;
    line-height: 1.4;
    color: #f0e4cc;
  }

  .em-inv-mod-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
  }

  .em-inv-mod-pill {
    padding: 3px 8px;
    font-size: 11px;
    font-weight: 600;
    color: #d7e7c8;
    background: rgba(58, 94, 65, 0.24);
    border: 1px solid rgba(111, 209, 139, 0.36);
  }

  .em-inv-lore-quote {
    margin: 0;
    padding: 10px 12px;
    background: rgba(10, 9, 13, 0.65);
    border-left: 2px solid #7c6340;
    font-family: 'Crimson Text', Garamond, Georgia, serif;
    font-size: 14.5px;
    font-style: italic;
    line-height: 1.5;
    color: #bcb2a0;
  }

  .em-inv-inspect-actions {
    padding: 12px 14px;
    border-top: 1px solid #443524;
    background: linear-gradient(180deg, rgba(20, 17, 22, 0.96) 0%, rgba(12, 10, 14, 0.99) 100%);
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex-shrink: 0;
  }

  .em-inv-action-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .em-inv-btn {
    padding: 9px 11px;
    font-family: inherit;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.11em;
    text-transform: uppercase;
    border: 1px solid #7e633c;
    background: linear-gradient(180deg, #2d241b 0%, #171310 100%);
    color: #f0dbb0;
    cursor: pointer;
    transition: all 110ms ease;
  }

  .em-inv-btn:hover:not(:disabled) {
    border-color: #dfba72;
    background: linear-gradient(180deg, #3e3123 0%, #211a14 100%);
    color: #fff2d1;
    box-shadow: 0 0 12px rgba(214, 170, 88, 0.22);
  }

  .em-inv-btn:disabled {
    opacity: 0.44;
    cursor: not-allowed;
    filter: grayscale(0.45);
  }

  .em-inv-btn.is-primary {
    border-color: #b78d4a;
    background: linear-gradient(180deg, #3c2e1c 0%, #21180f 100%);
    color: #fae5b4;
  }

  .em-inv-btn.is-danger {
    border-color: #77383a;
    background: linear-gradient(180deg, #2d1517 0%, #180c0d 100%);
    color: #e4b0b0;
  }

  .em-inv-btn.is-danger:hover:not(:disabled) {
    border-color: #c9585c;
    background: linear-gradient(180deg, #431c1f 0%, #220e10 100%);
    color: #ffdede;
    box-shadow: 0 0 12px rgba(196, 74, 78, 0.26);
  }

  .em-inv-btn.is-confirm-armed {
    border-color: #f07668;
    background: linear-gradient(180deg, #5e1d20 0%, #2d0d10 100%);
    color: #ffece6;
    animation: emInvDangerPulse 1.2s infinite ease-in-out;
  }

  .em-inv-btn.is-cancel-confirm {
    padding: 5px 10px;
    font-size: 10px;
    border-color: #4f4234;
    background: rgba(18, 16, 22, 0.9);
    color: #b4a795;
  }

  .em-inv-btn.is-full { width: 100%; }
`;
