import { SFX_MANIFEST, SpatialBufferCache } from './spatialManifest';
import { SpatialEmitterManager } from './spatialEmitters';
import {
  CULL_DISTANCE_MULT,
  DEFAULT_MAX_CONCURRENT_ONESHOTS,
  DEFAULT_MAX_DISTANCE,
  DEFAULT_PITCH,
  DEFAULT_PITCH_JITTER,
  DEFAULT_REF_DISTANCE,
  DEFAULT_ROLLOFF_FACTOR,
  DEFAULT_SPATIAL_REVERB_SEND,
  DEFAULT_SPATIAL_VOLUME,
  LISTENER_TELEPORT_DIST_SQ,
  applyListenerPoseToContext,
  clamp,
  clampFinite,
  configureHrtfPanner,
  finiteOr,
  orthogonalizeListenerAxes,
  safeDisconnectNode,
  safeStopNode,
  smoothstep01,
  type ActiveOneShot,
  type ListenerState,
  type NonSpatialPlayOptions,
  type SpatialAudioConfig,
  type SpatialDebugStats,
  type SpatialPlayOptions,
  type SpatialSoundEvent,
  type Vec3Like,
  type WorldSoundEmitter,
} from './spatialTypes';

/**
 * 3D Geospaced Spatial Audio Engine for ELDERMIRE: NIGHT OF ASH.
 *
 * Uses Web Audio API HRTF PannerNodes + AudioListener to play preloaded
 * Python-generated `.wav` assets in true 3D world space with distance culling,
 * smooth listener tracking, dark reverb bus routing, and a pooled 8-voice
 * world loop emitter manager for shrines, elder seals, and marsh waters.
 */
export class SpatialAudioEngine {
  private readonly maxConcurrentOneShots: number;
  private readonly bufferCache: SpatialBufferCache;
  private readonly emitterManager: SpatialEmitterManager;

  private ctx: AudioContext | null = null;
  private destination: AudioNode | null = null;
  private reverbSendNode: AudioNode | null = null;
  private disposed = false;

  // Tracked 3D listener state (world space, right-handed matching Three.js)
  private listenerPos: Vec3Like = { x: 0, y: 0, z: 0 };
  private listenerForward: Vec3Like = { x: 0, y: 0, z: -1 };
  private listenerUp: Vec3Like = { x: 0, y: 1, z: 0 };
  private hasListenerUpdate = false;

  // Active one-shot voices (insertion-ordered for oldest-voice stealing)
  private readonly activeOneShots = new Set<ActiveOneShot>();

  // Telemetry & debug instrumentation
  private spatialPlayCount = 0;
  private lastSpatialEvent: SpatialSoundEvent | null = null;

  constructor(config?: SpatialAudioConfig) {
    this.maxConcurrentOneShots = Math.max(
      4,
      Math.floor(finiteOr(config?.maxConcurrentOneShots, DEFAULT_MAX_CONCURRENT_ONESHOTS))
    );

    this.bufferCache = new SpatialBufferCache(config?.basePath, config?.preloadConcurrency, {
      getContext: () => this.ctx,
      isDisposed: () => this.disposed,
    });

    this.emitterManager = new SpatialEmitterManager(config?.maxActiveEmitters, {
      getContext: () => this.ctx,
      getDestination: () => this.destination,
      getReverbSendNode: () => this.reverbSendNode,
      isDisposed: () => this.disposed,
      getBuffer: (sfxId: string) => this.bufferCache.getBuffer(sfxId),
      getFallbackListenerPos: () => this.listenerPos,
    });
  }

  /**
   * Attaches the shared Web Audio context, dry output bus, and optional dark reverb send bus.
   * Immediately kicks off non-blocking batched background preloading of `SFX_MANIFEST`.
   */
  public attachContext(
    ctx: AudioContext,
    destination: AudioNode,
    reverbSendNode?: AudioNode
  ): void {
    const nextReverb = reverbSendNode ?? null;
    if (
      !this.disposed &&
      this.ctx === ctx &&
      this.destination === destination &&
      this.reverbSendNode === nextReverb
    ) {
      return;
    }

    const contextChanged = this.ctx !== null && this.ctx !== ctx;
    if (contextChanged || this.disposed) {
      this.bufferCache.abortPreload();
      this.stopAllVoicesImmediately();
      this.bufferCache.clear();
    } else if (this.ctx === ctx) {
      // Destination or reverb bus changed on the same context: re-route active emitter voices on next tick
      this.emitterManager.stopAllImmediately();
    }

    this.disposed = false;
    this.ctx = ctx;
    this.destination = destination;
    this.reverbSendNode = nextReverb;

    // Synchronize any previously recorded listener pose immediately
    applyListenerPoseToContext(
      ctx,
      this.listenerPos,
      this.listenerForward,
      this.listenerUp,
      true
    );

    // Begin async batched preloading of SFX_MANIFEST
    this.bufferCache.startManifestPreload(ctx, this.emitterManager.getRegisteredSfxIds());
  }

