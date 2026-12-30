import * as THREE from 'three';
import { BIOMES, ELDER_SEALS, LANDMARKS, PLAYER_CONSTANTS, SHRINES } from '../config';
import { rollEnemyRelicDrop } from '../items';
import type { PlayerCallbacks } from '../player';
import { revealFogAround } from '../save';
import { rollEnemyWeaponDrop } from '../weapons';
import {
  NightEventSystem,
  type NightEventGuideTarget,
} from '../world/nightEvents';
import {
  handleJumpLandShockwave,
  handlePlungeLand,
  handleRollEndShockwave,
} from './combatLoop';
import { queueLevelUpBoon, spawnLootDrop } from './interactions';
import type { EngineContext } from './types';

const tmpFogTarget = new THREE.Color();

export function buildPlayerCallbacks(ctx: EngineContext): PlayerCallbacks {
  return {
    onFootstep: (surface, sprinting) => {
      if (ctx.mode === 'playing') {
        ctx.audio.playFootstep(surface, sprinting, ctx.player.position);
        ctx.locoVfx.spawnFootstepPuff(ctx.player.position, surface, sprinting);
      }
    },
    onSwing: (weaponClass, heavy, swing) => {
      ctx.audio.playSwing(weaponClass, heavy, swing.origin);
      ctx.vfx.spawnSlashArc(
        swing.origin,
        swing.forward,
        swing.reach,
        swing.color,
        heavy,
        swing.comboIndex
      );
      ctx.physics.onMeleeSwing(swing.origin, swing.forward, swing.reach, heavy);
    },
    onRollPhase: (phase, dir, surface) => {
      const inWater = surface === 'water';
      if (phase === 'launch') {
        ctx.audio.playRollStart(inWater, ctx.player.position);
      } else if (phase === 'land') {
        ctx.audio.playRollLand(inWater, ctx.player.position);
        handleRollEndShockwave(ctx);
      }
      ctx.locoVfx.spawnRollBurst(ctx.player.position, dir, surface, phase);
    },
    onJump: (surface) => {
      ctx.audio.playJumpHop(ctx.player.position);
      ctx.locoVfx.spawnJumpBurst(ctx.player.position, surface, false);
    },
    onLand: (surface, impactVel) => {
      if (impactVel > 6.5) {
        ctx.audio.playLandHeavy(surface === 'water', ctx.player.position);
      } else {
        ctx.audio.playFootstep(surface, true, ctx.player.position);
      }
      ctx.locoVfx.spawnJumpBurst(ctx.player.position, surface, true);
      handleJumpLandShockwave(ctx, impactVel);
    },
    onPlungeLand: (pos, damage, poise) => handlePlungeLand(ctx, pos, damage, poise),
    onLevelUp: (newLevel) => {
      ctx.audio.playLevelUp();
      ctx.vfx.spawnShockwave(ctx.player.position, 4.2, 0xd4a957);
      ctx.locoVfx.spawnActionBurst(ctx.player.position, 'soul');
      const unlocked = ctx.spells.syncUnlocks(
        newLevel,
        ctx.brokenSeals.size,
        ctx.defeatedBosses.size
      );
      if (unlocked.includes('blood_moon_judgment')) {
        ctx.hud.showToast('Unlocked Cursed Rite: Blood Moon Judgment!', '#d9265a');
      }
      ctx.hud.showRegionBanner(
        `LEVEL ${newLevel} ASCENDED`,
        'Claim a Cursed Boon & press [I] to spend your Soul Point'
      );
      queueLevelUpBoon(ctx);
    },
    onHomeward: () => {
      ctx.audio.playShrineKindle(ctx.player.position);
      ctx.respawnAtActiveShrine(false);
      ctx.hud.showToast('Returned to Sanctuary Hearth', '#d4a957');
    },
  };
}

