import * as THREE from 'three';
import { BIOMES, ELDER_SEALS, SHRINES, WATER_LEVEL } from '../config';
import { getPreloadedModel } from '../modelLoader';
import { applyPS1Material } from '../postprocess';
import { SeededRNG } from '../rng';
import type { TerrainSystem } from '../terrain';
import type { TextureLibrary } from '../textures';

export type DestructibleKind = 'crate' | 'barrel' | 'urn' | 'bones';
export type DestructibleSfxId = `smash_${DestructibleKind}`;

export interface DestructibleSmashEvent {
  kind: DestructibleKind;
  position: THREE.Vector3;
  xpDrop: number;
  consumableDrop?: string;
  sfxId: DestructibleSfxId;
}

interface PropEntry {
  kind: DestructibleKind;
  position: THREE.Vector3;
  radius: number;
  broken: boolean;
  mesh: THREE.Object3D;
  ownsMats: boolean;
}

interface DebrisChunk {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  age: number;
  lifetime: number;
  gravity: number;
  baseScale: number;
  bounces: number;
}

type PropTuple = readonly [number, number, 0 | 1 | 2 | 3, 1?];
type KindCfg = readonly [number, number, number, number, number, readonly string[]];

const KINDS: readonly DestructibleKind[] = ['crate', 'barrel', 'urn', 'bones'];
// [targetH, radius, dropChance, xpMin, xpMax, consumablePool]
const KIND_CFG: Record<DestructibleKind, KindCfg> = {
  crate: [0.96, 0.58, 0.19, 6, 13, ['crimson_draught', 'ember_resin', 'moondew_tonic', 'homeward_ash']],
  barrel: [1.08, 0.52, 0.22, 8, 15, ['crimson_draught', 'ember_resin', 'moondew_tonic', 'soul_frost_oil']],
  urn: [1.04, 0.48, 0.28, 18, 28, ['cracked_soul_vessel', 'soul_frost_oil', 'moondew_tonic', 'crimson_draught']],
  bones: [0.56, 0.62, 0.17, 10, 18, ['cracked_soul_vessel', 'homeward_ash', 'soul_frost_oil']],
};

const MAX_DEBRIS = 160;
const FADE_SEC = 0.55;

// 86 deterministic smashable props across all 8 iconic regions of the 520x520 world
const PLACEMENTS: readonly PropTuple[] = [
  // Lantern Clearing walls & north arch (12)
  [-12.6,121.2,0],[-11.3,122.1,1],[-9.8,123.3,0],[11.4,121.8,0],[12.8,120.6,1],[14.3,125.4,0],
  [15.6,124.2,1],[11.6,98.2,1],[-12.2,97.6,0],[-6.4,93.4,2],[6.4,93.4,2],[-14.8,109.2,1],
  // Gallows Road wagons & road pullouts (10)
  [-72.8,136.4,0],[-73.6,138.2,1],[-78.8,135.2,0],[-79.4,138.9,1],[-41.5,123.6,0],
  [-42.9,124.4,1],[-61.8,129.8,0],[-96.5,136.6,1],[-100.2,141.2,3],[-112.4,151.6,0],
  // Hanged Chapel perimeter & courtyard (11)
  [-138.4,151.6,0],[-137.2,153,1],[-141.2,165.6,3],[-143.5,167.2,2],[-156.4,150.2,0],[-158,151.4,1],
  [-154.8,169.4,3],[-153,170.2,2],[-148.5,146.4,1],[-134.8,163.2,3],[-162.4,158.6,0],
  // Moss-Drowned Ruins, Colonnade & Crypt Gatehouse (13)
  [-131.6,-6.8,2],[-138.2,0.6,2],[-143.4,-15.4,0],[-144.8,-16.8,2],[-152.2,-10.8,3],[-152.6,-26.2,2],
  [-148.4,-31.8,0],[-160.2,-15.4,3],[-164.6,-11.2,2],[-166.2,-17.6,3],[-171.6,-19.2,2],[-167.4,-34.2,2],[-175.8,-26.8,3],
  // Blackwater Marsh boardwalks (10)
  [-95.2,-127.6,1,1],[-96.4,-129,0,1],[-101.8,-133.4,1,1],[-105.6,-138.8,0,1],[-111.2,-144.4,1,1],
  [-115.6,-146,0,1],[-118.4,-150.2,3,1],[-114.2,-124.2,1,1],[-128.6,-121.4,0,1],[-144.2,-121.6,3,1],
  // Moonlit Barrows mausoleums, terrace & obelisks (12)
  [132.2,93.4,2],[133.6,91.8,3],[139.8,93.2,2],[124.6,65.2,1],[133.8,58.6,2],[141.6,52.8,3],
  [149.2,44.4,2],[153.2,24.4,2],[158.6,46.2,3],[176.4,48.8,2],[179.2,54.4,3],[164.8,14.6,2],
  // Briar Hollow & World-Root perimeter (9)
  [123.6,-66.8,0],[122.4,-68.2,1],[118.8,-91.4,1],[119.6,-103.8,2],[132.8,-135.4,3],
  [138.6,-154.6,2],[146.2,-120.8,0],[165.4,-119.4,2],[158.2,-144.6,3],
  // Obsidian Citadel approach & bridge landings (9)
  [-24.2,-130.6,0],[-22.8,-131.8,1],[24.6,-126.4,1],[-7.8,-128.4,2],[7.8,-128.4,2],
  [-8.6,-138.8,3],[8.6,-138.8,2],[-6.8,-176.2,2],[6.8,-176.2,3],
];

