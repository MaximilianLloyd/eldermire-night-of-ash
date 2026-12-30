import * as THREE from 'three';
import { PLAYER_CONSTANTS, WORLD_HALF, xpForLevel } from './config';
import type {
  ActiveBuff,
  ConsumableDef,
  PlayerAttributes,
  PlayerCombatState,
  RelicDef,
  SaveDataV1,
  SurfaceType,
  WeaponClass,
  WeaponDef,
  WeaponElement,
} from './types';
import type { TerrainSystem } from './terrain';
import type { TextureLibrary } from './textures';
import { applyPS1Material } from './postprocess';
import { getPreloadedModel } from './modelLoader';
import { getStarterWeapon, buildWeaponMesh } from './weapons';
import { CONSUMABLE_CATALOG, getStarterConsumables } from './items';

export interface AttackSwingInfo {
  active: boolean;
  hitId: number;
  isHeavy: boolean;
  comboIndex: number;
  weapon: WeaponDef;
  origin: THREE.Vector3;
  forward: THREE.Vector3;
  reach: number;
  arcCos: number;
  damage: number;
  poiseDamage: number;
  isCrit: boolean;
  critChance?: number;
  element: WeaponElement;
  elementDamage?: number;
  color: number;
}

export interface PlayerInputState {
  forward: number; // -1..1
  right: number; // -1..1
  sprint: boolean;
  block: boolean;
  mouseDeltaX: number;
  mouseDeltaY: number;
  sensitivity: number;
  invertY: boolean;
}

export interface PlayerCallbacks {
  onFootstep?: (surface: SurfaceType, sprinting: boolean) => void;
  onSwing?: (weaponClass: WeaponClass, heavy: boolean, swing: AttackSwingInfo) => void;
  onDodge?: () => void;
  onLevelUp?: (newLevel: number) => void;
  onHomeward?: () => void;
}

export interface ComputedPlayerStats {
  maxHp: number;
  maxStamina: number;
  staminaRegen: number;
  attackPower: number;
  damageMult: number;
  critChance: number;
  damageReduction: number;
  hpOnKill: number;
  xpMult: number;
  lanternRadiusMult: number;
  poise: number;
  attackSpeedMult: number;
  lifesteal: number;
  activeElement: WeaponElement;
  elementDamage: number;
  healPotencyMult: number;
}

export type DamageOutcome = 'dodged' | 'parry' | 'block' | 'hit' | 'dead';

export interface LockedTargetInfo {
  id: string;
  position: THREE.Vector3;
  heightOffset?: number;
}

interface AttackAnimProfile {
  baseDuration: number;
  activeStart: number;
  activeEnd: number;
  damageMult: number;
  poiseMult: number;
  reachBonus: number;
  arcCos: number;
  lungeSpeed: number;
  slashTiltZ: number;
  slashSweepSign: number;
}

const ELEMENT_COLORS: Record<WeaponElement, number> = {
  none: 0xd8e2ec,
  silver: 0xdff4ff,
  venom: 0x6ce37c,
  frost: 0x72d4ff,
  ember: 0xff7b2f,
  abyssal: 0xb67bff,
};

const BASE_ARMOR_DR = 0.08;
const BASE_POISE = 24;
const BASE_LANTERN_DISTANCE = 19;
const BASE_LANTERN_INTENSITY = 3.5;
const WORLD_EDGE_MARGIN = 6;
const EYE_HEIGHT = 1.62;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(current: number, target: number, t: number): number {
  const diff = normalizeAngle(target - current);
  return current + diff * clamp(t, 0, 1);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(0.0001, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function getConsumableDef(id: string): ConsumableDef | undefined {
  const catalog: unknown = CONSUMABLE_CATALOG;
  if (Array.isArray(catalog)) {
    return (catalog as ConsumableDef[]).find((c) => c.id === id);
  }
  if (catalog && typeof catalog === 'object') {
    return (catalog as Record<string, ConsumableDef | undefined>)[id];
  }
  return undefined;
}

function disposeObjectTree(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      const mat = child.material;
      if (Array.isArray(mat)) {
        for (const m of mat) m.dispose();
      } else if (mat) {
        mat.dispose();
      }
    }
  });
}

