import * as THREE from 'three';
import { applyPS1Material } from '../postprocess';

const TWO_PI = Math.PI * 2;
const MAX_MOTES = 180;

interface Mote {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vx: number;
  vy: number;
  vz: number;
  g: number;
  spin: number;
  s0: number;
  o0: number;
  age: number;
  maxAge: number;
}

interface ActiveFx {
  tick(dt: number): boolean;
  dispose(): void;
}

export interface CrescentWaveHandle {
  updatePose(pos: THREE.Vector3, alpha: number, widthScale: number, dt: number): void;
  destroy(): void;
}

// Gothic Cursed Knight silhouette parts: [useOcta, matIdx, sx, sy, sz, x, y, z, rx, rz]
const KNIGHT_PARTS: ReadonlyArray<readonly [number, number, number, number, number, number, number, number, number, number]> = [
  [0, 1, 0.2, 0.72, 0.22, -0.17, 0.38, 0.04, 0.14, 0],
  [0, 1, 0.2, 0.72, 0.22, 0.17, 0.38, -0.06, -0.14, 0],
  [0, 0, 0.56, 0.66, 0.34, 0, 1.06, 0, 0, 0],
  [1, 0, 0.24, 0.19, 0.24, -0.4, 1.32, 0, 0, 0],
  [1, 0, 0.24, 0.19, 0.24, 0.4, 1.32, 0, 0, 0],
  [0, 0, 0.28, 0.34, 0.3, 0, 1.58, -0.02, 0, 0],
  [0, 1, 0.62, 0.92, 0.08, 0, 0.9, 0.24, 0.24, 0],
  [0, 2, 0.09, 1.35, 0.04, 0.48, 1.08, -0.25, -0.45, -0.22],
];

function makeMat(color: number, opacity: number, add = true, dbl = true, jit = 0.85): THREE.MeshBasicMaterial {
  return applyPS1Material(
    new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, depthWrite: false,
      blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
      side: dbl ? THREE.DoubleSide : THREE.FrontSide,
    }),
    jit,
  );
}

function addMesh(
  parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material,
  sx = 1, sy = 1, sz = 1, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function buildStripGeo(pos: number[], segs: number): THREE.BufferGeometry {
  const idx: number[] = [];
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function buildCrescentGeo(segs = 14): THREE.BufferGeometry {
  const pos: number[] = [];
  const half = Math.PI * 0.44;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const a = -half + t * half * 2;
    const tap = Math.sin(t * Math.PI);
    const outR = 1.65;
    const inR = outR - (0.14 + 0.68 * tap);
    const s = Math.sin(a);
    const c = Math.cos(a);
    const ly = (tap - 0.5) * 0.08;
    pos.push(s * outR, ly, -c * outR + 1.15, s * inR, -ly * 0.6, -c * inR + 1.15);
  }
  return buildStripGeo(pos, segs);
}

function buildCrownGeo(segs = 18): THREE.BufferGeometry {
  const pos: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * TWO_PI;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const fl = i % 2 === 0 ? 1.16 : 0.96;
    pos.push(c, 0, s, c * fl, i % 2 === 0 ? 1.32 : 0.52, s * fl);
  }
  return buildStripGeo(pos, segs);
}

function buildBoltGeo(height: number, seed: number): THREE.BufferGeometry {
  const steps = 12;
  const pos: number[] = [];
  let s = seed;
  const rnd = (): number => (((s = (s * 1664525 + 1013904223) >>> 0) & 0xffff) / 0xffff) - 0.5;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const sp = Math.sin(t * Math.PI) * 1.15;
    const cx = rnd() * sp;
    const cz = rnd() * sp;
    const hw = 0.08 + (1 - t) * 0.12;
    pos.push(cx - hw, height * (1 - t), cz, cx + hw, height * (1 - t), cz);
  }
  return buildStripGeo(pos, steps);
}

export class SpellVfxManager {
  private readonly scene: THREE.Scene;
  private readonly geos: THREE.BufferGeometry[];
  private readonly octaGeo = new THREE.OctahedronGeometry(1, 0);
  private readonly boxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly ringGeo = new THREE.RingGeometry(0.62, 1.0, 20).rotateX(-Math.PI / 2);
  private readonly thinRingGeo = new THREE.RingGeometry(0.84, 1.0, 24).rotateX(-Math.PI / 2);
  private readonly crescentGeo = buildCrescentGeo(14);
  private readonly crownGeo = buildCrownGeo(18);
  private readonly pillarGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
  private readonly orbGeo = new THREE.IcosahedronGeometry(1, 1);
  private readonly boltGeos = [buildBoltGeo(18, 101), buildBoltGeo(18, 277), buildBoltGeo(18, 541)];