export class DestructibleSystem {
  private readonly scene: THREE.Scene;
  private readonly terrain: TerrainSystem;
  private readonly root = new THREE.Group();
  private readonly debrisGroup = new THREE.Group();
  private readonly rng = new SeededRNG(88421);
  private readonly lootRng = new SeededRNG(91937);

  private readonly props: PropEntry[] = [];
  private readonly debris: DebrisChunk[] = [];
  private readonly sGeoms: THREE.BufferGeometry[] = [];
  private readonly sMats: THREE.Material[] = [];
  private readonly mats: Record<string, THREE.MeshStandardMaterial>;
  private readonly geoms: Record<string, THREE.BufferGeometry>;
  private readonly debrisGeoms: Record<DestructibleKind, THREE.BufferGeometry[]>;

  private readonly tmpImpulse = new THREE.Vector3();
  private readonly tmpBox = new THREE.Box3();
  private readonly tmpSize = new THREE.Vector3();
  private elapsed = 0;
  private disposed = false;

  constructor(scene: THREE.Scene, terrain: TerrainSystem, textures?: TextureLibrary) {
    this.scene = scene;
    this.terrain = terrain;
    this.root.name = 'destructibles_root';
    this.debrisGroup.name = 'destructibles_debris';
    scene.add(this.root, this.debrisGroup);

    const mkMat = (p: THREE.MeshStandardMaterialParameters, jitter = 0.85) => {
      const m = new THREE.MeshStandardMaterial({ flatShading: true, ...p, map: p.map ?? null });
      applyPS1Material(m, jitter);
      this.sMats.push(m);
      return m;
    };
    const mk = <T extends THREE.BufferGeometry>(g: T): T => (this.sGeoms.push(g), g);
    const box = (w: number, h: number, d: number) => mk(new THREE.BoxGeometry(w, h, d));
    const cyl = (rt: number, rb: number, h: number, s = 8, hs = 1) =>
      mk(new THREE.CylinderGeometry(rt, rb, h, s, hs));

    this.mats = {
      crate: mkMat({ color: 0x8a6744, map: textures?.woodPlank, roughness: 0.9 }),
      trim: mkMat({ color: 0x5c422c, map: textures?.woodPlank, roughness: 0.92 }),
      barrel: mkMat({ color: 0x62442e, map: textures?.woodPlank, roughness: 0.88 }),
      iron: mkMat({ color: 0x4b5158, map: textures?.rustedIron, roughness: 0.65, metalness: 0.55 }),
      urn: mkMat({ color: 0x4c545b, map: textures?.mossStone, roughness: 0.84, metalness: 0.14 }),
      glow: mkMat({ color: 0x8af6ff, emissive: 0x36d4f5, emissiveIntensity: 0.95, roughness: 0.35 }, 0.7),
      bone: mkMat({ color: 0xd6cdb8, map: textures?.bone, roughness: 0.84 }),
      dark: mkMat({ color: 0x161214, roughness: 0.98 }),
    };

    const barrelCore = cyl(0.35, 0.32, 1.02, 8, 2);
    const bPos = barrelCore.attributes.position;
    if (bPos) {
      for (let i = 0; i < bPos.count; i++) {
        const b = 1 + (1 - Math.min(1, Math.abs(bPos.getY(i)) / 0.52)) * 0.16;
        bPos.setX(i, bPos.getX(i) * b);
        bPos.setZ(i, bPos.getZ(i) * b);
      }
      bPos.needsUpdate = true;
      barrelCore.computeVertexNormals();
    }

    const urnPts: Array<[number, number]> = [
      [0, 0], [0.24, 0], [0.2, 0.14], [0.39, 0.44],
      [0.35, 0.68], [0.17, 0.84], [0.26, 1.02], [0.18, 1.02],
    ];
    this.geoms = {
      crateBox: box(0.84, 0.84, 0.84),
      crateSlat: box(0.9, 0.11, 0.9),
      crateDiag: box(0.94, 0.1, 0.07),
      barrelCore,
      barrelHoop: cyl(0.415, 0.415, 0.09),
      barrelLid: cyl(0.31, 0.31, 0.06),
      urnBody: mk(new THREE.LatheGeometry(urnPts.map(([r, y]) => new THREE.Vector2(r, y)), 8)),
      urnBand: mk(new THREE.TorusGeometry(0.37, 0.036, 5, 8)),
      urnCore: mk(new THREE.OctahedronGeometry(0.14, 0)),
      skull: mk(new THREE.DodecahedronGeometry(0.2, 0)),
      jaw: box(0.2, 0.11, 0.18),
      femur: cyl(0.045, 0.052, 0.68, 5),
      eye: box(0.055, 0.05, 0.06),
    };

    this.debrisGeoms = {
      crate: [box(0.48, 0.08, 0.16), box(0.34, 0.12, 0.12), box(0.26, 0.07, 0.22)],
      barrel: [box(0.15, 0.46, 0.08), box(0.34, 0.08, 0.11), mk(new THREE.TorusGeometry(0.22, 0.03, 4, 6, 2.65))],
      urn: [mk(new THREE.TetrahedronGeometry(0.18, 0)), box(0.24, 0.06, 0.2), mk(new THREE.OctahedronGeometry(0.12, 0))],
      bones: [cyl(0.035, 0.042, 0.44, 5), mk(new THREE.DodecahedronGeometry(0.13, 0)), box(0.22, 0.05, 0.06)],
    };

    this.populateWorld();
  }

