import {
  BIOMES,
  BIOME_LIST,
  FOG_GRID_SIZE,
  LANDMARKS,
  ROAD_SEGMENTS,
  WORLD_HALF,
  WORLD_SIZE,
} from '../game/config';
import type { TerrainSystem } from '../game/terrain';
import type {
  BiomeId,
  BiomeMeta,
  ElderSealInfo,
  ShrineInfo,
} from '../game/types';

export interface MapRenderState {
  playerPos: { x: number; z: number };
  playerYaw: number;
  fogGrid: Uint8Array;
  shrines: ShrineInfo[];
  elderSeals: ElderSealInfo[];
  discoveredLandmarks: string[];
  defeatedBosses: string[];
  explorationPercent: number;
}

export interface MapModalCallbacks {
  onFastTravel: (shrineId: string) => void;
  onClose: () => void;
}

interface MapHitTarget {
  kind: 'shrine' | 'seal' | 'boss' | 'landmark';
  id: string;
  x: number;
  y: number;
  radius: number;
  title: string;
  subtitle: string;
  hint?: string;
  clickable: boolean;
  shrineId?: string;
}

const STYLE_ELEMENT_ID = 'eldermire-map-modal-styles';
const BASE_MAP_SIZE = 512;
const TERRAIN_SAMPLE_SIZE = 256;
const FOG_CANVAS_SIZE = 256;
const ROMAN_TIERS = ['I', 'II', 'III', 'IV', 'V'] as const;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function worldToMap(wx: number, wz: number, size = BASE_MAP_SIZE): { x: number; y: number } {
  const u = (wx + WORLD_HALF) / WORLD_SIZE;
  const v = (wz + WORLD_HALF) / WORLD_SIZE;
  return {
    x: clamp(u, 0, 1) * size,
    y: clamp(v, 0, 1) * size,
  };
}

function hash2D(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function parseColorToRgb(raw: unknown): [number, number, number] {
  if (Array.isArray(raw) && raw.length >= 3) {
    const r0 = Number(raw[0]);
    const g0 = Number(raw[1]);
    const b0 = Number(raw[2]);
    if (Number.isFinite(r0) && Number.isFinite(g0) && Number.isFinite(b0)) {
      const normalized = r0 <= 1 && g0 <= 1 && b0 <= 1 && (r0 > 0 || g0 > 0 || b0 > 0);
      const scale = normalized ? 255 : 1;
      return [
        clamp(Math.round(r0 * scale), 0, 255),
        clamp(Math.round(g0 * scale), 0, 255),
        clamp(Math.round(b0 * scale), 0, 255),
      ];
    }
  }

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const hex = Math.floor(raw) >>> 0;
    return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('#')) {
      const hex = trimmed.slice(1);
      if (hex.length === 3) {
        const r = parseInt(hex[0] + hex[0], 16);
        const g = parseInt(hex[1] + hex[1], 16);
        const b = parseInt(hex[2] + hex[2], 16);
        if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
          return [r, g, b];
        }
      } else if (hex.length >= 6) {
        const r = parseInt(hex.slice(0, 2), 16);
        const g = parseInt(hex.slice(2, 4), 16);
        const b = parseInt(hex.slice(4, 6), 16);
        if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
          return [r, g, b];
        }
      }
    }

    const rgbMatch = /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/i.exec(trimmed);
    if (rgbMatch) {
      return [
        clamp(Math.round(Number(rgbMatch[1])), 0, 255),
        clamp(Math.round(Number(rgbMatch[2])), 0, 255),
        clamp(Math.round(Number(rgbMatch[3])), 0, 255),
      ];
    }
  }

  if (raw && typeof raw === 'object' && 'r' in raw && 'g' in raw && 'b' in raw) {
    const rec = raw as { r: unknown; g: unknown; b: unknown };
    const r0 = Number(rec.r);
    const g0 = Number(rec.g);
    const b0 = Number(rec.b);
    if (Number.isFinite(r0) && Number.isFinite(g0) && Number.isFinite(b0)) {
      const normalized = r0 <= 1 && g0 <= 1 && b0 <= 1 && (r0 > 0 || g0 > 0 || b0 > 0);
      const scale = normalized ? 255 : 1;
      return [
        clamp(Math.round(r0 * scale), 0, 255),
        clamp(Math.round(g0 * scale), 0, 255),
        clamp(Math.round(b0 * scale), 0, 255),
      ];
    }
  }

  return [58, 54, 46];
}

function isFogCellExplored(fogGrid: Uint8Array, gx: number, gz: number): boolean {
  if (gx < 0 || gz < 0 || gx >= FOG_GRID_SIZE || gz >= FOG_GRID_SIZE) {
    return false;
  }
  const idx = gz * FOG_GRID_SIZE + gx;
  return idx >= 0 && idx < fogGrid.length && fogGrid[idx] !== 0;
}

function isWorldExplored(
  wx: number,
  wz: number,
  fogGrid: Uint8Array,
  cellRadius = 0
): boolean {
  if (!fogGrid || fogGrid.length === 0) return false;
  const cx = clamp(
    Math.floor(((wx + WORLD_HALF) / WORLD_SIZE) * FOG_GRID_SIZE),
    0,
    FOG_GRID_SIZE - 1
  );
  const cz = clamp(
    Math.floor(((wz + WORLD_HALF) / WORLD_SIZE) * FOG_GRID_SIZE),
    0,
    FOG_GRID_SIZE - 1
  );

  if (cellRadius <= 0) {
    return isFogCellExplored(fogGrid, cx, cz);
  }

  for (let dz = -cellRadius; dz <= cellRadius; dz++) {
    for (let dx = -cellRadius; dx <= cellRadius; dx++) {
      if (isFogCellExplored(fogGrid, cx + dx, cz + dz)) {
        return true;
      }
    }
  }
  return false;
}

