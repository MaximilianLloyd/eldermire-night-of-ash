import type { BiomeId, EnemyArchetypeId, ItemRarity, SurfaceType, WeaponClass } from '../../types';
import {
  SpatialAudioEngine,
  type NonSpatialPlayOptions,
  type SpatialDebugStats,
  type SpatialPlayOptions,
  type Vec3Like,
  type WorldSoundEmitter,
} from '../../spatialAudio';
import { AmbientSoundBed } from './ambientSystem';
import {
  dispatchBlock,
  dispatchBossPhase2,
  dispatchBossRoar,
  dispatchDodge,
  dispatchDodgeGraze,
  dispatchEnemyDeath,
  dispatchEnemyFootstep,
  dispatchEnemyGrowl,
  dispatchEnemySwing,
  dispatchEnemyTelegraph,
  dispatchFootstep,
  dispatchHit,
  dispatchParry,
  dispatchPlayerHit,
  dispatchRiposteBoom,
  dispatchSpellCast,
  dispatchWeaponSwing,
  type AudioDispatchHost,
} from './combatHooks';
import {
  bindSourceCleanup,
  bindSourceGroupCleanup,
  buildMasterAndReverbBus,
  buildNoiseAndCurves,
  startNoiseBuffer,
} from './noiseAndReverb';
import {
  EXPANSION_SFX_IDS,
  MASTER_FILTER_ACTIVE_HZ,
  MASTER_FILTER_DUCKED_HZ,
  MENU_DUCK_GAIN,
  clamp,
  type AudioBusGraph,
  type NoiseAndCurveBank,
  type SmashKind,
  type SpellSfxId,
  type SynthRuntime,
} from './types';
import {
  dispatchChestOpen,
  dispatchConsumable,
  dispatchDeath,
  dispatchForgeAnvil,
  dispatchLevelUp,
  dispatchNpcWhisper,
  dispatchPickup,
  dispatchSealBreak,
  dispatchShrineKindle,
  dispatchSmash,
  dispatchThunder,
  dispatchUiClick,
  dispatchUiEquip,
  dispatchUiOpen,
  dispatchWeaponSwap,
} from './worldHooks';

/**
 * Pure Web Audio API + 3D HRTF Spatial sound & dark-ambient synthesizer
 * for ELDERMIRE: NIGHT OF ASH.
 */
export class SoundEngine {
  public readonly spatial = new SpatialAudioEngine();
  private ctx: AudioContext | null = null;
  private initialized = false;
  private masterVolume = 0.65;
  private menuDucked = false;
  private footstepVariant = 0;
  private expansionWarmupStarted = false;

  private buses: AudioBusGraph | null = null;
  private buffers: NoiseAndCurveBank = {
    whiteNoiseBuffer: null,
    pinkNoiseBuffer: null,
    brownNoiseBuffer: null,
    softClipCurve: null,
    gritClipCurve: null,
  };
  private readonly ambient = new AmbientSoundBed();

  private readonly runtime: SynthRuntime = {
    readyCtx: () => this.readyCtx(),
    getBuffers: () => this.buffers,
    routeToBus: (node, dryLevel, reverbLevel) => this.routeToBus(node, dryLevel, reverbLevel),
    routePanned: (ctx, node, pan, dryLevel, reverbLevel) =>
      this.routePanned(ctx, node, pan, dryLevel, reverbLevel),
    routeSpatialOrBus: (ctx, node, pos, dryLevel, reverbLevel, refDist, maxDist) =>
      this.routeSpatialOrBus(ctx, node, pos, dryLevel, reverbLevel, refDist, maxDist),
    startNoise: (ctx, buffer, startTime, duration) =>
      startNoiseBuffer(ctx, buffer, startTime, duration),
    bindCleanup: (source, nodes) => bindSourceCleanup(source, nodes),
    bindGroupCleanup: (sources, sharedNodes) => bindSourceGroupCleanup(sources, sharedNodes),
  };

  private readonly host: AudioDispatchHost = {
    spatial: this.spatial,
    runtime: this.runtime,
    isMenuDucked: () => this.menuDucked,
    playSfx: (sfxId, pos, opts) => this.playSfx(sfxId, pos, opts),
    playExpansionSfx: (sfxId, pos, opts) => this.playExpansionSfx(sfxId, pos, opts),
  };

