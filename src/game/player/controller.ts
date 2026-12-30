import * as THREE from 'three';
import type { KnightActionKind } from '../playerAnimations';
import type { TerrainSystem } from '../terrain';
import type { TextureLibrary } from '../textures';
import type {
  PlayerAttributes,
  PlayerCombatState,
  RelicDef,
  SaveDataV1,
  WeaponDef,
} from '../types';
import { createCameraState } from './camera';
import {
  applyTakeDamage,
  cancelAttack,
  createCombatRuntime,
  setBlockingAction,
  triggerDodgeAction,
  triggerHeavyAction,
  triggerLightAction,
  type CombatHost,
} from './combatActions';
import {
  addConsumableToState,
  applyConsumableItem,
  applyXpGain,
  salvageRelicFromState,
  salvageWeaponFromState,
  unequipRelicFromState,
} from './inventory';
import { buildKnightRig } from './knightRig';
import {
  applyNewGameReset,
  applySaveState,
  applyShrineRest,
  applyTeleport,
  snapCameraNow,
  stepPlayerUpdate,
  tryTriggerJump,
  type PlayerLifecycleCtx,
} from './lifecycle';
import { createLocomotionState } from './locomotion';
import {
  computePlayerStats,
  createInitialPlayerState,
  ensureRelicInstance,
  ensureWeaponInstance,
  equipRelicInState,
  equipWeaponInState,
  getActiveWeaponFromState,
  syncVitalsToStats,
  type InstanceAllocator,
} from './stats';
import {
  clamp,
  disposeObjectTree,
  normalizeAngle,
  type AttackSwingInfo,
  type CameraState,
  type CombatRuntime,
  type ComputedPlayerStats,
  type DamageOutcome,
  type FirstPersonRigBundle,
  type KnightRigBundle,
  type LocomotionState,
  type LockedTargetInfo,
  type PlayerBoonModifiers,
  type PlayerCallbacks,
  type PlayerInputState,
} from './types';
import {
  buildFirstPersonRig,
  computeKnightWorldBounds,
  equipWeaponVisuals,
} from './weaponRig';

export class PlayerController {
  public readonly root: THREE.Group;
  public readonly position: THREE.Vector3;
  public readonly state: PlayerCombatState;
  public readonly lanternLight: THREE.PointLight;
  public readonly velocity = new THREE.Vector3();

  public activeSwing: AttackSwingInfo | null = null;
  public lockedTarget: LockedTargetInfo | null = null;
  public cameraYaw = 0;
  public cameraPitch = -0.24;
  public facingYaw = 0;
  public lastDamageTaken = 0;

  private readonly scene: THREE.Scene;
  private readonly terrain: TerrainSystem;
  private readonly callbacks: PlayerCallbacks;
  private readonly rig: KnightRigBundle;
  private readonly fpRig: FirstPersonRigBundle;
  private readonly loco: LocomotionState;
  private readonly camState: CameraState;
  private readonly combat: CombatRuntime;
  private readonly combatHost: CombatHost;
  private readonly lifecycleCtx: PlayerLifecycleCtx;