function isBiomeExplored(
  biome: BiomeMeta,
  fogGrid: Uint8Array,
  discoveredLandmarks: Set<string>
): boolean {
  for (const lm of LANDMARKS) {
    if (lm.biome === biome.id && discoveredLandmarks.has(lm.id)) {
      return true;
    }
  }
  if (isWorldExplored(biome.centerX, biome.centerZ, fogGrid, 2)) {
    return true;
  }
  const r = biome.radius * 0.45;
  return (
    isWorldExplored(biome.centerX + r, biome.centerZ, fogGrid, 1) ||
    isWorldExplored(biome.centerX - r, biome.centerZ, fogGrid, 1) ||
    isWorldExplored(biome.centerX, biome.centerZ + r, fogGrid, 1) ||
    isWorldExplored(biome.centerX, biome.centerZ - r, fogGrid, 1)
  );
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function injectMapStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ELEMENT_ID)) {
    return;
  }
  const style = document.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = `
    .em-map-backdrop {
      position: fixed;
      inset: 0;
      z-index: 42;
      display: none;
      align-items: center;
      justify-content: center;
      padding: 18px;
      background:
        radial-gradient(circle at 50% 45%, rgba(16, 13, 18, 0.72), rgba(4, 4, 7, 0.90) 78%);
      backdrop-filter: blur(4px);
      pointer-events: auto;
      user-select: none;
      font-family: 'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif;
      color: #e4d5ba;
      box-sizing: border-box;
    }

    .em-map-backdrop.em-map-open {
      display: flex;
      animation: emMapFadeIn 190ms ease-out forwards;
    }

    @keyframes emMapFadeIn {
      from { opacity: 0; transform: scale(0.985); }
      to { opacity: 1; transform: scale(1); }
    }

    .em-map-shell {
      position: relative;
      width: min(980px, 96vw);
      max-height: 92vh;
      display: flex;
      flex-direction: column;
      background:
        linear-gradient(165deg, rgba(28, 22, 18, 0.98) 0%, rgba(16, 13, 14, 0.98) 60%, rgba(12, 10, 12, 0.99) 100%);
      border: 1px solid rgba(186, 148, 92, 0.48);
      box-shadow:
        0 26px 70px rgba(0, 0, 0, 0.88),
        inset 0 0 0 1px rgba(255, 224, 165, 0.08),
        inset 0 0 42px rgba(0, 0, 0, 0.65);
      border-radius: 3px;
      overflow: hidden;
      box-sizing: border-box;
    }

    .em-map-shell::before {
      content: '';
      position: absolute;
      inset: 5px;
      border: 1px solid rgba(154, 122, 74, 0.22);
      pointer-events: none;
      z-index: 2;
    }

    .em-map-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 14px 22px 12px;
      border-bottom: 1px solid rgba(176, 140, 86, 0.26);
      background: linear-gradient(180deg, rgba(44, 34, 24, 0.52), rgba(20, 16, 14, 0.2));
      flex-shrink: 0;
    }

    .em-map-title-group {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .em-map-title {
      margin: 0;
      font-size: 18px;
      letter-spacing: 0.22em;
      text-transform: uppercase;
      color: #f0dfb9;
      text-shadow: 0 2px 8px rgba(0, 0, 0, 0.85);
      font-weight: 600;
    }

    .em-map-subtitle {
      font-size: 11px;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: rgba(196, 174, 138, 0.72);
    }

    .em-map-stats {
      display: flex;
      align-items: center;
      gap: 14px;
      flex-wrap: wrap;
      justify-content: flex-end;
    }

    .em-map-pill {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 6px 12px;
      background: rgba(11, 9, 12, 0.65);
      border: 1px solid rgba(168, 134, 84, 0.28);
      border-radius: 2px;
      min-width: 126px;
    }

    .em-map-pill-top {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
      font-size: 10px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: rgba(208, 186, 148, 0.76);
    }

    .em-map-pill-value {
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 0.06em;
      color: #f5cd7c;
    }

    .em-map-pill-value.em-seal-val {
      color: #e47aa6;
    }

    .em-map-progress-track {
      width: 100%;
      height: 4px;
      background: rgba(255, 255, 255, 0.08);
      border-radius: 1px;
      overflow: hidden;
    }

    .em-map-progress-fill {
      height: 100%;
      width: 0%;
      background: linear-gradient(90deg, #9a6c30, #e8b85a);
      box-shadow: 0 0 8px rgba(232, 184, 90, 0.55);
      transition: width 220ms ease-out;
    }

    .em-map-close-btn {
      appearance: none;
      background: linear-gradient(180deg, rgba(48, 34, 28, 0.85), rgba(24, 17, 16, 0.92));
      border: 1px solid rgba(190, 148, 92, 0.45);
      color: #ebd9b8;
      padding: 8px 13px;
      font-family: inherit;
      font-size: 11px;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      cursor: pointer;
      border-radius: 2px;
      transition: border-color 140ms, background 140ms, color 140ms;
    }

    .em-map-close-btn:hover {
      border-color: #f0c26b;
      color: #fff3d6;
      background: linear-gradient(180deg, rgba(72, 48, 34, 0.95), rgba(34, 22, 18, 0.96));
    }

    .em-map-body {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 310px;
      gap: 0;
      min-height: 0;
      flex: 1;
      overflow: hidden;
    }

    @media (max-width: 820px) {
      .em-map-body {
        grid-template-columns: 1fr;
        overflow-y: auto;
      }
    }

    .em-map-stage {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 16px 18px 14px;
      background:
        radial-gradient(circle at 50% 50%, rgba(36, 28, 22, 0.42), rgba(9, 8, 10, 0.86));
      border-right: 1px solid rgba(176, 140, 86, 0.22);
      min-width: 0;
    }

    .em-map-canvas-wrap {
      position: relative;
      width: min(560px, 64vh, 100%);
      aspect-ratio: 1 / 1;
      border: 2px solid rgba(176, 138, 82, 0.56);
      box-shadow:
        0 12px 34px rgba(0, 0, 0, 0.82),
        0 0 0 1px rgba(10, 8, 8, 0.95),
        inset 0 0 24px rgba(0, 0, 0, 0.65);
      background: #0c0a0d;
      overflow: hidden;
      border-radius: 2px;
    }

    .em-map-canvas {
      display: block;
      width: 100%;
      height: 100%;
      cursor: crosshair;
    }

    .em-map-canvas.em-map-pointer {
      cursor: pointer;
    }

    .em-map-tooltip {
      position: absolute;
      left: 0;
      top: 0;
      z-index: 6;
      pointer-events: none;
      opacity: 0;
      transform: translate(-50%, -115%);
      transition: opacity 110ms ease-out;
      min-width: 148px;
      max-width: 240px;
      padding: 7px 10px;
      background: rgba(14, 11, 14, 0.95);
      border: 1px solid rgba(206, 166, 102, 0.58);
      box-shadow: 0 8px 22px rgba(0, 0, 0, 0.85);
      border-radius: 2px;
      text-align: left;
    }

    .em-map-tooltip.em-visible {
      opacity: 1;
    }

    .em-map-tooltip-title {
      font-size: 12px;
      font-weight: 700;
      color: #f4e2bc;
      letter-spacing: 0.04em;
      line-height: 1.25;
    }

    .em-map-tooltip-sub {
      font-size: 10px;
      color: rgba(196, 178, 152, 0.82);
      margin-top: 2px;
      line-height: 1.3;
    }

    .em-map-tooltip-hint {
      font-size: 10px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #f5ba57;
      margin-top: 4px;
      padding-top: 4px;
      border-top: 1px solid rgba(196, 154, 92, 0.22);
    }

    .em-map-stage-footer {
      width: min(560px, 64vh, 100%);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-top: 9px;
      font-size: 11px;
      color: rgba(202, 180, 144, 0.72);
      letter-spacing: 0.06em;
    }

    .em-map-coords {
      font-family: ui-monospace, 'Cascadia Mono', 'SFMono-Regular', Menlo, monospace;
      font-size: 10px;
      color: rgba(188, 166, 132, 0.65);
    }

    .em-map-sidebar {
      display: flex;
      flex-direction: column;
      min-height: 0;
      background: linear-gradient(180deg, rgba(18, 14, 16, 0.88), rgba(11, 9, 12, 0.96));
      overflow-y: auto;
      padding: 14px 16px 16px;
      gap: 16px;
      scrollbar-width: thin;
      scrollbar-color: rgba(176, 138, 84, 0.45) rgba(12, 10, 12, 0.6);
    }

    .em-map-section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-bottom: 6px;
      border-bottom: 1px solid rgba(176, 140, 86, 0.24);
      margin-bottom: 8px;
    }

    .em-map-section-title {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: #dfc38e;
    }

    .em-map-section-count {
      font-size: 10px;
      letter-spacing: 0.1em;
      color: rgba(202, 180, 144, 0.68);
    }

    .em-shrine-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .em-shrine-btn {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 10px;
      background: linear-gradient(90deg, rgba(44, 30, 20, 0.62), rgba(24, 18, 17, 0.72));
      border: 1px solid rgba(212, 148, 66, 0.34);
      border-radius: 2px;
      color: #efe1c4;
      text-align: left;
      font-family: inherit;
      cursor: pointer;
      transition: border-color 140ms, background 140ms, transform 110ms, box-shadow 140ms;
    }

    .em-shrine-btn:hover:not(:disabled) {
      border-color: #f6bd58;
      background: linear-gradient(90deg, rgba(76, 48, 22, 0.78), rgba(34, 24, 18, 0.85));
      box-shadow: 0 0 14px rgba(245, 172, 64, 0.2);
      transform: translateX(2px);
    }

    .em-shrine-btn:disabled {
      cursor: default;
      opacity: 0.56;
      background: rgba(18, 16, 20, 0.55);
      border-color: rgba(126, 122, 128, 0.2);
    }

    .em-shrine-left {
      display: flex;
      align-items: center;
      gap: 9px;
      min-width: 0;
    }

    .em-shrine-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .em-shrine-dot.kindled {
      background: radial-gradient(circle at 40% 35%, #fff6d2, #ffab38 55%, #b84a12 100%);
      box-shadow: 0 0 9px rgba(255, 174, 58, 0.9);
    }

    .em-shrine-dot.unkindled {
      background: #676b74;
      border: 1px solid #969ba6;
    }

    .em-shrine-dot.unknown {
      background: rgba(88, 84, 92, 0.4);
      border: 1px dashed rgba(140, 134, 146, 0.45);
    }

    .em-shrine-meta {
      display: flex;
      flex-direction: column;
      gap: 1px;
      min-width: 0;
    }

    .em-shrine-name {
      font-size: 12px;
      font-weight: 600;
      color: #f3e4c6;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .em-shrine-biome {
      font-size: 10px;
      color: rgba(188, 172, 148, 0.68);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .em-shrine-tag {
      font-size: 9px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      padding: 3px 6px;
      border-radius: 2px;
      flex-shrink: 0;
    }

    .em-shrine-tag.travel {
      color: #ffd078;
      border: 1px solid rgba(240, 176, 74, 0.46);
      background: rgba(118, 68, 18, 0.32);
    }

    .em-shrine-tag.cold {
      color: rgba(164, 166, 176, 0.72);
      border: 1px solid rgba(130, 134, 146, 0.25);
    }

    .em-legend-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 7px;
    }

    .em-legend-item {
      display: flex;
      align-items: center;
      gap: 9px;
      font-size: 11px;
      color: rgba(214, 198, 172, 0.84);
      line-height: 1.25;
    }

    .em-legend-icon {
      width: 18px;
      height: 18px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .em-legend-sub {
      color: rgba(174, 158, 134, 0.62);
      font-size: 10px;
    }
  `;
  document.head.appendChild(style);
}

export class MapModal {
  private readonly terrain: TerrainSystem;
  private readonly callbacks: MapModalCallbacks;

  private readonly backdropEl: HTMLDivElement;
  private readonly mapCanvas: HTMLCanvasElement;
  private readonly mapCtx: CanvasRenderingContext2D;
  private readonly tooltipEl: HTMLDivElement;
  private readonly coordsEl: HTMLSpanElement;
  private readonly explorationValueEl: HTMLSpanElement;
  private readonly explorationFillEl: HTMLDivElement;
  private readonly sealsValueEl: HTMLSpanElement;
  private readonly shrineCountEl: HTMLSpanElement;
  private readonly shrineListEl: HTMLDivElement;

  private baseCanvas: HTMLCanvasElement | null = null;
  private fogMaskCanvas: HTMLCanvasElement;
  private fogMaskCtx: CanvasRenderingContext2D;
  private fogShroudCanvas: HTMLCanvasElement;
  private fogShroudCtx: CanvasRenderingContext2D;
  private cloudPatternCanvas: HTMLCanvasElement;

  private opened = false;
  private currentState: MapRenderState | null = null;
  private hitTargets: MapHitTarget[] = [];
  private hoveredTarget: MapHitTarget | null = null;
  private highlightedShrineId: string | null = null;
  private rafId: number | null = null;
  private lastSidebarSig = '';

