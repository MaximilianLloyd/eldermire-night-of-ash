import * as THREE from 'three';
import {
  CURSE_ESSENCE_CONFIG,
  SPELL_CATALOG,
  SPELL_LIST,
  getSpellIconSvg,
  type SpellCastResult,
  type SpellDef,
  type SpellHitRequest,
  type SpellId,
} from './spellDefs';
import { SpellVfxManager, type CrescentWaveHandle } from './spellVfx';

export {
  CURSE_ESSENCE_CONFIG,
  SPELL_CATALOG,
  SPELL_LIST,
  getSpellIconSvg,
  type SpellCastResult,
  type SpellDef,
  type SpellHitRequest,
  type SpellId,
};

interface ActiveCrescentSpell {
  kind: 'soul_crescent';
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  speed: number;
  baseRadius: number;
  damage: number;
  poiseDamage: number;
  hitSet: Set<string>;
  age: number;
  maxAge: number;
  visual: CrescentWaveHandle;
}

interface ActiveFlameNovaSpell {
  kind: 'cursed_flame_nova';
  origin: THREE.Vector3;
  maxRadius: number;
  damage: number;
  poiseDamage: number;
  hitSet: Set<string>;
  age: number;
  expandDuration: number;
}

interface ActivePhantomWakeSpell {
  kind: 'phantom_step';
  origin: THREE.Vector3;
  radius: number;
  damage: number;
  poiseDamage: number;
  hitSet: Set<string>;
  age: number;
  duration: number;
}

interface ActiveBloodMoonSpell {
  kind: 'blood_moon_judgment';
  strikePos: THREE.Vector3;
  radius: number;
  damage: number;
  poiseDamage: number;
  hitSet: Set<string>;
  age: number;
  telegraphSec: number;
  burnEndSec: number;
}

type ActiveSpellInstance =
  | ActiveCrescentSpell
  | ActiveFlameNovaSpell
  | ActivePhantomWakeSpell
  | ActiveBloodMoonSpell;

function safeForwardXZ(forward: THREE.Vector3): THREE.Vector3 {
  const dir = new THREE.Vector3(forward.x, 0, forward.z);
  const lenSq = dir.lengthSq();
  if (lenSq < 1e-6) {
    return new THREE.Vector3(0, 0, -1);
  }
  return dir.multiplyScalar(1 / Math.sqrt(lenSq));
}

export class SpellSystem {
  public essence: number = CURSE_ESSENCE_CONFIG.initialEssence;
  public maxEssence: number = CURSE_ESSENCE_CONFIG.maxEssence;
  public activeSpellIndex = 0;
  public unlockedSpells: Set<SpellId>;

  private readonly vfx: SpellVfxManager;
  private readonly cooldowns: Record<SpellId, number> = {
    soul_crescent: 0,
    cursed_flame_nova: 0,
    phantom_step: 0,
    blood_moon_judgment: 0,
  };
  private readonly activeSpells: ActiveSpellInstance[] = [];
  private phantomInvulnSec = 0;
  private phantomBuffSec = 0;

  constructor(scene: THREE.Scene) {
    this.vfx = new SpellVfxManager(scene);
    // Start with the first 3 Cursed Rites immediately usable; Blood Moon Judgment unlocks at Lv2 / Seal / Boss
    this.unlockedSpells = new Set<SpellId>([
      'soul_crescent',
      'cursed_flame_nova',
      'phantom_step',
    ]);
  }

  getActiveSpell(): SpellDef {
    return SPELL_LIST[this.activeSpellIndex] ?? SPELL_LIST[0];
  }

  isUnlocked(id: SpellId): boolean {
    return this.unlockedSpells.has(id);
  }

  unlockSpell(id: SpellId): boolean {
    if (this.unlockedSpells.has(id)) return false;
    this.unlockedSpells.add(id);
    return true;
  }

  /**
   * Synchronizes rite unlocks with campaign progress (Level >= 2, any Elder Seal, or any Boss defeated).
   * Returns any newly unlocked SpellIds for HUD notifications.
   */
  syncUnlocks(playerLevel: number, sealsBroken = 0, bossesDefeated = 0): SpellId[] {
    const newlyUnlocked: SpellId[] = [];
    if (
      !this.unlockedSpells.has('blood_moon_judgment') &&
      (playerLevel >= SPELL_CATALOG.blood_moon_judgment.unlockLevel ||
        sealsBroken >= 1 ||
        bossesDefeated >= 1)
    ) {
      this.unlockedSpells.add('blood_moon_judgment');
      newlyUnlocked.push('blood_moon_judgment');
    }
    return newlyUnlocked;
  }

