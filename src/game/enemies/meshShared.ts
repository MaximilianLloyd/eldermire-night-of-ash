import * as THREE from 'three';
import { applyPS1Material } from '../postprocess';
import { getWeaponById, buildWeaponMesh } from '../weapons';
import type { EnemyRig } from './types';

// ============================================================================
// Shared Geometry Cache for High Performance Across Articulated Enemies
// ============================================================================

class GeometryCache {
  private map = new Map<string, THREE.BufferGeometry>();

  box(w: number, h: number, d: number): THREE.BoxGeometry {
    const key = `b:${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)}`;
    let g = this.map.get(key) as THREE.BoxGeometry | undefined;
    if (!g) {
      g = new THREE.BoxGeometry(w, h, d);
      this.map.set(key, g);
    }
    return g;
  }

  cyl(rt: number, rb: number, h: number, seg = 6): THREE.CylinderGeometry {
    const key = `c:${rt.toFixed(3)},${rb.toFixed(3)},${h.toFixed(3)},${seg}`;
    let g = this.map.get(key) as THREE.CylinderGeometry | undefined;
    if (!g) {
      g = new THREE.CylinderGeometry(rt, rb, h, seg);
      this.map.set(key, g);
    }
    return g;
  }

  cone(r: number, h: number, seg = 5): THREE.ConeGeometry {
    const key = `k:${r.toFixed(3)},${h.toFixed(3)},${seg}`;
    let g = this.map.get(key) as THREE.ConeGeometry | undefined;
    if (!g) {
      g = new THREE.ConeGeometry(r, h, seg);
      this.map.set(key, g);
    }
    return g;
  }

  dodec(r: number): THREE.DodecahedronGeometry {
    const key = `d:${r.toFixed(3)}`;
    let g = this.map.get(key) as THREE.DodecahedronGeometry | undefined;
    if (!g) {
      g = new THREE.DodecahedronGeometry(r, 0);
      this.map.set(key, g);
    }
    return g;
  }

  octa(r: number): THREE.OctahedronGeometry {
    const key = `o:${r.toFixed(3)}`;
    let g = this.map.get(key) as THREE.OctahedronGeometry | undefined;
    if (!g) {
      g = new THREE.OctahedronGeometry(r, 0);
      this.map.set(key, g);
    }
    return g;
  }

  torus(
    r: number,
    tube: number,
    radialSeg = 5,
    tubSeg = 12,
  ): THREE.TorusGeometry {
    const key = `t:${r.toFixed(3)},${tube.toFixed(3)},${radialSeg},${tubSeg}`;
    let g = this.map.get(key) as THREE.TorusGeometry | undefined;
    if (!g) {
      g = new THREE.TorusGeometry(r, tube, radialSeg, tubSeg);
      this.map.set(key, g);
    }
    return g;
  }
}

export const GEO = new GeometryCache();

// ============================================================================
// Material, Weapon & Base Rig Builders
// ============================================================================

export function makeBodyMat(
  color: number,
  rig: EnemyRig,
  emissive = 0x000000,
  map?: THREE.Texture | null,
): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    color,
    emissive,
    flatShading: true,
    map: map ?? null,
  });
  applyPS1Material(mat);
  rig.bodyMaterials.push(mat);
  rig.baseBodyEmissives.push(new THREE.Color(emissive));
  return mat;
}

export function makeTelegraphMat(
  color: number,
  emissive: number,
  rig: EnemyRig,
): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    color,
    emissive,
    flatShading: true,
  });
  applyPS1Material(mat);
  rig.telegraphMaterials.push(mat);
  rig.baseTelegraphEmissives.push(new THREE.Color(emissive));
  return mat;
}

export function tryAttachWeaponMesh(
  weaponId: string | undefined,
  parent: THREE.Group,
  rig: EnemyRig,
  scale = 1.0,
): boolean {
  if (!weaponId) return false;
  const def = getWeaponById(weaponId);
  const mesh = buildWeaponMesh(def);
  mesh.scale.setScalar(scale);
  // Register weapon Lambert materials so boss weapons glint visibly during attack wind-ups!
  mesh.traverse((child) => {
    if (
      child instanceof THREE.Mesh &&
      child.material instanceof THREE.MeshLambertMaterial
    ) {
      rig.telegraphMaterials.push(child.material);
      rig.baseTelegraphEmissives.push(child.material.emissive.clone());
    }
  });
  parent.add(mesh);
  return true;
}

export function createBaseRig(): EnemyRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  const headPivot = new THREE.Group();
  const rightArmPivot = new THREE.Group();
  const leftArmPivot = new THREE.Group();
  const rightLegPivot = new THREE.Group();
  const leftLegPivot = new THREE.Group();

  root.add(bodyPivot);

  // Unblockable attack warning halo ring (hidden unless telegraphing unblockable attack)
  const unblockableHaloMat = new THREE.MeshBasicMaterial({
    color: 0xff2200,
    transparent: true,
    opacity: 0.8,
    side: THREE.DoubleSide,
  });
  const unblockableHalo = new THREE.Mesh(
    GEO.torus(0.55, 0.055, 5, 12),
    unblockableHaloMat,
  );
  unblockableHalo.visible = false;
  unblockableHalo.position.set(0, 1.5, 0.2);
  root.add(unblockableHalo);

  return {
    root,
    bodyPivot,
    headPivot,
    rightArmPivot,
    leftArmPivot,
    rightLegPivot,
    leftLegPivot,
    baseLightIntensity: 0,
    unblockableHalo,
    unblockableHaloMat,
    bodyMaterials: [],
    baseBodyEmissives: [],
    telegraphMaterials: [],
    baseTelegraphEmissives: [],
  };
}
