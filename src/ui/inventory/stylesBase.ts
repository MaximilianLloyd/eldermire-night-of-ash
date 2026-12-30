export const INVENTORY_BASE_CSS = `
  .em-inv-backdrop {
    position: fixed;
    inset: 0;
    z-index: 510;
    pointer-events: auto;
    display: none;
    align-items: center;
    justify-content: center;
    padding: 18px;
    background:
      radial-gradient(ellipse at center, rgba(16, 13, 20, 0.78) 0%, rgba(4, 4, 7, 0.92) 78%, rgba(2, 2, 4, 0.97) 100%);
    backdrop-filter: blur(4px);
    -webkit-backdrop-filter: blur(4px);
    box-sizing: border-box;
    user-select: none;
    color: #ddd4c3;
    font-family: 'Cinzel', 'Palatino Linotype', 'Book Antiqua', Georgia, serif;
  }

  .em-inv-backdrop.is-open {
    display: flex;
    animation: emInvFadeIn 160ms ease-out;
  }

  .em-inv-backdrop *,
  .em-inv-backdrop *::before,
  .em-inv-backdrop *::after {
    box-sizing: border-box;
  }

  @keyframes emInvFadeIn {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  @keyframes emInvGoldPulse {
    0%, 100% {
      box-shadow: 0 0 10px rgba(214, 170, 88, 0.28), inset 0 0 12px rgba(214, 170, 88, 0.14);
      border-color: #c8a258;
    }
    50% {
      box-shadow: 0 0 22px rgba(240, 198, 108, 0.62), inset 0 0 18px rgba(240, 198, 108, 0.26);
      border-color: #f3d58c;
    }
  }

  @keyframes emInvDangerPulse {
    0%, 100% {
      box-shadow: 0 0 10px rgba(226, 78, 78, 0.34), inset 0 0 12px rgba(226, 78, 78, 0.18);
      border-color: #df6668;
    }
    50% {
      box-shadow: 0 0 20px rgba(255, 114, 96, 0.68), inset 0 0 18px rgba(255, 114, 96, 0.3);
      border-color: #ff9c87;
    }
  }

  .em-inv-shell {
    position: relative;
    width: min(1240px, 96vw);
    height: min(810px, 92vh);
    display: flex;
    flex-direction: column;
    background:
      linear-gradient(180deg, #16141a 0%, #0e0d12 48%, #0a090d 100%);
    border: 2px solid #6f583a;
    box-shadow:
      0 26px 70px rgba(0, 0, 0, 0.88),
      0 0 0 1px #1e1913,
      0 0 0 4px rgba(102, 80, 50, 0.32),
      inset 0 1px 0 rgba(235, 204, 142, 0.24),
      inset 0 0 40px rgba(0, 0, 0, 0.72);
    overflow: hidden;
  }

  .em-inv-shell::before {
    content: '';
    position: absolute;
    inset: 5px;
    border: 1px solid rgba(154, 123, 79, 0.26);
    pointer-events: none;
    z-index: 3;
  }

  .em-inv-shell::after {
    content: '';
    position: absolute;
    inset: 0;
    background-image: repeating-linear-gradient(
      0deg,
      rgba(255, 255, 255, 0.015) 0px,
      rgba(255, 255, 255, 0.015) 1px,
      transparent 1px,
      transparent 3px
    );
    pointer-events: none;
    z-index: 4;
  }

  .em-inv-header {
    position: relative;
    z-index: 5;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 14px 22px 12px;
    background: linear-gradient(180deg, #1c1820 0%, #110f15 100%);
    border-bottom: 1px solid #59462f;
    box-shadow: inset 0 -1px 0 rgba(0, 0, 0, 0.75);
    flex-shrink: 0;
  }

  .em-inv-brand {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 210px;
  }

  .em-inv-brand-title {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    letter-spacing: 0.16em;
    color: #e4c98e;
    text-shadow: 0 2px 6px rgba(0, 0, 0, 0.85);
    text-transform: uppercase;
  }

  .em-inv-brand-sub {
    font-size: 11px;
    letter-spacing: 0.14em;
    color: #9b907f;
    text-transform: uppercase;
  }

  .em-inv-tabs {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    justify-content: center;
  }

  .em-inv-tab {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 9px 18px;
    background: linear-gradient(180deg, #1a171f 0%, #100e14 100%);
    border: 1px solid #4d3d29;
    color: #a89d8b;
    font-family: inherit;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.13em;
    text-transform: uppercase;
    cursor: pointer;
    transition: border-color 120ms ease, color 120ms ease, background 120ms ease, transform 90ms ease;
  }

  .em-inv-tab:hover {
    color: #ead3a1;
    border-color: #9a7c4f;
    background: linear-gradient(180deg, #25202a 0%, #15121a 100%);
  }

  .em-inv-tab.is-active {
    color: #f3dca4;
    border-color: #c8a258;
    background: linear-gradient(180deg, #2b231b 0%, #181312 100%);
    box-shadow:
      0 0 14px rgba(196, 152, 74, 0.22),
      inset 0 1px 0 rgba(255, 226, 165, 0.26);
  }

  .em-inv-tab.is-active::after {
    content: '';
    position: absolute;
    left: 16%;
    right: 16%;
    bottom: -2px;
    height: 2px;
    background: linear-gradient(90deg, transparent, #e6c37a, transparent);
  }

  .em-inv-tab-badge {
    padding: 1px 6px;
    border-radius: 2px;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.06em;
    background: rgba(154, 123, 79, 0.2);
    border: 1px solid rgba(182, 146, 89, 0.42);
    color: #d6bc89;
    font-variant-numeric: tabular-nums;
  }

  .em-inv-tab-badge.is-gold-alert {
    background: rgba(218, 168, 68, 0.24);
    border-color: #eac46f;
    color: #ffe299;
    animation: emInvGoldPulse 1.8s infinite ease-in-out;
  }

  .em-inv-close-btn {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 7px 13px;
    background: linear-gradient(180deg, #231618 0%, #140c0e 100%);
    border: 1px solid #6b3b3d;
    color: #d9b6b6;
    font-family: inherit;
    font-size: 11px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    cursor: pointer;
    transition: all 120ms ease;
    flex-shrink: 0;
  }

  .em-inv-close-btn:hover {
    border-color: #b8585b;
    color: #fff0f0;
    background: linear-gradient(180deg, #351b1e 0%, #1c0f11 100%);
  }

  .em-inv-body {
    position: relative;
    z-index: 5;
    flex: 1;
    min-height: 0;
    display: flex;
    padding: 16px 20px;
    overflow: hidden;
  }

  .em-inv-scroll {
    overflow-y: auto;
    overflow-x: hidden;
    scrollbar-width: thin;
    scrollbar-color: #6b5438 #0d0c11;
  }

  .em-inv-scroll::-webkit-scrollbar {
    width: 7px;
  }

  .em-inv-scroll::-webkit-scrollbar-track {
    background: #0c0b10;
    border-left: 1px solid rgba(111, 88, 58, 0.25);
  }

  .em-inv-scroll::-webkit-scrollbar-thumb {
    background: linear-gradient(180deg, #7f6440 0%, #4d3b25 100%);
    border: 1px solid #2b2116;
  }

  .em-inv-scroll::-webkit-scrollbar-thumb:hover {
    background: #a48354;
  }

  .em-inv-panel {
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: linear-gradient(180deg, rgba(20, 18, 25, 0.94) 0%, rgba(11, 10, 15, 0.97) 100%);
    border: 1px solid #493a27;
    box-shadow:
      inset 0 1px 0 rgba(218, 186, 128, 0.12),
      inset 0 0 24px rgba(0, 0, 0, 0.55);
  }

  .em-inv-panel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 14px;
    background: linear-gradient(180deg, rgba(34, 28, 24, 0.85) 0%, rgba(17, 15, 20, 0.9) 100%);
    border-bottom: 1px solid #433423;
    flex-shrink: 0;
  }

  .em-inv-panel-title {
    margin: 0;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.15em;
    color: #d7bc87;
    text-transform: uppercase;
  }

  .em-inv-panel-meta {
    font-size: 11px;
    color: #8f8474;
    letter-spacing: 0.08em;
    font-variant-numeric: tabular-nums;
  }

  .em-inv-subhead {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.18em;
    color: #9e8865;
    text-transform: uppercase;
    padding-bottom: 4px;
    border-bottom: 1px solid rgba(111, 88, 58, 0.34);
    margin-top: 2px;
  }

  .em-inv-forge-suffix {
    color: #ffd36b;
    font-weight: 800;
    text-shadow: 0 0 8px rgba(255, 198, 72, 0.55);
    letter-spacing: 0.03em;
  }

  .em-inv-footer {
    position: relative;
    z-index: 5;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    padding: 8px 22px;
    background: #0b0a0e;
    border-top: 1px solid #463725;
    font-size: 11px;
    color: #8e8373;
    letter-spacing: 0.09em;
    flex-shrink: 0;
    flex-wrap: wrap;
  }

  .em-inv-footer-stats {
    display: flex;
    align-items: center;
    gap: 16px;
    flex-wrap: wrap;
    font-variant-numeric: tabular-nums;
  }

  .em-inv-footer-stats strong {
    color: #dfca9b;
    font-weight: 700;
  }

  .em-inv-kbd {
    display: inline-block;
    padding: 1px 5px;
    margin: 0 2px;
    font-size: 10px;
    color: #d7c39a;
    background: #1a1720;
    border: 1px solid #59462f;
  }

  @media (max-width: 1040px) {
    .em-inv-eq-layout {
      grid-template-columns: 225px minmax(240px, 1fr) 310px;
    }
  }

  @media (max-width: 860px) {
    .em-inv-header {
      flex-wrap: wrap;
      padding: 10px 14px;
    }
    .em-inv-eq-layout,
    .em-inv-char-layout,
    .em-inv-lore-layout {
      grid-template-columns: 1fr;
      overflow-y: auto;
    }
    .em-inv-panel {
      min-height: 280px;
    }
  }
`;
