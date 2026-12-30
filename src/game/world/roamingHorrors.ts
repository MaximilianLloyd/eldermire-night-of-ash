import * as THREE from 'three';
import type { EnemyHudInfo } from '../types';
import type { TerrainSystem } from '../terrain';
import type { AttackSwingInfo } from '../player';
import { clamp, lerp } from '../rng';
import {
  ROAMING_HORROR_DEFS, computeHorrorDamage, findNearestWaypoint, isBossAttackHit, pickHorrorMove, steerYaw,
  type HorrorAIState, type HorrorMoveDef, type RoamingHorrorAttackHit, type RoamingHorrorCallbacks,
  type RoamingHorrorDeathEvent, type RoamingHorrorDef, type RoamingHorrorLockCandidate,
  type RoamingHorrorPlayerHit, type RoamingHorrorSpellHit,
} from './roamingHorrorDefs';
import { animateRoamingHorrorRig, buildRoamingHorrorMesh, disposeHorrorRig, type HorrorMeshRig } from './roamingHorrorMeshes';

export type {
  RoamingHorrorAttackHit, RoamingHorrorCallbacks, RoamingHorrorDeathEvent,
  RoamingHorrorLockCandidate, RoamingHorrorPlayerHit, RoamingHorrorSpellHit,
};

interface HorrorInst {
  def: RoamingHorrorDef; rig: HorrorMeshRig; pos: THREE.Vector3; yaw: number;
  hp: number; maxHp: number; poise: number; maxPoise: number; alive: boolean;
  phase: 1 | 2; state: HorrorAIState; timer: number; dur: number; wpIdx: number;
  engaged: boolean; engageCd: number; atkCd: number; growlCd: number;
  flashT: number; frostT: number; parried: boolean; move: HorrorMoveDef | null;
  hitsDone: number; waveSent: boolean; dir: THREE.Vector2; kb: THREE.Vector2;
  hover: number; speed: number; stuckT: number; lastPos: THREE.Vector2;
  deadSent: boolean; p2Pend: boolean; engPend: boolean;
}

const SANCTUARY_Z = 110;
const SANCTUARY_SAFE_R = 34;

/** Manages Eldermire's 3 roaming apex world bosses patrolling multi-waypoint routes. */
export class RoamingHorrorManager {
  private readonly scene: THREE.Scene;
  private readonly terrain: TerrainSystem;
  private horrors: HorrorInst[] = [];
  private readonly byId = new Map<string, HorrorInst>();
  private readonly defeated = new Set<string>();
  private readonly pendingDeaths: RoamingHorrorDeathEvent[] = [];

  constructor(scene: THREE.Scene, terrain: TerrainSystem) {
    this.scene = scene;
    this.terrain = terrain;
  }

  public spawnHorrors(defeatedIds: Set<string>): void {
    this.clearHorrors();
    this.defeated.clear();
    this.pendingDeaths.length = 0;

    for (const def of ROAMING_HORROR_DEFS) {
      if (defeatedIds.has(def.id)) { this.defeated.add(def.id); continue; }
      const rig = buildRoamingHorrorMesh(def);
      const [x0, z0] = def.waypoints[0]!;
      const [x1, z1] = def.waypoints[1] ?? [x0, z0];
      const hover = def.canFly ? 1.4 : 0;
      const pos = new THREE.Vector3(x0, this.terrain.getHeight(x0, z0) + hover, z0);
      const yaw = Math.atan2(x1 - x0, z1 - z0);
      rig.root.position.copy(pos);
      rig.root.rotation.y = yaw;
      this.scene.add(rig.root);

      const inst: HorrorInst = {
        def, rig, pos, yaw, hp: def.maxHp, maxHp: def.maxHp, poise: def.maxPoise, maxPoise: def.maxPoise,
        alive: true, phase: 1, state: 'patrol', timer: 0, dur: 0, wpIdx: 1 % def.waypoints.length,
        engaged: false, engageCd: 0, atkCd: 0.9, growlCd: 5 + Math.random() * 6,
        flashT: 0, frostT: 0, parried: false, move: null, hitsDone: 0, waveSent: false,
        dir: new THREE.Vector2(0, 1), kb: new THREE.Vector2(), hover, speed: def.patrolSpeed,
        stuckT: 0, lastPos: new THREE.Vector2(x0, z0), deadSent: false, p2Pend: false, engPend: false,
      };
      this.horrors.push(inst);
      this.byId.set(def.id, inst);
    }
  }