  cycleSpell(): SpellDef {
    const total = SPELL_LIST.length;
    for (let step = 1; step <= total; step++) {
      const candidate = (this.activeSpellIndex + step) % total;
      if (this.unlockedSpells.has(SPELL_LIST[candidate].id)) {
        this.activeSpellIndex = candidate;
        return SPELL_LIST[candidate];
      }
    }
    return this.getActiveSpell();
  }

  selectSpell(index: number): SpellDef {
    const total = SPELL_LIST.length;
    const normalized = ((Math.trunc(index) % total) + total) % total;
    if (this.unlockedSpells.has(SPELL_LIST[normalized].id)) {
      this.activeSpellIndex = normalized;
    }
    return this.getActiveSpell();
  }

  addEssence(amount: number): void {
    if (!Number.isFinite(amount)) return;
    this.essence = Math.max(0, Math.min(this.maxEssence, this.essence + amount));
  }

  onMeleeHit(): void {
    this.addEssence(CURSE_ESSENCE_CONFIG.onMeleeHit);
  }

  onParry(): void {
    this.addEssence(CURSE_ESSENCE_CONFIG.onParry);
  }

  onEnemyKill(): void {
    this.addEssence(CURSE_ESSENCE_CONFIG.onKill);
  }

  getEssenceRatio(): number {
    return this.maxEssence > 0 ? this.essence / this.maxEssence : 0;
  }

  getCooldownRemaining(id: SpellId): number {
    return Math.max(0, this.cooldowns[id] ?? 0);
  }

  getCooldownRatio(id: SpellId): number {
    const def = SPELL_CATALOG[id];
    const rem = this.cooldowns[id] ?? 0;
    if (!def || def.cooldownSec <= 0 || rem <= 0) return 0;
    return Math.min(1, rem / def.cooldownSec);
  }

  isPhantomInvulnerable(): boolean {
    return this.phantomInvulnSec > 0;
  }

  getDamageBuffRemaining(): number {
    return Math.max(0, this.phantomBuffSec);
  }

  getDamageBuffMultiplier(): number {
    return this.phantomBuffSec > 0 ? CURSE_ESSENCE_CONFIG.phantomStepDamageMult : 1.0;
  }

  canCast(id?: SpellId): boolean {
    const spellId = id ?? this.getActiveSpell().id;
    const def = SPELL_CATALOG[spellId];
    if (!def) return false;
    if (!this.unlockedSpells.has(spellId)) return false;
    if ((this.cooldowns[spellId] ?? 0) > 0.001) return false;
    return this.essence >= def.cost;
  }

  spawnImpactSpark(worldPos: THREE.Vector3, spellId: SpellId): void {
    const def = SPELL_CATALOG[spellId];
    this.vfx.spawnHitSpark(worldPos, def.accentColor, 10);
  }

