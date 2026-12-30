import * as THREE from 'three';
import { SeededRNG, clamp, lerp } from '../rng';

interface Meteor {
  g: THREE.Group; tr: THREE.Mesh; hd: THREE.Mesh; tm: THREE.MeshBasicMaterial; hm: THREE.MeshBasicMaterial;
  on: boolean; age: number; dur: number; len: number; gr: number; st: THREE.Vector3; v: THREE.Vector3; col: THREE.Color;
}
interface Moth { r: number; y: number; a: number; as: number; bp: number; ba: number; fs: number; fp: number; sc: number; }
interface Ember { a: number; r: number; y: number; ry: number; sw: number; ph: number; w: number; }

const METEORS = 6, MOTHS = 22, EMBERS = 72;
const { sin, cos, PI } = Math;

function mkTex(sz: number, fn: (c: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = cv.height = sz;
  const ctx = cv.getContext('2d'); if (!ctx) return null;
  fn(ctx, sz);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function radTex(sz: number, r0: number, stops: Array<[number, string]>, rays = false): THREE.CanvasTexture | null {
  return mkTex(sz, (ctx, s) => {
    const h = s * 0.5, g = ctx.createRadialGradient(h, h, r0 * s, h, h, h);
    for (const [o, c] of stops) g.addColorStop(o, c);
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    if (!rays) return;
    ctx.translate(h, h);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * PI * 2, ln = s * (0.34 + (i % 3) * 0.055), w = 0.045 + (i % 2) * 0.02;
      const rg = ctx.createLinearGradient(0, s * 0.17, 0, ln);
      rg.addColorStop(0, '#ffa5736b'); rg.addColorStop(0.5, '#d7243633'); rg.addColorStop(1, '#5a0a1800');
      ctx.fillStyle = rg; ctx.beginPath();
      ctx.moveTo(cos(a - w) * s * 0.17, sin(a - w) * s * 0.17);
      ctx.lineTo(cos(a) * ln, sin(a) * ln);
      ctx.lineTo(cos(a + w) * s * 0.17, sin(a + w) * s * 0.17);
      ctx.fill();
    }
  });
}

function wingGeo(s: -1 | 1): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    0, 0, 0.12, s * 0.42, 0.04, 0.24, s * 0.36, 0, -0.1,
    0, 0, 0.12, s * 0.36, 0, -0.1, s * 0.18, -0.02, -0.24,
    0, 0, 0.12, s * 0.18, -0.02, -0.24, 0, 0, -0.14,
  ]), 3));
  g.computeVertexNormals();
  return g;
}

/** Nocturnal sky drama: Blood Moon Eclipse Corona, Shooting Stars / Ash Meteors, Moths & Embers. */
export class NightSkyDrama {
  readonly skyRoot = new THREE.Group();
  readonly canopyRoot = new THREE.Group();

