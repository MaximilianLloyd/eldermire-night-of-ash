import * as THREE from 'three';
import { RARITY_HEX, WATER_LEVEL } from '../../config';
import { getRelicById } from '../../items';
import type { InteractablePoint, ItemRarity } from '../../types';
import { buildWeaponMesh, getWeaponById } from '../../weapons';
import { CHEST_SPECS, WORLD_WEAPON_SPECS } from './interactablesData';
import type { DynamicLightSource, WorldBuildContext } from './types';

// ---------------------------------------------------------------------------
// 4C. 16 TREASURE CHESTS
// ---------------------------------------------------------------------------

export function buildChests(ctx: WorldBuildContext): void {
  const {
    scene,
    terrain,
    mats,
    interactables,
    lightSources,
    chestRuntimes,
    addCircleCollider,
  } = ctx;

  for (let i = 0; i < CHEST_SPECS.length; i++) {
    const spec = CHEST_SPECS[i]!;
    const y = Math.max(terrain.getHeight(spec.x, spec.z), WATER_LEVEL + 0.35);
    const rarityColor = RARITY_HEX[spec.rarity] ?? 0xffb84d;

    const chestGroup = new THREE.Group();
    chestGroup.position.set(spec.x, y, spec.z);
    chestGroup.rotation.y = spec.rotY;

    const pad = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.35, 1.25), mats.darkStone);
    pad.position.y = 0.05;
    chestGroup.add(pad);

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.68, 0.86), mats.chestWood);
    body.position.y = 0.56;
    chestGroup.add(body);

    for (const bx of [-0.52, 0.52]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 0.9), mats.iron);
      band.position.set(bx, 0.56, 0);
      chestGroup.add(band);
    }
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.12), mats.goldTrim);
    clasp.position.set(0, 0.72, 0.45);
    chestGroup.add(clasp);

    // Hinged Lid Pivot (back edge at z = -0.43, y = 0.9)
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.9, -0.43);
    const lidMain = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.26, 0.88), mats.chestWood);
    lidMain.position.set(0, 0.13, 0.43);
    lidPivot.add(lidMain);
    const lidDome = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 1.38, 6, 1, false, 0, Math.PI),
      mats.chestWood
    );
    lidDome.rotation.z = Math.PI * 0.5;
    lidDome.position.set(0, 0.24, 0.43);
    lidPivot.add(lidDome);
    for (const bx of [-0.52, 0.52]) {
      const lidBand = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.34, 0.92), mats.iron);
      lidBand.position.set(bx, 0.22, 0.43);
      lidPivot.add(lidBand);
    }
    chestGroup.add(lidPivot);

    // Subtle vertical rarity glint beacon
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.36, 2.8, 6, 1, true),
      new THREE.MeshBasicMaterial({
        color: rarityColor,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    beacon.position.y = 1.9;
    chestGroup.add(beacon);

    scene.add(chestGroup);
    addCircleCollider(spec.x, spec.z, 0.85, `chest_${spec.id}`);

    const lightSource: DynamicLightSource = {
      id: `light_${spec.id}`,
      position: new THREE.Vector3(spec.x, y + 1.5, spec.z),
      color: rarityColor,
      baseIntensity: 4.5,
      distance: 10,
      flickerAmp: 0.15,
      flickerSpeed: 2.5,
      phase: i * 0.9,
      priority: 0.55,
      active: true,
    };
    lightSources.push(lightSource);

    const interactable: InteractablePoint = {
      id: spec.id,
      type: 'chest',
      label: spec.label,
      sublabel: 'Open Chest',
      position: new THREE.Vector3(spec.x, y, spec.z),
      radius: 3.1,
      used: false,
      biome: spec.biome,
      payloadId: spec.payloadId,
      rarity: spec.rarity,
      mesh: chestGroup,
      ...(spec.lootKind === 'weapon' ? { droppedWeapon: getWeaponById(spec.payloadId) } : {}),
      ...(spec.lootKind === 'relic' ? { droppedRelic: getRelicById(spec.payloadId) } : {}),
      ...(spec.lootKind === 'consumable'
        ? { droppedConsumableId: spec.payloadId, droppedConsumableCount: spec.count ?? 2 }
        : {}),
    };
    interactables.push(interactable);

    chestRuntimes.push({
      id: spec.id,
      payloadId: spec.payloadId,
      interactable,
      lidPivot,
      beacon,
      lightSource,
      opened: false,
      openProgress: 0,
    });
  }
}

// ---------------------------------------------------------------------------
// 4D. 9 WORLD-PLACED WEAPONS (Refined subtle moonlight halo shimmerBeam)
// ---------------------------------------------------------------------------

