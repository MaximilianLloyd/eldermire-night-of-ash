import {
  BIOMES,
  DEFAULT_SETTINGS,
  FOG_GRID_SIZE,
  WORLD_HALF,
  WORLD_SIZE,
} from './config';
import type {
  BiomeId,
  ConsumableStack,
  GameSettings,
  GraphicsPreset,
  PlayerAttributes,
  RelicDef,
  SaveDataV1,
  WeaponDef,
} from './types';

export const SAVE_KEY = 'eldermire_cursed_knight_save_v1';

const FOG_CELL_COUNT = FOG_GRID_SIZE * FOG_GRID_SIZE;
const FOG_CELL_WORLD_SIZE = WORLD_SIZE / FOG_GRID_SIZE;
const VALID_BIOME_IDS = new Set<string>(Object.keys(BIOMES));

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') {
      return null;
    }
    const storage = window.localStorage;
    if (
      !storage ||
      typeof storage.getItem !== 'function' ||
      typeof storage.setItem !== 'function' ||
      typeof storage.removeItem !== 'function'
    ) {
      return null;
    }
    return storage;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonNegativeFinite(value: unknown): value is number {
  return isFiniteNumber(value) && value >= 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function isBiomeId(value: unknown): value is BiomeId {
  return typeof value === 'string' && VALID_BIOME_IDS.has(value);
}

function isValidAttributes(value: unknown): value is PlayerAttributes {
  if (!isRecord(value)) return false;
  return (
    isNonNegativeFinite(value.vit) &&
    isNonNegativeFinite(value.str) &&
    isNonNegativeFinite(value.dex) &&
    isNonNegativeFinite(value.end)
  );
}

function isValidWeaponDef(value: unknown): value is WeaponDef {
  if (!isRecord(value)) return false;
  if (
    typeof value.id !== 'string' ||
    value.id.length === 0 ||
    typeof value.baseId !== 'string' ||
    typeof value.name !== 'string' ||
    value.name.length === 0 ||
    typeof value.weaponClass !== 'string' ||
    typeof value.rarity !== 'string' ||
    typeof value.lore !== 'string' ||
    typeof value.meshStyle !== 'string' ||
    !isFiniteNumber(value.accentColor) ||
    !isFiniteNumber(value.salvageXp)
  ) {
    return false;
  }

  if (!isRecord(value.stats)) return false;
  const s = value.stats;
  return (
    isFiniteNumber(s.damage) &&
    isFiniteNumber(s.speed) &&
    isFiniteNumber(s.reach) &&
    isFiniteNumber(s.staminaCost) &&
    isFiniteNumber(s.heavyStaminaCost) &&
    isFiniteNumber(s.critChance) &&
    isFiniteNumber(s.poiseDamage) &&
    isFiniteNumber(s.strScaling) &&
    isFiniteNumber(s.dexScaling) &&
    typeof s.element === 'string'
  );
}

function isValidRelicDef(value: unknown): value is RelicDef {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.name === 'string' &&
    value.name.length > 0 &&
    typeof value.rarity === 'string' &&
    typeof value.lore === 'string' &&
    typeof value.effectSummary === 'string' &&
    isFiniteNumber(value.accentColor) &&
    typeof value.iconKey === 'string' &&
    isRecord(value.modifiers) &&
    isFiniteNumber(value.salvageXp)
  );
}

function isValidConsumableStack(value: unknown): value is ConsumableStack {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    isNonNegativeFinite(value.count)
  );
}

function sanitizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function sanitizeNumberRecord(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(value)) {
    if (isNonNegativeFinite(v)) out[k] = Math.floor(v);
  }
  return out;
}

