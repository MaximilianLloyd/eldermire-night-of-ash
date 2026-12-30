import * as THREE from 'three';
import type { SpellSfxId } from '../audio';
import { PLAYER_CONSTANTS, WORLD_HALF } from '../config';
import {
  CURSE_ESSENCE_CONFIG,
  type SpellHitRequest,
  type SpellId,
} from '../spells/spellSystem';
import type { WeaponElement } from '../types';
import {
  addBonusEssence,
  applyPlayerAoEBurst,
  buildEnemyCallbacks,
  handleDestructibleEvents,
  handleHorrorDeath,
  handleIncomingDamageToPlayer,
  queueShockwave,
  recordComboHit,
} from './combatEvents';
import type { EngineContext } from './types';

export { handleIncomingDamageToPlayer } from './combatEvents';

const SPELL_TO_SFX: Record<SpellId, SpellSfxId> = {
  soul_crescent: 'crescent',
  cursed_flame_nova: 'flame_nova',
  phantom_step: 'phantom_step',
  blood_moon_judgment: 'moon_judgment',
};

const SPELL_TO_ELEMENT: Record<SpellId, WeaponElement> = {
  soul_crescent: 'silver',
  cursed_flame_nova: 'ember',
  phantom_step: 'abyssal',
  blood_moon_judgment: 'abyssal',
};

const tmpFwd = new THREE.Vector3();

export function handlePlungeLand(
  ctx: EngineContext,
  pos: THREE.Vector3,
  damage: number,
  poise: number
): void {
  ctx.plungeSlamTriggeredFrame = true;
  const slamRadius = Math.max(3.8, ctx.boonMods.jumpSlamRadius + 1.0);
  const totalDamage = damage + ctx.boonMods.jumpSlamDamage;
  ctx.audio.playBossShockwave(pos);
  ctx.player.addCameraShake(0.36);
  applyPlayerAoEBurst(ctx, pos, slamRadius, totalDamage, poise + 26, 'ember', 0xffaa44, 13);
}

export function handleRollEndShockwave(ctx: EngineContext): void {
  if (ctx.boonMods.rollShockwaveDamage <= 0) return;
  const rad = ctx.boonMods.rollShockwaveRadius || 3.0;
  ctx.audio.playSpellCast('crescent', ctx.player.position);
  applyPlayerAoEBurst(
    ctx,
    ctx.player.position,
    rad,
    ctx.boonMods.rollShockwaveDamage,
    26,
    'silver',
    0x6da8ff,
    8.5
  );
}

export function handleJumpLandShockwave(ctx: EngineContext, impactVel: number): void {
  if (ctx.plungeSlamTriggeredFrame || ctx.boonMods.jumpSlamDamage <= 0 || impactVel < 5.5) return;
  const rad = ctx.boonMods.jumpSlamRadius || 3.2;
  ctx.audio.playPoiseBreak(ctx.player.position);
  ctx.player.addCameraShake(0.24);
  applyPlayerAoEBurst(
    ctx,
    ctx.player.position,
    rad,
    ctx.boonMods.jumpSlamDamage,
    32,
    'silver',
    0x7de08b,
    9.5
  );
}

export function castActiveSpell(ctx: EngineContext): boolean {
  if (ctx.player.state.isDead) return false;
  const computed = ctx.player.getComputedStats();
  const attackPower = Math.round(computed.attackPower * ctx.boonMods.ritePowerMult);
  const targetPos = ctx.player.lockedTarget ? ctx.player.lockedTarget.position.clone() : null;
  ctx.player.getForwardVector(tmpFwd);

  const res = ctx.spells.castActiveSpell(ctx.player.position, tmpFwd, targetPos, attackPower);
  if (!res.cast) {
    const msg =
      res.reason === 'essence'
        ? `Need ${res.spell.cost} Curse Essence`
        : res.reason === 'cooldown'
          ? `${res.spell.shortName} recharging...`
          : `${res.spell.name} locked`;
    ctx.hud.showToast(msg, '#a87d6f');
    return false;
  }

  ctx.audio.playSpellCast(SPELL_TO_SFX[res.spell.id], ctx.player.position);
  ctx.player.triggerActionAnim('interact', 0.36);
  ctx.player.addCameraShake(res.spell.id === 'blood_moon_judgment' ? 0.38 : 0.2);

  if (res.dashDelta) {
    const limit = WORLD_HALF - 8;
    const rawX = Math.max(-limit, Math.min(limit, ctx.player.position.x + res.dashDelta.x));
    const rawZ = Math.max(-limit, Math.min(limit, ctx.player.position.z + res.dashDelta.z));
    const solved = ctx.terrain.resolveCollision(rawX, rawZ, PLAYER_CONSTANTS.playerRadius);
    ctx.player.teleportTo(solved.x, solved.z);
    ctx.physics.teleportPlayer(ctx.player.position.x, ctx.player.position.y, ctx.player.position.z);
  }
  return true;
}

