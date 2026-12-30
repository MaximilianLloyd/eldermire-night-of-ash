import {
  DEFAULT_BASE_PATH,
  DEFAULT_PRELOAD_CONCURRENCY,
  decodeAudioBufferCompat,
  finiteOr,
  type SpatialLoaderHost,
} from './spatialTypes';

export const SFX_MANIFEST: readonly string[] = [
  // Foley & locomotion
  'footstep_dirt_1', 'footstep_dirt_2', 'footstep_grass_1', 'footstep_grass_2',
  'footstep_stone_1', 'footstep_stone_2', 'footstep_water_1', 'footstep_water_2',
  'footstep_wood_1', 'footstep_wood_2', 'armor_clink', 'roll_start', 'roll_land',
  'jump_hop', 'land_heavy', 'water_wade',
  // Combat & weapons
  'swing_dagger', 'swing_sword', 'swing_axe', 'swing_polearm', 'swing_greatsword',
  'swing_scythe', 'swing_heavy', 'hit_flesh', 'hit_bone', 'hit_heavy', 'hit_crit',
  'player_hit', 'parry_clang', 'shield_block', 'guard_break', 'poise_break', 'weapon_swap',
  // Bestiary, bosses & magic
  'growl_hollow', 'growl_hound', 'rattle_skeleton', 'wail_wraith', 'gurgle_mire',
  'clang_drowned', 'rumble_golem', 'enemy_death_flesh', 'enemy_death_bone',
  'boss_roar', 'boss_phase2', 'boss_shockwave',
  'projectile_soul', 'projectile_venom', 'projectile_impact',
  // World loops, wildlife, interactables & UI
  'loop_shrine_fire', 'loop_seal_hum', 'loop_marsh_water', 'loop_forest_wind',
  'ambient_owl', 'ambient_wolf', 'ambient_bell', 'ambient_crow',
  'shrine_kindle', 'seal_break', 'chest_open', 'monolith_hum',
  'pickup_common', 'pickup_rare', 'pickup_legendary', 'soul_absorb', 'level_up',
  'consumable_drink', 'consumable_oil', 'consumable_soul', 'consumable_homeward',
  'ui_click', 'ui_equip', 'ui_open', 'player_death', 'victory_fanfare',
  // Expansion: Cursed Rites, weather storms, destructibles, forging, NPCs & riposte
  'spell_crescent', 'spell_flame_nova', 'spell_phantom_step', 'spell_moon_judgment',
  'weather_rain_loop', 'weather_thunder_1', 'weather_thunder_2',
  'smash_crate', 'smash_barrel', 'smash_urn', 'smash_bones',
  'forge_anvil', 'npc_whisper', 'riposte_boom',
] as const;

/**
 * Manages decoded WAV AudioBuffer caching and non-blocking batched background
 * preloading of `SFX_MANIFEST`.
 */
export class SpatialBufferCache {
  private readonly basePath: string;
  private readonly preloadConcurrency: number;
  private readonly host: SpatialLoaderHost;

  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly inFlightLoads = new Map<string, Promise<boolean>>();
  private preloadEpoch = 0;
  private preloadAbortController: AbortController | null = null;
  private preloadFinished = false;

  constructor(
    basePath: string | undefined,
    preloadConcurrency: number | undefined,
    host: SpatialLoaderHost
  ) {
    const rawBase = basePath ?? DEFAULT_BASE_PATH;
    this.basePath = rawBase.endsWith('/') ? rawBase.slice(0, -1) : rawBase;
    this.preloadConcurrency = Math.max(
      1,
      Math.floor(finiteOr(preloadConcurrency, DEFAULT_PRELOAD_CONCURRENCY))
    );
    this.host = host;
  }

  public hasBuffer(sfxId: string): boolean {
    return this.buffers.has(sfxId);
  }

  public getBuffer(sfxId: string): AudioBuffer | undefined {
    return this.buffers.get(sfxId);
  }

  public getLoadedCount(): number {
    return this.buffers.size;
  }

  public isPreloadComplete(): boolean {
    return this.preloadFinished;
  }

