export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface SpatialPlayOptions {
  volume?: number; // default 1.0
  pitch?: number; // base playbackRate, default 1.0
  pitchJitter?: number; // +/- random variation, default 0.06
  refDistance?: number; // default 4.5
  maxDistance?: number; // default 65
  rolloffFactor?: number; // default 1.35
  reverbSend?: number; // 0..1 send to dark reverb bus
}

export interface NonSpatialPlayOptions {
  volume?: number;
  pitch?: number;
  pitchJitter?: number;
  reverbSend?: number;
}

export interface WorldSoundEmitter {
  id: string;
  sfxId: string; // e.g. 'loop_shrine_fire', 'loop_seal_hum', 'loop_marsh_water'
  position: Vec3Like;
  active: boolean;
  volume: number;
  refDistance: number;
  maxDistance: number;
  rolloffFactor?: number;
  reverbSend?: number;
}

export interface ListenerState {
  position: Vec3Like;
  forward: Vec3Like;
  up: Vec3Like;
}

export interface SpatialSoundEvent {
  sfxId: string;
  position: Vec3Like;
  distance: number;
  volume: number;
  pitch: number;
  timestamp: number;
}

export interface SpatialDebugStats {
  loadedBuffers: number;
  totalManifest: number;
  activeEmitters: number;
  registeredEmitters: number;
  spatialPlays: number;
  listenerPos: Vec3Like;
  lastSpatialEvent: SpatialSoundEvent | null;
}

export interface SpatialAudioConfig {
  basePath?: string;
  maxActiveEmitters?: number;
  maxConcurrentOneShots?: number;
  preloadConcurrency?: number;
}

export interface ActiveOneShot {
  source: AudioBufferSourceNode;
  gain: GainNode;
  panner: PannerNode | null;
  reverbGain: GainNode | null;
  cleaned: boolean;
  cleanup: () => void;
}

export interface ActiveEmitterVoice {
  id: string;
  sfxId: string;
  source: AudioBufferSourceNode;
  gain: GainNode;
  panner: PannerNode;
  reverbGain: GainNode | null;
  lastX: number;
  lastY: number;
  lastZ: number;
  lastRefDist: number;
  lastMaxDist: number;
  lastRolloff: number;
  lastReverbSend: number;
}

export interface ReleasingEmitterVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  panner: PannerNode;
  reverbGain: GainNode | null;
  releaseAt: number;
  cleaned: boolean;
  cleanup: () => void;
}

export interface EmitterCandidate {
  emitter: WorldSoundEmitter;
  distSq: number;
  dist: number;
  maxDist: number;
}

export interface LegacyAudioListener {
  setPosition?: (x: number, y: number, z: number) => void;
  setOrientation?: (
    fx: number,
    fy: number,
    fz: number,
    ux: number,
    uy: number,
    uz: number
  ) => void;
}

export interface LegacyPannerNode {
  setPosition?: (x: number, y: number, z: number) => void;
}

export interface SpatialLoaderHost {
  getContext(): AudioContext | null;
  isDisposed(): boolean;
}

export interface SpatialEmitterHost {
  getContext(): AudioContext | null;
  getDestination(): AudioNode | null;
  getReverbSendNode(): AudioNode | null;
  isDisposed(): boolean;
  getBuffer(sfxId: string): AudioBuffer | undefined;
  getFallbackListenerPos(): Vec3Like;
}

export const DEFAULT_BASE_PATH = './sfx';
export const DEFAULT_MAX_ACTIVE_EMITTERS = 8;
export const DEFAULT_MAX_CONCURRENT_ONESHOTS = 32;
export const DEFAULT_PRELOAD_CONCURRENCY = 6;

export const DEFAULT_SPATIAL_VOLUME = 1.0;
export const DEFAULT_PITCH = 1.0;
export const DEFAULT_PITCH_JITTER = 0.06;
export const DEFAULT_REF_DISTANCE = 4.5;
export const DEFAULT_MAX_DISTANCE = 65;
export const DEFAULT_ROLLOFF_FACTOR = 1.35;
export const DEFAULT_SPATIAL_REVERB_SEND = 0.18;
export const DEFAULT_EMITTER_REVERB_SEND = 0.22;

