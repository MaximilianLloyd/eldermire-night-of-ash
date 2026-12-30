import * as THREE from 'three';
import { ELDER_SEALS, WATER_LEVEL, WORLD_HALF } from '../config';
import type { TerrainSystem } from '../terrain';
import { SeededRNG, clamp } from '../rng';
import { CITADEL_BRAZIER_ROWS, GRAVEYARD_TOMB_OFFSETS, LandmarkPropKit, type PartSpec } from './landmarkProps';

interface LightNode { x: number; y: number; z: number; color: number; base: number; dist: number; amp: number; speed: number; phase: number; prio: number; }
interface SwayAnim { pivot: THREE.Object3D; wx: number; wz: number; phase: number; ampZ: number; ampX: number; speed: number; }
interface FlameAnim { group: THREE.Object3D; halo: THREE.Object3D; wx: number; wz: number; phase: number; speed: number; }
interface RisingMote { mesh: THREE.Object3D; bx: number; by: number; bz: number; phase: number; speed: number; orbitR: number; rise: number; scale: number; }
interface BrewBubble { mesh: THREE.Mesh; bx: number; bz: number; phase: number; speed: number; }

const LIGHT_POOL_SIZE = 6;
const MAX_LIGHT_DIST = 68;
const FADE_START_DIST = 50;
const ANIM_CULL_SQ = 92 * 92;
const MOTE_HIDE_SQ = 112 * 112;
const PI = Math.PI;
const HPI = PI * 0.5;
const TAU = PI * 2;
const { sin, cos } = Math;

/**
 * High-impact atmospheric landmarks, lantern-lit pilgrim trail sightlines,
 * and distance-culled pooled dynamic lighting across Eldermire's 520x520 forest.
 */
export class WorldLandmarksSystem {
  readonly root = new THREE.Group();
  private readonly kit = new LandmarkPropKit();
  private readonly rng = new SeededRNG(77341);
  private readonly lightPool: THREE.PointLight[] = [];
  private readonly lightNodes: LightNode[] = [];
  private readonly sways: SwayAnim[] = [];
  private readonly flames: FlameAnim[] = [];
  private readonly graveWispGroup = new THREE.Group();
  private readonly graveWisps: RisingMote[] = [];
  private readonly covenVaporGroup = new THREE.Group();
  private readonly covenVapors: RisingMote[] = [];
  private readonly brewBubbles: BrewBubble[] = [];
  private brewMesh: THREE.Mesh | null = null;
  private disposed = false;

  constructor(private readonly scene: THREE.Scene, private readonly terrain: TerrainSystem) {
    this.root.name = 'world_landmarks_system';

    for (let i = 0; i < LIGHT_POOL_SIZE; i++) {
      const light = new THREE.PointLight(0xffaa44, 0, 26, 1.55);
      light.visible = false;
      this.root.add(light);
      this.lightPool.push(light);
    }

    this.buildPilgrimTrails();
    this.buildGallowsCrossroads();
    this.buildMoonlitGraveyard();
    this.buildWitchesMireCoven();
    this.buildCitadelApproachBraziers();

    this.root.add(this.graveWispGroup, this.covenVaporGroup);
    this.scene.add(this.root);
  }

  private addCircleCol(id: string, x: number, z: number, radius: number): void {
    this.terrain.addCollider({ id, kind: 'circle', x, z, radius });
  }

  private addLight(x: number, y: number, z: number, color: number, base: number, dist: number, amp: number, speed: number, phase: number, prio: number): void {
    this.lightNodes.push({ x, y, z, color, base, dist, amp, speed, phase, prio });
  }