function mergeSettings(rawSettings: unknown): GameSettings {
  if (!isRecord(rawSettings)) {
    return { ...DEFAULT_SETTINGS };
  }

  const preset = rawSettings.graphicsPreset;
  const graphicsPreset: GraphicsPreset =
    preset === 'ps1' || preset === 'ps2' || preset === 'crisp'
      ? preset
      : DEFAULT_SETTINGS.graphicsPreset;

  return {
    graphicsPreset,
    vertexJitter:
      typeof rawSettings.vertexJitter === 'boolean'
        ? rawSettings.vertexJitter
        : DEFAULT_SETTINGS.vertexJitter,
    dithering:
      typeof rawSettings.dithering === 'boolean'
        ? rawSettings.dithering
        : DEFAULT_SETTINGS.dithering,
    scanlines:
      typeof rawSettings.scanlines === 'boolean'
        ? rawSettings.scanlines
        : DEFAULT_SETTINGS.scanlines,
    masterVolume: isFiniteNumber(rawSettings.masterVolume)
      ? clamp(rawSettings.masterVolume, 0, 1)
      : DEFAULT_SETTINGS.masterVolume,
    mouseSensitivity:
      isFiniteNumber(rawSettings.mouseSensitivity) && rawSettings.mouseSensitivity > 0
        ? clamp(rawSettings.mouseSensitivity, 0.05, 10)
        : DEFAULT_SETTINGS.mouseSensitivity,
    invertY:
      typeof rawSettings.invertY === 'boolean'
        ? rawSettings.invertY
        : DEFAULT_SETTINGS.invertY,
  };
}

export function hasSaveData(): boolean {
  try {
    return loadSaveData() !== null;
  } catch {
    return false;
  }
}