  castActiveSpell(
    origin: THREE.Vector3,
    forward: THREE.Vector3,
    targetPos: THREE.Vector3 | null,
    attackPower: number,
  ): SpellCastResult {
    const spell = this.getActiveSpell();
    if (!this.unlockedSpells.has(spell.id)) {
      return { cast: false, spell, reason: 'locked' };
    }
    if ((this.cooldowns[spell.id] ?? 0) > 0.001) {
      return { cast: false, spell, reason: 'cooldown' };
    }
    if (this.essence < spell.cost) {
      return { cast: false, spell, reason: 'essence' };
    }

    this.essence = Math.max(0, this.essence - spell.cost);
    this.cooldowns[spell.id] = spell.cooldownSec;

    const power = Math.max(10, Number.isFinite(attackPower) ? attackPower : 22);
    const buffMult = this.getDamageBuffMultiplier();
    const computedDamage = Math.round((spell.baseDamage + power * spell.damageMult) * buffMult);
    const dirXZ = safeForwardXZ(forward);

    switch (spell.id) {
      case 'soul_crescent': {
        let waveDir = dirXZ;
        if (targetPos) {
          const toTarget = new THREE.Vector3(targetPos.x - origin.x, 0, targetPos.z - origin.z);
          if (toTarget.lengthSq() > 0.25 && toTarget.lengthSq() <= 26 * 26) {
            waveDir = toTarget.normalize();
          }
        }
        const launchPos = origin.clone().addScaledVector(waveDir, 1.0);
        const speed = 22.5;
        const maxAge = spell.range / speed;
        const visual = this.vfx.createCrescentWave(launchPos, waveDir);
        this.activeSpells.push({
          kind: 'soul_crescent',
          pos: launchPos,
          dir: waveDir,
          speed,
          baseRadius: spell.radius,
          damage: computedDamage,
          poiseDamage: spell.poiseDamage,
          hitSet: new Set<string>(),
          age: 0,
          maxAge,
          visual,
        });
        return { cast: true, spell, sfxId: spell.sfxId, reason: 'ok' };
      }

      case 'cursed_flame_nova': {
        const blastOrigin = origin.clone();
        this.vfx.spawnFlameNova(blastOrigin, spell.radius, 0.72);
        this.activeSpells.push({
          kind: 'cursed_flame_nova',
          origin: blastOrigin,
          maxRadius: spell.radius,
          damage: computedDamage,
          poiseDamage: spell.poiseDamage,
          hitSet: new Set<string>(),
          age: 0,
          expandDuration: 0.36,
        });
        return { cast: true, spell, sfxId: spell.sfxId, reason: 'ok' };
      }

      case 'phantom_step': {
        const dashDelta = dirXZ.clone().multiplyScalar(CURSE_ESSENCE_CONFIG.phantomStepDist);
        const startPos = origin.clone();
        const destPos = startPos.clone().add(dashDelta);
        this.phantomInvulnSec = Math.max(
          this.phantomInvulnSec,
          CURSE_ESSENCE_CONFIG.phantomStepIframeSec,
        );
        this.phantomBuffSec = CURSE_ESSENCE_CONFIG.phantomStepBuffSec;
        this.vfx.spawnPhantomStep(startPos, destPos, dirXZ);

        this.activeSpells.push({
          kind: 'phantom_step',
          origin: startPos,
          radius: spell.radius,
          damage: computedDamage,
          poiseDamage: spell.poiseDamage,
          hitSet: new Set<string>(),
          age: 0,
          duration: 0.22,
        });

        return {
          cast: true,
          spell,
          dashDelta,
          sfxId: spell.sfxId,
          invulnSec: CURSE_ESSENCE_CONFIG.phantomStepIframeSec,
          damageBuffSec: CURSE_ESSENCE_CONFIG.phantomStepBuffSec,
          damageBuffMult: CURSE_ESSENCE_CONFIG.phantomStepDamageMult,
          reason: 'ok',
        };
      }

      case 'blood_moon_judgment': {
        let strikePos: THREE.Vector3;
        if (targetPos) {
          const dx = targetPos.x - origin.x;
          const dz = targetPos.z - origin.z;
          const distSq = dx * dx + dz * dz;
          if (distSq <= spell.range * spell.range) {
            strikePos = targetPos.clone();
          } else {
            const dist = Math.sqrt(distSq);
            const scale = spell.range / dist;
            strikePos = new THREE.Vector3(
              origin.x + dx * scale,
              targetPos.y,
              origin.z + dz * scale,
            );
          }
        } else {
          strikePos = origin.clone().addScaledVector(dirXZ, 8.5);
        }

        const telegraphSec = 0.28;
        this.vfx.spawnBloodMoonJudgment(strikePos, spell.radius, telegraphSec, 1.45);
        this.activeSpells.push({
          kind: 'blood_moon_judgment',
          strikePos,
          radius: spell.radius,
          damage: computedDamage,
          poiseDamage: spell.poiseDamage,
          hitSet: new Set<string>(),
          age: 0,
          telegraphSec,
          burnEndSec: telegraphSec + 0.34,
        });
        return { cast: true, spell, sfxId: spell.sfxId, reason: 'ok' };
      }
    }
  }

