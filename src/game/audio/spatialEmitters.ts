import {
  DEFAULT_EMITTER_REVERB_SEND,
  DEFAULT_MAX_ACTIVE_EMITTERS,
  DEFAULT_REF_DISTANCE,
  DEFAULT_ROLLOFF_FACTOR,
  EMITTER_FADE_IN_TAU,
  EMITTER_FADE_OUT_TAU,
  EMITTER_POS_SMOOTH_TAU,
  EMITTER_RELEASE_DURATION,
  MAX_RELEASING_VOICES,
  clamp,
  clampFinite,
  configureHrtfPanner,
  finiteOr,
  hashString01,
  safeDisconnectNode,
  safeStopNode,
  setPannerPosition,
  setParamSmooth,
  smoothstep01,
  type ActiveEmitterVoice,
  type EmitterCandidate,
  type ReleasingEmitterVoice,
  type SpatialEmitterHost,
  type Vec3Like,
  type WorldSoundEmitter,
} from './spatialTypes';

/**
 * Pooled 3D HRTF world loop emitter manager for shrines, elder seals,
 * marsh waters, and forest winds with smooth click-free fade in/out.
 */
export class SpatialEmitterManager {
  private readonly maxActiveEmitters: number;
  private readonly host: SpatialEmitterHost;

  private readonly emitters = new Map<string, WorldSoundEmitter>();
  private readonly activeVoices = new Map<string, ActiveEmitterVoice>();
  private readonly releasingVoices = new Set<ReleasingEmitterVoice>();
  private readonly candidateScratch: EmitterCandidate[] = [];
  private readonly selectedIdScratch = new Set<string>();

  constructor(maxActiveEmitters: number | undefined, host: SpatialEmitterHost) {
    this.maxActiveEmitters = Math.max(
      1,
      Math.floor(finiteOr(maxActiveEmitters, DEFAULT_MAX_ACTIVE_EMITTERS))
    );
    this.host = host;
  }

  public getActiveCount(): number {
    return this.activeVoices.size;
  }

  public getRegisteredCount(): number {
    return this.emitters.size;
  }

  public *getRegisteredSfxIds(): Iterable<string> {
    for (const emitter of this.emitters.values()) {
      yield emitter.sfxId;
    }
  }

  /**
   * Registers (or updates) a managed 3D world loop emitter (shrine flame, elder seal hum, marsh water, etc.).
   */
  public registerEmitter(emitter: WorldSoundEmitter): void {
    const refDistance = clampFinite(emitter.refDistance, DEFAULT_REF_DISTANCE, 0.05, 250);
    const maxDistance = Math.max(
      refDistance + 0.1,
      clampFinite(emitter.maxDistance, 45, 0.5, 500)
    );

    const normalized: WorldSoundEmitter = {
      id: emitter.id,
      sfxId: emitter.sfxId,
      position: {
        x: finiteOr(emitter.position.x, 0),
        y: finiteOr(emitter.position.y, 0),
        z: finiteOr(emitter.position.z, 0),
      },
      active: Boolean(emitter.active),
      volume: clampFinite(emitter.volume, 0.5, 0, 4),
      refDistance,
      maxDistance,
      rolloffFactor:
        emitter.rolloffFactor !== undefined
          ? clampFinite(emitter.rolloffFactor, DEFAULT_ROLLOFF_FACTOR, 0, 10)
          : undefined,
      reverbSend:
        emitter.reverbSend !== undefined
          ? clampFinite(emitter.reverbSend, DEFAULT_EMITTER_REVERB_SEND, 0, 1)
          : undefined,
    };

    const existingVoice = this.activeVoices.get(emitter.id);
    if (existingVoice && (existingVoice.sfxId !== normalized.sfxId || !normalized.active)) {
      this.releaseEmitterVoice(emitter.id, existingVoice);
    }

    this.emitters.set(normalized.id, normalized);
  }

