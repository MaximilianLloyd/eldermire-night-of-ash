import * as THREE from 'three';
import type { BiomeId, EnemyArchetypeId } from '../types';
import { BIOMES, LANDMARKS, SHRINES, WORLD_HALF } from '../config';
import { SeededRNG, clamp } from '../rng';
import { ARCHETYPES } from './archetypesBosses';
import { buildEnemyRig } from './buildRig';
import type { EnemyInstance, EnemyRuntimeContext } from './types';

const AMBUSH_POOL_BY_BIOME: Record<BiomeId, EnemyArchetypeId[]> = {
  lantern_clearing: ['hollow_woodsman', 'blighted_hound'],
  whispering_pines: ['hollow_woodsman', 'blighted_hound'],
  moss_ruins: ['skeleton_swordsman', 'skeleton_halberdier', 'restless_wraith'],
  blackwater_marsh: ['mire_lurker', 'drowned_knight', 'blighted_hound'],
  moonlit_barrows: [
    'skeleton_swordsman',
    'skeleton_halberdier',
    'restless_wraith',
  ],
  briar_hollow: ['thorn_golem', 'restless_wraith', 'mire_lurker'],
  obsidian_citadel: ['drowned_knight', 'skeleton_halberdier', 'restless_wraith'],
};

function disposeEnemy(ctx: EnemyRuntimeContext, enemy: EnemyInstance): void {
  ctx.scene.remove(enemy.rig.root);
  for (const m of enemy.rig.bodyMaterials) m.dispose();
  for (const m of enemy.rig.telegraphMaterials) m.dispose();
  enemy.rig.unblockableHaloMat.dispose();
}

export function clearAllEnemies(ctx: EnemyRuntimeContext): void {
  for (const enemy of ctx.enemies) {
    disposeEnemy(ctx, enemy);
  }
  ctx.enemies = [];
  ctx.enemyById.clear();
}

export function syncSovereignWardVisuals(ctx: EnemyRuntimeContext): void {
  const sov = ctx.enemyById.get('boss_ashen_sovereign');
  if (!sov || !sov.rig.wardShards || !sov.rig.wardRingGroup) return;
  const activeSeals = Math.max(0, 3 - ctx.brokenSealsCount);
  sov.rig.wardRingGroup.visible = activeSeals > 0;
  for (let i = 0; i < sov.rig.wardShards.length; i++) {
    sov.rig.wardShards[i]!.visible = i < activeSeals;
  }
}

export function createEnemy(
  ctx: EnemyRuntimeContext,
  id: string,
  archetype: EnemyArchetypeId,
  pos: THREE.Vector3,
  biome: BiomeId,
  yaw: number,
  rng: SeededRNG,
): EnemyInstance {
  const config = ARCHETYPES[archetype];
  const rig = buildEnemyRig(config, ctx.textures);

  rig.root.scale.setScalar(config.scale);
  rig.root.position.copy(pos);
  rig.root.rotation.set(0, yaw, 0);
  ctx.scene.add(rig.root);

  const instance: EnemyInstance = {
    id,
    archetype,
    config,
    biome,
    rig,
    homePos: pos.clone(),
    position: pos.clone(),
    velocity: new THREE.Vector3(),
    knockbackVel: new THREE.Vector3(),
    yaw,
    baseBodyY: rig.bodyPivot.position.y,
    hp: config.maxHp,
    maxHp: config.maxHp,
    poise: config.maxPoise,
    maxPoise: config.maxPoise,
    alive: true,
    phase: 1,
    bossEngaged: false,
    state: 'idle',
    stateTimer: 0,
    stateDuration: rng.range(1.2, 4.0),
    attackCooldown: 0,
    growlCooldown: rng.range(2.0, 6.0),
    footstepTimer: rng.range(0.15, 0.4),
    patrolTarget: pos.clone(),
    strafeDir: rng.chance(0.5) ? 1 : -1,
    activeMove: null,
    moveTriggered: false,
    parryStaggered: false,
    frostSlowTimer: 0,
    hitFlashTimer: 0,
    walkPhase: rng.range(0, Math.PI * 2),
    animSeed: rng.range(0, 100),
    deathDir: rng.chance(0.5) ? 1 : -1,
  };

  ctx.enemies.push(instance);
  ctx.enemyById.set(id, instance);
  return instance;
}