export const CULL_DISTANCE_MULT = 1.15;
export const LISTENER_SMOOTH_TAU = 0.015;
export const LISTENER_TELEPORT_DIST_SQ = 25 * 25;
export const EMITTER_POS_SMOOTH_TAU = 0.03;
export const EMITTER_FADE_IN_TAU = 0.075;
export const EMITTER_FADE_OUT_TAU = 0.045;
export const EMITTER_RELEASE_DURATION = 0.28;
export const MAX_RELEASING_VOICES = 16;

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function finiteOr(v: number | undefined, fallback: number): number {
  return v !== undefined && Number.isFinite(v) ? v : fallback;
}

export function clampFinite(
  v: number | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  return clamp(finiteOr(v, fallback), min, max);
}

export function smoothstep01(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

export function normalizeVec3(
  v: Vec3Like,
  fallbackX: number,
  fallbackY: number,
  fallbackZ: number
): Vec3Like {
  const x = finiteOr(v.x, fallbackX);
  const y = finiteOr(v.y, fallbackY);
  const z = finiteOr(v.z, fallbackZ);
  const lenSq = x * x + y * y + z * z;
  if (lenSq < 1e-10) {
    return { x: fallbackX, y: fallbackY, z: fallbackZ };
  }
  const invLen = 1 / Math.sqrt(lenSq);
  return { x: x * invLen, y: y * invLen, z: z * invLen };
}

export function hashString01(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

export function setParamImmediate(param: AudioParam, value: number, now: number): void {
  try {
    param.cancelScheduledValues(now);
    param.setValueAtTime(value, now);
  } catch {
    try {
      param.value = value;
    } catch {
      // Ignore closed/unsupported audio param errors
    }
  }
}

export function setParamSmooth(param: AudioParam, value: number, now: number, tau: number): void {
  try {
    param.setTargetAtTime(value, now, tau);
  } catch {
    setParamImmediate(param, value, now);
  }
}

export function setPannerPosition(
  panner: PannerNode,
  x: number,
  y: number,
  z: number,
  now: number,
  smoothTau?: number
): void {
  if (panner.positionX && panner.positionY && panner.positionZ) {
    if (smoothTau !== undefined && smoothTau > 0) {
      setParamSmooth(panner.positionX, x, now, smoothTau);
      setParamSmooth(panner.positionY, y, now, smoothTau);
      setParamSmooth(panner.positionZ, z, now, smoothTau);
    } else {
      setParamImmediate(panner.positionX, x, now);
      setParamImmediate(panner.positionY, y, now);
      setParamImmediate(panner.positionZ, z, now);
    }
    return;
  }

  const legacy = panner as unknown as LegacyPannerNode;
  if (typeof legacy.setPosition === 'function') {
    try {
      legacy.setPosition(x, y, z);
    } catch {
      // Ignore legacy fallback errors
    }
  }
}

export function configureHrtfPanner(
  ctx: AudioContext,
  pos: Vec3Like,
  refDistance: number,
  maxDistance: number,
  rolloffFactor: number,
  now: number
): PannerNode {
  const panner = ctx.createPanner();
  try {
    panner.panningModel = 'HRTF';
  } catch {
    panner.panningModel = 'equalpower';
  }
  panner.distanceModel = 'inverse';
  panner.refDistance = Math.max(0.05, refDistance);
  panner.maxDistance = Math.max(panner.refDistance + 0.1, maxDistance);
  panner.rolloffFactor = Math.max(0, rolloffFactor);
  panner.coneInnerAngle = 360;
  panner.coneOuterAngle = 360;
  panner.coneOuterGain = 0;
  setPannerPosition(panner, pos.x, pos.y, pos.z, now);
  return panner;
}

export function decodeAudioBufferCompat(
  ctx: AudioContext,
  arrayBuffer: ArrayBuffer
): Promise<AudioBuffer> {
  return new Promise<AudioBuffer>((resolve, reject) => {
    let settled = false;
    const onResolve = (buf: AudioBuffer) => {
      if (!settled) {
        settled = true;
        resolve(buf);
      }
    };
    const onReject = (err: unknown) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    };

    try {
      const maybePromise = ctx.decodeAudioData(arrayBuffer, onResolve, onReject);
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(onResolve, onReject);
      }
    } catch (err) {
      onReject(err);
    }
  });
}

