import * as THREE from 'three';
import { WATER_LEVEL } from '../config';
import { clamp, fbm2D, lerp, smoothstep } from '../rng';
import type { TextureLibrary } from '../textures';
import {
  applyBoardwalkHeight,
  isPointOnBoardwalk,
  MARSH_BOARDWALK_SEGMENTS,
} from './boardwalks';
import { TerrainCollisionGrid } from './collisionGrid';
import {
  computeBiomeWeights,
  createBiomeColorData,
  createPlateausAndZones,
  rgbToHex,
} from './biomes';
import {
  computeRawTerrainHeight,
  computeRoadFactor,
  createRoadSegments,
  isPointOnBridge,
  type HeightEvalContext,
} from './heightMath';
import { buildTerrainMesh as createTerrainMesh } from './terrainMesh';
import {
  BIOME_COUNT,
  BIOME_IDS,
  CLIFF_START,
  type BiomeColorData,
  type BiomeId,
  type BoardwalkSegmentFlat,
  type CollisionResult,
  type PlateauDef,
  type RoadSegmentFlat,
  type StoneZone,
  type SurfaceType,
  type TerrainAtmosphere,
  type WorldCollider,
} from './types';

export class TerrainSystem {
  private readonly roadSegments: RoadSegmentFlat[];
  private readonly boardwalkSegments: readonly BoardwalkSegmentFlat[];
  private readonly plateaus: PlateauDef[];
  private readonly stoneZones: StoneZone[];
  private readonly biomeData: BiomeColorData[];
  private readonly collisionGrid = new TerrainCollisionGrid();

  // Scratch buffers for hot-path internal weight evaluation (never leaked to callers)
  private readonly scratchScores = new Float64Array(BIOME_COUNT);
  private readonly scratchWeights = new Float64Array(BIOME_COUNT);
  private readonly heightCtx: HeightEvalContext;

  constructor() {
    this.biomeData = createBiomeColorData();
    this.roadSegments = createRoadSegments();
    this.boardwalkSegments = MARSH_BOARDWALK_SEGMENTS;
    const { plateaus, stoneZones } = createPlateausAndZones(
      this.biomeData,
      this.scratchScores,
      this.scratchWeights,
    );
    this.plateaus = plateaus;
    this.stoneZones = stoneZones;
    this.heightCtx = {
      biomeData: this.biomeData,
      roadSegments: this.roadSegments,
      plateaus: this.plateaus,
      scratchScores: this.scratchScores,
      scratchWeights: this.scratchWeights,
    };
  }

  private computeBiomeWeightsIntoScratch(x: number, z: number): number {
    return computeBiomeWeights(x, z, this.biomeData, this.scratchScores, this.scratchWeights);
  }

  /** Returns true when (x, z) lies on the Bridge of Cinders deck strip. */
  isOnBridge(x: number, z: number): boolean {
    return isPointOnBridge(x, z);
  }

  /** Returns true when (x, z) lies on any Blackwater Marsh wooden boardwalk segment. */
  isOnBoardwalk(x: number, z: number): boolean {
    return isPointOnBoardwalk(x, z, this.boardwalkSegments);
  }

  /** Returns 0..1 road proximity (1 on road center within ~3.8u half-width). */
  getRoadFactor(x: number, z: number): number {
    return computeRoadFactor(x, z, this.roadSegments);
  }

  /** Deterministic world heightmap query for any (x, z), including boardwalk deck floors. */
  getHeight(x: number, z: number): number {
    const rawH = computeRawTerrainHeight(x, z, this.heightCtx);
    return applyBoardwalkHeight(x, z, rawH, this.boardwalkSegments);
  }

  /** Alias for `getHeight(x, z)` for physics & world event interoperability. */
  getHeightAt(x: number, z: number): number {
    return this.getHeight(x, z);
  }

