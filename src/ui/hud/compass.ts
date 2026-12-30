import { BIOMES } from '../../game/config';
import type { BiomeId, ElderSealInfo, ShrineInfo } from '../../game/types';
import { COMPASS_HALF_FOV, clamp, createEl, wrapAngle, type HudDomRefs } from './types';

export class HudCompassUpdater {
  private readonly compassMarkers = new Map<string, HTMLDivElement>();
  private lastBiome: BiomeId | null = null;
  private lastSealsKey = '';

  public updateCompass(
    dom: HudDomRefs,
    playerYaw: number,
    playerPos: { x: number; z: number },
    shrines: ShrineInfo[],
    elderSeals: ElderSealInfo[]
  ): void {
    // In Three.js Y-up, yaw=0 faces North (-Z); clockwise compass heading = -playerYaw
    const heading = -playerYaw;

    for (let i = 0; i < dom.cardinalNodes.length; i++) {
      const c = dom.cardinalNodes[i];
      const delta = wrapAngle(c.bearing - heading);
      if (Math.abs(delta) > COMPASS_HALF_FOV) {
        c.el.style.display = 'none';
      } else {
        const pct = 50 + (delta / COMPASS_HALF_FOV) * 50;
        c.el.style.display = '';
        c.el.style.left = `${pct.toFixed(2)}%`;
      }
    }

    const seenMarkerIds = new Set<string>();

    // Elder Seals (always guide the Cursed Knight toward unbroken seals)
    for (let i = 0; i < elderSeals.length; i++) {
      const seal = elderSeals[i];
      const key = `seal:${seal.id}`;
      seenMarkerIds.add(key);

      let marker = this.compassMarkers.get(key);
      if (!marker) {
        marker = createEl('div', 'hud-compass-marker marker-seal', '✦');
        marker.title = seal.name;
        dom.compassTrackEl.appendChild(marker);
        this.compassMarkers.set(key, marker);
      }

      marker.classList.toggle('is-broken', seal.broken);
      if (seal.broken) {
        marker.style.display = 'none';
        continue;
      }

      const dx = seal.x - playerPos.x;
      const dz = seal.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 5) {
        marker.style.display = 'none';
        continue;
      }

      const bearing = Math.atan2(dx, -dz);
      const delta = wrapAngle(bearing - heading);
      if (Math.abs(delta) > COMPASS_HALF_FOV) {
        marker.style.display = 'none';
      } else {
        const pct = 50 + (delta / COMPASS_HALF_FOV) * 50;
        marker.style.display = '';
        marker.style.left = `${pct.toFixed(2)}%`;
        marker.style.opacity = clamp(1.15 - dist / 420, 0.52, 1).toFixed(2);
      }
    }

    // Sanctuary Shrines (nearby within 165 world units, or kindled shrines within 240)
    for (let i = 0; i < shrines.length; i++) {
      const shrine = shrines[i];
      const key = `shrine:${shrine.id}`;
      seenMarkerIds.add(key);

      let marker = this.compassMarkers.get(key);
      if (!marker) {
        marker = createEl('div', 'hud-compass-marker marker-shrine', '❖');
        marker.title = shrine.name;
        dom.compassTrackEl.appendChild(marker);
        this.compassMarkers.set(key, marker);
      }

      marker.classList.toggle('is-unlit', !shrine.kindled);

      const dx = shrine.x - playerPos.x;
      const dz = shrine.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      const maxRange = shrine.kindled ? 240 : 165;
      if (dist < 5 || dist > maxRange) {
        marker.style.display = 'none';
        continue;
      }

      const bearing = Math.atan2(dx, -dz);
      const delta = wrapAngle(bearing - heading);
      if (Math.abs(delta) > COMPASS_HALF_FOV) {
        marker.style.display = 'none';
      } else {
        const pct = 50 + (delta / COMPASS_HALF_FOV) * 50;
        marker.style.display = '';
        marker.style.left = `${pct.toFixed(2)}%`;
        marker.style.opacity = clamp(1.1 - dist / maxRange, 0.35, 1).toFixed(2);
      }
    }

    // Clean up any stale markers if arrays shrank
    for (const [key, marker] of this.compassMarkers.entries()) {
      if (!seenMarkerIds.has(key)) {
        marker.remove();
        this.compassMarkers.delete(key);
      }
    }
  }

  public updateBiomeAndSeals(
    dom: HudDomRefs,
    biome: BiomeId,
    broken: number,
    total: number
  ): void {
    if (biome !== this.lastBiome) {
      this.lastBiome = biome;
      const meta = BIOMES[biome];
      dom.biomeNameEl.textContent = meta ? meta.name : biome;
    }

    const sealsKey = `${broken}/${total}`;
    if (sealsKey !== this.lastSealsKey) {
      this.lastSealsKey = sealsKey;
      dom.sealsCounterEl.textContent = `Seals Broken: ${broken} / ${total}`;
      dom.sealsCounterEl.classList.toggle('all-broken', total > 0 && broken >= total);
    }
  }
}