export function safeStopNode(source: AudioBufferSourceNode): void {
  try {
    source.stop();
  } catch {
    // Source may already have ended or never started
  }
}

export function safeDisconnectNode(node: AudioNode | null | undefined): void {
  if (!node) return;
  try {
    node.disconnect();
  } catch {
    // Already disconnected or context closed
  }
}

export function orthogonalizeListenerAxes(
  forward: Vec3Like,
  up: Vec3Like
): { forward: Vec3Like; up: Vec3Like } {
  const normForward = normalizeVec3(forward, 0, 0, -1);
  let normUp = normalizeVec3(up, 0, 1, 0);

  // Guard against colinear forward/up vectors (causes NaN / silence in Firefox & Safari HRTF)
  const dot =
    normForward.x * normUp.x + normForward.y * normUp.y + normForward.z * normUp.z;
  if (Math.abs(dot) > 0.999) {
    const altUp: Vec3Like =
      Math.abs(normForward.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: 1 };
    const altDot =
      normForward.x * altUp.x + normForward.y * altUp.y + normForward.z * altUp.z;
    normUp = normalizeVec3(
      {
        x: altUp.x - normForward.x * altDot,
        y: altUp.y - normForward.y * altDot,
        z: altUp.z - normForward.z * altDot,
      },
      0,
      1,
      0
    );
  }

  return { forward: normForward, up: normUp };
}

export function applyListenerPoseToContext(
  ctx: AudioContext,
  pos: Vec3Like,
  forward: Vec3Like,
  up: Vec3Like,
  immediate: boolean
): void {
  const listener = ctx.listener;
  if (!listener) return;

  const now = ctx.currentTime;
  const useImmediate = immediate || ctx.state !== 'running';

  const px = pos.x;
  const py = pos.y;
  const pz = pos.z;
  const fx = forward.x;
  const fy = forward.y;
  const fz = forward.z;
  const ux = up.x;
  const uy = up.y;
  const uz = up.z;

  if (
    listener.positionX &&
    listener.positionY &&
    listener.positionZ &&
    listener.forwardX &&
    listener.forwardY &&
    listener.forwardZ &&
    listener.upX &&
    listener.upY &&
    listener.upZ
  ) {
    if (useImmediate) {
      setParamImmediate(listener.positionX, px, now);
      setParamImmediate(listener.positionY, py, now);
      setParamImmediate(listener.positionZ, pz, now);
      setParamImmediate(listener.forwardX, fx, now);
      setParamImmediate(listener.forwardY, fy, now);
      setParamImmediate(listener.forwardZ, fz, now);
      setParamImmediate(listener.upX, ux, now);
      setParamImmediate(listener.upY, uy, now);
      setParamImmediate(listener.upZ, uz, now);
    } else {
      setParamSmooth(listener.positionX, px, now, LISTENER_SMOOTH_TAU);
      setParamSmooth(listener.positionY, py, now, LISTENER_SMOOTH_TAU);
      setParamSmooth(listener.positionZ, pz, now, LISTENER_SMOOTH_TAU);
      setParamSmooth(listener.forwardX, fx, now, LISTENER_SMOOTH_TAU);
      setParamSmooth(listener.forwardY, fy, now, LISTENER_SMOOTH_TAU);
      setParamSmooth(listener.forwardZ, fz, now, LISTENER_SMOOTH_TAU);
      setParamSmooth(listener.upX, ux, now, LISTENER_SMOOTH_TAU);
      setParamSmooth(listener.upY, uy, now, LISTENER_SMOOTH_TAU);
      setParamSmooth(listener.upZ, uz, now, LISTENER_SMOOTH_TAU);
    }
    return;
  }

  // Legacy Web Audio fallback (older Safari / WebKit)
  const legacy = listener as unknown as LegacyAudioListener;
  try {
    if (typeof legacy.setPosition === 'function') {
      legacy.setPosition(px, py, pz);
    }
    if (typeof legacy.setOrientation === 'function') {
      legacy.setOrientation(fx, fy, fz, ux, uy, uz);
    }
  } catch {
    // Ignore unsupported listener orientation updates
  }
}