  update(dt: number, onDamageZone: (zone: SpellHitRequest) => void): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    if (safeDt <= 0) return;

    // Passive Curse Essence trickle
    if (this.essence < this.maxEssence) {
      this.addEssence(CURSE_ESSENCE_CONFIG.passivePerSec * safeDt);
    }

    // Tick spell cooldowns
    for (const def of SPELL_LIST) {
      if (this.cooldowns[def.id] > 0) {
        this.cooldowns[def.id] = Math.max(0, this.cooldowns[def.id] - safeDt);
      }
    }

    // Tick Phantom Step timers
    if (this.phantomInvulnSec > 0) {
      this.phantomInvulnSec = Math.max(0, this.phantomInvulnSec - safeDt);
    }
    if (this.phantomBuffSec > 0) {
      this.phantomBuffSec = Math.max(0, this.phantomBuffSec - safeDt);
    }

    // Update active spell hitboxes
    for (let i = this.activeSpells.length - 1; i >= 0; i--) {
      const inst = this.activeSpells[i];
      inst.age += safeDt;

      switch (inst.kind) {
        case 'soul_crescent': {
          inst.pos.addScaledVector(inst.dir, inst.speed * safeDt);
          const progress = Math.min(1, inst.age / inst.maxAge);
          const widthScale = 1.0 + progress * 0.45;
          const alpha = progress > 0.72 ? Math.max(0, (1 - progress) / 0.28) : 1.0;
          inst.visual.updatePose(inst.pos, alpha, widthScale, safeDt);

          onDamageZone({
            origin: inst.pos,
            radius: inst.baseRadius * (1 + progress * 0.25),
            damage: inst.damage,
            poiseDamage: inst.poiseDamage,
            isAoE: false,
            spellId: 'soul_crescent',
            hitSet: inst.hitSet,
          });

          if (inst.age >= inst.maxAge) {
            inst.visual.destroy();
            this.activeSpells.splice(i, 1);
          }
          break;
        }

        case 'cursed_flame_nova': {
          const p = Math.min(1, inst.age / inst.expandDuration);
          const currentRadius = 0.9 + (inst.maxRadius - 0.9) * (1 - Math.pow(1 - p, 2));
          onDamageZone({
            origin: inst.origin,
            radius: currentRadius,
            damage: inst.damage,
            poiseDamage: inst.poiseDamage,
            isAoE: true,
            spellId: 'cursed_flame_nova',
            hitSet: inst.hitSet,
          });
          if (inst.age >= inst.expandDuration) {
            this.activeSpells.splice(i, 1);
          }
          break;
        }

        case 'phantom_step': {
          onDamageZone({
            origin: inst.origin,
            radius: inst.radius,
            damage: inst.damage,
            poiseDamage: inst.poiseDamage,
            isAoE: true,
            spellId: 'phantom_step',
            hitSet: inst.hitSet,
          });
          if (inst.age >= inst.duration) {
            this.activeSpells.splice(i, 1);
          }
          break;
        }

        case 'blood_moon_judgment': {
          if (inst.age >= inst.telegraphSec) {
            onDamageZone({
              origin: inst.strikePos,
              radius: inst.radius,
              damage: inst.damage,
              poiseDamage: inst.poiseDamage,
              isAoE: true,
              spellId: 'blood_moon_judgment',
              hitSet: inst.hitSet,
            });
          }
          if (inst.age >= inst.burnEndSec) {
            this.activeSpells.splice(i, 1);
          }
          break;
        }
      }
    }

    this.vfx.update(safeDt);
  }

  resetForRespawn(): void {
    for (const inst of this.activeSpells) {
      if (inst.kind === 'soul_crescent') {
        inst.visual.destroy();
      }
    }
    this.activeSpells.length = 0;
    for (const def of SPELL_LIST) {
      this.cooldowns[def.id] = 0;
    }
    this.phantomInvulnSec = 0;
    this.phantomBuffSec = 0;
    this.essence = Math.max(this.essence, CURSE_ESSENCE_CONFIG.respawnMinEssence);
  }

  dispose(): void {
    for (const inst of this.activeSpells) {
      if (inst.kind === 'soul_crescent') {
        inst.visual.destroy();
      }
    }
    this.activeSpells.length = 0;
    this.vfx.dispose();
  }
}