  /**
   * Unregisters a world sound emitter and smoothly fades out its active loop voice if playing.
   */
  public unregisterEmitter(id: string): void {
    this.emitters.delete(id);
    const voice = this.activeVoices.get(id);
    if (voice) {
      this.releaseEmitterVoice(id, voice);
    }
  }

  /**
   * Toggles whether a registered world emitter is active (e.g., kindling a shrine or breaking a seal).
   */
  public setEmitterActive(id: string, active: boolean): void {
    const emitter = this.emitters.get(id);
    if (!emitter) return;
    emitter.active = Boolean(active);

    if (!emitter.active) {
      const voice = this.activeVoices.get(id);
      if (voice) {
        this.releaseEmitterVoice(id, voice);
      }
    }
  }

  /**
   * Updates the world position of an existing registered emitter.
   */
  public updateEmitterPosition(id: string, position: Vec3Like): void {
    const emitter = this.emitters.get(id);
    if (!emitter) return;
    emitter.position.x = finiteOr(position.x, emitter.position.x);
    emitter.position.y = finiteOr(position.y, emitter.position.y);
    emitter.position.z = finiteOr(position.z, emitter.position.z);
  }

  /**
   * Removes all registered world emitters and smoothly releases their active voices.
   */
  public clearEmitters(): void {
    this.emitters.clear();
    for (const [id, voice] of this.activeVoices) {
      this.releaseEmitterVoice(id, voice);
    }
  }