export function buildWorldWeapons(ctx: WorldBuildContext): void {
  const {
    scene,
    terrain,
    mats,
    interactables,
    lightSources,
    weaponRuntimes,
    addCircleCollider,
  } = ctx;

  for (let i = 0; i < WORLD_WEAPON_SPECS.length; i++) {
    const spec = WORLD_WEAPON_SPECS[i]!;
    const weaponDef = getWeaponById(spec.weaponId);
    const y = Math.max(terrain.getHeight(spec.x, spec.z), WATER_LEVEL + 0.35);
    const biome = terrain.getBiome(spec.x, spec.z);

    const pedestalGroup = new THREE.Group();
    pedestalGroup.position.set(spec.x, y, spec.z);

    let weaponMountY = 1.05;
    switch (spec.propStyle) {
      case 'chopping_block': {
        const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.66, 0.95, 7), mats.woodPlank);
        stump.position.y = 0.35;
        pedestalGroup.add(stump);
        weaponMountY = 0.92;
        break;
      }
      case 'wagon': {
        const crate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.72, 0.95), mats.woodPlank);
        crate.position.y = 0.32;
        crate.rotation.y = 0.35;
        pedestalGroup.add(crate);
        weaponMountY = 0.85;
        break;
      }
      case 'waystone': {
        const waystone = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.3, 0.65), mats.mossStone);
        waystone.position.set(-0.45, 1.0, -0.35);
        waystone.rotation.z = 0.08;
        pedestalGroup.add(waystone);
        const helm = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), mats.rustIron);
        helm.position.set(0.35, 0.24, 0.25);
        pedestalGroup.add(helm);
        weaponMountY = 1.15;
        break;
      }
      case 'altar': {
        const step = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.45, 2.2), mats.stone);
        step.position.y = 0.15;
        pedestalGroup.add(step);
        const table = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.15, 1.3), mats.darkStone);
        table.position.y = 0.85;
        pedestalGroup.add(table);
        const cloth = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 1.45), mats.crimsonCloth);
        cloth.position.y = 1.44;
        pedestalGroup.add(cloth);
        weaponMountY = 1.68;
        break;
      }
      case 'sarcophagus': {
        const bier = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.05, 2.7), mats.mossStone);
        bier.position.y = 0.48;
        pedestalGroup.add(bier);
        weaponMountY = 1.2;
        break;
      }
      case 'bog_stump': {
        const bogStone = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.45, 1.1, 7), mats.mossStone);
        bogStone.position.y = 0.25;
        pedestalGroup.add(bogStone);
        weaponMountY = 0.98;
        break;
      }
      case 'memorial': {
        const slab = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.75, 1.3), mats.stone);
        slab.position.y = 0.3;
        pedestalGroup.add(slab);
        const bannerPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 3.6, 5), mats.iron);
        bannerPole.position.set(-0.75, 1.8, -0.35);
        bannerPole.rotation.z = 0.18;
        pedestalGroup.add(bannerPole);
        weaponMountY = 1.05;
        break;
      }
      case 'war_monolith': {
        const mono = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 0), mats.obsidian);
        mono.scale.set(1.1, 0.85, 1.0);
        mono.position.y = 0.45;
        pedestalGroup.add(mono);
        weaponMountY = 1.05;
        break;
      }
      default: {
        const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.1, 0.95, 6), mats.darkStone);
        plinth.position.y = 0.35;
        pedestalGroup.add(plinth);
        weaponMountY = 0.98;
        break;
      }
    }

    const weaponGroup = new THREE.Group();
    weaponGroup.position.y = weaponMountY;
    const weaponMesh = weaponDef ? buildWeaponMesh(weaponDef) : new THREE.Group();
    weaponMesh.scale.setScalar(1.38);
    weaponMesh.rotation.set(
      Math.PI + (spec.tiltX ?? 0.12),
      i * 0.85,
      spec.tiltZ ?? 0.18
    );
    weaponGroup.add(weaponMesh);
    pedestalGroup.add(weaponGroup);

    const accentHex = weaponDef ? weaponDef.accentColor : 0x9ecbff;
    const rarity: ItemRarity = weaponDef ? weaponDef.rarity : 'uncommon';

    // Refined subtle moonlight halo (height 2.4, rTop 0.06, rBot 0.24, opacity 0.16)
    const shimmerBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.24, 2.4, 7, 1, true),
      new THREE.MeshBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    shimmerBeam.position.y = weaponMountY + 0.9;
    pedestalGroup.add(shimmerBeam);

    const shimmerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.75, 0.04, 5, 14),
      new THREE.MeshBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    shimmerRing.rotation.x = Math.PI * 0.5;
    shimmerRing.position.y = weaponMountY + 0.3;
    pedestalGroup.add(shimmerRing);

    scene.add(pedestalGroup);
    addCircleCollider(spec.x, spec.z, 0.72, `wweapon_${spec.weaponId}`);

    const lightSource: DynamicLightSource = {
      id: `light_weapon_${spec.weaponId}`,
      position: new THREE.Vector3(spec.x, y + 2.1, spec.z),
      color: accentHex,
      baseIntensity: 6.5,
      distance: 13,
      flickerAmp: 0.14,
      flickerSpeed: 2.2,
      phase: i * 1.1,
      priority: 0.85,
      active: true,
    };
    lightSources.push(lightSource);

    const interactId = `world_weapon_${spec.weaponId}`;
    const interactable: InteractablePoint = {
      id: interactId,
      type: 'world_weapon',
      label: weaponDef ? weaponDef.name : spec.weaponId,
      sublabel: 'Claim Relic Armament',
      position: new THREE.Vector3(spec.x, y, spec.z),
      radius: 3.3,
      used: false,
      biome,
      payloadId: spec.weaponId,
      rarity,
      mesh: pedestalGroup,
    };
    interactables.push(interactable);

    weaponRuntimes.push({
      id: interactId,
      weaponId: spec.weaponId,
      interactable,
      weaponGroup,
      shimmerBeam,
      shimmerRing,
      lightSource,
      collected: false,
      baseY: weaponMountY,
      phase: i * 1.1,
    });
  }
}
