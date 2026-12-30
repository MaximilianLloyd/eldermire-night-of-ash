import * as THREE from 'three';
import { getPreloadedModel, loadOptionalModel } from '../modelLoader';
import { applyPS1Material } from '../postprocess';

export type PropAnchor = 'ground' | 'hang';
export type GeoKind = 'b' | 'c' | 'k' | 't' | 's' | 'o' | 'p';
export type PartSpec = [
  GeoKind,
  string,
  number[],
  number,
  number,
  number,
  [number, number, number]?,
  [number, number, number]?,
];

interface PropSlot {
  holder: THREE.Group;
  targetHeight: number;
  anchorMode: PropAnchor;
}

const PI = Math.PI;
const HPI = PI * 0.5;
const TAU = PI * 2;
const { sin, cos } = Math;

export const GRAVEYARD_TOMB_OFFSETS: readonly number[] = [
  -6.5, -4.5, -3.2, -5.8, 0.5, -6.2, 4.2, -5.4, 7.2, -3.2, -7.4, -0.4, -4.5, 2.2,
  4.8, 1.5, 7.6, 0.8, 6.4, 4.8, -2.2, 5.4, 1.8, 5.8, -5.2, -7.8, 3.6, -8.1,
];

export const CITADEL_BRAZIER_ROWS: ReadonlyArray<[number, number]> = [
  [-96, 5.8], [-106, 5.8], [-116, 5.9], [-124, 6.4], [-139, 6.6],
];

function makeWhiteGlowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.42, 'rgba(255,255,255,0.38)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function fitPropClone(clone: THREE.Group, targetHeight: number, mode: PropAnchor): THREE.Group {
  const wrap = new THREE.Group();
  wrap.add(clone);
  clone.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(clone);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const scale = size.y > 0.01 ? targetHeight / size.y : 1;
  clone.scale.multiplyScalar(scale);
  clone.position.set(
    -center.x * scale,
    (mode === 'hang' ? -box.max.y : -box.min.y) * scale,
    -center.z * scale,
  );
  return wrap;
}

/**
 * Shared PS1/PS2 material palette, geometry cache, procedural gothic fallbacks,
 * and automatic Sculta `.glb` hot-swapping for `WorldLandmarksSystem`.
 */
export class LandmarkPropKit {
  private readonly geos = new Map<string, THREE.BufferGeometry>();
  private readonly mats: Record<string, THREE.Material> = {};
  private readonly glowTex: THREE.CanvasTexture | null;
  private readonly pending = new Map<string, PropSlot[]>();
  private readonly requested = new Set<string>();
  private disposed = false;