  private populateWorld(): void {
    const clear = (x: number, z: number) => {
      for (const s of SHRINES) if ((x - s.x) ** 2 + (z - s.z) ** 2 < 16) return false;
      for (const s of ELDER_SEALS) if ((x - s.x) ** 2 + (z - s.z) ** 2 < 12.25) return false;
      for (const p of this.props) if ((x - p.position.x) ** 2 + (z - p.position.z) ** 2 < 1) return false;
      return true;
    };
    for (const [bx, bz, kindIdx, onBoardwalk] of PLACEMENTS) {
      const kind = KINDS[kindIdx]!;
      const x = bx + this.rng.range(-0.22, 0.22);
      const z = bz + this.rng.range(-0.22, 0.22);
      if (!clear(x, z)) continue;

      const rawY = this.terrain.getHeight(x, z);
      const y = onBoardwalk ? Math.max(rawY, WATER_LEVEL) + 0.45 : rawY;
      if (!onBoardwalk && rawY < WATER_LEVEL - 0.15) continue;

      const { mesh, ownsMats } = this.createPropMesh(kind);
      const scale = this.rng.range(0.9, 1.13);
      mesh.position.set(x, y, z);
      mesh.rotation.y = this.rng.range(0, Math.PI * 2);
      if (kind !== 'bones') {
        mesh.rotation.x = this.rng.range(-0.04, 0.04);
        mesh.rotation.z = this.rng.range(-0.04, 0.04);
      }
      mesh.scale.setScalar(scale);
      this.root.add(mesh);
      this.props.push({ kind, position: new THREE.Vector3(x, y, z), radius: KIND_CFG[kind][1] * scale, broken: false, mesh, ownsMats });
    }
  }