function clearGroupChildren(group: THREE.Group, disposeMeshes = false): void {
  while (group.children.length > 0) {
    const child = group.children[group.children.length - 1];
    group.remove(child);
    if (disposeMeshes) {
      disposeObjectTree(child);
    }
  }
}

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
  private readonly camera: THREE.PerspectiveCamera;
  private readonly terrain: TerrainSystem;
  private readonly textures: TextureLibrary;
  private readonly callbacks: PlayerCallbacks;

  // Articulated 3rd-person Ancient Cursed Knight rig
  private readonly modelRoot: THREE.Group;
  private readonly pelvisGroup: THREE.Group;
  private readonly torsoPivot: THREE.Group;
  private readonly headPivot: THREE.Group;
  private readonly leftHipPivot: THREE.Group;
  private readonly rightHipPivot: THREE.Group;
  private readonly leftKneePivot: THREE.Group;
  private readonly rightKneePivot: THREE.Group;
  private readonly leftShoulderPivot: THREE.Group;
  private readonly leftElbowPivot: THREE.Group;
  private readonly rightShoulderPivot: THREE.Group;
  private readonly rightElbowPivot: THREE.Group;
  private readonly shieldGroup: THREE.Group;
  private readonly weaponMount: THREE.Group;
  private readonly weaponVisualHolder: THREE.Group;
  private readonly weaponAuraMesh: THREE.Mesh;
  private readonly weaponAuraMat: THREE.MeshBasicMaterial;
  private readonly lanternPivot: THREE.Group;
  private readonly lanternFlameMesh: THREE.Mesh;
  private readonly lanternFlameMat: THREE.MeshBasicMaterial;
  private readonly capeSegments: THREE.Group[] = [];
  private readonly eyeLeftMat: THREE.MeshBasicMaterial;
  private readonly eyeRightMat: THREE.MeshBasicMaterial;
  private readonly sigilMat: THREE.MeshBasicMaterial;
  private readonly parryRingMesh: THREE.Mesh;
  private readonly parryRingMat: THREE.MeshBasicMaterial;
  private readonly plateMat: THREE.MeshLambertMaterial;
  private readonly trimMat: THREE.MeshLambertMaterial;
  private readonly slashArcGroup: THREE.Group;
  private readonly slashArcMesh: THREE.Mesh;
  private readonly slashArcMat: THREE.MeshBasicMaterial;

  // First-person King's Field viewmodel rig (synced directly to camera in scene)
  private readonly fpRig: THREE.Group;
  private readonly fpRightArm: THREE.Group;
  private readonly fpWeaponHolder: THREE.Group;
  private readonly fpWeaponAuraMesh: THREE.Mesh;
  private readonly fpWeaponAuraMat: THREE.MeshBasicMaterial;
  private readonly fpLeftArm: THREE.Group;
  private readonly fpParryRingMesh: THREE.Mesh;
  private readonly fpParryRingMat: THREE.MeshBasicMaterial;

  // Movement & animation timers
  private elapsedTime = 0;
  private stridePhase = 0;
  private footstepDistAcc = 0;
  private smoothSpeed = 0;
  private lastFacingYaw = 0;
  private angularTurnVel = 0;
  private lastMoveInputX = 0;
  private lastMoveInputZ = 0;
  private isSprinting = false;
  private sprintExhausted = false;
  private staminaRegenDelay = 0;

  // Dodge state
  private dodgeTimer = 0;
  private dodgeIframeTimer = 0;
  private readonly dodgeDir = new THREE.Vector3(0, 0, -1);

  // Block & Parry state
  private blockInputHeld = false;
  private parryTimer = 0;
  private parryCooldown = 0;
  private parryFlashTimer = 0;
  private blockBlend = 0;

  // Combat attack state
  private attackTimer = 0;
  private attackDuration = 0.5;
  private attackComboIndex = 0;
  private attackIsHeavy = false;
  private attackProfile: AttackAnimProfile | null = null;
  private attackSwingEmitted = false;
  private attackLungeApplied = false;
  private comboWindowTimer = 0;
  private queuedLightAttack = false;
  private queuedHeavyAttack = false;
  private swingHitCounter = 0;
  private slashArcAlpha = 0;

  // Hit / Stagger / Level-up / Death feedback
  private hitFlashTimer = 0;
  private staggerTimer = 0;
  private levelUpGlowTimer = 0;
  private deathAnimTimer = 0;
  private cameraShake = 0;

  // Camera spring damping state
  private readonly smoothCamPos = new THREE.Vector3();
  private readonly smoothLookAt = new THREE.Vector3();
  private cameraInitialized = false;

  // Scratch vectors (zero per-frame allocations)
  private readonly tmpCamTarget = new THREE.Vector3();
  private readonly tmpLookTarget = new THREE.Vector3();

  // Monotonic unique instance ID counter
  private instanceSeq = 1;

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    terrain: TerrainSystem,
    textures: TextureLibrary,
    callbacks: PlayerCallbacks = {}
  ) {
    this.scene = scene;
    this.camera = camera;
    this.terrain = terrain;
    this.textures = textures;
    this.callbacks = callbacks;

    // 1. Initialize combat & inventory state
    const starterWeapon = this.ensureWeaponInstance(getStarterWeapon());
    const initialAttributes: PlayerAttributes = {
      vit: 3,
      str: 3,
      dex: 3,
      end: 3,
    };

    this.state = {
      hp: PLAYER_CONSTANTS.baseHp + initialAttributes.vit * PLAYER_CONSTANTS.hpPerVit,
      maxHp: PLAYER_CONSTANTS.baseHp + initialAttributes.vit * PLAYER_CONSTANTS.hpPerVit,
      stamina: PLAYER_CONSTANTS.baseStamina + initialAttributes.end * PLAYER_CONSTANTS.staminaPerEnd,
      maxStamina:
        PLAYER_CONSTANTS.baseStamina + initialAttributes.end * PLAYER_CONSTANTS.staminaPerEnd,
      xp: 0,
      xpToNext: xpForLevel(1),
      totalXpEarned: 0,
      level: 1,
      skillPoints: 0,
      attributes: initialAttributes,
      primaryWeapon: starterWeapon,
      secondaryWeapon: null,
      activeSlot: 0,
      relics: [null, null],
      weaponsInventory: [starterWeapon],
      relicsInventory: [],
      consumables: getStarterConsumables().map((c) => ({ ...c })),
      buffs: [],
      isBlocking: false,
      isParryWindow: false,
      isDodging: false,
      isAttacking: false,
      isDead: false,
      firstPerson: false,
    };

    // 2. Shared PS1/PS2 character materials
    this.plateMat = new THREE.MeshLambertMaterial({
      map: this.textures.cursedPlate,
      color: 0xaab2be,
    });
    applyPS1Material(this.plateMat);

    this.trimMat = new THREE.MeshLambertMaterial({
      map: this.textures.rustedIron,
      color: 0x8f7454,
    });
    applyPS1Material(this.trimMat);

    const darkIronMat = new THREE.MeshLambertMaterial({
      map: this.textures.rustedIron,
      color: 0x3b4048,
    });
    applyPS1Material(darkIronMat);

    const clothMat = new THREE.MeshLambertMaterial({
      map: this.textures.crimsonCloth,
      color: 0x8b2832,
      side: THREE.DoubleSide,
    });
    applyPS1Material(clothMat);

    const boneTrimMat = new THREE.MeshLambertMaterial({
      map: this.textures.bone,
      color: 0xc8bfa6,
    });
    applyPS1Material(boneTrimMat);

    const visorVoidMat = new THREE.MeshBasicMaterial({ color: 0x050608 });
    this.eyeLeftMat = new THREE.MeshBasicMaterial({ color: 0x8cf4ff });
    this.eyeRightMat = new THREE.MeshBasicMaterial({ color: 0x8cf4ff });
    this.sigilMat = new THREE.MeshBasicMaterial({
      color: 0x74d8ff,
      transparent: true,
      opacity: 0.78,
    });

    // 3. Build articulated Ancient Cursed Knight root (~1.85 units tall, facing -Z)
    this.root = new THREE.Group();
    this.root.name = 'CursedKnightRoot';
    this.position = this.root.position;
    this.modelRoot = new THREE.Group();
    this.root.add(this.modelRoot);

    // --- Pelvis / Hips & Tassets ---
    this.pelvisGroup = new THREE.Group();
    this.pelvisGroup.position.set(0, 0.88, 0);
    this.modelRoot.add(this.pelvisGroup);

    const pelvisCore = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.28), this.plateMat);
    this.pelvisGroup.add(pelvisCore);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.085, 0.32), darkIronMat);
    belt.position.y = 0.04;
    this.pelvisGroup.add(belt);

    const beltBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.095, 0.04), this.trimMat);
    beltBuckle.position.set(0, 0.04, -0.165);
    this.pelvisGroup.add(beltBuckle);

    // Armored hip tassets (left & right)
    for (const side of [-1, 1] as const) {
      const tasset = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.26, 0.26), this.plateMat);
      tasset.position.set(side * 0.23, -0.1, 0);
      tasset.rotation.z = side * 0.18;
      this.pelvisGroup.add(tasset);

      const tassetRim = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.04, 0.27), this.trimMat);
      tassetRim.position.set(side * 0.24, -0.21, 0);
      tassetRim.rotation.z = side * 0.18;
      this.pelvisGroup.add(tassetRim);
    }

    // Front tattered tabard strip
    const tabard = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.44), clothMat);
    tabard.position.set(0, -0.22, -0.165);
    tabard.rotation.x = -0.06;
    this.pelvisGroup.add(tabard);

    // --- Hanging Wrought-Iron Hip Lantern ---
    this.lanternPivot = new THREE.Group();
    this.lanternPivot.position.set(-0.27, 0.01, 0.12);
    this.pelvisGroup.add(this.lanternPivot);

    const lanternHook = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.09, 5), darkIronMat);
    lanternHook.position.y = -0.045;
    this.lanternPivot.add(lanternHook);

    const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.06, 6), darkIronMat);
    lanternCap.position.y = -0.1;
    this.lanternPivot.add(lanternCap);

    const lanternGlassMat = new THREE.MeshBasicMaterial({
      color: 0xffa844,
      transparent: true,
      opacity: 0.72,
    });
    const lanternGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.056, 0.046, 0.14, 6),
      lanternGlassMat
    );
    lanternGlass.position.y = -0.19;
    this.lanternPivot.add(lanternGlass);

    this.lanternFlameMat = new THREE.MeshBasicMaterial({ color: 0xffe09a });
    this.lanternFlameMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.038, 0),
      this.lanternFlameMat
    );
    this.lanternFlameMesh.position.y = -0.19;
    this.lanternPivot.add(this.lanternFlameMesh);

    const lanternBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.062, 0.072, 0.038, 6),
      darkIronMat
    );
    lanternBase.position.y = -0.27;
    this.lanternPivot.add(lanternBase);

    // Four wrought-iron lantern cage struts
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.16, 0.014), darkIronMat);
      strut.position.set(Math.cos(a) * 0.056, -0.19, Math.sin(a) * 0.056);
      this.lanternPivot.add(strut);
    }

    // Warm dynamic lantern PointLight mounted on root so it lights forest in both 3P & 1P
    this.lanternLight = new THREE.PointLight(
      0xff9f45,
      BASE_LANTERN_INTENSITY,
      BASE_LANTERN_DISTANCE,
      1.35
    );
    this.lanternLight.position.set(-0.28, 1.18, 0.08);
    this.root.add(this.lanternLight);

    // --- Articulated Armored Legs & Greaves ---
    const leftLeg = this.buildLeg(darkIronMat);
    this.leftHipPivot = leftLeg.hip;
    this.leftKneePivot = leftLeg.knee;
    this.leftHipPivot.position.set(-0.14, 0.84, 0);
    this.modelRoot.add(this.leftHipPivot);

    const rightLeg = this.buildLeg(darkIronMat);
    this.rightHipPivot = rightLeg.hip;
    this.rightKneePivot = rightLeg.knee;
    this.rightHipPivot.position.set(0.14, 0.84, 0);
    this.modelRoot.add(this.rightHipPivot);

    // --- Torso / Cuirass / Pauldrons / Sigils ---
    this.torsoPivot = new THREE.Group();
    this.torsoPivot.position.set(0, 0.92, 0);
    this.modelRoot.add(this.torsoPivot);

    // Tapered abdomen plate
    const abdomen = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.22, 0.26), darkIronMat);
    abdomen.position.y = 0.1;
    this.torsoPivot.add(abdomen);

    // Main obsidian-iron cuirass
    const cuirass = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.42, 0.32), this.plateMat);
    cuirass.position.y = 0.34;
    this.torsoPivot.add(cuirass);

    // Sculpted sternum ridge
    const chestRidge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.36, 0.07), this.plateMat);
    chestRidge.position.set(0, 0.34, -0.16);
    this.torsoPivot.add(chestRidge);

    // Weathered bronze shoulder-to-chest trim straps & gorget collar
    const gorget = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.21, 0.11, 7),
      this.trimMat
    );
    gorget.position.set(0, 0.56, 0);
    this.torsoPivot.add(gorget);

    for (const side of [-1, 1] as const) {
      const chestTrim = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.38, 0.34), this.trimMat);
      chestTrim.position.set(side * 0.16, 0.35, 0);
      chestTrim.rotation.z = side * 0.18;
      this.torsoPivot.add(chestTrim);
    }

    // Spectral curse sigils (chest front + spine back)
    const chestSigil = new THREE.Mesh(new THREE.OctahedronGeometry(0.058, 0), this.sigilMat);
    chestSigil.scale.set(0.8, 1.35, 0.25);
    chestSigil.position.set(0, 0.36, -0.198);
    this.torsoPivot.add(chestSigil);

    const backSigil = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), this.sigilMat);
    backSigil.scale.set(0.75, 1.4, 0.22);
    backSigil.position.set(0, 0.36, 0.168);
    this.torsoPivot.add(backSigil);

    // Articulated Jagged Gothic Pauldrons
    for (const side of [-1, 1] as const) {
      const pauldronGroup = new THREE.Group();
      pauldronGroup.position.set(side * 0.33, 0.47, 0);

      const mainPlate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.28), this.plateMat);
      mainPlate.rotation.z = -side * 0.28;
      pauldronGroup.add(mainPlate);

      const upperLame = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.24), this.trimMat);
      upperLame.position.set(side * 0.03, 0.09, 0);
      upperLame.rotation.z = -side * 0.42;
      pauldronGroup.add(upperLame);

      const jaggedSpike = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 4), darkIronMat);
      jaggedSpike.position.set(side * 0.12, 0.14, 0);
      jaggedSpike.rotation.z = -side * 0.62;
      pauldronGroup.add(jaggedSpike);

      this.torsoPivot.add(pauldronGroup);
    }

    // --- Iconic Horned / Crowned Gothic Greathelm ---
    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 0.6, 0);
    this.torsoPivot.add(this.headPivot);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 0.1, 7), darkIronMat);
    neck.position.y = 0.03;
    this.headPivot.add(neck);

    const scultaHelm = getPreloadedModel('cursed_knight_helm', 0.8);
    if (scultaHelm) {
      // Sculta helm spectral_eyes face +Z; Cursed Knight model faces -Z -> rotate 180 deg
      scultaHelm.rotation.y = Math.PI;
      scultaHelm.position.y = 0.04;
      scultaHelm.scale.setScalar(0.95);
      this.headPivot.add(scultaHelm);
    } else {
      const helmDome = new THREE.Mesh(
        new THREE.CylinderGeometry(0.145, 0.165, 0.27, 7),
        this.plateMat
      );
      helmDome.position.y = 0.18;
      this.headPivot.add(helmDome);

      const helmTopCap = new THREE.Mesh(
        new THREE.ConeGeometry(0.15, 0.11, 7),
        this.plateMat
      );
      helmTopCap.position.y = 0.36;
      this.headPivot.add(helmTopCap);

      // Pointed Sallet Visor Beak facing -Z
      const visorBeak = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.15, 0.15), this.plateMat);
      visorBeak.position.set(0, 0.15, -0.11);
      visorBeak.rotation.x = 0.14;
      this.headPivot.add(visorBeak);

      const browCrest = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.24, 0.22), this.trimMat);
      browCrest.position.set(0, 0.25, -0.08);
      this.headPivot.add(browCrest);

      // Dark recessed visor slit
      const visorSlit = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.044, 0.04), visorVoidMat);
      visorSlit.position.set(0, 0.175, -0.172);
      this.headPivot.add(visorSlit);

      // Two eerie glowing spectral eye slits
      const eyeLeft = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.02, 0.02), this.eyeLeftMat);
      eyeLeft.position.set(-0.052, 0.176, -0.188);
      eyeLeft.rotation.z = -0.12;
      this.headPivot.add(eyeLeft);

      const eyeRight = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.02, 0.02), this.eyeRightMat);
      eyeRight.position.set(0.052, 0.176, -0.188);
      eyeRight.rotation.z = 0.12;
      this.headPivot.add(eyeRight);

      // Crowned jagged brow-circlet & Twin swept obsidian horns
      const crownBand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.165, 0.162, 0.045, 7),
        this.trimMat
      );
      crownBand.position.y = 0.285;
      this.headPivot.add(crownBand);

      for (let i = -2; i <= 2; i++) {
        const a = i * 0.48;
        const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.085, 4), this.trimMat);
        tooth.position.set(Math.sin(a) * 0.155, 0.34, -Math.cos(a) * 0.155);
        this.headPivot.add(tooth);
      }

      for (const side of [-1, 1] as const) {
        const hornLower = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.22, 5), darkIronMat);
        hornLower.position.set(side * 0.16, 0.31, -0.02);
        hornLower.rotation.z = -side * 0.85;
        hornLower.rotation.x = -0.35;
        this.headPivot.add(hornLower);

        const hornTip = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.22, 5), boneTrimMat);
        hornTip.position.set(side * 0.25, 0.42, 0.05);
        hornTip.rotation.z = -side * 0.28;
        hornTip.rotation.x = -0.42;
        this.headPivot.add(hornTip);
      }
    }

    // --- Tattered Multi-Segment Animated Dark-Crimson Cape ---
    const capeSpecs = [
      { width: 0.56, height: 0.24, yOffset: 0.49, zOffset: 0.17 },
      { width: 0.54, height: 0.28, yOffset: -0.23, zOffset: 0.01 },
      { width: 0.58, height: 0.30, yOffset: -0.27, zOffset: 0.01 },
      { width: 0.62, height: 0.26, yOffset: -0.29, zOffset: 0.01 },
    ];
    let capeParent: THREE.Object3D = this.torsoPivot;
    for (let i = 0; i < capeSpecs.length; i++) {
      const spec = capeSpecs[i];
      const seg = new THREE.Group();
      seg.position.set(0, spec.yOffset, spec.zOffset);

      const panel = new THREE.Mesh(new THREE.PlaneGeometry(spec.width, spec.height), clothMat);
      panel.position.y = -spec.height * 0.5;
      seg.add(panel);

      // Ragged tattered tails on the bottom hem segment
      if (i === capeSpecs.length - 1) {
        const tailOffsets = [-0.22, -0.06, 0.1, 0.23];
        const tailHeights = [0.22, 0.16, 0.25, 0.18];
        for (let t = 0; t < tailOffsets.length; t++) {
          const tail = new THREE.Mesh(
            new THREE.PlaneGeometry(0.11, tailHeights[t]),
            clothMat
          );
          tail.position.set(tailOffsets[t], -spec.height - tailHeights[t] * 0.46, 0);
          seg.add(tail);
        }
      }

      capeParent.add(seg);
      this.capeSegments.push(seg);
      capeParent = seg;
    }

    // --- Left Arm + Weathered Iron Kite-Buckler Shield ---
    this.leftShoulderPivot = new THREE.Group();
    this.leftShoulderPivot.position.set(-0.34, 0.45, 0);
    this.torsoPivot.add(this.leftShoulderPivot);

    const leftUpperArm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.28, 0.14), this.plateMat);
    leftUpperArm.position.y = -0.14;
    this.leftShoulderPivot.add(leftUpperArm);

    this.leftElbowPivot = new THREE.Group();
    this.leftElbowPivot.position.set(0, -0.27, 0);
    this.leftShoulderPivot.add(this.leftElbowPivot);

    const leftForearm = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.27, 0.135), darkIronMat);
    leftForearm.position.y = -0.13;
    this.leftElbowPivot.add(leftForearm);

    const leftCurseBand = new THREE.Mesh(new THREE.BoxGeometry(0.138, 0.04, 0.145), this.sigilMat);
    leftCurseBand.position.y = -0.18;
    this.leftElbowPivot.add(leftCurseBand);

    // Kite-buckler shield mounted on left forearm
    const shieldBuild = this.buildBucklerShield(darkIronMat, boneTrimMat);
    this.shieldGroup = shieldBuild.group;
    this.parryRingMesh = shieldBuild.parryRing;
    this.parryRingMat = shieldBuild.parryMat;
    this.shieldGroup.position.set(-0.09, -0.16, -0.06);
    this.shieldGroup.rotation.set(0.1, -Math.PI * 0.42, 0.08);
    this.leftElbowPivot.add(this.shieldGroup);

    // --- Right Arm + Dynamic Weapon Mount + Weapon Buff Glow Aura ---
    this.rightShoulderPivot = new THREE.Group();
    this.rightShoulderPivot.position.set(0.34, 0.45, 0);
    this.torsoPivot.add(this.rightShoulderPivot);

    const rightUpperArm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.28, 0.14), this.plateMat);
    rightUpperArm.position.y = -0.14;
    this.rightShoulderPivot.add(rightUpperArm);

    this.rightElbowPivot = new THREE.Group();
    this.rightElbowPivot.position.set(0, -0.27, 0);
    this.rightShoulderPivot.add(this.rightElbowPivot);

    const rightForearm = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.27, 0.135), darkIronMat);
    rightForearm.position.y = -0.13;
    this.rightElbowPivot.add(rightForearm);

    const rightCurseBand = new THREE.Mesh(
      new THREE.BoxGeometry(0.138, 0.04, 0.145),
      this.sigilMat
    );
    rightCurseBand.position.y = -0.18;
    this.rightElbowPivot.add(rightCurseBand);

    this.weaponMount = new THREE.Group();
    this.weaponMount.position.set(0.02, -0.26, -0.06);
    this.weaponMount.rotation.set(-Math.PI * 0.42, 0, 0);
    this.rightElbowPivot.add(this.weaponMount);

    this.weaponVisualHolder = new THREE.Group();
    this.weaponMount.add(this.weaponVisualHolder);

    this.weaponAuraMat = new THREE.MeshBasicMaterial({
      color: 0xff7b2f,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.weaponAuraMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.085, 1.15, 6, 1, true),
      this.weaponAuraMat
    );
    this.weaponAuraMesh.position.set(0, 0.68, 0);
    this.weaponAuraMesh.visible = false;
    this.weaponMount.add(this.weaponAuraMesh);

    // --- 3D Slash Arc VFX Ribbon ---
    this.slashArcGroup = new THREE.Group();
    this.slashArcGroup.position.set(0, 1.18, -0.15);
    this.root.add(this.slashArcGroup);

    this.slashArcMat = new THREE.MeshBasicMaterial({
      color: 0xd8e2ec,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.slashArcMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.88, 1.48, 14, 1, -Math.PI * 0.42, Math.PI * 0.84),
      this.slashArcMat
    );
    this.slashArcMesh.rotation.x = -Math.PI / 2;
    this.slashArcMesh.rotation.z = Math.PI / 2;
    this.slashArcMesh.visible = false;
    this.slashArcGroup.add(this.slashArcMesh);

    // 4. Build First-Person Viewmodel Rig (King's Field style)
    this.fpRig = new THREE.Group();
    this.fpRig.visible = false;
    this.scene.add(this.fpRig);

    this.fpRightArm = new THREE.Group();
    this.fpRightArm.position.set(0.36, -0.34, -0.56);
    this.fpRig.add(this.fpRightArm);

    const fpRightGauntlet = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.34), darkIronMat);
    fpRightGauntlet.position.set(0.03, -0.05, 0.14);
    this.fpRightArm.add(fpRightGauntlet);

    const fpRightSigil = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.035, 0.06), this.sigilMat);
    fpRightSigil.position.set(0.03, -0.01, 0.1);
    this.fpRightArm.add(fpRightSigil);

    this.fpWeaponHolder = new THREE.Group();
    this.fpWeaponHolder.rotation.set(-0.24, 0.08, 0.12);
    this.fpRightArm.add(this.fpWeaponHolder);

    this.fpWeaponAuraMat = new THREE.MeshBasicMaterial({
      color: 0xff7b2f,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.fpWeaponAuraMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.072, 1.05, 6, 1, true),
      this.fpWeaponAuraMat
    );
    this.fpWeaponAuraMesh.position.set(0, 0.62, 0);
    this.fpWeaponAuraMesh.visible = false;
    this.fpWeaponHolder.add(this.fpWeaponAuraMesh);

    this.fpLeftArm = new THREE.Group();
    this.fpLeftArm.position.set(-0.42, -0.4, -0.5);
    this.fpRig.add(this.fpLeftArm);

    const fpLeftGauntlet = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.3), darkIronMat);
    fpLeftGauntlet.position.set(-0.02, -0.06, 0.12);
    this.fpLeftArm.add(fpLeftGauntlet);

    const fpShieldBuild = this.buildBucklerShield(darkIronMat, boneTrimMat);
    fpShieldBuild.group.scale.setScalar(0.68);
    fpShieldBuild.group.rotation.set(0.12, 0.55, -0.1);
    fpShieldBuild.group.position.set(-0.04, -0.08, -0.04);
    this.fpLeftArm.add(fpShieldBuild.group);
    this.fpParryRingMesh = fpShieldBuild.parryRing;
    this.fpParryRingMat = fpShieldBuild.parryMat;

    // 5. Add player root to scene, equip visual mesh, spawn at Lantern Clearing
    this.scene.add(this.root);
    this.setVisualEquipment();
    this.syncVitalsToStats(true);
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

  // ---------------------------------------------------------------------------
  // 3D MODEL CONSTRUCTION HELPERS
  // ---------------------------------------------------------------------------

  private buildLeg(darkIronMat: THREE.MeshLambertMaterial): {
    hip: THREE.Group;
    knee: THREE.Group;
  } {
    const hip = new THREE.Group();

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.4, 0.18), this.plateMat);
    thigh.position.y = -0.2;
    hip.add(thigh);

    const kneeCop = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.12, 0.12), this.trimMat);
    kneeCop.position.set(0, -0.4, -0.055);
    kneeCop.rotation.x = 0.25;
    hip.add(kneeCop);

    const knee = new THREE.Group();
    knee.position.set(0, -0.41, 0);
    hip.add(knee);

    const greave = new THREE.Mesh(
      new THREE.CylinderGeometry(0.084, 0.066, 0.36, 6),
      this.plateMat
    );
    greave.position.y = -0.18;
    knee.add(greave);

    const sabaton = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.09, 0.25), darkIronMat);
    sabaton.position.set(0, -0.38, -0.045);
    knee.add(sabaton);

    return { hip, knee };
  }

  private buildBucklerShield(
    darkIronMat: THREE.MeshLambertMaterial,
    boneTrimMat: THREE.MeshLambertMaterial
  ): {
    group: THREE.Group;
    parryRing: THREE.Mesh;
    parryMat: THREE.MeshBasicMaterial;
  } {
    const group = new THREE.Group();

    const scultaShield = getPreloadedModel('knight_shield', 0.8);
    if (scultaShield) {
      // Sculta shield front sigil faces +Z; buckler faces -Z -> rotate 180 deg
      scultaShield.rotation.y = Math.PI;
      scultaShield.scale.setScalar(0.88);
      group.add(scultaShield);
    } else {
      // Main kite-shield iron body (upper rectangular-faceted shield + tapered lower tip)
      const upperPlate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 0.05), this.plateMat);
      upperPlate.position.y = 0.06;
      group.add(upperPlate);

      const lowerTip = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.32, 4), this.plateMat);
      lowerTip.rotation.x = Math.PI;
      lowerTip.rotation.y = Math.PI / 4;
      lowerTip.scale.set(1.15, 1, 0.2);
      lowerTip.position.y = -0.26;
      group.add(lowerTip);

      // Weathered iron rim border
      const topRim = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.05, 0.065), this.trimMat);
      topRim.position.y = 0.26;
      group.add(topRim);

      for (const side of [-1, 1] as const) {
        const sideRim = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.42, 0.065), darkIronMat);
        sideRim.position.set(side * 0.21, 0.05, 0);
        group.add(sideRim);
      }

      // Central iron boss & pale engraved gothic cross emblem
      const boss = new THREE.Mesh(new THREE.OctahedronGeometry(0.072, 0), this.trimMat);
      boss.scale.set(1, 1, 0.55);
      boss.position.set(0, 0.04, -0.04);
      group.add(boss);

      const crossVert = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.42, 0.018), boneTrimMat);
      crossVert.position.set(0, -0.02, -0.032);
      group.add(crossVert);

      const crossHoriz = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.042, 0.018), boneTrimMat);
      crossHoriz.position.set(0, 0.08, -0.032);
      group.add(crossHoriz);
    }

    // Spectral parry-window / deflect flash ring
    const parryMat = new THREE.MeshBasicMaterial({
      color: 0x9ef6ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const parryRing = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.34, 10), parryMat);
    parryRing.position.set(0, 0.04, -0.06);
    parryRing.visible = false;
    group.add(parryRing);

    return { group, parryRing, parryMat };
  }

  // ---------------------------------------------------------------------------
  // EQUIPMENT, STATS, RELICS, CONSUMABLES & PROGRESSION
  // ---------------------------------------------------------------------------

  private ensureWeaponInstance(w: WeaponDef): WeaponDef {
    if (w.instanceId && w.instanceId.length > 0) {
      return w;
    }
    const newId = `${w.id}_${this.instanceSeq++}`;
    w.instanceId = newId;
    return {
      ...w,
      stats: { ...w.stats },
      instanceId: newId,
    };
  }

  private ensureRelicInstance(r: RelicDef): RelicDef {
    if (r.instanceId && r.instanceId.length > 0) {
      return r;
    }
    const newId = `${r.id}_${this.instanceSeq++}`;
    r.instanceId = newId;
    return {
      ...r,
      modifiers: { ...r.modifiers },
      instanceId: newId,
    };
  }

  private matchesWeapon(w: WeaponDef | null, id: string): boolean {
    if (!w) return false;
    return w.instanceId === id || w.id === id;
  }

  private matchesRelic(r: RelicDef | null, id: string): boolean {
    if (!r) return false;
    return r.instanceId === id || r.id === id;
  }

  public getActiveWeapon(): WeaponDef {
    if (this.state.activeSlot === 1 && this.state.secondaryWeapon) {
      return this.state.secondaryWeapon;
    }
    return this.state.primaryWeapon;
  }

  public getComputedStats(): ComputedPlayerStats {
    const attrs = this.state.attributes;
    const weapon = this.getActiveWeapon();

    let maxHpBonus = 0;
    let maxStaminaBonus = 0;
    let staminaRegenBonus = 0;
    let damageMultBonus = 0;
    let critBonus = 0;
    let damageReduction = BASE_ARMOR_DR;
    let hpOnKill = 0;
    let xpMultBonus = 0;
    let lanternRadiusBonus = 0;
    let poiseBonus = 0;

    for (const relic of this.state.relics) {
      if (!relic) continue;
      const m = relic.modifiers;
      if (m.maxHpBonus) maxHpBonus += m.maxHpBonus;
      if (m.maxStaminaBonus) maxStaminaBonus += m.maxStaminaBonus;
      if (m.staminaRegenMult) staminaRegenBonus += m.staminaRegenMult;
      if (m.damageMult) damageMultBonus += m.damageMult;
      if (m.critBonus) critBonus += m.critBonus;
      if (m.damageReduction) damageReduction += m.damageReduction;
      if (m.hpOnKill) hpOnKill += m.hpOnKill;
      if (m.xpMult) xpMultBonus += m.xpMult;
      if (m.lanternRadiusMult) lanternRadiusBonus += m.lanternRadiusMult;
      if (m.poiseBonus) poiseBonus += m.poiseBonus;
    }

    let buffDamageMultBonus = 0;
    let activeElement: WeaponElement = weapon.stats.element;
    let buffElementDamage = 0;

    for (const buff of this.state.buffs) {
      if (buff.remainingSec <= 0) continue;
      if (buff.type === 'stamina_regen') {
        staminaRegenBonus += buff.potency;
      } else if (buff.type === 'weapon_ember') {
        buffDamageMultBonus += buff.potency;
        activeElement = 'ember';
        buffElementDamage += Math.round(weapon.stats.damage * buff.potency);
      } else if (buff.type === 'weapon_frost') {
        buffDamageMultBonus += buff.potency;
        activeElement = 'frost';
        buffElementDamage += Math.round(weapon.stats.damage * buff.potency);
      }
    }

    const maxHp = Math.round(
      PLAYER_CONSTANTS.baseHp + attrs.vit * PLAYER_CONSTANTS.hpPerVit + maxHpBonus
    );
    const maxStamina = Math.round(
      PLAYER_CONSTANTS.baseStamina + attrs.end * PLAYER_CONSTANTS.staminaPerEnd + maxStaminaBonus
    );
    const staminaRegen =
      (PLAYER_CONSTANTS.baseStaminaRegen + attrs.end * PLAYER_CONSTANTS.staminaRegenPerEnd) *
      (1 + staminaRegenBonus);

    const strScalingBonus = attrs.str * 2.4 * weapon.stats.strScaling;
    const dexScalingBonus = attrs.dex * 2.2 * weapon.stats.dexScaling;
    const totalDamageMult = 1 + damageMultBonus + buffDamageMultBonus;
    const baseWeaponDamage = weapon.stats.damage + strScalingBonus + dexScalingBonus;
    const attackPower = Math.max(1, Math.round(baseWeaponDamage * totalDamageMult));

    const critChance = clamp(weapon.stats.critChance + attrs.dex * 0.008 + critBonus, 0, 0.85);
    const attackSpeedMult = 1 + Math.min(0.45, attrs.dex * 0.015);
    const clampedDR = clamp(damageReduction, 0, 0.65);
    const poise = BASE_POISE + attrs.vit * 1.2 + attrs.str * 0.8 + poiseBonus;
    const healPotencyMult = 1 + attrs.vit * 0.035;

    return {
      maxHp,
      maxStamina,
      staminaRegen,
      attackPower,
      damageMult: totalDamageMult,
      critChance,
      damageReduction: clampedDR,
      hpOnKill,
      xpMult: 1 + xpMultBonus,
      lanternRadiusMult: 1 + lanternRadiusBonus,
      poise,
      attackSpeedMult,
      lifesteal: weapon.stats.lifesteal ?? 0,
      activeElement,
      elementDamage: (weapon.stats.elementDamage ?? 0) + buffElementDamage,
      healPotencyMult,
    };
  }

  private syncVitalsToStats(refill = false): void {
    const stats = this.getComputedStats();
    this.state.maxHp = stats.maxHp;
    this.state.maxStamina = stats.maxStamina;
    if (refill) {
      this.state.hp = stats.maxHp;
      this.state.stamina = stats.maxStamina;
    } else {
      this.state.hp = clamp(this.state.hp, 0, stats.maxHp);
      this.state.stamina = clamp(this.state.stamina, 0, stats.maxStamina);
    }
  }

  public swapActiveWeapon(): void {
    if (!this.state.secondaryWeapon || this.state.isDead) return;
    this.state.activeSlot = this.state.activeSlot === 0 ? 1 : 0;
    this.cancelCurrentAttack();
    this.setVisualEquipment();
    this.syncVitalsToStats(false);
  }

  public equipWeapon(instanceId: string, slot: 0 | 1): void {
    let found: WeaponDef | null = null;
    for (const w of this.state.weaponsInventory) {
      if (this.matchesWeapon(w, instanceId)) {
        found = w;
        break;
      }
    }
    if (!found && this.matchesWeapon(this.state.primaryWeapon, instanceId)) {
      found = this.state.primaryWeapon;
    }
    if (!found && this.matchesWeapon(this.state.secondaryWeapon, instanceId)) {
      found = this.state.secondaryWeapon;
    }
    if (!found) return;

    const alreadyInPrimary = this.matchesWeapon(this.state.primaryWeapon, found.instanceId ?? found.id);
    const alreadyInSecondary = this.matchesWeapon(
      this.state.secondaryWeapon,
      found.instanceId ?? found.id
    );

    if (slot === 0) {
      if (alreadyInPrimary) return;
      if (alreadyInSecondary) {
        const oldPrimary = this.state.primaryWeapon;
        this.state.primaryWeapon = found;
        this.state.secondaryWeapon = oldPrimary;
      } else {
        this.state.primaryWeapon = found;
      }
    } else {
      if (alreadyInSecondary) return;
      if (alreadyInPrimary) {
        // Only swap if we have a secondary weapon; never leave primary slot empty
        if (this.state.secondaryWeapon) {
          const oldSecondary = this.state.secondaryWeapon;
          this.state.secondaryWeapon = found;
          this.state.primaryWeapon = oldSecondary;
        } else {
          return;
        }
      } else {
        this.state.secondaryWeapon = found;
      }
    }

    this.cancelCurrentAttack();
    this.setVisualEquipment();
    this.syncVitalsToStats(false);
  }

  public salvageWeapon(instanceId: string): number {
    if (
      this.matchesWeapon(this.state.primaryWeapon, instanceId) ||
      this.matchesWeapon(this.state.secondaryWeapon, instanceId)
    ) {
      return 0;
    }
    const idx = this.state.weaponsInventory.findIndex((w) => this.matchesWeapon(w, instanceId));
    if (idx === -1) return 0;

    const [removed] = this.state.weaponsInventory.splice(idx, 1);
    const xpValue = Math.max(1, Math.round(removed.salvageXp));
    this.grantXp(xpValue);
    return xpValue;
  }

  public equipRelic(instanceId: string, slot: 0 | 1): void {
    let found: RelicDef | null = null;
    for (const r of this.state.relicsInventory) {
      if (this.matchesRelic(r, instanceId)) {
        found = r;
        break;
      }
    }
    if (!found) {
      if (this.matchesRelic(this.state.relics[0], instanceId)) found = this.state.relics[0];
      else if (this.matchesRelic(this.state.relics[1], instanceId)) found = this.state.relics[1];
    }
    if (!found) return;

    const prevMaxHp = this.state.maxHp;
    const prevMaxStam = this.state.maxStamina;
    const otherSlot: 0 | 1 = slot === 0 ? 1 : 0;

    if (this.matchesRelic(this.state.relics[otherSlot], found.instanceId ?? found.id)) {
      const displaced = this.state.relics[slot];
      this.state.relics[slot] = found;
      this.state.relics[otherSlot] = displaced;
    } else {
      this.state.relics[slot] = found;
    }

    const next = this.getComputedStats();
    this.state.maxHp = next.maxHp;
    this.state.maxStamina = next.maxStamina;
    if (next.maxHp > prevMaxHp) {
      this.state.hp = Math.min(next.maxHp, this.state.hp + (next.maxHp - prevMaxHp));
    } else {
      this.state.hp = Math.min(next.maxHp, this.state.hp);
    }
    if (next.maxStamina > prevMaxStam) {
      this.state.stamina = Math.min(
        next.maxStamina,
        this.state.stamina + (next.maxStamina - prevMaxStam)
      );
    } else {
      this.state.stamina = Math.min(next.maxStamina, this.state.stamina);
    }
  }

  public unequipRelic(slot: 0 | 1): void {
    const current = this.state.relics[slot];
    if (!current) return;
    if (!this.state.relicsInventory.some((r) => this.matchesRelic(r, current.instanceId ?? current.id))) {
      this.state.relicsInventory.push(current);
    }
    this.state.relics[slot] = null;
    this.syncVitalsToStats(false);
  }

  public salvageRelic(instanceId: string): number {
    if (
      this.matchesRelic(this.state.relics[0], instanceId) ||
      this.matchesRelic(this.state.relics[1], instanceId)
    ) {
      return 0;
    }
    const idx = this.state.relicsInventory.findIndex((r) => this.matchesRelic(r, instanceId));
    if (idx === -1) return 0;

    const [removed] = this.state.relicsInventory.splice(idx, 1);
    const xpValue = Math.max(1, Math.round(removed.salvageXp));
    this.grantXp(xpValue);
    return xpValue;
  }

  public addWeapon(w: WeaponDef): void {
    const item = this.ensureWeaponInstance(w);
    this.state.weaponsInventory.push(item);
    // Auto-fill empty secondary slot so newly discovered weapon is immediately swappable with Q
    if (!this.state.secondaryWeapon) {
      this.state.secondaryWeapon = item;
    }
  }

  public addRelic(r: RelicDef): void {
    const item = this.ensureRelicInstance(r);
    this.state.relicsInventory.push(item);
    // Auto-equip into first empty relic slot for instant feedback
    if (!this.state.relics[0]) {
      this.equipRelic(item.instanceId ?? item.id, 0);
    } else if (!this.state.relics[1]) {
      this.equipRelic(item.instanceId ?? item.id, 1);
    }
  }

  public addConsumable(id: string, count: number): void {
    const qty = Math.floor(count);
    if (qty <= 0) return;
    const def = getConsumableDef(id);
    const maxStack = def?.maxStack ?? 99;
    const existing = this.state.consumables.find((c) => c.id === id);
    if (existing) {
      existing.count = Math.min(maxStack, existing.count + qty);
    } else {
      this.state.consumables.push({ id, count: Math.min(maxStack, qty) });
    }
  }

  public getConsumableCount(id: string): number {
    return this.state.consumables.find((c) => c.id === id)?.count ?? 0;
  }

  public useConsumable(id: string): { used: boolean; message: string; effect?: string } {
    if (this.state.isDead) {
      return { used: false, message: 'Cannot use items while fallen.' };
    }
    const stackIndex = this.state.consumables.findIndex((c) => c.id === id);
    if (stackIndex === -1 || this.state.consumables[stackIndex].count <= 0) {
      return { used: false, message: 'No charges remaining.' };
    }

    const def = getConsumableDef(id);
    if (!def) {
      return { used: false, message: 'Unknown consumable.' };
    }

    const stats = this.getComputedStats();
    const consumeOne = (): void => {
      const stack = this.state.consumables[stackIndex];
      if (!stack) return;
      stack.count = Math.max(0, stack.count - 1);
      if (stack.count === 0 && stack.id !== 'crimson_draught') {
        this.state.consumables.splice(stackIndex, 1);
      }
    };

    switch (def.effectType) {
      case 'heal': {
        if (this.state.hp >= stats.maxHp) {
          return { used: false, message: 'Vitality is already full.' };
        }
        const rawHeal =
          def.potency <= 1.5
            ? stats.maxHp * def.potency * stats.healPotencyMult
            : def.potency * stats.healPotencyMult;
        const healed = this.heal(Math.round(rawHeal));
        consumeOne();
        return {
          used: true,
          message: `${def.name}: +${healed} HP`,
          effect: 'heal',
        };
      }

      case 'stamina_regen': {
        const duration = def.durationSec ?? 25;
        this.upsertBuff({
          id: def.id,
          name: def.name,
          type: 'stamina_regen',
          remainingSec: duration,
          durationSec: duration,
          potency: def.potency,
          color: def.accentColor,
        });
        this.state.stamina = Math.min(stats.maxStamina, this.state.stamina + 25);
        consumeOne();
        return {
          used: true,
          message: `${def.name} active (${duration}s)`,
          effect: 'stamina_regen',
        };
      }

      case 'weapon_ember': {
        const duration = def.durationSec ?? 45;
        this.state.buffs = this.state.buffs.filter(
          (b) => b.type !== 'weapon_ember' && b.type !== 'weapon_frost'
        );
        this.upsertBuff({
          id: def.id,
          name: def.name,
          type: 'weapon_ember',
          remainingSec: duration,
          durationSec: duration,
          potency: def.potency,
          color: def.accentColor,
        });
        consumeOne();
        return {
          used: true,
          message: `Blade ignited with ${def.name} (${duration}s)`,
          effect: 'weapon_ember',
        };
      }

      case 'weapon_frost': {
        const duration = def.durationSec ?? 45;
        this.state.buffs = this.state.buffs.filter(
          (b) => b.type !== 'weapon_ember' && b.type !== 'weapon_frost'
        );
        this.upsertBuff({
          id: def.id,
          name: def.name,
          type: 'weapon_frost',
          remainingSec: duration,
          durationSec: duration,
          potency: def.potency,
          color: def.accentColor,
        });
        consumeOne();
        return {
          used: true,
          message: `Blade frosted with ${def.name} (${duration}s)`,
          effect: 'weapon_frost',
        };
      }

      case 'soul_xp': {
        consumeOne();
        const res = this.grantXp(def.potency);
        return {
          used: true,
          message: res.leveledUp
            ? `Absorbed ${def.potency} Soul XP — Level ${res.newLevel}!`
            : `Absorbed ${def.potency} Soul XP`,
          effect: 'soul_xp',
        };
      }

      case 'homeward': {
        consumeOne();
        this.callbacks.onHomeward?.();
        return {
          used: true,
          message: 'Homeward Cinder scattered — returning to Sanctuary Shrine...',
          effect: 'homeward',
        };
      }
    }
  }

  private upsertBuff(buff: ActiveBuff): void {
    const idx = this.state.buffs.findIndex((b) => b.type === buff.type);
    if (idx !== -1) {
      this.state.buffs[idx] = buff;
    } else {
      this.state.buffs.push(buff);
    }
  }

  public heal(amount: number): number {
    if (this.state.isDead || amount <= 0) return 0;
    const stats = this.getComputedStats();
    const before = this.state.hp;
    this.state.hp = Math.min(stats.maxHp, this.state.hp + Math.round(amount));
    return this.state.hp - before;
  }

  public onWeaponHitEnemy(): number {
    const lifesteal = this.getActiveWeapon().stats.lifesteal ?? 0;
    if (lifesteal <= 0) return 0;
    return this.heal(lifesteal);
  }

  public onEnemyKilled(): number {
    const stats = this.getComputedStats();
    if (stats.hpOnKill <= 0) return 0;
    return this.heal(stats.hpOnKill);
  }

  public grantXp(amount: number): { leveledUp: boolean; newLevel: number } {
    if (!Number.isFinite(amount) || amount <= 0) {
      return { leveledUp: false, newLevel: this.state.level };
    }
    const gained = Math.max(1, Math.round(amount));
    this.state.xp += gained;
    this.state.totalXpEarned += gained;

    let leveledUp = false;
    while (this.state.xp >= this.state.xpToNext) {
      this.state.xp -= this.state.xpToNext;
      this.state.level += 1;
      this.state.skillPoints += 1;
      this.state.xpToNext = xpForLevel(this.state.level);
      leveledUp = true;
    }

    if (leveledUp) {
      const updatedStats = this.getComputedStats();
      this.state.maxHp = updatedStats.maxHp;
      this.state.maxStamina = updatedStats.maxStamina;
      this.state.hp = Math.min(
        updatedStats.maxHp,
        this.state.hp + Math.round(updatedStats.maxHp * 0.35)
      );
      this.state.stamina = updatedStats.maxStamina;
      this.levelUpGlowTimer = 1.6;
      this.callbacks.onLevelUp?.(this.state.level);
    }

    return { leveledUp, newLevel: this.state.level };
  }

  public allocateAttribute(attr: keyof PlayerAttributes): boolean {
    if (this.state.skillPoints <= 0) return false;
    const prevMaxHp = this.state.maxHp;
    const prevMaxStam = this.state.maxStamina;

    this.state.attributes[attr] += 1;
    this.state.skillPoints -= 1;

    const next = this.getComputedStats();
    this.state.maxHp = next.maxHp;
    this.state.maxStamina = next.maxStamina;
    if (next.maxHp > prevMaxHp) {
      this.state.hp = Math.min(next.maxHp, this.state.hp + (next.maxHp - prevMaxHp));
    }
    if (next.maxStamina > prevMaxStam) {
      this.state.stamina = Math.min(
        next.maxStamina,
        this.state.stamina + (next.maxStamina - prevMaxStam)
      );
    }
    return true;
  }

  public restAtShrine(): void {
    this.state.isDead = false;
    this.state.isDodging = false;
    this.state.isBlocking = false;
    this.state.isParryWindow = false;
    this.blockInputHeld = false;
    this.cancelCurrentAttack();
    this.dodgeTimer = 0;
    this.dodgeIframeTimer = 0;
    this.staggerTimer = 0;
    this.deathAnimTimer = 0;
    this.hitFlashTimer = 0;
    this.modelRoot.position.set(0, 0, 0);
    this.modelRoot.rotation.set(0, 0, 0);

    this.syncVitalsToStats(true);

    const draught = this.state.consumables.find((c) => c.id === 'crimson_draught');
    if (draught) {
      draught.count = Math.max(draught.count, 3);
    } else {
      this.state.consumables.unshift({ id: 'crimson_draught', count: 3 });
    }
  }

  public teleportTo(x: number, z: number, yaw?: number): void {
    const limit = WORLD_HALF - WORLD_EDGE_MARGIN;
    const cx = clamp(x, -limit, limit);
    const cz = clamp(z, -limit, limit);
    const groundY = this.terrain.getHeight(cx, cz);

    this.root.position.set(cx, groundY, cz);
    this.velocity.set(0, 0, 0);
    this.smoothSpeed = 0;
    this.cancelCurrentAttack();
    this.dodgeTimer = 0;
    this.dodgeIframeTimer = 0;
    this.state.isDodging = false;
    this.staggerTimer = 0;

    if (yaw !== undefined && Number.isFinite(yaw)) {
      this.cameraYaw = normalizeAngle(yaw);
      this.facingYaw = this.cameraYaw;
      this.lastFacingYaw = this.facingYaw;
      this.root.rotation.y = this.facingYaw;
    }

    this.snapCameraImmediate();
  }

  public setVisualEquipment(): void {
    const weapon = this.getActiveWeapon();

    clearGroupChildren(this.weaponVisualHolder, true);
    const tpWeaponMesh = buildWeaponMesh(weapon);
    // weapons.ts builds blades along +Y with cutting edge facing +Z; flip Y by PI so edge faces -Z (forward)
    tpWeaponMesh.rotation.y = Math.PI;
    tpWeaponMesh.scale.setScalar(0.84);
    this.weaponVisualHolder.add(tpWeaponMesh);

    for (let i = this.fpWeaponHolder.children.length - 1; i >= 0; i--) {
      const child = this.fpWeaponHolder.children[i];
      if (child !== this.fpWeaponAuraMesh) {
        this.fpWeaponHolder.remove(child);
        disposeObjectTree(child);
      }
    }
    const fpWeaponMesh = buildWeaponMesh(weapon);
    fpWeaponMesh.rotation.y = Math.PI;
    fpWeaponMesh.scale.setScalar(0.62);
    this.fpWeaponHolder.add(fpWeaponMesh);
    if (this.fpWeaponAuraMesh.parent !== this.fpWeaponHolder) {
      this.fpWeaponHolder.add(this.fpWeaponAuraMesh);
    }

    // Scale aura envelope slightly to fit weapon class reach
    const auraScaleY = clamp(weapon.stats.reach / 2.4, 0.72, 1.55);
    this.weaponAuraMesh.scale.set(1, auraScaleY, 1);
    this.weaponAuraMesh.position.y = 0.56 * auraScaleY + 0.14;
    this.fpWeaponAuraMesh.scale.set(1, auraScaleY * 0.72, 1);
    this.fpWeaponAuraMesh.position.y = 0.42 * auraScaleY + 0.1;
  }

  public applyLoadedState(save: SaveDataV1): void {
    const primary = this.ensureWeaponInstance(save.primaryWeapon);
    const secondary = save.secondaryWeapon ? this.ensureWeaponInstance(save.secondaryWeapon) : null;

    const weaponsInv: WeaponDef[] = [];
    const seenWeapons = new Set<string>();
    const pushWeaponUnique = (w: WeaponDef): void => {
      const item = this.ensureWeaponInstance(w);
      const key = item.instanceId ?? item.id;
      if (!seenWeapons.has(key)) {
        seenWeapons.add(key);
        weaponsInv.push(item);
      }
    };
    pushWeaponUnique(primary);
    if (secondary) pushWeaponUnique(secondary);
    for (const w of save.weaponsInventory) {
      pushWeaponUnique(w);
    }

    const relic0 = save.relics[0] ? this.ensureRelicInstance(save.relics[0]) : null;
    const relic1 = save.relics[1] ? this.ensureRelicInstance(save.relics[1]) : null;
    const relicsInv: RelicDef[] = [];
    const seenRelics = new Set<string>();
    const pushRelicUnique = (r: RelicDef): void => {
      const item = this.ensureRelicInstance(r);
      const key = item.instanceId ?? item.id;
      if (!seenRelics.has(key)) {
        seenRelics.add(key);
        relicsInv.push(item);
      }
    };
    if (relic0) pushRelicUnique(relic0);
    if (relic1) pushRelicUnique(relic1);
    for (const r of save.relicsInventory) {
      pushRelicUnique(r);
    }

    this.state.level = Math.max(1, Math.floor(save.level));
    this.state.xp = Math.max(0, save.xp);
    this.state.xpToNext = xpForLevel(this.state.level);
    this.state.totalXpEarned = Math.max(0, save.totalXpEarned);
    this.state.skillPoints = Math.max(0, Math.floor(save.skillPoints));
    this.state.attributes = { ...save.attributes };
    this.state.primaryWeapon = primary;
    this.state.secondaryWeapon = secondary;
    this.state.activeSlot = save.activeSlot === 1 && secondary !== null ? 1 : 0;
    this.state.relics = [relic0, relic1];
    this.state.weaponsInventory = weaponsInv;
    this.state.relicsInventory = relicsInv;
    this.state.consumables = save.consumables.map((c) => ({ id: c.id, count: Math.max(0, c.count) }));
    this.state.buffs = [];

    this.state.isDead = false;
    this.state.isBlocking = false;
    this.state.isParryWindow = false;
    this.state.isDodging = false;
    this.state.isAttacking = false;
    this.blockInputHeld = false;
    this.deathAnimTimer = 0;
    this.hitFlashTimer = 0;
    this.staggerTimer = 0;
    this.modelRoot.position.set(0, 0, 0);
    this.modelRoot.rotation.set(0, 0, 0);
    this.cancelCurrentAttack();

    const stats = this.getComputedStats();
    this.state.maxHp = stats.maxHp;
    this.state.maxStamina = stats.maxStamina;
    this.state.hp = save.hp > 0 ? clamp(Math.round(save.hp), 1, stats.maxHp) : stats.maxHp;
    this.state.stamina = stats.maxStamina;

    this.setVisualEquipment();
    this.teleportTo(save.playerPos.x, save.playerPos.z, save.playerPos.yaw);
  }

  public addCameraShake(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.cameraShake = Math.min(0.85, this.cameraShake + amount);
  }

  public toggleFirstPerson(): boolean {
    this.state.firstPerson = !this.state.firstPerson;
    this.modelRoot.visible = !this.state.firstPerson;
    this.fpRig.visible = this.state.firstPerson;
    this.cameraPitch = clamp(this.cameraPitch, -1.05, 0.62);
    this.snapCameraImmediate();
    return this.state.firstPerson;
  }

  public setLockedTarget(target: LockedTargetInfo | null): void {
    this.lockedTarget = target;
  }

  public getForwardVector(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(-Math.sin(this.facingYaw), 0, -Math.cos(this.facingYaw)).normalize();
  }

  public getWorldCenter(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(this.root.position.x, this.root.position.y + 1.12, this.root.position.z);
  }

  // ---------------------------------------------------------------------------
  // COMBAT ACTIONS: LIGHT COMBO, HEAVY ATTACK, DODGE, BLOCK / PARRY, DAMAGE
  // ---------------------------------------------------------------------------

  public setBlocking(blocking: boolean): void {
    if (this.state.isDead) {
      this.blockInputHeld = false;
      this.state.isBlocking = false;
      this.state.isParryWindow = false;
      return;
    }

    const risingEdge = blocking && !this.blockInputHeld;
    this.blockInputHeld = blocking;

    if (risingEdge && !this.state.isDodging) {
      // Allow responsive parry/block cancel during late attack recovery
      if (this.state.isAttacking && this.attackTimer / Math.max(0.01, this.attackDuration) > 0.62) {
        this.cancelCurrentAttack();
      }
      if (!this.state.isAttacking && this.parryCooldown <= 0) {
        this.parryTimer = PLAYER_CONSTANTS.parryWindowSec;
        this.parryCooldown = 0.34;
        this.state.isParryWindow = true;
      }
    }

    if (!blocking) {
      this.parryTimer = 0;
      this.state.isParryWindow = false;
      this.state.isBlocking = false;
    } else if (!this.state.isAttacking && !this.state.isDodging && this.staggerTimer <= 0) {
      this.state.isBlocking = true;
    }
  }

  public triggerLightAttack(): boolean {
    if (this.state.isDead || this.state.isDodging || this.staggerTimer > 0) {
      return false;
    }

    if (this.state.isAttacking) {
      const progress = this.attackTimer / Math.max(0.01, this.attackDuration);
      if (!this.attackIsHeavy && progress >= 0.42) {
        this.queuedLightAttack = true;
        this.queuedHeavyAttack = false;
        return true;
      }
      return false;
    }

    const nextCombo = this.comboWindowTimer > 0 ? (this.attackComboIndex + 1) % 3 : 0;
    return this.beginAttack(false, nextCombo);
  }

  public triggerHeavyAttack(): boolean {
    if (this.state.isDead || this.state.isDodging || this.staggerTimer > 0) {
      return false;
    }

    if (this.state.isAttacking) {
      const progress = this.attackTimer / Math.max(0.01, this.attackDuration);
      if (progress >= 0.48) {
        this.queuedHeavyAttack = true;
        this.queuedLightAttack = false;
        return true;
      }
      return false;
    }

    return this.beginAttack(true, 0);
  }

  public triggerDodge(dirInput?: { forward: number; right: number }): boolean {
    if (this.state.isDead || this.state.isDodging || this.staggerTimer > 0.15) {
      return false;
    }

    // Allow dodge-cancel during late recovery frames of an attack
    if (this.state.isAttacking) {
      const progress = this.attackTimer / Math.max(0.01, this.attackDuration);
      if (progress < 0.62) return false;
      this.cancelCurrentAttack();
    }

    if (this.state.stamina < PLAYER_CONSTANTS.dodgeStamina) {
      return false;
    }

    this.state.stamina = Math.max(0, this.state.stamina - PLAYER_CONSTANTS.dodgeStamina);
    this.staminaRegenDelay = 0.55;
    this.state.isBlocking = false;
    this.state.isParryWindow = false;
    this.parryTimer = 0;
    this.comboWindowTimer = 0;

    const fwd = dirInput ? dirInput.forward : this.lastMoveInputZ;
    const right = dirInput ? dirInput.right : this.lastMoveInputX;

    const camFwdX = -Math.sin(this.cameraYaw);
    const camFwdZ = -Math.cos(this.cameraYaw);
    const camRightX = Math.cos(this.cameraYaw);
    const camRightZ = -Math.sin(this.cameraYaw);

    const dx = camFwdX * fwd + camRightX * right;
    const dz = camFwdZ * fwd + camRightZ * right;
    const lenSq = dx * dx + dz * dz;

    if (lenSq > 0.01) {
      const invLen = 1 / Math.sqrt(lenSq);
      this.dodgeDir.set(dx * invLen, 0, dz * invLen);
      this.facingYaw = Math.atan2(-this.dodgeDir.x, -this.dodgeDir.z);
    } else {
      this.dodgeDir.set(-Math.sin(this.facingYaw), 0, -Math.cos(this.facingYaw));
    }

    this.dodgeTimer = PLAYER_CONSTANTS.dodgeDuration;
    this.dodgeIframeTimer = PLAYER_CONSTANTS.dodgeIframes;
    this.state.isDodging = true;
    this.callbacks.onDodge?.();
    return true;
  }

  private getAttackProfile(
    weaponClass: WeaponClass,
    isHeavy: boolean,
    comboIndex: number
  ): AttackAnimProfile {
    if (isHeavy) {
      if (weaponClass === 'polearm' || weaponClass === 'dagger') {
        return {
          baseDuration: 0.78,
          activeStart: 0.38,
          activeEnd: 0.66,
          damageMult: 1.85,
          poiseMult: 2.2,
          reachBonus: 0.55,
          arcCos: 0.55,
          lungeSpeed: 7.4,
          slashTiltZ: 0.05,
          slashSweepSign: 1,
        };
      }
      if (weaponClass === 'greatsword' || weaponClass === 'axe') {
        return {
          baseDuration: 0.88,
          activeStart: 0.42,
          activeEnd: 0.68,
          damageMult: 1.85,
          poiseMult: 2.2,
          reachBonus: 0.35,
          arcCos: 0.22,
          lungeSpeed: 5.8,
          slashTiltZ: 1.38,
          slashSweepSign: 1,
        };
      }
      return {
        baseDuration: 0.8,
        activeStart: 0.4,
        activeEnd: 0.68,
        damageMult: 1.85,
        poiseMult: 2.2,
        reachBonus: 0.32,
        arcCos: 0.05,
        lungeSpeed: 6.2,
        slashTiltZ: -0.15,
        slashSweepSign: 1,
      };
    }

    const narrowClass = weaponClass === 'dagger' || weaponClass === 'polearm';
    if (comboIndex === 0) {
      return {
        baseDuration: 0.48,
        activeStart: 0.27,
        activeEnd: 0.59,
        damageMult: 1.0,
        poiseMult: 1.0,
        reachBonus: 0,
        arcCos: narrowClass ? 0.5 : 0.24,
        lungeSpeed: 3.6,
        slashTiltZ: -0.45,
        slashSweepSign: 1,
      };
    }
    if (comboIndex === 1) {
      return {
        baseDuration: 0.46,
        activeStart: 0.25,
        activeEnd: 0.57,
        damageMult: 1.12,
        poiseMult: 1.12,
        reachBonus: 0.1,
        arcCos: narrowClass ? 0.44 : 0.14,
        lungeSpeed: 4.1,
        slashTiltZ: 0.35,
        slashSweepSign: -1,
      };
    }
    return {
      baseDuration: 0.58,
      activeStart: 0.31,
      activeEnd: 0.63,
      damageMult: 1.35,
      poiseMult: 1.45,
      reachBonus: 0.28,
      arcCos: narrowClass ? 0.58 : 0.36,
      lungeSpeed: 5.4,
      slashTiltZ: -0.85,
      slashSweepSign: 1,
    };
  }

  private beginAttack(isHeavy: boolean, comboIndex: number): boolean {
    const weapon = this.getActiveWeapon();
    const staminaCost = isHeavy ? weapon.stats.heavyStaminaCost : weapon.stats.staminaCost;
    if (this.state.stamina < staminaCost) {
      return false;
    }

    const stats = this.getComputedStats();
    const profile = this.getAttackProfile(weapon.weaponClass, isHeavy, comboIndex);
    const effectiveSpeed = Math.max(0.45, weapon.stats.speed * stats.attackSpeedMult);

    this.state.stamina = Math.max(0, this.state.stamina - staminaCost);
    this.staminaRegenDelay = isHeavy ? 0.72 : 0.54;
    this.state.isBlocking = false;
    this.state.isParryWindow = false;
    this.parryTimer = 0;

    // Face locked target or camera look direction when initiating a strike
    if (this.lockedTarget) {
      const dx = this.lockedTarget.position.x - this.root.position.x;
      const dz = this.lockedTarget.position.z - this.root.position.z;
      if (dx * dx + dz * dz > 0.01) {
        this.facingYaw = Math.atan2(-dx, -dz);
      }
    } else if (this.state.firstPerson) {
      this.facingYaw = this.cameraYaw;
    } else if (
      Math.abs(this.lastMoveInputX) < 0.08 &&
      Math.abs(this.lastMoveInputZ) < 0.08
    ) {
      this.facingYaw = this.cameraYaw;
    }

    this.state.isAttacking = true;
    this.attackIsHeavy = isHeavy;
    this.attackComboIndex = comboIndex;
    this.attackProfile = profile;
    this.attackDuration = profile.baseDuration / effectiveSpeed;
    this.attackTimer = 0;
    this.attackSwingEmitted = false;
    this.attackLungeApplied = false;
    this.queuedLightAttack = false;
    this.queuedHeavyAttack = false;
    this.activeSwing = null;
    this.swingHitCounter += 1;
    return true;
  }

  private cancelCurrentAttack(): void {
    this.state.isAttacking = false;
    this.attackProfile = null;
    this.activeSwing = null;
    this.attackSwingEmitted = false;
    this.queuedLightAttack = false;
    this.queuedHeavyAttack = false;
    this.slashArcAlpha = 0;
    this.slashArcMesh.visible = false;
  }

  public takeDamage(
    rawDamage: number,
    attackerPos?: THREE.Vector3,
    poiseHit = 20
  ): DamageOutcome {
    if (this.state.isDead) {
      this.lastDamageTaken = 0;
      return 'dead';
    }

    // 1. Dodge invulnerability frames
    if (this.dodgeIframeTimer > 0) {
      this.lastDamageTaken = 0;
      return 'dodged';
    }

    // Frontal check for Parry & Block
    let isFrontal = true;
    if (attackerPos) {
      const toAttackerX = attackerPos.x - this.root.position.x;
      const toAttackerZ = attackerPos.z - this.root.position.z;
      const lenSq = toAttackerX * toAttackerX + toAttackerZ * toAttackerZ;
      if (lenSq > 0.0001) {
        const inv = 1 / Math.sqrt(lenSq);
        const fwdX = -Math.sin(this.facingYaw);
        const fwdZ = -Math.cos(this.facingYaw);
        const dot = fwdX * toAttackerX * inv + fwdZ * toAttackerZ * inv;
        isFrontal = dot >= -0.25;
      }
    }

    // 2. Timed Parry Window (negates all damage!)
    if (this.state.isParryWindow && isFrontal) {
      this.lastDamageTaken = 0;
      this.parryTimer = 0;
      this.state.isParryWindow = false;
      this.parryFlashTimer = 0.42;
      const stats = this.getComputedStats();
      this.state.stamina = Math.min(stats.maxStamina, this.state.stamina + 16);
      this.addCameraShake(0.18);
      return 'parry';
    }

    const stats = this.getComputedStats();

    // 3. Shield Block (reduces damage by 75% at stamina cost; unblockable hits with poiseHit >= 500 pierce guard)
    if (this.state.isBlocking && isFrontal && this.state.stamina > 0 && poiseHit < 500) {
      const staminaDrain = rawDamage * PLAYER_CONSTANTS.blockStaminaDrainPerDamage;
      const guardBroken = this.state.stamina < staminaDrain;
      this.state.stamina = Math.max(0, this.state.stamina - staminaDrain);
      this.staminaRegenDelay = guardBroken ? 1.15 : 0.72;

      const blockedDmg = Math.max(1, Math.round(rawDamage * 0.25 * (1 - stats.damageReduction)));
      this.state.hp = Math.max(0, this.state.hp - blockedDmg);
      this.lastDamageTaken = blockedDmg;

      if (guardBroken) {
        this.staggerTimer = 0.42;
        this.state.isBlocking = false;
        this.addCameraShake(0.28);
      } else {
        this.addCameraShake(0.12);
      }

      if (this.state.hp <= 0) {
        this.enterDeathState();
        return 'dead';
      }
      return 'block';
    }

    // 4. Direct Hit (armor + relic damage reduction)
    const finalDamage = Math.max(1, Math.round(rawDamage * (1 - stats.damageReduction)));
    this.state.hp = Math.max(0, this.state.hp - finalDamage);
    this.lastDamageTaken = finalDamage;
    this.hitFlashTimer = 0.24;
    this.addCameraShake(clamp(0.14 + finalDamage / 110, 0.14, 0.45));

    if (this.state.hp <= 0) {
      this.enterDeathState();
      return 'dead';
    }

    if (poiseHit > stats.poise) {
      this.staggerTimer = 0.28;
      this.cancelCurrentAttack();
      this.state.isBlocking = false;
      this.state.isParryWindow = false;
    }

    return 'hit';
  }

  private enterDeathState(): void {
    this.state.hp = 0;
    this.state.isDead = true;
    this.state.isBlocking = false;
    this.state.isParryWindow = false;
    this.state.isDodging = false;
    this.blockInputHeld = false;
    this.parryTimer = 0;
    this.dodgeTimer = 0;
    this.dodgeIframeTimer = 0;
    this.cancelCurrentAttack();
    this.deathAnimTimer = 0;
  }

  // ---------------------------------------------------------------------------
  // MAIN FRAME UPDATE LOOP
  // ---------------------------------------------------------------------------

  public update(dt: number, input: PlayerInputState): void {
    const safeDt = Math.min(Math.max(dt, 0.0001), 0.05);
    this.elapsedTime += safeDt;

    this.lastMoveInputX = clamp(input.right, -1, 1);
    this.lastMoveInputZ = clamp(input.forward, -1, 1);

    // Sync block edge whether caller drives via setBlocking() or input.block
    if (input.block !== this.blockInputHeld) {
      this.setBlocking(input.block);
    }

    // Tick active buffs & timers
    this.updateBuffs(safeDt);
    const stats = this.getComputedStats();
    this.state.maxHp = stats.maxHp;
    this.state.maxStamina = stats.maxStamina;
    this.state.hp = clamp(this.state.hp, 0, stats.maxHp);
    this.state.stamina = clamp(this.state.stamina, 0, stats.maxStamina);

    if (this.parryCooldown > 0) this.parryCooldown = Math.max(0, this.parryCooldown - safeDt);
    if (this.parryFlashTimer > 0) this.parryFlashTimer = Math.max(0, this.parryFlashTimer - safeDt);
    if (this.hitFlashTimer > 0) this.hitFlashTimer = Math.max(0, this.hitFlashTimer - safeDt);
    if (this.staggerTimer > 0) this.staggerTimer = Math.max(0, this.staggerTimer - safeDt);
    if (this.levelUpGlowTimer > 0) {
      this.levelUpGlowTimer = Math.max(0, this.levelUpGlowTimer - safeDt);
    }
    if (this.comboWindowTimer > 0) {
      this.comboWindowTimer = Math.max(0, this.comboWindowTimer - safeDt);
    }
    if (this.staminaRegenDelay > 0) {
      this.staminaRegenDelay = Math.max(0, this.staminaRegenDelay - safeDt);
    }
    if (this.cameraShake > 0) {
      this.cameraShake = Math.max(0, this.cameraShake - safeDt * 1.65);
    }

    // Update Parry window timer
    if (this.parryTimer > 0) {
      this.parryTimer = Math.max(0, this.parryTimer - safeDt);
      this.state.isParryWindow = this.parryTimer > 0 && !this.state.isDead && !this.state.isDodging;
    } else {
      this.state.isParryWindow = false;
    }

    // Look & Target Lock-on
    this.updateLookAndLockOn(safeDt, input);

    if (this.state.isDead) {
      this.deathAnimTimer += safeDt;
      this.velocity.multiplyScalar(Math.exp(-10 * safeDt));
      this.isSprinting = false;
      this.updateKnightAnimation(safeDt, stats);
      this.updateCamera(safeDt);
      this.updateLanternAndVfx(safeDt, stats);
      return;
    }

    // Maintain blocking state when held & eligible
    this.state.isBlocking =
      this.blockInputHeld &&
      !this.state.isAttacking &&
      !this.state.isDodging &&
      this.staggerTimer <= 0;

    // Update attack combo progression & active hit window
    this.updateAttackState(safeDt, stats);

    // Update movement, dodge, collision, terrain height & footsteps
    this.updateMovement(safeDt, input, stats);

    // Update stamina regeneration
    this.updateStaminaRegen(safeDt, stats);

    // Animate 3D knight model + 1st-person rig + camera + lantern/VFX
    this.updateKnightAnimation(safeDt, stats);
    this.updateCamera(safeDt);
    this.updateLanternAndVfx(safeDt, stats);
  }

  private updateBuffs(dt: number): void {
    for (let i = this.state.buffs.length - 1; i >= 0; i--) {
      this.state.buffs[i].remainingSec -= dt;
      if (this.state.buffs[i].remainingSec <= 0) {
        this.state.buffs.splice(i, 1);
      }
    }
  }

  private updateLookAndLockOn(dt: number, input: PlayerInputState): void {
    const sens = 0.0024 * Math.max(0.05, input.sensitivity);
    const ySign = input.invertY ? 1 : -1;

    this.cameraYaw = normalizeAngle(this.cameraYaw - input.mouseDeltaX * sens);
    const minPitch = this.state.firstPerson ? -1.3 : -1.02;
    const maxPitch = this.state.firstPerson ? 1.25 : 0.58;
    this.cameraPitch = clamp(
      this.cameraPitch + input.mouseDeltaY * sens * ySign,
      minPitch,
      maxPitch
    );

    if (this.lockedTarget && !this.state.isDead) {
      const dx = this.lockedTarget.position.x - this.root.position.x;
      const dz = this.lockedTarget.position.z - this.root.position.z;
      const horizDistSq = dx * dx + dz * dz;
      const maxLockDist = PLAYER_CONSTANTS.lockOnRange * 1.25;

      if (horizDistSq > maxLockDist * maxLockDist) {
        this.lockedTarget = null;
      } else if (horizDistSq > 0.09) {
        const horizDist = Math.sqrt(horizDistSq);
        const desiredYaw = Math.atan2(-dx, -dz);
        const targetHeight =
          this.lockedTarget.position.y + (this.lockedTarget.heightOffset ?? 1.2);
        const dy = targetHeight - (this.root.position.y + 1.48);
        const desiredPitch = clamp(Math.atan2(dy, horizDist) - 0.14, -0.75, 0.35);

        const trackRate = 1 - Math.exp(-9.5 * dt);
        this.cameraYaw = lerpAngle(this.cameraYaw, desiredYaw, trackRate);
        this.cameraPitch = lerp(this.cameraPitch, desiredPitch, 1 - Math.exp(-6.5 * dt));
      }
    }
  }

  private updateAttackState(dt: number, stats: ComputedPlayerStats): void {
    if (!this.state.isAttacking || !this.attackProfile) {
      this.activeSwing = null;
      return;
    }

    const profile = this.attackProfile;
    this.attackTimer += dt;
    const progress = this.attackTimer / Math.max(0.01, this.attackDuration);

    // Apply forward combat step lunge near the onset of the strike
    if (!this.attackLungeApplied && progress >= profile.activeStart * 0.6) {
      this.attackLungeApplied = true;
      const fwdX = -Math.sin(this.facingYaw);
      const fwdZ = -Math.cos(this.facingYaw);
      this.velocity.x = fwdX * profile.lungeSpeed;
      this.velocity.z = fwdZ * profile.lungeSpeed;
    }

    // Active hit-window logic
    if (progress >= profile.activeStart && progress <= profile.activeEnd) {
      const weapon = this.getActiveWeapon();
      if (!this.attackSwingEmitted) {
        this.attackSwingEmitted = true;

        const isCrit = Math.random() < stats.critChance;
        const hasFrostBuff = this.state.buffs.some((b) => b.type === 'weapon_frost');
        const frostPoiseMult = hasFrostBuff ? 1.28 : 1.0;

        const baseSwingDamage = Math.max(
          1,
          Math.round(stats.attackPower * profile.damageMult)
        );
        const finalPoise = Math.max(
          1,
          Math.round(weapon.stats.poiseDamage * profile.poiseMult * frostPoiseMult)
        );
        const swingColor =
          stats.activeElement !== 'none'
            ? ELEMENT_COLORS[stats.activeElement]
            : weapon.accentColor || ELEMENT_COLORS.none;

        this.activeSwing = {
          active: true,
          hitId: this.swingHitCounter,
          isHeavy: this.attackIsHeavy,
          comboIndex: this.attackComboIndex,
          weapon,
          origin: this.root.position.clone(),
          forward: this.getForwardVector(new THREE.Vector3()),
          reach: weapon.stats.reach + profile.reachBonus,
          arcCos: profile.arcCos,
          damage: baseSwingDamage,
          poiseDamage: finalPoise,
          isCrit,
          critChance: stats.critChance,
          element: stats.activeElement,
          elementDamage: Math.round(stats.elementDamage * profile.damageMult),
          color: swingColor,
        };

        // Trigger slash ribbon VFX & subtle strike camera punch
        this.slashArcAlpha = this.attackIsHeavy ? 0.92 : 0.72;
        this.slashArcMat.color.setHex(swingColor);
        const arcScale = clamp(weapon.stats.reach * 0.56, 0.85, 2.2);
        this.slashArcMesh.scale.setScalar(arcScale);
        this.slashArcGroup.rotation.set(0, 0, profile.slashTiltZ);
        this.slashArcMesh.visible = true;
        if (this.attackIsHeavy) {
          this.addCameraShake(0.14);
        }

        this.callbacks.onSwing?.(weapon.weaponClass, this.attackIsHeavy, this.activeSwing);
      } else if (this.activeSwing) {
        this.activeSwing.origin.copy(this.root.position);
        this.getForwardVector(this.activeSwing.forward);
      }
    } else {
      this.activeSwing = null;
    }

    // Check attack completion & buffered combo follow-up
    if (progress >= 1) {
      const wasHeavy = this.attackIsHeavy;
      const lastCombo = this.attackComboIndex;
      const wantHeavy = this.queuedHeavyAttack;
      const wantLight = this.queuedLightAttack;

      this.state.isAttacking = false;
      this.attackProfile = null;
      this.activeSwing = null;
      this.queuedLightAttack = false;
      this.queuedHeavyAttack = false;

      if (wantHeavy && this.beginAttack(true, 0)) {
        return;
      }
      if (wantLight && this.beginAttack(false, wasHeavy ? 0 : (lastCombo + 1) % 3)) {
        return;
      }
      this.comboWindowTimer = wasHeavy ? 0 : 0.65;
    }
  }

  private updateMovement(
    dt: number,
    input: PlayerInputState,
    _stats: ComputedPlayerStats
  ): void {
    const inWater = this.terrain.isWater(this.root.position.x, this.root.position.z);

    if (this.dodgeTimer > 0) {
      this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
      if (this.dodgeIframeTimer > 0) {
        this.dodgeIframeTimer = Math.max(0, this.dodgeIframeTimer - dt);
      }

      const dodgeNorm = 1 - this.dodgeTimer / PLAYER_CONSTANTS.dodgeDuration;
      const speedCurve = 1.08 - dodgeNorm * 0.45;
      const waterMult = inWater ? 0.78 : 1.0;
      const rollSpeed = PLAYER_CONSTANTS.dodgeSpeed * speedCurve * waterMult;

      this.velocity.x = this.dodgeDir.x * rollSpeed;
      this.velocity.z = this.dodgeDir.z * rollSpeed;
      this.isSprinting = false;

      if (this.dodgeTimer <= 0) {
        this.state.isDodging = false;
        this.dodgeIframeTimer = 0;
        const surf = this.terrain.getSurfaceType(this.root.position.x, this.root.position.z);
        this.callbacks.onFootstep?.(surf, true);
      }
    } else {
      const camFwdX = -Math.sin(this.cameraYaw);
      const camFwdZ = -Math.cos(this.cameraYaw);
      const camRightX = Math.cos(this.cameraYaw);
      const camRightZ = -Math.sin(this.cameraYaw);

      let moveX = camFwdX * input.forward + camRightX * input.right;
      let moveZ = camFwdZ * input.forward + camRightZ * input.right;
      const moveLen = Math.hypot(moveX, moveZ);
      if (moveLen > 1) {
        moveX /= moveLen;
        moveZ /= moveLen;
      }

      const wantsSprint =
        input.sprint &&
        moveLen > 0.15 &&
        !this.state.isBlocking &&
        !this.state.isAttacking &&
        this.staggerTimer <= 0;

      if (this.sprintExhausted && this.state.stamina >= 16) {
        this.sprintExhausted = false;
      }

      if (wantsSprint && !this.sprintExhausted && this.state.stamina > 0.5) {
        this.isSprinting = true;
        this.state.stamina = Math.max(
          0,
          this.state.stamina - PLAYER_CONSTANTS.sprintStaminaPerSec * dt
        );
        this.staminaRegenDelay = 0.28;
        if (this.state.stamina <= 0.01) {
          this.sprintExhausted = true;
          this.isSprinting = false;
        }
      } else {
        this.isSprinting = false;
      }

      let targetSpeed = this.isSprinting
        ? PLAYER_CONSTANTS.sprintSpeed
        : PLAYER_CONSTANTS.walkSpeed;

      if (this.state.isBlocking) targetSpeed *= 0.55;
      if (this.state.isAttacking) targetSpeed *= 0.2;
      if (this.staggerTimer > 0) targetSpeed *= 0.3;
      if (inWater) targetSpeed *= 0.64;

      const targetVx = moveX * targetSpeed;
      const targetVz = moveZ * targetSpeed;
      const accelRate = moveLen > 0.05 ? 17.5 : 14.5;
      const damping = 1 - Math.exp(-accelRate * dt);

      // During attack windup/active frames, let lunge velocity decay smoothly
      if (this.state.isAttacking) {
        const attackDrag = 1 - Math.exp(-6.5 * dt);
        this.velocity.x = lerp(this.velocity.x, targetVx, attackDrag);
        this.velocity.z = lerp(this.velocity.z, targetVz, attackDrag);
      } else {
        this.velocity.x = lerp(this.velocity.x, targetVx, damping);
        this.velocity.z = lerp(this.velocity.z, targetVz, damping);
      }

      // Character facing orientation
      if (this.state.firstPerson) {
        this.facingYaw = this.cameraYaw;
      } else if (this.lockedTarget) {
        const dx = this.lockedTarget.position.x - this.root.position.x;
        const dz = this.lockedTarget.position.z - this.root.position.z;
        if (dx * dx + dz * dz > 0.04) {
          const targetYaw = Math.atan2(-dx, -dz);
          this.facingYaw = lerpAngle(this.facingYaw, targetYaw, 1 - Math.exp(-15 * dt));
        }
      } else if (this.state.isBlocking) {
        this.facingYaw = lerpAngle(this.facingYaw, this.cameraYaw, 1 - Math.exp(-14 * dt));
      } else if (!this.state.isAttacking && moveLen > 0.1) {
        const moveYaw = Math.atan2(-moveX, -moveZ);
        this.facingYaw = lerpAngle(this.facingYaw, moveYaw, 1 - Math.exp(-13 * dt));
      }
    }

    // Apply horizontal motion, clamp to world edge & resolve static colliders
    const prevX = this.root.position.x;
    const prevZ = this.root.position.z;
    const limit = WORLD_HALF - WORLD_EDGE_MARGIN;
    const nextX = clamp(prevX + this.velocity.x * dt, -limit, limit);
    const nextZ = clamp(prevZ + this.velocity.z * dt, -limit, limit);

    const resolved = this.terrain.resolveCollision(nextX, nextZ, PLAYER_CONSTANTS.playerRadius);
    const finalX = clamp(resolved.x, -limit, limit);
    const finalZ = clamp(resolved.z, -limit, limit);

    const targetGroundY = this.terrain.getHeight(finalX, finalZ);
    const currentY = this.root.position.y;
    const nextY =
      Math.abs(targetGroundY - currentY) > 2.5
        ? targetGroundY
        : lerp(currentY, targetGroundY, 1 - Math.exp(-22 * dt));

    this.root.position.set(finalX, nextY, finalZ);
    this.root.rotation.y = this.facingYaw;

    // Angular turn velocity (drives dynamic cape sway!)
    const yawDelta = normalizeAngle(this.facingYaw - this.lastFacingYaw);
    this.angularTurnVel = lerp(this.angularTurnVel, yawDelta / dt, 1 - Math.exp(-10 * dt));
    this.lastFacingYaw = this.facingYaw;

    // Actual traveled speed & footstep triggers
    const movedDist = Math.hypot(finalX - prevX, finalZ - prevZ);
    const actualSpeed = movedDist / dt;
    this.smoothSpeed = lerp(this.smoothSpeed, actualSpeed, 1 - Math.exp(-12 * dt));

    if (!this.state.isDodging && actualSpeed > 0.7) {
      this.footstepDistAcc += movedDist;
      const stepStride = this.isSprinting ? 2.45 : 1.9;
      if (this.footstepDistAcc >= stepStride) {
        this.footstepDistAcc -= stepStride;
        const surface = this.terrain.getSurfaceType(finalX, finalZ);
        this.callbacks.onFootstep?.(surface, this.isSprinting);
      }
    }
  }

  private updateStaminaRegen(dt: number, stats: ComputedPlayerStats): void {
    if (
      this.staminaRegenDelay > 0 ||
      this.state.isAttacking ||
      this.state.isDodging ||
      this.isSprinting
    ) {
      return;
    }
    const blockSlow = this.state.isBlocking ? 0.3 : 1.0;
    this.state.stamina = Math.min(
      stats.maxStamina,
      this.state.stamina + stats.staminaRegen * blockSlow * dt
    );
  }

  // ---------------------------------------------------------------------------
  // ARTICULATED 3RD-PERSON & 1ST-PERSON ANIMATION
  // ---------------------------------------------------------------------------

  private updateKnightAnimation(dt: number, _stats: ComputedPlayerStats): void {
    const t = this.elapsedTime;
    const speedNorm = clamp(this.smoothSpeed / PLAYER_CONSTANTS.walkSpeed, 0, 1.65);

    // Death collapse animation
    if (this.state.isDead) {
      const fall = smoothstep(0, 0.85, this.deathAnimTimer);
      this.modelRoot.rotation.x = lerp(0, Math.PI * 0.48, fall);
      this.modelRoot.rotation.z = lerp(0, 0.18, fall);
      this.modelRoot.position.y = lerp(0, 0.2, fall);
      this.rightShoulderPivot.rotation.set(0.35 * fall, 0, -0.5 * fall);
      this.leftShoulderPivot.rotation.set(0.25 * fall, 0, 0.4 * fall);
      return;
    }

    // Advance stride phase when moving
    if (speedNorm > 0.08 && !this.state.isDodging) {
      this.stridePhase += dt * (4.4 + this.smoothSpeed * 0.92);
    }

    // Smooth block pose blending
    const blockTarget = this.state.isBlocking || this.state.isParryWindow ? 1 : 0;
    this.blockBlend = lerp(this.blockBlend, blockTarget, 1 - Math.exp(-18 * dt));

    // --- 1. Root & Dodge Roll Motion ---
    if (this.state.isDodging) {
      const rollP = 1 - this.dodgeTimer / PLAYER_CONSTANTS.dodgeDuration;
      this.modelRoot.rotation.x = -rollP * Math.PI * 2;
      this.modelRoot.position.y = -Math.sin(rollP * Math.PI) * 0.34;
    } else {
      this.modelRoot.rotation.x = lerp(this.modelRoot.rotation.x, 0, 1 - Math.exp(-18 * dt));
      this.modelRoot.rotation.z = lerp(this.modelRoot.rotation.z, 0, 1 - Math.exp(-18 * dt));
      const strideBob =
        speedNorm > 0.08 ? Math.abs(Math.sin(this.stridePhase)) * 0.065 * Math.min(1, speedNorm) : 0;
      this.modelRoot.position.y = lerp(this.modelRoot.position.y, strideBob, 1 - Math.exp(-16 * dt));
    }

    // --- 2. Articulated Legs (Hip + Biomechanical Backward Knee Bend) ---
    const legAmp = Math.min(1, speedNorm) * (this.isSprinting ? 0.88 : 0.62);
    const leftSwing = Math.sin(this.stridePhase) * legAmp;
    const rightSwing = -leftSwing;
    const leftKnee = -Math.max(0, Math.cos(this.stridePhase)) * legAmp * 0.98;
    const rightKnee = -Math.max(0, -Math.cos(this.stridePhase)) * legAmp * 0.98;

    if (this.state.isDodging) {
      this.leftHipPivot.rotation.x = 1.05;
      this.rightHipPivot.rotation.x = 0.85;
      this.leftKneePivot.rotation.x = -1.45;
      this.rightKneePivot.rotation.x = -1.35;
    } else {
      this.leftHipPivot.rotation.x = lerp(this.leftHipPivot.rotation.x, leftSwing, 1 - Math.exp(-18 * dt));
      this.rightHipPivot.rotation.x = lerp(this.rightHipPivot.rotation.x, rightSwing, 1 - Math.exp(-18 * dt));
      this.leftKneePivot.rotation.x = lerp(this.leftKneePivot.rotation.x, leftKnee, 1 - Math.exp(-18 * dt));
      this.rightKneePivot.rotation.x = lerp(this.rightKneePivot.rotation.x, rightKnee, 1 - Math.exp(-18 * dt));
    }

    // --- 3. Torso, Head & Arms (Idle / Walk / Block / 3-Hit Combo / Heavy) ---
    const breathe = Math.sin(t * 2.15) * 0.012;
    this.torsoPivot.position.y = 0.92 + breathe;

    let torsoPitch = this.isSprinting ? -0.22 : -0.05 * Math.min(1, speedNorm);
    let torsoYaw = Math.sin(this.stridePhase) * 0.08 * Math.min(1, speedNorm);
    let rightShX = 0.14 - Math.sin(this.stridePhase) * 0.25 * Math.min(1, speedNorm);
    let rightShY = 0;
    let rightShZ = 0.14;
    let rightElbX = 0.52;
    let weaponTiltX = -Math.PI * 0.54;

    if (this.staggerTimer > 0) {
      const flinch = clamp(this.staggerTimer / 0.28, 0, 1);
      torsoPitch += 0.28 * flinch;
      torsoYaw -= 0.22 * flinch;
      rightShX = -0.32 * flinch;
      rightShZ = 0.45 * flinch;
    } else if (this.state.isAttacking && this.attackProfile) {
      const p = clamp(this.attackTimer / Math.max(0.01, this.attackDuration), 0, 1);
      const weaponClass = this.getActiveWeapon().weaponClass;

      if (this.attackIsHeavy) {
        if (weaponClass === 'greatsword' || weaponClass === 'axe') {
          // Crushing overhead execution slam
          if (p < 0.42) {
            const w = smoothstep(0, 0.42, p);
            torsoPitch = lerp(0, 0.24, w);
            torsoYaw = lerp(0, -0.25, w);
            rightShX = lerp(0.14, 2.55, w);
            rightShZ = lerp(0.14, -0.22, w);
            rightElbX = lerp(0.52, 0.35, w);
          } else if (p < 0.68) {
            const s = smoothstep(0.42, 0.68, p);
            torsoPitch = lerp(0.24, -0.38, s);
            torsoYaw = lerp(-0.25, 0.22, s);
            rightShX = lerp(2.55, -0.15, s);
            rightShZ = lerp(-0.22, -0.12, s);
            rightElbX = 0.22;
          } else {
            const r = smoothstep(0.68, 1, p);
            torsoPitch = lerp(-0.38, 0, r);
            torsoYaw = lerp(0.22, 0, r);
            rightShX = lerp(-0.15, 0.14, r);
            rightShZ = lerp(-0.12, 0.14, r);
            rightElbX = lerp(0.22, 0.52, r);
          }
        } else if (weaponClass === 'polearm' || weaponClass === 'dagger') {
          // Coiled lunging piercing thrust
          if (p < 0.38) {
            const w = smoothstep(0, 0.38, p);
            torsoYaw = lerp(0, -0.68, w);
            torsoPitch = lerp(0, 0.12, w);
            rightShX = lerp(0.14, -0.58, w);
            rightShZ = lerp(0.14, 0.32, w);
            rightElbX = lerp(0.52, 1.25, w);
            weaponTiltX = lerp(-Math.PI * 0.54, -Math.PI * 0.5, w);
          } else if (p < 0.66) {
            const s = smoothstep(0.38, 0.66, p);
            torsoYaw = lerp(-0.68, 0.55, s);
            torsoPitch = lerp(0.12, -0.32, s);
            rightShX = lerp(-0.58, 1.48, s);
            rightShZ = lerp(0.32, -0.14, s);
            rightElbX = lerp(1.25, 0.08, s);
            weaponTiltX = -Math.PI * 0.5;
          } else {
            const r = smoothstep(0.66, 1, p);
            torsoYaw = lerp(0.55, 0, r);
            torsoPitch = lerp(-0.32, 0, r);
            rightShX = lerp(1.48, 0.14, r);
            rightShZ = lerp(-0.14, 0.14, r);
            rightElbX = lerp(0.08, 0.52, r);
            weaponTiltX = lerp(-Math.PI * 0.5, -Math.PI * 0.54, r);
          }
        } else {
          // Wide heavy sweeping cleave
          if (p < 0.4) {
            const w = smoothstep(0, 0.4, p);
            torsoYaw = lerp(0, -0.82, w);
            rightShX = lerp(0.14, 1.15, w);
            rightShY = lerp(0, -0.75, w);
            rightShZ = lerp(0.14, 1.05, w);
            rightElbX = 0.35;
          } else if (p < 0.68) {
            const s = smoothstep(0.4, 0.68, p);
            torsoYaw = lerp(-0.82, 0.85, s);
            torsoPitch = -0.22;
            rightShX = lerp(1.15, 0.85, s);
            rightShY = lerp(-0.75, 1.15, s);
            rightShZ = lerp(1.05, -0.68, s);
            rightElbX = 0.18;
          } else {
            const r = smoothstep(0.68, 1, p);
            torsoYaw = lerp(0.85, 0, r);
            torsoPitch = lerp(-0.22, 0, r);
            rightShX = lerp(0.85, 0.14, r);
            rightShY = lerp(1.15, 0, r);
            rightShZ = lerp(-0.68, 0.14, r);
            rightElbX = lerp(0.18, 0.52, r);
          }
        }
      } else if (this.attackComboIndex === 0) {
        // Light Hit 1: Diagonal Slash (high-right to low-left)
        if (p < 0.28) {
          const w = smoothstep(0, 0.28, p);
          torsoYaw = lerp(0, -0.52, w);
          rightShX = lerp(0.14, 1.95, w);
          rightShZ = lerp(0.14, 0.68, w);
          rightElbX = 0.45;
        } else if (p < 0.6) {
          const s = smoothstep(0.28, 0.6, p);
          torsoYaw = lerp(-0.52, 0.58, s);
          torsoPitch = -0.16;
          rightShX = lerp(1.95, 0.15, s);
          rightShZ = lerp(0.68, -0.82, s);
          rightElbX = 0.22;
        } else {
          const r = smoothstep(0.6, 1, p);
          torsoYaw = lerp(0.58, 0, r);
          torsoPitch = lerp(-0.16, 0, r);
          rightShX = lerp(0.15, 0.14, r);
          rightShZ = lerp(-0.82, 0.14, r);
          rightElbX = lerp(0.22, 0.52, r);
        }
      } else if (this.attackComboIndex === 1) {
        // Light Hit 2: Backhand Return Sweep (low-left to high-right)
        if (p < 0.25) {
          const w = smoothstep(0, 0.25, p);
          torsoYaw = lerp(0.3, 0.68, w);
          rightShX = lerp(0.2, 0.45, w);
          rightShY = lerp(0, 0.85, w);
          rightShZ = lerp(-0.2, -0.88, w);
          rightElbX = 0.35;
        } else if (p < 0.58) {
          const s = smoothstep(0.25, 0.58, p);
          torsoYaw = lerp(0.68, -0.62, s);
          torsoPitch = -0.14;
          rightShX = lerp(0.45, 1.35, s);
          rightShY = lerp(0.85, -0.95, s);
          rightShZ = lerp(-0.88, 0.92, s);
          rightElbX = 0.18;
        } else {
          const r = smoothstep(0.58, 1, p);
          torsoYaw = lerp(-0.62, 0, r);
          torsoPitch = lerp(-0.14, 0, r);
          rightShX = lerp(1.35, 0.14, r);
          rightShY = lerp(-0.95, 0, r);
          rightShZ = lerp(0.92, 0.14, r);
          rightElbX = lerp(0.18, 0.52, r);
        }
      } else {
        // Light Hit 3: Finisher Cleave / Thrust
        if (p < 0.31) {
          const w = smoothstep(0, 0.31, p);
          torsoPitch = lerp(0, 0.18, w);
          torsoYaw = lerp(0, -0.44, w);
          rightShX = lerp(0.14, 2.25, w);
          rightShZ = lerp(0.14, 0.2, w);
          rightElbX = 0.5;
        } else if (p < 0.64) {
          const s = smoothstep(0.31, 0.64, p);
          torsoPitch = lerp(0.18, -0.3, s);
          torsoYaw = lerp(-0.44, 0.42, s);
          rightShX = lerp(2.25, 0.05, s);
          rightShZ = lerp(0.2, -0.35, s);
          rightElbX = 0.14;
        } else {
          const r = smoothstep(0.64, 1, p);
          torsoPitch = lerp(-0.3, 0, r);
          torsoYaw = lerp(0.42, 0, r);
          rightShX = lerp(0.05, 0.14, r);
          rightShZ = lerp(-0.35, 0.14, r);
          rightElbX = lerp(0.14, 0.52, r);
        }
      }
    }

    this.torsoPivot.rotation.x = lerp(this.torsoPivot.rotation.x, torsoPitch, 1 - Math.exp(-18 * dt));
    this.torsoPivot.rotation.y = lerp(this.torsoPivot.rotation.y, torsoYaw, 1 - Math.exp(-18 * dt));

    this.rightShoulderPivot.rotation.set(rightShX, rightShY, rightShZ);
    this.rightElbowPivot.rotation.x = rightElbX;
    this.weaponMount.rotation.x = weaponTiltX;

    // Left arm & Kite-Buckler Shield stance (smoothly raises across chest + crisp parry snap)
    const parrySnap = this.state.isParryWindow ? 0.28 : 0;
    const idleLeftShX = 0.18 + Math.sin(this.stridePhase) * 0.22 * Math.min(1, speedNorm);
    const blockLeftShX = 1.15 + parrySnap;
    const idleLeftShZ = -0.14;
    const blockLeftShZ = 0.58 + parrySnap * 0.35;
    const idleLeftElbX = 0.44;
    const blockLeftElbX = 0.92;

    this.leftShoulderPivot.rotation.x = lerp(idleLeftShX, blockLeftShX, this.blockBlend);
    this.leftShoulderPivot.rotation.z = lerp(idleLeftShZ, blockLeftShZ, this.blockBlend);
    this.leftElbowPivot.rotation.x = lerp(idleLeftElbX, blockLeftElbX, this.blockBlend);

    // Subtle helm orientation tracking camera pitch & slight idle vigilance
    this.headPivot.rotation.x = clamp(this.cameraPitch * 0.35, -0.25, 0.25);
    this.headPivot.rotation.y = Math.sin(t * 0.9) * 0.04 * (1 - Math.min(1, speedNorm));

    // --- 4. Multi-Segment Tattered Cape Physics (billows backward toward +Z) ---
    const forwardBillow = clamp(this.smoothSpeed * 0.065, 0, 0.68) + (this.state.isDodging ? 0.55 : 0);
    const turnSway = clamp(this.angularTurnVel * 0.09, -0.35, 0.35);
    for (let i = 0; i < this.capeSegments.length; i++) {
      const seg = this.capeSegments[i];
      const windWave =
        Math.sin(t * 2.6 - i * 0.85) * (0.06 + forwardBillow * 0.16) +
        Math.sin(t * 5.2 - i * 1.4) * 0.025;
      const baseTilt = i === 0 ? 0.14 + forwardBillow * 0.65 : forwardBillow * 0.22;
      seg.rotation.x = -(baseTilt + windWave);
      seg.rotation.z = turnSway * (0.3 + i * 0.22) + Math.cos(t * 1.9 - i * 0.7) * 0.025;
    }

    // --- 5. Hip Lantern Pendulum ---
    const lanternSwingX =
      Math.sin(this.stridePhase) * 0.16 * Math.min(1, speedNorm) +
      Math.sin(t * 1.7) * 0.04 +
      forwardBillow * 0.24;
    const lanternSwingZ =
      Math.cos(this.stridePhase * 0.5) * 0.09 * Math.min(1, speedNorm) - turnSway * 0.45;
    this.lanternPivot.rotation.x = lerp(this.lanternPivot.rotation.x, lanternSwingX, 1 - Math.exp(-12 * dt));
    this.lanternPivot.rotation.z = lerp(this.lanternPivot.rotation.z, lanternSwingZ, 1 - Math.exp(-12 * dt));

    // --- 6. First-Person Viewmodel Animation (King's Field mode) ---
    if (this.state.firstPerson) {
      const fpBobX = Math.cos(this.stridePhase) * 0.024 * Math.min(1, speedNorm);
      const fpBobY = Math.abs(Math.sin(this.stridePhase)) * 0.026 * Math.min(1, speedNorm);

      let fpRX = 0.36 + fpBobX;
      let fpRY = -0.34 - fpBobY;
      let fpRZ = -0.56;
      let fpRotX = 0;
      let fpRotY = 0;
      let fpRotZ = 0;

      if (this.state.isAttacking && this.attackProfile) {
        const p = clamp(this.attackTimer / Math.max(0.01, this.attackDuration), 0, 1);
        if (this.attackIsHeavy) {
          if (p < 0.4) {
            const w = smoothstep(0, 0.4, p);
            fpRY += 0.24 * w;
            fpRZ += 0.12 * w;
            fpRotX += 0.85 * w;
            fpRotZ -= 0.35 * w;
          } else if (p < 0.68) {
            const s = smoothstep(0.4, 0.68, p);
            fpRX -= 0.22 * s;
            fpRY += lerp(0.24, -0.22, s);
            fpRZ += lerp(0.12, -0.34, s);
            fpRotX += lerp(0.85, -1.35, s);
            fpRotY += 0.55 * s;
            fpRotZ += lerp(-0.35, 0.55, s);
          } else {
            const r = smoothstep(0.68, 1, p);
            fpRX -= 0.22 * (1 - r);
            fpRY -= 0.22 * (1 - r);
            fpRZ -= 0.34 * (1 - r);
            fpRotX -= 1.35 * (1 - r);
            fpRotY += 0.55 * (1 - r);
            fpRotZ += 0.55 * (1 - r);
          }
        } else if (this.attackComboIndex === 0) {
          if (p < 0.28) {
            const w = smoothstep(0, 0.28, p);
            fpRX += 0.12 * w;
            fpRY += 0.14 * w;
            fpRotX += 0.52 * w;
            fpRotZ -= 0.42 * w;
          } else if (p < 0.6) {
            const s = smoothstep(0.28, 0.6, p);
            fpRX += lerp(0.12, -0.42, s);
            fpRY += lerp(0.14, -0.14, s);
            fpRZ -= 0.2 * Math.sin(s * Math.PI);
            fpRotX += lerp(0.52, -0.88, s);
            fpRotY += 0.85 * s;
            fpRotZ += lerp(-0.42, 0.92, s);
          } else {
            const r = smoothstep(0.6, 1, p);
            fpRX -= 0.42 * (1 - r);
            fpRY -= 0.14 * (1 - r);
            fpRotX -= 0.88 * (1 - r);
            fpRotY += 0.85 * (1 - r);
            fpRotZ += 0.92 * (1 - r);
          }
        } else if (this.attackComboIndex === 1) {
          if (p < 0.25) {
            const w = smoothstep(0, 0.25, p);
            fpRX -= 0.38 * w;
            fpRotY += 0.72 * w;
            fpRotZ += 0.78 * w;
          } else if (p < 0.58) {
            const s = smoothstep(0.25, 0.58, p);
            fpRX += lerp(-0.38, 0.2, s);
            fpRZ -= 0.22 * Math.sin(s * Math.PI);
            fpRotX -= 0.55 * Math.sin(s * Math.PI);
            fpRotY += lerp(0.72, -0.65, s);
            fpRotZ += lerp(0.78, -0.68, s);
          } else {
            const r = smoothstep(0.58, 1, p);
            fpRX += 0.2 * (1 - r);
            fpRotY -= 0.65 * (1 - r);
            fpRotZ -= 0.68 * (1 - r);
          }
        } else {
          if (p < 0.31) {
            const w = smoothstep(0, 0.31, p);
            fpRY += 0.2 * w;
            fpRotX += 0.65 * w;
          } else if (p < 0.64) {
            const s = smoothstep(0.31, 0.64, p);
            fpRX -= 0.18 * s;
            fpRY += lerp(0.2, -0.18, s);
            fpRZ -= 0.3 * s;
            fpRotX += lerp(0.65, -1.15, s);
            fpRotZ += 0.38 * s;
          } else {
            const r = smoothstep(0.64, 1, p);
            fpRX -= 0.18 * (1 - r);
            fpRY -= 0.18 * (1 - r);
            fpRZ -= 0.3 * (1 - r);
            fpRotX -= 1.15 * (1 - r);
            fpRotZ += 0.38 * (1 - r);
          }
        }
      }

      this.fpRightArm.position.set(fpRX, fpRY, fpRZ);
      this.fpRightArm.rotation.set(fpRotX, fpRotY, fpRotZ);

      // First-person left buckler shield raise & parry thrust
      const fpParryBoost = this.state.isParryWindow ? 0.08 : 0;
      this.fpLeftArm.position.set(
        lerp(-0.42 - fpBobX, -0.2 + fpParryBoost, this.blockBlend),
        lerp(-0.4 - fpBobY, -0.17, this.blockBlend),
        lerp(-0.5, -0.44 - fpParryBoost, this.blockBlend)
      );
      this.fpLeftArm.rotation.set(
        lerp(0.06, 0.02, this.blockBlend),
        lerp(0.18, -0.35 - fpParryBoost * 2.2, this.blockBlend),
        lerp(-0.08, -0.16, this.blockBlend)
      );
    }
  }

  // ---------------------------------------------------------------------------
  // CAMERA (3RD-PERSON TERRAIN-SAFE SPRING CAMERA & 1ST-PERSON EYE CAMERA)
  // ---------------------------------------------------------------------------

  private snapCameraImmediate(): void {
    this.cameraInitialized = false;
    this.updateCamera(0.016);
  }

  private updateCamera(dt: number): void {
    const pos = this.root.position;

    if (this.state.firstPerson) {
      const dodgeDip = this.state.isDodging
        ? -Math.sin((1 - this.dodgeTimer / PLAYER_CONSTANTS.dodgeDuration) * Math.PI) * 0.58
        : 0;
      const deathDip = this.state.isDead
        ? -smoothstep(0, 0.85, this.deathAnimTimer) * 1.25
        : 0;
      const walkBob =
        !this.state.isDodging && !this.state.isDead && this.smoothSpeed > 0.5
          ? Math.sin(this.stridePhase * 2) * 0.045 * clamp(this.smoothSpeed / 8, 0, 1.3)
          : 0;

      this.tmpCamTarget.set(pos.x, pos.y + EYE_HEIGHT + dodgeDip + deathDip + walkBob, pos.z);
      const minFloorY = this.terrain.getHeight(pos.x, pos.z) + 0.35;
      if (this.tmpCamTarget.y < minFloorY) {
        this.tmpCamTarget.y = minFloorY;
      }

      if (this.cameraShake > 0.001) {
        const s = this.cameraShake * 0.12;
        this.tmpCamTarget.x += (Math.random() - 0.5) * s;
        this.tmpCamTarget.y += (Math.random() - 0.5) * s;
        this.tmpCamTarget.z += (Math.random() - 0.5) * s;
      }

      this.camera.position.copy(this.tmpCamTarget);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.cameraYaw;
      this.camera.rotation.x = this.cameraPitch;
      this.camera.rotation.z = this.state.isDead
        ? smoothstep(0, 0.85, this.deathAnimTimer) * 0.45
        : 0;

      // Sync first-person viewmodel directly to camera transform
      this.fpRig.position.copy(this.camera.position);
      this.fpRig.quaternion.copy(this.camera.quaternion);
      this.cameraInitialized = true;
      return;
    }

    // Third-person Gothic Over-the-Shoulder / Centered Camera
    const cosPitch = Math.cos(this.cameraPitch);
    const sinPitch = Math.sin(this.cameraPitch);
    const lookDirX = -Math.sin(this.cameraYaw) * cosPitch;
    const lookDirY = sinPitch;
    const lookDirZ = -Math.cos(this.cameraYaw) * cosPitch;

    const rightX = Math.cos(this.cameraYaw);
    const rightZ = -Math.sin(this.cameraYaw);

    const shoulderOffset = this.lockedTarget ? 0.24 : 0.42;
    const pivotX = pos.x + rightX * shoulderOffset;
    const pivotY = pos.y + 1.48;
    const pivotZ = pos.z + rightZ * shoulderOffset;

    let camDist = 4.65;
    if (this.isSprinting) camDist = 5.05;
    else if (this.state.isBlocking || this.lockedTarget) camDist = 4.3;

    // Multi-sample terrain height avoidance so camera never clips underground
    let safeDist = camDist;
    const sampleFractions = [0.35, 0.65, 0.85, 1.0];
    let minAllowedY = -Infinity;

    for (const frac of sampleFractions) {
      const sx = pivotX - lookDirX * camDist * frac;
      const sy = pivotY - lookDirY * camDist * frac;
      const sz = pivotZ - lookDirZ * camDist * frac;
      const groundAtSample = this.terrain.getHeight(sx, sz) + 0.58;
      if (frac === 1.0) {
        minAllowedY = Math.max(minAllowedY, groundAtSample);
      } else if (sy < groundAtSample - 0.15) {
        // Pull camera slightly inward when backing against a steep hillside
        safeDist = Math.min(safeDist, Math.max(2.1, camDist * (frac + 0.18)));
      }
    }

    const desiredX = pivotX - lookDirX * safeDist;
    let desiredY = pivotY - lookDirY * safeDist;
    const desiredZ = pivotZ - lookDirZ * safeDist;

    const camGroundY = this.terrain.getHeight(desiredX, desiredZ) + 0.58;
    desiredY = Math.max(desiredY, camGroundY, minAllowedY);
    this.tmpCamTarget.set(desiredX, desiredY, desiredZ);

    // Compute look-at target (frame locked target when active)
    if (this.lockedTarget && !this.state.isDead) {
      const targetPos = this.lockedTarget.position;
      const targetY = targetPos.y + (this.lockedTarget.heightOffset ?? 1.2);
      this.tmpLookTarget.set(
        lerp(pivotX, targetPos.x, 0.42),
        lerp(pivotY + 0.12, targetY, 0.38),
        lerp(pivotZ, targetPos.z, 0.42)
      );
    } else {
      this.tmpLookTarget.set(
        pivotX + lookDirX * 5.0,
        pivotY + 0.12 + lookDirY * 5.0,
        pivotZ + lookDirZ * 5.0
      );
    }

    if (!this.cameraInitialized) {
      this.smoothCamPos.copy(this.tmpCamTarget);
      this.smoothLookAt.copy(this.tmpLookTarget);
      this.cameraInitialized = true;
    } else {
      const posBlend = 1 - Math.exp(-13.5 * dt);
      const lookBlend = 1 - Math.exp(-17.5 * dt);
      this.smoothCamPos.lerp(this.tmpCamTarget, posBlend);
      this.smoothLookAt.lerp(this.tmpLookTarget, lookBlend);

      // Re-clamp final smoothed camera Y above terrain to guarantee zero clip
      const finalGroundY = this.terrain.getHeight(this.smoothCamPos.x, this.smoothCamPos.z) + 0.5;
      if (this.smoothCamPos.y < finalGroundY) {
        this.smoothCamPos.y = finalGroundY;
      }
    }

    this.camera.position.copy(this.smoothCamPos);
    if (this.cameraShake > 0.001) {
      const s = this.cameraShake * 0.24;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.camera.position.z += (Math.random() - 0.5) * s;
    }
    this.camera.lookAt(this.smoothLookAt);
  }

  // ---------------------------------------------------------------------------
  // LANTERN LIGHT, WEAPON BUFF AURA, SLASH ARC & CURSE SIGIL VFX
  // ---------------------------------------------------------------------------

  private updateLanternAndVfx(dt: number, stats: ComputedPlayerStats): void {
    const t = this.elapsedTime;

    // 1. Dynamic warm flickering Hip Lantern PointLight (scales with lanternRadiusMult)
    const flicker =
      Math.sin(t * 7.3) * 0.14 +
      Math.sin(t * 16.9) * 0.08 +
      Math.cos(t * 3.1) * 0.07;
    const deathDim = this.state.isDead
      ? Math.max(0.18, 1 - smoothstep(0, 1.4, this.deathAnimTimer) * 0.82)
      : 1;
    const levelBoost = this.levelUpGlowTimer > 0 ? 1 + (this.levelUpGlowTimer / 1.6) * 0.7 : 1;

    this.lanternLight.distance = BASE_LANTERN_DISTANCE * stats.lanternRadiusMult;
    this.lanternLight.intensity =
      (BASE_LANTERN_INTENSITY * (0.9 + 0.1 * stats.lanternRadiusMult) + flicker) *
      deathDim *
      levelBoost;

    // Position light in local space of root (root already rotates by facingYaw)
    if (this.state.firstPerson) {
      this.lanternLight.position.set(-0.22, 1.42, -0.35);
    } else {
      this.lanternLight.position.set(
        -0.28 + Math.sin(t * 5.1) * 0.02,
        1.18 + Math.cos(t * 6.4) * 0.02,
        0.08
      );
    }

    const flameScale = (0.92 + flicker * 0.5) * deathDim;
    this.lanternFlameMesh.scale.set(flameScale, flameScale * 1.25, flameScale);
    this.lanternFlameMat.color.setHex(this.levelUpGlowTimer > 0 ? 0xfff0b5 : 0xffe09a);

    // 2. Spectral Eye Slits & Curse Sigil Pulse
    if (this.state.isDead) {
      this.eyeLeftMat.color.setHex(0x1a262c);
      this.eyeRightMat.color.setHex(0x1a262c);
      this.sigilMat.opacity = 0.12;
    } else if (this.parryFlashTimer > 0 || this.state.isParryWindow) {
      this.eyeLeftMat.color.setHex(0xe2ffff);
      this.eyeRightMat.color.setHex(0xe2ffff);
      this.sigilMat.color.setHex(0xb8fbff);
      this.sigilMat.opacity = 0.95;
    } else if (this.levelUpGlowTimer > 0) {
      this.eyeLeftMat.color.setHex(0xffe79c);
      this.eyeRightMat.color.setHex(0xffe79c);
      this.sigilMat.color.setHex(0xffd27a);
      this.sigilMat.opacity = 0.95;
    } else {
      const pulse = 0.62 + Math.sin(t * 3.1) * 0.22;
      this.eyeLeftMat.color.setHex(0x8cf4ff);
      this.eyeRightMat.color.setHex(0x8cf4ff);
      this.sigilMat.color.setHex(0x74d8ff);
      this.sigilMat.opacity = pulse;
    }

    // 3. Direct Hit Crimson Flash on Armor
    if (this.hitFlashTimer > 0) {
      const flash = clamp(this.hitFlashTimer / 0.24, 0, 1);
      this.plateMat.color.setRGB(
        lerp(0.67, 1.0, flash),
        lerp(0.7, 0.28, flash),
        lerp(0.75, 0.28, flash)
      );
      this.trimMat.color.setRGB(
        lerp(0.56, 1.0, flash),
        lerp(0.45, 0.25, flash),
        lerp(0.33, 0.25, flash)
      );
    } else {
      this.plateMat.color.setHex(0xaab2be);
      this.trimMat.color.setHex(0x8f7454);
    }

    // 4. Parry Shield Ring VFX (both 3P & 1P)
    const parryAlpha =
      this.parryFlashTimer > 0
        ? clamp(this.parryFlashTimer / 0.42, 0, 1) * 0.95
        : this.state.isParryWindow
          ? 0.48
          : 0;
    const parryScale =
      this.parryFlashTimer > 0
        ? 1.0 + (1 - this.parryFlashTimer / 0.42) * 0.95
        : 1.0;

    if (parryAlpha > 0.01) {
      const colorHex = this.parryFlashTimer > 0 ? 0xfff0a6 : 0x9ef6ff;
      this.parryRingMesh.visible = true;
      this.parryRingMat.opacity = parryAlpha;
      this.parryRingMat.color.setHex(colorHex);
      this.parryRingMesh.scale.setScalar(parryScale);

      this.fpParryRingMesh.visible = true;
      this.fpParryRingMat.opacity = parryAlpha;
      this.fpParryRingMat.color.setHex(colorHex);
      this.fpParryRingMesh.scale.setScalar(parryScale);
    } else {
      this.parryRingMesh.visible = false;
      this.fpParryRingMesh.visible = false;
    }

    // 5. Weapon Buff Glow Aura (Ember Resin / Pale Frost Oil / Innate Element)
    const weaponBuff = this.state.buffs.find(
      (b) => b.type === 'weapon_ember' || b.type === 'weapon_frost'
    );
    const innateElement = this.getActiveWeapon().stats.element;

    if (weaponBuff) {
      const auraColor = weaponBuff.type === 'weapon_ember' ? 0xff7024 : 0x76dcff;
      const pulse = 0.36 + Math.sin(t * 11.5) * 0.14;
      const radialPulse = 1 + Math.sin(t * 14) * 0.14;

      this.weaponAuraMesh.visible = true;
      this.weaponAuraMat.color.setHex(auraColor);
      this.weaponAuraMat.opacity = pulse;
      this.weaponAuraMesh.rotation.y = t * 4.5;
      this.weaponAuraMesh.scale.x = radialPulse;
      this.weaponAuraMesh.scale.z = radialPulse;

      this.fpWeaponAuraMesh.visible = true;
      this.fpWeaponAuraMat.color.setHex(auraColor);
      this.fpWeaponAuraMat.opacity = pulse * 0.9;
      this.fpWeaponAuraMesh.rotation.y = t * 4.5;
      this.fpWeaponAuraMesh.scale.x = radialPulse;
      this.fpWeaponAuraMesh.scale.z = radialPulse;
    } else if (innateElement !== 'none') {
      const auraColor = ELEMENT_COLORS[innateElement];
      const subtlePulse = 0.12 + Math.sin(t * 4.5) * 0.05;

      this.weaponAuraMesh.visible = true;
      this.weaponAuraMat.color.setHex(auraColor);
      this.weaponAuraMat.opacity = subtlePulse;
      this.weaponAuraMesh.rotation.y = t * 1.8;

      this.fpWeaponAuraMesh.visible = true;
      this.fpWeaponAuraMat.color.setHex(auraColor);
      this.fpWeaponAuraMat.opacity = subtlePulse * 0.85;
      this.fpWeaponAuraMesh.rotation.y = t * 1.8;
    } else {
      this.weaponAuraMesh.visible = false;
      this.fpWeaponAuraMesh.visible = false;
    }

    // 6. 3D Slash Arc Sweep Ribbon Decay
    if (this.slashArcAlpha > 0.01) {
      this.slashArcAlpha = Math.max(0, this.slashArcAlpha - dt * 3.8);
      this.slashArcMat.opacity = this.slashArcAlpha;
      const sweepDir = this.attackProfile?.slashSweepSign ?? 1;
      this.slashArcMesh.rotation.z += sweepDir * dt * 8.5;
      this.slashArcMesh.visible = this.slashArcAlpha > 0.01 && !this.state.firstPerson;
    } else {
      this.slashArcMesh.visible = false;
    }
  }

  public dispose(): void {
    this.scene.remove(this.root);
    this.scene.remove(this.fpRig);
    disposeObjectTree(this.root);
    disposeObjectTree(this.fpRig);
  }
}