export function createNightEventSystem(ctx: EngineContext): NightEventSystem {
  return new NightEventSystem(ctx.scene, ctx.terrain, {
    onAnnounce: (a) => {
      if (a.phase === 'start' || a.phase === 'complete') {
        ctx.hud.showRegionBanner(a.title.toUpperCase(), a.subtitle);
      } else {
        ctx.hud.showToast(a.subtitle, a.accentColor);
      }
    },
    onSpawnAmbush: (req) => {
      ctx.enemies.spawnAmbushPack(req.center, req.count, req.archetypes, req.radius);
    },
    onReward: (r) => {
      const xp = Math.round(r.xp * ctx.player.getComputedStats().xpMult);
      ctx.player.grantXp(xp);
      ctx.spells.addEssence(r.essence);
      ctx.hud.showToast(`${r.label}: +${xp} XP · +${r.essence} Essence`, '#7be4ff');
      if (ctx.lootRng.chance(r.bonusDropChance)) {
        const dropPos = new THREE.Vector3(r.position.x, r.position.y, r.position.z);
        const tier = BIOMES[r.biome]?.dangerTier ?? 1;
        if (r.preferredDropKind === 'weapon_or_relic') {
          if (ctx.lootRng.chance(0.55)) {
            spawnLootDrop(ctx, dropPos, { weapon: rollEnemyWeaponDrop(tier, ctx.lootRng) });
          } else {
            spawnLootDrop(ctx, dropPos, { relic: rollEnemyRelicDrop(tier, ctx.lootRng) });
          }
        } else if (r.preferredDropKind === 'relic_or_consumable' && ctx.lootRng.chance(0.45)) {
          spawnLootDrop(ctx, dropPos, { relic: rollEnemyRelicDrop(tier, ctx.lootRng) });
        } else {
          spawnLootDrop(ctx, dropPos, { consumable: { id: 'cracked_soul_vessel', count: 1 } });
        }
      }
    },
    onSfx: (sfx, pos) => {
      if (sfx === 'comet_impact' || sfx === 'pyre_erupt') ctx.audio.playBossShockwave(pos);
      else if (sfx === 'harvest' || sfx === 'wisp_arrive') ctx.audio.playPickup('rare', pos);
      else if (sfx === 'wisp_appear' || sfx === 'wisp_chime') ctx.audio.playMonolithHum(pos);
      else ctx.audio.playSealBreak(pos);
    },
  });
}

export function updateTitleCamera(ctx: EngineContext): void {
  const startShrine = SHRINES[0]!;
  const angle = ctx.elapsedSec * 0.14;
  const rad = 11.5;
  const camX = startShrine.x + Math.sin(angle) * rad;
  const camZ = startShrine.z + 3 + Math.cos(angle) * rad;
  const camY =
    ctx.terrain.getHeight(camX, camZ) + 4.4 + Math.sin(ctx.elapsedSec * 0.35) * 0.4;
  ctx.camera.position.set(camX, camY, camZ);
  const lookY = ctx.terrain.getHeight(startShrine.x, startShrine.z + 2) + 2.1;
  ctx.camera.lookAt(startShrine.x, lookY, startShrine.z + 2.5);
}