  private createPropMesh(kind: DestructibleKind): { mesh: THREE.Object3D; ownsMats: boolean } {
    const preloaded = getPreloadedModel(`prop_${kind}`, 0.8);
    if (preloaded) {
      const wrapper = new THREE.Group();
      this.tmpBox.setFromObject(preloaded);
      this.tmpBox.getSize(this.tmpSize);
      const s = KIND_CFG[kind][0] / Math.max(0.1, this.tmpSize.y);
      preloaded.scale.multiplyScalar(s);
      preloaded.position.y -= this.tmpBox.min.y * s;
      wrapper.add(preloaded);
      if (kind === 'urn') {
        const core = new THREE.Mesh(this.geoms.urnCore!, this.mats.glow!);
        core.position.y = KIND_CFG.urn[0] * 0.92;
        wrapper.add(core);
      }
      return { mesh: wrapper, ownsMats: true };
    }

    const g = new THREE.Group();
    const add = (gk: string, mk: string, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(this.geoms[gk]!, this.mats[mk]!);
      m.position.set(x, y, z);
      if (rx || ry || rz) m.rotation.set(rx, ry, rz);
      g.add(m);
    };
    if (kind === 'crate') {
      add('crateBox', 'crate', 0, 0.42, 0);
      add('crateSlat', 'trim', 0, 0.08, 0);
      add('crateSlat', 'trim', 0, 0.78, 0);
      add('crateDiag', 'trim', 0, 0.43, -0.42, 0, 0, -0.72);
      add('crateDiag', 'trim', 0, 0.43, 0.42, 0, 0, 0.72);
    } else if (kind === 'barrel') {
      add('barrelCore', 'barrel', 0, 0.51, 0);
      add('barrelHoop', 'iron', 0, 0.22, 0);
      add('barrelHoop', 'iron', 0, 0.78, 0);
      add('barrelLid', 'trim', 0, 0.99, 0);
    } else if (kind === 'urn') {
      add('urnBody', 'urn', 0, 0, 0);
      add('urnBand', 'glow', 0, 0.52, 0, Math.PI * 0.5);
      add('urnCore', 'glow', 0, 0.96, 0);
    } else {
      add('skull', 'bone', 0.06, 0.24, 0.04, 0.24, 0.45, -0.18);
      add('jaw', 'bone', 0.09, 0.12, 0.14, 0, 0.45);
      add('eye', 'dark', 0, 0.25, 0.21);
      add('eye', 'dark', 0.12, 0.25, 0.21);
      add('femur', 'bone', 0.2, 0.07, -0.14, 1.48, 0.5, 0.2);
      add('femur', 'bone', -0.22, 0.06, 0.1, 1.52, -0.8, -0.15);
      add('femur', 'bone', -0.08, 0.1, -0.24, 1.38, 1.3, 0.3);
      add('femur', 'bone', 0.26, 0.09, 0.18, 1.6, -1.7, -0.2);
    }
    return { mesh: g, ownsMats: false };
  }

