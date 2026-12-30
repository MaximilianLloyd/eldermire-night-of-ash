import * as THREE from 'three';
import { applyPS1Material } from '../postprocess';
import { SeededRNG } from '../rng';
import type { TerrainSystem } from '../terrain';
import type { TextureLibrary } from '../textures';

export type RuinTrapState = 'idle' | 'triggered' | 'cooldown';

export interface RuinTrapCallbacks {
  onTrapArm?: (pos: THREE.Vector3) => void;
  onTrapExplode?: (pos: THREE.Vector3, damage: number, radius: number) => void;
}

interface RuneMine {
  position: THREE.Vector3;
  damage: number;
  blastRadius: number;
  state: RuinTrapState;
  stateTimer: number;
  eruptionTimer: number;
  phase: number;
  sigilMesh: THREE.Mesh;
  sigilMat: THREE.MeshBasicMaterial;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  telegraphGroup: THREE.Group;
  telegraphFill: THREE.Mesh;
  telegraphFillMat: THREE.MeshBasicMaterial;
  telegraphRimMat: THREE.MeshBasicMaterial;
  burstGroup: THREE.Group;
  outerPillar: THREE.Mesh;
  outerPillarMat: THREE.MeshBasicMaterial;
  innerLance: THREE.Mesh;
  innerLanceMat: THREE.MeshBasicMaterial;
  shockwaveRing: THREE.Mesh;
  shockwaveMat: THREE.MeshBasicMaterial;
}

interface RuneSpark {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  lifetime: number;
  baseScale: number;
}

const TRIGGER_RADIUS_SQ = 2.1 * 2.1;
const TELEGRAPH_SEC = 0.68;
const COOLDOWN_SEC = 12.0;
const ERUPTION_VFX_SEC = 0.56;
const BLAST_RADIUS = 3.15;
const MAX_SPARKS = 64;
const UP = new THREE.Vector3(0, 1, 0);

// 18 Ancient Cursed Rune Mines [x, z, damage] across Ruins, Barrows, Briar Hollow & Citadel Bridge
const TRAP_SPECS: readonly (readonly [number, number, number])[] = [
  // Moss-Drowned Ruins corridors (5)
  [-139, -6, 26], [-148, -13, 26], [-157, -21, 28], [-164, -15, 28], [-169, -32, 28],
  // Moonlit Barrows crypt paths & terrace ridge (5)
  [126, 59, 30], [135, 53, 30], [144, 46, 32], [136, 89, 30], [154, 32, 32],
  // Briar Hollow narrows & World-Root approaches (4)
  [121, -76, 34], [122, -109, 34], [137, -132, 36], [156, -149, 36],
  // Obsidian Citadel Bridge approaches & span (4)
  [0, -124, 38], [-2.3, -147, 38], [2.3, -160, 40], [-1.8, -173, 40],
];

export class RuinTrapSystem {
  private readonly scene: THREE.Scene;
  private readonly terrain: TerrainSystem;
  private readonly root = new THREE.Group();
  private readonly sparkGroup = new THREE.Group();
  private readonly rng = new SeededRNG(66209);

