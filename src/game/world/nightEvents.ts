import * as THREE from 'three';
import { SeededRNG, clamp, lerp } from '../rng';
import type { BiomeId } from '../types';
import {
  NIGHT_EVENT_CONFIG as CFG,
  NIGHT_EVENT_DEFS as DEFS,
  computeEventReward,
  findSpotAhead,
  isWithinSafeShrine,
  pickAmbushArchetypes,
  pickGuideDestination,
  pickWeightedNightEvent,
  sampleTerrainBiome,
  sampleTerrainHeight,
  type NightEventActiveSnapshot,
  type NightEventCallbacks,
  type NightEventGuideTarget,
  type NightEventPhase,
  type NightEventSfxKind,
  type NightEventTerrain,
  type NightEventType,
  type NightEventUpdateContext,
  type Vec3Coords,
} from './nightEventDefs';
import {
  animatePyreActive,
  animatePyreComplete,
  animateStarfallActive,
  animateStarfallComplete,
  animateStarfallIncoming,
  animateWispActive,
  animateWispComplete,
  buildPyreVisual,
  buildStarfallVisual,
  buildWispVisual,
  createNightEventAssets,
  disposeNightEventAssets,
  spawnWispCrumb,
  type NightEventAssetPool,
  type PyreVisual,
  type StarfallVisual,
  type WispVisual,
} from './nightEventVisuals';

export * from './nightEventDefs';

interface ActiveBase {
  id: string;
  type: NightEventType;
  phase: NightEventPhase;
  pos: THREE.Vector3;
  age: number;
  remaining: number;
  completeAge: number;
  progress: number;
  biome: BiomeId;
}

interface ActiveStarfall extends ActiveBase {
  type: 'astral_starfall';
  vis: StarfallVisual;
  cometAge: number;
  shockAge: number;
}

interface ActivePyre extends ActiveBase {
  type: 'cursed_pyre_ambush';
  vis: PyreVisual;
  wave2Sent: boolean;
}

interface ActiveWisp extends ActiveBase {
  type: 'spectral_lantern_guide';
  vis: WispVisual;
  destPos: THREE.Vector3;
  destName: string;
  totalDist: number;
  waiting: boolean;
  arrived: boolean;
  crumbTimer: number;
  chimeTimer: number;
  crumbCursor: number;
}

type ActiveEvent = ActiveStarfall | ActivePyre | ActiveWisp;

export class NightEventSystem {
  private readonly scene: THREE.Scene;
  private readonly terrain: NightEventTerrain;
  private readonly root: THREE.Group;
  private readonly assets: NightEventAssetPool;
  private readonly rng: SeededRNG;

  private callbacks: NightEventCallbacks;
  private active: ActiveEvent | null = null;
  private lastType: NightEventType | null = null;
  private seq = 0;
  private cooldownSec: number = CFG.initialCalmSec;
  private disposed = false;

  constructor(scene: THREE.Scene, terrain: NightEventTerrain, callbacks: NightEventCallbacks = {}, seed = 90977) {
    this.scene = scene;
    this.terrain = terrain;
    this.callbacks = callbacks;
    this.rng = new SeededRNG(seed);

    this.root = new THREE.Group();
    this.root.name = 'eldermire_night_events';
    this.scene.add(this.root);
    this.assets = createNightEventAssets();
  }

  public setCallbacks(callbacks: NightEventCallbacks): void {
    this.callbacks = callbacks;
  }

  public getNextEventCooldownSec(): number {
    return Math.max(0, this.cooldownSec);
  }

  public getActiveEvent(): NightEventActiveSnapshot | null {
    const ev = this.active;
    if (!ev) return null;
    const def = DEFS[ev.type];
    return {
      id: ev.id,
      type: ev.type,
      title: def.title,
      phase: ev.phase,
      position: { x: ev.pos.x, y: ev.pos.y, z: ev.pos.z },
      progress: clamp(ev.progress, 0, 1),
      timeRemainingSec: Math.max(0, ev.remaining),
      accentColor: def.accentColor,
      accentHex: def.accentHex,
      destinationName: ev.type === 'spectral_lantern_guide' ? ev.destName : undefined,
    };
  }