  public checkWeaponHit(
    origin: THREE.Vector3,
    forward: THREE.Vector3,
    reach: number,
    arcCos: number
  ): DestructibleSmashEvent[] {
    if (this.disposed) return [];
    const events: DestructibleSmashEvent[] = [];
    const len = Math.hypot(forward.x, forward.z);
    const fx = len > 1e-4 ? forward.x / len : 0;
    const fz = len > 1e-4 ? forward.z / len : -1;

    for (const p of this.props) {
      if (p.broken) continue;
      const dx = p.position.x - origin.x;
      const dz = p.position.z - origin.z;
      const maxR = reach + p.radius + 0.35;
      const d2 = dx * dx + dz * dz;
      if (d2 > maxR * maxR || Math.abs(p.position.y + 0.45 - origin.y) > 2.6) continue;

      const dist = Math.sqrt(d2);
      if (dist > p.radius + 0.45 && arcCos > -0.99 && (dx * fx + dz * fz) / dist < arcCos) continue;
      this.tmpImpulse
        .set(dist > 0.05 ? (dx / dist) * 0.65 + fx * 0.55 : fx, 0.75, dist > 0.05 ? (dz / dist) * 0.65 + fz * 0.55 : fz)
        .normalize();
      events.push(this.smashProp(p, this.tmpImpulse, 6.2));
    }
    return events;
  }

