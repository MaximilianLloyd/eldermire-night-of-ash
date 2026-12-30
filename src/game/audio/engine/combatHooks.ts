import type { EnemyArchetypeId, SurfaceType, WeaponClass } from '../../types';
import type { SpatialAudioEngine, SpatialPlayOptions, Vec3Like } from '../../spatialAudio';
import { FOOTSTEP_SURFACE_VOLUMES, HEAVY_WEAPON_CLASSES } from './biomeProfiles';
import { synthFootstep, synthWeaponSwing } from './synthCombatA';
import { synthHit, synthParry, synthPlayerHit } from './synthCombatImpact';
import {
  synthBlock,
  synthBossRoar,
  synthDodge,
  synthEnemyDeath,
  synthEnemyGrowl,
} from './synthCombatB';
import {
  synthDodgeGraze,
  synthEnemyFootstep,
  synthEnemySwing,
  synthEnemyTelegraph,
  synthRiposteBoom,
  synthSpellCast,
} from './synthCombatExpansion';
import type { SpellSfxId, SynthRuntime } from './types';

export interface AudioDispatchHost {
  spatial: SpatialAudioEngine;
  runtime: SynthRuntime;
  isMenuDucked(): boolean;
  playSfx(sfxId: string, pos: Vec3Like | undefined, opts: SpatialPlayOptions): boolean;
  playExpansionSfx(sfxId: string, pos: Vec3Like | undefined, opts: SpatialPlayOptions): boolean;
}

export function dispatchFootstep(
  host: AudioDispatchHost,
  surface: SurfaceType,
  sprinting: boolean,
  variant: number,
  pos?: Vec3Like
): void {
  const sfxId = `footstep_${surface}_${variant + 1}`;
  const cal = FOOTSTEP_SURFACE_VOLUMES[surface] ?? FOOTSTEP_SURFACE_VOLUMES.dirt;
  const vol = sprinting ? cal.sprint : cal.walk;
  const pitch = sprinting ? 1.07 : 0.98;
  const played = host.playSfx(sfxId, pos, {
    volume: vol,
    pitch,
    pitchJitter: 0.09,
    refDistance: 4,
    maxDistance: 24,
    reverbSend: surface === 'stone' ? 0.22 : 0.08,
  });
  if (played) {
    if (sprinting && Math.random() < 0.35) {
      host.spatial.playNonSpatial('armor_clink', { volume: 0.2, pitchJitter: 0.12, reverbSend: 0.1 });
    }
    return;
  }
  synthFootstep(host.runtime, surface, sprinting);
}

export function dispatchWeaponSwing(
  host: AudioDispatchHost,
  weaponClass: WeaponClass,
  heavy: boolean,
  pos?: Vec3Like
): void {
  const classSfxId = `swing_${weaponClass}`;
  if (heavy) {
    const playedClass = host.playSfx(classSfxId, pos, {
      volume: 0.84,
      pitch: 0.8,
      pitchJitter: 0.06,
      refDistance: 5.5,
      maxDistance: 36,
      reverbSend: 0.2,
    });
    if (playedClass) {
      const isHeavyClass = HEAVY_WEAPON_CLASSES.has(weaponClass);
      host.playSfx('swing_heavy', pos, {
        volume: isHeavyClass ? 0.3 : 0.16,
        pitch: isHeavyClass ? 0.9 : 1.04,
        pitchJitter: 0.05,
        refDistance: 5.5,
        maxDistance: 36,
        reverbSend: 0.18,
      });
      return;
    }
    if (
      host.playSfx('swing_heavy', pos, {
        volume: 0.84,
        pitchJitter: 0.06,
        refDistance: 5.5,
        maxDistance: 36,
        reverbSend: 0.2,
      })
    ) {
      return;
    }
  } else if (
    host.playSfx(classSfxId, pos, {
      volume: 0.72,
      pitchJitter: 0.07,
      refDistance: 5,
      maxDistance: 32,
      reverbSend: 0.16,
    })
  ) {
    return;
  }

  synthWeaponSwing(host.runtime, weaponClass, heavy);
}

export function dispatchHit(
  host: AudioDispatchHost,
  heavy: boolean,
  isCrit: boolean,
  isUndead: boolean,
  pos?: Vec3Like
): void {
  const sfxId = isCrit ? 'hit_crit' : heavy ? 'hit_heavy' : isUndead ? 'hit_bone' : 'hit_flesh';
  const vol = isCrit ? 0.92 : heavy ? 0.86 : 0.76;
  if (host.playSfx(sfxId, pos, { volume: vol, pitchJitter: 0.08, refDistance: 6, maxDistance: 42, reverbSend: 0.2 })) {
    return;
  }
  synthHit(host.runtime, heavy, isCrit);
}