  /** Boosts ritual progress when an ambush foe falls near an active Cursed Pyre. */
  public notifyAmbushKill(worldPos?: { x: number; z: number }): void {
    const ev = this.active;
    if (!ev || ev.type !== 'cursed_pyre_ambush' || ev.phase !== 'active') return;
    if (worldPos && Math.hypot(worldPos.x - ev.pos.x, worldPos.z - ev.pos.z) > 26) return;
    ev.progress = Math.min(1, ev.progress + CFG.pyreKillChargeBonus);
    ev.vis.light.intensity = 6.5;
    this.emitSfx('pyre_pulse', ev.pos);
  }

  public cancelActiveEvent(): void {
    this.teardownActive();
  }

  public reset(initialCalmSec: number = CFG.initialCalmSec): void {
    this.teardownActive();
    this.lastType = null;
    this.cooldownSec = Math.max(0, initialCalmSec);
  }

  /** Immediately spawns a night event for tests, debug tools, or scripted showcases. */
  public triggerEvent(
    type: NightEventType,
    playerPos: { x: number; y?: number; z: number },
    targetPos?: { x: number; y?: number; z: number },
    playerYaw = 0,
    guideTargets?: readonly NightEventGuideTarget[],
  ): NightEventActiveSnapshot | null {
    if (this.disposed) return null;
    this.teardownActive();

    const px = clamp(playerPos.x, -CFG.worldPlayableBound, CFG.worldPlayableBound);
    const pz = clamp(playerPos.z, -CFG.worldPlayableBound, CFG.worldPlayableBound);
    const pVec: Vec3Coords = { x: px, y: playerPos.y ?? sampleTerrainHeight(this.terrain, px, pz), z: pz };

    this.active =
      type === 'astral_starfall'
        ? this.spawnStarfall(pVec, playerYaw, targetPos)
        : type === 'cursed_pyre_ambush'
          ? this.spawnPyre(pVec, playerYaw, targetPos)
          : this.spawnWisp(pVec, playerYaw, targetPos, guideTargets);

    this.lastType = type;
    this.cooldownSec = this.rng.range(CFG.cooldownMinSec, CFG.cooldownMaxSec);
    return this.getActiveEvent();
  }

  public update(dtRaw: number, ctx: NightEventUpdateContext): void {
    if (this.disposed) return;
    const dt = clamp(dtRaw, 0, 0.1);
    if (dt <= 0) return;

    const dead = Boolean(ctx.isDead);
    const inSafe = ctx.inSafeShrine ?? isWithinSafeShrine(ctx.playerPos, ctx.shrines);

    if (!this.active) {
      if (dead) return;
      if (inSafe) {
        if (this.cooldownSec < CFG.shrineExitGraceSec) this.cooldownSec = CFG.shrineExitGraceSec;
        return;
      }
      this.cooldownSec -= dt;
      if (this.cooldownSec <= 0) {
        const biome = sampleTerrainBiome(this.terrain, ctx.playerPos.x, ctx.playerPos.z);
        const hasGuide = pickGuideDestination(ctx.playerPos, ctx.guideTargets) !== null;
        const nextType = pickWeightedNightEvent(biome, this.lastType, hasGuide, this.rng);
        this.triggerEvent(nextType, ctx.playerPos, undefined, ctx.playerYaw ?? 0, ctx.guideTargets);
      }
      return;
    }

    const ev = this.active;
    ev.age += dt;

    if (ev.phase === 'completing') {
      ev.completeAge += dt;
      const t = clamp(ev.completeAge / 1.35, 0, 1);
      if (ev.type === 'astral_starfall') animateStarfallComplete(ev.vis, dt, t);
      else if (ev.type === 'cursed_pyre_ambush') animatePyreComplete(ev.vis, dt, t);
      else animateWispComplete(ev.vis, dt, t);
      if (ev.completeAge >= 1.35) this.teardownActive();
      return;
    }
    if (ev.phase === 'expired') {
      this.teardownActive();
      return;
    }

    if (ev.type === 'astral_starfall') this.updateStarfall(ev, dt, ctx.playerPos, dead);
    else if (ev.type === 'cursed_pyre_ambush') this.updatePyre(ev, dt, ctx.playerPos, dead);
    else this.updateWisp(ev, dt, ctx.playerPos, dead);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.teardownActive();
    this.scene.remove(this.root);
    disposeNightEventAssets(this.assets);
  }