  public checkRadiusSmash(center: THREE.Vector3, radius: number): DestructibleSmashEvent[] {
    if (this.disposed) return [];
    const events: DestructibleSmashEvent[] = [];
    for (const p of this.props) {
      if (p.broken) continue;
      const dx = p.position.x - center.x;
      const dz = p.position.z - center.z;
      const hitR = radius + p.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 > hitR * hitR || Math.abs(p.position.y + 0.4 - center.y) > 2.2) continue;

      const dist = Math.sqrt(d2);
      if (dist > 0.05) this.tmpImpulse.set(dx / dist, 0.72, dz / dist).normalize();
      else this.tmpImpulse.set(this.lootRng.range(-1, 1), 0.9, this.lootRng.range(-1, 1)).normalize();
      events.push(this.smashProp(p, this.tmpImpulse, 5.4));
    }
    return events;
  }

  private smashProp(prop: PropEntry, dir: THREE.Vector3, power: number): DestructibleSmashEvent {
    prop.broken = true;
    this.root.remove(prop.mesh);
    if (prop.ownsMats) this.freeMats(prop.mesh);
    this.spawnDebrisBurst(prop, dir, power);

    const [, , drop, xpMin, xpMax, pool] = KIND_CFG[prop.kind];
    const r = this.lootRng;
    const tier = BIOMES[this.terrain.getBiome(prop.position.x, prop.position.z)]?.dangerTier ?? 1;
    return {
      kind: prop.kind,
      position: new THREE.Vector3(prop.position.x, prop.position.y + 0.42, prop.position.z),
      xpDrop: Math.round(r.int(xpMin, xpMax) * (1 + (tier - 1) * 0.25)),
      consumableDrop: r.chance(drop) ? r.pick(pool) : undefined,
      sfxId: `smash_${prop.kind}`,
    };
  }

  private spawnDebrisBurst(prop: PropEntry, dir: THREE.Vector3, power: number): void {
    const r = this.lootRng;
    const count = r.int(6, 8);
    const geoms = this.debrisGeoms[prop.kind];
    for (let i = 0; i < count; i++) {
      if (this.debris.length >= MAX_DEBRIS) {
        const oldest = this.debris.shift();
        if (oldest) this.debrisGroup.remove(oldest.mesh);
      }
      const isGlow = prop.kind === 'urn' && i >= count - 2;
      const mat = isGlow ? this.mats.glow!
        : prop.kind === 'crate' ? (i % 3 === 0 ? this.mats.trim! : this.mats.crate!)
        : prop.kind === 'barrel' ? (i % 3 === 2 ? this.mats.iron! : this.mats.barrel!)
        : prop.kind === 'urn' ? this.mats.urn! : this.mats.bone!;

      const chunk = new THREE.Mesh(isGlow ? geoms[2]! : geoms[i % geoms.length]!, mat);
      const baseScale = r.range(0.75, 1.2);
      chunk.scale.setScalar(baseScale);

      const angle = (i / count) * Math.PI * 2 + r.range(-0.35, 0.35);
      const spread = r.range(0.14, 0.38);
      chunk.position.set(prop.position.x + Math.cos(angle) * spread, prop.position.y + r.range(0.22, 0.82), prop.position.z + Math.sin(angle) * spread);
      chunk.rotation.set(r.range(0, 3.14), r.range(0, 3.14), r.range(0, 3.14));
      this.debrisGroup.add(chunk);

      const radial = r.range(1.6, 3.8);
      const push = power * r.range(0.45, 0.9);
      this.debris.push({
        mesh: chunk,
        vel: new THREE.Vector3(Math.cos(angle) * radial + dir.x * push, r.range(3.6, 6.6) + dir.y * 1.6, Math.sin(angle) * radial + dir.z * push),
        rotVel: new THREE.Vector3(r.range(-10, 10), r.range(-10, 10), r.range(-10, 10)),
        age: 0,
        lifetime: r.range(1.85, 2.55),
        gravity: isGlow ? -8.5 : -19.5,
        baseScale,
        bounces: 0,
      });
    }
  }

  public update(dt: number): void {
    if (this.disposed || dt <= 0) return;
    const step = Math.min(dt, 0.05);
    this.elapsed += step;
    this.mats.glow!.emissiveIntensity = 0.72 + Math.sin(this.elapsed * 2.6) * 0.28;

    for (let i = this.debris.length - 1; i >= 0; i--) {
      const c = this.debris[i]!;
      c.age += step;
      if (c.age >= c.lifetime) {
        this.debrisGroup.remove(c.mesh);
        this.debris.splice(i, 1);
        continue;
      }
      c.vel.y += c.gravity * step;
      const p = c.mesh.position;
      p.addScaledVector(c.vel, step);
      c.mesh.rotation.x += c.rotVel.x * step;
      c.mesh.rotation.y += c.rotVel.y * step;
      c.mesh.rotation.z += c.rotVel.z * step;

      const groundY = Math.max(this.terrain.getHeight(p.x, p.z), WATER_LEVEL - 0.1) + 0.06;
      if (p.y < groundY) {
        p.y = groundY;
        if (c.vel.y < -1.1 && c.bounces < 3) {
          c.vel.set(c.vel.x * 0.66, -c.vel.y * 0.36, c.vel.z * 0.66);
          c.rotVel.multiplyScalar(0.68);
          c.bounces++;
        } else {
          c.vel.set(c.vel.x * 0.55, 0, c.vel.z * 0.55);
          c.rotVel.multiplyScalar(0.45);
        }
      }
      const rem = c.lifetime - c.age;
      if (rem < FADE_SEC) {
        const t = Math.max(0, rem / FADE_SEC);
        c.mesh.scale.setScalar(c.baseScale * t * t);
      }
    }
  }

  public getRemainingCount(): number {
    return this.props.reduce((n, p) => n + (p.broken ? 0 : 1), 0);
  }

  public getTotalCount(): number {
    return this.props.length;
  }

  private freeMats(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      const m = (child as THREE.Mesh).material;
      if (!m) return;
      for (const mat of Array.isArray(m) ? m : [m]) if (!this.sMats.includes(mat)) mat.dispose();
    });
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const p of this.props) if (!p.broken && p.ownsMats) this.freeMats(p.mesh);
    this.props.length = 0;
    this.debris.length = 0;
    this.scene.remove(this.root, this.debrisGroup);
    this.root.clear();
    this.debrisGroup.clear();
    for (const g of this.sGeoms) g.dispose();
    for (const m of this.sMats) m.dispose();
    this.sGeoms.length = 0;
    this.sMats.length = 0;
  }
}