export function resetEnemyToHome(
  ctx: EnemyRuntimeContext,
  enemy: EnemyInstance,
): void {
  enemy.hp = enemy.maxHp;
  enemy.poise = enemy.maxPoise;
  enemy.alive = true;
  enemy.phase = 1;
  enemy.bossEngaged = false;
  enemy.state = 'idle';
  enemy.stateTimer = 0;
  enemy.stateDuration = ctx.combatRng.range(1.2, 3.5);
  enemy.attackCooldown = 0;
  enemy.footstepTimer = 0.25;
  enemy.activeMove = null;
  enemy.moveTriggered = false;
  enemy.parryStaggered = false;
  enemy.frostSlowTimer = 0;
  enemy.hitFlashTimer = 0;
  enemy.velocity.set(0, 0, 0);
  enemy.knockbackVel.set(0, 0, 0);

  enemy.position.copy(enemy.homePos);
  enemy.rig.root.position.copy(enemy.homePos);
  enemy.rig.root.rotation.set(0, enemy.yaw, 0);
  enemy.rig.root.visible = true;
  enemy.rig.unblockableHalo.visible = false;

  if (enemy.rig.phase2AuraGroup) {
    enemy.rig.phase2AuraGroup.visible = false;
  }
  if (enemy.archetype === 'boss_ashen_sovereign') {
    enemy.rig.baseLightIntensity = 3.2;
    if (enemy.rig.bossLight) {
      enemy.rig.bossLight.color.setHex(0xff5522);
      enemy.rig.bossLight.distance = 20;
    }
    for (let i = 0; i < enemy.rig.baseTelegraphEmissives.length; i++) {
      enemy.rig.baseTelegraphEmissives[i]!.setHex(0xff4c12);
    }
  }
  if (enemy.rig.bossLight) {
    enemy.rig.bossLight.intensity = enemy.rig.baseLightIntensity;
  }
  for (let i = 0; i < enemy.rig.telegraphMaterials.length; i++) {
    enemy.rig.telegraphMaterials[i]!.emissive.copy(
      enemy.rig.baseTelegraphEmissives[i]!,
    );
    enemy.rig.telegraphMaterials[i]!.emissiveIntensity = 1.0;
  }
}

function isValidRegularSpawn(
  ctx: EnemyRuntimeContext,
  x: number,
  z: number,
  occupied: Array<{ x: number; z: number }>,
  allowWater: boolean,
): boolean {
  if (!allowWater && ctx.terrain.isWater(x, z)) {
    return false;
  }

  // Keep The Lantern Clearing sanctuary completely safe for procedural spawns
  const lc = BIOMES.lantern_clearing;
  const dClearingSq = (x - lc.centerX) ** 2 + (z - lc.centerZ) ** 2;
  if (dClearingSq < 54 * 54) return false;

  // Keep all Shrines clear so resting/spawning is fair
  for (const shrine of SHRINES) {
    const dSq = (x - shrine.x) ** 2 + (z - shrine.z) ** 2;
    if (dSq < 15 * 15) return false;
  }

  // Keep inner Boss Arenas clear for clean boss fights
  for (const lm of LANDMARKS) {
    if (!lm.isBossArena) continue;
    const dSq = (x - lm.x) ** 2 + (z - lm.z) ** 2;
    if (dSq < 22 * 22) return false;
  }

  // Keep minimum distance from other enemies
  for (const pt of occupied) {
    const dSq = (x - pt.x) ** 2 + (z - pt.z) ** 2;
    if (dSq < 6.5 * 6.5) return false;
  }

  return true;
}