  private readonly mines: RuneMine[] = [];
  private readonly sparks: RuneSpark[] = [];
  private readonly sharedGeoms: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];
  private readonly perTrapMats: THREE.Material[] = [];
  private readonly lightPool: THREE.PointLight[] = [];

  private readonly runeTex: THREE.CanvasTexture;
  private readonly sparkMat: THREE.MeshBasicMaterial;
  private readonly sparkGeom: THREE.OctahedronGeometry;
  private readonly tmpNormal = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();
  private readonly amberColor = new THREE.Color(0xff8c28);
  private disposed = false;

  constructor(scene: THREE.Scene, terrain: TerrainSystem, textures?: TextureLibrary) {
    this.scene = scene;
    this.terrain = terrain;
    this.root.name = 'ruin_traps_root';
    this.sparkGroup.name = 'ruin_traps_sparks';
    this.scene.add(this.root, this.sparkGroup);

    this.runeTex = this.createRuneSigilTexture();

    const mkGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.sharedGeoms.push(g);
      return g;
    };
    const mkAddMat = (color: number, opacity: number, map?: THREE.Texture) => {
      const m = new THREE.MeshBasicMaterial({
        color,
        map: map ?? null,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.perTrapMats.push(m);
      return m;
    };

    const stoneBaseMat = new THREE.MeshStandardMaterial({
      color: 0x2d2429,
      map: textures?.obsidianRune ?? textures?.mossStone ?? null,
      roughness: 0.92,
      metalness: 0.12,
      flatShading: true,
    });
    applyPS1Material(stoneBaseMat, 0.7);
    this.sharedMats.push(stoneBaseMat);

    this.sparkMat = new THREE.MeshBasicMaterial({
      color: 0xff9238,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sharedMats.push(this.sparkMat);

    const plinthGeom = mkGeo(new THREE.CylinderGeometry(1.06, 1.22, 0.14, 8));
    const sigilGeom = mkGeo(new THREE.CircleGeometry(1.02, 12)).rotateX(-Math.PI * 0.5);
    const coreGeom = mkGeo(new THREE.OctahedronGeometry(0.16, 0));
    const rimGeom = mkGeo(new THREE.RingGeometry(0.92, 1.0, 24)).rotateX(-Math.PI * 0.5);
    const fillGeom = mkGeo(new THREE.CircleGeometry(1.0, 20)).rotateX(-Math.PI * 0.5);
    const outerPillarGeom = mkGeo(new THREE.CylinderGeometry(0.68, 1.48, 5.8, 8, 1, true)).translate(0, 2.9, 0);
    const innerLanceGeom = mkGeo(new THREE.CylinderGeometry(0.24, 0.62, 6.5, 6, 1, true)).translate(0, 3.25, 0);
    const shockGeom = mkGeo(new THREE.RingGeometry(0.76, 1.0, 20)).rotateX(-Math.PI * 0.5);
    this.sparkGeom = mkGeo(new THREE.OctahedronGeometry(0.14, 0));

    for (let i = 0; i < 2; i++) {
      const light = new THREE.PointLight(0xff3818, 0, 14, 1.8);
      light.visible = false;
      this.root.add(light);
      this.lightPool.push(light);
    }

    for (let i = 0; i < TRAP_SPECS.length; i++) {
      const [x, z, damage] = TRAP_SPECS[i]!;
      const y = this.terrain.getHeight(x, z);
      this.terrain.getNormal(x, z, this.tmpNormal);

      const mineGroup = new THREE.Group();
      mineGroup.position.set(x, y + 0.04, z);

      const aligned = new THREE.Group();
      aligned.quaternion.setFromUnitVectors(UP, this.tmpNormal);
      mineGroup.add(aligned);

      const plinth = new THREE.Mesh(plinthGeom, stoneBaseMat);
      plinth.position.y = 0.02;
      plinth.rotation.y = this.rng.range(0, Math.PI * 2);
      aligned.add(plinth);

      const sigilMat = mkAddMat(0xd84422, 0.72, this.runeTex);
      const sigilMesh = new THREE.Mesh(sigilGeom, sigilMat);
      sigilMesh.position.y = 0.11;
      aligned.add(sigilMesh);

      const coreMat = mkAddMat(0xff7832, 0.78);
      const coreMesh = new THREE.Mesh(coreGeom, coreMat);
      coreMesh.position.y = 0.18;
      aligned.add(coreMesh);

      const telegraphGroup = new THREE.Group();
      telegraphGroup.position.y = 0.14;
      telegraphGroup.visible = false;
      aligned.add(telegraphGroup);

      const telegraphRimMat = mkAddMat(0xff2222, 0.92);
      const rim = new THREE.Mesh(rimGeom, telegraphRimMat);
      rim.scale.setScalar(BLAST_RADIUS);
      telegraphGroup.add(rim);

      const telegraphFillMat = mkAddMat(0xff3018, 0.34);
      const telegraphFill = new THREE.Mesh(fillGeom, telegraphFillMat);
      telegraphFill.position.y = -0.01;
      telegraphGroup.add(telegraphFill);

      const burstGroup = new THREE.Group();
      burstGroup.visible = false;
      mineGroup.add(burstGroup);

      const outerPillarMat = mkAddMat(0xff3b14, 0.85);
      const outerPillar = new THREE.Mesh(outerPillarGeom, outerPillarMat);
      const innerLanceMat = mkAddMat(0xffe07a, 0.95);
      const innerLance = new THREE.Mesh(innerLanceGeom, innerLanceMat);
      const shockwaveMat = mkAddMat(0xff6b24, 0.9);
      const shockwaveRing = new THREE.Mesh(shockGeom, shockwaveMat);
      shockwaveRing.position.y = 0.22;
      burstGroup.add(outerPillar, innerLance, shockwaveRing);

      this.root.add(mineGroup);
      this.mines.push({
        position: new THREE.Vector3(x, y, z),
        damage,
        blastRadius: BLAST_RADIUS,
        state: 'idle',
        stateTimer: 0,
        eruptionTimer: 0,
        phase: this.rng.range(0, Math.PI * 2),
        sigilMesh,
        sigilMat,
        coreMesh,
        coreMat,
        telegraphGroup,
        telegraphFill,
        telegraphFillMat,
        telegraphRimMat,
        burstGroup,
        outerPillar,
        outerPillarMat,
        innerLance,
        innerLanceMat,
        shockwaveRing,
        shockwaveMat,
      });
    }
  }

  private createRuneSigilTexture(): THREE.CanvasTexture {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const c = size * 0.5;
      ctx.clearRect(0, 0, size, size);
      const grad = ctx.createRadialGradient(c, c, 2, c, c, 30);
      grad.addColorStop(0, 'rgba(255,220,140,0.95)');
      grad.addColorStop(0.45, 'rgba(255,105,40,0.45)');
      grad.addColorStop(0.85, 'rgba(210,35,25,0.22)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      ctx.strokeStyle = '#ffdfb0';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(c, c, 27, 0, Math.PI * 2);
      ctx.stroke();

      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(c, c, 21, 0, Math.PI * 2);
      ctx.stroke();

      for (let t = 0; t < 2; t++) {
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          const a = (k * Math.PI * 2) / 3 + t * Math.PI - Math.PI * 0.5;
          const px = c + Math.cos(a) * 20;
          const py = c + Math.sin(a) * 20;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
      ctx.lineWidth = 2;
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(c + Math.cos(a) * 22, c + Math.sin(a) * 22);
        ctx.lineTo(c + Math.cos(a) * 29, c + Math.sin(a) * 29);
        ctx.stroke();
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    return tex;
  }

  private spawnEruptionSparks(origin: THREE.Vector3): void {
    const count = 9;
    for (let i = 0; i < count; i++) {
      if (this.sparks.length >= MAX_SPARKS) {
        const oldest = this.sparks.shift();
        if (oldest) this.sparkGroup.remove(oldest.mesh);
      }
      const mesh = new THREE.Mesh(this.sparkGeom, this.sparkMat);
      const a = (i / count) * Math.PI * 2 + this.rng.range(-0.25, 0.25);
      const baseScale = this.rng.range(0.7, 1.45);
      mesh.scale.setScalar(baseScale);
      mesh.position.set(
        origin.x + Math.cos(a) * this.rng.range(0.2, 0.75),
        origin.y + this.rng.range(0.2, 0.6),
        origin.z + Math.sin(a) * this.rng.range(0.2, 0.75)
      );
      this.sparkGroup.add(mesh);

      const radial = this.rng.range(2.2, 5.2);
      this.sparks.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(a) * radial, this.rng.range(6.8, 12.2), Math.sin(a) * radial),
        age: 0,
        lifetime: this.rng.range(0.58, 0.92),
        baseScale,
      });
    }
  }

  public update(
    dt: number,
    timeSec: number,
    playerPos: THREE.Vector3,
    callbacks: RuinTrapCallbacks = {}
  ): void {
    if (this.disposed || dt <= 0) return;
    const step = Math.min(dt, 0.05);

    let lightSlot = 0;
    for (const light of this.lightPool) {
      light.visible = false;
      light.intensity = 0;
    }

    for (let i = 0; i < this.mines.length; i++) {
      const m = this.mines[i]!;
      const dx = playerPos.x - m.position.x;
      const dz = playerPos.z - m.position.z;
      const distSq = dx * dx + dz * dz;

      if (m.state === 'idle') {
        const pulse = 0.5 + 0.5 * Math.sin(timeSec * 2.5 + m.phase);
        m.sigilMesh.rotation.y += step * 0.32;
        m.sigilMat.opacity = 0.44 + pulse * 0.36;
        this.tmpColor.setHex(0xb8261a).lerp(this.amberColor, pulse * 0.65);
        m.sigilMat.color.copy(this.tmpColor);

        m.coreMesh.position.y = 0.17 + pulse * 0.08;
        m.coreMesh.rotation.y += step * 1.4;
        m.coreMat.color.copy(this.tmpColor);
        m.coreMat.opacity = 0.52 + pulse * 0.34;
        m.telegraphGroup.visible = false;

        if (distSq <= TRIGGER_RADIUS_SQ && Math.abs(playerPos.y - m.position.y) <= 2.4) {
          m.state = 'triggered';
          m.stateTimer = 0;
          m.telegraphGroup.visible = true;
          callbacks.onTrapArm?.(m.position.clone());
        }
      } else if (m.state === 'triggered') {
        m.stateTimer += step;
        const p = Math.min(1, m.stateTimer / TELEGRAPH_SEC);
        const flash = 0.5 + 0.5 * Math.sin(m.stateTimer * 38);

        m.sigilMesh.rotation.y += step * (3.2 + p * 5.0);
        m.sigilMat.color.setHex(flash > 0.45 ? 0xff2020 : 0xffaa38);
        m.sigilMat.opacity = 0.88 + flash * 0.12;

        m.coreMesh.position.y = 0.24 + p * 0.62;
        m.coreMesh.rotation.y += step * 10;
        m.coreMesh.rotation.x += step * 7;
        m.coreMat.color.setHex(flash > 0.45 ? 0xff3020 : 0xffe484);
        m.coreMat.opacity = 1.0;

        m.telegraphGroup.visible = true;
        m.telegraphFill.scale.setScalar(0.35 + p * (m.blastRadius - 0.35));
        m.telegraphFillMat.opacity = 0.18 + p * 0.38;
        m.telegraphRimMat.color.setHex(flash > 0.4 ? 0xff2222 : 0xff8028);
        m.telegraphRimMat.opacity = 0.72 + flash * 0.28;

        if (lightSlot < this.lightPool.length) {
          const light = this.lightPool[lightSlot++]!;
          light.visible = true;
          light.position.set(m.position.x, m.position.y + 0.85, m.position.z);
          light.color.setHex(0xff2418);
          light.intensity = 6 + p * 10 + flash * 4;
        }

        if (m.stateTimer >= TELEGRAPH_SEC) {
          m.state = 'cooldown';
          m.stateTimer = 0;
          m.eruptionTimer = ERUPTION_VFX_SEC;
          m.telegraphGroup.visible = false;
          m.burstGroup.visible = true;
          this.spawnEruptionSparks(m.position);
          callbacks.onTrapExplode?.(m.position.clone(), m.damage, m.blastRadius);
        }
      } else {
        m.stateTimer += step;
        const rekindle = m.stateTimer > COOLDOWN_SEC - 2 ? (m.stateTimer - (COOLDOWN_SEC - 2)) * 0.5 : 0;
        m.sigilMesh.rotation.y += step * (0.08 + rekindle * 0.24);
        m.sigilMat.color.setHex(0x4a1e18);
        m.sigilMat.opacity = 0.14 + rekindle * 0.32;
        m.coreMesh.position.y = 0.13 + rekindle * 0.04;
        m.coreMat.color.setHex(0x6e2618);
        m.coreMat.opacity = 0.16 + rekindle * 0.34;
        if (m.stateTimer >= COOLDOWN_SEC) {
          m.state = 'idle';
          m.stateTimer = 0;
        }
      }

      if (m.eruptionTimer > 0) {
        m.eruptionTimer = Math.max(0, m.eruptionTimer - step);
        const t = 1 - m.eruptionTimer / ERUPTION_VFX_SEC;
        const fade = Math.max(0, 1 - t * t);
        const rScale = 0.65 + t * 1.15;
        const hScale = 0.45 + Math.sin(Math.min(1, t * 1.7) * Math.PI * 0.5) * 0.95;

        m.burstGroup.visible = m.eruptionTimer > 0;
        m.outerPillar.scale.set(rScale, hScale, rScale);
        m.outerPillar.rotation.y += step * 8.5;
        m.outerPillarMat.opacity = fade * 0.85;

        const lanceR = Math.max(0.15, 1.1 - t * 0.85);
        m.innerLance.scale.set(lanceR, hScale * 1.08, lanceR);
        m.innerLance.rotation.y -= step * 11;
        m.innerLanceMat.opacity = fade * 0.95;

        m.shockwaveRing.scale.setScalar(0.6 + t * m.blastRadius * 1.25);
        m.shockwaveMat.opacity = fade * 0.92;

        if (lightSlot < this.lightPool.length) {
          const light = this.lightPool[lightSlot++]!;
          light.visible = true;
          light.position.set(m.position.x, m.position.y + 2.2, m.position.z);
          light.color.setHex(0xff6b20);
          light.intensity = 24 * fade;
        }
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i]!;
      s.age += step;
      if (s.age >= s.lifetime) {
        this.sparkGroup.remove(s.mesh);
        this.sparks.splice(i, 1);
        continue;
      }
      s.vel.y -= 17.5 * step;
      s.mesh.position.addScaledVector(s.vel, step);
      s.mesh.rotation.x += step * 9;
      s.mesh.rotation.y += step * 11;
      s.mesh.scale.setScalar(s.baseScale * (1 - s.age / s.lifetime));
    }
  }

  public getTrapCount(): number {
    return this.mines.length;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.scene.remove(this.root, this.sparkGroup);
    this.root.clear();
    this.sparkGroup.clear();
    for (const g of this.sharedGeoms) g.dispose();
    for (const m of this.sharedMats) m.dispose();
    for (const m of this.perTrapMats) m.dispose();
    this.runeTex.dispose();
    this.mines.length = 0;
    this.sparks.length = 0;
    this.lightPool.length = 0;
    this.sharedGeoms.length = 0;
    this.sharedMats.length = 0;
    this.perTrapMats.length = 0;
  }
}
