export { TerrainSystem } from './terrain/terrainSystem';
export {
  BOARDWALK_HALF_WIDTH,
  BOARDWALK_HEIGHT_OFFSET,
  BOARDWALK_MIN_Y,
  BOARDWALK_RAW_SEGMENTS,
  MARSH_BOARDWALK_SEGMENTS,
  applyBoardwalkHeight,
  isPointOnBoardwalk,
} from './terrain/boardwalks';
export type {
  BiomeId,
  BoardwalkSegmentFlat,
  CollisionResult,
  PlateauDef,
  RoadSegmentFlat,
  SurfaceType,
  TerrainAtmosphere,
  WorldCollider,
} from './terrain/types';