  /**
   * Returns true if the decoded AudioBuffer for `sfxId` is loaded and ready to play.
   */
  public hasBuffer(sfxId: string): boolean {
    return this.bufferCache.hasBuffer(sfxId);
  }

  /**
   * Returns the total number of decoded WAV buffers currently cached in memory.
   */
  public getLoadedCount(): number {
    return this.bufferCache.getLoadedCount();
  }

  /**
   * Returns true when attached to a live AudioContext and at least one WAV buffer has loaded.
   */
  public isReady(): boolean {
    return (
      !this.disposed &&
      this.ctx !== null &&
      this.destination !== null &&
      this.ctx.state !== 'closed' &&
      this.bufferCache.getLoadedCount() > 0
    );
  }

  /**
   * Returns true once the background manifest preload sweep has completed.
   */
  public isPreloadComplete(): boolean {
    return this.bufferCache.isPreloadComplete();
  }

  /**
   * Updates the 3D AudioListener pose smoothly in world space.
   * Supports both modern AudioParam properties and legacy setPosition/setOrientation fallbacks.
   */
  public updateListener(pos: Vec3Like, forward: Vec3Like, up: Vec3Like): void {
    const px = finiteOr(pos.x, this.listenerPos.x);
    const py = finiteOr(pos.y, this.listenerPos.y);
    const pz = finiteOr(pos.z, this.listenerPos.z);

    const { forward: normForward, up: normUp } = orthogonalizeListenerAxes(forward, up);

    const dx = px - this.listenerPos.x;
    const dy = py - this.listenerPos.y;
    const dz = pz - this.listenerPos.z;
    const movedDistSq = dx * dx + dy * dy + dz * dz;
    const immediate = !this.hasListenerUpdate || movedDistSq > LISTENER_TELEPORT_DIST_SQ;

    this.listenerPos.x = px;
    this.listenerPos.y = py;
    this.listenerPos.z = pz;
    this.listenerForward.x = normForward.x;
    this.listenerForward.y = normForward.y;
    this.listenerForward.z = normForward.z;
    this.listenerUp.x = normUp.x;
    this.listenerUp.y = normUp.y;
    this.listenerUp.z = normUp.z;
    this.hasListenerUpdate = true;

    if (this.ctx && !this.disposed && this.ctx.state !== 'closed') {
      applyListenerPoseToContext(
        this.ctx,
        this.listenerPos,
        this.listenerForward,
        this.listenerUp,
        immediate
      );
    }
  }

  /**
   * Returns a defensive snapshot of the current 3D listener position and orientation.
   */
  public getListenerState(): ListenerState {
    return {
      position: { ...this.listenerPos },
      forward: { ...this.listenerForward },
      up: { ...this.listenerUp },
    };
  }