  public startManifestPreload(ctx: AudioContext, prioritySfxIds: Iterable<string>): void {
    if (typeof fetch !== 'function') {
      this.preloadFinished = true;
      return;
    }

    this.abortPreload();
    const epoch = this.preloadEpoch;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    this.preloadAbortController = controller;
    this.preloadFinished = false;

    // Prioritize world loops and any already-registered emitter SFX first so ambience fades in fast
    const prioritized: string[] = [];
    const seen = new Set<string>();

    for (const sfxId of prioritySfxIds) {
      if (!seen.has(sfxId) && !this.buffers.has(sfxId)) {
        seen.add(sfxId);
        prioritized.push(sfxId);
      }
    }
    for (const id of SFX_MANIFEST) {
      if (!seen.has(id) && !this.buffers.has(id)) {
        seen.add(id);
        prioritized.push(id);
      }
    }

    if (prioritized.length === 0) {
      this.preloadFinished = true;
      return;
    }

    let cursor = 0;
    const workerCount = Math.min(this.preloadConcurrency, prioritized.length);

    const runWorker = async (): Promise<void> => {
      while (cursor < prioritized.length) {
        if (this.isLoadCancelled(ctx, epoch)) {
          return;
        }
        const sfxId = prioritized[cursor++];
        if (!sfxId || this.buffers.has(sfxId)) continue;

        const existing = this.inFlightLoads.get(sfxId);
        if (existing) {
          await existing;
          continue;
        }

        const p = this.fetchAndDecodeSingle(ctx, sfxId, epoch, controller?.signal).finally(() => {
          if (this.inFlightLoads.get(sfxId) === p) {
            this.inFlightLoads.delete(sfxId);
          }
        });
        this.inFlightLoads.set(sfxId, p);
        await p;
      }
    };

    const workers: Promise<void>[] = [];
    for (let i = 0; i < workerCount; i++) {
      workers.push(runWorker());
    }

    void Promise.all(workers).then(() => {
      if (!this.host.isDisposed() && epoch === this.preloadEpoch && this.host.getContext() === ctx) {
        this.preloadFinished = true;
      }
    });
  }

  public loadBuffer(sfxId: string): Promise<boolean> {
    if (this.buffers.has(sfxId)) {
      return Promise.resolve(true);
    }
    const ctx = this.host.getContext();
    if (!ctx || this.host.isDisposed() || ctx.state === 'closed') {
      return Promise.resolve(false);
    }
    const existing = this.inFlightLoads.get(sfxId);
    if (existing) return existing;

    const epoch = this.preloadEpoch;
    const signal = this.preloadAbortController?.signal;
    const promise = this.fetchAndDecodeSingle(ctx, sfxId, epoch, signal).finally(() => {
      if (this.inFlightLoads.get(sfxId) === promise) {
        this.inFlightLoads.delete(sfxId);
      }
    });
    this.inFlightLoads.set(sfxId, promise);
    return promise;
  }

  public abortPreload(): void {
    this.preloadEpoch++;
    if (this.preloadAbortController) {
      try {
        this.preloadAbortController.abort();
      } catch {
        // Ignore abort errors
      }
      this.preloadAbortController = null;
    }
  }

  public clear(): void {
    this.buffers.clear();
    this.inFlightLoads.clear();
    this.preloadFinished = false;
  }

  private isLoadCancelled(ctx: AudioContext, epoch: number): boolean {
    return (
      this.host.isDisposed() ||
      epoch !== this.preloadEpoch ||
      this.host.getContext() !== ctx ||
      ctx.state === 'closed'
    );
  }

  private async fetchAndDecodeSingle(
    ctx: AudioContext,
    sfxId: string,
    epoch: number,
    signal?: AbortSignal
  ): Promise<boolean> {
    if (this.isLoadCancelled(ctx, epoch)) {
      return false;
    }

    const url = `${this.basePath}/${encodeURIComponent(sfxId)}.wav`;
    try {
      const response = await fetch(url, signal ? { signal } : undefined);
      if (!response.ok) return false;

      // Guard against SPA dev-server HTML fallback returning HTTP 200 for missing files
      const contentType = response.headers.get('content-type');
      if (contentType && contentType.toLowerCase().includes('text/html')) {
        return false;
      }

      const arrayBuffer = await response.arrayBuffer();
      if (arrayBuffer.byteLength < 12 || this.isLoadCancelled(ctx, epoch)) {
        return false;
      }

      const decoded = await decodeAudioBufferCompat(ctx, arrayBuffer);
      if (this.isLoadCancelled(ctx, epoch)) {
        return false;
      }

      this.buffers.set(sfxId, decoded);
      return true;
    } catch {
      // Silently skip missing, aborted, or undecodable WAV files so gameplay never stalls
      return false;
    }
  }
}