  private boonMods: PlayerBoonModifiers = {};
  private elapsedTime = 0;
  private instanceSeq = 1;
  private readonly alloc: InstanceAllocator = {
    nextId: (prefix: string) => `${prefix}_${this.instanceSeq++}`,
  };

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    terrain: TerrainSystem,
    textures: TextureLibrary,
    callbacks: PlayerCallbacks = {}
  ) {
    this.scene = scene;
    this.terrain = terrain;
    this.callbacks = callbacks;

    this.state = createInitialPlayerState(this.alloc);
    this.loco = createLocomotionState();
    this.camState = createCameraState();
    this.combat = createCombatRuntime();

    const built = buildKnightRig(textures);
    this.rig = built.rig;
    this.fpRig = buildFirstPersonRig(built.materials);

    this.root = this.rig.root;
    this.position = this.root.position;
    this.lanternLight = this.rig.lanternLight;

    this.combatHost = {
      state: this.state,
      combat: this.combat,
      loco: this.loco,
      root: this.root,
      velocity: this.velocity,
      terrain: this.terrain,
      callbacks: this.callbacks,
      getActiveWeapon: () => this.getActiveWeapon(),
      getComputedStats: () => this.getComputedStats(),
      getForwardVector: (out) => this.getForwardVector(out),
      getCameraYaw: () => this.cameraYaw,
      getFacingYaw: () => this.facingYaw,
      setFacingYaw: (yaw) => {
        this.facingYaw = yaw;
      },
      getLockedTarget: () => this.lockedTarget,
      getActiveSwing: () => this.activeSwing,
      setActiveSwing: (swing) => {
        this.activeSwing = swing;
      },
      setLastDamageTaken: (dmg) => {
        this.lastDamageTaken = dmg;
      },
      addCameraShake: (amt) => this.addCameraShake(amt),
    };

    this.lifecycleCtx = {
      state: this.state,
      rig: this.rig,
      fpRig: this.fpRig,
      loco: this.loco,
      camState: this.camState,
      combat: this.combat,
      combatHost: this.combatHost,
      velocity: this.velocity,
      camera,
      terrain: this.terrain,
      callbacks: this.callbacks,
      alloc: this.alloc,
      getElapsedTime: () => this.elapsedTime,
      addElapsedTime: (dt) => {
        this.elapsedTime += dt;
      },
      getCameraYaw: () => this.cameraYaw,
      setCameraYaw: (v) => {
        this.cameraYaw = v;
      },
      getCameraPitch: () => this.cameraPitch,
      setCameraPitch: (v) => {
        this.cameraPitch = v;
      },
      getFacingYaw: () => this.facingYaw,
      setFacingYaw: (v) => {
        this.facingYaw = v;
      },
      getLockedTarget: () => this.lockedTarget,
      setLockedTarget: (t) => {
        this.lockedTarget = t;
      },
      clearBoonsAndTransient: () => {
        this.boonMods = {};
        this.activeSwing = null;
        this.lockedTarget = null;
        this.lastDamageTaken = 0;
      },
      getActiveWeapon: () => this.getActiveWeapon(),
      getComputedStats: () => this.getComputedStats(),
      syncVitals: (refill, delta) => this.syncVitals(refill, delta),
      setVisualEquipment: () => this.setVisualEquipment(),
    };

    this.scene.add(this.fpRig.fpRig);
    this.scene.add(this.root);
    this.setVisualEquipment();
    this.syncVitals(true);
    this.teleportTo(0, 110, 0);
  }

  public get yaw(): number {
    return this.cameraYaw;
  }

  public set yaw(value: number) {
    this.cameraYaw = normalizeAngle(value);
    this.facingYaw = this.cameraYaw;
    this.root.rotation.y = this.facingYaw;
  }

  public get airOffsetY(): number {
    return this.loco.airOffsetY;
  }

  public get isJumping(): boolean {
    return this.loco.isJumping;
  }

  public getActiveWeapon(): WeaponDef {
    return getActiveWeaponFromState(this.state);
  }

  public getComputedStats(): ComputedPlayerStats {
    return computePlayerStats(this.state, this.boonMods);
  }

  public getDerivedStats(): ComputedPlayerStats {
    return this.getComputedStats();
  }

  public setBoonModifiers(mods: PlayerBoonModifiers | null): void {
    this.boonMods = mods ? { ...mods } : {};
    this.syncVitals(false, true);
  }

  public getBoonModifiers(): PlayerBoonModifiers {
    return { ...this.boonMods };
  }

  private syncVitals(refill = false, grantIncreaseDelta = false): void {
    syncVitalsToStats(this.state, this.getComputedStats(), refill, grantIncreaseDelta);
  }

  public swapActiveWeapon(): void {
    if (!this.state.secondaryWeapon || this.state.isDead) return;
    this.state.activeSlot = this.state.activeSlot === 0 ? 1 : 0;
    cancelAttack(this.combatHost);
    this.setVisualEquipment();
    this.syncVitals(false);
    this.triggerActionAnim('swap', 0.28);
  }

  public equipWeapon(instanceId: string, slot: 0 | 1): void {
    if (!equipWeaponInState(this.state, instanceId, slot)) return;
    cancelAttack(this.combatHost);
    this.setVisualEquipment();
    this.syncVitals(false);
  }

  public salvageWeapon(instanceId: string): number {
    const xpValue = salvageWeaponFromState(this.state, instanceId);
    if (xpValue > 0) this.grantXp(xpValue);
    return xpValue;
  }

  public equipRelic(instanceId: string, slot: 0 | 1): void {
    if (!equipRelicInState(this.state, instanceId, slot)) return;
    this.syncVitals(false, true);
  }

  public unequipRelic(slot: 0 | 1): void {
    if (!unequipRelicFromState(this.state, slot)) return;
    this.syncVitals(false);
  }

  public salvageRelic(instanceId: string): number {
    const xpValue = salvageRelicFromState(this.state, instanceId);
    if (xpValue > 0) this.grantXp(xpValue);
    return xpValue;
  }

  public addWeapon(w: WeaponDef): void {
    const item = ensureWeaponInstance(w, this.alloc);
    this.state.weaponsInventory.push(item);
    if (!this.state.secondaryWeapon) this.state.secondaryWeapon = item;
  }

  public addRelic(r: RelicDef): void {
    const item = ensureRelicInstance(r, this.alloc);
    this.state.relicsInventory.push(item);
    if (!this.state.relics[0]) this.equipRelic(item.instanceId ?? item.id, 0);
    else if (!this.state.relics[1]) this.equipRelic(item.instanceId ?? item.id, 1);
  }

  public addConsumable(id: string, count: number): void {
    addConsumableToState(this.state, id, count);
  }

  public getConsumableCount(id: string): number {
    return this.state.consumables.find((c) => c.id === id)?.count ?? 0;
  }

  public useConsumable(id: string): { used: boolean; message: string; effect?: string } {
    return applyConsumableItem(this.state, this.getComputedStats(), id, {
      heal: (amt) => this.heal(amt),
      grantXp: (amt) => this.grantXp(amt),
      triggerActionAnim: (kind, sec) => this.triggerActionAnim(kind, sec),
      callbacks: this.callbacks,
    });
  }

  public heal(amount: number): number {
    if (this.state.isDead || amount <= 0) return 0;
    const stats = this.getComputedStats();
    const before = this.state.hp;
    this.state.hp = Math.min(stats.maxHp, this.state.hp + Math.round(amount));
    return this.state.hp - before;
  }

  public onWeaponHitEnemy(damageDealt?: number): number {
    const stats = this.getComputedStats();
    const pctHeal =
      stats.lifestealPct > 0
        ? Math.max(1, Math.round((damageDealt ?? stats.attackPower) * stats.lifestealPct))
        : 0;
    const total = stats.lifesteal + pctHeal;
    return total > 0 ? this.heal(total) : 0;
  }

  public onEnemyKilled(): number {
    const stats = this.getComputedStats();
    return stats.hpOnKill > 0 ? this.heal(stats.hpOnKill) : 0;
  }

  public grantXp(amount: number): { leveledUp: boolean; newLevel: number } {
    const res = applyXpGain(this.state, amount);
    if (res.leveledUp) {
      const next = this.getComputedStats();
      this.state.maxHp = next.maxHp;
      this.state.maxStamina = next.maxStamina;
      this.state.hp = Math.min(next.maxHp, this.state.hp + Math.round(next.maxHp * 0.35));
      this.state.stamina = next.maxStamina;
      this.combat.levelUpGlowTimer = 1.6;
      this.triggerActionAnim('levelup', 0.95);
      this.callbacks.onLevelUp?.(this.state.level);
    }
    return res;
  }

  public allocateAttribute(attr: keyof PlayerAttributes): boolean {
    if (this.state.skillPoints <= 0) return false;
    this.state.attributes[attr] += 1;
    this.state.skillPoints -= 1;
    this.syncVitals(false, true);
    return true;
  }

  public restAtShrine(): void {
    applyShrineRest(this.lifecycleCtx);
  }

  public resetToNewGame(): void {
    applyNewGameReset(this.lifecycleCtx);
  }

  public teleportTo(x: number, z: number, yaw?: number): void {
    applyTeleport(this.lifecycleCtx, x, z, yaw);
  }

  public setVisualEquipment(): void {
    equipWeaponVisuals(this.rig, this.fpRig, this.getActiveWeapon());
  }

  public applyLoadedState(save: SaveDataV1): void {
    applySaveState(this.lifecycleCtx, save);
  }

  public addCameraShake(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.camState.cameraShake = Math.min(0.85, this.camState.cameraShake + amount);
  }

  public toggleFirstPerson(): boolean {
    this.state.firstPerson = !this.state.firstPerson;
    this.rig.rollPivot.visible = !this.state.firstPerson;
    this.fpRig.fpRig.visible = this.state.firstPerson;
    this.cameraPitch = clamp(this.cameraPitch, -1.05, 0.62);
    snapCameraNow(this.lifecycleCtx);
    return this.state.firstPerson;
  }

  public triggerActionAnim(kind: KnightActionKind, durationSec = 0.55): void {
    if (this.state.isDead) return;
    this.loco.actionKind = kind;
    this.loco.actionTimer = 0;
    this.loco.actionDuration = Math.max(0.18, durationSec);
  }

  public triggerJump(): boolean {
    return tryTriggerJump(this.lifecycleCtx);
  }

  public getKnightWorldBounds() {
    return computeKnightWorldBounds(this.rig, this.terrain);
  }

  public setLockedTarget(target: LockedTargetInfo | null): void {
    this.lockedTarget = target;
    this.camState.lockFlickAccum = 0;
  }

  public getForwardVector(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(-Math.sin(this.facingYaw), 0, -Math.cos(this.facingYaw)).normalize();
  }

  public getWorldCenter(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(this.root.position.x, this.root.position.y + 1.12, this.root.position.z);
  }

  public setBlocking(blocking: boolean): void {
    setBlockingAction(this.combatHost, blocking);
  }

  public triggerLightAttack(): boolean {
    return triggerLightAction(this.combatHost);
  }

  public triggerHeavyAttack(): boolean {
    return triggerHeavyAction(this.combatHost);
  }

  public triggerDodge(dirInput?: { forward: number; right: number }): boolean {
    return triggerDodgeAction(this.combatHost, dirInput);
  }

  public takeDamage(
    rawDamage: number,
    attackerPos?: THREE.Vector3,
    poiseHit = 20
  ): DamageOutcome {
    return applyTakeDamage(this.combatHost, rawDamage, attackerPos, poiseHit);
  }

  public update(dt: number, input: PlayerInputState): void {
    stepPlayerUpdate(this.lifecycleCtx, dt, input);
  }

  public dispose(): void {
    this.scene.remove(this.root);
    this.scene.remove(this.fpRig.fpRig);
    disposeObjectTree(this.root);
    disposeObjectTree(this.fpRig.fpRig);
  }
}
