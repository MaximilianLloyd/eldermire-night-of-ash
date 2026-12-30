import * as THREE from 'three';
import { applyPS1Material } from '../postprocess';
import { createWeatherSpriteTexture, randRange } from './weatherTypes';

const MAX_SEGMENTS = 72;
const VERTS_PER_SEG = 12; // 2 crossed quads (4 tris) per segment for 360-deg visibility
const MAX_RIBBON_VERTS = MAX_SEGMENTS * VERTS_PER_SEG;
const MAX_LINE_VERTS = MAX_SEGMENTS * 2;
const BOLT_SLOTS = 2;
const MAX_THUNDER_QUEUE = 8;

const STORM_CORE = new THREE.Color(0xf2f8ff);
const STORM_EDGE = new THREE.Color(0x7fb4ff);
const ECLIPSE_CORE = new THREE.Color(0xffd2e2);
const ECLIPSE_EDGE = new THREE.Color(0xb82868);

interface BoltSlot {
  ribbonMesh: THREE.Mesh;
  ribbonGeo: THREE.BufferGeometry;
  ribbonMat: THREE.MeshBasicMaterial;
  ribbonPos: Float32Array;
  ribbonCol: Float32Array;
  lineMesh: THREE.LineSegments;
  lineGeo: THREE.BufferGeometry;
  lineMat: THREE.LineBasicMaterial;
  linePos: Float32Array;
  lineCol: Float32Array;
  cloudMesh: THREE.Mesh;
  cloudMat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  duration: number;
  heavy: boolean;
  eclipse: boolean;
  peak: number;
  restrikes: number;
  dirX: number;
  dirZ: number;
}

interface PendingThunder {
  active: boolean;
  delay: number;
  heavy: boolean;
  pos: THREE.Vector3;
}

/**
 * Low-poly 3D forked horizon lightning bolts, cloud-deck sheet flashes, silhouette-carving
 * directional flash light, and 1.2-2.2s delayed 3D geospaced thunder callback queue.
 */
export class LightningVfx {
  private readonly scene: THREE.Scene;
  private readonly root: THREE.Group;
  private readonly slots: BoltSlot[] = [];
  private readonly thunderQueue: PendingThunder[] = [];

  private readonly flashDirLight: THREE.DirectionalLight;
  private readonly flashHemiLight: THREE.HemisphereLight;
  private readonly cloudGeo: THREE.PlaneGeometry;
  private readonly cloudTex: THREE.CanvasTexture;

  private nextStrikeTimer = 6.0;
  private nextEclipseTimer = 14.0;
  private flashIntensity = 0;
  private readonly flashColor = new THREE.Color(0xdcecff);
  private slotCursor = 0;
  private disposed = false;

  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpSideA = new THREE.Vector3();
  private readonly tmpSideB = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpAlt = new THREE.Vector3(1, 0, 0);
  private readonly tmpColA = new THREE.Color();
  private readonly tmpColB = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'weather-lightning-root';
    this.scene.add(this.root);

    // Pre-attached lights avoid shader recompilation during storm flashes
    this.flashDirLight = new THREE.DirectionalLight(0xdcecff, 0);
    this.flashDirLight.position.set(0, 82, -140);
    this.root.add(this.flashDirLight, this.flashDirLight.target);

    this.flashHemiLight = new THREE.HemisphereLight(0xc2ddff, 0x162238, 0);
    this.root.add(this.flashHemiLight);

    this.cloudGeo = new THREE.PlaneGeometry(1, 1);
    this.cloudTex = createWeatherSpriteTexture('ember');

