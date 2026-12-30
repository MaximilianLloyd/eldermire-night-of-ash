import * as THREE from 'three';
import type { BiomeId } from '../types';

export type WeatherKind =
  | 'moonlit_mist'
  | 'ashen_snow'
  | 'night_storm'
  | 'blood_eclipse';

export interface FogTintOffset {
  r: number;
  g: number;
  b: number;
  densityMult: number;
}

export interface WeatherCallbacks {
  onThunder?: (worldPos: THREE.Vector3, heavy: boolean) => void;
  onWeatherChange?: (kind: WeatherKind, label: string) => void;
}

export interface WeatherProfile {
  readonly kind: WeatherKind;
  readonly label: string;
  readonly fogTint: Readonly<FogTintOffset>;
  readonly windX: number;
  readonly windZ: number;
  readonly windGustAmp: number;
  readonly rainWeight: number;
  readonly ashSnowWeight: number;
  readonly bloodEmberWeight: number;
  readonly cloudOpacity: number;
  readonly cloudColor: number;
  readonly cloudSpeed: number;
  readonly eclipseWeight: number;
  readonly stormWeight: number;
  readonly minDurationSec: number;
  readonly maxDurationSec: number;
}

export const WEATHER_KINDS: readonly WeatherKind[] = [
  'moonlit_mist',
  'ashen_snow',
  'night_storm',
  'blood_eclipse',
] as const;

export const WEATHER_PROFILES: Record<WeatherKind, WeatherProfile> = {
  moonlit_mist: {
    kind: 'moonlit_mist',
    label: 'Moonlit Mist',
    fogTint: { r: 0.001, g: 0.0025, b: 0.0055, densityMult: 1.02 },
    windX: 0.75,
    windZ: 0.45,
    windGustAmp: 0.5,
    rainWeight: 0,
    ashSnowWeight: 0,
    bloodEmberWeight: 0,
    cloudOpacity: 0.14,
    cloudColor: 0x151e30,
    cloudSpeed: 0.008,
    eclipseWeight: 0,
    stormWeight: 0,
    minDurationSec: 75,
    maxDurationSec: 112,
  },
  ashen_snow: {
    kind: 'ashen_snow',
    label: 'Ashen Snowfall',
    fogTint: { r: 0.0075, g: 0.0082, b: 0.0115, densityMult: 1.16 },
    windX: 2.35,
    windZ: 1.4,
    windGustAmp: 1.45,
    rainWeight: 0,
    ashSnowWeight: 1,
    bloodEmberWeight: 0,
    cloudOpacity: 0.42,
    cloudColor: 0x1d2330,
    cloudSpeed: 0.014,
    eclipseWeight: 0.12,
    stormWeight: 0,
    minDurationSec: 80,
    maxDurationSec: 118,
  },
  night_storm: {
    kind: 'night_storm',
    label: 'Nocturnal Tempest',
    fogTint: { r: -0.002, g: -0.001, b: 0.0038, densityMult: 1.28 },
    windX: 5.6,
    windZ: 2.9,
    windGustAmp: 2.6,
    rainWeight: 1,
    ashSnowWeight: 0,
    bloodEmberWeight: 0,
    cloudOpacity: 0.76,
    cloudColor: 0x0b101d,
    cloudSpeed: 0.032,
    eclipseWeight: 0,
    stormWeight: 1,
    minDurationSec: 78,
    maxDurationSec: 116,
  },
  blood_eclipse: {
    kind: 'blood_eclipse',
    label: 'Blood Moon Eclipse',
    fogTint: { r: 0.028, g: -0.0025, b: 0.0095, densityMult: 1.25 },
    windX: 1.75,
    windZ: -1.3,
    windGustAmp: 1.25,
    rainWeight: 0,
    ashSnowWeight: 0.28,
    bloodEmberWeight: 1,
    cloudOpacity: 0.64,
    cloudColor: 0x240b18,
    cloudSpeed: 0.019,
    eclipseWeight: 1,
    stormWeight: 0,
    minDurationSec: 85,
    maxDurationSec: 120,
  },
};

