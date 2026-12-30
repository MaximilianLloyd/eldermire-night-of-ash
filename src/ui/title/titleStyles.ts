const STYLE_ELEMENT_ID = 'eldermire-title-screen-styles';

export function injectTitleStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ELEMENT_ID)) {
    return;
  }

  const style = document.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = `
    .em-title-overlay {
      position: fixed;
      inset: 0;
      z-index: 50;
      display: none;
      flex-direction: column;
      justify-content: space-between;
      padding: clamp(18px, 3.6vh, 38px) clamp(20px, 4.5vw, 56px);
      box-sizing: border-box;
      pointer-events: auto;
      user-select: none;
      font-family: 'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif;
      color: #e7dbc4;
      background:
        radial-gradient(ellipse 68% 60% at 54% 46%, rgba(8, 10, 16, 0.04) 0%, rgba(7, 8, 13, 0.34) 64%, rgba(4, 4, 7, 0.78) 100%),
        linear-gradient(90deg, rgba(6, 6, 10, 0.62) 0%, rgba(6, 6, 10, 0.24) 38%, rgba(6, 6, 10, 0.04) 72%, rgba(6, 6, 10, 0.28) 100%),
        linear-gradient(180deg, rgba(5, 5, 9, 0.56) 0%, rgba(5, 5, 9, 0.06) 28%, rgba(5, 5, 9, 0.08) 70%, rgba(5, 4, 7, 0.72) 100%);
      overflow-y: auto;
    }

    .em-title-overlay.em-title-visible {
      display: flex;
      animation: emTitleReveal 340ms ease-out forwards;
    }

    @keyframes emTitleReveal {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    .em-title-embers {
      position: fixed;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
      z-index: 0;
    }

    .em-title-ember {
      position: absolute;
      bottom: -12px;
      border-radius: 50%;
      background: radial-gradient(circle, #ffe4a6 0%, #f08a2c 55%, rgba(200, 56, 18, 0) 100%);
      opacity: 0;
      animation: emEmberRise linear infinite;
    }

    @keyframes emEmberRise {
      0% { transform: translateY(0) translateX(0) scale(0.7); opacity: 0; }
      14% { opacity: 0.75; }
      72% { opacity: 0.35; }
      100% { transform: translateY(-76vh) translateX(36px) scale(0.25); opacity: 0; }
    }

    .em-title-header {
      position: relative;
      z-index: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      margin-top: clamp(4px, 1.5vh, 18px);
      pointer-events: none;
    }

    .em-title-crest {
      width: 44px;
      height: 44px;
      margin-bottom: 6px;
      opacity: 0.88;
      filter: drop-shadow(0 0 12px rgba(214, 114, 52, 0.45));
    }

    .em-title-main {
      margin: 0;
      font-size: clamp(38px, 6.4vw, 76px);
      font-weight: 700;
      letter-spacing: 0.24em;
      padding-left: 0.24em;
      line-height: 1.02;
      text-transform: uppercase;
      background: linear-gradient(180deg, #faf1de 0%, #dfd0b4 48%, #a99272 82%, #7d6854 100%);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      filter:
        drop-shadow(0 4px 18px rgba(0, 0, 0, 0.94))
        drop-shadow(0 0 28px rgba(176, 54, 42, 0.28));
    }

    .em-title-rule-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 14px;
      margin-top: 8px;
      width: min(470px, 86vw);
    }

    .em-title-rule {
      flex: 1;
      height: 1px;
      background: linear-gradient(90deg, rgba(192, 146, 86, 0), rgba(214, 162, 92, 0.72), rgba(192, 146, 86, 0));
    }

    .em-title-sub {
      margin: 0;
      font-size: clamp(13px, 1.75vw, 19px);
      font-weight: 600;
      letter-spacing: 0.36em;
      padding-left: 0.36em;
      text-transform: uppercase;
      color: #e8b367;
      text-shadow:
        0 2px 10px rgba(0, 0, 0, 0.96),
        0 0 18px rgba(214, 96, 38, 0.42);
    }

    .em-title-tagline {
      margin: 8px 0 0;
      font-size: clamp(12px, 1.25vw, 15px);
      font-style: italic;
      letter-spacing: 0.14em;
      color: rgba(218, 206, 192, 0.84);
      text-shadow: 0 2px 10px rgba(0, 0, 0, 0.95);
    }

    .em-title-middle {
      position: relative;
      z-index: 1;
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 24px;
      margin: auto 0 14px;
      width: 100%;
      flex-wrap: wrap;
    }

    .em-title-menu {
      display: flex;
      flex-direction: column;
      gap: 10px;
      width: min(350px, 100%);
      padding: 16px 18px;
      background: linear-gradient(165deg, rgba(14, 12, 15, 0.68), rgba(9, 8, 12, 0.78));
      border: 1px solid rgba(182, 144, 88, 0.34);
      box-shadow:
        0 14px 36px rgba(0, 0, 0, 0.65),
        inset 0 0 0 1px rgba(255, 226, 172, 0.05);
      backdrop-filter: blur(3px);
      border-radius: 2px;
      box-sizing: border-box;
    }

    .em-title-btn {
      position: relative;
      appearance: none;
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 12px 16px;
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.2em;
      text-transform: uppercase;
      color: #eadbc2;
      background: linear-gradient(90deg, rgba(32, 25, 22, 0.76), rgba(18, 15, 18, 0.76));
      border: 1px solid rgba(174, 140, 92, 0.36);
      border-radius: 2px;
      cursor: pointer;
      text-align: left;
      transition: border-color 150ms, background 150ms, color 150ms, transform 120ms, box-shadow 150ms;
      box-sizing: border-box;
    }

    .em-title-btn::before {
      content: '✦';
      font-size: 10px;
      color: rgba(214, 168, 96, 0.55);
      transition: color 150ms, transform 150ms;
      flex-shrink: 0;
    }

    .em-title-btn-label {
      flex: 1;
    }

    .em-title-btn-arrow {
      font-size: 11px;
      color: rgba(214, 176, 114, 0.52);
      letter-spacing: 0;
      transition: transform 150ms, color 150ms;
      flex-shrink: 0;
    }

    .em-title-btn:hover {
      border-color: #f0bf68;
      color: #fff5de;
      background: linear-gradient(90deg, rgba(64, 42, 24, 0.88), rgba(28, 20, 20, 0.86));
      box-shadow: 0 0 18px rgba(235, 154, 56, 0.24);
      transform: translateX(3px);
    }

    .em-title-btn:hover::before,
    .em-title-btn:hover .em-title-btn-arrow {
      color: #ffd37d;
    }

    .em-title-btn.em-primary {
      border-color: rgba(238, 174, 78, 0.72);
      color: #fff1d0;
      background: linear-gradient(90deg, rgba(84, 48, 20, 0.86), rgba(38, 22, 18, 0.86));
      box-shadow:
        0 0 22px rgba(232, 134, 42, 0.24),
        inset 0 0 16px rgba(255, 184, 74, 0.10);
    }

    .em-title-btn.em-primary::before {
      color: #ffc55c;
    }

    .em-title-btn.em-primary:hover {
      border-color: #ffd984;
      background: linear-gradient(90deg, rgba(110, 62, 24, 0.92), rgba(48, 26, 20, 0.90));
      box-shadow: 0 0 26px rgba(248, 162, 54, 0.36);
    }

    .em-title-btn.em-confirm-danger {
      font-size: 11px;
      letter-spacing: 0.08em;
      line-height: 1.35;
      text-transform: none;
      border-color: rgba(224, 82, 88, 0.88);
      color: #ffe3e3;
      background: linear-gradient(90deg, rgba(108, 24, 28, 0.92), rgba(44, 14, 18, 0.90));
      box-shadow:
        0 0 20px rgba(217, 74, 79, 0.36),
        inset 0 0 14px rgba(255, 92, 98, 0.14);
    }

    .em-title-btn.em-confirm-danger::before,
    .em-title-btn.em-confirm-danger .em-title-btn-arrow {
      color: #ff8c90;
    }

    .em-title-btn.em-confirm-danger:hover {
      border-color: #ff9c9f;
      color: #ffffff;
      background: linear-gradient(90deg, rgba(132, 28, 34, 0.96), rgba(56, 16, 20, 0.94));
      box-shadow: 0 0 24px rgba(235, 84, 90, 0.5);
    }

    .em-title-save-summary {
      margin-top: -6px;
      padding: 5px 12px 6px 14px;
      font-family: ui-monospace, 'Cascadia Mono', 'SFMono-Regular', Menlo, monospace;
      font-size: 10.5px;
      letter-spacing: 0.07em;
      color: rgba(236, 212, 166, 0.88);
      background: rgba(16, 13, 12, 0.72);
      border-left: 2px solid rgba(238, 174, 78, 0.65);
      border-right: 1px solid rgba(174, 140, 92, 0.24);
      border-bottom: 1px solid rgba(174, 140, 92, 0.24);
      border-radius: 0 0 2px 2px;
      text-shadow: 0 1px 4px rgba(0, 0, 0, 0.9);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .em-title-btn.em-codex-active {
      border-color: rgba(212, 166, 98, 0.78);
      background: linear-gradient(90deg, rgba(52, 38, 26, 0.86), rgba(26, 20, 22, 0.86));
    }

    .em-hidden {
      display: none !important;
    }

    .em-codex-panel {
      display: none;
      flex: 1;
      min-width: min(460px, 100%);
      max-width: 640px;
      max-height: 54vh;
      overflow-y: auto;
      padding: 16px 20px;
      background: linear-gradient(160deg, rgba(25, 20, 17, 0.90) 0%, rgba(14, 11, 14, 0.92) 100%);
      border: 1px solid rgba(190, 150, 92, 0.46);
      box-shadow:
        0 18px 46px rgba(0, 0, 0, 0.78),
        inset 0 0 28px rgba(0, 0, 0, 0.56);
      backdrop-filter: blur(5px);
      border-radius: 2px;
      box-sizing: border-box;
      scrollbar-width: thin;
      scrollbar-color: rgba(182, 144, 88, 0.45) rgba(12, 10, 12, 0.5);
    }

    .em-codex-panel.em-codex-open {
      display: block;
      animation: emCodexUnfurl 180ms ease-out forwards;
    }

    @keyframes emCodexUnfurl {
      from { opacity: 0; transform: translateY(8px); }
      to { opacity: 1; transform: translateY(0); }
    }

    .em-codex-header {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 8px;
      margin-bottom: 12px;
      border-bottom: 1px solid rgba(186, 148, 92, 0.28);
    }

    .em-codex-title {
      margin: 0;
      font-size: 13px;
      letter-spacing: 0.2em;
      text-transform: uppercase;
      color: #f0d7a6;
    }

    .em-codex-sub {
      font-size: 10px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: rgba(198, 176, 142, 0.65);
    }

    .em-codex-columns {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
    }

    @media (max-width: 720px) {
      .em-codex-columns {
        grid-template-columns: 1fr;
      }
    }

    .em-codex-group-title {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: #d9ac64;
      margin-bottom: 7px;
      padding-bottom: 4px;
      border-bottom: 1px solid rgba(186, 148, 92, 0.18);
    }

    .em-codex-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .em-codex-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 11.5px;
      color: rgba(230, 216, 194, 0.9);
    }

    .em-codex-key {
      display: inline-block;
      padding: 2px 6px;
      min-width: 34px;
      text-align: center;
      font-family: ui-monospace, 'Cascadia Mono', 'SFMono-Regular', Menlo, monospace;
      font-size: 10px;
      font-weight: 700;
      color: #f8dfa4;
      background: rgba(42, 32, 24, 0.85);
      border: 1px solid rgba(196, 156, 96, 0.42);
      border-radius: 2px;
      flex-shrink: 0;
    }

    .em-codex-action {
      text-align: right;
      color: rgba(220, 206, 184, 0.86);
      font-size: 11px;
    }

    .em-codex-oath {
      margin-top: 12px;
      padding-top: 9px;
      border-top: 1px solid rgba(186, 148, 92, 0.22);
      font-size: 11px;
      font-style: italic;
      line-height: 1.45;
      color: rgba(208, 190, 162, 0.78);
    }

    .em-title-footer {
      position: relative;
      z-index: 1;
      display: flex;
      align-items: flex-end;
      justify-content: flex-end;
      gap: 18px;
      flex-wrap: wrap;
      padding-top: 10px;
      border-top: 1px solid rgba(178, 142, 88, 0.22);
    }

    .em-title-footnote {
      font-size: 10.5px;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: rgba(214, 196, 166, 0.72);
      text-shadow: 0 1px 6px rgba(0, 0, 0, 0.9);
      text-align: right;
    }
  `;
  document.head.appendChild(style);
}