  public update(
    dt: number, timeSec: number, playerPos: THREE.Vector3, playerDead: boolean, cb: RoamingHorrorCallbacks,
  ): void {
    const safeDt = Math.min(dt, 0.05);
    while (this.pendingDeaths.length > 0) cb.onDeath(this.pendingDeaths.shift()!);
    const inSafe = Math.hypot(playerPos.x, playerPos.z - SANCTUARY_Z) < SANCTUARY_SAFE_R;

    for (const h of this.horrors) {
      if (h.state === 'dead') continue;
      h.timer += safeDt;
      h.flashT = Math.max(0, h.flashT - safeDt);
      h.frostT = Math.max(0, h.frostT - safeDt);
      h.engageCd = Math.max(0, h.engageCd - safeDt);
      h.atkCd = Math.max(0, h.atkCd - safeDt);

      if (h.engPend) {
        h.engPend = false;
        if (h.engageCd <= 0) { h.engageCd = 14; cb.onEngage(h.def.name, h.pos.clone()); cb.onGrowl(h.pos.clone(), h.def.engageSfx); }
      }
      if (h.p2Pend) { h.p2Pend = false; cb.onGrowl(h.pos.clone(), 'boss_phase2'); }

      if (h.state === 'dying') {
        animateRoamingHorrorRig(h.rig, h.def, 'dying', h.timer, 1.8, null, 0, timeSec, 0, h.phase, h.flashT);
        if (h.timer >= 1.85) { h.state = 'dead'; h.rig.root.visible = false; }
        continue;
      }

      if (h.state !== 'stagger' && h.poise < h.maxPoise) h.poise = Math.min(h.maxPoise, h.poise + safeDt * 12);
      if (h.kb.lengthSq() > 0.04) {
        const res = this.terrain.resolveCollision(h.pos.x + h.kb.x * safeDt, h.pos.z + h.kb.y * safeDt, h.def.radius);
        h.pos.x = res.x; h.pos.z = res.z; h.kb.multiplyScalar(Math.max(0, 1 - safeDt * 9));
      } else h.kb.set(0, 0);

      const dxP = playerPos.x - h.pos.x;
      const dzP = playerPos.z - h.pos.z;
      const distP = Math.hypot(dxP, dzP);
      const spdMult = (h.frostT > 0 ? 0.68 : 1) * (h.phase === 2 ? 1.14 : 1);
      const nearWp = findNearestWaypoint(h.pos.x, h.pos.z, h.def.waypoints);
      const distRoute = Math.hypot(h.pos.x - nearWp.x, h.pos.z - nearWp.z);

      if ((h.growlCd -= safeDt) <= 0) {
        h.growlCd = h.engaged ? 6.5 + Math.random() * 5 : 10 + Math.random() * 7.5;
        if (distP < 72) cb.onGrowl(h.pos.clone(), h.def.ambientSfx);
      }

      let desiredHover = 0;
      h.speed = 0;
      const out = playerDead || inSafe || distP > h.def.loseTargetRange || distRoute > h.def.leashRange;

      if (h.state === 'patrol') {
        if (!playerDead && !inSafe && distP <= h.def.aggroRange) this.engageHorror(h, cb);
        else { this.stepPatrol(h, safeDt, spdMult); desiredHover = h.def.canFly ? 1.2 + Math.sin(timeSec * 1.4) * 0.95 : 0; }
      } else if (h.state === 'return') {
        if (!playerDead && !inSafe && distP <= h.def.aggroRange * 0.72 && distRoute < h.def.leashRange * 0.55) this.engageHorror(h, cb);
        else {
          const [wx, wz] = h.def.waypoints[h.wpIdx]!;
          const hitWp = this.moveTo(h, wx, wz, h.def.patrolSpeed * 1.25 * spdMult, safeDt);
          desiredHover = h.def.canFly ? 1.6 : 0;
          if (h.timer > 4) h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.04 * safeDt);
          if (hitWp) { h.state = 'patrol'; h.timer = 0; h.engaged = false; h.wpIdx = (h.wpIdx + 1) % h.def.waypoints.length; }
        }
      } else if (h.state === 'stagger') {
        if (h.timer >= h.dur) { h.state = 'chase'; h.timer = 0; h.parried = false; h.atkCd = 0.45; }
      } else if (h.state === 'chase') {
        if (out) { h.state = 'return'; h.timer = 0; h.engaged = false; h.wpIdx = nearWp.index; h.move = null; }
        else {
          h.yaw = steerYaw(h.yaw, Math.atan2(dxP, dzP), h.def.turnSpeed * safeDt);
          const m = h.atkCd <= 0 ? pickHorrorMove(h.def.moves, distP) : null;
          if (m) this.startMove(h, m, dxP, dzP, cb);
          else {
            if (distP > h.def.radius + 1.55) this.moveTo(h, playerPos.x, playerPos.z, h.def.chaseSpeed * spdMult, safeDt);
            desiredHover = h.def.canFly ? clamp((distP - 5.5) * 0.25, 0, 2.2) : 0;
          }
        }
      } else if (h.state === 'windup' && h.move) {
        h.yaw = steerYaw(h.yaw, Math.atan2(dxP, dzP), h.def.turnSpeed * 0.9 * safeDt);
        if (distP > 1e-4) h.dir.set(dxP / distP, dzP / distP);
        if (h.move.kind === 'wing_slam') desiredHover = (h.move.leapHeight ?? 3.2) * Math.sin(clamp(h.timer / Math.max(0.05, h.dur), 0, 1) * Math.PI * 0.5);
        else if (h.move.kind === 'charge' && h.def.canFly) desiredHover = 1.4;
        if (h.timer >= h.dur) { h.state = 'active'; h.timer = 0; h.dur = h.move.activeSec / (h.phase === 2 ? 1.08 : 1); h.hitsDone = 0; h.waveSent = false; }
      } else if (h.state === 'active' && h.move) {
        desiredHover = this.stepActiveMove(h, h.move, safeDt, spdMult, playerPos, playerDead, cb);
      } else if (h.state === 'recovery' && h.timer >= h.dur) {
        h.state = 'chase'; h.timer = 0; h.move = null; h.atkCd = h.phase === 2 ? 0.55 : 0.85;
      }

      h.hover = lerp(h.hover, desiredHover, clamp(safeDt * (h.state === 'active' ? 14 : 6), 0, 1));
      h.pos.y = this.terrain.getHeight(h.pos.x, h.pos.z) + h.hover;
      h.rig.root.position.copy(h.pos);
      h.rig.root.rotation.y = h.yaw;
      animateRoamingHorrorRig(h.rig, h.def, h.state, h.timer, h.dur, h.move, h.speed, timeSec, h.hover, h.phase, h.flashT);
    }
  }

  public checkPlayerAttackHits(swing: AttackSwingInfo, alreadyHitIds: Set<string>): RoamingHorrorPlayerHit[] {
    if (!swing.active) return [];
    const hits: RoamingHorrorPlayerHit[] = [];
    const fLen = Math.hypot(swing.forward.x, swing.forward.z);
    const fx = fLen > 1e-4 ? swing.forward.x / fLen : 0;
    const fz = fLen > 1e-4 ? swing.forward.z / fLen : -1;

    for (const h of this.horrors) {
      if (!this.isTargetable(h) || alreadyHitIds.has(h.def.id)) continue;
      const dx = h.pos.x - swing.origin.x, dz = h.pos.z - swing.origin.z, dist = Math.hypot(dx, dz);
      if (dist > swing.reach + h.def.radius + 0.35 || Math.abs(h.pos.y + h.def.heightOffset * 0.52 - swing.origin.y) > 3.8) continue;
      if (dist > 1.15 && (dx * fx + dz * fz) / dist < swing.arcCos) continue;

      alreadyHitIds.add(h.def.id);
      if (swing.element === 'frost') h.frostT = Math.max(h.frostT, 3.0);
      const { damage, isCrit } = computeHorrorDamage(h.def, swing.damage, swing.element, h.state === 'stagger' && h.parried, swing.isCrit);
      const { killed, staggered } = this.applyDamage(h, damage, swing.poiseDamage);
      const kb = (1 - h.def.knockbackResist) * (swing.isHeavy ? 7.5 : 4.5);
      if (dist > 0.01 && kb > 0.2) { h.kb.x += (dx / dist) * kb; h.kb.y += (dz / dist) * kb; }

      hits.push({ id: h.def.id, name: h.def.name, hitPos: this.hitPos(h), damage, isCrit, killed, staggered });
    }
    return hits;
  }

  public applySpellDamage(
    origin: THREE.Vector3, radius: number, damage: number, poiseDamage: number, hitSet: Set<string>,
  ): RoamingHorrorSpellHit[] {
    const hits: RoamingHorrorSpellHit[] = [];
    for (const h of this.horrors) {
      if (!this.isTargetable(h) || hitSet.has(h.def.id)) continue;
      if (Math.hypot(h.pos.x - origin.x, h.pos.z - origin.z) > radius + h.def.radius + 0.3) continue;
      if (Math.abs(h.pos.y + h.def.heightOffset * 0.5 - origin.y) > radius + 3.8) continue;

      hitSet.add(h.def.id);
      const finalDmg = Math.max(1, Math.round(damage * (h.state === 'stagger' && h.parried ? 1.4 : 1)));
      const { killed, staggered } = this.applyDamage(h, finalDmg, poiseDamage);
      hits.push({ id: h.def.id, name: h.def.name, hitPos: this.hitPos(h), damage: finalDmg, killed, staggered });
    }
    return hits;
  }

  public staggerFromParry(id: string): void {
    const h = this.byId.get(id);
    if (!h || !this.isTargetable(h)) return;
    h.state = 'stagger'; h.timer = 0; h.dur = 1.85;
    h.parried = true; h.poise = h.maxPoise; h.move = null; h.flashT = 0.24; h.atkCd = 0.95;
  }

  public getActiveBossHud(playerPos: THREE.Vector3): EnemyHudInfo | null {
    let best: HorrorInst | null = null;
    let bestSq = Infinity;
    for (const h of this.horrors) {
      if (!this.isTargetable(h)) continue;
      const dSq = (h.pos.x - playerPos.x) ** 2 + (h.pos.z - playerPos.z) ** 2;
      const rng = h.engaged ? 48 : 30;
      if (dSq <= rng * rng && dSq < bestSq) { bestSq = dSq; best = h; }
    }
    if (!best) return null;
    return {
      id: best.def.id, name: best.def.name,
      subtitle: best.phase === 2 ? `${best.def.subtitle} — Enraged` : best.def.subtitle,
      hp: best.hp, maxHp: best.maxHp, isBoss: true,
      position: new THREE.Vector3(best.pos.x, best.pos.y + best.def.heightOffset + 0.65, best.pos.z),
      staggered: best.state === 'stagger',
    };
  }

  public getLockOnCandidates(playerPos: THREE.Vector3, maxRange: number): RoamingHorrorLockCandidate[] {
    const maxSq = maxRange * maxRange;
    const list: Array<{ dSq: number; item: RoamingHorrorLockCandidate }> = [];
    for (const h of this.horrors) {
      if (!this.isTargetable(h)) continue;
      const dSq = (h.pos.x - playerPos.x) ** 2 + (h.pos.z - playerPos.z) ** 2;
      if (dSq <= maxSq) list.push({ dSq, item: { id: h.def.id, position: h.pos.clone(), heightOffset: h.def.heightOffset, name: h.def.name } });
    }
    list.sort((a, b) => a.dSq - b.dSq);
    return list.map((c) => c.item);
  }

  public getDefeatedIds(): string[] { return Array.from(this.defeated); }
  public dispose(): void { this.clearHorrors(); this.pendingDeaths.length = 0; }

  private isTargetable(h: HorrorInst): boolean { return h.alive && h.state !== 'dying' && h.state !== 'dead'; }
  private hitPos(h: HorrorInst): THREE.Vector3 { return new THREE.Vector3(h.pos.x, h.pos.y + h.def.heightOffset * 0.6, h.pos.z); }

  private clearHorrors(): void {
    for (const h of this.horrors) disposeHorrorRig(h.rig, this.scene);
    this.horrors = [];
    this.byId.clear();
  }

  private engageHorror(h: HorrorInst, cb: RoamingHorrorCallbacks): void {
    h.state = 'chase'; h.timer = 0; h.atkCd = Math.min(h.atkCd, 0.45);
    if (!h.engaged) {
      h.engaged = true;
      if (h.engageCd <= 0) { h.engageCd = 14; cb.onEngage(h.def.name, h.pos.clone()); cb.onGrowl(h.pos.clone(), h.def.engageSfx); }
    }
  }

  private stepPatrol(h: HorrorInst, dt: number, spdMult: number): void {
    const [wx, wz] = h.def.waypoints[h.wpIdx]!;
    const hitWp = this.moveTo(h, wx, wz, h.def.patrolSpeed * spdMult, dt);
    h.stuckT += dt;
    if (h.stuckT >= 2.6) {
      const moved = Math.hypot(h.pos.x - h.lastPos.x, h.pos.z - h.lastPos.y);
      h.lastPos.set(h.pos.x, h.pos.z); h.stuckT = 0;
      if (moved < 1.2) h.wpIdx = (h.wpIdx + 1) % h.def.waypoints.length;
    }
    if (hitWp) { h.wpIdx = (h.wpIdx + 1) % h.def.waypoints.length; h.lastPos.set(h.pos.x, h.pos.z); h.stuckT = 0; }
  }

  private moveTo(h: HorrorInst, tx: number, tz: number, speed: number, dt: number): boolean {
    const dx = tx - h.pos.x;
    const dz = tz - h.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= 2.4) return true;
    h.yaw = steerYaw(h.yaw, Math.atan2(dx, dz), h.def.turnSpeed * dt);
    const step = Math.min(dist, speed * dt);
    const res = this.terrain.resolveCollision(h.pos.x + Math.sin(h.yaw) * step, h.pos.z + Math.cos(h.yaw) * step, h.def.radius);
    h.pos.x = res.x; h.pos.z = res.z; h.speed = speed;
    return false;
  }

  private startMove(h: HorrorInst, m: HorrorMoveDef, dxP: number, dzP: number, cb: RoamingHorrorCallbacks): void {
    h.move = m; h.state = 'windup'; h.timer = 0;
    h.dur = m.telegraphSec / (h.phase === 2 ? 1.12 : 1);
    h.hitsDone = 0; h.waveSent = false;
    const len = Math.hypot(dxP, dzP);
    if (len > 1e-4) h.dir.set(dxP / len, dzP / len);
    else h.dir.set(Math.sin(h.yaw), Math.cos(h.yaw));
    cb.onGrowl(h.pos.clone(), h.def.attackSfx);
  }

  private stepActiveMove(
    h: HorrorInst, m: HorrorMoveDef, dt: number, spdMult: number,
    playerPos: THREE.Vector3, playerDead: boolean, cb: RoamingHorrorCallbacks,
  ): number {
    const frac = clamp(h.timer / Math.max(0.05, h.dur), 0, 1);
    if (m.lungeSpeed) {
      const spd = m.lungeSpeed * spdMult;
      const res = this.terrain.resolveCollision(h.pos.x + h.dir.x * spd * dt, h.pos.z + h.dir.y * spd * dt, h.def.radius);
      h.pos.x = res.x; h.pos.z = res.z; h.speed = spd;
    }

    let hover = 0;
    if (m.kind === 'leap_slam') hover = Math.sin(frac * Math.PI) * (m.leapHeight ?? 4.2);
    else if (m.kind === 'wing_slam') hover = Math.max(0, (1 - frac * 1.4) * (m.leapHeight ?? 3.2));
    else if (m.kind === 'charge' && m.leapHeight) hover = Math.sin(frac * Math.PI) * m.leapHeight;

    const totalHits = m.comboHits ?? 1;
    const thresh = totalHits === 2 ? (h.hitsDone === 0 ? 0.24 : 0.68) : (m.kind === 'leap_slam' ? 0.72 : 0.32);
    if (h.hitsDone < totalHits && frac >= thresh) {
      h.hitsDone++;
      if (!playerDead && isBossAttackHit(h.pos.x, h.pos.y, h.pos.z, h.yaw, m, playerPos)) {
        cb.onAttackHit({
          id: h.def.id, name: h.def.name,
          damage: Math.round(m.damage * (h.phase === 2 ? 1.12 : 1)),
          attackerPos: h.pos.clone(), unblockable: m.unblockable,
        });
      }
    }

    const waveAt = m.kind === 'leap_slam' ? 0.86 : 0.45;
    if (!h.waveSent && m.shockwaveRadius && frac >= waveAt) {
      h.waveSent = true;
      const imp = new THREE.Vector3(h.pos.x, this.terrain.getHeight(h.pos.x, h.pos.z) + 0.15, h.pos.z);
      cb.onShockwave(imp, m.shockwaveRadius, Math.round((m.shockwaveDamage ?? m.damage) * (h.phase === 2 ? 1.12 : 1)), m.shockwaveColor ?? h.def.accentColor);
      cb.onGrowl(imp, 'boss_shockwave');
    }

    if (h.timer >= h.dur) { h.state = 'recovery'; h.timer = 0; h.dur = m.recoverySec / (h.phase === 2 ? 1.12 : 1); }
    return hover;
  }

  private applyDamage(h: HorrorInst, dmg: number, poiseDmg: number): { killed: boolean; staggered: boolean } {
    h.hp = Math.max(0, h.hp - dmg);
    h.flashT = 0.16;
    if (h.state === 'patrol' || h.state === 'return') {
      h.state = 'chase'; h.timer = 0; h.atkCd = Math.min(h.atkCd, 0.35);
      if (!h.engaged) { h.engaged = true; h.engPend = true; }
    }
    if (h.phase === 1 && h.hp > 0 && h.hp <= h.maxHp * 0.5) { h.phase = 2; h.p2Pend = true; }

    let staggered = false;
    if (h.hp > 0) {
      h.poise -= poiseDmg;
      if (h.poise <= 0 && h.state !== 'stagger') {
        h.poise = h.maxPoise; h.state = 'stagger'; h.timer = 0; h.dur = 1.15;
        h.parried = false; h.move = null; staggered = true;
      }
    }

    const killed = h.hp <= 0;
    if (killed && !h.deadSent) {
      h.deadSent = true; h.alive = false; h.state = 'dying'; h.timer = 0; h.dur = 1.85; h.move = null;
      this.defeated.add(h.def.id);
      this.pendingDeaths.push({
        id: h.def.id, name: h.def.name, position: h.pos.clone(),
        xpReward: h.def.xpReward, weaponId: h.def.weaponId, relicId: h.def.relicId,
      });
    }
    return { killed, staggered };
  }
}