  /** Computes the smooth surface normal at (x, z) via central finite differences. */
  getNormal(x: number, z: number, out?: THREE.Vector3): THREE.Vector3 {
    const target = out ?? new THREE.Vector3();
    if (this.isOnBridge(x, z) || this.isOnBoardwalk(x, z)) {
      return target.set(0, 1, 0);
    }
    const eps = 0.45;
    const hL = this.getHeight(x - eps, z);
    const hR = this.getHeight(x + eps, z);
    const hD = this.getHeight(x, z - eps);
    const hU = this.getHeight(x, z + eps);
    return target.set(hL - hR, 2 * eps, hD - hU).normalize();
  }

  /** Returns the dominant biome at (x, z). */
  getBiome(x: number, z: number): BiomeId {
    const bestIdx = this.computeBiomeWeightsIntoScratch(x, z);
    return BIOME_IDS[bestIdx]!;
  }

  /** Returns normalized biome blend weights across all 7 biomes (sum = 1.0). */
  getBiomeWeights(x: number, z: number): Record<BiomeId, number> {
    this.computeBiomeWeightsIntoScratch(x, z);
    return {
      lantern_clearing: this.scratchWeights[0]!,
      whispering_pines: this.scratchWeights[1]!,
      moss_ruins: this.scratchWeights[2]!,
      blackwater_marsh: this.scratchWeights[3]!,
      moonlit_barrows: this.scratchWeights[4]!,
      briar_hollow: this.scratchWeights[5]!,
      obsidian_citadel: this.scratchWeights[6]!,
    };
  }

  /** Returns true if (x, z) is submerged in bog water (excluding bridges & marsh boardwalks). */
  isWater(x: number, z: number): boolean {
    if (this.isOnBridge(x, z) || this.isOnBoardwalk(x, z)) {
      return false;
    }
    return this.getHeight(x, z) < WATER_LEVEL + 0.08;
  }

  /** Returns the ground material surface type for footsteps and VFX. */
  getSurfaceType(x: number, z: number): SurfaceType {
    if (this.isOnBridge(x, z)) return 'stone';
    if (this.isOnBoardwalk(x, z)) return 'wood';
    if (this.isWater(x, z)) return 'water';

    const biome = this.getBiome(x, z);
    if (biome === 'obsidian_citadel') return 'stone';

    const road = this.getRoadFactor(x, z);
    if (road > 0.45) {
      if (
        biome === 'lantern_clearing' ||
        biome === 'moss_ruins' ||
        biome === 'moonlit_barrows'
      ) {
        return 'stone';
      }
      return 'dirt';
    }

    // Architectural stone plazas around shrines, elder seals, and stone landmarks
    for (let i = 0; i < this.stoneZones.length; i++) {
      const sz = this.stoneZones[i]!;
      const dx = x - sz.x;
      const dz = z - sz.z;
      if (dx * dx + dz * dz <= sz.radiusSq) {
        return 'stone';
      }
    }

    const h = this.getHeight(x, z);
    switch (biome) {
      case 'blackwater_marsh':
        return 'dirt';
      case 'briar_hollow':
        // Giant elevated petrified briar root ridges
        return h > 6.8 ? 'wood' : 'dirt';
      case 'moss_ruins':
        return fbm2D(x * 0.09, z * 0.09, 2, 2.0, 0.5, 443) > 0.56 ? 'stone' : 'grass';
      case 'moonlit_barrows':
        return h > 9.6 ? 'stone' : 'grass';
      case 'lantern_clearing':
        return 'grass';
      case 'whispering_pines': {
        const slopeCheck =
          Math.abs(this.getHeight(x + 0.6, z) - h) + Math.abs(this.getHeight(x, z + 0.6) - h);
        return slopeCheck > 0.42 ? 'dirt' : 'grass';
      }
    }
  }

  /** Smoothly blends fog color, fog density, and ambient color across surrounding biomes. */
  getBlendedAtmosphere(x: number, z: number): TerrainAtmosphere {
    this.computeBiomeWeightsIntoScratch(x, z);

    let fr = 0;
    let fg = 0;
    let fb = 0;
    let ar = 0;
    let ag = 0;
    let ab = 0;
    let fogDensity = 0;

    for (let i = 0; i < BIOME_COUNT; i++) {
      const w = this.scratchWeights[i]!;
      if (w <= 0) continue;
      const bd = this.biomeData[i]!;
      fr += bd.fogColor.r * w;
      fg += bd.fogColor.g * w;
      fb += bd.fogColor.b * w;
      ar += bd.ambientColor.r * w;
      ag += bd.ambientColor.g * w;
      ab += bd.ambientColor.b * w;
      fogDensity += bd.meta.fogDensity * w;
    }

    return {
      fogColor: new THREE.Color(fr, fg, fb),
      fogDensity,
      ambientColor: new THREE.Color(ar, ag, ab),
    };
  }