export function dispatchPlayerHit(host: AudioDispatchHost, pos?: Vec3Like): void {
  if (host.playSfx('player_hit', pos, { volume: 0.88, pitchJitter: 0.06, refDistance: 5, maxDistance: 30, reverbSend: 0.18 })) {
    return;
  }
  synthPlayerHit(host.runtime);
}

export function dispatchParry(host: AudioDispatchHost, pos?: Vec3Like): void {
  if (host.playSfx('parry_clang', pos, { volume: 0.96, pitchJitter: 0.04, refDistance: 8, maxDistance: 52, reverbSend: 0.36 })) {
    return;
  }
  synthParry(host.runtime);
}

export function dispatchBlock(host: AudioDispatchHost, pos?: Vec3Like): void {
  if (host.playSfx('shield_block', pos, { volume: 0.82, pitchJitter: 0.07, refDistance: 6, maxDistance: 36, reverbSend: 0.2 })) {
    return;
  }
  synthBlock(host.runtime);
}

export function dispatchDodge(host: AudioDispatchHost, pos?: Vec3Like): void {
  if (host.playSfx('roll_start', pos, { volume: 0.7, pitchJitter: 0.08, refDistance: 5, maxDistance: 28, reverbSend: 0.14 })) {
    return;
  }
  synthDodge(host.runtime);
}

export function dispatchDodgeGraze(host: AudioDispatchHost, pos?: Vec3Like): void {
  if (
    host.spatial.hasBuffer('dodge_graze') &&
    host.playSfx('dodge_graze', pos, { volume: 0.84, pitchJitter: 0.05, refDistance: 6, maxDistance: 32, reverbSend: 0.26 })
  ) {
    return;
  }
  synthDodgeGraze(host.runtime, pos);
}

export function dispatchRiposteBoom(host: AudioDispatchHost, pos?: Vec3Like): void {
  if (
    host.playExpansionSfx('riposte_boom', pos, {
      volume: 0.98,
      pitchJitter: 0.03,
      refDistance: 10,
      maxDistance: 68,
      rolloffFactor: 1.2,
      reverbSend: 0.42,
    })
  ) {
    return;
  }
  synthRiposteBoom(host.runtime, pos);
}

export function dispatchEnemyTelegraph(
  host: AudioDispatchHost,
  pos: Vec3Like | undefined,
  unblockable: boolean,
  isBoss: boolean
): void {
  const sfxId = unblockable ? 'enemy_telegraph_unblockable' : 'enemy_telegraph';
  if (
    host.spatial.hasBuffer(sfxId) &&
    host.playSfx(sfxId, pos, {
      volume: isBoss ? 0.9 : 0.78,
      pitch: isBoss ? 0.84 : 1.0,
      pitchJitter: 0.05,
      refDistance: isBoss ? 12 : 7,
      maxDistance: isBoss ? 72 : 44,
      rolloffFactor: 1.25,
      reverbSend: 0.3,
    })
  ) {
    return;
  }
  synthEnemyTelegraph(host.runtime, pos, unblockable, isBoss);
}

export function dispatchEnemySwing(
  host: AudioDispatchHost,
  pos: Vec3Like | undefined,
  isBoss: boolean,
  heavy: boolean
): void {
  const sfxId = isBoss ? 'swing_greatsword' : heavy ? 'swing_heavy' : 'swing_axe';
  const pitch = isBoss ? (heavy ? 0.62 : 0.72) : heavy ? 0.84 : 0.98;
  const played = host.playSfx(sfxId, pos, {
    volume: isBoss ? (heavy ? 0.9 : 0.82) : heavy ? 0.76 : 0.66,
    pitch,
    pitchJitter: 0.07,
    refDistance: isBoss ? 10 : 6,
    maxDistance: isBoss ? 68 : 42,
    rolloffFactor: isBoss ? 1.2 : 1.35,
    reverbSend: isBoss ? 0.3 : 0.18,
  });
  if (played) {
    if (isBoss && heavy) {
      host.playSfx('swing_heavy', pos, {
        volume: 0.28,
        pitch: 0.66,
        pitchJitter: 0.05,
        refDistance: 10,
        maxDistance: 68,
        rolloffFactor: 1.2,
        reverbSend: 0.26,
      });
    }
    return;
  }
  synthEnemySwing(host.runtime, pos, isBoss, heavy);
}