function findSpawnPointInBiome(
  ctx: EnemyRuntimeContext,
  biome: BiomeId,
  cx: number,
  cz: number,
  radius: number,
  occupied: Array<{ x: number; z: number }>,
  allowWater: boolean,
  preferRoad: boolean,
  rng: SeededRNG,
): { x: number; z: number } | null {
  const maxBound = WORLD_HALF - 22;
  let fallback: { x: number; z: number } | null = null;

  for (let attempt = 0; attempt < 48; attempt++) {
    const angle = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(rng.next()) * radius * 0.92;
    const x = clamp(cx + Math.cos(angle) * r, -maxBound, maxBound);
    const z = clamp(cz + Math.sin(angle) * r, -maxBound, maxBound);

    if (ctx.terrain.getBiome(x, z) !== biome && attempt < 30) {
      continue;
    }
    if (!isValidRegularSpawn(ctx, x, z, occupied, allowWater)) {
      continue;
    }
    if (preferRoad && attempt < 22) {
      const road = ctx.terrain.getRoadFactor(x, z);
      if (road < 0.08) {
        if (!fallback) fallback = { x, z };
        continue;
      }
    }
    return { x, z };
  }

  return fallback;
}

export function spawnWorldEnemies(
  ctx: EnemyRuntimeContext,
  defeatedBosses: Set<string>,
): void {
  clearAllEnemies(ctx);
  ctx.defeatedBossIds = new Set(defeatedBosses);
  ctx.pendingDeaths = [];
  ctx.pendingShockwaves = [];
  ctx.pendingTelegraphs = [];
  ctx.pendingBossRoar = false;
  ctx.spawnSeedCounter = 0;

  const rng = new SeededRNG(42069);

  // 1. Spawn the 5 Bosses at their exact LANDMARKS arenas
  for (const lm of LANDMARKS) {
    if (!lm.isBossArena || !lm.bossId) continue;
    const bossId = lm.bossId;
    if (ctx.defeatedBossIds.has(bossId)) continue;
    const cfg = ARCHETYPES[bossId];
    if (!cfg) continue;
    const y = ctx.terrain.getHeight(lm.x, lm.z);
    const pos = new THREE.Vector3(lm.x, y, lm.z);
    const faceYaw = Math.atan2(-lm.x, 110 - lm.z);
    createEnemy(ctx, bossId, bossId, pos, lm.biome, faceYaw, rng);
  }

  syncSovereignWardVisuals(ctx);

  const occupied: Array<{ x: number; z: number }> = [];
  for (const e of ctx.enemies) {
    occupied.push({ x: e.homePos.x, z: e.homePos.z });
  }

  // 2. Onboarding Hook: 1 introductory Tier-1 hollow_woodsman near (4, 72)
  //    just beyond the Lantern Clearing North Arch (0, 94) so players hit their
  //    first fight within ~20 seconds of leaving the Lantern Hearth!
  {
    const introX = 4;
    const introZ = 72;
    const introY = ctx.terrain.getHeight(introX, introZ);
    const faceNorthArch = Math.atan2(0 - introX, 94 - introZ);
    createEnemy(
      ctx,
      `enemy_${++ctx.spawnSeedCounter}_hollow_woodsman_intro`,
      'hollow_woodsman',
      new THREE.Vector3(introX, introY, introZ),
      'whispering_pines',
      faceNorthArch,
      rng,
    );
    occupied.push({ x: introX, z: introZ });
  }

  // 3. Roadside ambushers along the central spine between Clearing and Citadel
  const roadsideAnchors: Array<{
    x: number;
    z: number;
    archetype: EnemyArchetypeId;
    biome: BiomeId;
  }> = [
    { x: -10, z: 36, archetype: 'hollow_woodsman', biome: 'whispering_pines' },
    { x: 14, z: 18, archetype: 'blighted_hound', biome: 'whispering_pines' },
    { x: -12, z: -34, archetype: 'skeleton_swordsman', biome: 'moss_ruins' },
    {
      x: 10,
      z: -84,
      archetype: 'skeleton_halberdier',
      biome: 'obsidian_citadel',
    },
  ];

  for (const anchor of roadsideAnchors) {
    if (isValidRegularSpawn(ctx, anchor.x, anchor.z, occupied, false)) {
      const y = ctx.terrain.getHeight(anchor.x, anchor.z);
      const id = `enemy_${++ctx.spawnSeedCounter}_${anchor.archetype}`;
      createEnemy(
        ctx,
        id,
        anchor.archetype,
        new THREE.Vector3(anchor.x, y, anchor.z),
        anchor.biome,
        rng.range(-Math.PI, Math.PI),
        rng,
      );
      occupied.push({ x: anchor.x, z: anchor.z });
    }
  }

  // 4. Populate ~82 regular enemies across all dangerous biomes
  const biomeSpawnPlans: Array<{
    biome: BiomeId;
    roster: Array<{ archetype: EnemyArchetypeId; count: number }>;
    preferRoad?: boolean;
  }> = [
    {
      biome: 'whispering_pines',
      roster: [
        { archetype: 'hollow_woodsman', count: 10 },
        { archetype: 'blighted_hound', count: 6 },
      ],
      preferRoad: true,
    },
    {
      biome: 'moss_ruins',
      roster: [
        { archetype: 'skeleton_swordsman', count: 6 },
        { archetype: 'skeleton_halberdier', count: 4 },
        { archetype: 'restless_wraith', count: 3 },
        { archetype: 'blighted_hound', count: 2 },
      ],
    },
    {
      biome: 'blackwater_marsh',
      roster: [
        { archetype: 'mire_lurker', count: 6 },
        { archetype: 'drowned_knight', count: 4 },
        { archetype: 'blighted_hound', count: 3 },
        { archetype: 'restless_wraith', count: 2 },
      ],
    },
    {
      biome: 'moonlit_barrows',
      roster: [
        { archetype: 'skeleton_swordsman', count: 5 },
        { archetype: 'skeleton_halberdier', count: 5 },
        { archetype: 'restless_wraith', count: 5 },
      ],
    },
    {
      biome: 'briar_hollow',
      roster: [
        { archetype: 'thorn_golem', count: 5 },
        { archetype: 'restless_wraith', count: 4 },
        { archetype: 'mire_lurker', count: 2 },
        { archetype: 'blighted_hound', count: 2 },
      ],
    },
    {
      biome: 'obsidian_citadel',
      roster: [
        { archetype: 'drowned_knight', count: 4 },
        { archetype: 'skeleton_halberdier', count: 3 },
        { archetype: 'restless_wraith', count: 1 },
      ],
    },
  ];

  for (const plan of biomeSpawnPlans) {
    const meta = BIOMES[plan.biome];
    for (const entry of plan.roster) {
      const cfg = ARCHETYPES[entry.archetype];
      for (let i = 0; i < entry.count; i++) {
        const spot = findSpawnPointInBiome(
          ctx,
          plan.biome,
          meta.centerX,
          meta.centerZ,
          meta.radius,
          occupied,
          cfg.isFloating,
          Boolean(plan.preferRoad && entry.archetype === 'hollow_woodsman'),
          rng,
        );
        if (!spot) continue;
        const y = ctx.terrain.getHeight(spot.x, spot.z);
        const id = `enemy_${++ctx.spawnSeedCounter}_${entry.archetype}`;
        createEnemy(
          ctx,
          id,
          entry.archetype,
          new THREE.Vector3(spot.x, y, spot.z),
          plan.biome,
          rng.range(-Math.PI, Math.PI),
          rng,
        );
        occupied.push(spot);
      }
    }
  }
}