export function loadSaveData(): SaveDataV1 | null {
  try {
    const storage = getStorage();
    if (!storage) return null;

    const rawText = storage.getItem(SAVE_KEY);
    if (!rawText) return null;

    const parsed: unknown = JSON.parse(rawText);
    if (!isRecord(parsed) || parsed.version !== 1) {
      return null;
    }

    if (!isRecord(parsed.playerPos)) return null;
    const { x, y, z, yaw } = parsed.playerPos;
    if (
      !isFiniteNumber(x) ||
      !isFiniteNumber(y) ||
      !isFiniteNumber(z) ||
      !isFiniteNumber(yaw)
    ) {
      return null;
    }

    if (!isValidAttributes(parsed.attributes)) {
      return null;
    }

    if (!isValidWeaponDef(parsed.primaryWeapon)) {
      return null;
    }

    const secondaryWeapon: WeaponDef | null = isValidWeaponDef(parsed.secondaryWeapon)
      ? parsed.secondaryWeapon
      : null;

    const activeSlot: 0 | 1 =
      parsed.activeSlot === 1 && secondaryWeapon !== null ? 1 : 0;

    const relics: [RelicDef | null, RelicDef | null] = [null, null];
    if (Array.isArray(parsed.relics)) {
      if (isValidRelicDef(parsed.relics[0])) {
        relics[0] = parsed.relics[0];
      }
      if (isValidRelicDef(parsed.relics[1])) {
        relics[1] = parsed.relics[1];
      }
    }

    const weaponsInventory: WeaponDef[] = Array.isArray(parsed.weaponsInventory)
      ? parsed.weaponsInventory.filter(isValidWeaponDef)
      : [];

    const relicsInventory: RelicDef[] = Array.isArray(parsed.relicsInventory)
      ? parsed.relicsInventory.filter(isValidRelicDef)
      : [];

    const consumables: ConsumableStack[] = Array.isArray(parsed.consumables)
      ? parsed.consumables
          .filter(isValidConsumableStack)
          .map((item) => ({ id: item.id, count: Math.floor(item.count) }))
      : [];

    const discoveredBiomes: BiomeId[] = Array.isArray(parsed.discoveredBiomes)
      ? parsed.discoveredBiomes.filter(isBiomeId)
      : [];

    const exploredFogCells: number[] = Array.isArray(parsed.exploredFogCells)
      ? parsed.exploredFogCells.filter(
          (cell): cell is number =>
            isFiniteNumber(cell) &&
            Number.isInteger(cell) &&
            cell >= 0 &&
            cell < FOG_CELL_COUNT
        )
      : [];

    const rawStats = isRecord(parsed.stats) ? parsed.stats : {};

    return {
      version: 1,
      savedAt: isFiniteNumber(parsed.savedAt) ? parsed.savedAt : Date.now(),
      playerPos: { x, y, z, yaw },
      activeShrineId:
        typeof parsed.activeShrineId === 'string' && parsed.activeShrineId.length > 0
          ? parsed.activeShrineId
          : 'shrine_clearing',
      level:
        isFiniteNumber(parsed.level) && parsed.level >= 1
          ? Math.floor(parsed.level)
          : 1,
      xp: isNonNegativeFinite(parsed.xp) ? parsed.xp : 0,
      totalXpEarned: isNonNegativeFinite(parsed.totalXpEarned)
        ? parsed.totalXpEarned
        : 0,
      skillPoints: isNonNegativeFinite(parsed.skillPoints)
        ? Math.floor(parsed.skillPoints)
        : 0,
      attributes: {
        vit: parsed.attributes.vit,
        str: parsed.attributes.str,
        dex: parsed.attributes.dex,
        end: parsed.attributes.end,
      },
      hp: isNonNegativeFinite(parsed.hp) ? parsed.hp : 0,
      primaryWeapon: parsed.primaryWeapon,
      secondaryWeapon,
      activeSlot,
      relics,
      weaponsInventory,
      relicsInventory,
      consumables,
      kindledShrines: sanitizeStringArray(parsed.kindledShrines),
      openedChests: sanitizeStringArray(parsed.openedChests),
      collectedWorldWeapons: sanitizeStringArray(parsed.collectedWorldWeapons),
      brokenSeals: sanitizeStringArray(parsed.brokenSeals),
      defeatedBosses: sanitizeStringArray(parsed.defeatedBosses),
      readMonoliths: sanitizeStringArray(parsed.readMonoliths),
      discoveredBiomes,
      discoveredLandmarks: sanitizeStringArray(parsed.discoveredLandmarks),
      exploredFogCells,
      stats: {
        enemiesSlain: isNonNegativeFinite(rawStats.enemiesSlain)
          ? Math.floor(rawStats.enemiesSlain)
          : 0,
        parriesLanded: isNonNegativeFinite(rawStats.parriesLanded)
          ? Math.floor(rawStats.parriesLanded)
          : 0,
        deaths: isNonNegativeFinite(rawStats.deaths)
          ? Math.floor(rawStats.deaths)
          : 0,
        playTimeSec: isNonNegativeFinite(rawStats.playTimeSec)
          ? rawStats.playTimeSec
          : 0,
      },
      settings: mergeSettings(parsed.settings),
      claimedNpcGifts: sanitizeStringArray(parsed.claimedNpcGifts),
      ownedBoons: sanitizeNumberRecord(parsed.ownedBoons),
      pendingBoonDrafts: isNonNegativeFinite(parsed.pendingBoonDrafts)
        ? Math.floor(parsed.pendingBoonDrafts)
        : 0,
      defeatedHorrors: sanitizeStringArray(parsed.defeatedHorrors),
      bestiaryKills: sanitizeNumberRecord(parsed.bestiaryKills),
      encounteredBestiary: sanitizeStringArray(parsed.encounteredBestiary),
    };
  } catch {
    return null;
  }
}

