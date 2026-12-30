import * as THREE from 'three';
import { WATER_LEVEL } from '../config';
import type { TerrainSystem } from '../terrain';
import type { BiomeId } from '../types';
import {
  NPC_DEFINITIONS,
  NPC_LIST,
  type NpcDefinition,
  type NpcId,
} from './npcData';
import { buildNpcRig, type NpcRig } from './npcMeshes';

export { NPC_DEFINITIONS, NPC_LIST, type NpcDefinition, type NpcId };

export interface NpcRuntime {
  id: NpcId;
  def: NpcDefinition;
  position: THREE.Vector3;
  rig: NpcRig;
  interactRadius: number;
  isPlayerNear: boolean;
  forgeBurstTimer: number;
  hammerPhase: number;
}

export interface NpcMapPosition {
  id: NpcId;
  name: string;
  title: string;
  x: number;
  z: number;
  biome: BiomeId;
  color: string;
  hasForge: boolean;
}

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(current: number, target: number, t: number): number {
  const diff = normalizeAngle(target - current);
  return current + diff * Math.max(0, Math.min(1, t));
}

export class NpcManager {
  private readonly scene: THREE.Scene;
  private readonly npcs: NpcRuntime[] = [];
  private readonly npcById = new Map<NpcId, NpcRuntime>();

  constructor(scene: THREE.Scene, terrain: TerrainSystem) {
    this.scene = scene;

    for (const def of NPC_LIST) {
      const y = Math.max(terrain.getHeight(def.x, def.z), WATER_LEVEL + 0.25);
      const rig = buildNpcRig(def);
      rig.root.position.set(def.x, y, def.z);
      rig.root.rotation.y = def.facingYaw;
      this.scene.add(rig.root);

      // Register compact world colliders so the player cannot clip through NPCs or forge
      terrain.addCollider({
        id: `npc_${def.id}`,
        kind: 'circle',
        x: def.x,
        z: def.z,
        radius: def.id === 'malakor' ? 0.95 : 0.72,
      });

      if (def.id === 'malakor') {
        // Compute world offset for Malakor's forge hearth & anvil props
        const cosY = Math.cos(def.facingYaw);
        const sinY = Math.sin(def.facingYaw);
        const anvilX = def.x + 1.05 * sinY;
        const anvilZ = def.z + 1.05 * cosY;
        terrain.addCollider({
          id: 'npc_malakor_anvil',
          kind: 'circle',
          x: anvilX,
          z: anvilZ,
          radius: 0.62,
        });
        const forgeX = def.x - 1.32 * cosY + 0.42 * sinY;
        const forgeZ = def.z + 1.32 * sinY + 0.42 * cosY;
        terrain.addCollider({
          id: 'npc_malakor_forge',
          kind: 'circle',
          x: forgeX,
          z: forgeZ,
          radius: 0.82,
        });
      }

      const runtime: NpcRuntime = {
        id: def.id,
        def,
        position: new THREE.Vector3(def.x, y, def.z),
        rig,
        interactRadius: def.interactRadius,
        isPlayerNear: false,
        forgeBurstTimer: 0,
        hammerPhase: 0,
      };
      this.npcs.push(runtime);
      this.npcById.set(def.id, runtime);
    }
  }