  // 1. Lantern-Lit Pilgrim Trails (Lantern Clearing -> 3 Elder Seals & Obsidian Citadel)
  private buildPilgrimTrails(): void {
    const [sealStone, sealBone, sealRoot] = ELDER_SEALS;
    const routes: Array<[number[], number, number, number]> = [
      [[0, 102, 4, 72, -8, 30, 6, -15, -4, -65, 0, -88], 0xffa642, 30, 8],
      [[-18, 28, -54, 21, -96, 10, -132, 2, -156, -18, sealStone!.x + 8, sealStone!.z + 6], 0xffbe68, 31, 10],
      [[16, 104, 46, 95, 88, 78, 122, 60, 150, 42, sealBone!.x - 10, sealBone!.z + 4], 0xffc978, 30, 9],
      [[124, 52, 134, 8, 126, -46, 116, -96, 140, -124, sealRoot!.x - 10, sealRoot!.z + 8], 0xf4a862, 32, 11],
    ];

    const placed: Array<[number, number]> = [];
    let side = 1;
    for (const [pts, color, step, offset] of routes) {
      let carry = offset;
      for (let i = 0; i < pts.length - 2; i += 2) {
        const ax = pts[i]!, az = pts[i + 1]!, bx = pts[i + 2]!, bz = pts[i + 3]!;
        const segLen = Math.hypot(bx - ax, bz - az);
        if (segLen < 1) continue;
        const dx = (bx - ax) / segLen, dz = (bz - az) / segLen;
        let cursor = carry;
        while (cursor <= segLen) {
          const rx = ax + dx * cursor, rz = az + dz * cursor;
          const px = rx - dz * side * 5.2, pz = rz + dx * side * 5.2;
          side = -side;
          cursor += step;

          if (Math.abs(px) > WORLD_HALF - 16 || Math.abs(pz) > WORLD_HALF - 16 || this.terrain.isOnBridge(px, pz)) continue;
          const py = this.terrain.getHeight(px, pz);
          if (py < WATER_LEVEL + 0.15 || placed.some(([ex, ez]) => (px - ex) ** 2 + (pz - ez) ** 2 < 400)) continue;
          placed.push([px, pz]);

          const post = new THREE.Group();
          const rotY = Math.atan2(rx - px, rz - pz);
          post.position.set(px, py - 0.08, pz);
          post.rotation.y = rotY;
          this.kit.attachProp(post, 'prop_lantern_post', 4.1, 'ground', () => this.kit.fbLanternPost());

          const core = this.kit.addParts(post, [['o', 'amber', [0.14], 0, 3.44, 0.88]]);
          const halo = this.kit.makeCrossHalo('amberH', 0.95);
          halo.position.set(0, 3.44, 0.88);
          post.add(halo);

          const phase = this.rng.range(0, TAU);
          this.flames.push({ group: core, halo, wx: px, wz: pz, phase, speed: 5.4 + this.rng.range(0, 2.2) });
          this.addLight(px + sin(rotY) * 0.88, py + 3.4, pz + cos(rotY) * 0.88, color, 11.5, 23, 0.15, 5.2, phase, 1.0);
          this.addCircleCol(`pilgrim_lp_${placed.length}`, px, pz, 0.38);
          this.root.add(post);
        }
        carry = cursor - segLen;
      }
    }
  }

  // 2. Gallows Crossroads (Whispering Pines road junction)
  private buildGallowsCrossroads(): void {
    const cx = -56, cz = 127, span = 5.4, roadRot = Math.atan2(-40, 14), cy = this.terrain.getHeight(cx, cz);
    const parts: PartSpec[] = [
      ['t', 'iron', [span, 0.22, 16, PI], 0, 5.4, 0],
      ['t', 'rust', [span - 0.55, 0.11, 14, PI], 0, 5.3, 0],
      ['b', 'iron', [span * 2 + 4.4, 0.28, 0.3], 0, 6.05, 0],
      ['b', 'wood', [1.7, 0.32, 0.12], span + 0.85, 3.6, 0.35, [0, 0.25, -0.08]],
      ['b', 'wood', [1.5, 0.28, 0.12], span - 0.75, 3.15, -0.35, [0, -0.45, 0.06]],
      ['b', 'iron', [0.38, 6.2, 0.38], -span - 1.1, 2.9, 5.8],
      ['b', 'iron', [2.4, 0.24, 0.24], -span, 5.98, 5.8],
    ];
    for (const s of [-1, 1]) {
      parts.push(['b', 'basalt', [1.1, 6.2, 1.1], s * span, 2.9, 0], ['b', 'iron', [1.32, 0.45, 1.32], s * span, 5.75, 0]);
      this.addCircleCol(`gallows_pier_${s}`, cx + s * span * cos(roadRot), cz - s * span * sin(roadRot), 0.85);
    }
    for (let s = -3; s <= 3; s++) {
      const a = HPI + s * 0.24;
      parts.push(['k', 'rust', [0.14, 0.82, 4], cos(a) * (span + 0.36), 5.4 + sin(a) * (span + 0.36), 0]);
    }
    const group = this.kit.buildGroup(parts);
    group.position.set(cx, cy, cz);
    group.rotation.y = roadRot;

    ([[-(span + 1.85), 5.95, 0], [span + 1.85, 5.95, 0], [-span + 0.8, 5.95, 5.8]] as const).forEach(([ax, ay, az], i) => {
      const pivot = this.kit.buildGroup([['c', 'rust', [0.032, 0.032, 1.35, 5], 0, -0.68, 0]]);
      pivot.position.set(ax, ay, az);
      const seat = new THREE.Group();
      seat.position.y = -1.32;
      this.kit.attachProp(seat, 'prop_gallows_cage', 1.65, 'hang', () => this.kit.fbGallowsCage());
      pivot.add(seat);
      group.add(pivot);
      this.sways.push({ pivot, wx: cx, wz: cz, phase: i * 1.9 + 0.4, ampZ: 0.095 + i * 0.015, ampX: 0.05, speed: 1.15 + i * 0.16 });
    });

    const lp = new THREE.Group();
    lp.position.set(0, 10.65, 0);
    const core = this.kit.addParts(lp, [['c', 'iron', [0.032, 0.032, 1.35, 5], 0, -0.68, 0], ['o', 'amber', [0.24], 0, -1.48, 0]]);
    const halo = this.kit.makeCrossHalo('amberH', 1.45);
    halo.position.y = -1.48;
    lp.add(halo);
    group.add(lp);
    this.sways.push({ pivot: lp, wx: cx, wz: cz, phase: 2.6, ampZ: 0.06, ampX: 0.04, speed: 1.5 });
    this.flames.push({ group: core, halo, wx: cx, wz: cz, phase: 0.8, speed: 6.1 });
    this.addLight(cx, cy + 8.8, cz, 0xffa03b, 18, 32, 0.18, 5.5, 0.8, 1.6);
    this.root.add(group);
  }

