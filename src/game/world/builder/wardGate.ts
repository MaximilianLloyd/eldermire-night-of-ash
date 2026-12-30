import * as THREE from 'three';
import type { DynamicLightSource, WardGateController, WorldBuildContext } from './types';

interface ChainLinkState {
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  velX: number;
  velY: number;
  velZ: number;
  spinX: number;
  spinZ: number;
}

interface WardChainRuntime {
  sealId: string;
  group: THREE.Group;
  medallionGroup: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  medallionBasePos: THREE.Vector3;
  linkMat: THREE.MeshBasicMaterial;
  runeMat: THREE.MeshBasicMaterial;
  links: ChainLinkState[];
  broken: boolean;
  shatterProgress: number;
  phase: number;
}

function createWardCurtainTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, w, h);

    // Subtle vertical crimson-violet energy veil gradient
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0.0, 'rgba(220, 45, 130, 0.08)');
    bg.addColorStop(0.25, 'rgba(215, 40, 125, 0.36)');
    bg.addColorStop(0.75, 'rgba(185, 32, 115, 0.42)');
    bg.addColorStop(1.0, 'rgba(245, 95, 160, 0.65)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Gothic vertical rib bars & pointed diamond latticework
    ctx.strokeStyle = 'rgba(255, 150, 210, 0.55)';
    ctx.lineWidth = 2;
    for (let x = 16; x < w; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(255, 120, 185, 0.35)';
    ctx.lineWidth = 1.5;
    const step = 32;
    for (let y = -h; y < h * 2; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y + w * 0.5);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(w, y);
      ctx.lineTo(0, y + w * 0.5);
      ctx.stroke();
    }

    // Horizontal arcane rune script bands
    ctx.strokeStyle = 'rgba(255, 200, 235, 0.72)';
    ctx.lineWidth = 2.5;
    for (const ry of [64, 148, 212]) {
      ctx.beginPath();
      ctx.moveTo(0, ry);
      ctx.lineTo(w, ry);
      ctx.stroke();
      for (let rx = 12; rx < w; rx += 24) {
        ctx.beginPath();
        ctx.moveTo(rx, ry - 7);
        ctx.lineTo(rx + 6, ry);
        ctx.lineTo(rx, ry + 7);
        ctx.lineTo(rx - 6, ry);
        ctx.closePath();
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the dramatic translucent gothic Spectral Ward Barrier on the Bridge of Cinders
 * at (0, -142.5) spanning x in [-5.5, +5.5], bound by 3 floating glowing rune seal-chains
 * mapped 1:1 to the 3 Elder Seals (seal_ruins, seal_barrows, seal_briar).
 */
export function buildSpectralWardGate(
  ctx: WorldBuildContext,
  parent: THREE.Group
): WardGateController {
  const { terrain, lightSources } = ctx;
  const gateZ = -142.5;
  const halfSpan = 5.5;
  const deckY = terrain.getHeight(0, gateZ);

  const wardRoot = new THREE.Group();
  wardRoot.position.set(0, deckY, gateZ);
  parent.add(wardRoot);

  // 1. Translucent Gothic Spectral Barrier Curtain (x in [-5.5, +5.5], height 7.4m)
  const curtainTex = createWardCurtainTexture();
  const curtainMat = new THREE.MeshBasicMaterial({
    map: curtainTex,
    color: 0xe2388e,
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const curtainMesh = new THREE.Mesh(new THREE.PlaneGeometry(halfSpan * 2, 7.4, 8, 6), curtainMat);
  curtainMesh.position.y = 3.75;
  wardRoot.add(curtainMesh);

  // Secondary shimmering core veil slightly offset in Z for depth
  const innerVeilMat = new THREE.MeshBasicMaterial({
    color: 0x9c287a,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const innerVeil = new THREE.Mesh(new THREE.PlaneGeometry(halfSpan * 1.94, 7.0), innerVeilMat);
  innerVeil.position.set(0, 3.65, 0.14);
  wardRoot.add(innerVeil);

  // 2. Gothic Pointed Arch Energy Frame spanning [-5.5, +5.5]
  const archGroup = new THREE.Group();
  const archMat = new THREE.MeshBasicMaterial({
    color: 0xff62b2,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 6.2, 6), archMat);
    rail.position.set(side * (halfSpan - 0.08), 3.1, 0);
    archGroup.add(rail);
  }

  // Pointed gothic arch shoulders meeting at apex (0, 8.1)
  const ribSpanX = halfSpan - 0.08;
  const ribRiseY = 2.05;
  const ribLen = Math.hypot(ribSpanX, ribRiseY);
  const ribAngle = Math.atan2(ribRiseY, ribSpanX);

  const leftRib = new THREE.Mesh(new THREE.BoxGeometry(ribLen, 0.16, 0.16), archMat);
  leftRib.position.set(-ribSpanX * 0.5, 6.15 + ribRiseY * 0.5, 0);
  leftRib.rotation.z = ribAngle;
  archGroup.add(leftRib);

  const rightRib = new THREE.Mesh(new THREE.BoxGeometry(ribLen, 0.16, 0.16), archMat);
  rightRib.position.set(ribSpanX * 0.5, 6.15 + ribRiseY * 0.5, 0);
  rightRib.rotation.z = -ribAngle;
  archGroup.add(rightRib);

  const apexSigil = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), archMat);
  apexSigil.position.set(0, 8.25, 0);
  archGroup.add(apexSigil);
  wardRoot.add(archGroup);

  // 3. Three Floating Glowing Rune Seal-Chains mapped to the 3 Elder Seals
  const chainSpecs: Array<{
    sealId: string;
    yLeft: number;
    yRight: number;
    sag: number;
    medX: number;
    medY: number;
    color: number;
    phase: number;
  }> = [
    {
      sealId: 'seal_ruins',
      yLeft: 1.9,
      yRight: 4.3,
      sag: 0.65,
      medX: -2.95,
      medY: 3.45,
      color: 0x62f2c8, // Seal of Stone (Moss Ruins emerald-jade)
      phase: 0.0,
    },
    {
      sealId: 'seal_barrows',
      yLeft: 3.85,
      yRight: 3.85,
      sag: 0.55,
      medX: 0.0,
      medY: 4.75,
      color: 0x9ec8ff, // Seal of Bone (Moonlit Barrows silver-blue)
      phase: 2.1,
    },
    {
      sealId: 'seal_briar',
      yLeft: 4.3,
      yRight: 1.9,
      sag: 0.65,
      medX: 2.95,
      medY: 3.45,
      color: 0xd862ff, // Seal of Root (Briar Hollow spectral violet)
      phase: 4.2,
    },
  ];

  const linkGeom = new THREE.TorusGeometry(0.24, 0.055, 5, 8);
  const chains: WardChainRuntime[] = [];

  for (let c = 0; c < chainSpecs.length; c++) {
    const spec = chainSpecs[c]!;
    const group = new THREE.Group();

    const linkMat = new THREE.MeshBasicMaterial({
      color: spec.color,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const runeMat = new THREE.MeshBasicMaterial({
      color: spec.color,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const links: ChainLinkState[] = [];
    const linkCount = 15;
    for (let i = 0; i < linkCount; i++) {
      const t = i / (linkCount - 1);
      const lx = -halfSpan + t * (halfSpan * 2);
      const linearY = spec.yLeft + (spec.yRight - spec.yLeft) * t;
      const sagOffset = Math.sin(t * Math.PI) * spec.sag;
      const ly = linearY - sagOffset;
      const lz = (c - 1) * 0.12;

      const link = new THREE.Mesh(linkGeom, linkMat);
      link.position.set(lx, ly, lz);
      const rotX = i % 2 === 0 ? 0.15 : Math.PI * 0.5;
      const rotZ = Math.atan2(spec.yRight - spec.yLeft, halfSpan * 2);
      link.rotation.set(rotX, 0, rotZ);
      group.add(link);

      // Deterministic scatter impulse when chain shatters
      const dirSign = i % 2 === 0 ? 1 : -1;
      links.push({
        mesh: link,
        basePos: link.position.clone(),
        baseRot: link.rotation.clone(),
        velX: (t - 0.5) * 4.5 + dirSign * 1.1,
        velY: 2.2 + (i % 3) * 0.9,
        velZ: dirSign * (1.8 + (i % 4) * 0.5),
        spinX: dirSign * 4.2,
        spinZ: -dirSign * 3.6,
      });
    }

    // Floating Rotating Rune Seal Medallion
    const medallionGroup = new THREE.Group();
    const medallionBasePos = new THREE.Vector3(spec.medX, spec.medY, 0.24);
    medallionGroup.position.copy(medallionBasePos);

    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.055, 5, 6), runeMat);
    medallionGroup.add(outerRing);

    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.045, 4, 4), runeMat);
    medallionGroup.add(innerRing);

    const coreCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), runeMat);
    medallionGroup.add(coreCrystal);

    group.add(medallionGroup);
    wardRoot.add(group);

    chains.push({
      sealId: spec.sealId,
      group,
      medallionGroup,
      outerRing,
      innerRing,
      medallionBasePos,
      linkMat,
      runeMat,
      links,
      broken: false,
      shatterProgress: 0,
      phase: spec.phase,
    });
  }

  // Pooled dynamic light for the Ward Gate
  const lightSource: DynamicLightSource = {
    id: 'light_bridge_ward_gate',
    position: new THREE.Vector3(0, deckY + 4.2, gateZ),
    color: 0xe2388e,
    baseIntensity: 16,
    distance: 28,
    flickerAmp: 0.16,
    flickerSpeed: 3.4,
    phase: 1.7,
    priority: 1.65,
    active: true,
  };
  lightSources.push(lightSource);

  let barrierDissolving = false;
  let barrierDissolve = 0;

  const getActiveChainCount = (): number => {
    let count = 0;
    for (let i = 0; i < chains.length; i++) {
      if (!chains[i]!.broken) count++;
    }
    return count;
  };

  const syncBarrierIntensity = () => {
    const active = getActiveChainCount();
    if (active === 0) {
      barrierDissolving = true;
      lightSource.baseIntensity = 4;
    } else if (active === 1) {
      lightSource.baseIntensity = 8.5;
    } else if (active === 2) {
      lightSource.baseIntensity = 12.5;
    } else {
      lightSource.baseIntensity = 16;
    }
  };

  const shatterChain = (sealId: string) => {
    let matched = false;
    for (let i = 0; i < chains.length; i++) {
      const ch = chains[i]!;
      if (ch.sealId === sealId && !ch.broken) {
        ch.broken = true;
        ch.shatterProgress = 0;
        matched = true;
        break;
      }
    }
    // Fallback if a custom seal id is triggered: break next unbroken chain
    if (!matched) {
      const alreadyBroken = chains.some((c) => c.sealId === sealId && c.broken);
      if (!alreadyBroken) {
        for (let i = 0; i < chains.length; i++) {
          const ch = chains[i]!;
          if (!ch.broken) {
            ch.broken = true;
            ch.shatterProgress = 0;
            break;
          }
        }
      }
    }
    syncBarrierIntensity();
  };

  const reset = () => {
    barrierDissolving = false;
    barrierDissolve = 0;
    wardRoot.visible = true;
    wardRoot.position.set(0, deckY, gateZ);
    wardRoot.scale.set(1, 1, 1);

    curtainMat.opacity = 0.36;
    innerVeilMat.opacity = 0.16;
    archMat.opacity = 0.62;
    lightSource.active = true;
    lightSource.baseIntensity = 16;

    for (let i = 0; i < chains.length; i++) {
      const ch = chains[i]!;
      ch.broken = false;
      ch.shatterProgress = 0;
      ch.group.visible = true;
      ch.linkMat.opacity = 0.88;
      ch.runeMat.opacity = 0.92;
      ch.medallionGroup.position.copy(ch.medallionBasePos);
      ch.medallionGroup.scale.setScalar(1);
      for (let k = 0; k < ch.links.length; k++) {
        const lk = ch.links[k]!;
        lk.mesh.position.copy(lk.basePos);
        lk.mesh.rotation.copy(lk.baseRot);
        lk.mesh.scale.setScalar(1);
      }
    }
  };

  const update = (timeSec: number, dt: number) => {
    if (!wardRoot.visible) return;

    // Scroll spectral lattice texture upward & pulse barrier
    curtainTex.offset.y = -(timeSec * 0.22) % 1;
    apexSigil.rotation.y = timeSec * 1.1;

    const active = getActiveChainCount();
    const strength = active === 3 ? 1.0 : active === 2 ? 0.74 : active === 1 ? 0.48 : 0.3;

    if (barrierDissolving) {
      barrierDissolve = Math.min(1, barrierDissolve + dt * 0.68);
      const remain = 1 - barrierDissolve;
      const eased = remain * remain;
      curtainMat.opacity = 0.36 * eased;
      innerVeilMat.opacity = 0.16 * eased;
      archMat.opacity = 0.62 * eased;
      wardRoot.position.y = deckY + barrierDissolve * 1.35;
      wardRoot.scale.set(1 + barrierDissolve * 0.08, 1 + barrierDissolve * 0.14, 1);
      lightSource.baseIntensity = 12 * eased;
      if (barrierDissolve >= 1) {
        wardRoot.visible = false;
        lightSource.active = false;
      }
    } else {
      const pulse = 0.88 + Math.sin(timeSec * 2.6) * 0.12;
      curtainMat.opacity = 0.36 * strength * pulse;
      innerVeilMat.opacity = 0.16 * strength * pulse;
      archMat.opacity = 0.62 * (0.45 + 0.55 * strength);
    }

    // Animate each floating rune seal-chain (bobbing/rotating while intact, shattering when broken)
    for (let i = 0; i < chains.length; i++) {
      const ch = chains[i]!;
      if (!ch.group.visible) continue;

      if (!ch.broken) {
        const bob = Math.sin(timeSec * 1.85 + ch.phase) * 0.22;
        ch.medallionGroup.position.y = ch.medallionBasePos.y + bob;
        ch.outerRing.rotation.z = timeSec * 0.75 + ch.phase;
        ch.innerRing.rotation.z = -timeSec * 1.25 + ch.phase;
        ch.innerRing.rotation.x = Math.sin(timeSec * 1.1 + ch.phase) * 0.35;
        ch.runeMat.opacity = 0.8 + Math.sin(timeSec * 3.1 + ch.phase) * 0.14;
      } else if (ch.shatterProgress < 1) {
        ch.shatterProgress = Math.min(1, ch.shatterProgress + dt * 1.25);
        const t = ch.shatterProgress;
        const fade = Math.max(0, 1 - t);
        ch.linkMat.opacity = 0.88 * fade;
        ch.runeMat.opacity = 0.92 * fade;

        ch.medallionGroup.scale.setScalar(1 + t * 0.85);
        ch.outerRing.rotation.z += dt * 7.5;
        ch.innerRing.rotation.z -= dt * 9.0;

        for (let k = 0; k < ch.links.length; k++) {
          const lk = ch.links[k]!;
          lk.mesh.position.set(
            lk.basePos.x + lk.velX * t,
            lk.basePos.y + lk.velY * t - 4.8 * t * t,
            lk.basePos.z + lk.velZ * t
          );
          lk.mesh.rotation.x = lk.baseRot.x + lk.spinX * t;
          lk.mesh.rotation.z = lk.baseRot.z + lk.spinZ * t;
          lk.mesh.scale.setScalar(Math.max(0.05, fade));
        }

        if (ch.shatterProgress >= 1) {
          ch.group.visible = false;
        }
      }
    }
  };

  return { shatterChain, reset, update };
}
