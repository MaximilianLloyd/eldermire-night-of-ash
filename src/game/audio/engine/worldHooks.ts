import type { ItemRarity } from '../../types';
import type { Vec3Like } from '../../spatialAudio';
import type { AudioDispatchHost } from './combatHooks';
import {
  synthChestOpen,
  synthLevelUp,
  synthPickup,
  synthSealBreak,
  synthShrineKindle,
} from './synthWorldA';
import {
  synthConsumable,
  synthDeath,
  synthForgeAnvil,
  synthNpcWhisper,
  synthSmash,
  synthThunder,
  synthUiClick,
} from './synthWorldB';
import type { SmashKind } from './types';

export function dispatchSmash(
  host: AudioDispatchHost,
  kind: SmashKind,
  pos?: Vec3Like
): void {
  const sfxId = `smash_${kind}`;
  if (
    host.playExpansionSfx(sfxId, pos, {
      volume: 0.82,
      pitchJitter: 0.09,
      refDistance: 6,
      maxDistance: 42,
      rolloffFactor: 1.3,
      reverbSend: kind === 'urn' ? 0.3 : 0.2,
    })
  ) {
    return;
  }
  synthSmash(host.runtime, kind, pos);
}

export function dispatchForgeAnvil(host: AudioDispatchHost, pos?: Vec3Like): void {
  if (
    host.playExpansionSfx('forge_anvil', pos, {
      volume: 0.9,
      pitchJitter: 0.04,
      refDistance: 8,
      maxDistance: 58,
      rolloffFactor: 1.25,
      reverbSend: 0.38,
    })
  ) {
    return;
  }
  synthForgeAnvil(host.runtime, pos);
}

export function dispatchNpcWhisper(host: AudioDispatchHost, pos?: Vec3Like): void {
  if (
    host.playExpansionSfx('npc_whisper', pos, {
      volume: 0.72,
      pitchJitter: 0.06,
      refDistance: 5,
      maxDistance: 28,
      rolloffFactor: 1.35,
      reverbSend: 0.44,
    })
  ) {
    return;
  }
  synthNpcWhisper(host.runtime, pos);
}

export function dispatchThunder(
  host: AudioDispatchHost,
  pos: Vec3Like | undefined,
  variant: number
): void {
  const sfxId = variant === 2 ? 'weather_thunder_2' : 'weather_thunder_1';
  if (
    host.playExpansionSfx(sfxId, pos, {
      volume: 0.92,
      pitchJitter: 0.06,
      refDistance: 28,
      maxDistance: 180,
      rolloffFactor: 0.75,
      reverbSend: 0.55,
    })
  ) {
    return;
  }
  synthThunder(host.runtime, pos, variant);
}

export function dispatchPickup(
  host: AudioDispatchHost,
  rarity: ItemRarity,
  pos?: Vec3Like
): void {
  const sfxId =
    rarity === 'legendary' || rarity === 'epic'
      ? 'pickup_legendary'
      : rarity === 'rare' || rarity === 'uncommon'
        ? 'pickup_rare'
        : 'pickup_common';
  if (host.playSfx(sfxId, pos, { volume: 0.78, pitchJitter: 0.03, refDistance: 6, maxDistance: 32, reverbSend: 0.28 })) {
    return;
  }
  synthPickup(host.runtime, rarity);
}

export function dispatchChestOpen(host: AudioDispatchHost, pos?: Vec3Like): void {
  if (host.playSfx('chest_open', pos, { volume: 0.84, pitchJitter: 0.04, refDistance: 6, maxDistance: 36, reverbSend: 0.25 })) {
    return;
  }
  synthChestOpen(host.runtime);
}

export function dispatchShrineKindle(host: AudioDispatchHost, pos?: Vec3Like): void {
  if (host.playSfx('shrine_kindle', pos, { volume: 0.9, pitchJitter: 0.03, refDistance: 10, maxDistance: 55, reverbSend: 0.42 })) {
    return;
  }
  synthShrineKindle(host.runtime);
}

export function dispatchLevelUp(host: AudioDispatchHost): void {
  if (host.spatial.playNonSpatial('level_up', { volume: 0.9, pitchJitter: 0, reverbSend: 0.4 })) {
    return;
  }
  synthLevelUp(host.runtime);
}

export function dispatchSealBreak(host: AudioDispatchHost, pos?: Vec3Like): void {
  if (host.playSfx('seal_break', pos, { volume: 0.96, pitchJitter: 0.02, refDistance: 14, maxDistance: 85, reverbSend: 0.48 })) {
    return;
  }
  synthSealBreak(host.runtime);
}

export function dispatchUiClick(host: AudioDispatchHost): void {
  const vol = host.isMenuDucked() ? 0.98 : 0.52;
  if (host.spatial.playNonSpatial('ui_click', { volume: vol, pitchJitter: 0.05, reverbSend: 0.06 })) {
    return;
  }
  synthUiClick(host.runtime);
}

export function dispatchUiEquip(host: AudioDispatchHost): void {
  const vol = host.isMenuDucked() ? 1.25 : 0.68;
  if (!host.spatial.playNonSpatial('ui_equip', { volume: vol, pitchJitter: 0.05, reverbSend: 0.12 })) {
    dispatchUiClick(host);
  }
}

export function dispatchUiOpen(host: AudioDispatchHost): void {
  const vol = host.isMenuDucked() ? 1.08 : 0.58;
  if (!host.spatial.playNonSpatial('ui_open', { volume: vol, pitchJitter: 0.04, reverbSend: 0.14 })) {
    dispatchUiClick(host);
  }
}

export function dispatchWeaponSwap(host: AudioDispatchHost): void {
  const vol = host.isMenuDucked() ? 1.2 : 0.65;
  if (!host.spatial.playNonSpatial('weapon_swap', { volume: vol, pitchJitter: 0.05, reverbSend: 0.15 })) {
    dispatchUiClick(host);
  }
}

export function dispatchConsumable(host: AudioDispatchHost, type: string): void {
  const wavKey = type.toLowerCase();
  const sfxId =
    wavKey.includes('homeward') || wavKey.includes('ash')
      ? 'consumable_homeward'
      : wavKey.includes('soul') || wavKey.includes('xp')
        ? 'consumable_soul'
        : wavKey.includes('ember') || wavKey.includes('frost') || wavKey.includes('oil') || wavKey.includes('resin')
          ? 'consumable_oil'
          : 'consumable_drink';
  if (host.spatial.playNonSpatial(sfxId, { volume: 0.8, pitchJitter: 0.04, reverbSend: 0.22 })) {
    return;
  }
  synthConsumable(host.runtime, type);
}

export function dispatchDeath(host: AudioDispatchHost): void {
  if (host.spatial.playNonSpatial('player_death', { volume: 0.92, pitchJitter: 0, reverbSend: 0.45 })) {
    return;
  }
  synthDeath(host.runtime);
}