  // 3. Moonlit Sunken Graveyard (Moonlit Barrows)
  private buildMoonlitGraveyard(): void {
    const cx = 100, cz = 36, gx = 92, gz = 42.5, gateRot = Math.atan2(-8, 6.5);
    const gate = new THREE.Group();
    gate.position.set(gx, this.terrain.getHeight(gx, gz) - 0.1, gz);
    gate.rotation.y = gateRot;
    this.kit.attachProp(gate, 'prop_iron_gate', 4.35, 'ground', () => this.kit.fbIronGate());
    this.root.add(gate);
    for (const s of [-2.85, 2.85]) this.addCircleCol(`grave_gate_${s > 0 ? 'r' : 'l'}`, gx + s * cos(gateRot), gz - s * sin(gateRot), 0.8);

    const cy = this.terrain.getHeight(cx, cz);
    const cenotaph = this.kit.buildGroup([
      ['b', 'stone', [2.6, 1.05, 1.35], 0, 0.52, 0],
      ['b', 'moss', [2.85, 0.28, 1.55], 0.12, 1.12, 0.08, [0, 0.09, 0]],
      ['p', 'spec', [1.75, 0.26], 0.12, 1.28, 0.08, [-HPI, 0, 0]],
    ]);
    cenotaph.position.set(cx, cy, cz);
    this.root.add(cenotaph);
    this.terrain.addCollider({ id: 'grave_cenotaph', kind: 'box', x: cx, z: cz, halfW: 1.55, halfD: 0.95 });

    for (let i = 0; i < GRAVEYARD_TOMB_OFFSETS.length; i += 2) {
      const ox = GRAVEYARD_TOMB_OFFSETS[i]!, oz = GRAVEYARD_TOMB_OFFSETS[i + 1]!;
      const tx = cx + ox, tz = cz + oz, ty = this.terrain.getHeight(tx, tz);
      const stone = new THREE.Group();
      stone.position.set(tx, ty - 0.08, tz);
      stone.rotation.set(this.rng.range(-0.14, 0.14), Math.atan2(-ox, -oz) + this.rng.range(-0.35, 0.35), this.rng.range(-0.18, 0.18));
      this.kit.attachProp(stone, 'prop_tombstone', this.rng.range(1.45, 2.25), 'ground', () => this.kit.fbTombstone(i >> 1));
      this.root.add(stone);

      const wisp = this.kit.buildGroup([['o', 'spec', [0.11], 0, 0, 0]]);
      wisp.add(this.kit.makeCrossHalo('wispH', 1, 0.95));
      this.graveWispGroup.add(wisp);
      this.graveWisps.push({
        mesh: wisp, bx: tx + this.rng.range(-0.6, 0.6), by: ty + 0.45, bz: tz + this.rng.range(-0.6, 0.6),
        phase: this.rng.range(0, TAU), speed: this.rng.range(0.24, 0.42),
        orbitR: this.rng.range(0.35, 0.95), rise: this.rng.range(3.6, 6.2), scale: this.rng.range(0.75, 1.25),
      });
    }
    this.addLight(cx, cy + 3, cz, 0x76bfff, 16, 32, 0.16, 2.3, 1.4, 1.55);
  }