export const BIOME_WEATHER_WEIGHTS: Record<BiomeId, Record<WeatherKind, number>> = {
  lantern_clearing: { moonlit_mist: 0.44, ashen_snow: 0.28, night_storm: 0.28, blood_eclipse: 0.0 },
  whispering_pines: { moonlit_mist: 0.30, ashen_snow: 0.20, night_storm: 0.50, blood_eclipse: 0.0 },
  moss_ruins: { moonlit_mist: 0.32, ashen_snow: 0.30, night_storm: 0.38, blood_eclipse: 0.0 },
  blackwater_marsh: { moonlit_mist: 0.26, ashen_snow: 0.16, night_storm: 0.58, blood_eclipse: 0.0 },
  moonlit_barrows: { moonlit_mist: 0.38, ashen_snow: 0.42, night_storm: 0.20, blood_eclipse: 0.0 },
  briar_hollow: { moonlit_mist: 0.22, ashen_snow: 0.34, night_storm: 0.44, blood_eclipse: 0.0 },
  obsidian_citadel: { moonlit_mist: 0.04, ashen_snow: 0.44, night_storm: 0.12, blood_eclipse: 0.40 },
};

const FROST_PALETTE = [0xdce8fa, 0xb7cbe3, 0x9cb4cf] as const;
const ASH_EMBER_PALETTE = [0xff7e3a, 0xffb454, 0xe64d26] as const;
const BLOOD_EMBER_PALETTE = [0xff2948, 0xd91c6a, 0x9e2ee0, 0xff6258] as const;

export function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function wrapToroidal(val: number, center: number, box: number, half: number): number {
  const d = val - center;
  if (d > half || d < -half) {
    return center + ((((d + half) % box) + box) % box) - half;
  }
  return val;
}

export function wrapVertical(val: number, minY: number, boxY: number): number {
  if (val < minY || val > minY + boxY) {
    return minY + ((((val - minY) % boxY) + boxY) % boxY);
  }
  return val;
}

/**
 * Selects the next weather state weighted by biome affinity and shattered Elder Seals.
 */
export function pickNextWeather(
  current: WeatherKind,
  biome: BiomeId,
  brokenSeals: number,
  rand: () => number,
): WeatherKind {
  const base = BIOME_WEATHER_WEIGHTS[biome] ?? BIOME_WEATHER_WEIGHTS.lantern_clearing;
  let wMist = base.moonlit_mist;
  let wAsh = base.ashen_snow;
  let wStorm = base.night_storm;
  let wEclipse = base.blood_eclipse;

  if (brokenSeals >= 1) {
    wMist *= 0.72;
    wAsh += 0.12;
    wStorm += 0.10;
  }
  if (brokenSeals >= 2) {
    wMist *= 0.42;
    wAsh += 0.14;
    wEclipse += biome === 'obsidian_citadel' ? 0.55 : 0.46;
  }
  if (brokenSeals >= 3) {
    wMist *= 0.35;
    wAsh += 0.12;
    wEclipse += 0.38;
  }

  const weights: Record<WeatherKind, number> = {
    moonlit_mist: current === 'moonlit_mist' ? wMist * 0.08 : wMist,
    ashen_snow: current === 'ashen_snow' ? wAsh * 0.12 : wAsh,
    night_storm: current === 'night_storm' ? wStorm * 0.10 : wStorm,
    blood_eclipse: current === 'blood_eclipse' ? wEclipse * 0.18 : wEclipse,
  };

  let total = 0;
  for (let i = 0; i < WEATHER_KINDS.length; i++) {
    total += Math.max(0, weights[WEATHER_KINDS[i]!]!);
  }
  if (total <= 1e-6) {
    return current === 'moonlit_mist' ? 'night_storm' : 'moonlit_mist';
  }

  let roll = rand() * total;
  for (let i = 0; i < WEATHER_KINDS.length; i++) {
    const kind = WEATHER_KINDS[i]!;
    roll -= Math.max(0, weights[kind]!);
    if (roll <= 0) return kind;
  }
  return WEATHER_KINDS[WEATHER_KINDS.length - 1]!;
}

/**
 * Generates crisp PS1/PS2 low-res sprite textures for snow/ash flakes, embers,
 * and the Blood-Moon eclipse corona & umbra.
 */
