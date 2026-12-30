import * as THREE from 'three';
import type { KnightActionKind } from '../playerAnimations';
import type { WeaponClass } from '../types';
import { getWeaponById } from '../weapons';
import type { WeatherKind } from '../weather/weatherSystem';
import type { NightEventType } from '../world/nightEvents';
import { castActiveSpell } from './combatLoop';
import { openPendingBoonDraft } from './interactions';
import type { EngineContext } from './types';

const CLASS_WEAPON_ID: Record<WeaponClass, string> = {
  dagger: 'bone_kris',
  sword: 'cursed_iron_longsword',
  axe: 'gallows_greataxe',
  polearm: 'mire_fang_spear',
  greatsword: 'ashen_sovereign_greatsword',
  scythe: 'witch_iron_scythe',
};

/**
 * Builds the deterministic test & Playwright verification harness exposed by
 * `GameEngine.getTestHarness()`, preserving all 16 core verification methods
 * plus expansion, weather, night-event, boon, bestiary, and Rapier3D physics probes.
 */
export function createTestHarness(ctx: EngineContext) {
  return {
    startNewGame: () => {
      if (ctx.mode !== 'playing') {
        ctx.startGame(false);
      }
    },
    /**
     * Advances gameplay simulation `count` ticks. Rendering is opt-in (`render = false`)
     * so headless SwiftShader physics/animation tests never stall on CDP readback.
     */
    stepFrames: (count: number, dt = 1 / 60, render = false) => {
      for (let i = 0; i < count; i++) {
        ctx.elapsedSec += dt;
        ctx.updateGameplay(dt);
      }
      if (render) {
        ctx.renderFrame();
      }
    },
    renderFrame: () => {
      ctx.renderFrame();
    },
    getKnightBounds: () => ctx.player.getKnightWorldBounds(),
    setPlayerPosition: (x: number, z: number, yaw = 0) => {
      ctx.player.teleportTo(x, z, yaw);
      ctx.physics.teleportPlayer(
        ctx.player.position.x,
        ctx.player.position.y,
        ctx.player.position.z
      );
      ctx.syncAudioListener();
    },
    triggerRoll: (forward: number, right: number) => {
      ctx.player.state.stamina = ctx.player.state.maxStamina;
      return ctx.player.triggerDodge({ forward, right });
    },
    triggerJump: () => ctx.player.triggerJump(),
    setMoveInput: (
      forward: number,
      right: number,
      sprint = false,
      block = false
    ) => {
      if (forward === 0 && right === 0 && !sprint && !block) {
        ctx.testMoveOverride = null;
      } else {
        ctx.testMoveOverride = { forward, right, sprint, block };
      }
    },
    equipTestWeaponClass: (weaponClass: WeaponClass) => {
      const w = getWeaponById(CLASS_WEAPON_ID[weaponClass]);
      ctx.player.addWeapon(w);
      if (w.instanceId) {
        ctx.player.equipWeapon(w.instanceId, 0);
        if (ctx.player.state.activeSlot !== 0) {
          ctx.player.swapActiveWeapon();
        }
      }
    },
    triggerLightAttack: () => {
      ctx.player.state.stamina = ctx.player.state.maxStamina;
      return ctx.player.triggerLightAttack();
    },
    triggerHeavyAttack: () => {
      ctx.player.state.stamina = ctx.player.state.maxStamina;
      return ctx.player.triggerHeavyAttack();
    },
    triggerAction: (kind: KnightActionKind) => {
      ctx.player.triggerActionAnim(kind, 0.55);
    },
    toggleFirstPerson: () => ctx.player.toggleFirstPerson(),
    simulateEnemyHit: (parry = false) => {
      if (parry && !ctx.player.state.isParryWindow) {
        ctx.player.setBlocking(false);
        ctx.player.setBlocking(true);
      }
      const attackerPos = ctx.player.position
        .clone()
        .add(ctx.player.getForwardVector().multiplyScalar(2.0));
      const res = ctx.player.takeDamage(18, attackerPos, 20);
      if (res === 'parry') {
        ctx.audio.playParry(ctx.player.position);
        ctx.vfx.spawnParryFlash(
          ctx.player.position.clone().add(new THREE.Vector3(0, 1.4, 0))
        );
      }
      return res;
    },
    getAudioDebug: () => ctx.audio.getSpatialDebugStats(),
    testSpatialSoundAt: (sfxId: string, x: number, y: number, z: number) =>
      ctx.audio.playSpatialSfx(sfxId, { x, y, z }, { volume: 0.8, maxDistance: 80 }),
    getEnemySamplePoses: () =>
      ctx.enemies.getEnemySamplePoses(ctx.player.position, 55),

    // Expansion & Rapier3D physics verification hooks
    getPhysicsStats: () => ctx.physics.getDebugInfo(),
    triggerSpell: () => {
      ctx.spells.essence = ctx.spells.maxEssence;
      return castActiveSpell(ctx);
    },
    setWeather: (kind: WeatherKind) => {
      ctx.weather.setWeather(kind);
    },
    triggerNightEvent: (type: NightEventType) =>
      ctx.nightEvents.triggerEvent(type, ctx.player.position, undefined, ctx.player.facingYaw),
    openBestiary: () => {
      ctx.openBestiary();
    },
    openBoonDraft: () => openPendingBoonDraft(ctx, true),
    triggerPhysicsExplosion: () => {
      const center = ctx.player.position
        .clone()
        .add(ctx.player.getForwardVector().multiplyScalar(3.5));
      ctx.physics.applyExplosion(center, 12, 16);
      ctx.vfx.spawnShockwave(center, 6.5, 0xff8a24);
    },
    getNpcPositions: () => ctx.npcs.getNpcPositions(),
  };
}