export function respawnRegularEnemies(ctx: EnemyRuntimeContext): void {
  // Dispose & prune temporary ambush enemies on shrine rest
  const kept: EnemyInstance[] = [];
  for (const enemy of ctx.enemies) {
    if (enemy.isAmbush) {
      disposeEnemy(ctx, enemy);
      ctx.enemyById.delete(enemy.id);
      continue;
    }
    kept.push(enemy);
    if (enemy.config.isBoss) {
      if (ctx.defeatedBossIds.has(enemy.archetype) || !enemy.alive) {
        continue;
      }
      resetEnemyToHome(ctx, enemy);
      continue;
    }
    resetEnemyToHome(ctx, enemy);
  }
  ctx.enemies = kept;
  syncSovereignWardVisuals(ctx);
}

/**
 * Spawns an aggressive ambush pack in a ring around `center` for Dynamic Night Events
 * (such as Cursed Pyre Ambush). Prunes dead ambushers to prevent memory growth.
 */
export function spawnAmbushPack(
  ctx: EnemyRuntimeContext,
  center: { x: number; y?: number; z: number },
  count: number,
  archetypes?: EnemyArchetypeId[],
  radius = 9.5,
): string[] {
  // Clean up dead ambushers from earlier waves/events
  const kept: EnemyInstance[] = [];
  for (const enemy of ctx.enemies) {
    if (enemy.isAmbush && (!enemy.alive || enemy.state === 'dead')) {
      disposeEnemy(ctx, enemy);
      ctx.enemyById.delete(enemy.id);
      continue;
    }
    kept.push(enemy);
  }
  ctx.enemies = kept;

  const safeCount = clamp(Math.round(count), 1, 8);
  const biome = ctx.terrain.getBiome(center.x, center.z);
  const filteredPool = (archetypes ?? []).filter(
    (id) => ARCHETYPES[id] && !ARCHETYPES[id].isBoss,
  );
  const pool =
    filteredPool.length > 0
      ? filteredPool
      : (AMBUSH_POOL_BY_BIOME[biome] ?? AMBUSH_POOL_BY_BIOME.whispering_pines);

  const maxBound = WORLD_HALF - 20;
  const ringRadius = clamp(radius, 5.5, 16);
  const baseAngle = ctx.combatRng.range(0, Math.PI * 2);
  const spawnedIds: string[] = [];

  for (let i = 0; i < safeCount; i++) {
    const archetype = ctx.combatRng.pick(pool);
    const cfg = ARCHETYPES[archetype];
    const angleStep = (Math.PI * 2) / safeCount;

    let spawnX = clamp(
      center.x + Math.cos(baseAngle + i * angleStep) * ringRadius,
      -maxBound,
      maxBound,
    );
    let spawnZ = clamp(
      center.z + Math.sin(baseAngle + i * angleStep) * ringRadius,
      -maxBound,
      maxBound,
    );

    // Try slight angle/radius adjustments to avoid deep water for grounded enemies
    if (!cfg.isFloating && ctx.terrain.isWater(spawnX, spawnZ)) {
      for (let attempt = 0; attempt < 8; attempt++) {
        const a = baseAngle + i * angleStep + (attempt + 1) * 0.45;
        const r = ringRadius * (attempt % 2 === 0 ? 0.8 : 1.15);
        const cx = clamp(center.x + Math.cos(a) * r, -maxBound, maxBound);
        const cz = clamp(center.z + Math.sin(a) * r, -maxBound, maxBound);
        if (!ctx.terrain.isWater(cx, cz)) {
          spawnX = cx;
          spawnZ = cz;
          break;
        }
      }
    }

    const res = ctx.terrain.resolveCollision(spawnX, spawnZ, cfg.radius);
    spawnX = res.x;
    spawnZ = res.z;
    const spawnY = ctx.terrain.getHeight(spawnX, spawnZ);
    const faceCenter = Math.atan2(center.x - spawnX, center.z - spawnZ);
    const id = `ambush_${++ctx.spawnSeedCounter}_${archetype}`;

    const inst = createEnemy(
      ctx,
      id,
      archetype,
      new THREE.Vector3(spawnX, spawnY, spawnZ),
      biome,
      faceCenter,
      ctx.combatRng,
    );
    inst.isAmbush = true;
    inst.state = 'chase';
    inst.stateTimer = 0;
    inst.attackCooldown = ctx.combatRng.range(0.35, 0.85);
    spawnedIds.push(id);
  }

  return spawnedIds;
}