  constructor(
    root: HTMLElement,
    terrain: TerrainSystem,
    callbacks: MapModalCallbacks
  ) {
    this.terrain = terrain;
    this.callbacks = callbacks;

    injectMapStyles();

    this.fogMaskCanvas = document.createElement('canvas');
    this.fogMaskCanvas.width = FOG_GRID_SIZE + 2;
    this.fogMaskCanvas.height = FOG_GRID_SIZE + 2;
    const fmCtx = this.fogMaskCanvas.getContext('2d');
    if (!fmCtx) throw new Error('MapModal: Unable to create 2D context for fog mask');
    this.fogMaskCtx = fmCtx;

    this.fogShroudCanvas = document.createElement('canvas');
    this.fogShroudCanvas.width = FOG_CANVAS_SIZE;
    this.fogShroudCanvas.height = FOG_CANVAS_SIZE;
    const fsCtx = this.fogShroudCanvas.getContext('2d');
    if (!fsCtx) throw new Error('MapModal: Unable to create 2D context for fog shroud');
    this.fogShroudCtx = fsCtx;

    this.cloudPatternCanvas = this.createInkCloudTexture();

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'em-map-backdrop';
    this.backdropEl.setAttribute('role', 'dialog');
    this.backdropEl.setAttribute('aria-modal', 'true');
    this.backdropEl.setAttribute('aria-label', 'Parchment Map of Eldermire');

    this.backdropEl.innerHTML = `
      <div class="em-map-shell">
        <header class="em-map-header">
          <div class="em-map-title-group">
            <h2 class="em-map-title">Cartography of Eldermire</h2>
            <span class="em-map-subtitle">Weathered Atlas · Night of Ash</span>
          </div>
          <div class="em-map-stats">
            <div class="em-map-pill">
              <div class="em-map-pill-top">
                <span>Explored</span>
                <span class="em-map-pill-value" data-role="exploration-value">0%</span>
              </div>
              <div class="em-map-progress-track">
                <div class="em-map-progress-fill" data-role="exploration-fill"></div>
              </div>
            </div>
            <div class="em-map-pill">
              <div class="em-map-pill-top">
                <span>Elder Seals</span>
                <span class="em-map-pill-value em-seal-val" data-role="seals-value">0 / 3</span>
              </div>
              <div class="em-map-pill-top" style="font-size: 9px; color: rgba(214, 178, 198, 0.58);">
                <span>Shatter to Unbar Citadel</span>
              </div>
            </div>
            <button type="button" class="em-map-close-btn" data-role="close-btn">Close [M]</button>
          </div>
        </header>

        <div class="em-map-body">
          <div class="em-map-stage">
            <div class="em-map-canvas-wrap">
              <canvas class="em-map-canvas" width="${BASE_MAP_SIZE}" height="${BASE_MAP_SIZE}"></canvas>
              <div class="em-map-tooltip" data-role="tooltip"></div>
            </div>
            <div class="em-map-stage-footer">
              <span>Click any kindled amber Sanctuary flame to Fast Travel</span>
              <span class="em-map-coords" data-role="coords">N 0 · E 0</span>
            </div>
          </div>

          <aside class="em-map-sidebar">
            <div>
              <div class="em-map-section-head">
                <span class="em-map-section-title">Sanctuary Fast Travel</span>
                <span class="em-map-section-count" data-role="shrine-count">0 / 7 Kindled</span>
              </div>
              <div class="em-shrine-list" data-role="shrine-list"></div>
            </div>

            <div>
              <div class="em-map-section-head">
                <span class="em-map-section-title">Atlas Legend</span>
                <span class="em-map-section-count">520 × 520</span>
              </div>
              <div class="em-legend-grid">
                <div class="em-legend-item">
                  <span class="em-legend-icon">${this.svgChevronLegend()}</span>
                  <span>Ancient Cursed Knight <span class="em-legend-sub">(Facing)</span></span>
                </div>
                <div class="em-legend-item">
                  <span class="em-legend-icon">${this.svgKindledLegend()}</span>
                  <span>Kindled Sanctuary <span class="em-legend-sub">(Fast Travel)</span></span>
                </div>
                <div class="em-legend-item">
                  <span class="em-legend-icon">${this.svgUnkindledLegend()}</span>
                  <span>Unkindled Sanctuary</span>
                </div>
                <div class="em-legend-item">
                  <span class="em-legend-icon">${this.svgSealIntactLegend()}</span>
                  <span>Elder Seal <span class="em-legend-sub">(Arcane Beacon)</span></span>
                </div>
                <div class="em-legend-item">
                  <span class="em-legend-icon">${this.svgSealBrokenLegend()}</span>
                  <span>Shattered Elder Seal</span>
                </div>
                <div class="em-legend-item">
                  <span class="em-legend-icon">${this.svgBossLegend()}</span>
                  <span>Boss Arena <span class="em-legend-sub">(Crossed when Slain)</span></span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    `;

    const canvas = this.backdropEl.querySelector<HTMLCanvasElement>('.em-map-canvas');
    const tooltip = this.backdropEl.querySelector<HTMLDivElement>('[data-role="tooltip"]');
    const coords = this.backdropEl.querySelector<HTMLSpanElement>('[data-role="coords"]');
    const expVal = this.backdropEl.querySelector<HTMLSpanElement>('[data-role="exploration-value"]');
    const expFill = this.backdropEl.querySelector<HTMLDivElement>('[data-role="exploration-fill"]');
    const sealsVal = this.backdropEl.querySelector<HTMLSpanElement>('[data-role="seals-value"]');
    const shrineCount = this.backdropEl.querySelector<HTMLSpanElement>('[data-role="shrine-count"]');
    const shrineList = this.backdropEl.querySelector<HTMLDivElement>('[data-role="shrine-list"]');
    const closeBtn = this.backdropEl.querySelector<HTMLButtonElement>('[data-role="close-btn"]');

    if (
      !canvas ||
      !tooltip ||
      !coords ||
      !expVal ||
      !expFill ||
      !sealsVal ||
      !shrineCount ||
      !shrineList ||
      !closeBtn
    ) {
      throw new Error('MapModal: Failed to initialize DOM structure');
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('MapModal: Unable to create 2D context for display canvas');

    this.mapCanvas = canvas;
    this.mapCtx = ctx;
    this.tooltipEl = tooltip;
    this.coordsEl = coords;
    this.explorationValueEl = expVal;
    this.explorationFillEl = expFill;
    this.sealsValueEl = sealsVal;
    this.shrineCountEl = shrineCount;
    this.shrineListEl = shrineList;

    this.configureDisplayCanvasDpr();

    closeBtn.addEventListener('click', () => {
      this.close();
      this.callbacks.onClose();
    });

    this.backdropEl.addEventListener('click', (event) => {
      if (event.target === this.backdropEl) {
        this.close();
        this.callbacks.onClose();
      }
    });

    this.mapCanvas.addEventListener('mousemove', (event) => this.handleCanvasMove(event));
    this.mapCanvas.addEventListener('mouseleave', () => this.clearHover());
    this.mapCanvas.addEventListener('click', (event) => this.handleCanvasClick(event));

    root.appendChild(this.backdropEl);
  }

  public isOpen(): boolean {
    return this.opened;
  }

  public open(state: MapRenderState): void {
    this.ensureBaseMap();
    this.opened = true;
    this.hoveredTarget = null;
    this.highlightedShrineId = null;
    this.hideTooltip();
    this.backdropEl.classList.add('em-map-open');
    this.refresh(state);
    this.startAnimationLoop();
  }

  public close(): void {
    if (!this.opened) return;
    this.opened = false;
    this.hoveredTarget = null;
    this.highlightedShrineId = null;
    this.hideTooltip();
    this.stopAnimationLoop();
    this.backdropEl.classList.remove('em-map-open');
  }

  public refresh(state: MapRenderState): void {
    this.currentState = state;
    this.ensureBaseMap();
    this.rebuildFogShroud(state.fogGrid);
    this.updateSidebar(state);
    if (this.opened) {
      this.renderFrame(performance.now());
    }
  }

  private configureDisplayCanvasDpr(): void {
    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    const backing = Math.round(BASE_MAP_SIZE * dpr);
    this.mapCanvas.width = backing;
    this.mapCanvas.height = backing;
    this.mapCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private startAnimationLoop(): void {
    this.stopAnimationLoop();
    const tick = (now: number) => {
      if (!this.opened) return;
      this.renderFrame(now);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopAnimationLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private ensureBaseMap(): void {
    if (this.baseCanvas) return;
    this.baseCanvas = this.buildAntiqueParchmentBaseMap();
  }

  private createInkCloudTexture(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = FOG_CANVAS_SIZE;
    c.height = FOG_CANVAS_SIZE;
    const ctx = c.getContext('2d');
    if (!ctx) return c;

    // Deep soot-parchment base
    ctx.fillStyle = '#0a090d';
    ctx.fillRect(0, 0, FOG_CANVAS_SIZE, FOG_CANVAS_SIZE);

    // Subtle swirling dark ink-wash clouds so unexplored areas feel atmospheric
    for (let i = 0; i < 42; i++) {
      const rx = hash2D(i * 17, 13) * FOG_CANVAS_SIZE;
      const ry = hash2D(29, i * 23) * FOG_CANVAS_SIZE;
      const rad = 22 + hash2D(i * 7, i * 11) * 46;
      const grad = ctx.createRadialGradient(rx, ry, 2, rx, ry, rad);
      const tone = i % 3 === 0 ? 'rgba(34, 27, 26, 0.34)' : 'rgba(20, 18, 28, 0.36)';
      grad.addColorStop(0, tone);
      grad.addColorStop(1, 'rgba(8, 7, 10, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(rx, ry, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle parchment cross-hatch over the shroud
    ctx.strokeStyle = 'rgba(130, 108, 82, 0.045)';
    ctx.lineWidth = 1;
    for (let x = -FOG_CANVAS_SIZE; x < FOG_CANVAS_SIZE * 2; x += 18) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + FOG_CANVAS_SIZE, FOG_CANVAS_SIZE);
      ctx.stroke();
    }

    return c;
  }

  private buildAntiqueParchmentBaseMap(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = BASE_MAP_SIZE;
    canvas.height = BASE_MAP_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    // 1. Sample terrain at 256x256 for fast yet crisp elevation/water/road/bridge capture
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = TERRAIN_SAMPLE_SIZE;
    sampleCanvas.height = TERRAIN_SAMPLE_SIZE;
    const sampleCtx = sampleCanvas.getContext('2d');
    if (!sampleCtx) return canvas;

    const img = sampleCtx.createImageData(TERRAIN_SAMPLE_SIZE, TERRAIN_SAMPLE_SIZE);
    const data = img.data;
    const total = TERRAIN_SAMPLE_SIZE * TERRAIN_SAMPLE_SIZE;
    const waterMask = new Uint8Array(total);
    const chasmMask = new Uint8Array(total);
    const bridgeMask = new Uint8Array(total);
    const lumaField = new Float32Array(total);

    for (let py = 0; py < TERRAIN_SAMPLE_SIZE; py++) {
      const wz = ((py + 0.5) / TERRAIN_SAMPLE_SIZE) * WORLD_SIZE - WORLD_HALF;
      const row = py * TERRAIN_SAMPLE_SIZE;
      for (let px = 0; px < TERRAIN_SAMPLE_SIZE; px++) {
        const wx = ((px + 0.5) / TERRAIN_SAMPLE_SIZE) * WORLD_SIZE - WORLD_HALF;
        const idx = row + px;

        const isBridge = Boolean(this.terrain.isOnBridge(wx, wz));
        const rawWater = !isBridge && Boolean(this.terrain.isWater(wx, wz));
        const road = clamp(Number(this.terrain.getRoadFactor(wx, wz)) || 0, 0, 1);

        const rawColor: unknown = this.terrain.getMinimapElevationColor(wx, wz);
        const [tr, tg, tb] = parseColorToRgb(rawColor);

        // Distinguish the deep Obsidian Citadel chasm (#0b070c) from marsh water pools
        const isChasm = !isBridge && tr <= 15 && tg <= 13 && tb <= 18 && wz < -110;
        const isWater = rawWater && !isChasm;

        waterMask[idx] = isWater ? 1 : 0;
        chasmMask[idx] = isChasm ? 1 : 0;
        bridgeMask[idx] = isBridge ? 1 : 0;

        // Antique dark-parchment cartographic color grading
        const grain = (hash2D(px, py) - 0.5) * 14;
        let r: number;
        let g: number;
        let b: number;

        if (isBridge) {
          r = 148 + grain * 0.6;
          g = 114 + grain * 0.5;
          b = 82 + grain * 0.4;
        } else if (isChasm) {
          r = 13 + grain * 0.2;
          g = 8 + grain * 0.15;
          b = 14 + grain * 0.2;
        } else if (isWater) {
          const wave = Math.sin(px * 0.45 + py * 0.2) * 4;
          r = 22 + wave * 0.35 + grain * 0.25;
          g = 36 + wave * 0.5 + grain * 0.3;
          b = 45 + wave * 0.65 + grain * 0.35;
        } else {
          // Warm dark-vellum blend preserving biome hues
          const parchR = 78;
          const parchG = 66;
          const parchB = 49;
          r = tr * 0.64 + parchR * 0.36 + grain;
          g = tg * 0.62 + parchG * 0.38 + grain * 0.92;
          b = tb * 0.56 + parchB * 0.44 + grain * 0.78;

          if (road > 0.14) {
            const blend = clamp((road - 0.14) * 1.15, 0, 0.78);
            r = r * (1 - blend) + (146 + grain * 0.5) * blend;
            g = g * (1 - blend) + (120 + grain * 0.45) * blend;
            b = b * (1 - blend) + (84 + grain * 0.35) * blend;
          }
        }

        lumaField[idx] = 0.299 * tr + 0.587 * tg + 0.114 * tb;
        const p4 = idx * 4;
        data[p4] = clamp(Math.round(r), 0, 255);
        data[p4 + 1] = clamp(Math.round(g), 0, 255);
        data[p4 + 2] = clamp(Math.round(b), 0, 255);
        data[p4 + 3] = 255;
      }
    }

    // 2. Apply engraved topographic relief shading, chasm rim & ink shoreline contours
    for (let py = 1; py < TERRAIN_SAMPLE_SIZE - 1; py++) {
      const row = py * TERRAIN_SAMPLE_SIZE;
      for (let px = 1; px < TERRAIN_SAMPLE_SIZE - 1; px++) {
        const idx = row + px;
        const p4 = idx * 4;

        if (bridgeMask[idx]) continue;

        if (chasmMask[idx]) {
          const nearRim =
            !chasmMask[idx - 1] ||
            !chasmMask[idx + 1] ||
            !chasmMask[idx - TERRAIN_SAMPLE_SIZE] ||
            !chasmMask[idx + TERRAIN_SAMPLE_SIZE];
          if (nearRim) {
            // Subtle scorched ember-ash chasm rim
            data[p4] = 56;
            data[p4 + 1] = 28;
            data[p4 + 2] = 24;
          }
          continue;
        }

        if (waterMask[idx]) {
          const nearLand =
            !waterMask[idx - 1] ||
            !waterMask[idx + 1] ||
            !waterMask[idx - TERRAIN_SAMPLE_SIZE] ||
            !waterMask[idx + TERRAIN_SAMPLE_SIZE];
          if (nearLand) {
            // Crisp dark-ink shoreline border
            data[p4] = 14;
            data[p4 + 1] = 20;
            data[p4 + 2] = 24;
          }
          continue;
        }

        // Subtle NW directional hillshade for antique carved-vellum terrain relief
        const dx = lumaField[idx + 1] - lumaField[idx - 1];
        const dy = lumaField[idx + TERRAIN_SAMPLE_SIZE] - lumaField[idx - TERRAIN_SAMPLE_SIZE];
        const shade = clamp((-dx - dy) * 0.38, -20, 20);

        // Subtle shoreline bank highlight adjacent to water
        const nearWater =
          waterMask[idx - 1] ||
          waterMask[idx + 1] ||
          waterMask[idx - TERRAIN_SAMPLE_SIZE] ||
          waterMask[idx + TERRAIN_SAMPLE_SIZE];
        const shoreLift = nearWater ? 14 : 0;

        data[p4] = clamp(Math.round(data[p4] + shade + shoreLift), 0, 255);
        data[p4 + 1] = clamp(Math.round(data[p4 + 1] + shade * 0.92 + shoreLift * 0.85), 0, 255);
        data[p4 + 2] = clamp(Math.round(data[p4 + 2] + shade * 0.78 + shoreLift * 0.65), 0, 255);
      }
    }

    sampleCtx.putImageData(img, 0, 0);

    // Upscale smoothly onto the 512x512 base map
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sampleCanvas, 0, 0, BASE_MAP_SIZE, BASE_MAP_SIZE);

    // 3. Aged parchment stains & subtle warm vellum wash
    this.drawParchmentPatina(ctx);

    // 4. Faint antique cartographer's grid & rhumb lines
    this.drawCartographicGrid(ctx);

    // 5. Weathered sepia/stone road trails from ROAD_SEGMENTS
    this.drawWeatheredRoads(ctx);

    // 6. Bridge of Cinders architectural mark
    this.drawBridgeOfCinders(ctx, bridgeMask);

    // 7. Burnt parchment edge vignette, border & compass rose
    this.drawAntiqueBorderAndCompass(ctx);

    return canvas;
  }

  private drawParchmentPatina(ctx: CanvasRenderingContext2D): void {
    // Subtle aged sepia blotches
    for (let i = 0; i < 28; i++) {
      const x = hash2D(i * 31, 7) * BASE_MAP_SIZE;
      const y = hash2D(11, i * 43) * BASE_MAP_SIZE;
      const r = 34 + hash2D(i * 19, i * 5) * 90;
      const grad = ctx.createRadialGradient(x, y, 4, x, y, r);
      const dark = i % 2 === 0;
      grad.addColorStop(
        0,
        dark ? 'rgba(26, 18, 12, 0.16)' : 'rgba(176, 140, 88, 0.08)'
      );
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine parchment fiber speckles
    ctx.fillStyle = 'rgba(232, 206, 158, 0.045)';
    for (let i = 0; i < 420; i++) {
      const x = hash2D(i * 3 + 1, 91) * BASE_MAP_SIZE;
      const y = hash2D(53, i * 5 + 2) * BASE_MAP_SIZE;
      const w = 1 + hash2D(i, 17) * 3;
      ctx.fillRect(x, y, w, 1);
    }
  }

  private drawCartographicGrid(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(198, 168, 118, 0.075)';
    ctx.lineWidth = 0.75;
    const step = BASE_MAP_SIZE / 8;
    for (let i = 1; i < 8; i++) {
      const pos = i * step;
      ctx.beginPath();
      ctx.moveTo(pos, 10);
      ctx.lineTo(pos, BASE_MAP_SIZE - 10);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(10, pos);
      ctx.lineTo(BASE_MAP_SIZE - 10, pos);
      ctx.stroke();
    }

    // Faint compass rhumb lines radiating from compass origin in SW corner
    const ox = 54;
    const oy = BASE_MAP_SIZE - 54;
    ctx.strokeStyle = 'rgba(196, 162, 108, 0.055)';
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + Math.cos(ang) * 620, oy + Math.sin(ang) * 620);
      ctx.stroke();
    }
    ctx.restore();
  }

  private traceSmoothPolyline(ctx: CanvasRenderingContext2D, points: Array<[number, number]>): void {
    if (points.length < 2) return;
    const mapped = points.map(([wx, wz]) => worldToMap(wx, wz, BASE_MAP_SIZE));
    ctx.beginPath();
    ctx.moveTo(mapped[0].x, mapped[0].y);
    if (mapped.length === 2) {
      ctx.lineTo(mapped[1].x, mapped[1].y);
      return;
    }
    for (let i = 1; i < mapped.length - 1; i++) {
      const midX = (mapped[i].x + mapped[i + 1].x) * 0.5;
      const midY = (mapped[i].y + mapped[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(mapped[i].x, mapped[i].y, midX, midY);
    }
    const last = mapped[mapped.length - 1];
    ctx.lineTo(last.x, last.y);
  }

  private drawWeatheredRoads(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Inked dark roadbank outline
    ctx.strokeStyle = 'rgba(18, 12, 9, 0.62)';
    ctx.lineWidth = 5.4;
    for (const seg of ROAD_SEGMENTS) {
      this.traceSmoothPolyline(ctx, seg);
      ctx.stroke();
    }

    // Weathered sepia / worn stone roadbed
    ctx.strokeStyle = 'rgba(156, 126, 84, 0.68)';
    ctx.lineWidth = 3.0;
    for (const seg of ROAD_SEGMENTS) {
      this.traceSmoothPolyline(ctx, seg);
      ctx.stroke();
    }

    // Subtle cart-track / cobble highlight dashes
    ctx.strokeStyle = 'rgba(218, 190, 140, 0.42)';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([4, 5]);
    for (const seg of ROAD_SEGMENTS) {
      this.traceSmoothPolyline(ctx, seg);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawBridgeOfCinders(ctx: CanvasRenderingContext2D, bridgeMask: Uint8Array): void {
    // Compute exact bounding span from terrain.isOnBridge samples if present,
    // falling back to the Bridge of Cinders landmark at (0, -158).
    let minX = TERRAIN_SAMPLE_SIZE;
    let maxX = -1;
    let minY = TERRAIN_SAMPLE_SIZE;
    let maxY = -1;

    for (let py = 0; py < TERRAIN_SAMPLE_SIZE; py++) {
      const row = py * TERRAIN_SAMPLE_SIZE;
      for (let px = 0; px < TERRAIN_SAMPLE_SIZE; px++) {
        if (bridgeMask[row + px]) {
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
      }
    }

    const scale = BASE_MAP_SIZE / TERRAIN_SAMPLE_SIZE;
    let cx: number;
    let cy: number;
    let bw: number;
    let bh: number;

    if (maxX >= minX && maxY >= minY) {
      cx = ((minX + maxX + 1) * 0.5) * scale;
      cy = ((minY + maxY + 1) * 0.5) * scale;
      bw = Math.max(9, (maxX - minX + 1) * scale);
      bh = Math.max(22, (maxY - minY + 1) * scale);
    } else {
      const pos = worldToMap(0, -158, BASE_MAP_SIZE);
      cx = pos.x;
      cy = pos.y;
      bw = 11;
      bh = 26;
    }

    ctx.save();
    // Dark ravine shadow under the bridge span
    ctx.fillStyle = 'rgba(8, 6, 8, 0.72)';
    ctx.fillRect(cx - bw * 0.5 - 3, cy - bh * 0.5, bw + 6, bh);

    // Scorched stone bridge deck
    const deckGrad = ctx.createLinearGradient(cx - bw * 0.5, cy, cx + bw * 0.5, cy);
    deckGrad.addColorStop(0, '#6a5340');
    deckGrad.addColorStop(0.5, '#b6946c');
    deckGrad.addColorStop(1, '#6a5340');
    ctx.fillStyle = deckGrad;
    ctx.fillRect(cx - bw * 0.5, cy - bh * 0.5, bw, bh);

    // Stone masonry ribs across the bridge
    ctx.strokeStyle = 'rgba(34, 22, 16, 0.65)';
    ctx.lineWidth = 1;
    const planks = Math.max(4, Math.floor(bh / 4.5));
    for (let i = 1; i < planks; i++) {
      const y = cy - bh * 0.5 + (i / planks) * bh;
      ctx.beginPath();
      ctx.moveTo(cx - bw * 0.5, y);
      ctx.lineTo(cx + bw * 0.5, y);
      ctx.stroke();
    }

    // Iron parapets & flared bridge abutments
    ctx.strokeStyle = '#d8b278';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - bw * 0.5 - 2, cy - bh * 0.5 - 2);
    ctx.lineTo(cx - bw * 0.5, cy - bh * 0.5 + 2);
    ctx.lineTo(cx - bw * 0.5, cy + bh * 0.5 - 2);
    ctx.lineTo(cx - bw * 0.5 - 2, cy + bh * 0.5 + 2);

    ctx.moveTo(cx + bw * 0.5 + 2, cy - bh * 0.5 - 2);
    ctx.lineTo(cx + bw * 0.5, cy - bh * 0.5 + 2);
    ctx.lineTo(cx + bw * 0.5, cy + bh * 0.5 - 2);
    ctx.lineTo(cx + bw * 0.5 + 2, cy + bh * 0.5 + 2);
    ctx.stroke();

    // Faint cinder glow along the bridge axis
    ctx.strokeStyle = 'rgba(255, 134, 58, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - bh * 0.42);
    ctx.lineTo(cx, cy + bh * 0.42);
    ctx.stroke();

    ctx.restore();
  }

  private drawAntiqueBorderAndCompass(ctx: CanvasRenderingContext2D): void {
    ctx.save();

    // Burnt parchment outer vignette
    const vig = ctx.createRadialGradient(
      BASE_MAP_SIZE * 0.5,
      BASE_MAP_SIZE * 0.5,
      BASE_MAP_SIZE * 0.34,
      BASE_MAP_SIZE * 0.5,
      BASE_MAP_SIZE * 0.5,
      BASE_MAP_SIZE * 0.72
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(0.75, 'rgba(12, 8, 7, 0.28)');
    vig.addColorStop(1, 'rgba(7, 5, 6, 0.74)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, BASE_MAP_SIZE, BASE_MAP_SIZE);

    ctx.restore();
  }

  private rebuildFogShroud(fogGrid: Uint8Array): void {
    const pad = 1;
    const maskW = FOG_GRID_SIZE + pad * 2;
    const maskH = FOG_GRID_SIZE + pad * 2;
    const maskImg = this.fogMaskCtx.createImageData(maskW, maskH);
    const md = maskImg.data;

    for (let y = 0; y < maskH; y++) {
      const gz = clamp(y - pad, 0, FOG_GRID_SIZE - 1);
      for (let x = 0; x < maskW; x++) {
        const gx = clamp(x - pad, 0, FOG_GRID_SIZE - 1);
        const explored = isFogCellExplored(fogGrid, gx, gz);
        const p4 = (y * maskW + x) * 4;
        md[p4] = 8;
        md[p4 + 1] = 7;
        md[p4 + 2] = 11;
        md[p4 + 3] = explored ? 0 : 244;
      }
    }
    this.fogMaskCtx.putImageData(maskImg, 0, 0);

    // Blur the 64x64 fog mask into soft dark ink-cloud edges on fogShroudCanvas
    const ctx = this.fogShroudCtx;
    ctx.save();
    ctx.clearRect(0, 0, FOG_CANVAS_SIZE, FOG_CANVAS_SIZE);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if ('filter' in ctx) {
      ctx.filter = 'blur(4.5px)';
    }
    const cellPx = FOG_CANVAS_SIZE / FOG_GRID_SIZE;
    ctx.drawImage(
      this.fogMaskCanvas,
      -pad * cellPx,
      -pad * cellPx,
      maskW * cellPx,
      maskH * cellPx
    );
    if ('filter' in ctx) {
      ctx.filter = 'none';
    }

    // Apply mottled dark ink-cloud texture inside the opaque fogged areas
    ctx.globalCompositeOperation = 'source-atop';
    ctx.drawImage(this.cloudPatternCanvas, 0, 0, FOG_CANVAS_SIZE, FOG_CANVAS_SIZE);
    ctx.restore();
  }

  private renderFrame(nowMs: number): void {
    const state = this.currentState;
    if (!state || !this.baseCanvas) return;

    const ctx = this.mapCtx;
    const t = nowMs * 0.001;
    const discoveredLandmarks = new Set<string>(state.discoveredLandmarks);
    const defeatedBosses = new Set<string>(state.defeatedBosses);

    ctx.clearRect(0, 0, BASE_MAP_SIZE, BASE_MAP_SIZE);

    // 1. Pre-rendered antique parchment base map
    ctx.drawImage(this.baseCanvas, 0, 0, BASE_MAP_SIZE, BASE_MAP_SIZE);

    // 2. Live Fog-of-War ink-cloud shroud
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.fogShroudCanvas, 0, 0, BASE_MAP_SIZE, BASE_MAP_SIZE);
    ctx.restore();

    // 3. Subtle gilded double cartographic border & compass rose (above fog so frame stays crisp)
    this.drawOverlayFrameAndCompass(ctx);

    // 4. Biome labels over explored areas
    this.drawExploredBiomeNames(ctx, state.fogGrid, discoveredLandmarks);

    // Collect interactive hit targets cleanly in draw/priority order
    const targets: MapHitTarget[] = [];

    // 5. Discovered non-boss landmarks
    this.drawLandmarks(ctx, state.fogGrid, discoveredLandmarks, targets);

    // 6. Boss Arenas (horned skull, crossed out once defeated)
    this.drawBossArenas(ctx, state.fogGrid, discoveredLandmarks, defeatedBosses, targets);

    // 7. 3 Elder Seals (always faintly marked as ancient compass beacons!)
    this.drawElderSeals(ctx, state.elderSeals, state.fogGrid, t, targets);

    // 8. Sanctuary Shrines (glowing amber flame if kindled & clickable; dim grey iron if discovered/unkindled)
    this.drawShrines(ctx, state.shrines, state.fogGrid, t, targets);

    // 9. The Ancient Cursed Knight (bright ivory/gold directional chevron pointing in playerYaw)
    this.drawPlayerChevron(ctx, state.playerPos, state.playerYaw, t);

    this.hitTargets = targets;
  }

  private drawOverlayFrameAndCompass(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(186, 148, 92, 0.34)';
    ctx.lineWidth = 1;
    ctx.strokeRect(7.5, 7.5, BASE_MAP_SIZE - 15, BASE_MAP_SIZE - 15);

    ctx.strokeStyle = 'rgba(186, 148, 92, 0.16)';
    ctx.strokeRect(11.5, 11.5, BASE_MAP_SIZE - 23, BASE_MAP_SIZE - 23);

    // Ornate corner diamond ticks
    const corners: Array<[number, number]> = [
      [11.5, 11.5],
      [BASE_MAP_SIZE - 11.5, 11.5],
      [11.5, BASE_MAP_SIZE - 11.5],
      [BASE_MAP_SIZE - 11.5, BASE_MAP_SIZE - 11.5],
    ];
    ctx.fillStyle = 'rgba(214, 174, 108, 0.52)';
    for (const [cx, cy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy - 3.5);
      ctx.lineTo(cx + 3.5, cy);
      ctx.lineTo(cx, cy + 3.5);
      ctx.lineTo(cx - 3.5, cy);
      ctx.closePath();
      ctx.fill();
    }

    // Antique Compass Rose in bottom-left corner
    const ox = 46;
    const oy = BASE_MAP_SIZE - 46;
    const r = 18;

    ctx.beginPath();
    ctx.arc(ox, oy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10, 8, 12, 0.58)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(196, 158, 98, 0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 4-point star
    const drawNeedle = (angle: number, len: number, color: string) => {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(0, -len);
      ctx.lineTo(3.2, 0);
      ctx.lineTo(0, 3);
      ctx.lineTo(-3.2, 0);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
    };

    drawNeedle(0, r - 2, 'rgba(242, 198, 118, 0.9)');
    drawNeedle(Math.PI, r - 4, 'rgba(154, 126, 86, 0.65)');
    drawNeedle(Math.PI * 0.5, r - 5, 'rgba(154, 126, 86, 0.65)');
    drawNeedle(-Math.PI * 0.5, r - 5, 'rgba(154, 126, 86, 0.65)');

    ctx.font = '700 9px "Palatino Linotype", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(244, 212, 146, 0.92)';
    ctx.fillText('N', ox, oy - r - 7);
    ctx.fillStyle = 'rgba(186, 158, 116, 0.68)';
    ctx.fillText('S', ox, oy + r + 8);
    ctx.fillText('E', ox + r + 8, oy);
    ctx.fillText('W', ox - r - 8, oy);

    ctx.restore();
  }

  private drawExploredBiomeNames(
    ctx: CanvasRenderingContext2D,
    fogGrid: Uint8Array,
    discoveredLandmarks: Set<string>
  ): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Slight vertical label nudges so names never collide directly with central shrine/boss icons
    const labelOffsets: Record<BiomeId, { dx: number; dy: number; shortName: string }> = {
      lantern_clearing: { dx: 0, dy: 24, shortName: 'LANTERN CLEARING' },
      whispering_pines: { dx: 6, dy: -22, shortName: 'WHISPERING PINES' },
      moss_ruins: { dx: 8, dy: 26, shortName: 'MOSS-DROWNED RUINS' },
      blackwater_marsh: { dx: 6, dy: -18, shortName: 'BLACKWATER MARSH' },
      moonlit_barrows: { dx: -8, dy: 28, shortName: 'MOONLIT BARROWS' },
      briar_hollow: { dx: -6, dy: 26, shortName: 'BRIAR HOLLOW' },
      obsidian_citadel: { dx: 0, dy: -24, shortName: 'OBSIDIAN CITADEL' },
    };

    for (const biome of BIOME_LIST) {
      if (!isBiomeExplored(biome, fogGrid, discoveredLandmarks)) {
        continue;
      }
      const pos = worldToMap(biome.centerX, biome.centerZ, BASE_MAP_SIZE);
      const offset = labelOffsets[biome.id];
      const lx = clamp(pos.x + offset.dx, 68, BASE_MAP_SIZE - 68);
      const ly = clamp(pos.y + offset.dy, 24, BASE_MAP_SIZE - 26);

      ctx.font = '700 9.5px "Palatino Linotype", "Book Antiqua", Georgia, serif';
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = 'rgba(10, 8, 10, 0.88)';
      ctx.strokeText(offset.shortName, lx, ly);

      ctx.fillStyle = biome.id === 'obsidian_citadel'
        ? 'rgba(240, 174, 166, 0.90)'
        : 'rgba(232, 206, 158, 0.86)';
      ctx.fillText(offset.shortName, lx, ly);

      // Subtle danger tier numeral
      const roman = ROMAN_TIERS[clamp(biome.dangerTier - 1, 0, ROMAN_TIERS.length - 1)];
      ctx.font = '600 8px "Palatino Linotype", Georgia, serif';
      ctx.lineWidth = 2.4;
      ctx.strokeText(`TIER ${roman}`, lx, ly + 10.5);
      ctx.fillStyle = 'rgba(186, 158, 118, 0.68)';
      ctx.fillText(`TIER ${roman}`, lx, ly + 10.5);
    }

    ctx.restore();
  }

  private drawLandmarks(
    ctx: CanvasRenderingContext2D,
    fogGrid: Uint8Array,
    discoveredLandmarks: Set<string>,
    targets: MapHitTarget[]
  ): void {
    ctx.save();
    for (const lm of LANDMARKS) {
      if (lm.isBossArena) continue;
      const revealed =
        discoveredLandmarks.has(lm.id) || isWorldExplored(lm.x, lm.z, fogGrid, 1);
      if (!revealed) continue;

      const pos = worldToMap(lm.x, lm.z, BASE_MAP_SIZE);
      const isHovered = this.hoveredTarget?.kind === 'landmark' && this.hoveredTarget.id === lm.id;

      // Antique cartographic archway/diamond dot
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, isHovered ? 4.8 : 3.6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(16, 13, 14, 0.86)';
      ctx.fill();
      ctx.strokeStyle = isHovered ? '#f5d28c' : 'rgba(204, 176, 128, 0.72)';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 1.4, 0, Math.PI * 2);
      ctx.fillStyle = '#e5c68a';
      ctx.fill();

      targets.push({
        kind: 'landmark',
        id: lm.id,
        x: pos.x,
        y: pos.y,
        radius: 10,
        title: lm.name,
        subtitle: BIOMES[lm.biome].name,
        clickable: false,
      });
    }
    ctx.restore();
  }

  private drawBossArenas(
    ctx: CanvasRenderingContext2D,
    fogGrid: Uint8Array,
    discoveredLandmarks: Set<string>,
    defeatedBosses: Set<string>,
    targets: MapHitTarget[]
  ): void {
    for (const lm of LANDMARKS) {
      if (!lm.isBossArena) continue;
      const bossKey = lm.bossId ?? lm.id;
      const defeated =
        defeatedBosses.has(bossKey) || defeatedBosses.has(lm.id);
      const revealed =
        defeated ||
        discoveredLandmarks.has(lm.id) ||
        isWorldExplored(lm.x, lm.z, fogGrid, 2);

      if (!revealed) continue;

      const pos = worldToMap(lm.x, lm.z, BASE_MAP_SIZE);
      const isHovered = this.hoveredTarget?.kind === 'boss' && this.hoveredTarget.id === lm.id;

      this.drawHornedSkullIcon(ctx, pos.x, pos.y, defeated, isHovered);

      targets.push({
        kind: 'boss',
        id: lm.id,
        x: pos.x,
        y: pos.y,
        radius: 14,
        title: lm.name,
        subtitle: defeated
          ? `${BIOMES[lm.biome].name} · Boss Slain`
          : `${BIOMES[lm.biome].name} · Boss Arena`,
        hint: defeated ? 'Guardian Vanquished' : 'Dread Guardian Awaits',
        clickable: false,
      });
    }
  }

  private drawHornedSkullIcon(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    defeated: boolean,
    hovered: boolean
  ): void {
    ctx.save();
    ctx.translate(x, y);
    const s = hovered ? 1.16 : 1.0;
    ctx.scale(s, s);

    // Subtle dread crimson aura when undefeated
    if (!defeated) {
      const aura = ctx.createRadialGradient(0, 0, 2, 0, 0, 14);
      aura.addColorStop(0, 'rgba(198, 42, 54, 0.42)');
      aura.addColorStop(1, 'rgba(198, 42, 54, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
    }

    // Dark backing medallion for clarity
    ctx.beginPath();
    ctx.arc(0, 0.5, 9.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(12, 9, 12, 0.84)';
    ctx.fill();
    ctx.strokeStyle = defeated
      ? 'rgba(126, 122, 130, 0.48)'
      : 'rgba(206, 82, 86, 0.72)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    const boneFill = defeated ? '#7c7880' : '#eadbc2';
    const hornStroke = defeated ? '#6c6872' : '#d2b48c';

    // Curved demonic horns
    ctx.strokeStyle = hornStroke;
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4.2, -3.2);
    ctx.quadraticCurveTo(-8.8, -5.6, -7.2, -9.8);
    ctx.moveTo(4.2, -3.2);
    ctx.quadraticCurveTo(8.8, -5.6, 7.2, -9.8);
    ctx.stroke();

    // Skull cranium + jaw
    ctx.fillStyle = boneFill;
    ctx.strokeStyle = '#141012';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, -1.2, 5.2, Math.PI * 0.82, Math.PI * 0.18, false);
    ctx.lineTo(3.3, 5.0);
    ctx.lineTo(-3.3, 5.0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Hollow eye sockets & nasal slit
    ctx.fillStyle = defeated ? '#26232a' : '#260b10';
    ctx.beginPath();
    ctx.arc(-2.0, -0.8, 1.35, 0, Math.PI * 2);
    ctx.arc(2.0, -0.8, 1.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, 0.8);
    ctx.lineTo(-0.85, 2.3);
    ctx.lineTo(0.85, 2.3);
    ctx.closePath();
    ctx.fill();

    // Jaw teeth notches
    ctx.strokeStyle = '#141012';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(-1.3, 3.3);
    ctx.lineTo(-1.3, 5.0);
    ctx.moveTo(1.3, 3.3);
    ctx.lineTo(1.3, 5.0);
    ctx.stroke();

    // Crossed out X when defeated!
    if (defeated) {
      ctx.strokeStyle = '#c8424a';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-8.2, -7.2);
      ctx.lineTo(8.2, 7.8);
      ctx.moveTo(8.2, -7.2);
      ctx.lineTo(-8.2, 7.8);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawElderSeals(
    ctx: CanvasRenderingContext2D,
    seals: ElderSealInfo[],
    fogGrid: Uint8Array,
    t: number,
    targets: MapHitTarget[]
  ): void {
    for (let i = 0; i < seals.length; i++) {
      const seal = seals[i];
      const pos = worldToMap(seal.x, seal.z, BASE_MAP_SIZE);
      const explored = isWorldExplored(seal.x, seal.z, fogGrid, 2);
      const isHovered = this.hoveredTarget?.kind === 'seal' && this.hoveredTarget.id === seal.id;

      ctx.save();
      ctx.translate(pos.x, pos.y);

      if (!seal.broken) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.8 + i * 2.1);
        const outerRadius = 11 + pulse * 6.5;

        // Pulsing crimson/violet ancient compass beacon ring (always visible even through fog!)
        const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, outerRadius + 6);
        glow.addColorStop(0, `rgba(232, 62, 108, ${explored ? 0.56 : 0.42})`);
        glow.addColorStop(0.55, `rgba(148, 66, 224, ${0.28 + pulse * 0.16})`);
        glow.addColorStop(1, 'rgba(120, 32, 180, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, outerRadius + 6, 0, Math.PI * 2);
        ctx.fill();

        // Compass beacon crosshair ticks
        ctx.strokeStyle = `rgba(226, 132, 246, ${0.38 + pulse * 0.34})`;
        ctx.lineWidth = 1;
        const tickIn = 9.5;
        const tickOut = 14.5 + pulse * 2.5;
        ctx.beginPath();
        ctx.moveTo(0, -tickIn);
        ctx.lineTo(0, -tickOut);
        ctx.moveTo(0, tickIn);
        ctx.lineTo(0, tickOut);
        ctx.moveTo(-tickIn, 0);
        ctx.lineTo(-tickOut, 0);
        ctx.moveTo(tickIn, 0);
        ctx.lineTo(tickOut, 0);
        ctx.stroke();

        // Pulsing arcane ring
        ctx.beginPath();
        ctx.arc(0, 0, outerRadius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(236, 86, 134, ${0.22 + (1 - pulse) * 0.45})`;
        ctx.lineWidth = 1.25;
        ctx.stroke();

        // Crisp crimson/violet Elder Seal diamond
        const d = isHovered ? 8.6 : 7.4;
        const dGrad = ctx.createLinearGradient(0, -d, 0, d);
        dGrad.addColorStop(0, '#ff8eb0');
        dGrad.addColorStop(0.48, '#d93262');
        dGrad.addColorStop(1, '#7a2ec8');

        ctx.beginPath();
        ctx.moveTo(0, -d);
        ctx.lineTo(d * 0.78, 0);
        ctx.lineTo(0, d);
        ctx.lineTo(-d * 0.78, 0);
        ctx.closePath();
        ctx.fillStyle = dGrad;
        ctx.fill();
        ctx.strokeStyle = '#ffdce8';
        ctx.lineWidth = 1.15;
        ctx.stroke();

        // Inner radiant core
        ctx.beginPath();
        ctx.moveTo(0, -3);
        ctx.lineTo(2.4, 0);
        ctx.lineTo(0, 3);
        ctx.lineTo(-2.4, 0);
        ctx.closePath();
        ctx.fillStyle = '#fff1f7';
        ctx.fill();

        // Subtle beacon caption when still shrouded in fog
        if (!explored) {
          ctx.font = 'italic 600 8.5px "Palatino Linotype", Georgia, serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillStyle = 'rgba(236, 166, 212, 0.78)';
          ctx.strokeStyle = 'rgba(10, 6, 14, 0.9)';
          ctx.lineWidth = 2.6;
          ctx.strokeText('Elder Seal', 0, 12);
          ctx.fillText('Elder Seal', 0, 12);
        }
      } else {
        // Shattered grey ring for broken seal
        const r = isHovered ? 8.6 : 7.6;
        ctx.strokeStyle = '#8b8a96';
        ctx.lineWidth = 2.0;
        ctx.lineCap = 'butt';

        const shards: Array<[number, number, number, number]> = [
          [-0.3, 0.85, 0.9, -0.5],
          [1.2, 2.35, -0.6, 1.0],
          [2.7, 3.9, -1.0, -0.6],
          [4.3, 5.4, 0.8, -0.9],
        ];
        for (const [a0, a1, ox, oy] of shards) {
          ctx.beginPath();
          ctx.arc(ox, oy, r, a0, a1);
          ctx.stroke();
        }

        // Faint shattered crack lines inside
        ctx.strokeStyle = 'rgba(154, 152, 166, 0.52)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-4, -3);
        ctx.lineTo(1, 0);
        ctx.lineTo(4.5, 3.5);
        ctx.moveTo(3, -4);
        ctx.lineTo(-1, 1);
        ctx.stroke();
      }

      ctx.restore();

      targets.push({
        kind: 'seal',
        id: seal.id,
        x: pos.x,
        y: pos.y,
        radius: 15,
        title: explored || seal.broken ? seal.name : 'Unbroken Elder Seal',
        subtitle: seal.broken
          ? `${BIOMES[seal.biome].name} · Shattered`
          : explored
            ? `${BIOMES[seal.biome].name} · Intact Seal`
            : 'Ancient Compass Beacon · Unexplored',
        hint: seal.broken ? 'Seal Broken' : 'Shatter to Unbar the Obsidian Citadel',
        clickable: false,
      });
    }
  }

  private drawShrines(
    ctx: CanvasRenderingContext2D,
    shrines: ShrineInfo[],
    fogGrid: Uint8Array,
    t: number,
    targets: MapHitTarget[]
  ): void {
    for (let i = 0; i < shrines.length; i++) {
      const shrine = shrines[i];
      const discovered = shrine.kindled || isWorldExplored(shrine.x, shrine.z, fogGrid, 2);
      if (!discovered) continue;

      const pos = worldToMap(shrine.x, shrine.z, BASE_MAP_SIZE);
      const isHovered =
        (this.hoveredTarget?.kind === 'shrine' && this.hoveredTarget.id === shrine.id) ||
        this.highlightedShrineId === shrine.id;

      ctx.save();
      ctx.translate(pos.x, pos.y);

      if (shrine.kindled) {
        const flicker = 0.5 + 0.5 * Math.sin(t * 5.2 + i * 1.7);
        const auraR = (isHovered ? 20 : 15) + flicker * 3.5;

        // Warm amber flame halo
        const glow = ctx.createRadialGradient(0, -1, 1, 0, -1, auraR);
        glow.addColorStop(0, 'rgba(255, 224, 130, 0.78)');
        glow.addColorStop(0.45, `rgba(246, 148, 38, ${0.36 + flicker * 0.14})`);
        glow.addColorStop(1, 'rgba(200, 74, 14, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, -1, auraR, 0, Math.PI * 2);
        ctx.fill();

        // Interactive hover/locator ring
        if (isHovered) {
          ctx.beginPath();
          ctx.arc(0, 0, 13.5 + flicker * 1.6, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255, 218, 128, 0.92)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 3]);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Iron brazier basin
        ctx.fillStyle = '#241c1a';
        ctx.strokeStyle = '#c89b5a';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(-5.8, 2.0);
        ctx.lineTo(5.8, 2.0);
        ctx.lineTo(3.8, 6.4);
        ctx.lineTo(-3.8, 6.4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Outer amber flame teardrop
        const sway = Math.sin(t * 6.4 + i) * 0.7;
        ctx.beginPath();
        ctx.moveTo(sway, -9.8 - flicker * 1.2);
        ctx.bezierCurveTo(6.2, -4.5, 5.4, 2.0, 0, 2.8);
        ctx.bezierCurveTo(-5.4, 2.0, -6.2, -4.5, sway, -9.8 - flicker * 1.2);
        ctx.closePath();
        const flameGrad = ctx.createLinearGradient(0, -10, 0, 3);
        flameGrad.addColorStop(0, '#fff4b8');
        flameGrad.addColorStop(0.5, '#ffaa30');
        flameGrad.addColorStop(1, '#cf4d14');
        ctx.fillStyle = flameGrad;
        ctx.fill();
        ctx.strokeStyle = '#2a1208';
        ctx.lineWidth = 0.85;
        ctx.stroke();

        // White-hot inner tongue
        ctx.beginPath();
        ctx.moveTo(sway * 0.5, -5.2);
        ctx.bezierCurveTo(2.4, -2.0, 2.2, 1.2, 0, 1.6);
        ctx.bezierCurveTo(-2.2, 1.2, -2.4, -2.0, sway * 0.5, -5.2);
        ctx.closePath();
        ctx.fillStyle = '#fff9df';
        ctx.fill();
      } else {
        // Dim grey iron brazier icon (discovered, unkindled)
        ctx.beginPath();
        ctx.arc(0, 0, isHovered ? 9.5 : 8.0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(12, 11, 15, 0.82)';
        ctx.fill();
        ctx.strokeStyle = isHovered ? 'rgba(190, 194, 206, 0.78)' : 'rgba(122, 126, 138, 0.52)';
        ctx.lineWidth = 1.1;
        ctx.stroke();

        // Iron bowl
        ctx.fillStyle = '#686d78';
        ctx.strokeStyle = '#191a20';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(-5.2, 0.5);
        ctx.lineTo(5.2, 0.5);
        ctx.lineTo(3.4, 4.8);
        ctx.lineTo(-3.4, 4.8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Unlit ash wick / cold iron spike
        ctx.strokeStyle = '#9aa0ad';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, 0.5);
        ctx.lineTo(0, -4.6);
        ctx.moveTo(-2.4, -2.0);
        ctx.lineTo(2.4, -2.0);
        ctx.stroke();
      }

      ctx.restore();

      targets.push({
        kind: 'shrine',
        id: shrine.id,
        x: pos.x,
        y: pos.y,
        radius: shrine.kindled ? 17 : 13,
        title: shrine.name,
        subtitle: shrine.kindled
          ? `${BIOMES[shrine.biome].name} · Kindled Sanctuary`
          : `${BIOMES[shrine.biome].name} · Unkindled`,
        hint: shrine.kindled
          ? 'Click to Fast Travel'
          : 'Kindle this brazier to unlock Fast Travel',
        clickable: shrine.kindled,
        shrineId: shrine.id,
      });
    }
  }

  private drawPlayerChevron(
    ctx: CanvasRenderingContext2D,
    playerPos: { x: number; z: number },
    playerYaw: number,
    t: number
  ): void {
    const pos = worldToMap(playerPos.x, playerPos.z, BASE_MAP_SIZE);
    const pulse = 0.5 + 0.5 * Math.sin(t * 3.4);

    ctx.save();
    ctx.translate(pos.x, pos.y);

    // Subtle ivory/gold locator aura
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 17 + pulse * 3);
    glow.addColorStop(0, 'rgba(255, 245, 210, 0.55)');
    glow.addColorStop(0.55, 'rgba(232, 190, 96, 0.24)');
    glow.addColorStop(1, 'rgba(232, 190, 96, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 17 + pulse * 3, 0, Math.PI * 2);
    ctx.fill();

    // Standard Three.js yaw: yaw=0 faces -Z (North / canvas -Y), +yaw turns CCW (West / canvas -X)
    ctx.rotate(-playerYaw);

    // Soft forward facing sight cone
    const cone = ctx.createRadialGradient(0, -3, 1, 0, -10, 22);
    cone.addColorStop(0, 'rgba(255, 240, 192, 0.28)');
    cone.addColorStop(1, 'rgba(255, 240, 192, 0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.arc(0, -2, 22, -Math.PI * 0.5 - 0.44, -Math.PI * 0.5 + 0.44);
    ctx.closePath();
    ctx.fill();

    // Crisp bright ivory/gold directional chevron
    ctx.beginPath();
    ctx.moveTo(0, -11.5);
    ctx.lineTo(7.8, 7.6);
    ctx.lineTo(0, 3.4);
    ctx.lineTo(-7.8, 7.6);
    ctx.closePath();

    const chevGrad = ctx.createLinearGradient(0, -11.5, 0, 7.6);
    chevGrad.addColorStop(0, '#fffdf2');
    chevGrad.addColorStop(0.55, '#f6d88b');
    chevGrad.addColorStop(1, '#c9973b');
    ctx.fillStyle = chevGrad;
    ctx.fill();

    ctx.strokeStyle = '#120d0a';
    ctx.lineWidth = 1.8;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Inner bright ridge line
    ctx.strokeStyle = 'rgba(255, 252, 238, 0.9)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -8.5);
    ctx.lineTo(0, 2.2);
    ctx.stroke();

    ctx.restore();
  }

  private updateSidebar(state: MapRenderState): void {
    const pct = clamp(Number.isFinite(state.explorationPercent) ? state.explorationPercent : 0, 0, 100);
    const pctText = pct > 0 && pct < 1 ? `${pct.toFixed(1)}%` : `${Math.round(pct)}%`;
    this.explorationValueEl.textContent = pctText;
    this.explorationFillEl.style.width = `${pct}%`;

    const brokenSeals = state.elderSeals.filter((s) => s.broken).length;
    const totalSeals = Math.max(state.elderSeals.length, 3);
    this.sealsValueEl.textContent = `${brokenSeals} / ${totalSeals}`;

    const kindledCount = state.shrines.filter((s) => s.kindled).length;
    this.shrineCountEl.textContent = `${kindledCount} / ${state.shrines.length} Kindled`;

    // Build a signature so we only rebuild shrine DOM nodes when shrine discovery/kindled status changes
    const shrineStates = state.shrines.map((s) => {
      const discovered = s.kindled || isWorldExplored(s.x, s.z, state.fogGrid, 2);
      return { shrine: s, discovered };
    });

    const sig = shrineStates
      .map((entry) => `${entry.shrine.id}:${entry.shrine.kindled ? 2 : entry.discovered ? 1 : 0}`)
      .join('|');

    if (sig === this.lastSidebarSig) {
      return;
    }
    this.lastSidebarSig = sig;

    this.shrineListEl.innerHTML = '';

    for (const { shrine, discovered } of shrineStates) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'em-shrine-btn';
      btn.disabled = !shrine.kindled;

      const dotClass = shrine.kindled
        ? 'kindled'
        : discovered
          ? 'unkindled'
          : 'unknown';

      const displayName = shrine.kindled || discovered ? shrine.name : 'Undiscovered Sanctuary';
      const biomeLabel = shrine.kindled || discovered
        ? BIOMES[shrine.biome].name
        : 'Shrouded in Ash';

      const tagHtml = shrine.kindled
        ? '<span class="em-shrine-tag travel">Travel</span>'
        : discovered
          ? '<span class="em-shrine-tag cold">Unkindled</span>'
          : '<span class="em-shrine-tag cold">Unknown</span>';

      btn.innerHTML = `
        <span class="em-shrine-left">
          <span class="em-shrine-dot ${dotClass}"></span>
          <span class="em-shrine-meta">
            <span class="em-shrine-name">${escapeHtml(displayName)}</span>
            <span class="em-shrine-biome">${escapeHtml(biomeLabel)}</span>
          </span>
        </span>
        ${tagHtml}
      `;

      if (shrine.kindled || discovered) {
        btn.addEventListener('mouseenter', () => {
          this.highlightedShrineId = shrine.id;
        });
        btn.addEventListener('mouseleave', () => {
          if (this.highlightedShrineId === shrine.id) {
            this.highlightedShrineId = null;
          }
        });
      }

      if (shrine.kindled) {
        btn.addEventListener('click', () => {
          this.triggerFastTravel(shrine.id);
        });
      }

      this.shrineListEl.appendChild(btn);
    }
  }

  private triggerFastTravel(shrineId: string): void {
    this.close();
    this.callbacks.onFastTravel(shrineId);
  }

  private pickHitTarget(mx: number, my: number): MapHitTarget | null {
    // Priority 1: Clickable kindled shrines
    let bestClickable: MapHitTarget | null = null;
    let bestClickableDist = Infinity;

    let bestAny: MapHitTarget | null = null;
    let bestAnyDist = Infinity;

    for (const target of this.hitTargets) {
      const dx = mx - target.x;
      const dy = my - target.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= target.radius) {
        if (target.clickable && dist < bestClickableDist) {
          bestClickableDist = dist;
          bestClickable = target;
        }
        if (dist < bestAnyDist) {
          bestAnyDist = dist;
          bestAny = target;
        }
      }
    }

    return bestClickable ?? bestAny;
  }

  private handleCanvasMove(event: MouseEvent): void {
    const rect = this.mapCanvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const u = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    const v = clamp((event.clientY - rect.top) / rect.height, 0, 1);
    const mx = u * BASE_MAP_SIZE;
    const my = v * BASE_MAP_SIZE;

    const wx = Math.round(u * WORLD_SIZE - WORLD_HALF);
    const wz = Math.round(v * WORLD_SIZE - WORLD_HALF);
    const ns = wz <= 0 ? `N ${Math.abs(wz)}` : `S ${wz}`;
    const ew = wx >= 0 ? `E ${wx}` : `W ${Math.abs(wx)}`;
    this.coordsEl.textContent = `${ns} · ${ew}`;

    const hit = this.pickHitTarget(mx, my);
    this.hoveredTarget = hit;
    this.mapCanvas.classList.toggle('em-map-pointer', Boolean(hit?.clickable));

    if (hit) {
      this.showTooltip(hit, u * rect.width, v * rect.height, rect.width, rect.height);
    } else {
      this.hideTooltip();
    }
  }

  private handleCanvasClick(event: MouseEvent): void {
    const rect = this.mapCanvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const u = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    const v = clamp((event.clientY - rect.top) / rect.height, 0, 1);
    const hit = this.pickHitTarget(u * BASE_MAP_SIZE, v * BASE_MAP_SIZE);

    if (hit && hit.clickable && hit.shrineId) {
      this.triggerFastTravel(hit.shrineId);
    }
  }

  private showTooltip(
    target: MapHitTarget,
    px: number,
    py: number,
    containerW: number,
    containerH: number
  ): void {
    const hintHtml = target.hint
      ? `<div class="em-map-tooltip-hint">${escapeHtml(target.hint)}</div>`
      : '';
    this.tooltipEl.innerHTML = `
      <div class="em-map-tooltip-title">${escapeHtml(target.title)}</div>
      <div class="em-map-tooltip-sub">${escapeHtml(target.subtitle)}</div>
      ${hintHtml}
    `;

    const clampedX = clamp(px, 86, Math.max(86, containerW - 86));
    const showBelow = py < 78;
    const clampedY = showBelow ? Math.min(containerH - 12, py + 18) : py - 10;

    this.tooltipEl.style.left = `${clampedX}px`;
    this.tooltipEl.style.top = `${clampedY}px`;
    this.tooltipEl.style.transform = showBelow
      ? 'translate(-50%, 0%)'
      : 'translate(-50%, -100%)';
    this.tooltipEl.classList.add('em-visible');
  }

  private hideTooltip(): void {
    this.tooltipEl.classList.remove('em-visible');
  }

  private clearHover(): void {
    this.hoveredTarget = null;
    this.mapCanvas.classList.remove('em-map-pointer');
    this.hideTooltip();
  }

  private svgChevronLegend(): string {
    return `<svg viewBox="0 0 18 18" width="16" height="16"><polygon points="9,2 15,15 9,11.8 3,15" fill="#f7dd95" stroke="#18120e" stroke-width="1.4"/></svg>`;
  }

  private svgKindledLegend(): string {
    return `<svg viewBox="0 0 18 18" width="16" height="16"><path d="M9 1.8 C13 6 12.6 11.4 9 12.2 C5.4 11.4 5 6 9 1.8 Z" fill="#ffad36" stroke="#2a1208" stroke-width="0.9"/><path d="M5 12.6 L13 12.6 L11.4 16 L6.6 16 Z" fill="#3a2b24" stroke="#d4a25e" stroke-width="0.9"/></svg>`;
  }

  private svgUnkindledLegend(): string {
    return `<svg viewBox="0 0 18 18" width="16" height="16"><circle cx="9" cy="9" r="7" fill="#17161c" stroke="#7d828f" stroke-width="1.1"/><path d="M5 10 L13 10 L11.5 13.8 L6.5 13.8 Z" fill="#6b707c"/><line x1="9" y1="5" x2="9" y2="10" stroke="#9ea4b2" stroke-width="1.4"/></svg>`;
  }

  private svgSealIntactLegend(): string {
    return `<svg viewBox="0 0 18 18" width="16" height="16"><circle cx="9" cy="9" r="7.5" fill="none" stroke="rgba(224,84,142,0.55)" stroke-width="1.1"/><polygon points="9,3 13.8,9 9,15 4.2,9" fill="#d93262" stroke="#ffd8e6" stroke-width="1"/></svg>`;
  }

  private svgSealBrokenLegend(): string {
    return `<svg viewBox="0 0 18 18" width="16" height="16"><path d="M5.5 3.5 A6.2 6.2 0 0 1 13 4.2" fill="none" stroke="#8d8b98" stroke-width="1.8"/><path d="M14.8 8 A6.2 6.2 0 0 1 11.5 14.5" fill="none" stroke="#8d8b98" stroke-width="1.8"/><path d="M6.8 14.8 A6.2 6.2 0 0 1 3.4 8.2" fill="none" stroke="#8d8b98" stroke-width="1.8"/></svg>`;
  }

  private svgBossLegend(): string {
    return `<svg viewBox="0 0 18 18" width="16" height="16"><path d="M5.5 6.5 Q2 4.5 3.2 1.8 M12.5 6.5 Q16 4.5 14.8 1.8" fill="none" stroke="#d4b68c" stroke-width="1.7" stroke-linecap="round"/><path d="M4.5 9.2 A4.6 4.6 0 1 1 13.5 9.2 L11.8 14.2 L6.2 14.2 Z" fill="#eadbc2" stroke="#161012" stroke-width="0.9"/><circle cx="7.2" cy="8.8" r="1.2" fill="#2c0b10"/><circle cx="10.8" cy="8.8" r="1.2" fill="#2c0b10"/></svg>`;
  }
}