export function cycleActiveSpell(ctx: EngineContext): void {
  const next = ctx.spells.cycleSpell();
  ctx.audio.playUiClick();
  ctx.hud.showToast(`Cursed Rite: ${next.name} (${next.cost} ESS)`, next.accentHex);
}

function handleSpellHitZone(ctx: EngineContext, zone: SpellHitRequest): void {
  const elem = SPELL_TO_ELEMENT[zone.spellId];
  const enemyCb = buildEnemyCallbacks(ctx);

  if (zone.isAoE && !zone.hitSet.has('__phys_blast')) {
    zone.hitSet.add('__phys_blast');
    ctx.physics.applyExplosion(
      zone.origin,
      zone.radius + 1.8,
      zone.spellId === 'blood_moon_judgment' ? 14 : 9.5
    );
  }

  const eHits = ctx.enemies.applyAreaDamage(
    zone.origin,
    zone.radius,
    zone.damage,
    zone.poiseDamage,
    elem,
    enemyCb,
    zone.hitSet
  );
  for (const hit of eHits) {
    recordComboHit(ctx);
    ctx.spells.spawnImpactSpark(hit.hitPos, zone.spellId);
    ctx.audio.playHit(zone.isAoE, hit.isCrit, hit.isUndead, hit.hitPos);
    ctx.vfx.spawnFloatingText({ amount: hit.damage, worldPos: hit.hitPos, isCrit: hit.isCrit });
    if (hit.staggered && !hit.killed) ctx.audio.playPoiseBreak(hit.hitPos);
  }

  const hHits = ctx.horrors.applySpellDamage(
    zone.origin,
    zone.radius,
    zone.damage,
    zone.poiseDamage,
    zone.hitSet
  );
  for (const hit of hHits) {
    ctx.encounteredBestiary.add(hit.id);
    recordComboHit(ctx);
    ctx.spells.spawnImpactSpark(hit.hitPos, zone.spellId);
    ctx.audio.playHit(zone.isAoE, false, false, hit.hitPos);
    ctx.vfx.spawnFloatingText({ amount: hit.damage, worldPos: hit.hitPos, isCrit: false });
    if (hit.staggered && !hit.killed) ctx.audio.playPoiseBreak(hit.hitPos);
  }

  handleDestructibleEvents(ctx, ctx.destructibles.checkRadiusSmash(zone.origin, zone.radius));
}