  private clampVec(p: { x: number; y?: number; z: number }): THREE.Vector3 {
    const x = clamp(p.x, -CFG.worldPlayableBound, CFG.worldPlayableBound);
    const z = clamp(p.z, -CFG.worldPlayableBound, CFG.worldPlayableBound);
    return new THREE.Vector3(x, p.y ?? sampleTerrainHeight(this.terrain, x, z), z);
  }

  private spotAheadVec(p: Vec3Coords, yaw: number, minD: number, maxD: number, cone: number): THREE.Vector3 {
    const s = findSpotAhead(this.terrain, p, yaw, minD, maxD, cone, this.rng);
    return new THREE.Vector3(s.x, s.y, s.z);
  }

  private spawnStarfall(p: Vec3Coords, yaw: number, target?: { x: number; y?: number; z: number }): ActiveStarfall {
    const def = DEFS.astral_starfall;
    const id = `night_ev_${++this.seq}_starfall`;
    const pos = target ? this.clampVec(target) : this.spotAheadVec(p, yaw, def.minSpawnDist, def.maxSpawnDist, 0.58);
    const vis = buildStarfallVisual(id, pos, yaw, this.assets, this.rng, this.terrain);
    this.root.add(vis.group);
    this.emitAnnounce(id, 'astral_starfall', 'start', def.title, def.startSubtitle, pos, def.durationSec);
    this.emitSfx('comet_streak', vis.cometStart);

    return {
      id, type: 'astral_starfall', phase: 'incoming', pos, age: 0, remaining: def.durationSec,
      completeAge: 0, progress: 0, biome: sampleTerrainBiome(this.terrain, pos.x, pos.z), vis, cometAge: 0, shockAge: 0,
    };
  }

  private spawnPyre(p: Vec3Coords, yaw: number, target?: { x: number; y?: number; z: number }): ActivePyre {
    const def = DEFS.cursed_pyre_ambush;
    const id = `night_ev_${++this.seq}_pyre`;
    const pos = target ? this.clampVec(target) : this.spotAheadVec(p, yaw, def.minSpawnDist, def.maxSpawnDist, 1.1);
    const vis = buildPyreVisual(id, pos, this.assets, this.rng, this.terrain);
    this.root.add(vis.group);
    const biome = sampleTerrainBiome(this.terrain, pos.x, pos.z);
    this.emitAnnounce(id, 'cursed_pyre_ambush', 'start', def.title, def.startSubtitle, pos, def.durationSec);
    this.emitSfx('pyre_ignite', pos);
    this.emitAmbush(id, biome, pos, CFG.pyreCircleRadius + 3, 3, 1);

    return {
      id, type: 'cursed_pyre_ambush', phase: 'active', pos, age: 0, remaining: def.durationSec,
      completeAge: 0, progress: 0, biome, vis, wave2Sent: false,
    };
  }

  private spawnWisp(
    p: Vec3Coords,
    yaw: number,
    target?: { x: number; y?: number; z: number },
    guideTargets?: readonly NightEventGuideTarget[],
  ): ActiveWisp {
    const def = DEFS.spectral_lantern_guide;
    const id = `night_ev_${++this.seq}_wisp`;
    const start = this.spotAheadVec(p, yaw, def.minSpawnDist, def.maxSpawnDist, 0.9);
    start.y = Math.max(start.y, CFG.waterLevel + 0.25) + CFG.wispHoverHeight;

    const picked = target ? null : pickGuideDestination(p, guideTargets);
    const fb = target ? this.clampVec(target) : picked ? null : this.spotAheadVec(p, yaw, 42, 68, 0.8);
    const dx = target ? fb!.x : picked ? picked.x : fb!.x;
    const dz = target ? fb!.z : picked ? picked.z : fb!.z;
    const destName = target ? 'Marked Sanctum' : picked ? picked.name : 'Hidden Clearing';
    const destPos = new THREE.Vector3(dx, Math.max(sampleTerrainHeight(this.terrain, dx, dz), CFG.waterLevel + 0.25) + 1.5, dz);

    const vis = buildWispVisual(id, start, this.assets);
    this.root.add(vis.group);
    this.emitAnnounce(
      id, 'spectral_lantern_guide', 'start', def.title,
      `A pale-gold Will-o'-Wisp drifts toward ${destName} — follow its glow`, start, def.durationSec,
    );
    this.emitSfx('wisp_appear', start);

    return {
      id, type: 'spectral_lantern_guide', phase: 'active', pos: start.clone(), age: 0, remaining: def.durationSec,
      completeAge: 0, progress: 0, biome: sampleTerrainBiome(this.terrain, start.x, start.z), vis, destPos, destName,
      totalDist: Math.max(1, Math.hypot(dx - start.x, dz - start.z)), waiting: false, arrived: false,
      crumbTimer: 0, chimeTimer: 3.5, crumbCursor: 0,
    };
  }