  /** Animates all NPCs, lighting, forge sparks, spectral wisps, and player look-tracking. */
  public update(dt: number, timeSec: number, playerPos: THREE.Vector3): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);

    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i]!;
      const { rig, def } = npc;
      const dx = playerPos.x - npc.position.x;
      const dz = playerPos.z - npc.position.z;
      const distSq = dx * dx + dz * dz;
      const dist = Math.sqrt(distSq);

      npc.isPlayerNear = dist <= npc.interactRadius + 2.4;

      // Subtle head tracking toward the Cursed Knight when approaching
      let targetHeadYaw = 0;
      if (dist < 13.5) {
        const worldAngle = Math.atan2(dx, dz);
        const rel = normalizeAngle(worldAngle - def.facingYaw);
        targetHeadYaw = Math.max(-0.95, Math.min(0.95, rel));
      }
      rig.headPivot.rotation.y = lerpAngle(rig.headPivot.rotation.y, targetHeadYaw, safeDt * 4.5);

      // Gentle torso turn for Veyra, Mire Crone, and Corvus (Malakor stays facing his anvil)
      if (def.id !== 'malakor') {
        const targetBodyYaw = dist < 9.5 ? targetHeadYaw * 0.42 : 0;
        rig.bodyPivot.rotation.y = lerpAngle(rig.bodyPivot.rotation.y, targetBodyYaw, safeDt * 2.8);
      }

      // Beacon ring spin & proximity glow
      rig.beaconRing.rotation.z = timeSec * 0.38 + i;
      const ringMat = rig.beaconRing.material as THREE.MeshBasicMaterial;
      const ringPulse = 0.5 + 0.5 * Math.sin(timeSec * 2.4 + i * 1.4);
      ringMat.opacity = (npc.isPlayerNear ? 0.52 : 0.24) + ringPulse * 0.12;
      const ringScale = npc.isPlayerNear ? 1.08 + ringPulse * 0.05 : 1.0;
      rig.beaconRing.scale.setScalar(ringScale);

      // Per-NPC signature dark-fantasy idle animation
      switch (def.id) {
        case 'veyra':
          this.animateVeyra(npc, timeSec);
          break;
        case 'malakor':
          this.animateMalakor(npc, safeDt, timeSec);
          break;
        case 'mire_crone':
          this.animateMireCrone(npc, timeSec);
          break;
        case 'corvus':
          this.animateCorvus(npc, timeSec);
          break;
      }
    }
  }

  private animateVeyra(npc: NpcRuntime, timeSec: number): void {
    const { rig } = npc;
    const breath = Math.sin(timeSec * 1.5);
    rig.bodyPivot.position.y = breath * 0.022;
    rig.headPivot.rotation.x = 0.08 + Math.sin(timeSec * 0.9) * 0.05;
    rig.rightArmPivot.rotation.x = Math.sin(timeSec * 1.2) * 0.04;
    if (rig.propPivot) {
      rig.propPivot.rotation.z = Math.sin(timeSec * 1.9) * 0.14;
      rig.propPivot.rotation.x = Math.cos(timeSec * 1.35) * 0.08;
    }
    const flicker = 1 + Math.sin(timeSec * 7.3) * 0.06 + Math.sin(timeSec * 13.1) * 0.03;
    rig.light.intensity = rig.baseLightIntensity * flicker;
  }

  private animateMalakor(npc: NpcRuntime, dt: number, timeSec: number): void {
    const { rig } = npc;
    if (npc.forgeBurstTimer > 0) {
      npc.forgeBurstTimer = Math.max(0, npc.forgeBurstTimer - dt);
    }

    // Rhythmic smithing strike cycle (slows respectfully when player talks right next to him)
    const speed = npc.isPlayerNear ? 0.55 : 1.05;
    const prevPhase = npc.hammerPhase;
    npc.hammerPhase = (npc.hammerPhase + dt * speed) % 1.0;

    // 0.0..0.62: lift hammer overhead; 0.62..0.76: swift strike onto anvil; 0.76..1.0: settle
    let hammerPitch = 0;
    if (npc.hammerPhase < 0.62) {
      const t = npc.hammerPhase / 0.62;
      hammerPitch = -Math.sin(t * Math.PI * 0.5) * 0.92;
    } else if (npc.hammerPhase < 0.76) {
      const t = (npc.hammerPhase - 0.62) / 0.14;
      hammerPitch = -0.92 + t * 1.08;
    } else {
      const t = (npc.hammerPhase - 0.76) / 0.24;
      hammerPitch = 0.16 * (1 - t);
    }

    rig.rightArmPivot.rotation.x = hammerPitch;
    rig.bodyPivot.position.y = Math.sin(timeSec * 2.1) * 0.018;
    rig.leftArmPivot.rotation.z = Math.sin(timeSec * 1.6) * 0.03;

    // Fire mini anvil sparks on hammer strike crest
    if (prevPhase < 0.74 && npc.hammerPhase >= 0.74) {
      rig.forgeSparks?.burst(9);
      npc.forgeBurstTimer = Math.max(npc.forgeBurstTimer, 0.22);
    }

    rig.forgeSparks?.update(dt);

    const forgeFlicker = 1 + Math.sin(timeSec * 9.5) * 0.08 + Math.cos(timeSec * 15.2) * 0.04;
    const burstBoost = npc.forgeBurstTimer > 0 ? 1 + npc.forgeBurstTimer * 1.6 : 1;
    rig.light.intensity = rig.baseLightIntensity * forgeFlicker * burstBoost;
  }

  private animateMireCrone(npc: NpcRuntime, timeSec: number): void {
    const { rig } = npc;
    rig.bodyPivot.rotation.z = Math.sin(timeSec * 1.15) * 0.045;
    rig.bodyPivot.position.y = Math.sin(timeSec * 1.8) * 0.025;
    rig.rightArmPivot.rotation.x = Math.sin(timeSec * 2.2) * 0.14;
    rig.rightArmPivot.rotation.y = Math.cos(timeSec * 1.5) * 0.12;
    if (rig.propPivot) {
      rig.propPivot.rotation.z = Math.sin(timeSec * 2.3) * 0.18;
    }
    const pulse = 0.92 + Math.sin(timeSec * 3.1) * 0.14;
    rig.light.intensity = rig.baseLightIntensity * pulse;
  }

  private animateCorvus(npc: NpcRuntime, timeSec: number): void {
    const { rig } = npc;
    // Ethereal floating hover
    rig.bodyPivot.position.y = 0.09 + Math.sin(timeSec * 1.45) * 0.075;
    rig.headPivot.rotation.x = Math.sin(timeSec * 0.95) * 0.05;

    // Orbiting spectral cyan wisps
    if (rig.spectralWisps) {
      for (let i = 0; i < rig.spectralWisps.length; i++) {
        const w = rig.spectralWisps[i]!;
        const ang = timeSec * (0.9 + i * 0.16) + i * ((Math.PI * 2) / rig.spectralWisps.length);
        const radius = 0.76 + Math.sin(timeSec * 1.7 + i) * 0.12;
        w.position.set(
          Math.cos(ang) * radius,
          0.72 + ((i * 0.36 + Math.sin(timeSec * 2.1 + i * 1.3) * 0.24) % 1.45),
          Math.sin(ang) * radius,
        );
        w.rotation.y = timeSec * 2.4 + i;
      }
    }

    // Translucent ghostly shimmer
    if (rig.ghostMaterials && rig.ghostMaterials[0]) {
      rig.ghostMaterials[0].opacity = 0.6 + Math.sin(timeSec * 2.8) * 0.08;
    }
    rig.light.intensity = rig.baseLightIntensity * (0.92 + Math.sin(timeSec * 2.4) * 0.12);
  }

  /** Finds the nearest interactable NPC within `maxDist` (defaults to each NPC's interactRadius). */
  public findNearestNpc(playerPos: THREE.Vector3, maxDist?: number): NpcRuntime | null {
    let best: NpcRuntime | null = null;
    let bestDistSq = Number.POSITIVE_INFINITY;

    for (const npc of this.npcs) {
      const limit = maxDist !== undefined ? maxDist : npc.interactRadius;
      const dx = playerPos.x - npc.position.x;
      const dz = playerPos.z - npc.position.z;
      const dy = Math.abs(playerPos.y - npc.position.y);
      if (dy > 4.5) continue;
      const distSq = dx * dx + dz * dz;
      if (distSq <= limit * limit && distSq < bestDistSq) {
        bestDistSq = distSq;
        best = npc;
      }
    }
    return best;
  }

  public getNpcById(id: NpcId): NpcRuntime | undefined {
    return this.npcById.get(id);
  }

  public getAllNpcs(): NpcRuntime[] {
    return this.npcs;
  }

  /** Returns lightweight map marker coordinates for all 4 dark-forest NPCs. */
  public getNpcPositions(): NpcMapPosition[] {
    return this.npcs.map((n) => ({
      id: n.id,
      name: n.def.name,
      title: n.def.title,
      x: n.position.x,
      z: n.position.z,
      biome: n.def.biome,
      color: n.def.mapColor,
      hasForge: n.def.hasForge,
    }));
  }

  /** Triggers a dramatic forge spark shower & anvil light flare on Malakor's forge. */
  public triggerForgeSparks(): void {
    const malakor = this.npcById.get('malakor');
    if (!malakor) return;
    malakor.rig.forgeSparks?.burst(36);
    malakor.forgeBurstTimer = 0.75;
  }

  public dispose(): void {
    for (const npc of this.npcs) {
      this.scene.remove(npc.rig.root);
    }
    this.npcs.length = 0;
    this.npcById.clear();
  }
}