  private readonly rng = new SeededRNG(91823);
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];
  private readonly texs: THREE.Texture[] = [];
  private readonly corona: THREE.Mesh;
  private readonly cMat: THREE.MeshBasicMaterial;
  private readonly ring: THREE.Mesh;
  private readonly rMat: THREE.MeshBasicMaterial;
  private readonly shadow: THREE.Mesh;
  private readonly sMat: THREE.MeshBasicMaterial;
  private readonly meteors: Meteor[] = [];
  private readonly moths: Moth[] = [];
  private readonly lW: THREE.InstancedMesh;
  private readonly rW: THREE.InstancedMesh;
  private readonly dum = new THREE.Object3D();
  private readonly embers: Ember[] = [];
  private readonly ePts: THREE.Points;
  private readonly ePos = new Float32Array(EMBERS * 3);
  private readonly eCol = new Float32Array(EMBERS * 3);
  private readonly vP = new THREE.Vector3();
  private readonly vD = new THREE.Vector3();
  private readonly vA = new THREE.Vector3();
  private readonly C = [0xcce4ff, 0xff5b2a, 0xc996a8, 0xff2a38, 0xff9c5a, 0xffffff].map((h) => new THREE.Color(h));
  private smoothEI = 0;
  private nextM = 2.4;
  private disposed = false;

  constructor(private readonly scene: THREE.Scene) {
    this.skyRoot.name = 'night_sky_dome';
    this.canopyRoot.name = 'night_sky_canopy';

    const cTex = this.tx(radTex(256, 0.14, [[0, '#0000'], [0.28, '#af1a302e'], [0.38, '#ff7056c7'], [0.46, '#dc26387a'], [0.68, '#80102629'], [1, '#0000']], true));
    const rTex = this.tx(radTex(256, 0.25, [[0, '#0000'], [0.46, '#0000'], [0.56, '#ffd4a5f2'], [0.61, '#ff4436d9'], [0.74, '#aa122847'], [1, '#0000']]));
    const dTex = this.tx(radTex(64, 0.02, [[0, '#fff'], [0.4, '#ffe6c88c'], [1, '#0000']]));
    const sTex = this.tx(mkTex(128, (ctx, s) => {
      const grad = (x0: number, y0: number, x1: number, y1: number, st: Array<[number, string]>) => {
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        for (const [o, c] of st) g.addColorStop(o, c);
        ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
      };
      grad(0, s * 0.5, s, s * 0.5, [[0, '#0000'], [0.45, '#ffdcc361'], [0.88, '#fff8ecf2'], [1, '#0000']]);
      ctx.globalCompositeOperation = 'destination-in';
      grad(0, 0, 0, s, [[0, '#0000'], [0.42, '#000b'], [0.5, '#000'], [0.58, '#000b'], [1, '#0000']]);
    }));

    // 1. Blood Moon Halo / Eclipse Corona aligned to Moon (14, 112, -238)
    const moon = new THREE.Group();
    moon.position.set(14, 112, -238); moon.lookAt(0, 14, 0);
    this.skyRoot.add(moon);
    this.cMat = this.skyMat(0xd9687c, cTex, 0.2, true);
    this.corona = this.skyMesh(new THREE.PlaneGeometry(190, 190), this.cMat, -8, -1);
    this.sMat = this.skyMat(0x0b0308, null, 0, false);
    this.shadow = this.skyMesh(new THREE.CircleGeometry(28.5, 28), this.sMat, -6, 0.35);
    this.rMat = this.skyMat(0xff6254, rTex, 0.14, true);
    this.ring = this.skyMesh(new THREE.PlaneGeometry(98, 98), this.rMat, -5, 0.65);
    moon.add(this.corona, this.shadow, this.ring);

    // 2. Shooting Stars / Falling Ash Meteor Pool
    const tGeo = this.g(new THREE.PlaneGeometry(1, 1)); tGeo.translate(-0.5, 0, 0);
    const hGeo = this.g(new THREE.PlaneGeometry(2.8, 2.8));
    for (let i = 0; i < METEORS; i++) {
      const g = new THREE.Group(); g.visible = g.frustumCulled = false;
      const tm = this.skyMat(0xd8ecff, sTex, 0, true, true), hm = this.skyMat(0xffffff, dTex, 0, true, true);
      const tr = this.skyMesh(tGeo, tm, -4, 0, true), cr = this.skyMesh(tGeo, tm, -4, 0, true), hd = this.skyMesh(hGeo, hm, -4, 0, true);
      cr.rotation.x = PI * 0.5;
      tr.add(cr); g.add(tr, hd); this.skyRoot.add(g);
      this.meteors.push({ g, tr, hd, tm, hm, on: false, age: 0, dur: 1.4, len: 22, gr: 8, st: new THREE.Vector3(), v: new THREE.Vector3(), col: new THREE.Color(0xd8ecff) });
    }

    // 3. Canopy Moths & 4. Drifting Embers
    const mMat = this.m(new THREE.MeshBasicMaterial({ color: 0x0f131f, side: THREE.DoubleSide, transparent: true, opacity: 0.88 }));
    this.lW = new THREE.InstancedMesh(this.g(wingGeo(-1)), mMat, MOTHS);
    this.rW = new THREE.InstancedMesh(this.g(wingGeo(1)), mMat, MOTHS);
    this.lW.frustumCulled = this.rW.frustumCulled = false;
    this.canopyRoot.add(this.lW, this.rW);
    const rng = this.rng;
    for (let i = 0; i < MOTHS; i++) {
      this.moths.push({ r: rng.range(10, 38), y: rng.range(9.5, 25), a: rng.range(0, 6.28), as: (rng.chance(0.5) ? 1 : -1) * rng.range(0.14, 0.34), bp: rng.range(0, 6.28), ba: rng.range(0.7, 2.2), fs: rng.range(11, 18), fp: rng.range(0, 6.28), sc: rng.range(0.75, 1.45) });
    }

    const eGeo = this.g(new THREE.BufferGeometry());
    eGeo.setAttribute('position', new THREE.BufferAttribute(this.ePos, 3));
    eGeo.setAttribute('color', new THREE.BufferAttribute(this.eCol, 3));
    this.ePts = new THREE.Points(eGeo, this.m(new THREE.PointsMaterial({ size: 0.72, map: dTex, vertexColors: true, transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false })));
    this.ePts.frustumCulled = false;
    this.canopyRoot.add(this.ePts);
    for (let i = 0; i < EMBERS; i++) {
      this.embers.push({ a: rng.range(0, 6.28), r: rng.range(6, 44), y: rng.range(6, 29), ry: rng.range(0.55, 1.55), sw: (rng.chance(0.5) ? 1 : -1) * rng.range(0.08, 0.24), ph: rng.range(0, 6.28), w: rng.next() });
    }
    this.scene.add(this.skyRoot, this.canopyRoot);
  }

  private g<T extends THREE.BufferGeometry>(x: T): T { this.geos.push(x); return x; }
  private m<T extends THREE.Material>(x: T): T { this.mats.push(x); return x; }
  private tx<T extends THREE.Texture | null>(x: T): T { if (x) this.texs.push(x); return x; }

  private skyMat(color: number, map: THREE.Texture | null, opacity: number, add: boolean, dbl = false): THREE.MeshBasicMaterial {
    return this.m(new THREE.MeshBasicMaterial({ color, map, transparent: true, opacity, fog: false, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, side: dbl ? THREE.DoubleSide : THREE.FrontSide }));
  }

  private skyMesh(geo: THREE.BufferGeometry, mat: THREE.Material, order: number, z: number, shared = false): THREE.Mesh {
    const mesh = new THREE.Mesh(shared ? geo : this.g(geo), mat);
    mesh.position.z = z; mesh.frustumCulled = false; mesh.renderOrder = order;
    return mesh;
  }

  private spawnMeteor(ei: number): void {
    const s = this.meteors.find((m) => !m.on); if (!s) return;
    const rng = this.rng, az = rng.range(-PI, PI), r = rng.range(215, 250), d = rng.chance(0.5) ? 1 : -1, sp = rng.range(72, 118);
    s.st.set(cos(az) * r, rng.range(110, 185), sin(az) * r);
    s.v.set(-sin(az) * d * sp + rng.range(-12, 12), -rng.range(22, 46), cos(az) * d * sp + rng.range(-12, 12));
    s.on = true; s.age = 0; s.dur = rng.range(0.95, 1.9); s.len = rng.range(18, 34); s.gr = rng.range(6, 16);
    const ash = rng.chance(clamp(0.2 + ei * 0.78, 0, 1));
    s.col.copy(ash ? this.C[1]! : this.C[0]!);
    if (!ash) s.col.lerp(this.C[4]!, rng.range(0, 0.35));
    s.tm.color.copy(s.col); s.hm.color.copy(s.col).lerp(this.C[5]!, 0.55); s.g.visible = true;
  }

  update(dt: number, elapsed: number, playerPos: THREE.Vector3, sealsAwakened = 0, bloodMoonFactor = 0): void {
    if (this.disposed) return;
    const sdt = Math.min(Math.max(dt, 0), 0.1), sT = clamp(sealsAwakened / 3, 0, 1), bl = clamp(bloodMoonFactor, 0, 1);
    const { x: px, y: py, z: pz } = playerPos;
    this.skyRoot.position.set(px, 0, pz);

    // 1. Blood Moon Halo / Eclipse Corona
    this.smoothEI = lerp(this.smoothEI, clamp(sT * 0.68 + bl * 0.85, 0, 1), Math.min(1, sdt * 1.8));
    const ei = this.smoothEI, pu = 0.5 + 0.5 * sin(elapsed * (0.9 + ei * 1.4)), sh = clamp((ei - 0.18) / 0.82, 0, 1);
    this.corona.rotation.z = elapsed * (0.018 + ei * 0.032);
    this.corona.scale.setScalar(0.86 + ei * 0.38 + pu * 0.045 * (0.3 + ei));
    this.cMat.opacity = lerp(0.16, 0.78, ei) + pu * 0.08 * ei;
    this.cMat.color.copy(this.C[2]!).lerp(this.C[3]!, clamp(ei * 1.15, 0, 1));
    this.ring.rotation.z = -elapsed * (0.025 + ei * 0.04);
    this.ring.scale.setScalar(0.96 + ei * 0.16 + pu * 0.03 * ei);
    this.rMat.opacity = lerp(0.1, 0.92, ei) * (0.92 + 0.08 * pu);
    this.rMat.color.copy(this.C[4]!).lerp(this.C[3]!, clamp(bl * 0.7 + sT * 0.45, 0, 1));
    this.sMat.opacity = sh * 0.86;
    this.shadow.position.set(lerp(18, 0, sh), lerp(6, 0, sh), 0.35);

    // 2. Shooting Stars / Falling Ash Meteors
    this.nextM -= sdt;
    if (this.nextM <= 0) { this.spawnMeteor(ei); this.nextM = this.rng.range(lerp(4.2, 1.4, ei), lerp(9.2, 3.6, ei)); }
    for (const m of this.meteors) {
      if (!m.on) continue;
      m.age += sdt;
      if (m.age >= m.dur) { m.on = false; m.g.visible = false; continue; }
      const t = m.age, p = t / m.dur, a = p < 0.15 ? p / 0.15 : p > 0.65 ? (1 - p) / 0.35 : 1;
      this.vP.set(m.st.x + m.v.x * t, m.st.y + m.v.y * t - 0.5 * m.gr * t * t, m.st.z + m.v.z * t);
      this.vD.set(m.v.x, m.v.y - m.gr * t, m.v.z).normalize();
      m.g.position.copy(this.vP); m.g.lookAt(this.vA.copy(this.vP).add(this.vD)); m.g.rotateY(-PI * 0.5);
      m.tr.scale.set(m.len * (0.65 + 0.55 * a), 1.55 + ei * 0.65, 1);
      m.tm.opacity = a * (0.72 + ei * 0.24); m.hm.opacity = a * 0.95; m.hd.scale.setScalar(0.85 + a * 0.55);
    }

    // 3. Canopy Moth Silhouettes & 4. Drifting Embers
    for (let i = 0; i < MOTHS; i++) {
      const mo = this.moths[i]!; mo.a += mo.as * sdt;
      const r = mo.r + sin(elapsed * 0.55 + mo.bp) * 3.2, hd = Math.atan2(-sin(mo.a) * mo.as, cos(mo.a) * mo.as);
      const fl = sin(elapsed * mo.fs + mo.fp) * 0.78 * (0.55 + 0.45 * sin(elapsed * 1.6 + mo.fp)), pt = 0.12 * cos(elapsed + mo.bp);
      this.dum.position.set(px + cos(mo.a) * r, py + mo.y + sin(elapsed * 1.15 + mo.bp) * mo.ba, pz + sin(mo.a) * r);
      this.dum.scale.setScalar(mo.sc);
      this.dum.rotation.set(pt, hd, fl); this.dum.updateMatrix(); this.lW.setMatrixAt(i, this.dum.matrix);
      this.dum.rotation.set(pt, hd, -fl); this.dum.updateMatrix(); this.rW.setMatrixAt(i, this.dum.matrix);
    }
    this.lW.instanceMatrix.needsUpdate = this.rW.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < EMBERS; i++) {
      const e = this.embers[i]!; e.a += e.sw * sdt; e.y += e.ry * sdt; if (e.y > 29) e.y = 6;
      const rr = e.r + sin(elapsed * 0.8 + e.ph) * 1.9, k = i * 3;
      this.ePos[k] = px + cos(e.a) * rr; this.ePos[k + 1] = py + e.y; this.ePos[k + 2] = pz + sin(e.a) * rr;
      const tw = 0.62 + 0.38 * sin(elapsed * 3.1 + e.ph), hot = clamp(e.w * 0.55 + ei * 0.65, 0, 1);
      this.eCol[k] = lerp(0.68, 1, hot) * tw; this.eCol[k + 1] = lerp(0.72, 0.38, hot) * tw; this.eCol[k + 2] = lerp(0.84, 0.16, hot) * tw;
    }
    (this.ePts.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.ePts.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true; this.scene.remove(this.skyRoot, this.canopyRoot);
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    for (const t of this.texs) t.dispose();
    this.geos.length = this.mats.length = this.texs.length = 0;
  }
}