    for (let i = 0; i < BOLT_SLOTS; i++) {
      const ribbonPos = new Float32Array(MAX_RIBBON_VERTS * 3);
      const ribbonCol = new Float32Array(MAX_RIBBON_VERTS * 3);
      const ribbonGeo = new THREE.BufferGeometry();
      ribbonGeo.setAttribute('position', new THREE.BufferAttribute(ribbonPos, 3));
      ribbonGeo.setAttribute('color', new THREE.BufferAttribute(ribbonCol, 3));
      ribbonGeo.setDrawRange(0, 0);

      const ribbonMat = applyPS1Material(
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          vertexColors: true,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          fog: false,
          depthWrite: false,
        }),
        0.35,
      );
      const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
      ribbonMesh.frustumCulled = false;
      ribbonMesh.visible = false;
      ribbonMesh.renderOrder = 8;

      const linePos = new Float32Array(MAX_LINE_VERTS * 3);
      const lineCol = new Float32Array(MAX_LINE_VERTS * 3);
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
      lineGeo.setAttribute('color', new THREE.BufferAttribute(lineCol, 3));
      lineGeo.setDrawRange(0, 0);

      const lineMat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        vertexColors: true,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        fog: false,
        depthWrite: false,
      });
      const lineMesh = new THREE.LineSegments(lineGeo, lineMat);
      lineMesh.frustumCulled = false;
      lineMesh.visible = false;
      lineMesh.renderOrder = 9;

      const cloudMat = new THREE.MeshBasicMaterial({
        map: this.cloudTex,
        color: 0xd8ecff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        depthWrite: false,
      });
      const cloudMesh = new THREE.Mesh(this.cloudGeo, cloudMat);
      cloudMesh.frustumCulled = false;
      cloudMesh.visible = false;
      cloudMesh.renderOrder = 7;

      this.root.add(ribbonMesh, lineMesh, cloudMesh);
      this.slots.push({
        ribbonMesh, ribbonGeo, ribbonMat, ribbonPos, ribbonCol,
        lineMesh, lineGeo, lineMat, linePos, lineCol,
        cloudMesh, cloudMat,
        active: false, age: 0, duration: 0.35, heavy: false, eclipse: false,
        peak: 1, restrikes: 2, dirX: 0, dirZ: -1,
      });
    }

    for (let i = 0; i < MAX_THUNDER_QUEUE; i++) {
      this.thunderQueue.push({ active: false, delay: 0, heavy: false, pos: new THREE.Vector3() });
    }
  }

  public getFlashIntensity(): number {
    return this.flashIntensity;
  }

  public getFlashColor(): THREE.Color {
    return this.flashColor;
  }

  public triggerStrike(playerPos: THREE.Vector3, forceHeavy?: boolean, eclipse = false): void {
    if (this.disposed) return;

    const slot = this.slots[this.slotCursor % BOLT_SLOTS]!;
    this.slotCursor = (this.slotCursor + 1) % BOLT_SLOTS;

    const heavy = forceHeavy ?? Math.random() < 0.42;
    const azimuth = Math.random() * Math.PI * 2;
    const dirX = Math.cos(azimuth);
    const dirZ = Math.sin(azimuth);

    const dist = heavy ? randRange(78, 122) : randRange(125, 178);
    const sx = playerPos.x + dirX * dist;
    const sz = playerPos.z + dirZ * dist;
    const cloudY = playerPos.y + randRange(92, 124);
    const groundY = playerPos.y + randRange(-4, 12);

    this.buildBoltGeometry(slot, sx, cloudY, sz, groundY, heavy, eclipse);

    slot.active = true;
    slot.age = 0;
    slot.duration = heavy ? randRange(0.36, 0.52) : randRange(0.26, 0.4);
    slot.heavy = heavy;
    slot.eclipse = eclipse;
    slot.peak = heavy ? randRange(0.95, 1.18) : randRange(0.55, 0.82);
    slot.restrikes = heavy && Math.random() < 0.65 ? 3 : 2;
    slot.dirX = dirX;
    slot.dirZ = dirZ;
    slot.ribbonMesh.visible = true;
    slot.lineMesh.visible = true;

    const glow = heavy ? randRange(95, 130) : randRange(65, 95);
    slot.cloudMesh.position.set(sx, cloudY - 4, sz);
    slot.cloudMesh.lookAt(playerPos.x, playerPos.y + 8, playerPos.z);
    slot.cloudMesh.scale.set(glow * 1.45, glow * 0.72, 1);
    slot.cloudMat.color.setHex(eclipse ? 0xe0487a : 0xd8eeff);
    slot.cloudMesh.visible = true;

    // 3D geospaced thunder delayed 1.2-2.2s along the exact strike azimuth
    const delay = heavy ? randRange(1.2, 1.55) : randRange(1.55, 2.2);
    const audioDist = heavy ? randRange(24, 38) : randRange(40, 56);
    this.scheduleThunder(
      playerPos.x + dirX * audioDist,
      playerPos.y + 18,
      playerPos.z + dirZ * audioDist,
      delay,
      heavy,
    );
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    stormWeight: number,
    eclipseWeight: number,
    onThunder?: (worldPos: THREE.Vector3, heavy: boolean) => void,
  ): void {
    if (this.disposed) return;

    if (stormWeight > 0.32) {
      this.nextStrikeTimer -= dt * (0.55 + stormWeight * 0.75);
      if (this.nextStrikeTimer <= 0) {
        this.triggerStrike(playerPos, undefined, false);
        this.nextStrikeTimer =
          stormWeight > 0.78 && Math.random() < 0.22
            ? randRange(0.45, 1.1)
            : randRange(5.5, 14.5);
      }
    } else {
      this.nextStrikeTimer = Math.min(this.nextStrikeTimer, randRange(2.4, 5.2));
    }

    if (eclipseWeight > 0.65 && stormWeight < 0.25) {
      this.nextEclipseTimer -= dt * eclipseWeight;
      if (this.nextEclipseTimer <= 0) {
        this.triggerStrike(playerPos, false, true);
        this.nextEclipseTimer = randRange(16, 28);
      }
    } else {
      this.nextEclipseTimer = Math.max(this.nextEclipseTimer, 9.0);
    }

    let maxFlash = 0;
    let leadSlot: BoltSlot | null = null;

    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]!;
      if (!s.active) continue;
      s.age += dt;
      const t = s.age / s.duration;
      if (t >= 1) {
        s.active = false;
        s.ribbonMesh.visible = s.lineMesh.visible = s.cloudMesh.visible = false;
        s.ribbonMat.opacity = s.lineMat.opacity = s.cloudMat.opacity = 0;
        continue;
      }

      const env = this.sampleEnvelope(t, s.restrikes);
      const flashVal = env * s.peak;
      s.ribbonMat.opacity = Math.min(1, env * 1.15);
      s.lineMat.opacity = Math.min(1, env * 0.95);
      s.cloudMat.opacity = Math.min(0.88, env * (s.heavy ? 0.85 : 0.6));
      s.cloudMesh.lookAt(playerPos.x, playerPos.y + 8, playerPos.z);

      if (flashVal > maxFlash) {
        maxFlash = flashVal;
        leadSlot = s;
      }
    }

    this.flashIntensity = Math.min(1, maxFlash);

    if (leadSlot && maxFlash > 0.01) {
      const crimson = leadSlot.eclipse;
      this.flashColor.setHex(crimson ? 0xff7098 : 0xdceeff);
      this.flashDirLight.color.setHex(crimson ? 0xff6e94 : 0xdcf0ff);
      this.flashDirLight.intensity = maxFlash * (leadSlot.heavy ? 6.2 : 3.6);
      this.flashDirLight.position.set(
        playerPos.x + leadSlot.dirX * 145,
        playerPos.y + 76,
        playerPos.z + leadSlot.dirZ * 145,
      );
      this.flashDirLight.target.position.copy(playerPos);
      this.flashDirLight.target.updateMatrixWorld();

      this.flashHemiLight.color.setHex(crimson ? 0xd94878 : 0xc4e0ff);
      this.flashHemiLight.groundColor.setHex(crimson ? 0x240914 : 0x101c2e);
      this.flashHemiLight.intensity = maxFlash * (leadSlot.heavy ? 1.85 : 1.05);
    } else {
      this.flashDirLight.intensity = 0;
      this.flashHemiLight.intensity = 0;
    }

    for (let i = 0; i < this.thunderQueue.length; i++) {
      const q = this.thunderQueue[i]!;
      if (!q.active) continue;
      q.delay -= dt;
      if (q.delay <= 0) {
        q.active = false;
        onThunder?.(q.pos.clone(), q.heavy);
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]!;
      s.ribbonGeo.dispose();
      s.ribbonMat.dispose();
      s.lineGeo.dispose();
      s.lineMat.dispose();
      s.cloudMat.dispose();
    }
    this.cloudGeo.dispose();
    this.cloudTex.dispose();
    this.scene.remove(this.root);
  }

  private sampleEnvelope(t: number, restrikes: number): number {
    let v = Math.exp(-Math.pow((t - 0.05) / 0.075, 2));
    const p2 = 0.86 * Math.exp(-Math.pow((t - 0.34) / 0.09, 2));
    if (p2 > v) v = p2;
    if (restrikes >= 3) {
      const p3 = 0.58 * Math.exp(-Math.pow((t - 0.62) / 0.11, 2));
      if (p3 > v) v = p3;
    }
    return v * (t > 0.72 ? Math.max(0, 1 - (t - 0.72) / 0.28) : 1);
  }

  private scheduleThunder(x: number, y: number, z: number, delay: number, heavy: boolean): void {
    for (let i = 0; i < this.thunderQueue.length; i++) {
      const q = this.thunderQueue[i]!;
      if (!q.active) {
        q.active = true;
        q.delay = delay;
        q.heavy = heavy;
        q.pos.set(x, y, z);
        return;
      }
    }
  }

  private buildBoltGeometry(
    slot: BoltSlot,
    topX: number, topY: number, topZ: number, botY: number,
    heavy: boolean, eclipse: boolean,
  ): void {
    const core = eclipse ? ECLIPSE_CORE : STORM_CORE;
    const edge = eclipse ? ECLIPSE_EDGE : STORM_EDGE;
    let segCount = 0;

    const writeVert = (p: Float32Array, c: Float32Array, i: number, x: number, y: number, z: number, col: THREE.Color) => {
      p[i] = x; p[i + 1] = y; p[i + 2] = z;
      c[i] = col.r; c[i + 1] = col.g; c[i + 2] = col.b;
    };

    const addSeg = (
      ax: number, ay: number, az: number, bx: number, by: number, bz: number,
      wA: number, wB: number, bA: number, bB: number,
    ): void => {
      if (segCount >= MAX_SEGMENTS) return;
      this.tmpDir.set(bx - ax, by - ay, bz - az);
      if (this.tmpDir.lengthSq() < 1e-5) return;
      this.tmpDir.normalize();

      const ref = Math.abs(this.tmpDir.y) < 0.92 ? this.tmpUp : this.tmpAlt;
      this.tmpSideA.crossVectors(this.tmpDir, ref).normalize();
      this.tmpSideB.crossVectors(this.tmpDir, this.tmpSideA).normalize();
      this.tmpColA.copy(edge).lerp(core, bA);
      this.tmpColB.copy(edge).lerp(core, bB);

      const p = slot.ribbonPos, c = slot.ribbonCol;
      const base = segCount * VERTS_PER_SEG * 3;
      for (let k = 0; k < 2; k++) {
        const s = k === 0 ? this.tmpSideA : this.tmpSideB;
        const o = base + k * 18;
        const aLx = ax - s.x * wA, aLy = ay - s.y * wA, aLz = az - s.z * wA;
        const aRx = ax + s.x * wA, aRy = ay + s.y * wA, aRz = az + s.z * wA;
        const bLx = bx - s.x * wB, bLy = by - s.y * wB, bLz = bz - s.z * wB;
        const bRx = bx + s.x * wB, bRy = by + s.y * wB, bRz = bz + s.z * wB;
        writeVert(p, c, o, aLx, aLy, aLz, this.tmpColA);
        writeVert(p, c, o + 3, aRx, aRy, aRz, this.tmpColA);
        writeVert(p, c, o + 6, bRx, bRy, bRz, this.tmpColB);
        writeVert(p, c, o + 9, aLx, aLy, aLz, this.tmpColA);
        writeVert(p, c, o + 12, bRx, bRy, bRz, this.tmpColB);
        writeVert(p, c, o + 15, bLx, bLy, bLz, this.tmpColB);
      }

      const lo = segCount * 6;
      writeVert(slot.linePos, slot.lineCol, lo, ax, ay, az, core);
      writeVert(slot.linePos, slot.lineCol, lo + 3, bx, by, bz, this.tmpColB);
      segCount++;
    };

    const steps = heavy ? 14 : 11;
    const drop = Math.max(40, topY - botY);
    const driftX = randRange(-18, 18), driftZ = randRange(-18, 18);
    let cx = topX, cy = topY, cz = topZ;
    const jx: number[] = [], jy: number[] = [], jz: number[] = [];

    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const jit = (1 - Math.abs(u - 0.5)) * (heavy ? 11.5 : 8.5);
      const nx = topX + driftX * u + randRange(-jit, jit);
      const ny = topY - drop * u + randRange(-1.8, 1.8);
      const nz = topZ + driftZ * u + randRange(-jit, jit);
      const bw = heavy ? 1.45 : 1.05;
      addSeg(
        cx, cy, cz, nx, ny, nz,
        bw * (1 - (i - 1) / (steps * 1.45)), bw * (1 - i / (steps * 1.45)),
        1 - (i - 1) / (steps * 2.2), 1 - i / (steps * 2.2),
      );
      jx.push(nx); jy.push(ny); jz.push(nz);
      cx = nx; cy = ny; cz = nz;
    }

    const branches = heavy ? 5 : 3;
    for (let b = 0; b < branches; b++) {
      const idx = Math.min(jx.length - 2, Math.max(0, Math.floor(randRange(1, jx.length * 0.72))));
      let bx = jx[idx]!, by = jy[idx]!, bz = jz[idx]!;
      const ang = Math.random() * Math.PI * 2;
      const spread = randRange(7.5, 16.5);
      const vx = Math.cos(ang) * spread, vz = Math.sin(ang) * spread;
      const bSteps = heavy ? 5 : 4;

      for (let s = 1; s <= bSteps; s++) {
        const nx = bx + vx * 0.42 + randRange(-4.2, 4.2);
        const ny = by - randRange(5.5, 11.5);
        const nz = bz + vz * 0.42 + randRange(-4.2, 4.2);
        const bw = heavy ? 0.68 : 0.48;
        const wB = bw * (1 - s / (bSteps + 0.5));
        addSeg(
          bx, by, bz, nx, ny, nz,
          bw * (1 - (s - 1) / (bSteps + 0.5)), wB,
          0.75 * (1 - (s - 1) / (bSteps + 1)), 0.75 * (1 - s / (bSteps + 1)),
        );
        if (s === 2 && Math.random() < 0.65) {
          addSeg(
            nx, ny, nz,
            nx + randRange(-7.5, 7.5), ny - randRange(5.0, 9.5), nz + randRange(-7.5, 7.5),
            wB * 0.7, 0.08, 0.45, 0.12,
          );
        }
        bx = nx; by = ny; bz = nz;
      }
    }

    slot.ribbonGeo.setDrawRange(0, segCount * VERTS_PER_SEG);
    (slot.ribbonGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (slot.ribbonGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    slot.lineGeo.setDrawRange(0, segCount * 2);
    (slot.lineGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (slot.lineGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }
}