  /**
   * Plays a decoded `.wav` buffer directly without 3D spatialization (UI, player buffs, fanfares).
   * Returns `true` if the buffer was played, or `false` if unavailable so callers can fall back to synth.
   */
  public playNonSpatial(sfxId: string, opts?: NonSpatialPlayOptions): boolean {
    const ctx = this.getRunningContext();
    if (!ctx || !this.destination) return false;

    const buffer = this.bufferCache.getBuffer(sfxId);
    if (!buffer) return false;

    const volume = clampFinite(opts?.volume, DEFAULT_SPATIAL_VOLUME, 0, 4);
    if (volume <= 0.0005) return true;

    const pitch = clampFinite(opts?.pitch, DEFAULT_PITCH, 0.25, 4.0);
    const pitchJitter = clampFinite(opts?.pitchJitter, DEFAULT_PITCH_JITTER, 0, 0.5);
    const playbackRate = clamp(
      pitch * (1 + (Math.random() * 2 - 1) * pitchJitter),
      0.25,
      4.0
    );
    const reverbSend = clampFinite(opts?.reverbSend, 0, 0, 1);

    this.enforceOneShotVoiceLimit();

    try {
      const now = ctx.currentTime;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.setValueAtTime(playbackRate, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume, now);

      source.connect(gain);
      gain.connect(this.destination);

      let reverbGain: GainNode | null = null;
      if (reverbSend > 0.001 && this.reverbSendNode) {
        reverbGain = ctx.createGain();
        reverbGain.gain.setValueAtTime(reverbSend, now);
        gain.connect(reverbGain);
        reverbGain.connect(this.reverbSendNode);
      }

      const voice: ActiveOneShot = {
        source,
        gain,
        panner: null,
        reverbGain,
        cleaned: false,
        cleanup: () => {
          if (voice.cleaned) return;
          voice.cleaned = true;
          source.onended = null;
          safeDisconnectNode(source);
          safeDisconnectNode(gain);
          safeDisconnectNode(reverbGain);
          this.activeOneShots.delete(voice);
        },
      };

      this.activeOneShots.add(voice);
      source.onended = voice.cleanup;
      source.start(now);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Plays a decoded `.wav` buffer in true 3D HRTF world space at `worldPos`.
   * Culls distant sounds beyond `maxDistance * 1.15` to avoid wasting voices.
   * Returns `true` if handled (played or intentionally distance-culled), or `false` if buffer/context is unavailable.
   */
  public playSpatial(sfxId: string, worldPos: Vec3Like, opts?: SpatialPlayOptions): boolean {
    const ctx = this.getRunningContext();
    if (!ctx || !this.destination) return false;

    const buffer = this.bufferCache.getBuffer(sfxId);
    if (!buffer) return false;

    const px = finiteOr(worldPos.x, 0);
    const py = finiteOr(worldPos.y, 0);
    const pz = finiteOr(worldPos.z, 0);

    const volume = clampFinite(opts?.volume, DEFAULT_SPATIAL_VOLUME, 0, 4);
    const pitch = clampFinite(opts?.pitch, DEFAULT_PITCH, 0.25, 4.0);
    const pitchJitter = clampFinite(opts?.pitchJitter, DEFAULT_PITCH_JITTER, 0, 0.5);
    const refDistance = clampFinite(opts?.refDistance, DEFAULT_REF_DISTANCE, 0.05, 250);
    const maxDistance = Math.max(
      refDistance + 0.1,
      clampFinite(opts?.maxDistance, DEFAULT_MAX_DISTANCE, 0.5, 500)
    );
    const rolloffFactor = clampFinite(opts?.rolloffFactor, DEFAULT_ROLLOFF_FACTOR, 0, 10);
    const reverbSend = clampFinite(
      opts?.reverbSend,
      this.reverbSendNode ? DEFAULT_SPATIAL_REVERB_SEND : 0,
      0,
      1
    );

    const dx = px - this.listenerPos.x;
    const dy = py - this.listenerPos.y;
    const dz = pz - this.listenerPos.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

    // Distance cull beyond maxDistance * 1.15 so distant world events never waste voices
    const cullDistance = maxDistance * CULL_DISTANCE_MULT;
    if (dist > cullDistance) {
      return true;
    }

    // Soft edge taper between 0.92 * maxDistance and 1.15 * maxDistance to avoid abrupt boundary cutoff
    const taperStart = maxDistance * 0.92;
    const edgeFade =
      dist <= taperStart
        ? 1.0
        : smoothstep01((cullDistance - dist) / Math.max(0.001, cullDistance - taperStart));

    const effectiveVolume = volume * edgeFade;
    if (effectiveVolume <= 0.0005) {
      return true;
    }

    const playbackRate = clamp(
      pitch * (1 + (Math.random() * 2 - 1) * pitchJitter),
      0.25,
      4.0
    );

    this.enforceOneShotVoiceLimit();

    try {
      const now = ctx.currentTime;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.setValueAtTime(playbackRate, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(effectiveVolume, now);

      const pos = { x: px, y: py, z: pz };
      const panner = configureHrtfPanner(ctx, pos, refDistance, maxDistance, rolloffFactor, now);

      source.connect(gain);
      gain.connect(panner);
      panner.connect(this.destination);

      let reverbGain: GainNode | null = null;
      if (reverbSend > 0.001 && this.reverbSendNode) {
        reverbGain = ctx.createGain();
        reverbGain.gain.setValueAtTime(reverbSend, now);
        panner.connect(reverbGain);
        reverbGain.connect(this.reverbSendNode);
      }

      const voice: ActiveOneShot = {
        source,
        gain,
        panner,
        reverbGain,
        cleaned: false,
        cleanup: () => {
          if (voice.cleaned) return;
          voice.cleaned = true;
          source.onended = null;
          safeDisconnectNode(source);
          safeDisconnectNode(gain);
          safeDisconnectNode(panner);
          safeDisconnectNode(reverbGain);
          this.activeOneShots.delete(voice);
        },
      };

      this.activeOneShots.add(voice);
      source.onended = voice.cleanup;
      source.start(now);

      this.spatialPlayCount++;
      this.lastSpatialEvent = {
        sfxId,
        position: pos,
        distance: dist,
        volume: effectiveVolume,
        pitch: playbackRate,
        timestamp: now,
      };

      return true;
    } catch {
      return false;
    }
  }

  public registerEmitter(emitter: WorldSoundEmitter): void {
    this.emitterManager.registerEmitter(emitter);
  }

  public unregisterEmitter(id: string): void {
    this.emitterManager.unregisterEmitter(id);
  }

  public setEmitterActive(id: string, active: boolean): void {
    this.emitterManager.setEmitterActive(id, active);
  }

  public updateEmitterPosition(id: string, position: Vec3Like): void {
    this.emitterManager.updateEmitterPosition(id, position);
  }

  public clearEmitters(): void {
    this.emitterManager.clearEmitters();
  }

  public updateEmitters(listenerPos: Vec3Like, dt: number): void {
    this.emitterManager.updateEmitters(listenerPos, dt);
  }

  /**
   * Returns diagnostic metrics for HUD overlays and automated spatial audio verification.
   */
  public getDebugStats(): SpatialDebugStats {
    return {
      loadedBuffers: this.bufferCache.getLoadedCount(),
      totalManifest: SFX_MANIFEST.length,
      activeEmitters: this.emitterManager.getActiveCount(),
      registeredEmitters: this.emitterManager.getRegisteredCount(),
      spatialPlays: this.spatialPlayCount,
      listenerPos: {
        x: this.listenerPos.x,
        y: this.listenerPos.y,
        z: this.listenerPos.z,
      },
      lastSpatialEvent: this.lastSpatialEvent
        ? {
            ...this.lastSpatialEvent,
            position: { ...this.lastSpatialEvent.position },
          }
        : null,
    };
  }

  /**
   * Manually triggers loading a single `.wav` buffer by ID if not already cached.
   */
  public loadBuffer(sfxId: string): Promise<boolean> {
    return this.bufferCache.loadBuffer(sfxId);
  }

  /**
   * Cleanly stops all active voices, aborts pending fetches, and releases all audio references.
   * Does not close the externally owned AudioContext.
   */
  public dispose(): void {
    this.disposed = true;
    this.bufferCache.abortPreload();
    this.stopAllVoicesImmediately();
    this.emitterManager.resetData();
    this.bufferCache.clear();
    this.ctx = null;
    this.destination = null;
    this.reverbSendNode = null;
  }

  private getRunningContext(): AudioContext | null {
    const ctx = this.ctx;
    if (!ctx || this.disposed || ctx.state === 'closed') return null;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Browser requires a user gesture to unlock AudioContext
      });
      return null;
    }
    if (ctx.state !== 'running') return null;
    return ctx;
  }

  private enforceOneShotVoiceLimit(): void {
    while (this.activeOneShots.size >= this.maxConcurrentOneShots) {
      const oldest = this.activeOneShots.values().next().value;
      if (!oldest) break;
      safeStopNode(oldest.source);
      oldest.cleanup();
    }
  }

  private stopAllVoicesImmediately(): void {
    for (const voice of this.activeOneShots) {
      safeStopNode(voice.source);
      voice.cleanup();
    }
    this.activeOneShots.clear();
    this.emitterManager.stopAllImmediately();
  }
}