export function stepCombatFrame(ctx: EngineContext, dt: number): void {
  if (ctx.combo.timer > 0) {
    ctx.combo.timer = Math.max(0, ctx.combo.timer - dt);
    if (ctx.combo.timer <= 0) ctx.combo.count = 0;
  }

  const swing = ctx.player.activeSwing;
  if (swing && swing.active) {
    if (swing.hitId !== ctx.lastSwingHitId) {
      ctx.lastSwingHitId = swing.hitId;
      ctx.hitEnemiesThisSwing.clear();
    }

    const hits = ctx.enemies.checkPlayerAttackHits(swing, ctx.hitEnemiesThisSwing);
    for (const hit of hits) {
      recordComboHit(ctx);
      ctx.spells.onMeleeHit();
      addBonusEssence(ctx, CURSE_ESSENCE_CONFIG.onMeleeHit);

      if (hit.isRiposte) {
        let riposteTotal = hit.damage;
        if (!hit.killed && ctx.boonMods.riposteDamageMult > 1) {
          const bonus = Math.max(1, Math.round(hit.damage * (ctx.boonMods.riposteDamageMult - 1)));
          ctx.enemies.applyAreaDamage(hit.hitPos, 1.5, bonus, 12, 'none', buildEnemyCallbacks(ctx));
          riposteTotal += bonus;
        }
        ctx.audio.playRiposteBoom(hit.hitPos);
        ctx.hitStopTimer = 0.095;
        ctx.player.addCameraShake(0.36);
        ctx.vfx.spawnFloatingText({
          amount: riposteTotal,
          worldPos: hit.hitPos.clone().add(new THREE.Vector3(0, 0.55, 0)),
          isCrit: true,
          label: `RIPOSTE ${riposteTotal}!`,
          color: '#ffd260',
        });
      } else {
        ctx.audio.playHit(swing.isHeavy, hit.isCrit, hit.isUndead, hit.hitPos);
        ctx.vfx.spawnFloatingText({ amount: hit.damage, worldPos: hit.hitPos, isCrit: hit.isCrit });
        ctx.player.addCameraShake(swing.isHeavy || hit.isCrit ? 0.24 : 0.12);
        ctx.hitStopTimer = Math.max(ctx.hitStopTimer, swing.isHeavy || hit.isCrit ? 0.05 : 0.032);
      }

      ctx.vfx.spawnHitSparks(hit.hitPos, hit.isCrit ? 0xffd260 : swing.color, hit.isCrit ? 22 : 14);
      ctx.vfx.spawnBloodBurst(hit.hitPos, hit.isUndead);
      if (hit.staggered && !hit.killed) {
        ctx.audio.playPoiseBreak(hit.hitPos);
        ctx.vfx.spawnFloatingText({
          amount: 0,
          worldPos: hit.hitPos.clone().add(new THREE.Vector3(0, 0.5, 0)),
          isCrit: true,
          label: 'STAGGERED!',
          color: '#ffb84d',
        });
      }
      ctx.player.onWeaponHitEnemy(hit.damage);

      if (!hit.killed && ctx.boonMods.burnDamageTotal > 0) {
        const scorch = Math.max(1, Math.round(ctx.boonMods.burnDamageTotal * 0.45));
        ctx.enemies.applyAreaDamage(hit.hitPos, 1.5, scorch, 4, 'ember', buildEnemyCallbacks(ctx));
        ctx.vfx.spawnHitSparks(hit.hitPos, 0xff7038, 6);
        ctx.vfx.spawnFloatingText({
          amount: scorch,
          worldPos: hit.hitPos.clone().add(new THREE.Vector3(-0.3, 0.3, 0)),
          isCrit: false,
          label: `BURN ${scorch}`,
          color: '#ff8a42',
        });
      }

      if (
        !hit.killed &&
        ctx.boonMods.phantomEchoChance > 0 &&
        Math.random() < ctx.boonMods.phantomEchoChance
      ) {
        const echoDmg = Math.max(1, Math.round(hit.damage * ctx.boonMods.phantomEchoDamageMult));
        ctx.enemies.applyAreaDamage(hit.hitPos, 1.8, echoDmg, 10, 'abyssal', buildEnemyCallbacks(ctx));
        ctx.vfx.spawnHitSparks(hit.hitPos, 0x9c86ff, 10);
        ctx.vfx.spawnFloatingText({
          amount: echoDmg,
          worldPos: hit.hitPos.clone().add(new THREE.Vector3(0.3, 0.35, 0)),
          isCrit: false,
          label: `ECHO ${echoDmg}`,
          color: '#b79cff',
        });
      }
    }

    const horrorHits = ctx.horrors.checkPlayerAttackHits(swing, ctx.hitEnemiesThisSwing);
    for (const hit of horrorHits) {
      ctx.encounteredBestiary.add(hit.id);
      recordComboHit(ctx);
      ctx.spells.onMeleeHit();
      addBonusEssence(ctx, CURSE_ESSENCE_CONFIG.onMeleeHit);
      ctx.audio.playHit(swing.isHeavy, hit.isCrit, false, hit.hitPos);
      ctx.vfx.spawnHitSparks(hit.hitPos, hit.isCrit ? 0xffd260 : swing.color, hit.isCrit ? 22 : 14);
      ctx.vfx.spawnBloodBurst(hit.hitPos, false);
      ctx.vfx.spawnFloatingText({ amount: hit.damage, worldPos: hit.hitPos, isCrit: hit.isCrit });
      if (hit.staggered && !hit.killed) ctx.audio.playPoiseBreak(hit.hitPos);
      ctx.player.onWeaponHitEnemy(hit.damage);
      ctx.player.addCameraShake(swing.isHeavy || hit.isCrit ? 0.24 : 0.14);
      ctx.hitStopTimer = Math.max(ctx.hitStopTimer, swing.isHeavy || hit.isCrit ? 0.055 : 0.036);
    }

    handleDestructibleEvents(
      ctx,
      ctx.destructibles.checkWeaponHit(swing.origin, swing.forward, swing.reach, swing.arcCos),
      swing.forward
    );
  }

  if (ctx.player.state.isDodging) {
    handleDestructibleEvents(
      ctx,
      ctx.destructibles.checkRadiusSmash(ctx.player.position, 1.35),
      ctx.player.getForwardVector(tmpFwd)
    );
  }

  ctx.spells.update(dt, (zone) => handleSpellHitZone(ctx, zone));

  for (let i = ctx.activeShockwaves.length - 1; i >= 0; i--) {
    const sw = ctx.activeShockwaves[i]!;
    sw.elapsed += dt;
    const progress = Math.min(1, sw.elapsed / Math.max(0.05, sw.duration));
    const curRadius = progress * sw.maxRadius;

    if (!sw.hitPlayer && !ctx.player.state.isDead) {
      const dist = Math.hypot(
        ctx.player.position.x - sw.position.x,
        ctx.player.position.z - sw.position.z
      );
      if (Math.abs(dist - curRadius) < 1.35) {
        if (ctx.player.airOffsetY > 0.45) {
          sw.hitPlayer = true;
          ctx.audio.playDodgeGraze(ctx.player.position);
          ctx.vfx.spawnFloatingText({
            amount: 0,
            worldPos: ctx.player.position.clone().add(new THREE.Vector3(0, 1.7, 0)),
            isCrit: false,
            label: 'JUMPED!',
            color: '#7ce8ff',
          });
        } else {
          sw.hitPlayer = true;
          handleIncomingDamageToPlayer(ctx, sw.damage, sw.position, sw.enemyId, sw.poiseHit);
        }
      }
    }

    if (sw.elapsed >= sw.duration) {
      ctx.activeShockwaves.splice(i, 1);
    }
  }

  const enemyCallbacks = buildEnemyCallbacks(ctx);
  ctx.enemies.update(dt, ctx.elapsedSec, ctx.player.position, ctx.player.state.isDead, enemyCallbacks);

  ctx.horrors.update(dt, ctx.elapsedSec, ctx.player.position, ctx.player.state.isDead, {
    onAttackHit: (hit) => {
      ctx.encounteredBestiary.add(hit.id);
      handleIncomingDamageToPlayer(ctx, hit.damage, hit.attackerPos, hit.id, hit.unblockable ? 999 : 36);
    },
    onShockwave: (pos, radius, damage, color) => {
      queueShockwave(ctx, pos, radius, damage, 45, color, null);
    },
    onGrowl: (pos, sfxId) => {
      if (!ctx.audio.playSpatialSfx(sfxId, pos, { volume: 0.85, maxDistance: 72 })) {
        ctx.audio.playEnemyGrowl(true, undefined, pos);
      }
    },
    onEngage: (name, pos) => {
      ctx.audio.playBossRoar(pos);
      ctx.hud.showRegionBanner(name.toUpperCase(), 'A Night-Horror Stalks the Mire');
    },
    onDeath: (ev) => handleHorrorDeath(ctx, ev),
  });

  ctx.destructibles.update(dt);
  ctx.traps.update(dt, ctx.elapsedSec, ctx.player.position, {
    onTrapArm: (pos) => ctx.audio.playEnemyTelegraph(pos, true, false),
    onTrapExplode: (pos, damage, radius) => {
      ctx.audio.playBossShockwave(pos);
      ctx.vfx.spawnShockwave(pos, radius, 0xff4a20);
      ctx.physics.applyExplosion(pos, radius + 3.0, 14);
      ctx.player.addCameraShake(0.3);
      const dist = Math.hypot(ctx.player.position.x - pos.x, ctx.player.position.z - pos.z);
      if (dist <= radius) handleIncomingDamageToPlayer(ctx, damage, pos, null, 38);
      ctx.enemies.applyAreaDamage(pos, radius, Math.round(damage * 1.3), 45, 'ember', enemyCallbacks);
      handleDestructibleEvents(ctx, ctx.destructibles.checkRadiusSmash(pos, radius));
    },
  });
}