export function createWeatherSpriteTexture(
  variant: 'flake' | 'ember' | 'corona' | 'umbra',
): THREE.CanvasTexture {
  const size = variant === 'corona' || variant === 'umbra' ? 64 : 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const half = size * 0.5;
    ctx.clearRect(0, 0, size, size);
    if (variant === 'flake') {
      const g = ctx.createRadialGradient(half, half, 0.5, half, half, half);
      g.addColorStop(0, 'rgba(255,255,255,1.0)');
      g.addColorStop(0.45, 'rgba(235,244,255,0.85)');
      g.addColorStop(1, 'rgba(180,205,235,0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(half, 1);
      ctx.lineTo(size - 2, half);
      ctx.lineTo(half, size - 1);
      ctx.lineTo(2, half);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillRect(half - 1.5, half - 1.5, 3, 3);
    } else if (variant === 'ember') {
      const g = ctx.createRadialGradient(half, half, 0.5, half, half, half);
      g.addColorStop(0, 'rgba(255,245,235,1.0)');
      g.addColorStop(0.38, 'rgba(255,115,130,0.82)');
      g.addColorStop(0.75, 'rgba(180,25,65,0.32)');
      g.addColorStop(1, 'rgba(90,0,30,0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    } else if (variant === 'corona') {
      const g = ctx.createRadialGradient(half, half, half * 0.24, half, half, half);
      g.addColorStop(0, 'rgba(20,2,8,0.0)');
      g.addColorStop(0.28, 'rgba(255,55,75,0.95)');
      g.addColorStop(0.46, 'rgba(195,22,72,0.68)');
      g.addColorStop(0.72, 'rgba(105,16,68,0.28)');
      g.addColorStop(1, 'rgba(40,5,30,0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    } else {
      const g = ctx.createRadialGradient(half, half, half * 0.2, half, half, half * 0.92);
      g.addColorStop(0, 'rgba(12,2,6,0.96)');
      g.addColorStop(0.72, 'rgba(28,4,12,0.88)');
      g.addColorStop(0.92, 'rgba(90,10,28,0.35)');
      g.addColorStop(1, 'rgba(90,10,28,0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export interface RainVolumeAssets {
  lines: THREE.LineSegments;
  geo: THREE.BufferGeometry;
  mat: THREE.LineBasicMaterial;
  pos: Float32Array;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  speed: Float32Array;
  len: Float32Array;
}

export function createRainVolume(count: number, halfXZ: number, boxY: number): RainVolumeAssets {
  const pos = new Float32Array(count * 6);
  const col = new Float32Array(count * 6);
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const z = new Float32Array(count);
  const speed = new Float32Array(count);
  const len = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    x[i] = randRange(-halfXZ, halfXZ);
    y[i] = randRange(-4, boxY - 4);
    z[i] = randRange(-halfXZ, halfXZ);
    speed[i] = randRange(25, 39);
    len[i] = randRange(1.15, 2.05);
    const t = randRange(0.78, 1.0);
    const c = i * 6;
    col[c] = 0.28 * t; col[c + 1] = 0.39 * t; col[c + 2] = 0.56 * t;
    col[c + 3] = 0.74 * t; col[c + 4] = 0.86 * t; col[c + 5] = 1.0 * t;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.LineBasicMaterial({
    color: 0xd6e6ff,
    vertexColors: true,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.visible = false;
  lines.renderOrder = 6;
  return { lines, geo, mat, pos, x, y, z, speed, len };
}

export interface ParticleVolumeAssets {
  points: THREE.Points;
  geo: THREE.BufferGeometry;
  mat: THREE.PointsMaterial;
  tex: THREE.CanvasTexture;
  pos: Float32Array;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  velY: Float32Array;
  phase: Float32Array;
  swirl: Float32Array;
}

export function createParticleVolume(
  kind: 'ash' | 'blood',
  count: number,
  halfXZ: number,
  boxY: number,
): ParticleVolumeAssets {
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const z = new Float32Array(count);
  const velY = new Float32Array(count);
  const phase = new Float32Array(count);
  const swirl = new Float32Array(count);
  const tmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    x[i] = randRange(-halfXZ, halfXZ);
    y[i] = randRange(-3, boxY - 3);
    z[i] = randRange(-halfXZ, halfXZ);
    phase[i] = randRange(0, Math.PI * 2);
    if (kind === 'ash') {
      velY[i] = randRange(1.15, 2.75);
      swirl[i] = randRange(0.75, 2.1);
      const pal = i % 5 === 0 || i % 7 === 0 ? ASH_EMBER_PALETTE : FROST_PALETTE;
      tmp.setHex(pal[i % pal.length]!);
    } else {
      velY[i] = randRange(1.4, 3.6);
      swirl[i] = randRange(0.9, 1.6);
      tmp.setHex(BLOOD_EMBER_PALETTE[i % BLOOD_EMBER_PALETTE.length]!);
    }
    col[i * 3] = tmp.r;
    col[i * 3 + 1] = tmp.g;
    col[i * 3 + 2] = tmp.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const tex = createWeatherSpriteTexture(kind === 'ash' ? 'flake' : 'ember');
  const mat = new THREE.PointsMaterial({
    size: kind === 'ash' ? 0.25 : 0.34,
    map: tex,
    vertexColors: true,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.visible = false;
  points.renderOrder = kind === 'ash' ? 5 : 6;
  return { points, geo, mat, tex, pos, x, y, z, velY, phase, swirl };
}

export interface StormCloudRingAssets {
  group: THREE.Group;
  material: THREE.MeshBasicMaterial;
  geometries: THREE.BufferGeometry[];
}

export function createStormCloudRing(colorHex: number, opacity: number): StormCloudRingAssets {
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity,
    fog: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const geometries: THREE.BufferGeometry[] = [];

  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + randRange(-0.14, 0.14);
    const rad = randRange(148, 192);
    const y = randRange(60, 108);
    const w = randRange(58, 98);
    const h = randRange(18, 34);
    const geo = new THREE.PlaneGeometry(w, h, 4, 1);
    const p = geo.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const taper = 1 - Math.min(1, Math.abs(p.getX(k)) / (w * 0.54));
      p.setY(k, p.getY(k) * (0.35 + taper * 0.9) + randRange(-2.2, 2.2));
    }
    p.needsUpdate = true;
    geometries.push(geo);

    const strip = new THREE.Mesh(geo, material);
    strip.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
    strip.lookAt(0, y - 28, 0);
    strip.frustumCulled = false;
    strip.renderOrder = -4;
    group.add(strip);
  }
  return { group, material, geometries };
}

export interface EclipseOverlayAssets {
  corona: THREE.Mesh;
  umbra: THREE.Mesh;
  coronaMat: THREE.MeshBasicMaterial;
  umbraMat: THREE.MeshBasicMaterial;
  geometry: THREE.PlaneGeometry;
  coronaTex: THREE.CanvasTexture;
  umbraTex: THREE.CanvasTexture;
}

export function createEclipseOverlay(): EclipseOverlayAssets {
  const geometry = new THREE.PlaneGeometry(1, 1);
  const coronaTex = createWeatherSpriteTexture('corona');
  const umbraTex = createWeatherSpriteTexture('umbra');

  const umbraMat = new THREE.MeshBasicMaterial({
    map: umbraTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    fog: false,
    depthWrite: false,
  });
  const umbra = new THREE.Mesh(geometry, umbraMat);
  umbra.position.set(13.8, 110.8, -234.5);
  umbra.lookAt(0, 14, 0);
  umbra.scale.set(56, 56, 1);
  umbra.frustumCulled = false;
  umbra.visible = false;
  umbra.renderOrder = -6;

  const coronaMat = new THREE.MeshBasicMaterial({
    map: coronaTex,
    color: 0xff4268,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    fog: false,
    depthWrite: false,
  });
  const corona = new THREE.Mesh(geometry, coronaMat);
  corona.position.set(13.6, 110.4, -233.2);
  corona.lookAt(0, 14, 0);
  corona.scale.set(164, 164, 1);
  corona.frustumCulled = false;
  corona.visible = false;
  corona.renderOrder = -6;

  return { corona, umbra, coronaMat, umbraMat, geometry, coronaTex, umbraTex };
}
