import { ELDER_SEALS, SHRINES } from '../config';
import type { SoundEngine } from '../audio';
import type { TerrainSystem } from '../terrain';

/**
 * Registers 28 targeted 3D geospaced spatial audio emitters across all 7 biomes
 * (Playtester 3 calibrated gain staging so footsteps & combat stay clear over ambience).
 */
export function registerWorldSpatialEmitters(
  audio: SoundEngine,
  terrain: TerrainSystem,
  kindledShrines: ReadonlySet<string>,
  brokenSeals: ReadonlySet<string>
): void {
  // 1. All 7 Sanctuary Shrine crackling hearth fires
  for (const s of SHRINES) {
    const y = terrain.getHeight(s.x, s.z);
    audio.registerWorldEmitter({
      id: `emitter_${s.id}`,
      sfxId: 'loop_shrine_fire',
      position: { x: s.x, y: y + 1.8, z: s.z },
      active: kindledShrines.has(s.id),
      volume: 0.34,
      refDistance: 4.5,
      maxDistance: 36,
      rolloffFactor: 1.55,
      reverbSend: 0.14,
    });
  }

  // 2. All 3 Elder Seal ominous crystalline hums (silenced once shattered)
  for (const seal of ELDER_SEALS) {
    const y = terrain.getHeight(seal.x, seal.z);
    audio.registerWorldEmitter({
      id: `emitter_${seal.id}`,
      sfxId: 'loop_seal_hum',
      position: { x: seal.x, y: y + 3.2, z: seal.z },
      active: !brokenSeals.has(seal.id),
      volume: 0.38,
      refDistance: 6.0,
      maxDistance: 52,
      rolloffFactor: 1.45,
      reverbSend: 0.28,
    });
  }

  // 3. Blackwater Marsh lapping bog water emitters
  const marshPts: Array<[string, number, number]> = [
    ['emitter_marsh_1', -105, -145],
    ['emitter_marsh_2', -132, -162],
    ['emitter_marsh_3', -78, -125],
  ];
  for (const [id, x, z] of marshPts) {
    audio.registerWorldEmitter({
      id,
      sfxId: 'loop_marsh_water',
      position: { x, y: -1.2, z },
      active: true,
      volume: 0.32,
      refDistance: 7.0,
      maxDistance: 48,
      rolloffFactor: 1.35,
      reverbSend: 0.16,
    });
  }

  // 4. Bridge of Cinders roaring torch braziers + abyssal ravine wind
  for (const [id, x, z] of [
    ['emitter_bridge_fire_s', 0, -150],
    ['emitter_bridge_fire_n', 0, -166],
  ] as const) {
    const y = terrain.getHeight(x, z);
    audio.registerWorldEmitter({
      id,
      sfxId: 'loop_shrine_fire',
      position: { x, y: y + 2.0, z },
      active: true,
      volume: 0.36,
      refDistance: 6.0,
      maxDistance: 38,
      rolloffFactor: 1.5,
      reverbSend: 0.18,
    });
  }
  audio.registerWorldEmitter({
    id: 'emitter_bridge_ravine_wind',
    sfxId: 'loop_forest_wind',
    position: { x: 0, y: terrain.getHeight(0, -158) - 3.5, z: -158 },
    active: true,
    volume: 0.34,
    refDistance: 10.0,
    maxDistance: 52,
    rolloffFactor: 1.25,
    reverbSend: 0.24,
  });

  // 5. Obsidian Coliseum flanking cinder braziers (pan around the player as camera turns)
  for (const [id, x, z] of [
    ['emitter_citadel_braziers_w', -26, -206],
    ['emitter_citadel_braziers_e', 26, -206],
  ] as const) {
    const y = terrain.getHeight(x, z);
    audio.registerWorldEmitter({
      id,
      sfxId: 'loop_shrine_fire',
      position: { x, y: y + 3.0, z },
      active: true,
      volume: 0.38,
      refDistance: 7.5,
      maxDistance: 54,
      rolloffFactor: 1.35,
      reverbSend: 0.2,
    });
  }

  // 6. Moonlit Barrows twin spectral braziers outside the Barrow King crypt
  for (const [id, x, z] of [
    ['emitter_barrows_brazier_n', 152, 42],
    ['emitter_barrows_brazier_s', 156, 22],
  ] as const) {
    const y = terrain.getHeight(x, z);
    audio.registerWorldEmitter({
      id,
      sfxId: 'loop_shrine_fire',
      position: { x, y: y + 2.2, z },
      active: true,
      volume: 0.32,
      refDistance: 5.0,
      maxDistance: 36,
      rolloffFactor: 1.55,
      reverbSend: 0.22,
    });
  }

  // 7. Briar Hollow World-Root & Fungal Grotto eerie resonant drone
  for (const [id, x, z] of [
    ['emitter_briar_root', 154, -142],
    ['emitter_briar_grotto', 130, -110],
  ] as const) {
    const y = terrain.getHeight(x, z);
    audio.registerWorldEmitter({
      id,
      sfxId: 'loop_seal_hum',
      position: { x, y: y + 3.5, z },
      active: true,
      volume: 0.22,
      refDistance: 8.0,
      maxDistance: 56,
      rolloffFactor: 1.35,
      reverbSend: 0.34,
    });
  }

  // 8. Hanged Chapel, Moss Ruins Sunken Nave, Barrows Ridge & Central Spine wind pockets
  const windPts: Array<[string, number, number, number, number]> = [
    ['emitter_wind_pines', -105, 135, 0.28, 0.2],
    ['emitter_wind_chapel', -148, 158, 0.32, 0.28],
    ['emitter_wind_ruins_nave', -162, -24, 0.3, 0.36],
    ['emitter_wind_barrows', 135, 50, 0.28, 0.22],
    ['emitter_wind_spine_south', -4, 15, 0.24, 0.2],
    ['emitter_wind_spine_north', 0, -65, 0.24, 0.22],
  ];
  for (const [id, x, z, volume, reverbSend] of windPts) {
    const y = terrain.getHeight(x, z);
    audio.registerWorldEmitter({
      id,
      sfxId: 'loop_forest_wind',
      position: { x, y: y + 5.0, z },
      active: true,
      volume,
      refDistance: 10.0,
      maxDistance: 64,
      rolloffFactor: 1.2,
      reverbSend,
    });
  }

  // 9. Dynamic storm rain emitter (follows player overhead when night_storm is active)
  audio.registerWorldEmitter({
    id: 'emitter_weather_rain',
    sfxId: 'weather_rain_loop',
    position: { x: 0, y: 10, z: 115 },
    active: false,
    volume: 0.32,
    refDistance: 14,
    maxDistance: 60,
    rolloffFactor: 1.0,
    reverbSend: 0.14,
  });
}

/**
 * Keeps all shrine and Elder Seal emitters synchronized after Save Load or New Game reset.
 */
export function syncWorldEmitterStates(
  audio: SoundEngine,
  kindledShrines: ReadonlySet<string>,
  brokenSeals: ReadonlySet<string>
): void {
  for (const s of SHRINES) {
    audio.setWorldEmitterActive(`emitter_${s.id}`, kindledShrines.has(s.id));
  }
  for (const seal of ELDER_SEALS) {
    audio.setWorldEmitterActive(`emitter_${seal.id}`, !brokenSeals.has(seal.id));
  }
}