export function dispatchEnemyFootstep(
  host: AudioDispatchHost,
  pos: Vec3Like | undefined,
  isBoss: boolean
): void {
  const sfxId = host.spatial.hasBuffer('enemy_footstep') ? 'enemy_footstep' : 'land_heavy';
  if (
    host.spatial.hasBuffer(sfxId) &&
    host.playSfx(sfxId, pos, {
      volume: isBoss ? 0.84 : 0.62,
      pitch: isBoss ? 0.56 : 0.76,
      pitchJitter: 0.07,
      refDistance: isBoss ? 10 : 5.5,
      maxDistance: isBoss ? 64 : 36,
      rolloffFactor: isBoss ? 1.3 : 1.4,
      reverbSend: isBoss ? 0.32 : 0.18,
    })
  ) {
    return;
  }
  synthEnemyFootstep(host.runtime, pos, isBoss);
}

export function dispatchEnemyGrowl(
  host: AudioDispatchHost,
  isBoss: boolean,
  archetype?: EnemyArchetypeId,
  pos?: Vec3Like
): void {
  let sfxId = isBoss ? 'boss_roar' : 'growl_hollow';
  if (!isBoss && archetype) {
    switch (archetype) {
      case 'blighted_hound': sfxId = 'growl_hound'; break;
      case 'skeleton_swordsman':
      case 'skeleton_halberdier': sfxId = 'rattle_skeleton'; break;
      case 'restless_wraith': sfxId = 'wail_wraith'; break;
      case 'mire_lurker': sfxId = 'gurgle_mire'; break;
      case 'drowned_knight': sfxId = 'clang_drowned'; break;
      case 'thorn_golem': sfxId = 'rumble_golem'; break;
      default: sfxId = 'growl_hollow'; break;
    }
  }
  if (
    host.playSfx(sfxId, pos, {
      volume: isBoss ? 0.94 : 0.76,
      pitchJitter: 0.09,
      refDistance: isBoss ? 14 : 6.5,
      maxDistance: isBoss ? 88 : 48,
      rolloffFactor: 1.35,
      reverbSend: 0.34,
    })
  ) {
    return;
  }
  synthEnemyGrowl(host.runtime, isBoss);
}

export function dispatchEnemyDeath(
  host: AudioDispatchHost,
  isBoss: boolean,
  isUndead: boolean,
  pos?: Vec3Like
): void {
  const sfxId = isUndead ? 'enemy_death_bone' : 'enemy_death_flesh';
  if (
    host.playSfx(sfxId, pos, {
      volume: isBoss ? 0.95 : 0.78,
      pitch: isBoss ? 0.8 : 1.0,
      pitchJitter: 0.08,
      refDistance: isBoss ? 12 : 6,
      maxDistance: isBoss ? 75 : 46,
      reverbSend: 0.34,
    })
  ) {
    return;
  }
  synthEnemyDeath(host.runtime, isBoss);
}

export function dispatchBossRoar(host: AudioDispatchHost, pos?: Vec3Like): void {
  // Playtester 3 Boss Mix Headroom: rolloffFactor raised from 0.90 -> 1.35
  if (
    host.playSfx('boss_roar', pos, {
      volume: 0.96,
      pitchJitter: 0.04,
      refDistance: 16,
      maxDistance: 95,
      rolloffFactor: 1.35,
      reverbSend: 0.45,
    })
  ) {
    return;
  }
  synthBossRoar(host.runtime);
}

export function dispatchBossPhase2(host: AudioDispatchHost, pos?: Vec3Like): void {
  // Playtester 3 Boss Mix Headroom: rolloffFactor raised from 0.90 -> 1.35
  if (
    !host.playSfx('boss_phase2', pos, {
      volume: 1.0,
      pitchJitter: 0.03,
      refDistance: 16,
      maxDistance: 95,
      rolloffFactor: 1.35,
      reverbSend: 0.5,
    })
  ) {
    dispatchBossRoar(host, pos);
  }
}

export function dispatchSpellCast(
  host: AudioDispatchHost,
  spellId: SpellSfxId,
  pos?: Vec3Like
): void {
  const sfxId = `spell_${spellId}`;
  const optsMap: Record<SpellSfxId, SpatialPlayOptions> = {
    crescent: { volume: 0.86, pitchJitter: 0.05, refDistance: 8, maxDistance: 55, reverbSend: 0.34 },
    flame_nova: { volume: 0.94, pitchJitter: 0.05, refDistance: 10, maxDistance: 68, reverbSend: 0.38 },
    phantom_step: { volume: 0.82, pitchJitter: 0.06, refDistance: 6, maxDistance: 42, reverbSend: 0.36 },
    moon_judgment: { volume: 0.98, pitchJitter: 0.03, refDistance: 12, maxDistance: 80, reverbSend: 0.48 },
  };
  if (host.playExpansionSfx(sfxId, pos, optsMap[spellId])) return;
  synthSpellCast(host.runtime, spellId, pos);
}
