import * as THREE from 'three';
import type { BiomeId } from '../types';
import { LightningVfx } from './lightningVfx';
import {
  WEATHER_PROFILES,
  createEclipseOverlay,
  createParticleVolume,
  createRainVolume,
  createStormCloudRing,
  pickNextWeather,
  randRange,
  wrapToroidal,
  wrapVertical,
  type EclipseOverlayAssets,
  type FogTintOffset,
  type ParticleVolumeAssets,
  type RainVolumeAssets,
  type StormCloudRingAssets,
  type WeatherCallbacks,
  type WeatherKind,
} from './weatherTypes';

export type { FogTintOffset, WeatherCallbacks, WeatherKind } from './weatherTypes';

const RAIN_COUNT = 600;
const RAIN_BOX_XZ = 58;
const RAIN_HALF_XZ = RAIN_BOX_XZ * 0.5;
const RAIN_BOX_Y = 34;

const ASH_SNOW_COUNT = 450;
const ASH_BOX_XZ = 64;
const ASH_HALF_XZ = ASH_BOX_XZ * 0.5;
const ASH_BOX_Y = 30;

const BLOOD_EMBER_COUNT = 280;
const EMBER_BOX_XZ = 68;
const EMBER_HALF_XZ = EMBER_BOX_XZ * 0.5;
const EMBER_BOX_Y = 32;

/**
 * Dynamic nocturnal PS1/PS2 weather & Blood-Moon atmosphere controller for
 * ELDERMIRE: NIGHT OF ASH.
 */
export class WeatherSystem {
  private readonly scene: THREE.Scene;
  private readonly root: THREE.Group;
  private readonly skyGroup: THREE.Group;
  private readonly lightning: LightningVfx;

  private readonly rain: RainVolumeAssets;
  private readonly ash: ParticleVolumeAssets;
  private readonly embers: ParticleVolumeAssets;
  private readonly clouds: StormCloudRingAssets;
  private readonly eclipse: EclipseOverlayAssets;

  private currentWeather: WeatherKind = 'moonlit_mist';
  private brokenSealsCount = 0;
  private cycleTimerSec = randRange(75, 108);
  private lastBiome: BiomeId | null = null;
  private pendingNotify = false;
  private volumesCentered = false;
  private disposed = false;

  private rainWeight = 0;
  private ashSnowWeight = 0;
  private bloodEmberWeight = 0;
  private cloudOpacity = WEATHER_PROFILES.moonlit_mist.cloudOpacity;
  private cloudSpeed = WEATHER_PROFILES.moonlit_mist.cloudSpeed;
  private eclipseWeight = 0;
  private stormWeight = 0;
  private windX = WEATHER_PROFILES.moonlit_mist.windX;
  private windZ = WEATHER_PROFILES.moonlit_mist.windZ;
  private windGustAmp = WEATHER_PROFILES.moonlit_mist.windGustAmp;

  private fogTintR = WEATHER_PROFILES.moonlit_mist.fogTint.r;
  private fogTintG = WEATHER_PROFILES.moonlit_mist.fogTint.g;
  private fogTintB = WEATHER_PROFILES.moonlit_mist.fogTint.b;
  private fogDensityMult = WEATHER_PROFILES.moonlit_mist.fogTint.densityMult;

  private readonly curCloudColor = new THREE.Color(WEATHER_PROFILES.moonlit_mist.cloudColor);
  private readonly targetCloudColor = new THREE.Color(WEATHER_PROFILES.moonlit_mist.cloudColor);
  private readonly tmpCloudFlash = new THREE.Color();
  private readonly fogTintOut: FogTintOffset = { r: 0, g: 0, b: 0, densityMult: 1 };

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'dynamic-weather-root';
    this.scene.add(this.root);

    this.skyGroup = new THREE.Group();
    this.skyGroup.name = 'weather-sky-overlay';
    this.root.add(this.skyGroup);

    this.lightning = new LightningVfx(scene);
    this.rain = createRainVolume(RAIN_COUNT, RAIN_HALF_XZ, RAIN_BOX_Y);
    this.ash = createParticleVolume('ash', ASH_SNOW_COUNT, ASH_HALF_XZ, ASH_BOX_Y);
    this.embers = createParticleVolume('blood', BLOOD_EMBER_COUNT, EMBER_HALF_XZ, EMBER_BOX_Y);
    this.clouds = createStormCloudRing(WEATHER_PROFILES.moonlit_mist.cloudColor, this.cloudOpacity);
    this.eclipse = createEclipseOverlay();

