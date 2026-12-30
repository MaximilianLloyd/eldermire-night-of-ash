import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { applyPS1Material } from './postprocess';

const loader = new GLTFLoader();
const loadedTemplates = new Map<string, THREE.Group>();
const inFlight = new Map<string, Promise<THREE.Group | null>>();

export const HERO_MODEL_NAMES = [
  'cursed_knight_helm',
  'knight_shield',
  'cursed_lantern',
  'boss_sovereign_helm',
  'boss_werewolf_head',
  'boss_rider_helm',
  'boss_gargoyle_wings',
  'gothic_shrine',
  'elder_obelisk',
  'gothic_chest',
  'gothic_monolith',
  'knight_statue',
  'prop_crate',
  'prop_barrel',
  'prop_urn',
  'prop_anvil',
  'prop_gothic_arch',
  'prop_gallows_cage',
  'prop_lantern_post',
  'prop_tombstone',
  'prop_iron_gate',
  'prop_brazier',
  'prop_cauldron',
  'weapon_oathbreaker',
  'weapon_ashen_greatsword',
  'weapon_witch_scythe',
  'weapon_gallows_greataxe',
  'weapon_pale_crescent',
  'weapon_obsidian_maul',
  'weapon_mire_spear',
  'weapon_blood_katana',
  'weapon_moon_halberd',
  'weapon_sunbane_flail',
  'weapon_cinder_twinblade',
  'weapon_crypt_warhammer',
  'weapon_soul_rapier',
] as const;

export const WEAPON_TO_GLB: Record<string, string> = {
  cursed_iron_longsword: 'weapon_oathbreaker',
  chapel_silver_blade: 'weapon_soul_rapier',
  barrow_king_broadsword: 'weapon_oathbreaker',
  ashen_sovereign_greatsword: 'weapon_ashen_greatsword',
  drowned_claymore: 'weapon_ashen_greatsword',
  witch_iron_scythe: 'weapon_witch_scythe',
  wraith_soul_edge: 'weapon_cinder_twinblade',
  gallows_greataxe: 'weapon_gallows_greataxe',
  gravekeepers_cleaver: 'weapon_gallows_greataxe',
  woodsmans_hatchet: 'weapon_gallows_greataxe',
  pale_crescent_katana: 'weapon_pale_crescent',
  hunters_falchion: 'weapon_blood_katana',
  obsidian_warhammer: 'weapon_crypt_warhammer',
  briar_root_greatclub: 'weapon_obsidian_maul',
  iron_flanged_mace: 'weapon_sunbane_flail',
  mire_fang_spear: 'weapon_mire_spear',
  mire_lord_glaive: 'weapon_moon_halberd',
  watchmans_halberd: 'weapon_moon_halberd',
  abyssal_stiletto: 'weapon_soul_rapier',
  bone_kris: 'weapon_blood_katana',
};

function patchModelMaterials(root: THREE.Group, jitterScale: number): void {
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      const patchMat = (mat: THREE.Material) => {
        if ('flatShading' in mat) {
          (mat as THREE.MeshStandardMaterial).flatShading = true;
        }
        applyPS1Material(mat, jitterScale);
        mat.needsUpdate = true;
      };
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => {
          const cloned = m.clone();
          patchMat(cloned);
          return cloned;
        });
      } else if (mesh.material) {
        const cloned = mesh.material.clone();
        patchMat(cloned);
        mesh.material = cloned;
      }
    }
  });
}

/**
 * Loads a Sculta/Blender-exported PS1/PS2 .glb asset from `public/models/<name>.glb`.
 * Applies PS1 vertex snapping and flat shading to all child meshes.
 * Returns null gracefully if unavailable so procedural fallbacks remain seamless.
 */
export function loadOptionalModel(name: string, jitterScale = 0.8): Promise<THREE.Group | null> {
  const existing = loadedTemplates.get(name);
  if (existing) {
    return Promise.resolve(clonePatched(existing, jitterScale));
  }

  let promise = inFlight.get(name);
  if (!promise) {
    const url = `./models/${name}.glb`;
    promise = new Promise<THREE.Group | null>((resolve) => {
      loader.load(
        url,
        (gltf) => {
          const root = gltf.scene;
          loadedTemplates.set(name, root);
          resolve(root);
        },
        undefined,
        () => resolve(null)
      );
    });
    inFlight.set(name, promise);
  }

  return promise.then((tpl) => (tpl ? clonePatched(tpl, jitterScale) : null));
}

function clonePatched(template: THREE.Group, jitterScale: number): THREE.Group {
  const clone = template.clone(true);
  patchModelMaterials(clone, jitterScale);
  return clone;
}

/**
 * Preloads all Sculta-built .glb hero models in parallel during boot.
 */
export async function preloadHeroModels(): Promise<void> {
  await Promise.all(HERO_MODEL_NAMES.map((name) => loadOptionalModel(name, 0.8)));
}

/**
 * Synchronous clone getter once `preloadHeroModels()` has resolved.
 */
export function getPreloadedModel(name: string, jitterScale = 0.8): THREE.Group | null {
  const tpl = loadedTemplates.get(name);
  return tpl ? clonePatched(tpl, jitterScale) : null;
}

/**
 * Helper to swap a procedural placeholder's children with a preloaded Sculta GLB if available.
 */
export function upgradeWithScultaWeapon(
  baseId: string,
  accentColor?: number,
  jitterScale = 0.85
): THREE.Group | null {
  const modelName = WEAPON_TO_GLB[baseId];
  if (!modelName) return null;
  const grp = getPreloadedModel(modelName, jitterScale);
  if (!grp) return null;

  // Tint emissive parts if this weapon variant uses a custom accent color
  if (accentColor !== undefined) {
    grp.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat && mat.emissive && mat.emissive.getHex() !== 0x000000) {
          mat.emissive.setHex(accentColor);
          mat.color.setHex(accentColor);
        }
      }
    });
  }
  return grp;
}