  // 4. Witch's Mire Coven Ring (Blackwater Marsh)
  private buildWitchesMireCoven(): void {
    const cx = -86, cz = -158, gy = Math.max(this.terrain.getHeight(cx, cz), WATER_LEVEL + 0.42);
    this.kit.addParts(this.root, [
      ['c', 'moss', [2.6, 3.3, 0.72, 8], cx, gy - 0.18, cz],
      ['c', 'crimson', [0.76, 0.95, 0.16, 7], cx, gy + 0.2, cz],
    ]);

    const cauldron = new THREE.Group();
    cauldron.position.set(cx, gy + 0.22, cz);
    this.kit.attachProp(cauldron, 'prop_cauldron', 1.72, 'ground', () => this.kit.fbCauldron());
    this.brewMesh = this.kit.addParts(cauldron, [['c', 'brew', [0.58, 0.58, 0.05, 9], 0, 1.54, 0]]);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU, r = this.rng.range(0.08, 0.42), bx = cos(a) * r, bz = sin(a) * r;
      this.brewBubbles.push({ mesh: this.kit.addParts(cauldron, [['o', 'brew', [0.09], bx, 1.58, bz]]), bx, bz, phase: i * 1.35, speed: 1.8 + i * 0.32 });
    }
    this.root.add(cauldron);
    this.addCircleCol('coven_cauldron', cx, cz, 1.25);

    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + 0.3, sx = cx + cos(a) * 6.2, sz = cz + sin(a) * 6.2;
      const stone = this.kit.buildGroup([
        ['o', 'moss', [0.98], 0, 0.82, 0, undefined, [0.85, 1.55 + (i % 2) * 0.45, 0.72]],
        ['k', 'fungus', [0.42, 0.28, 6], 0.28, 1.12, 0.46, [0, 0, -0.35]],
        ['k', 'fungus', [0.42, 0.28, 6], -0.32, 0.78, 0.42, [0, 0, 0.3], [0.68, 0.68, 0.68]],
      ]);
      stone.position.set(sx, Math.max(this.terrain.getHeight(sx, sz), WATER_LEVEL + 0.05), sz);
      stone.rotation.y = -a + HPI;
      this.root.add(stone);
      this.addCircleCol(`coven_stone_${i}`, sx, sz, 0.9);
    }

    for (let i = 0; i < 18; i++) {
      const mote = this.kit.makeCrossHalo('vaporH', 1, 0.95);
      this.covenVaporGroup.add(mote);
      this.covenVapors.push({
        mesh: mote, bx: cx, by: gy + 1.85, bz: cz, phase: (i / 18) * TAU,
        speed: this.rng.range(0.32, 0.55), orbitR: this.rng.range(0.35, 1.65),
        rise: this.rng.range(3.8, 7.4), scale: this.rng.range(0.75, 1.65),
      });
    }
    this.addLight(cx, gy + 2.6, cz, 0x38ff8c, 18, 32, 0.22, 3.8, 2.1, 1.65);
  }

  // 5. Citadel Approach Braziers (twin rows flanking the Obsidian Citadel ascent)
  private buildCitadelApproachBraziers(): void {
    CITADEL_BRAZIER_ROWS.forEach(([bz, halfX], r) => {
      for (const s of [-1, 1]) {
        const bx = s * halfX, by = this.terrain.getHeight(bx, bz);
        const brazier = new THREE.Group();
        brazier.position.set(bx, by - 0.12, bz);
        brazier.rotation.y = s > 0 ? -HPI : HPI;
        this.kit.attachProp(brazier, 'prop_brazier', 2.05, 'ground', () => this.kit.fbBrazier());

        const flames = this.kit.buildGroup([
          ['k', 'crimson', [0.32, 1.08, 6], 0, 0.48, 0],
          ['k', 'gold', [0.18, 0.72, 5], 0, 0.34, 0],
          ['k', 'amber', [0.18, 0.72, 5], 0, 0.26, 0, undefined, [0.65, 0.72, 0.65]],
        ]);
        flames.position.y = 1.78;
        const halo = this.kit.makeCrossHalo('crimsonH', 1.55);
        halo.position.y = 0.52;
        flames.add(halo);
        brazier.add(flames);
        this.root.add(brazier);

        const phase = r * 1.15 + (s > 0 ? 0.65 : 0);
        this.flames.push({ group: flames, halo, wx: bx, wz: bz, phase, speed: 6.4 + (r % 3) * 0.75 });
        this.addLight(bx, by + 2.6, bz, 0xff6820, 15.5, 27, 0.22, 6.8, phase, 1.4);
        this.addCircleCol(`citadel_brazier_${r}_${s > 0 ? 'r' : 'l'}`, bx, bz, 0.85);
      }
    });
  }

  private stepMotes(list: RisingMote[], elapsed: number, swirl: number): void {
    for (const m of list) {
      const p = (elapsed * m.speed + m.phase / TAU) % 1;
      const a = elapsed * swirl + m.phase + p * 3.2;
      const r = m.orbitR * (0.35 + p * 0.85);
      m.mesh.position.set(m.bx + cos(a) * r, m.by + p * m.rise, m.bz + sin(a) * r);
      m.mesh.scale.setScalar(Math.max(0.01, m.scale * sin(p * PI)));
    }
  }

  update(_dt: number, elapsed: number, playerPos: THREE.Vector3): void {
    if (this.disposed) return;
    const px = playerPos.x, pz = playerPos.z;

    for (const s of this.sways) {
      if ((px - s.wx) ** 2 + (pz - s.wz) ** 2 > ANIM_CULL_SQ) continue;
      const t = elapsed * s.speed + s.phase, gust = 0.72 + 0.28 * sin(elapsed * 0.45 + s.phase);
      s.pivot.rotation.set(cos(t * 0.87 + 0.5) * s.ampX * gust, sin(t * 0.42) * 0.16, (sin(t) * 0.7 + sin(t * 2.13) * 0.3) * s.ampZ * gust);
    }

    for (const f of this.flames) {
      if ((px - f.wx) ** 2 + (pz - f.wz) ** 2 > ANIM_CULL_SQ) continue;
      const w = sin(elapsed * f.speed + f.phase) * 0.65 + sin(elapsed * f.speed * 2.31 + f.phase * 1.7) * 0.35;
      f.group.scale.set(1 + w * 0.09, 1 + w * 0.19, 1 + w * 0.09);
      f.halo.scale.setScalar(1 + w * 0.13);
    }

    const graveSq = (px - 100) ** 2 + (pz - 36) ** 2;
    this.graveWispGroup.visible = graveSq < MOTE_HIDE_SQ;
    if (graveSq < ANIM_CULL_SQ) this.stepMotes(this.graveWisps, elapsed, 0.9);

    const covenSq = (px + 86) ** 2 + (pz + 158) ** 2;
    this.covenVaporGroup.visible = covenSq < MOTE_HIDE_SQ;
    if (covenSq < ANIM_CULL_SQ) {
      this.stepMotes(this.covenVapors, elapsed, 1.35);
      if (this.brewMesh) this.brewMesh.position.y = 1.54 + sin(elapsed * 3.2) * 0.025;
      for (const b of this.brewBubbles) {
        const p = (elapsed * b.speed + b.phase) % 1;
        b.mesh.position.set(b.bx, 1.54 + p * 0.16, b.bz);
        b.mesh.scale.setScalar(Math.max(0.01, sin(p * PI) * 1.15));
      }
    }

    const maxSq = MAX_LIGHT_DIST * MAX_LIGHT_DIST;
    const chosen: Array<{ n: LightNode; d: number; score: number }> = [];
    for (const n of this.lightNodes) {
      const dSq = (n.x - px) ** 2 + (n.z - pz) ** 2;
      if (dSq >= maxSq) continue;
      const d = Math.sqrt(dSq), score = d / n.prio;
      if (chosen.length < LIGHT_POOL_SIZE) chosen.push({ n, d, score });
      else {
        let worst = 0;
        for (let j = 1; j < chosen.length; j++) if (chosen[j]!.score > chosen[worst]!.score) worst = j;
        if (score < chosen[worst]!.score) chosen[worst] = { n, d, score };
      }
    }

    for (let i = 0; i < LIGHT_POOL_SIZE; i++) {
      const light = this.lightPool[i]!, hit = chosen[i];
      if (!hit) { light.visible = false; light.intensity = 0; continue; }
      const { n, d } = hit;
      const fade = d <= FADE_START_DIST ? 1 : clamp(1 - (d - FADE_START_DIST) / (MAX_LIGHT_DIST - FADE_START_DIST), 0, 1);
      const flick = 1 + n.amp * (sin(elapsed * n.speed + n.phase) * 0.65 + sin(elapsed * n.speed * 2.27 + n.phase * 1.6) * 0.35);
      light.visible = fade > 0.01;
      light.color.setHex(n.color);
      light.distance = n.dist;
      light.position.set(n.x, n.y, n.z);
      light.intensity = n.base * flick * fade;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.scene.remove(this.root);
    this.kit.dispose();
  }
}