  constructor() {
    this.glowTex = makeWhiteGlowTexture();

    const stdSpecs: Array<[string, number, number, number, number?, number?]> = [
      ['iron', 0x23262e, 0.72, 0.45],
      ['rust', 0x3a2c24, 0.85, 0.32],
      ['stone', 0x464b56, 0.92, 0.06],
      ['moss', 0x2f3c36, 0.94, 0.05],
      ['basalt', 0x1b1822, 0.86, 0.14],
      ['wood', 0x34261c, 0.95, 0.04],
      ['fungus', 0x2ed88e, 0.65, 0.05, 0x16784e, 0.9],
    ];
    for (const [k, color, roughness, metalness, emissive = 0, emissiveIntensity = 0] of stdSpecs) {
      this.mats[k] = applyPS1Material(
        new THREE.MeshStandardMaterial({
          color,
          roughness,
          metalness,
          emissive,
          emissiveIntensity,
          flatShading: true,
        }),
        0.72,
      );
    }

    const basicSpecs: Array<[string, number, number]> = [
      ['amber', 0xffd078, 1],
      ['crimson', 0xff5b20, 1],
      ['gold', 0xffa438, 1],
      ['spec', 0x9be0ff, 0.9],
      ['brew', 0x36ff8c, 0.92],
    ];
    for (const [k, color, opacity] of basicSpecs) {
      this.mats[k] = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity });
    }

    const haloSpecs: Array<[string, number, number]> = [
      ['amberH', 0xffb554, 0.62],
      ['crimsonH', 0xff6b2c, 0.68],
      ['wispH', 0x88ccff, 0.72],
      ['vaporH', 0x46ff9c, 0.54],
    ];
    for (const [k, color, opacity] of haloSpecs) {
      this.mats[k] = new THREE.MeshBasicMaterial({
        color,
        map: this.glowTex,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
    }
  }

  private getGeo(k: GeoKind, a: number[]): THREE.BufferGeometry {
    const key = `${k}:${a.join(',')}`;
    let g = this.geos.get(key);
    if (!g) {
      g = k === 'b' ? new THREE.BoxGeometry(a[0], a[1], a[2])
        : k === 'c' ? new THREE.CylinderGeometry(a[0], a[1], a[2], a[3], 1, !!a[4])
        : k === 'k' ? new THREE.ConeGeometry(a[0], a[1], a[2])
        : k === 't' ? new THREE.TorusGeometry(a[0], a[1], 5, a[2], a[3] ?? TAU)
        : k === 's' ? new THREE.SphereGeometry(a[0], a[1] ?? 8, a[2] ?? 6, 0, TAU, a[3] ?? 0, a[4] ?? PI)
        : k === 'o' ? new THREE.OctahedronGeometry(a[0], 0)
        : new THREE.PlaneGeometry(a[0], a[1]);
      this.geos.set(key, g);
    }
    return g;
  }

  addParts(parent: THREE.Object3D, specs: PartSpec[]): THREE.Mesh {
    let last!: THREE.Mesh;
    for (const [k, mk, a, x, y, z, rot, sc] of specs) {
      const m = new THREE.Mesh(this.getGeo(k, a), this.mats[mk]!);
      m.position.set(x, y, z);
      if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
      if (sc) m.scale.set(sc[0], sc[1], sc[2]);
      parent.add(m);
      last = m;
    }
    return last;
  }

  buildGroup(specs: PartSpec[]): THREE.Group {
    const g = new THREE.Group();
    this.addParts(g, specs);
    return g;
  }

  makeCrossHalo(matKey: string, scale = 1, size = 1.9): THREE.Group {
    const g = this.buildGroup([
      ['p', matKey, [size, size], 0, 0, 0],
      ['p', matKey, [size, size], 0, 0, 0, [0, HPI, 0]],
    ]);
    g.scale.setScalar(scale);
    return g;
  }

  /**
   * Attaches a Sculta `.glb` prop if preloaded or available asynchronously,
   * mounting a clean procedural gothic fallback immediately for zero pop-in.
   */
  attachProp(
    parent: THREE.Group,
    modelName: string,
    targetHeight: number,
    anchorMode: PropAnchor,
    buildFallback: () => THREE.Group,
  ): void {
    const holder = new THREE.Group();
    parent.add(holder);

    const preloaded = getPreloadedModel(modelName, 0.78);
    if (preloaded) {
      holder.add(fitPropClone(preloaded, targetHeight, anchorMode));
      return;
    }

    holder.add(buildFallback());
    const list = this.pending.get(modelName) ?? [];
    list.push({ holder, targetHeight, anchorMode });
    this.pending.set(modelName, list);

    if (!this.requested.has(modelName)) {
      this.requested.add(modelName);
      void loadOptionalModel(modelName, 0.78).then((tpl) => {
        if (!tpl || this.disposed) return;
        const waiting = this.pending.get(modelName);
        if (!waiting) return;
        waiting.forEach((slot, i) => {
          slot.holder.clear();
          const clone = i === 0 ? tpl : tpl.clone(true);
          slot.holder.add(fitPropClone(clone, slot.targetHeight, slot.anchorMode));
        });
        this.pending.delete(modelName);
      });
    }
  }

  fbLanternPost(): THREE.Group {
    return this.buildGroup([
      ['c', 'stone', [0.24, 0.34, 0.45, 6], 0, 0.22, 0],
      ['c', 'iron', [0.065, 0.1, 3.85, 6], 0, 2.15, 0],
      ['b', 'iron', [0.09, 0.09, 1.05], 0, 3.96, 0.45],
      ['b', 'rust', [0.06, 0.65, 0.06], 0, 3.68, 0.26, [0.78, 0, 0]],
      ['k', 'iron', [0.24, 0.28, 4], 0, 3.74, 0.88, [0, 0.785, 0]],
      ['c', 'rust', [0.16, 0.12, 0.4, 4, 1], 0, 3.44, 0.88, [0, 0.785, 0]],
    ]);
  }

  fbGallowsCage(): THREE.Group {
    const p: PartSpec[] = [
      ['t', 'rust', [0.14, 0.03, 8], 0, -0.14, 0],
      ['t', 'iron', [0.42, 0.045, 8], 0, -0.32, 0, [HPI, 0, 0]],
      ['t', 'rust', [0.42, 0.045, 8], 0, -0.94, 0, [HPI, 0, 0]],
      ['t', 'iron', [0.42, 0.045, 8], 0, -1.56, 0, [HPI, 0, 0]],
      ['c', 'rust', [0.4, 0.35, 0.08, 6], 0, -1.58, 0],
    ];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      p.push(['c', 'iron', [0.028, 0.028, 1.25, 4], cos(a) * 0.42, -0.94, sin(a) * 0.42]);
    }
    return this.buildGroup(p);
  }

  fbTombstone(variant: number): THREE.Group {
    const p: PartSpec[] = [['b', 'moss', [1.05, 0.24, 0.48], 0, 0.12, 0]];
    if (variant % 3 === 0) {
      p.push(['b', 'stone', [0.32, 1.85, 0.22], 0, 1.02, 0], ['b', 'stone', [0.92, 0.26, 0.22], 0, 1.44, 0]);
    } else if (variant % 3 === 1) {
      p.push(['b', 'stone', [0.86, 1.5, 0.24], 0, 0.85, 0], ['c', 'stone', [0.43, 0.43, 0.24, 7], 0, 1.6, 0, [HPI, 0, 0]]);
    } else {
      p.push(['b', 'moss', [0.82, 1.35, 0.22], 0, 0.78, 0], ['k', 'stone', [0.56, 0.52, 4], 0, 1.68, 0, [0, 0.785, 0], [1, 1, 0.4]]);
    }
    return this.buildGroup(p);
  }

  fbIronGate(): THREE.Group {
    const g = new THREE.Group();
    const p: PartSpec[] = [['t', 'iron', [2.85, 0.11, 14, PI], 0, 3.3, 0]];
    for (let s = -2; s <= 2; s++) {
      const a = HPI + s * 0.28;
      p.push(['k', 'rust', [0.08, 0.34, 4], cos(a) * 3.05, 3.3 + sin(a) * 3.05, 0]);
    }
    for (const s of [-1, 1]) {
      p.push(
        ['b', 'stone', [0.95, 3.5, 0.95], s * 2.85, 1.65, 0],
        ['k', 'moss', [0.68, 0.72, 4], s * 2.85, 3.72, 0, [0, 0.785, 0]],
      );
      const leaf = new THREE.Group();
      leaf.position.set(s * 2.35, 0, 0);
      leaf.rotation.y = s * 0.62;
      const lp: PartSpec[] = [
        ['b', 'iron', [1.9, 0.1, 0.1], -s * 0.95, 2.45, 0],
        ['b', 'iron', [1.9, 0.1, 0.1], -s * 0.95, 0.45, 0],
      ];
      for (let b = 0; b < 5; b++) {
        const bx = -s * (0.2 + b * 0.38);
        lp.push(['c', 'iron', [0.04, 0.04, 2.7, 5], bx, 1.45, 0], ['k', 'rust', [0.08, 0.34, 4], bx, 2.95, 0]);
      }
      this.addParts(leaf, lp);
      g.add(leaf);
    }
    this.addParts(g, p);
    return g;
  }

  fbCauldron(): THREE.Group {
    const p: PartSpec[] = [
      ['s', 'iron', [0.92, 9, 7, PI * 0.22, PI * 0.78], 0, 0.98, 0],
      ['t', 'rust', [0.62, 0.09, 10], 0, 1.66, 0, [HPI, 0, 0]],
    ];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.3;
      p.push(['c', 'wood', [0.06, 0.09, 2.35, 5], cos(a) * 0.85, 1.05, sin(a) * 0.85, [-sin(a) * 0.34, 0, cos(a) * 0.34]]);
    }
    return this.buildGroup(p);
  }

  fbBrazier(): THREE.Group {
    const p: PartSpec[] = [
      ['c', 'basalt', [0.46, 0.68, 1.15, 6], 0, 0.57, 0],
      ['c', 'iron', [0.84, 0.44, 0.58, 7], 0, 1.42, 0],
      ['t', 'rust', [0.82, 0.075, 10], 0, 1.72, 0, [HPI, 0, 0]],
    ];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.785;
      p.push(['k', 'iron', [0.09, 0.45, 4], cos(a) * 0.78, 1.94, sin(a) * 0.78]);
    }
    return this.buildGroup(p);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.pending.clear();
    for (const g of this.geos.values()) g.dispose();
    for (const m of Object.values(this.mats)) m.dispose();
    this.glowTex?.dispose();
    this.geos.clear();
  }
}
