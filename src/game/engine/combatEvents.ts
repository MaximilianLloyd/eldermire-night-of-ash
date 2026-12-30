import * as THREE from 'three';
import type { EnemyDeathEvent, EnemyUpdateCallbacks } from '../enemies';
import { getRelicById } from '../items';
import { CURSE_ESSENCE_CONFIG } from '../spells/spellSystem';
import type { WeaponElement } from '../types';
import { getWeaponById } from '../weapons';
import type { DestructibleSmashEvent } from '../world/destructibles';
import type { RoamingHorrorDeathEvent } from '../world/roamingHorrors';
import { claimRelic, claimWeapon, spawnLootDrop } from './interactions';
import {
  getComboXpMultiplier,
  isVenomProjectileColor,
  type EngineContext,
} from './types';

const tmpHead = new THREE.Vector3();

export function recordComboHit(ctx: EngineContext): void {
  ctx.combo.count += 1;
  ctx.combo.timer = ctx.combo.maxTimer;
  ctx.combatJuiceHud.pulseCombo();
}

export function addBonusEssence(ctx: EngineContext, baseAmount: number): void {
  if (ctx.boonMods.essenceGainMult > 1) {
    ctx.spells.addEssence(baseAmount * (ctx.boonMods.essenceGainMult - 1));
  }
}

function applyOnKillRewards(
  ctx: EngineContext,
  pos: THREE.Vector3,
  baseXp: number,
  isBoss: boolean
): void {
  const healed = ctx.player.onEnemyKilled();
  if (healed > 0) {
    ctx.vfx.spawnFloatingText({
      amount: healed,
      worldPos: ctx.player.position.clone().add(new THREE.Vector3(0, 2.0, 0)),
      isCrit: false,
      label: `+${healed} HP`,
      color: '#6fd18b',
    });
  }

  if (ctx.boonMods.staminaOnKill > 0) {
    ctx.player.state.stamina = Math.min(
      ctx.player.state.maxStamina,
      ctx.player.state.stamina + ctx.boonMods.staminaOnKill
    );
  }

  ctx.vfx.spawnSoulWisps(pos.clone().add(new THREE.Vector3(0, 1.0, 0)), isBoss ? 18 : 6);
  const computed = ctx.player.getComputedStats();
  const comboMult = getComboXpMultiplier(ctx.combo.count);
  const xpGain = Math.round(baseXp * computed.xpMult * comboMult);
  ctx.player.grantXp(xpGain);
  ctx.vfx.spawnFloatingText({
    amount: xpGain,
    worldPos: pos.clone().add(new THREE.Vector3(0, 1.6, 0)),
    isCrit: false,
    label:
      comboMult > 1
        ? `+${xpGain} XP (${Math.round((comboMult - 1) * 100)}%↑)`
        : `+${xpGain} XP`,
    color: '#7ce8ff',
  });
}

export function queueShockwave(
  ctx: EngineContext,
  pos: THREE.Vector3,
  maxRadius: number,
  damage: number,
  poiseHit: number,
  color: number,
  enemyId: string | null
): void {
  ctx.audio.playBossShockwave(pos);
  ctx.vfx.spawnShockwave(pos, maxRadius, color);
  ctx.player.addCameraShake(0.32);
  ctx.physics.applyExplosion(pos, maxRadius, 9.5);
  if (damage <= 0) return;

  ctx.activeShockwaves.push({
    position: pos.clone(),
    maxRadius,
    damage,
    poiseHit,
    elapsed: 0,
    duration: Math.max(0.55, maxRadius / 13.5),
    hitPlayer: false,
    enemyId,
  });
}

