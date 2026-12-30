import * as THREE from 'three';
import { SeededRNG } from '../../rng';
import {
  jitterGeometryVertices,
  mergeSimpleGeometries,
  paintVerticalGradient,
} from './materials';

// ---------------------------------------------------------------------------
// Custom Low-Poly Procedural Geometries for Instanced Props
// ---------------------------------------------------------------------------

export function buildPineTrunkGeometry(): THREE.BufferGeometry {
  const rng = new SeededRNG(101);
  const g = new THREE.CylinderGeometry(0.18, 0.58, 10.2, 6, 4);
  g.translate(0, 4.1, 0); // -1.0 below ground up to 9.2
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const bendX = Math.sin(y * 0.25) * 0.14;
    const flare = y < 0.8 ? 1.0 + (0.8 - y) * 0.22 : 1.0;
    pos.setXYZ(
      i,
      x * flare + bendX + rng.range(-0.04, 0.04),
      y,
      z * flare + rng.range(-0.04, 0.04)
    );
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

export function buildPineCanopyTierGeometry(
  radius: number,
  height: number,
  yOffset: number,
  seed: number,
  botShade: number,
  topShade: number
): THREE.BufferGeometry {
  const rng = new SeededRNG(seed);
  const cone = new THREE.ConeGeometry(radius, height, 7, 2);
  cone.translate(0, yOffset + height * 0.5, 0);
  const pos = cone.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const isBottom = y < yOffset + height * 0.2;
    const radialScale = isBottom ? rng.range(0.82, 1.24) : rng.range(0.92, 1.08);
    const droop = isBottom ? rng.range(-0.55, 0.12) : rng.range(-0.12, 0.12);
    pos.setXYZ(i, x * radialScale, y + droop, z * radialScale);
  }
  pos.needsUpdate = true;
  cone.computeVertexNormals();
  return paintVerticalGradient(cone, botShade, topShade);
}

export function buildDeadWillowTrunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.28, 0.68, 6.2, 6, 3);
  trunk.translate(0, 2.2, 0);
  const tPos = trunk.getAttribute('position');
  for (let i = 0; i < tPos.count; i++) {
    const y = tPos.getY(i);
    const angle = y * 0.28;
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    const bend = Math.max(0, y) * 0.14;
    tPos.setXYZ(
      i,
      x * Math.cos(angle) - z * Math.sin(angle) + bend,
      y,
      x * Math.sin(angle) + z * Math.cos(angle)
    );
  }
  tPos.needsUpdate = true;
  trunk.computeVertexNormals();
  parts.push(trunk);

  const branchSpecs = [
    { rx: 0.62, rz: 0.55, len: 4.8, y: 4.3, rTop: 0.06, rBot: 0.24 },
    { rx: -0.58, rz: -0.45, len: 4.4, y: 4.6, rTop: 0.05, rBot: 0.22 },
    { rx: 0.42, rz: -0.68, len: 4.1, y: 3.9, rTop: 0.05, rBot: 0.2 },
    { rx: -0.48, rz: 0.65, len: 3.8, y: 4.9, rTop: 0.05, rBot: 0.18 },
  ];
  for (const b of branchSpecs) {
    const br = new THREE.CylinderGeometry(b.rTop, b.rBot, b.len, 5, 2);
    br.translate(0, b.len * 0.5, 0);
    br.rotateX(b.rx);
    br.rotateZ(b.rz);
    br.translate(0.55, b.y, 0);
    parts.push(br);
  }

  return mergeSimpleGeometries(parts);
}