export function writeSaveData(data: SaveDataV1): boolean {
  try {
    const storage = getStorage();
    if (!storage) return false;
    storage.setItem(SAVE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function clearSaveData(): void {
  try {
    const storage = getStorage();
    if (!storage) return;
    storage.removeItem(SAVE_KEY);
  } catch {
    // Ignore storage access failures
  }
}

export function createInitialFogGrid(): Uint8Array {
  return new Uint8Array(FOG_CELL_COUNT);
}

export function worldToFogCell(
  worldX: number,
  worldZ: number
): { gx: number; gz: number; index: number } {
  const safeX = Number.isFinite(worldX) ? worldX : 0;
  const safeZ = Number.isFinite(worldZ) ? worldZ : 0;
  const nx = (safeX + WORLD_HALF) / WORLD_SIZE;
  const nz = (safeZ + WORLD_HALF) / WORLD_SIZE;
  const gx = clamp(Math.floor(nx * FOG_GRID_SIZE), 0, FOG_GRID_SIZE - 1);
  const gz = clamp(Math.floor(nz * FOG_GRID_SIZE), 0, FOG_GRID_SIZE - 1);
  return {
    gx,
    gz,
    index: gz * FOG_GRID_SIZE + gx,
  };
}

export function revealFogAround(
  grid: Uint8Array,
  worldX: number,
  worldZ: number,
  radiusWorld = 34
): boolean {
  if (
    !Number.isFinite(worldX) ||
    !Number.isFinite(worldZ) ||
    !Number.isFinite(radiusWorld) ||
    radiusWorld <= 0
  ) {
    return false;
  }

  const minGx = clamp(
    Math.floor(((worldX - radiusWorld + WORLD_HALF) / WORLD_SIZE) * FOG_GRID_SIZE),
    0,
    FOG_GRID_SIZE - 1
  );
  const maxGx = clamp(
    Math.floor(((worldX + radiusWorld + WORLD_HALF) / WORLD_SIZE) * FOG_GRID_SIZE),
    0,
    FOG_GRID_SIZE - 1
  );
  const minGz = clamp(
    Math.floor(((worldZ - radiusWorld + WORLD_HALF) / WORLD_SIZE) * FOG_GRID_SIZE),
    0,
    FOG_GRID_SIZE - 1
  );
  const maxGz = clamp(
    Math.floor(((worldZ + radiusWorld + WORLD_HALF) / WORLD_SIZE) * FOG_GRID_SIZE),
    0,
    FOG_GRID_SIZE - 1
  );

  const radiusSq = radiusWorld * radiusWorld;
  let revealedAny = false;

  for (let gz = minGz; gz <= maxGz; gz++) {
    const cellCenterZ = -WORLD_HALF + (gz + 0.5) * FOG_CELL_WORLD_SIZE;
    const dz = cellCenterZ - worldZ;
    const dzSq = dz * dz;
    const rowOffset = gz * FOG_GRID_SIZE;

    for (let gx = minGx; gx <= maxGx; gx++) {
      const cellCenterX = -WORLD_HALF + (gx + 0.5) * FOG_CELL_WORLD_SIZE;
      const dx = cellCenterX - worldX;
      if (dx * dx + dzSq <= radiusSq) {
        const index = rowOffset + gx;
        if (index < grid.length && grid[index] === 0) {
          grid[index] = 1;
          revealedAny = true;
        }
      }
    }
  }

  if (
    worldX >= -WORLD_HALF &&
    worldX <= WORLD_HALF &&
    worldZ >= -WORLD_HALF &&
    worldZ <= WORLD_HALF
  ) {
    const center = worldToFogCell(worldX, worldZ);
    if (center.index < grid.length && grid[center.index] === 0) {
      grid[center.index] = 1;
      revealedAny = true;
    }
  }

  return revealedAny;
}

export function encodeFogGrid(grid: Uint8Array): number[] {
  const revealed: number[] = [];
  const limit = Math.min(grid.length, FOG_CELL_COUNT);
  for (let i = 0; i < limit; i++) {
    if (grid[i] !== 0) {
      revealed.push(i);
    }
  }
  return revealed;
}

export function decodeFogGrid(cells: number[]): Uint8Array {
  const grid = createInitialFogGrid();
  if (!Array.isArray(cells)) return grid;
  for (let i = 0; i < cells.length; i++) {
    const idx = cells[i];
    if (typeof idx === 'number' && Number.isInteger(idx) && idx >= 0 && idx < grid.length) {
      grid[idx] = 1;
    }
  }
  return grid;
}

export function getExplorationPercent(grid: Uint8Array): number {
  const total = grid.length;
  if (total === 0) return 0;
  let revealed = 0;
  for (let i = 0; i < total; i++) {
    if (grid[i] !== 0) {
      revealed++;
    }
  }
  return clamp(Math.round((revealed / total) * 100), 0, 100);
}