export function handleDestructibleEvents(
  ctx: EngineContext,
  events: DestructibleSmashEvent[],
  impulseDir?: THREE.Vector3
): void {
  if (events.length === 0) return;
  const computed = ctx.player.getComputedStats();
  const shardMult = ctx.boonMods.ashShardMult;

  for (const ev of events) {
    ctx.audio.playSmash(ev.kind, ev.position);
    ctx.physics.onDestructibleSmash(ev.position, ev.kind, impulseDir);
    ctx.vfx.spawnHitSparks(ev.position, ev.kind === 'urn' ? 0x7ceeff : 0xd4a957, 10);

    const xp = Math.max(1, Math.round(ev.xpDrop * computed.xpMult * shardMult));
    ctx.player.grantXp(xp);
    ctx.vfx.spawnFloatingText({
      amount: xp,
      worldPos: ev.position.clone().add(new THREE.Vector3(0, 0.5, 0)),
      isCrit: false,
      label: `+${xp} XP`,
      color: '#d4a957',
    });

    if (ev.consumableDrop) {
      spawnLootDrop(ctx, ev.position, { consumable: { id: ev.consumableDrop, count: 1 } });
    }
  }
}

export function buildEnemyCallbacks(ctx: EngineContext): EnemyUpdateCallbacks {
  return {
    onEnemyAttackHit: (hit) => {
      handleIncomingDamageToPlayer(
        ctx,
        hit.damage,
        hit.attackerPos,
        hit.enemyId,
        hit.unblockable ? 999 : hit.isBoss ? 34 : 20
      );
    },
    onProjectileSpawn: (proj) => {
      ctx.audio.playProjectileCast(isVenomProjectileColor(proj.color), proj.origin);
      ctx.vfx.spawnProjectile(
        proj.origin,
        proj.velocity,
        proj.damage,
        proj.color,
        proj.radius,
        proj.enemyId,
        proj.enemyName
      );
    },
    onShockwaveSpawn: (wave) => {
      queueShockwave(ctx, wave.position, wave.maxRadius, wave.damage, 45, wave.color, wave.enemyId);
    },
    onEnemyGrowl: (isBoss, archetype, pos) => {
      if (archetype) ctx.encounteredBestiary.add(archetype);
      ctx.audio.playEnemyGrowl(isBoss, archetype, pos);
    },
    onBossEngage: (bossName, pos) => {
      ctx.audio.playBossRoar(pos);
      ctx.hud.showRegionBanner(bossName.toUpperCase(), 'A Dread Foe Awakens');
    },
    onBossPhase2: (bossName, pos) => {
      ctx.audio.playBossPhase2(pos);
      ctx.hud.showRegionBanner(`${bossName.toUpperCase()} — PHASE II`, 'The Cinder Crown Ignites');
    },
    onEnemyTelegraph: (pos, unblockable, isBoss) => {
      ctx.audio.playEnemyTelegraph(pos, unblockable, isBoss);
    },
    onEnemySwing: (pos, isBoss, heavy) => {
      ctx.audio.playEnemySwing(pos, isBoss, heavy);
    },
    onEnemyFootstep: (pos, isBoss) => {
      ctx.audio.playEnemyFootstep(pos, isBoss);
    },
    onEnemyDeath: (ev) => handleEnemyDeath(ctx, ev),
  };
}

export function applyPlayerAoEBurst(
  ctx: EngineContext,
  center: THREE.Vector3,
  radius: number,
  damage: number,
  poise: number,
  element: WeaponElement,
  colorHex: number,
  explosionStrength = 10
): void {
  ctx.vfx.spawnShockwave(center, radius, colorHex);
  ctx.physics.applyExplosion(center, radius + 2.0, explosionStrength);
  const enemyCb = buildEnemyCallbacks(ctx);
  const hitSet = new Set<string>();

  const eHits = ctx.enemies.applyAreaDamage(center, radius, damage, poise, element, enemyCb, hitSet);
  for (const hit of eHits) {
    recordComboHit(ctx);
    ctx.audio.playHit(true, hit.isCrit, hit.isUndead, hit.hitPos);
    ctx.vfx.spawnHitSparks(hit.hitPos, colorHex, 14);
    ctx.vfx.spawnFloatingText({ amount: hit.damage, worldPos: hit.hitPos, isCrit: hit.isCrit });
    if (hit.staggered && !hit.killed) ctx.audio.playPoiseBreak(hit.hitPos);
  }

  const hHits = ctx.horrors.applySpellDamage(center, radius, damage, poise, hitSet);
  for (const hit of hHits) {
    ctx.encounteredBestiary.add(hit.id);
    recordComboHit(ctx);
    ctx.audio.playHit(true, false, false, hit.hitPos);
    ctx.vfx.spawnHitSparks(hit.hitPos, colorHex, 14);
    ctx.vfx.spawnFloatingText({ amount: hit.damage, worldPos: hit.hitPos, isCrit: false });
  }

  handleDestructibleEvents(ctx, ctx.destructibles.checkRadiusSmash(center, radius));
}

