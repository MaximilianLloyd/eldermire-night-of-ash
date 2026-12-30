import type { TextureLibrary } from '../textures';
import type { ArchetypeConfig, EnemyRig } from './types';
import { createBaseRig } from './meshShared';
import {
  buildHollowWoodsman,
  buildBlightedHound,
  buildSkeletonSwordsman,
  buildSkeletonHalberdier,
} from './meshesRegularA';
import {
  buildRestlessWraith,
  buildMireLurker,
  buildDrownedKnight,
  buildThornGolem,
} from './meshesRegularB';
import {
  buildBossGallowsButcher,
  buildBossMireLord,
  buildBossBarrowKing,
} from './meshesBossesA';
import {
  buildBossBriarAncient,
  buildBossAshenSovereign,
} from './meshesBossesB';

export function buildEnemyRig(
  config: ArchetypeConfig,
  textures: TextureLibrary,
): EnemyRig {
  const rig = createBaseRig();

  switch (config.id) {
    case 'hollow_woodsman':
      buildHollowWoodsman(rig, textures);
      break;
    case 'blighted_hound':
      buildBlightedHound(rig);
      break;
    case 'skeleton_swordsman':
      buildSkeletonSwordsman(rig, textures);
      break;
    case 'skeleton_halberdier':
      buildSkeletonHalberdier(rig, textures);
      break;
    case 'restless_wraith':
      buildRestlessWraith(rig, textures);
      break;
    case 'mire_lurker':
      buildMireLurker(rig, textures);
      break;
    case 'drowned_knight':
      buildDrownedKnight(rig, textures);
      break;
    case 'thorn_golem':
      buildThornGolem(rig, textures);
      break;
    case 'boss_gallows_butcher':
      buildBossGallowsButcher(rig, config, textures);
      break;
    case 'boss_mire_lord':
      buildBossMireLord(rig, config, textures);
      break;
    case 'boss_barrow_king':
      buildBossBarrowKing(rig, config, textures);
      break;
    case 'boss_briar_ancient':
      buildBossBriarAncient(rig, config, textures);
      break;
    case 'boss_ashen_sovereign':
      buildBossAshenSovereign(rig, config, textures);
      break;
  }

  return rig;
}