  /**
   * Updates the 8-slot pooled HRTF world loop emitters based on listener proximity.
   * Smoothly fades voices in/out with zero pops as the player explores the world.
   */
  public updateEmitters(listenerPos: Vec3Like, dt: number): void {
    // Sanitize dt for safety (Web Audio AudioParam scheduling drives sample-accurate smoothing)
    void clampFinite(dt, 1 / 60, 0, 0.25);

    const ctx = this.host.getContext();
    const destination = this.host.getDestination();
    if (!ctx || !destination || this.host.isDisposed()) return;

    if (ctx.state === 'closed') {
      this.stopAllImmediately();
      return;
    }

    const now = ctx.currentTime;
    this.reapReleasedVoices(now);

    if (ctx.state !== 'running') {
      return;
    }

    const fallbackPos = this.host.getFallbackListenerPos();
    const lx = finiteOr(listenerPos.x, fallbackPos.x);
    const ly = finiteOr(listenerPos.y, fallbackPos.y);
    const lz = finiteOr(listenerPos.z, fallbackPos.z);

    // Gather all active, loaded emitters within their maxDistance
    const candidates = this.candidateScratch;
    candidates.length = 0;

    for (const emitter of this.emitters.values()) {
      if (!emitter.active || emitter.volume <= 0.0005) continue;
      if (!this.host.getBuffer(emitter.sfxId)) continue;

      const maxDist = Math.max(0.5, finiteOr(emitter.maxDistance, 45));
      const dx = emitter.position.x - lx;
      const dy = emitter.position.y - ly;
      const dz = emitter.position.z - lz;
      const distSq = dx * dx + dy * dy + dz * dz;

      if (distSq <= maxDist * maxDist) {
        candidates.push({
          emitter,
          distSq,
          dist: Math.sqrt(distSq),
          maxDist,
        });
      }
    }

    // Pick up to maxActiveEmitters (default 8) closest in-range emitters
    if (candidates.length > 1) {
      candidates.sort((a, b) => a.distSq - b.distSq);
    }

    const selectedCount = Math.min(candidates.length, this.maxActiveEmitters);
    const selectedIds = this.selectedIdScratch;
    selectedIds.clear();
    for (let i = 0; i < selectedCount; i++) {
      selectedIds.add(candidates[i].emitter.id);
    }

    // Smoothly fade out & release any active voice no longer in the top-N closest set
    for (const [id, voice] of this.activeVoices) {
      if (!selectedIds.has(id)) {
        this.releaseEmitterVoice(id, voice);
      }
    }

    const reverbSendNode = this.host.getReverbSendNode();

    // Start new voices or smoothly update existing voices in the selected top-N set
    for (let i = 0; i < selectedCount; i++) {
      const candidate = candidates[i];
      const emitter = candidate.emitter;
      let voice = this.activeVoices.get(emitter.id);

      if (voice && voice.sfxId !== emitter.sfxId) {
        this.releaseEmitterVoice(emitter.id, voice);
        voice = undefined;
      }

      const rolloff = clampFinite(emitter.rolloffFactor, DEFAULT_ROLLOFF_FACTOR, 0, 10);
      const reverbSend = clampFinite(
        emitter.reverbSend,
        reverbSendNode ? DEFAULT_EMITTER_REVERB_SEND : 0,
        0,
        1
      );

      if (!voice) {
        voice = this.startEmitterVoice(ctx, destination, reverbSendNode, emitter, rolloff, reverbSend, now);
        if (!voice) continue;
        this.activeVoices.set(emitter.id, voice);
      } else {
        // Update panner spatial position smoothly if the emitter moved
        if (
          Math.abs(voice.lastX - emitter.position.x) > 1e-4 ||
          Math.abs(voice.lastY - emitter.position.y) > 1e-4 ||
          Math.abs(voice.lastZ - emitter.position.z) > 1e-4
        ) {
          setPannerPosition(
            voice.panner,
            emitter.position.x,
            emitter.position.y,
            emitter.position.z,
            now,
            EMITTER_POS_SMOOTH_TAU
          );
          voice.lastX = emitter.position.x;
          voice.lastY = emitter.position.y;
          voice.lastZ = emitter.position.z;
        }

        const safeRef = Math.max(0.05, emitter.refDistance);
        const safeMax = Math.max(safeRef + 0.1, candidate.maxDist);
        if (Math.abs(voice.lastRefDist - safeRef) > 1e-4) {
          voice.panner.refDistance = safeRef;
          voice.lastRefDist = safeRef;
        }
        if (Math.abs(voice.lastMaxDist - safeMax) > 1e-4) {
          voice.panner.maxDistance = safeMax;
          voice.lastMaxDist = safeMax;
        }
        if (Math.abs(voice.lastRolloff - rolloff) > 1e-4) {
          voice.panner.rolloffFactor = rolloff;
          voice.lastRolloff = rolloff;
        }
        if (voice.reverbGain && Math.abs(voice.lastReverbSend - reverbSend) > 1e-4) {
          setParamSmooth(voice.reverbGain.gain, reverbSend, now, EMITTER_FADE_IN_TAU);
          voice.lastReverbSend = reverbSend;
        }
      }

      // Smooth boundary taper over the outer 20% of maxDistance so entering/leaving range never pops
      const distRatio = candidate.dist / candidate.maxDist;
      const edgeFade = distRatio <= 0.8 ? 1.0 : smoothstep01((1.0 - distRatio) / 0.2);
      const targetGain = clamp(emitter.volume * edgeFade, 0, 4);

      setParamSmooth(voice.gain.gain, targetGain, now, EMITTER_FADE_IN_TAU);
    }
  }

  public stopAllImmediately(): void {
    for (const voice of this.activeVoices.values()) {
      voice.source.onended = null;
      safeStopNode(voice.source);
      safeDisconnectNode(voice.source);
      safeDisconnectNode(voice.gain);
      safeDisconnectNode(voice.panner);
      safeDisconnectNode(voice.reverbGain);
    }
    this.activeVoices.clear();

    for (const voice of this.releasingVoices) {
      safeStopNode(voice.source);
      voice.cleanup();
    }
    this.releasingVoices.clear();
  }

  public resetData(): void {
    this.emitters.clear();
    this.candidateScratch.length = 0;
    this.selectedIdScratch.clear();
  }