export function handleEnemyDeath(ctx: EngineContext, ev: EnemyDeathEvent): void {
  const isUndead =
    ev.archetype === 'skeleton_swordsman' ||
    ev.archetype === 'skeleton_halberdier' ||
    ev.archetype === 'restless_wraith' ||
    ev.archetype === 'boss_barrow_king' ||
    ev.archetype === 'boss_ashen_sovereign';

  ctx.audio.playEnemyDeath(ev.isBoss, isUndead, ev.position);
  ctx.audio.playSoulAbsorb(ev.position);
  ctx.physics.onEnemyKilled(
    ev.position,
    ev.isBoss ? 0xff7038 : isUndead ? 0xd0c6b2 : 0x5c3e32,
    ev.isBoss
  );
  ctx.stats.enemiesSlain += 1;
  ctx.bestiaryKills[ev.archetype] = (ctx.bestiaryKills[ev.archetype] ?? 0) + 1;
  ctx.encounteredBestiary.add(ev.archetype);

  ctx.spells.onEnemyKill();
  addBonusEssence(ctx, CURSE_ESSENCE_CONFIG.onKill);
  ctx.nightEvents.notifyAmbushKill(ev.position);
  applyOnKillRewards(ctx, ev.position, ev.xpReward, ev.isBoss);

  if (ctx.player.lockedTarget && ctx.player.lockedTarget.id === ev.enemyId) {
    ctx.player.setLockedTarget(null);
    ctx.lockedTargetName = '';
  }

  if (ev.isBoss) {
    if (ev.droppedWeapon) claimWeapon(ctx, ev.droppedWeapon);
    if (ev.droppedRelic) claimRelic(ctx, ev.droppedRelic);
    if (ev.droppedConsumable) {
      ctx.player.addConsumable(ev.droppedConsumable.id, ev.droppedConsumable.count);
    }

    ctx.defeatedBosses.add(ev.archetype);
    ctx.vfx.spawnShockwave(ev.position, 9.0, 0xffb84d);
    ctx.player.addCameraShake(0.5);

    const unlocked = ctx.spells.syncUnlocks(
      ctx.player.state.level,
      ctx.brokenSeals.size,
      ctx.defeatedBosses.size
    );
    if (unlocked.includes('blood_moon_judgment')) {
      ctx.hud.showToast('Unlocked Cursed Rite: Blood Moon Judgment!', '#d9265a');
    }

    if (ev.archetype === 'boss_ashen_sovereign' && !ctx.victoryShown) {
      ctx.victoryShown = true;
      ctx.audio.playVictory();
      ctx.saveProgress(false);
      ctx.exitPointerLock();
      ctx.hud.showVictoryOverlay(
        {
          level: ctx.player.state.level,
          enemiesSlain: ctx.stats.enemiesSlain,
          parriesLanded: ctx.stats.parriesLanded,
          playTimeSec: ctx.stats.playTimeSec,
        },
        () => ctx.requestPointerLock()
      );
    } else {
      ctx.hud.showRegionBanner('FOE VANQUISHED', `${ev.name} has fallen — Boss Spoils Claimed!`);
      ctx.saveProgress(true);
    }
    return;
  }

  let offsetIdx = 0;
  const dropOffset = () => {
    const ang = offsetIdx * 2.1;
    const rad = offsetIdx === 0 ? 0.2 : 1.15;
    offsetIdx++;
    return new THREE.Vector3(
      ev.position.x + Math.cos(ang) * rad,
      ev.position.y,
      ev.position.z + Math.sin(ang) * rad
    );
  };
  if (ev.droppedWeapon) spawnLootDrop(ctx, dropOffset(), { weapon: ev.droppedWeapon });
  if (ev.droppedRelic) spawnLootDrop(ctx, dropOffset(), { relic: ev.droppedRelic });
  if (ev.droppedConsumable) spawnLootDrop(ctx, dropOffset(), { consumable: ev.droppedConsumable });
}