    this.root.add(this.rain.lines, this.ash.points, this.embers.points);
    this.skyGroup.add(this.clouds.group, this.eclipse.umbra, this.eclipse.corona);
  }

  public setBrokenSealsCount(count: number): void {
    const clamped = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
    const prev = this.brokenSealsCount;
    this.brokenSealsCount = clamped;

    if (clamped >= 2 && prev < clamped && this.currentWeather !== 'blood_eclipse') {
      this.transitionTo('blood_eclipse');
    } else if (clamped === 1 && prev === 0 && this.currentWeather === 'moonlit_mist') {
      this.cycleTimerSec = Math.min(this.cycleTimerSec, 16);
    } else if (
      clamped < 2 &&
      prev >= 2 &&
      this.currentWeather === 'blood_eclipse' &&
      this.lastBiome !== 'obsidian_citadel'
    ) {
      this.transitionTo('moonlit_mist');
    }
  }

  public setWeather(kind: WeatherKind): void {
    this.transitionTo(kind);
  }

  public getWeather(): WeatherKind {
    return this.currentWeather;
  }

  public getWeatherLabel(): string {
    return WEATHER_PROFILES[this.currentWeather].label;
  }

  public getFogTintOffset(): FogTintOffset {
    const flash = this.lightning.getFlashIntensity();
    const fc = this.lightning.getFlashColor();
    this.fogTintOut.r = this.fogTintR + flash * fc.r * 0.11;
    this.fogTintOut.g = this.fogTintG + flash * fc.g * 0.125;
    this.fogTintOut.b = this.fogTintB + flash * fc.b * 0.16;
    this.fogTintOut.densityMult = Math.max(0.75, this.fogDensityMult - flash * 0.12);
    return this.fogTintOut;
  }

  public update(
    dt: number,
    timeSec: number,
    playerPos: THREE.Vector3,
    biome: BiomeId,
    callbacks: WeatherCallbacks = {},
  ): void {
    if (this.disposed) return;
    const safeDt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0;
    const safeTime = Number.isFinite(timeSec) ? timeSec : 0;

    if (!this.volumesCentered) {
      this.recenterVolumes(playerPos);
      this.volumesCentered = true;
    }

    if (biome !== this.lastBiome) {
      this.lastBiome = biome;
      if (
        biome === 'obsidian_citadel' &&
        (this.currentWeather === 'moonlit_mist' || this.currentWeather === 'night_storm')
      ) {
        this.cycleTimerSec = Math.min(this.cycleTimerSec, this.brokenSealsCount >= 2 ? 6.5 : 12.0);
      }
    }

    this.cycleTimerSec -= safeDt;
    if (this.cycleTimerSec <= 0) {
      this.transitionTo(pickNextWeather(this.currentWeather, biome, this.brokenSealsCount, Math.random));
    }

    if (this.pendingNotify) {
      this.pendingNotify = false;
      callbacks.onWeatherChange?.(this.currentWeather, WEATHER_PROFILES[this.currentWeather].label);
    }

    const p = WEATHER_PROFILES[this.currentWeather];
    const blend = 1 - Math.exp(-safeDt * 0.36);

    this.rainWeight += (p.rainWeight - this.rainWeight) * blend;
    this.ashSnowWeight += (p.ashSnowWeight - this.ashSnowWeight) * blend;
    this.bloodEmberWeight += (p.bloodEmberWeight - this.bloodEmberWeight) * blend;
    this.cloudOpacity += (p.cloudOpacity - this.cloudOpacity) * blend;
    this.cloudSpeed += (p.cloudSpeed - this.cloudSpeed) * blend;
    this.eclipseWeight += (p.eclipseWeight - this.eclipseWeight) * blend;
    this.stormWeight += (p.stormWeight - this.stormWeight) * blend;
    this.windX += (p.windX - this.windX) * blend;
    this.windZ += (p.windZ - this.windZ) * blend;
    this.windGustAmp += (p.windGustAmp - this.windGustAmp) * blend;

    const ePulse = this.eclipseWeight > 0.05 ? Math.sin(safeTime * 0.55) * 0.004 * this.eclipseWeight : 0;
    this.fogTintR += (p.fogTint.r + ePulse - this.fogTintR) * blend;
    this.fogTintG += (p.fogTint.g - this.fogTintG) * blend;
    this.fogTintB += (p.fogTint.b + ePulse * 0.45 - this.fogTintB) * blend;
    this.fogDensityMult += (p.fogTint.densityMult - this.fogDensityMult) * blend;

    this.targetCloudColor.setHex(p.cloudColor);
    this.curCloudColor.lerp(this.targetCloudColor, blend);

    // Lightning bolts, silhouette flash light & delayed 3D thunder
    this.lightning.update(safeDt, playerPos, this.stormWeight, this.eclipseWeight, callbacks.onThunder);
    const flash = this.lightning.getFlashIntensity();

    // Sky-tracking storm clouds & Blood Moon Eclipse corona
    this.skyGroup.position.set(playerPos.x, 0, playerPos.z);
    this.clouds.group.rotation.y += safeDt * this.cloudSpeed;
    this.tmpCloudFlash.copy(this.curCloudColor);
    if (flash > 0.01) this.tmpCloudFlash.lerp(this.lightning.getFlashColor(), flash * 0.52);
    this.clouds.material.color.copy(this.tmpCloudFlash);
    this.clouds.material.opacity = this.cloudOpacity + flash * 0.14;
    this.clouds.group.visible = this.clouds.material.opacity > 0.02;

    const showEclipse = this.eclipseWeight > 0.02;
    this.eclipse.corona.visible = showEclipse;
    this.eclipse.umbra.visible = showEclipse;
    if (showEclipse) {
      const s = 164 * (1 + Math.sin(safeTime * 1.15) * 0.055);
      this.eclipse.corona.scale.set(s, s, 1);
      this.eclipse.coronaMat.opacity = Math.min(
        0.92,
        this.eclipseWeight * (0.76 + Math.sin(safeTime * 0.85) * 0.1),
      );
      this.eclipse.umbraMat.opacity = Math.min(0.72, this.eclipseWeight * 0.68);
    }

    const gust = Math.sin(safeTime * 0.62) * 0.65 + Math.cos(safeTime * 1.43) * 0.35;
    const wx = this.windX + gust * this.windGustAmp;
    const wz = this.windZ + Math.cos(safeTime * 0.51) * this.windGustAmp * 0.6;

    this.updateRain(safeDt, playerPos, wx, wz, flash);
    this.updateAshSnow(safeDt, safeTime, playerPos, wx, wz);
    this.updateBloodEmbers(safeDt, safeTime, playerPos, wx, wz);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.lightning.dispose();
    this.rain.geo.dispose();
    this.rain.mat.dispose();
    this.ash.geo.dispose();
    this.ash.mat.dispose();
    this.ash.tex.dispose();
    this.embers.geo.dispose();
    this.embers.mat.dispose();
    this.embers.tex.dispose();
    for (let i = 0; i < this.clouds.geometries.length; i++) {
      this.clouds.geometries[i]!.dispose();
    }
    this.clouds.material.dispose();
    this.eclipse.geometry.dispose();
    this.eclipse.coronaMat.dispose();
    this.eclipse.umbraMat.dispose();
    this.eclipse.coronaTex.dispose();
    this.eclipse.umbraTex.dispose();
    this.scene.remove(this.root);
  }

  private transitionTo(next: WeatherKind): void {
    const changed = next !== this.currentWeather;
    this.currentWeather = next;
    const p = WEATHER_PROFILES[next];
    this.cycleTimerSec = randRange(p.minDurationSec, p.maxDurationSec);
    if (changed) this.pendingNotify = true;
  }

  private recenterVolumes(p: THREE.Vector3): void {
    for (let i = 0; i < RAIN_COUNT; i++) {
      this.rain.x[i] = p.x + randRange(-RAIN_HALF_XZ, RAIN_HALF_XZ);
      this.rain.y[i] = p.y + randRange(-4, RAIN_BOX_Y - 4);
      this.rain.z[i] = p.z + randRange(-RAIN_HALF_XZ, RAIN_HALF_XZ);
    }
    for (let i = 0; i < ASH_SNOW_COUNT; i++) {
      this.ash.x[i] = p.x + randRange(-ASH_HALF_XZ, ASH_HALF_XZ);
      this.ash.y[i] = p.y + randRange(-3, ASH_BOX_Y - 3);
      this.ash.z[i] = p.z + randRange(-ASH_HALF_XZ, ASH_HALF_XZ);
    }
    for (let i = 0; i < BLOOD_EMBER_COUNT; i++) {
      this.embers.x[i] = p.x + randRange(-EMBER_HALF_XZ, EMBER_HALF_XZ);
      this.embers.y[i] = p.y + randRange(-2, EMBER_BOX_Y - 2);
      this.embers.z[i] = p.z + randRange(-EMBER_HALF_XZ, EMBER_HALF_XZ);
    }
  }

  private updateRain(dt: number, playerPos: THREE.Vector3, wx: number, wz: number, flash: number): void {
    if (this.rainWeight < 0.015) {
      this.rain.lines.visible = false;
      return;
    }
    this.rain.lines.visible = true;
    this.rain.mat.opacity = Math.min(0.86, this.rainWeight * (0.56 + flash * 0.34));

    const px = playerPos.x, minY = playerPos.y - 4, pz = playerPos.z;
    const { pos, x: rx, y: ry, z: rz, speed, len } = this.rain;
    for (let i = 0; i < RAIN_COUNT; i++) {
      const spd = speed[i]!;
      const x = wrapToroidal(rx[i]! + wx * dt, px, RAIN_BOX_XZ, RAIN_HALF_XZ);
      const z = wrapToroidal(rz[i]! + wz * dt, pz, RAIN_BOX_XZ, RAIN_HALF_XZ);
      const y = wrapVertical(ry[i]! - spd * dt, minY, RAIN_BOX_Y);
      rx[i] = x; ry[i] = y; rz[i] = z;

      const inv = len[i]! / spd;
      const idx = i * 6;
      pos[idx] = x - wx * inv;
      pos[idx + 1] = y + spd * inv;
      pos[idx + 2] = z - wz * inv;
      pos[idx + 3] = x;
      pos[idx + 4] = y;
      pos[idx + 5] = z;
    }
    (this.rain.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  private updateAshSnow(dt: number, timeSec: number, playerPos: THREE.Vector3, wx: number, wz: number): void {
    if (this.ashSnowWeight < 0.015) {
      this.ash.points.visible = false;
      return;
    }
    this.ash.points.visible = true;
    this.ash.mat.opacity = Math.min(0.84, this.ashSnowWeight * 0.78);

    const px = playerPos.x, minY = playerPos.y - 3, pz = playerPos.z;
    const { pos, x: ax, y: ay, z: az, velY, phase, swirl } = this.ash;
    for (let i = 0; i < ASH_SNOW_COUNT; i++) {
      const ph = phase[i]!, sw = swirl[i]!;
      const dx = wx * 0.55 + Math.sin(timeSec * 0.9 + ph) * sw;
      const dz = wz * 0.55 + Math.cos(timeSec * 0.78 + ph * 1.3) * sw;
      const x = wrapToroidal(ax[i]! + dx * dt, px, ASH_BOX_XZ, ASH_HALF_XZ);
      const z = wrapToroidal(az[i]! + dz * dt, pz, ASH_BOX_XZ, ASH_HALF_XZ);
      const y = wrapVertical(ay[i]! - velY[i]! * dt, minY, ASH_BOX_Y);
      ax[i] = x; ay[i] = y; az[i] = z;

      const idx = i * 3;
      pos[idx] = x; pos[idx + 1] = y; pos[idx + 2] = z;
    }
    (this.ash.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  private updateBloodEmbers(dt: number, timeSec: number, playerPos: THREE.Vector3, wx: number, wz: number): void {
    if (this.bloodEmberWeight < 0.015) {
      this.embers.points.visible = false;
      return;
    }
    this.embers.points.visible = true;
    this.embers.mat.opacity = Math.min(
      0.9,
      this.bloodEmberWeight * (0.74 + Math.sin(timeSec * 1.8) * 0.1),
    );

    const px = playerPos.x, minY = playerPos.y - 2, pz = playerPos.z;
    const { pos, x: ex, y: ey, z: ez, velY, phase, swirl } = this.embers;
    for (let i = 0; i < BLOOD_EMBER_COUNT; i++) {
      const ph = phase[i]!, sw = swirl[i]!;
      const dx = wx * 0.35 + Math.cos(timeSec * 1.35 + ph) * sw;
      const dz = wz * 0.35 + Math.sin(timeSec * 1.15 + ph * 1.2) * sw;
      const x = wrapToroidal(ex[i]! + dx * dt, px, EMBER_BOX_XZ, EMBER_HALF_XZ);
      const z = wrapToroidal(ez[i]! + dz * dt, pz, EMBER_BOX_XZ, EMBER_HALF_XZ);
      const y = wrapVertical(ey[i]! + velY[i]! * dt, minY, EMBER_BOX_Y);
      ex[i] = x; ey[i] = y; ez[i] = z;

      const idx = i * 3;
      pos[idx] = x; pos[idx + 1] = y; pos[idx + 2] = z;
    }
    (this.embers.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }
}