  private updateStarfall(ev: ActiveStarfall, dt: number, playerPos: Vec3Coords, dead: boolean): void {
    if (ev.phase === 'incoming') {
      ev.cometAge += dt;
      const t = clamp(ev.cometAge / CFG.cometFlightSec, 0, 1);
      if (animateStarfallIncoming(ev.vis, ev.pos, dt, t)) {
        ev.phase = 'active';
        this.emitSfx('comet_impact', ev.pos);
      }
      return;
    }

    ev.remaining -= dt;
    ev.shockAge += dt;
    animateStarfallActive(ev.vis, dt, ev.age, ev.shockAge);

    if (!dead && Math.hypot(playerPos.x - ev.pos.x, playerPos.z - ev.pos.z) <= DEFS.astral_starfall.triggerRadius) {
      ev.progress = 1;
      return this.completeEvent(ev, 'harvest');
    }
    if (ev.remaining <= 0) this.expireEvent(ev);
  }

  private updatePyre(ev: ActivePyre, dt: number, playerPos: Vec3Coords, dead: boolean): void {
    ev.remaining -= dt;
    const r = CFG.pyreCircleRadius;
    const dist = Math.hypot(playerPos.x - ev.pos.x, playerPos.z - ev.pos.z);
    if (!dead && dist <= r * 2.15) {
      const rate = dist <= r ? 1 : CFG.pyreOuterChargeScale;
      ev.progress = Math.min(1, ev.progress + (dt / CFG.pyreChargeSec) * rate);
    }

    if (!ev.wave2Sent && ev.progress >= 0.48) {
      ev.wave2Sent = true;
      this.emitSfx('pyre_pulse', ev.pos);
      this.emitAmbush(ev.id, ev.biome, ev.pos, r + 4, 2, 2);
      this.emitAnnounce(ev.id, 'cursed_pyre_ambush', 'update', 'Cursed Pyre — Surge Escalates', 'More shadows answer the sigil — hold fast!', ev.pos, 4);
    }

    animatePyreActive(ev.vis, dt, ev.age, ev.progress, this.rng);
    if (ev.progress >= 1) return this.completeEvent(ev, 'pyre_erupt');
    if (ev.remaining <= 0) this.expireEvent(ev);
  }