export function updateWorldAndAtmosphere(
  ctx: EngineContext,
  fog: THREE.FogExp2,
  ambientLight: THREE.AmbientLight,
  dt: number
): void {
  const px = ctx.player.position.x;
  const pz = ctx.player.position.z;

  // World, landmarks, NPCs, nocturnal sky drama & dynamic night events
  ctx.world.update(ctx.elapsedSec, dt, ctx.player.position);
  ctx.landmarks.update(dt, ctx.elapsedSec, ctx.player.position);
  ctx.npcs.update(dt, ctx.elapsedSec, ctx.player.position);
  ctx.skyEvents.update(
    dt,
    ctx.elapsedSec,
    ctx.player.position,
    ctx.brokenSeals.size,
    ctx.weather.getWeather() === 'blood_eclipse' ? 1 : 0
  );

  const guideTargets: NightEventGuideTarget[] = [
    ...ELDER_SEALS.map((s) => ({
      id: s.id,
      name: s.name,
      kind: 'elder_seal' as const,
      x: s.x,
      z: s.z,
      activated: ctx.brokenSeals.has(s.id),
    })),
    ...SHRINES.map((s) => ({
      id: s.id,
      name: s.name,
      kind: 'shrine' as const,
      x: s.x,
      z: s.z,
      activated: ctx.kindledShrines.has(s.id),
    })),
  ];
  ctx.nightEvents.update(dt, {
    playerPos: ctx.player.position,
    playerYaw: ctx.player.facingYaw,
    isDead: ctx.player.state.isDead,
    shrines: SHRINES,
    guideTargets,
  });

  // Fog-of-war + Weather + Rain spatial emitter
  revealFogAround(ctx.fogGrid, px, pz, 34);
  ctx.weather.update(dt, ctx.elapsedSec, ctx.player.position, ctx.currentBiome, {
    onThunder: (worldPos, heavy) => {
      ctx.audio.playThunder(worldPos, heavy ? 2 : 1);
      if (heavy) ctx.player.addCameraShake(0.11);
    },
    onWeatherChange: (kind, label) => {
      ctx.hud.showToast(
        `Night Sky Shifts: ${label}`,
        kind === 'blood_eclipse' ? '#f05460' : '#a9cce8'
      );
    },
  });

  const isStorm = ctx.weather.getWeather() === 'night_storm';
  ctx.audio.setWorldEmitterActive('emitter_weather_rain', isStorm);
  if (isStorm) {
    ctx.audio.spatial.updateEmitterPosition('emitter_weather_rain', {
      x: px,
      y: ctx.player.position.y + 8,
      z: pz,
    });
  }

  // Smooth biome + weather fog blending
  const atmo = ctx.terrain.getBlendedAtmosphere(px, pz);
  const wt = ctx.weather.getFogTintOffset();
  const blend = Math.min(1, dt * 1.8);
  tmpFogTarget.setRGB(
    Math.max(0, Math.min(1, atmo.fogColor.r + wt.r)),
    Math.max(0, Math.min(1, atmo.fogColor.g + wt.g)),
    Math.max(0, Math.min(1, atmo.fogColor.b + wt.b))
  );
  fog.color.lerp(tmpFogTarget, blend);
  fog.density += (atmo.fogDensity * wt.densityMult - fog.density) * blend;
  if (ctx.scene.background instanceof THREE.Color) {
    ctx.scene.background.copy(fog.color);
  }
  ambientLight.color.lerp(atmo.ambientColor, blend);

  // Biome & landmark discovery XP
  const biome = ctx.terrain.getBiome(px, pz);
  if (biome !== ctx.currentBiome) {
    ctx.currentBiome = biome;
    const meta = BIOMES[biome];
    if (!ctx.discoveredBiomes.has(biome)) {
      ctx.discoveredBiomes.add(biome);
      ctx.player.grantXp(60);
      ctx.hud.showRegionBanner(meta.name, `${meta.subtitle} — Discovered (+60 XP)`);
    } else if (ctx.lastRegionBannerBiome !== biome) {
      ctx.hud.showRegionBanner(meta.name, meta.subtitle);
    }
    ctx.lastRegionBannerBiome = biome;
  }

  for (const lm of LANDMARKS) {
    if (ctx.discoveredLandmarks.has(lm.id)) continue;
    const dx = px - lm.x;
    const dz = pz - lm.z;
    if (dx * dx + dz * dz <= lm.radius * lm.radius) {
      ctx.discoveredLandmarks.add(lm.id);
      ctx.player.grantXp(45);
      ctx.hud.showToast(`Discovered ${lm.name} (+45 XP)`, '#d4a957');
    }
  }

  // Ambient soundscape + Adaptive Gothic Soundtrack
  const activeBoss =
    ctx.enemies.getActiveBossHud(ctx.player.position) ??
    ctx.horrors.getActiveBossHud(ctx.player.position);
  if (activeBoss) ctx.encounteredBestiary.add(activeBoss.id);
  const nearby = ctx.enemies.getNearbyEnemyBars(ctx.player.position, 22);
  const shrine0 = SHRINES[0]!;
  const inSafeZone =
    ctx.currentBiome === 'lantern_clearing' &&
    Math.hypot(px - shrine0.x, pz - shrine0.z) < 28;

  ctx.audio.updateAmbient(ctx.currentBiome, activeBoss !== null, dt);
  ctx.adaptiveMusic.update(dt, {
    inSafeZone,
    inCombat: nearby.length > 0 || ctx.combo.count > 0,
    bossActive: activeBoss !== null,
    bloodMoon: ctx.weather.getWeather() === 'blood_eclipse',
    paused: false,
  });
}