export function handleHorrorDeath(ctx: EngineContext, ev: RoamingHorrorDeathEvent): void {
  ctx.audio.playEnemyDeath(true, false, ev.position);
  ctx.audio.playSoulAbsorb(ev.position);
  ctx.physics.onEnemyKilled(ev.position, 0xdc2638, true);
  ctx.stats.enemiesSlain += 1;
  ctx.defeatedHorrors.add(ev.id);
  ctx.bestiaryKills[ev.id] = (ctx.bestiaryKills[ev.id] ?? 0) + 1;
  ctx.encounteredBestiary.add(ev.id);

  ctx.spells.onEnemyKill();
  addBonusEssence(ctx, CURSE_ESSENCE_CONFIG.onKill);
  applyOnKillRewards(ctx, ev.position, ev.xpReward, true);

  if (ctx.player.lockedTarget && ctx.player.lockedTarget.id === ev.id) {
    ctx.player.setLockedTarget(null);
    ctx.lockedTargetName = '';
  }

  claimWeapon(ctx, getWeaponById(ev.weaponId));
  claimRelic(ctx, getRelicById(ev.relicId));

  ctx.vfx.spawnShockwave(ev.position, 9.5, 0xdc2638);
  ctx.player.addCameraShake(0.5);
  ctx.spells.syncUnlocks(
    ctx.player.state.level,
    ctx.brokenSeals.size,
    ctx.defeatedBosses.size + ctx.defeatedHorrors.size
  );
  ctx.hud.showRegionBanner('NIGHT-HORROR VANQUISHED', `${ev.name} slain — Trophy Spoils Claimed!`);
  ctx.saveProgress(true);
}