  public init(): void {
    if (typeof window === 'undefined') return;
    try {
      if (!this.ctx) {
        const AudioCtxCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtxCtor) return;
        this.ctx = new AudioCtxCtor();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {
          // Will unlock on next user gesture
        });
      }
      if (this.initialized) return;
      this.initialized = true;

      this.buses = buildMasterAndReverbBus(this.ctx, this.masterVolume, this.menuDucked);
      this.spatial.attachContext(this.ctx, this.buses.worldDuckBus, this.buses.worldReverbDuckBus);
      this.buffers = buildNoiseAndCurves(this.ctx);
      this.ambient.start(this.ctx, this.buses, this.buffers);
    } catch {
      // Fail gracefully if Web Audio is blocked or unsupported
    }
  }

  public getAudioContext(): AudioContext | null {
    return this.ctx;
  }

  public getMasterGain(): GainNode | null {
    return this.buses?.masterGain ?? null;
  }

  public setMasterVolume(vol: number): void {
    this.masterVolume = clamp(Number.isFinite(vol) ? vol : 0.65, 0, 1);
    if (this.ctx && this.buses && this.ctx.state !== 'closed') {
      const now = this.ctx.currentTime;
      this.buses.masterGain.gain.cancelScheduledValues(now);
      this.buses.masterGain.gain.setTargetAtTime(this.masterVolume * 0.85, now, 0.04);
    }
  }

  /**
   * Smoothly sweeps master lowpass filter (1400 Hz ducked / 13500 Hz active)
   * and ducks ambient + world-emitter buses by ~8 dB when UI modals open.
   */
  public setMenuDucked(ducked: boolean): void {
    const next = Boolean(ducked);
    this.menuDucked = next;
    if (!this.ctx || !this.buses || this.ctx.state === 'closed') return;

    const now = this.ctx.currentTime;
    const targetFreq = next ? MASTER_FILTER_DUCKED_HZ : MASTER_FILTER_ACTIVE_HZ;
    const targetDuck = next ? MENU_DUCK_GAIN : 1.0;

    this.buses.masterFilter.frequency.cancelScheduledValues(now);
    this.buses.masterFilter.frequency.setTargetAtTime(targetFreq, now, 0.08);

    const duckParams = [
      this.buses.ambientDuckBus.gain,
      this.buses.ambientReverbDuckBus.gain,
      this.buses.worldDuckBus.gain,
      this.buses.worldReverbDuckBus.gain,
    ];
    for (let i = 0; i < duckParams.length; i++) {
      duckParams[i].cancelScheduledValues(now);
      duckParams[i].setTargetAtTime(targetDuck, now, 0.09);
    }
  }

  public isMenuDucked(): boolean {
    return this.menuDucked;
  }

  public updateAmbient(biome: BiomeId, inBossFight: boolean, dt: number): void {
    if (!this.expansionWarmupStarted && this.initialized && this.spatial.isPreloadComplete()) {
      this.startExpansionWarmup();
    }
    this.ambient.update(biome, inBossFight, dt, this.isRunning(), this.spatial, this.runtime);
  }

  // Spatial pass-through
  public updateListener(pos: Vec3Like, forward: Vec3Like, up: Vec3Like): void {
    this.spatial.updateListener(pos, forward, up);
  }
  public registerWorldEmitter(emitter: WorldSoundEmitter): void {
    this.spatial.registerEmitter(emitter);
  }
  public setWorldEmitterActive(id: string, active: boolean): void {
    this.spatial.setEmitterActive(id, active);
  }
  public updateWorldEmitters(listenerPos: Vec3Like, dt: number): void {
    this.spatial.updateEmitters(listenerPos, dt);
  }
  public playSpatialSfx(sfxId: string, worldPos: Vec3Like, opts?: SpatialPlayOptions): boolean {
    return this.spatial.playSpatial(sfxId, worldPos, opts);
  }
  public playNonSpatialSfx(sfxId: string, opts?: NonSpatialPlayOptions): boolean {
    return this.spatial.playNonSpatial(sfxId, opts);
  }
  public getSpatialDebugStats(): SpatialDebugStats {
    return this.spatial.getDebugStats();
  }

  // Locomotion & combat SFX
  public playRollStart(inWater = false, pos?: Vec3Like): void {
    const id = inWater ? 'water_wade' : 'roll_start';
    if (!this.playSfx(id, pos, { volume: 0.72, pitchJitter: 0.07, refDistance: 5, maxDistance: 30, reverbSend: 0.14 })) {
      this.playDodge();
    }
  }
  public playRollLand(inWater = false, pos?: Vec3Like): void {
    const id = inWater ? 'water_wade' : 'roll_land';
    if (!this.playSfx(id, pos, { volume: 0.78, pitchJitter: 0.08, refDistance: 5, maxDistance: 30, reverbSend: 0.16 })) {
      this.playFootstep(inWater ? 'water' : 'dirt', true);
    }
  }
  public playJumpHop(pos?: Vec3Like): void {
    if (!this.playSfx('jump_hop', pos, { volume: 0.65, pitchJitter: 0.08, refDistance: 5, maxDistance: 28, reverbSend: 0.12 })) {
      this.playDodge();
    }
  }
  public playLandHeavy(inWater = false, pos?: Vec3Like): void {
    const id = inWater ? 'water_wade' : 'land_heavy';
    if (!this.playSfx(id, pos, { volume: 0.82, pitchJitter: 0.08, refDistance: 6, maxDistance: 35, reverbSend: 0.18 })) {
      this.playFootstep(inWater ? 'water' : 'stone', true);
    }
  }
  public playGuardBreak(pos?: Vec3Like): void {
    if (!this.playSfx('guard_break', pos, { volume: 0.9, pitchJitter: 0.05, refDistance: 6, maxDistance: 40, reverbSend: 0.28 })) {
      this.playBlock();
    }
  }
  public playPoiseBreak(pos?: Vec3Like): void {
    if (!this.playSfx('poise_break', pos, { volume: 0.92, pitchJitter: 0.05, refDistance: 8, maxDistance: 48, reverbSend: 0.3 })) {
      this.playHit(true, true);
    }
  }
  public playFootstep(surface: SurfaceType, sprinting: boolean, pos?: Vec3Like): void {
    this.footstepVariant = (this.footstepVariant + 1) % 2;
    dispatchFootstep(this.host, surface, sprinting, this.footstepVariant, pos);
  }
  public playWeaponSwing(weaponClass: WeaponClass, heavy = false, pos?: Vec3Like): void {
    dispatchWeaponSwing(this.host, weaponClass, heavy, pos);
  }
  public playSwing(weaponClass: WeaponClass, heavy = false, pos?: Vec3Like): void {
    dispatchWeaponSwing(this.host, weaponClass, heavy, pos);
  }
  public playHit(heavy: boolean, isCrit: boolean, isUndead = false, pos?: Vec3Like): void {
    dispatchHit(this.host, heavy, isCrit, isUndead, pos);
  }
  public playPlayerHit(pos?: Vec3Like): void {
    dispatchPlayerHit(this.host, pos);
  }
  public playParry(pos?: Vec3Like): void {
    dispatchParry(this.host, pos);
  }
  public playBlock(pos?: Vec3Like): void {
    dispatchBlock(this.host, pos);
  }
  public playDodge(pos?: Vec3Like): void {
    dispatchDodge(this.host, pos);
  }
  public playDodgeGraze(pos?: Vec3Like): void {
    dispatchDodgeGraze(this.host, pos);
  }
  public playRiposteBoom(pos?: Vec3Like): void {
    dispatchRiposteBoom(this.host, pos);
  }

  // Enemy, boss & magic SFX
  public playEnemyTelegraph(pos?: Vec3Like, unblockable = false, isBoss = false): void {
    dispatchEnemyTelegraph(this.host, pos, unblockable, isBoss);
  }
  public playEnemySwing(pos?: Vec3Like, isBoss = false, heavy = false): void {
    dispatchEnemySwing(this.host, pos, isBoss, heavy);
  }
  public playEnemyFootstep(pos?: Vec3Like, isBoss = false): void {
    dispatchEnemyFootstep(this.host, pos, isBoss);
  }
  public playEnemyGrowl(isBoss = false, archetype?: EnemyArchetypeId, pos?: Vec3Like): void {
    dispatchEnemyGrowl(this.host, isBoss, archetype, pos);
  }
  public playEnemyDeath(isBoss = false, isUndead = false, pos?: Vec3Like): void {
    dispatchEnemyDeath(this.host, isBoss, isUndead, pos);
  }
  public playBossRoar(pos?: Vec3Like): void {
    dispatchBossRoar(this.host, pos);
  }
  public playBossPhase2(pos?: Vec3Like): void {
    dispatchBossPhase2(this.host, pos);
  }
  public playBossShockwave(pos?: Vec3Like): void {
    if (!this.playSfx('boss_shockwave', pos, { volume: 0.95, pitchJitter: 0.06, refDistance: 12, maxDistance: 80, reverbSend: 0.42 })) {
      this.playHit(true, true);
    }
  }
  public playProjectileCast(isVenom: boolean, pos?: Vec3Like): void {
    this.playSfx(isVenom ? 'projectile_venom' : 'projectile_soul', pos, {
      volume: 0.72,
      pitchJitter: 0.08,
      refDistance: 6,
      maxDistance: 48,
      reverbSend: 0.25,
    });
  }
  public playProjectileImpact(pos?: Vec3Like): void {
    if (!this.playSfx('projectile_impact', pos, { volume: 0.8, pitchJitter: 0.08, refDistance: 6, maxDistance: 45, reverbSend: 0.25 })) {
      this.playHit(false, false);
    }
  }
  public playSpellCast(spellId: SpellSfxId, pos?: Vec3Like): void {
    dispatchSpellCast(this.host, spellId, pos);
  }

  // World, loot, expansion & UI SFX
  public playSmash(kind: SmashKind, pos?: Vec3Like): void {
    dispatchSmash(this.host, kind, pos);
  }
  public playForgeAnvil(pos?: Vec3Like): void {
    dispatchForgeAnvil(this.host, pos);
  }
  public playNpcWhisper(pos?: Vec3Like): void {
    dispatchNpcWhisper(this.host, pos);
  }
  public playThunder(pos?: Vec3Like, variant = 1): void {
    dispatchThunder(this.host, pos, variant);
  }
  public playSoulAbsorb(pos?: Vec3Like): void {
    this.playSfx('soul_absorb', pos, { volume: 0.55, pitchJitter: 0.1, refDistance: 5, maxDistance: 30, reverbSend: 0.35 });
  }
  public playMonolithHum(pos?: Vec3Like): void {
    if (!this.playSfx('monolith_hum', pos, { volume: 0.78, pitchJitter: 0.04, refDistance: 6, maxDistance: 36, reverbSend: 0.48 })) {
      this.playUiClick();
    }
  }
  public playPickup(rarity: ItemRarity, pos?: Vec3Like): void {
    dispatchPickup(this.host, rarity, pos);
  }
  public playChestOpen(pos?: Vec3Like): void {
    dispatchChestOpen(this.host, pos);
  }
  public playShrineKindle(pos?: Vec3Like): void {
    dispatchShrineKindle(this.host, pos);
  }
  public playLevelUp(): void {
    dispatchLevelUp(this.host);
  }
  public playSealBreak(pos?: Vec3Like): void {
    dispatchSealBreak(this.host, pos);
  }
  public playWeaponSwap(): void {
    dispatchWeaponSwap(this.host);
  }
  public playUiEquip(): void {
    dispatchUiEquip(this.host);
  }
  public playUiOpen(): void {
    dispatchUiOpen(this.host);
  }
  public playUiClick(): void {
    dispatchUiClick(this.host);
  }
  public playVictory(): void {
    if (!this.spatial.playNonSpatial('victory_fanfare', { volume: 0.92, pitchJitter: 0, reverbSend: 0.45 })) {
      this.playLevelUp();
    }
  }
  public playConsumable(type: string): void {
    dispatchConsumable(this.host, type);
  }
  public playDeath(): void {
    dispatchDeath(this.host);
  }

  // Internal routing & helpers
  private isRunning(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }
  private readyCtx(): AudioContext | null {
    if (!this.ctx || this.ctx.state === 'closed') return null;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Wait for user interaction
      });
      return null;
    }
    return this.ctx;
  }
  private playSfx(sfxId: string, pos: Vec3Like | undefined, opts: SpatialPlayOptions): boolean {
    return pos
      ? this.spatial.playSpatial(sfxId, pos, opts)
      : this.spatial.playNonSpatial(sfxId, {
          volume: opts.volume,
          pitch: opts.pitch,
          pitchJitter: opts.pitchJitter,
          reverbSend: opts.reverbSend,
        });
  }
  private playExpansionSfx(sfxId: string, pos: Vec3Like | undefined, opts: SpatialPlayOptions): boolean {
    if (this.playSfx(sfxId, pos, opts)) return true;
    void this.spatial.loadBuffer(sfxId);
    return false;
  }
  private startExpansionWarmup(): void {
    this.expansionWarmupStarted = true;
    let idx = 0;
    const next = (): void => {
      if (idx >= EXPANSION_SFX_IDS.length) return;
      const id = EXPANSION_SFX_IDS[idx++];
      void this.spatial.loadBuffer(id).finally(next);
    };
    next();
    next();
  }
  private routeToBus(node: AudioNode, dryLevel: number, reverbLevel: number): AudioNode[] {
    return this.routeToTargetBuses(
      node,
      this.buses?.dryBus ?? null,
      this.buses?.reverbSendBus ?? null,
      dryLevel,
      reverbLevel
    );
  }
  private routeToTargetBuses(
    node: AudioNode,
    dryTarget: AudioNode | null,
    reverbTarget: AudioNode | null,
    dryLevel: number,
    reverbLevel: number
  ): AudioNode[] {
    const created: AudioNode[] = [];
    if (!this.ctx || !dryTarget || !reverbTarget) return created;
    if (dryLevel >= 0.99) {
      node.connect(dryTarget);
    } else if (dryLevel > 0) {
      const dg = this.ctx.createGain();
      dg.gain.value = dryLevel;
      node.connect(dg);
      dg.connect(dryTarget);
      created.push(dg);
    }
    if (reverbLevel > 0) {
      const rg = this.ctx.createGain();
      rg.gain.value = reverbLevel;
      node.connect(rg);
      rg.connect(reverbTarget);
      created.push(rg);
    }
    return created;
  }
  private routePanned(
    ctx: AudioContext,
    node: AudioNode,
    pan: number,
    dryLevel: number,
    reverbLevel: number
  ): AudioNode[] {
    const dryTarget = this.buses?.ambientDuckBus ?? null;
    const revTarget = this.buses?.ambientReverbDuckBus ?? null;
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = clamp(pan, -1, 1);
      node.connect(panner);
      return [panner, ...this.routeToTargetBuses(panner, dryTarget, revTarget, dryLevel, reverbLevel)];
    }
    return this.routeToTargetBuses(node, dryTarget, revTarget, dryLevel, reverbLevel);
  }
  private routeSpatialOrBus(
    ctx: AudioContext,
    node: AudioNode,
    pos: Vec3Like | undefined,
    dryLevel: number,
    reverbLevel: number,
    refDistance = 6,
    maxDistance = 42
  ): AudioNode[] {
    const dryTarget = this.buses?.worldDuckBus ?? null;
    const revTarget = this.buses?.worldReverbDuckBus ?? null;
    if (pos && typeof ctx.createPanner === 'function') {
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = refDistance;
      panner.maxDistance = maxDistance;
      panner.rolloffFactor = 1.3;
      const now = ctx.currentTime;
      if ('positionX' in panner && panner.positionX) {
        panner.positionX.setValueAtTime(pos.x, now);
        panner.positionY.setValueAtTime(pos.y, now);
        panner.positionZ.setValueAtTime(pos.z, now);
      } else {
        panner.setPosition(pos.x, pos.y, pos.z);
      }
      node.connect(panner);
      return [panner, ...this.routeToTargetBuses(panner, dryTarget, revTarget, dryLevel, reverbLevel)];
    }
    return this.routeToTargetBuses(node, dryTarget, revTarget, dryLevel, reverbLevel);
  }
}