  private readonly motes: Mote[] = [];
  private readonly fxList: ActiveFx[] = [];
  private readonly crescentCleanups = new Set<() => void>();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.geos = [
      this.octaGeo, this.boxGeo, this.ringGeo, this.thinRingGeo,
      this.crescentGeo, this.crownGeo, this.pillarGeo, this.orbGeo, ...this.boltGeos,
    ];
  }

  private dropFx(obj: THREE.Object3D, mats: THREE.Material[]): void {
    this.scene.remove(obj);
    for (const m of mats) m.dispose();
  }

  private spawnMote(
    x: number, y: number, z: number, vx: number, vy: number, vz: number,
    color: number, scale: number, maxAge: number, add = true, g = -3.2, box = false,
  ): void {
    if (this.motes.length >= MAX_MOTES) {
      const old = this.motes.shift();
      if (old) this.dropFx(old.mesh, [old.mat]);
    }
    const mat = makeMat(color, add ? 0.92 : 0.78, add, false, 0.7);
    const mesh = new THREE.Mesh(box ? this.boxGeo : this.octaGeo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(scale);
    mesh.rotation.set(Math.random() * TWO_PI, Math.random() * TWO_PI, 0);
    this.scene.add(mesh);
    this.motes.push({
      mesh, mat, vx, vy, vz, g, spin: (Math.random() - 0.5) * 9,
      s0: scale, o0: mat.opacity, age: 0, maxAge,
    });
  }

  private radialBurst(
    pos: THREE.Vector3, count: number, yOff: number, rOff: number,
    spdMin: number, spdSpan: number, vyMin: number, vySpan: number,
    colors: readonly number[], scaleBase: number, lifeBase: number, g: number, darkFirst = false,
  ): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TWO_PI + (Math.random() - 0.5) * 0.25;
      const spd = spdMin + Math.random() * spdSpan;
      const isDark = darkFirst && i % 3 === 0;
      this.spawnMote(
        pos.x + Math.cos(a) * rOff, pos.y + yOff + Math.random() * 0.35, pos.z + Math.sin(a) * rOff,
        Math.cos(a) * spd, vyMin + Math.random() * vySpan, Math.sin(a) * spd,
        colors[i % colors.length], scaleBase + Math.random() * 0.1, lifeBase + Math.random() * 0.32,
        !isDark, isDark ? g * 0.45 : g, isDark,
      );
    }
  }

  spawnHitSpark(pos: THREE.Vector3, color: number, count = 10): void {
    this.radialBurst(pos, count, 0.85, 0.1, 2.4, 4.5, 1.5, 3.8, [0xffffff, color, color], 0.09, 0.26, -6.5);
  }

  createCrescentWave(origin: THREE.Vector3, dirXZ: THREE.Vector3): CrescentWaveHandle {
    const group = new THREE.Group();
    group.position.set(origin.x, origin.y + 1.05, origin.z);
    group.rotation.y = Math.atan2(-dirXZ.x, -dirXZ.z);
    const mats = [makeMat(0x5ae6ff, 0.88, true, true, 0.95), makeMat(0xe8fcff, 0.96, true, true, 0.75), makeMat(0x2d9cc4, 0.52, true, true, 1.0)];
    addMesh(group, this.crescentGeo, mats[0], 1.22, 1, 1.15);
    addMesh(group, this.crescentGeo, mats[1], 1.06, 1, 0.78, 0, 0.03, -0.08);
    addMesh(group, this.crescentGeo, mats[2], 1.36, 1, 1.38, 0, -0.03, 0.26);
    const light = new THREE.PointLight(0x7ceeff, 3.8, 12, 1.8);
    light.position.y = 0.2;
    group.add(light);
    this.scene.add(group);

    let trailT = 0;
    let alive = true;
    const destroy = (): void => {
      if (!alive) return;
      alive = false;
      this.dropFx(group, mats);
      this.crescentCleanups.delete(destroy);
    };
    this.crescentCleanups.add(destroy);

    return {
      updatePose: (pos, alpha, w, dt) => {
        if (!alive) return;
        group.position.set(pos.x, pos.y + 1.05, pos.z);
        group.scale.set(w, 1, 1 + (w - 1) * 0.45);
        mats[0].opacity = 0.88 * alpha;
        mats[1].opacity = 0.96 * alpha;
        mats[2].opacity = 0.52 * alpha;
        light.intensity = 3.8 * alpha;
        if ((trailT += dt) >= 0.025) {
          trailT = 0;
          const side = (Math.random() - 0.5) * 2.5 * w;
          this.spawnMote(
            pos.x - dirXZ.z * side, pos.y + 0.95 + (Math.random() - 0.5) * 0.35, pos.z + dirXZ.x * side,
            -dirXZ.x * 1.4 + (Math.random() - 0.5) * 1.2, 0.35 + Math.random(), -dirXZ.z * 1.4 + (Math.random() - 0.5) * 1.2,
            Math.random() > 0.35 ? 0x7ceeff : 0xeafaff, 0.08 + Math.random() * 0.07, 0.32 + Math.random() * 0.18, true, -0.6,
          );
        }
      },
      destroy,
    };
  }

  spawnFlameNova(origin: THREE.Vector3, maxR: number, dur = 0.72): void {
    const group = new THREE.Group();
    group.position.set(origin.x, origin.y + 0.08, origin.z);
    const mats = [makeMat(0xff7b1c, 0.94, true, true, 0.9), makeMat(0x160b08, 0.84, false, true, 0.8), makeMat(0xffa630, 0.85, true, true, 1.0)];
    const dark = addMesh(group, this.ringGeo, mats[1], 0.75, 0.75, 0.75);
    const outer = addMesh(group, this.thinRingGeo, mats[0], 0.8, 0.8, 0.8, 0, 0.04, 0);
    const crown = addMesh(group, this.crownGeo, mats[2], 0.8, 1.6, 0.8);
    const light = new THREE.PointLight(0xff8420, 6.8, 16, 1.6);
    light.position.y = 1.1;
    group.add(light);
    this.scene.add(group);
    this.radialBurst(origin, 28, 0.35, 0.55, 4.2, 6.4, 2.2, 4.4, [0x1b100c, 0xff7b1c, 0xffd26e], 0.12, 0.44, -4.2, true);

    let age = 0;
    this.fxList.push({
      tick: (dt) => {
        const t = Math.min(1, (age += dt) / dur);
        const rad = 0.65 + (maxR - 0.65) * (1 - Math.pow(1 - Math.min(1, t * 1.45), 3));
        const fade = 1 - t;
        outer.scale.setScalar(rad);
        dark.scale.setScalar(rad * 0.88);
        crown.scale.set(rad * 0.92, Math.max(0.08, 2.1 * Math.sin(Math.min(1, t * 1.3) * Math.PI)), rad * 0.92);
        crown.rotation.y += dt * 3.8;
        mats[0].opacity = 0.94 * fade;
        mats[1].opacity = 0.82 * Math.pow(fade, 1.2);
        mats[2].opacity = 0.85 * fade;
        light.intensity = 6.8 * Math.pow(fade, 1.6);
        return age < dur;
      },
      dispose: () => this.dropFx(group, mats),
    });
  }

  private spawnKnightGhost(pos: THREE.Vector3, yaw: number, drift: THREE.Vector3, op: number, dur: number, dashDist = 0): void {
    const group = new THREE.Group();
    group.position.copy(pos);
    group.rotation.y = yaw;
    const mats = [makeMat(0x55e6ff, 0.66 * op, true, false, 0.9), makeMat(0x163952, 0.52 * op, false, false, 0.8), makeMat(0xcaf8ff, 0.72 * op, true, false, 0.8)];
    for (const [octa, mi, sx, sy, sz, x, y, z, rx, rz] of KNIGHT_PARTS) {
      addMesh(group, octa ? this.octaGeo : this.boxGeo, mats[mi], sx, sy, sz, x, y, z, rx, 0, rz);
    }
    let dash: THREE.Mesh | null = null;
    let dashMat: THREE.MeshBasicMaterial | null = null;
    let light: THREE.PointLight | null = null;
    if (dashDist > 0) {
      dashMat = makeMat(0x63ecff, 0.54, true, true, 0.85);
      dash = addMesh(group, this.boxGeo, dashMat, 0.45, 0.12, dashDist, 0, 0.95, -dashDist * 0.5);
      light = new THREE.PointLight(0x55e6ff, 4.4, 11, 1.7);
      light.position.y = 1.1;
      group.add(light);
    }
    this.scene.add(group);

    let age = 0;
    let moteT = 0;
    const allMats = dashMat ? [...mats, dashMat] : mats;
    this.fxList.push({
      tick: (dt) => {
        const t = Math.min(1, (age += dt) / dur);
        const fade = Math.pow(1 - t, 1.4);
        group.position.addScaledVector(drift, dt);
        group.position.y += dt * 0.28;
        group.scale.set(1 + t * 0.14, 1 + t * 0.18, 1 + t * 0.14);
        for (const m of mats) m.opacity = 0.62 * op * fade;
        if (dashMat && dash) {
          dashMat.opacity = 0.54 * Math.pow(1 - t, 2.2);
          dash.scale.y = Math.max(0.01, 0.12 * (1 - t));
        }
        if (light) light.intensity = 4.4 * Math.pow(1 - t, 2);
        if ((moteT += dt) >= 0.09 && t < 0.75) {
          moteT = 0;
          this.spawnMote(
            group.position.x + (Math.random() - 0.5) * 0.6, group.position.y + 0.5 + Math.random(), group.position.z + (Math.random() - 0.5) * 0.6,
            (Math.random() - 0.5) * 0.7, 1.2 + Math.random(), (Math.random() - 0.5) * 0.7, 0x6aefff, 0.07, 0.3, true, 0.2,
          );
        }
        return age < dur;
      },
      dispose: () => this.dropFx(group, allMats),
    });
  }

  spawnPhantomStep(origin: THREE.Vector3, dest: THREE.Vector3, dirXZ: THREE.Vector3): void {
    const yaw = Math.atan2(-dirXZ.x, -dirXZ.z);
    this.spawnKnightGhost(origin, yaw, dirXZ.clone().multiplyScalar(0.55), 1.0, 0.78, Math.max(0.5, origin.distanceTo(dest)));
    this.spawnKnightGhost(origin.clone().lerp(dest, 0.45), yaw, dirXZ.clone().multiplyScalar(0.85), 0.52, 0.46);
    for (let i = 0; i < 16; i++) {
      const p = origin.clone().lerp(dest, i / 16);
      this.spawnMote(
        p.x + (Math.random() - 0.5) * 0.7, p.y + 0.35 + Math.random() * 1.25, p.z + (Math.random() - 0.5) * 0.7,
        dirXZ.x * 1.8 + (Math.random() - 0.5) * 1.6, 0.7 + Math.random() * 1.4, dirXZ.z * 1.8 + (Math.random() - 0.5) * 1.6,
        i % 2 === 0 ? 0x55e6ff : 0xcaf8ff, 0.09 + Math.random() * 0.08, 0.42 + Math.random() * 0.25, true, 0.4,
      );
    }
  }

  spawnBloodMoonJudgment(strikePos: THREE.Vector3, radius: number, teleSec = 0.28, dur = 1.45): void {
    const group = new THREE.Group();
    group.position.set(strikePos.x, strikePos.y + 0.07, strikePos.z);
    const mats: THREE.MeshBasicMaterial[] = [
      makeMat(0xd9265a, 0.85, true, true, 0.9), makeMat(0x7d2eff, 0.75, true, true, 0.9),
      makeMat(0xff3366, 0.92, true, false, 0.8), makeMat(0xffb8cf, 0, true, true, 0.85),
      makeMat(0x8824ff, 0, true, true, 1.0), makeMat(0xff3b6e, 0, true, true, 0.95),
    ];
    const seal = addMesh(group, this.thinRingGeo, mats[0], radius * 0.35, radius * 0.35, radius * 0.35);
    const inner = addMesh(group, this.ringGeo, mats[1], radius * 0.2, radius * 0.2, radius * 0.2, 0, 0.02);
    const moon = addMesh(group, this.orbGeo, mats[2], 0.5, 0.5, 0.5, 0, 15.5);
    const core = addMesh(group, this.pillarGeo, mats[3], 0.65, 18, 0.65, 0, 9);
    const outer = addMesh(group, this.pillarGeo, mats[4], 1.55, 18, 1.55, 0, 9);
    const shock = addMesh(group, this.ringGeo, mats[5], 1, 1, 1, 0, 0.06);
    core.visible = outer.visible = shock.visible = false;

    const bolts = this.boltGeos.map((bg, i) => {
      const bm = makeMat(i === 0 ? 0xffd1e2 : 0xb34dff, 0, true, true, 1.0);
      mats.push(bm);
      const b = addMesh(group, bg, bm, 1, 1, 1, 0, 0, 0, 0, (i / this.boltGeos.length) * TWO_PI);
      b.visible = false;
      return b;
    });
    const light = new THREE.PointLight(0xd9265a, 2.5, 22, 1.4);
    light.position.y = 2.6;
    group.add(light);
    this.scene.add(group);

    let age = 0;
    let hit = false;
    this.fxList.push({
      tick: (dt) => {
        age += dt;
        seal.rotation.z += dt * 2.8;
        inner.rotation.z -= dt * 4.2;
        if (age < teleSec) {
          const p = age / Math.max(0.01, teleSec);
          seal.scale.setScalar(radius * (0.35 + 0.65 * p));
          inner.scale.setScalar(radius * (0.95 - 0.65 * p));
          moon.scale.setScalar(0.5 + 1.45 * p);
          light.intensity = 2.5 + 4.0 * p;
        } else {
          if (!hit) {
            hit = true;
            core.visible = outer.visible = shock.visible = true;
            for (const b of bolts) b.visible = true;
            this.radialBurst(group.position, 26, 0.35, 0.7, 3.5, 6.5, 4.2, 7.5, [0xffc4d6, 0xd9265a, 0x8f3dff], 0.12, 0.55, -7.5);
          }
          const post = Math.min(1, (age - teleSec) / Math.max(0.05, dur - teleSec));
          const fade = 1 - post;
          const flick = 0.78 + 0.22 * Math.sin(age * 68);
          const bw = Math.max(0.06, (1 - post * 0.85) * flick);
          const ow = Math.max(0.15, 1 - post * 0.65);
          const st = Math.min(1, post * 1.9);
          core.scale.set(0.85 * bw, 18, 0.85 * bw);
          outer.scale.set(2.1 * ow, 18, 2.1 * ow);
          outer.rotation.y += dt * 7.5;
          shock.scale.setScalar(0.8 + radius * 1.12 * (1 - Math.pow(1 - st, 3)));
          seal.scale.setScalar(radius);
          moon.scale.setScalar(Math.max(0.05, 1.95 * fade));
          mats[0].opacity = 0.85 * fade;
          mats[1].opacity = 0.72 * fade;
          mats[2].opacity = 0.92 * fade;
          mats[3].opacity = 0.96 * fade;
          mats[4].opacity = 0.62 * fade;
          mats[5].opacity = 0.92 * (1 - st);
          light.intensity = 10.5 * Math.pow(fade, 1.5) * flick;
          for (let b = 0; b < bolts.length; b++) {
            bolts[b].rotation.y += dt * (b % 2 === 0 ? 11 : -13);
            mats[6 + b].opacity = 0.95 * Math.pow(fade, 1.2) * (Math.sin(age * 55 + b * 2) > -0.35 ? 1 : 0.25);
          }
        }
        return age < dur;
      },
      dispose: () => this.dropFx(group, mats),
    });
  }

  update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    if (safeDt <= 0) return;

    for (let i = this.fxList.length - 1; i >= 0; i--) {
      if (!this.fxList[i].tick(safeDt)) {
        this.fxList[i].dispose();
        this.fxList.splice(i, 1);
      }
    }

    const damp = Math.exp(-1.6 * safeDt);
    for (let i = this.motes.length - 1; i >= 0; i--) {
      const m = this.motes[i];
      if ((m.age += safeDt) >= m.maxAge) {
        this.dropFx(m.mesh, [m.mat]);
        this.motes.splice(i, 1);
        continue;
      }
      m.vx *= damp;
      m.vz *= damp;
      m.vy += m.g * safeDt;
      m.mesh.position.x += m.vx * safeDt;
      m.mesh.position.y += m.vy * safeDt;
      m.mesh.position.z += m.vz * safeDt;
      m.mesh.rotation.x += m.spin * safeDt;
      m.mesh.rotation.y += m.spin * 0.7 * safeDt;
      const life = 1 - m.age / m.maxAge;
      m.mesh.scale.setScalar(Math.max(0.01, m.s0 * life));
      m.mat.opacity = m.o0 * life;
    }
  }

  dispose(): void {
    for (const fn of Array.from(this.crescentCleanups)) fn();
    this.crescentCleanups.clear();
    for (const fx of this.fxList) fx.dispose();
    this.fxList.length = 0;
    for (const m of this.motes) this.dropFx(m.mesh, [m.mat]);
    this.motes.length = 0;
    for (const geo of this.geos) geo.dispose();
  }
}