  private startEmitterVoice(
    ctx: AudioContext,
    destination: AudioNode,
    reverbSendNode: AudioNode | null,
    emitter: WorldSoundEmitter,
    rolloff: number,
    reverbSend: number,
    now: number
  ): ActiveEmitterVoice | undefined {
    const buffer = this.host.getBuffer(emitter.sfxId);
    if (!buffer) return undefined;

    try {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      // Subtle deterministic pitch detune (+/- 2.5%) prevents chorus/phasing across identical nearby loops
      const detuneFactor = 0.975 + hashString01(emitter.id) * 0.05;
      source.playbackRate.setValueAtTime(detuneFactor, now);

      const gain = ctx.createGain();
      // Start strictly at 0 to guarantee zero click/pop on activation
      gain.gain.setValueAtTime(0, now);

      const safeRef = Math.max(0.05, emitter.refDistance);
      const safeMax = Math.max(safeRef + 0.1, emitter.maxDistance);
      const panner = configureHrtfPanner(ctx, emitter.position, safeRef, safeMax, rolloff, now);

      source.connect(gain);
      gain.connect(panner);
      panner.connect(destination);

      let reverbGain: GainNode | null = null;
      if (reverbSendNode) {
        reverbGain = ctx.createGain();
        reverbGain.gain.setValueAtTime(reverbSend, now);
        panner.connect(reverbGain);
        reverbGain.connect(reverbSendNode);
      }

      // Randomize loop phase offset safely away from buffer end (Safari loop edge guard)
      const startOffset =
        buffer.duration > 0.15 ? Math.random() * Math.max(0, buffer.duration - 0.05) : 0;
      source.start(now, startOffset);

      return {
        id: emitter.id,
        sfxId: emitter.sfxId,
        source,
        gain,
        panner,
        reverbGain,
        lastX: emitter.position.x,
        lastY: emitter.position.y,
        lastZ: emitter.position.z,
        lastRefDist: safeRef,
        lastMaxDist: safeMax,
        lastRolloff: rolloff,
        lastReverbSend: reverbSend,
      };
    } catch {
      return undefined;
    }
  }

  private releaseEmitterVoice(id: string, voice: ActiveEmitterVoice): void {
    this.activeVoices.delete(id);

    const ctx = this.host.getContext();
    if (!ctx || this.host.isDisposed() || ctx.state !== 'running') {
      safeStopNode(voice.source);
      safeDisconnectNode(voice.source);
      safeDisconnectNode(voice.gain);
      safeDisconnectNode(voice.panner);
      safeDisconnectNode(voice.reverbGain);
      return;
    }

    // Cap lingering fade-out tails during extreme teleporting
    while (this.releasingVoices.size >= MAX_RELEASING_VOICES) {
      const oldest = this.releasingVoices.values().next().value;
      if (!oldest) break;
      safeStopNode(oldest.source);
      oldest.cleanup();
    }

    const now = ctx.currentTime;
    const releaseAt = now + EMITTER_RELEASE_DURATION;

    // Exponentially ramp to 0 without cancelling prior curve -> guaranteed click-free fade-out
    setParamSmooth(voice.gain.gain, 0, now, EMITTER_FADE_OUT_TAU);

    const releasing: ReleasingEmitterVoice = {
      source: voice.source,
      gain: voice.gain,
      panner: voice.panner,
      reverbGain: voice.reverbGain,
      releaseAt,
      cleaned: false,
      cleanup: () => {
        if (releasing.cleaned) return;
        releasing.cleaned = true;
        voice.source.onended = null;
        safeDisconnectNode(voice.source);
        safeDisconnectNode(voice.gain);
        safeDisconnectNode(voice.panner);
        safeDisconnectNode(voice.reverbGain);
        this.releasingVoices.delete(releasing);
      },
    };

    this.releasingVoices.add(releasing);
    voice.source.onended = releasing.cleanup;
    try {
      voice.source.stop(releaseAt);
    } catch {
      safeStopNode(voice.source);
      releasing.cleanup();
    }
  }

  private reapReleasedVoices(now: number): void {
    for (const voice of this.releasingVoices) {
      if (now >= voice.releaseAt + 0.05) {
        safeStopNode(voice.source);
        voice.cleanup();
      }
    }
  }
}