  /** Returns a stylized dark-fantasy CSS hex color for the minimap at world (x, z). */
  getMinimapElevationColor(x: number, z: number): string {
    if (this.isOnBridge(x, z)) {
      return '#8f8274';
    }
    if (this.isOnBoardwalk(x, z)) {
      return '#6e563d';
    }

    if (Math.max(Math.abs(x), Math.abs(z)) > CLIFF_START) {
      return '#13151b';
    }

    const h = this.getHeight(x, z);
    if (h < -3.2) {
      return '#0b070c';
    }

    if (h < WATER_LEVEL + 0.08) {
      const depth = clamp((WATER_LEVEL + 0.08 - h) / 0.8, 0, 1);
      return rgbToHex(lerp(24, 13, depth), lerp(48, 32, depth), lerp(50, 38, depth));
    }

    this.computeBiomeWeightsIntoScratch(x, z);
    let r = 0;
    let g = 0;
    let b = 0;
    for (let i = 0; i < BIOME_COUNT; i++) {
      const w = this.scratchWeights[i]!;
      if (w <= 0) continue;
      const bd = this.biomeData[i]!;
      r += bd.mapR * w;
      g += bd.mapG * w;
      b += bd.mapB * w;
    }

    const hNW = this.getHeight(x - 2.0, z - 2.0);
    const hillshade = clamp((h - hNW) * 0.14, -0.22, 0.24);
    const elevFactor = clamp(0.84 + h * 0.028 + hillshade, 0.58, 1.38);
    r *= elevFactor;
    g *= elevFactor;
    b *= elevFactor;

    const road = this.getRoadFactor(x, z);
    if (road > 0.15) {
      const rt = smoothstep(0.15, 0.85, road) * 0.65;
      r = lerp(r, 128, rt);
      g = lerp(g, 121, rt);
      b = lerp(b, 104, rt);
    }

    return rgbToHex(r, g, b);
  }

  /** Indexes a circle or AABB collider into the 16-unit spatial hash grid for O(1) queries. */
  addCollider(c: WorldCollider): void {
    this.collisionGrid.addCollider(c);
  }

  /** Returns all registered static world colliders (readonly) for Rapier physics sync. */
  getStaticColliders(): readonly WorldCollider[] {
    return this.collisionGrid.getStaticColliders();
  }

  /**
   * Resolves circle-vs-circle and circle-vs-AABB collisions with smooth wall sliding,
   * enforces the outer cliff boundary [-236, 236], and prevents falling into the
   * Obsidian Citadel ravine except safely across the Bridge of Cinders.
   */
  resolveCollision(x: number, z: number, radius: number): CollisionResult {
    return this.collisionGrid.resolveCollision(x, z, radius, (px, pz) => this.getHeight(px, pz));
  }

  /**
   * Builds the 168x168 terrain mesh with Gouraud-lit MeshLambertMaterial,
   * rich biome/road/marsh/obsidian/dithered vertex colors, tiled dirt texture,
   * and PS1 vertex-snap material enhancement.
   */
  buildTerrainMesh(textures: TextureLibrary): THREE.Mesh {
    return createTerrainMesh(textures, {
      biomeData: this.biomeData,
      scratchWeights: this.scratchWeights,
      getMeshHeight: (vx, vz) => computeRawTerrainHeight(vx, vz, this.heightCtx),
      computeWeights: (vx, vz) => this.computeBiomeWeightsIntoScratch(vx, vz),
      isOnBridge: (vx, vz) => this.isOnBridge(vx, vz),
      getRoadFactor: (vx, vz) => this.getRoadFactor(vx, vz),
    });
  }
}