const tmpCamPos = new THREE.Vector3();
const tmpFwd = new THREE.Vector3();
const tmpListenerPos = new THREE.Vector3();
const tmpCamUp = new THREE.Vector3(0, 1, 0);

export function syncAudioListenerPose(ctx: EngineContext, dt = 0): void {
  ctx.camera.getWorldPosition(tmpCamPos);
  ctx.camera.getWorldDirection(tmpFwd);
  // 3rd-person HRTF listener tracks near knight's head (lerped 0.25 toward camera)
  if (ctx.player.state.firstPerson) {
    tmpListenerPos.copy(tmpCamPos);
  } else {
    tmpListenerPos
      .set(ctx.player.position.x, ctx.player.position.y + 1.55, ctx.player.position.z)
      .lerp(tmpCamPos, 0.25);
  }
  ctx.audio.updateListener(tmpListenerPos, tmpFwd, tmpCamUp);
  if (dt > 0) ctx.audio.updateWorldEmitters(tmpListenerPos, dt);
}

export function refreshLockedTarget(ctx: EngineContext): void {
  if (!ctx.player.lockedTarget) return;
  const maxDist = PLAYER_CONSTANTS.lockOnRange + 6;
  const targetPos = ctx.enemies.getEnemyPosition(ctx.player.lockedTarget.id);
  if (
    targetPos &&
    targetPos.alive &&
    targetPos.position.distanceTo(ctx.player.position) <= maxDist
  ) {
    ctx.player.lockedTarget.position.copy(targetPos.position);
    ctx.player.lockedTarget.heightOffset = targetPos.heightOffset;
    return;
  }
  const horror = ctx.horrors
    .getLockOnCandidates(ctx.player.position, maxDist)
    .find((h) => h.id === ctx.player.lockedTarget?.id);
  if (horror) {
    ctx.player.lockedTarget.position.copy(horror.position);
    ctx.player.lockedTarget.heightOffset = horror.heightOffset;
    ctx.lockedTargetName = horror.name;
    return;
  }
  ctx.player.setLockedTarget(null);
  ctx.lockedTargetName = '';
}

export function disposeEngineSubsystems(ctx: EngineContext): void {
  ctx.adaptiveMusic.dispose();
  ctx.physics.dispose();
  ctx.weather.dispose();
  ctx.landmarks.dispose();
  ctx.skyEvents.dispose();
  ctx.nightEvents.dispose();
  ctx.destructibles.dispose();
  ctx.traps.dispose();
  ctx.horrors.dispose();
  ctx.npcs.dispose();
  ctx.spells.dispose();
  ctx.npcModal.destroy();
  ctx.bestiaryModal.dispose();
  ctx.boonDraftModal.dispose();
  ctx.combatJuiceHud.dispose();
  ctx.hud.dispose();
  ctx.titleScreen.dispose();
  ctx.locoVfx.dispose();
  ctx.vfx.dispose();
  ctx.player.dispose();
  ctx.ps1Renderer.dispose();
}