export function handleIncomingDamageToPlayer(
  ctx: EngineContext,
  damage: number,
  attackerPos: THREE.Vector3,
  enemyId: string | null,
  poiseHit: number
): void {
  tmpHead.set(ctx.player.position.x, ctx.player.position.y + 1.45, ctx.player.position.z);
  const hitHeadPos = tmpHead.clone();

  if (ctx.spells.isPhantomInvulnerable()) {
    ctx.audio.playDodgeGraze(hitHeadPos);
    ctx.vfx.spawnFloatingText({
      amount: 0,
      worldPos: hitHeadPos,
      isCrit: false,
      label: 'PHANTOM EVADE',
      color: '#55e6ff',
    });
    return;
  }

  const outcome = ctx.player.takeDamage(damage, attackerPos, poiseHit);

  if (
    ctx.boonMods.thornsReflectPct > 0 &&
    damage > 0 &&
    (outcome === 'hit' || outcome === 'block' || outcome === 'guard_break')
  ) {
    const reflect = Math.max(1, Math.round(damage * ctx.boonMods.thornsReflectPct));
    const set = new Set<string>();
    const rHits = ctx.enemies.applyAreaDamage(
      attackerPos,
      2.4,
      reflect,
      8,
      'none',
      buildEnemyCallbacks(ctx),
      set
    );
    const hHits = ctx.horrors.applySpellDamage(attackerPos, 2.4, reflect, 8, set);
    for (const rh of [...rHits, ...hHits]) {
      ctx.vfx.spawnFloatingText({
        amount: rh.damage,
        worldPos: rh.hitPos,
        isCrit: false,
        label: `THORNS ${rh.damage}`,
        color: '#e08b6a',
      });
    }
  }

  switch (outcome) {
    case 'parry': {
      ctx.audio.playParry(hitHeadPos);
      ctx.spells.onParry();
      addBonusEssence(ctx, CURSE_ESSENCE_CONFIG.onParry);
      ctx.ps1Renderer.setParryFlash(0.85);
      ctx.vfx.spawnParryFlash(hitHeadPos);
      ctx.vfx.spawnFloatingText({
        amount: 0,
        worldPos: hitHeadPos.clone().add(new THREE.Vector3(0, 0.4, 0)),
        isCrit: true,
        isParry: true,
        label: 'PARRIED!',
      });
      if (enemyId) {
        ctx.enemies.staggerEnemyFromParry(enemyId);
        ctx.horrors.staggerFromParry(enemyId);
      }
      ctx.stats.parriesLanded += 1;
      ctx.hitStopTimer = 0.095;
      break;
    }
    case 'guard_break': {
      ctx.audio.playGuardBreak(hitHeadPos);
      ctx.ps1Renderer.setDamageFlash(0.78);
      ctx.vfx.spawnHitSparks(hitHeadPos, 0xffaa44, 18);
      ctx.vfx.spawnFloatingText({
        amount: ctx.player.lastDamageTaken,
        worldPos: hitHeadPos,
        isCrit: true,
        label: 'GUARD BROKEN!',
        color: '#ff7a42',
      });
      ctx.hud.showToast('Guard Broken — Staggered!', '#ff7a42');
      break;
    }
    case 'block': {
      ctx.audio.playBlock(hitHeadPos);
      ctx.vfx.spawnHitSparks(hitHeadPos, 0xc8d8e8, 10);
      ctx.vfx.spawnFloatingText({
        amount: ctx.player.lastDamageTaken,
        worldPos: hitHeadPos,
        isCrit: false,
        label: `-${ctx.player.lastDamageTaken} BLOCK`,
        color: '#b8c8d8',
      });
      break;
    }
    case 'dodged': {
      ctx.audio.playDodgeGraze(hitHeadPos);
      ctx.vfx.spawnFloatingText({
        amount: 0,
        worldPos: hitHeadPos,
        isCrit: false,
        label: 'EVADED',
        color: '#7ce8ff',
      });
      break;
    }
    case 'hit': {
      ctx.audio.playPlayerHit(hitHeadPos);
      ctx.ps1Renderer.setDamageFlash(0.65);
      ctx.vfx.spawnBloodBurst(hitHeadPos, false);
      ctx.vfx.spawnFloatingText({
        amount: ctx.player.lastDamageTaken,
        worldPos: hitHeadPos,
        isCrit: false,
        isPlayerHit: true,
      });
      break;
    }
    case 'dead': {
      if (
        ctx.boonMods.deathlessChargesPerRest > 0 &&
        ctx.boonState.deathlessChargesUsed < ctx.boonMods.deathlessChargesPerRest
      ) {
        ctx.boonState.deathlessChargesUsed += 1;
        ctx.player.state.isDead = false;
        const stats = ctx.player.getComputedStats();
        ctx.player.state.hp = Math.max(
          1,
          Math.round(stats.maxHp * (ctx.boonMods.deathlessReviveHpPct || 0.25))
        );
        ctx.ps1Renderer.setParryFlash(0.95);
        ctx.audio.playSealBreak(ctx.player.position);
        ctx.player.addCameraShake(0.45);
        applyPlayerAoEBurst(
          ctx,
          ctx.player.position,
          ctx.boonMods.deathlessShockwaveRadius || 5.0,
          ctx.boonMods.deathlessShockwaveDamage || 45,
          60,
          'abyssal',
          0xd44a6a,
          14
        );
        ctx.hud.showToast('DEATHLESS OMEN — Lethal Blow Defied!', '#f07e96');
        return;
      }

      ctx.audio.playDeath();
      ctx.ps1Renderer.setDamageFlash(1.0);
      ctx.vfx.spawnBloodBurst(hitHeadPos, false);
      ctx.stats.deaths += 1;
      ctx.exitPointerLock();
      ctx.hud.showDeathOverlay(() => ctx.respawnAtActiveShrine(true));
      break;
    }
  }
}