export function buildWillowDrapeGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const count = 7;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + 0.3;
    const rad = 1.65 + (i % 2) * 0.9;
    const h = 3.2 + (i % 3) * 0.85;
    const strip = new THREE.PlaneGeometry(1.05, h, 1, 3);
    strip.translate(0, -h * 0.5, 0);
    const p = strip.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const y = p.getY(k);
      const t = 1.0 + y / h;
      p.setX(k, p.getX(k) * (0.25 + 0.75 * t));
      p.setZ(k, Math.sin(t * Math.PI) * 0.22);
    }
    p.needsUpdate = true;
    strip.rotateY(a);
    strip.translate(Math.cos(a) * rad + 0.55, 6.2 + (i % 2) * 0.65, Math.sin(a) * rad);
    paintVerticalGradient(strip, 0x3b4942, 0x8fa399);
    parts.push(strip);
  }
  return mergeSimpleGeometries(parts);
}

export function buildBoulderGeometry(): THREE.BufferGeometry {
  const rng = new SeededRNG(202);
  const g = new THREE.DodecahedronGeometry(1.0, 0);
  jitterGeometryVertices(g, rng, 0.22, 0.18, 0.22);
  return g;
}

export function buildGravestoneGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const base = new THREE.BoxGeometry(1.05, 0.45, 0.55);
  base.translate(0, 0.05, 0);
  parts.push(base);

  const slab = new THREE.BoxGeometry(0.82, 1.55, 0.24);
  slab.translate(0, 0.95, 0);
  parts.push(slab);

  const crown = new THREE.ConeGeometry(0.56, 0.55, 4);
  crown.rotateY(Math.PI * 0.25);
  crown.scale(1.0, 1.0, 0.32);
  crown.translate(0, 1.98, 0);
  parts.push(crown);

  return mergeSimpleGeometries(parts);
}

export function buildMushroomStemGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.11, 0.22, 1.35, 6, 3);
  g.translate(0, 0.55, 0);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    p.setX(i, p.getX(i) + Math.sin(y * 2.1) * 0.09);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

export function buildMushroomCapGeometry(): THREE.BufferGeometry {
  const top = new THREE.ConeGeometry(0.85, 0.58, 7, 2);
  top.translate(0.08, 1.35, 0);
  const p = top.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y > 1.2 && y < 1.55) {
      p.setX(i, p.getX(i) * 1.12);
      p.setZ(i, p.getZ(i) * 1.12);
    }
  }
  p.needsUpdate = true;
  top.computeVertexNormals();
  return top;
}

export function buildFernTuftGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const blades = 5;
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + (i % 2) * 0.25;
    const w = 0.34;
    const h = 0.82 + (i % 3) * 0.14;
    const blade = new THREE.PlaneGeometry(w, h, 1, 3);
    blade.translate(0, h * 0.5, 0);
    const p = blade.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const y = p.getY(k);
      const t = y / h;
      p.setX(k, p.getX(k) * (1.0 - t * 0.88));
      p.setZ(k, t * t * 0.52);
    }
    p.needsUpdate = true;
    blade.rotateY(a);
    paintVerticalGradient(blade, 0x26322b, 0xa8bfa8);
    parts.push(blade);
  }
  return mergeSimpleGeometries(parts);
}

export function buildLanternPostGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const plinth = new THREE.CylinderGeometry(0.22, 0.32, 0.8, 6);
  plinth.translate(0, 0.1, 0);
  parts.push(plinth);

  const pole = new THREE.CylinderGeometry(0.08, 0.12, 4.4, 6);
  pole.translate(0, 2.5, 0);
  parts.push(pole);

  const arm = new THREE.BoxGeometry(0.1, 0.1, 1.15);
  arm.translate(0, 4.65, 0.5);
  parts.push(arm);

  const brace = new THREE.BoxGeometry(0.08, 0.72, 0.08);
  brace.rotateX(Math.PI * 0.25);
  brace.translate(0, 4.35, 0.28);
  parts.push(brace);

  const cap = new THREE.ConeGeometry(0.28, 0.26, 4);
  cap.rotateY(Math.PI * 0.25);
  cap.translate(0, 4.44, 0.98);
  parts.push(cap);

  const bottomCap = new THREE.BoxGeometry(0.32, 0.08, 0.32);
  bottomCap.translate(0, 3.88, 0.98);
  parts.push(bottomCap);

  return mergeSimpleGeometries(parts);
}