  private updateWisp(ev: ActiveWisp, dt: number, playerPos: Vec3Coords, dead: boolean): void {
    ev.remaining -= dt;
    const distToPlayer = Math.hypot(playerPos.x - ev.pos.x, playerPos.z - ev.pos.z);
    const distToDest = Math.hypot(ev.destPos.x - ev.pos.x, ev.destPos.z - ev.pos.z);
    if (distToDest <= CFG.wispArriveDist) ev.arrived = true;

    if (!ev.arrived) {
      if (distToPlayer > CFG.wispWaitDist) ev.waiting = true;
      else if (distToPlayer <= CFG.wispResumeDist) ev.waiting = false;

      if (!ev.waiting) {
        const inv = distToDest > 0.001 ? 1 / distToDest : 0;
        const step = Math.min(distToDest, CFG.wispMoveSpeed * dt);
        const dx = (ev.destPos.x - ev.pos.x) * inv;
        const dz = (ev.destPos.z - ev.pos.z) * inv;
        const sway = Math.sin(ev.age * 2.4) * 1.15 * dt;
        ev.pos.x = clamp(ev.pos.x + dx * step - dz * sway, -CFG.worldPlayableBound, CFG.worldPlayableBound);
        ev.pos.z = clamp(ev.pos.z + dz * step + dx * sway, -CFG.worldPlayableBound, CFG.worldPlayableBound);

        ev.crumbTimer -= dt;
        if (ev.crumbTimer <= 0) {
          ev.crumbTimer = CFG.wispBreadcrumbIntervalSec;
          const gy = Math.max(sampleTerrainHeight(this.terrain, ev.pos.x, ev.pos.z), CFG.waterLevel + 0.2);
          ev.crumbCursor = spawnWispCrumb(ev.vis, ev.crumbCursor, ev.pos.x, gy, ev.pos.z);
        }
      }
    }

    const gy = Math.max(sampleTerrainHeight(this.terrain, ev.pos.x, ev.pos.z), CFG.waterLevel + 0.25);
    ev.pos.y = lerp(ev.pos.y, gy + CFG.wispHoverHeight + Math.sin(ev.age * 3.6) * 0.28, clamp(dt * 6, 0, 1));
    animateWispActive(ev.vis, dt, ev.age, ev.pos, ev.waiting || ev.arrived ? 0.55 : 0);

    ev.chimeTimer -= dt;
    if (ev.chimeTimer <= 0 && distToPlayer < 28) {
      ev.chimeTimer = ev.waiting ? 4.2 : 6.0;
      this.emitSfx('wisp_chime', ev.pos);
    }

    ev.progress = clamp(1 - distToDest / ev.totalDist, 0, 1);
    if (!dead && ev.arrived && distToPlayer <= CFG.wispPlayerArriveDist) {
      ev.progress = 1;
      return this.completeEvent(ev, 'wisp_arrive');
    }
    if (ev.remaining <= 0) this.expireEvent(ev);
  }

  private completeEvent(ev: ActiveEvent, sfx: NightEventSfxKind): void {
    ev.phase = 'completing';
    ev.completeAge = 0;
    const def = DEFS[ev.type];
    const reward = computeEventReward(ev.id, ev.type, sampleTerrainBiome(this.terrain, ev.pos.x, ev.pos.z), ev.pos);
    this.emitSfx(sfx, ev.pos);
    this.emitAnnounce(ev.id, ev.type, 'complete', def.completeTitle, def.completeSubtitle, ev.pos, 5);
    this.callbacks.onReward?.(reward);
  }

  private expireEvent(ev: ActiveEvent): void {
    ev.phase = 'expired';
    const def = DEFS[ev.type];
    this.emitAnnounce(ev.id, ev.type, 'expire', def.title, def.expireSubtitle, ev.pos, 4);
  }

  private emitAnnounce(
    eventId: string,
    type: NightEventType,
    phase: 'start' | 'update' | 'complete' | 'expire',
    title: string,
    subtitle: string,
    pos: Vec3Coords,
    durationSec?: number,
  ): void {
    const def = DEFS[type];
    this.callbacks.onAnnounce?.({
      eventId, type, title, subtitle, accentColor: def.accentColor, accentHex: def.accentHex,
      phase, worldPos: { x: pos.x, y: pos.y, z: pos.z }, durationSec,
    });
  }

  private emitSfx(sfx: NightEventSfxKind, pos: Vec3Coords): void {
    this.callbacks.onSfx?.(sfx, { x: pos.x, y: pos.y, z: pos.z });
  }

  private emitAmbush(eventId: string, biome: BiomeId, center: Vec3Coords, radius: number, count: number, waveIndex: number): void {
    this.callbacks.onSpawnAmbush?.({
      eventId, type: 'cursed_pyre_ambush', biome,
      center: { x: center.x, y: center.y, z: center.z },
      radius, count, archetypes: pickAmbushArchetypes(biome, count, this.rng), waveIndex,
    });
  }

  private teardownActive(): void {
    if (!this.active) return;
    const ev = this.active;
    this.active = null;
    this.root.remove(ev.vis.group);
    for (const mat of ev.vis.mats) mat.dispose();
    ev.vis.mats.length = 0;
  }
}
