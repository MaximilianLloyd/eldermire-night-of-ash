"""
ELDERMIRE: NIGHT OF ASH — Blender PS1/PS2 Low-Poly Asset Generator
------------------------------------------------------------------
Run with:
    blender --background --python scripts/generate_blender_models.py

Exports low-poly triangulated, flat-shaded PS1/PS2 gothic .glb assets directly
into public/models/ so the Three.js runtime automatically loads and enhances
them with PS1 vertex snapping and dithering.
"""

import math
import os
import sys

try:
    import bpy
    import bmesh
except ImportError:
    print("This script must be run inside Blender: blender --background --python scripts/generate_blender_models.py")
    sys.exit(1)

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT_DIR, "public", "models")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, metallic=0.2, roughness=0.85, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
        if emission is not None and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = emission
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def finalize_ps1_mesh(obj, mat):
    obj.data.materials.append(mat)
    # Triangulate & flat-shade for crisp PS1/PS2 low-poly facets
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    for f in bm.faces:
        f.smooth = False
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def add_box(name, loc, scale, rot=(0, 0, 0), mat=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    if mat:
        finalize_ps1_mesh(obj, mat)
    return obj


def add_cyl(name, loc, radius1, radius2, depth, verts=7, rot=(0, 0, 0), mat=None):
    bpy.ops.mesh.primitive_cone_add(
        vertices=verts,
        radius1=radius1,
        radius2=radius2,
        depth=depth,
        location=loc,
        rotation=rot,
    )
    obj = bpy.context.active_object
    obj.name = name
    if mat:
        finalize_ps1_mesh(obj, mat)
    return obj


def export_glb(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
    )
    print(f"[ELDERMIRE] Exported {path}")


def build_cursed_knight_helm():
    clear_scene()
    iron = make_mat("CursedIron", (0.14, 0.15, 0.18, 1.0), metallic=0.65, roughness=0.55)
    trim = make_mat("AntiqueBronze", (0.34, 0.27, 0.18, 1.0), metallic=0.75, roughness=0.5)
    eyes = make_mat(
        "SpectralEyes",
        (0.45, 0.95, 0.88, 1.0),
        metallic=0.0,
        roughness=0.2,
        emission=(0.35, 0.95, 0.88, 1.0),
        emission_strength=3.0,
    )
    # Greathelm core
    add_cyl("HelmCrown", (0, 0, 0.05), 0.17, 0.14, 0.34, verts=8, mat=iron)
    add_box("FaceplateRidge", (0, -0.15, 0.03), (0.04, 0.06, 0.28), mat=trim)
    add_box("VisorBrow", (0, -0.14, 0.11), (0.26, 0.07, 0.05), mat=trim)
    # Spectral eye slits
    add_box("EyeLeft", (-0.06, -0.165, 0.075), (0.06, 0.02, 0.022), mat=eyes)
    add_box("EyeRight", (0.06, -0.165, 0.075), (0.06, 0.02, 0.022), mat=eyes)
    # Curved ancient cursed horns
    for side in (-1, 1):
        add_cyl(
            f"HornBase_{side}",
            (side * 0.17, 0.0, 0.17),
            0.045,
            0.028,
            0.18,
            verts=6,
            rot=(0.15, side * -0.85, 0),
            mat=trim,
        )
        add_cyl(
            f"HornTip_{side}",
            (side * 0.27, -0.04, 0.29),
            0.028,
            0.006,
            0.20,
            verts=6,
            rot=(0.45, side * -0.35, 0),
            mat=iron,
        )
    export_glb("cursed_knight_helm.glb")


def build_knight_statue():
    clear_scene()
    stone = make_mat("MossStone", (0.22, 0.25, 0.23, 1.0), metallic=0.05, roughness=0.95)
    rune = make_mat(
        "RuneGlow",
        (0.4, 0.85, 0.78, 1.0),
        emission=(0.3, 0.8, 0.72, 1.0),
        emission_strength=1.8,
    )
    # Pedestal
    add_box("PlinthBase", (0, 0, 0.35), (2.2, 2.2, 0.7), mat=stone)
    add_box("PlinthTop", (0, 0, 0.85), (1.7, 1.7, 0.3), mat=stone)
    # Cloaked knight statue torso & legs
    add_cyl("Robes", (0, 0, 1.8), 0.72, 0.45, 1.6, verts=7, mat=stone)
    add_box("Shoulders", (0, 0, 2.75), (1.25, 0.55, 0.48), mat=stone)
    add_cyl("Helm", (0, 0, 3.3), 0.26, 0.20, 0.52, verts=7, mat=stone)
    # Great sword planted before the statue
    add_box("StatueBlade", (0, -0.48, 1.95), (0.14, 0.05, 1.95), mat=stone)
    add_box("StatueGuard", (0, -0.48, 2.85), (0.62, 0.1, 0.1), mat=stone)
    add_box("StatueRune", (0, -0.52, 2.1), (0.04, 0.02, 0.9), mat=rune)
    export_glb("knight_statue.glb")


def build_gothic_shrine():
    clear_scene()
    stone = make_mat("ShrineBasalt", (0.16, 0.17, 0.19, 1.0), metallic=0.1, roughness=0.9)
    iron = make_mat("ShrineIron", (0.24, 0.2, 0.18, 1.0), metallic=0.7, roughness=0.6)
    add_cyl("BaseStep", (0, 0, 0.18), 1.35, 1.15, 0.36, verts=8, mat=stone)
    add_cyl("Pedestal", (0, 0, 0.72), 0.52, 0.38, 0.75, verts=6, mat=stone)
    add_cyl("Bowl", (0, 0, 1.25), 0.42, 0.72, 0.38, verts=8, mat=iron)
    for i in range(4):
        ang = i * (math.pi / 2) + math.pi / 4
        add_box(
            f"Claw_{i}",
            (math.cos(ang) * 0.65, math.sin(ang) * 0.65, 1.48),
            (0.08, 0.08, 0.42),
            rot=(math.sin(ang) * 0.3, -math.cos(ang) * 0.3, ang),
            mat=iron,
        )
    export_glb("gothic_shrine.glb")


def build_ashen_greatsword():
    clear_scene()
    obsidian = make_mat("ObsidianSteel", (0.1, 0.09, 0.11, 1.0), metallic=0.8, roughness=0.35)
    ember = make_mat(
        "AshenEmber",
        (1.0, 0.38, 0.12, 1.0),
        emission=(1.0, 0.35, 0.08, 1.0),
        emission_strength=3.5,
    )
    bronze = make_mat("CinderBronze", (0.38, 0.26, 0.15, 1.0), metallic=0.8, roughness=0.45)
    # Grip oriented along +Z in Blender (exports to +Y in glTF Y-up)
    add_cyl("Grip", (0, 0, 0.0), 0.032, 0.035, 0.42, verts=6, mat=bronze)
    add_cyl("Pommel", (0, 0, -0.25), 0.065, 0.04, 0.1, verts=6, mat=bronze)
    add_box("Crossguard", (0, 0, 0.24), (0.58, 0.09, 0.08), mat=bronze)
    add_box("BladeCore", (0, 0, 1.15), (0.18, 0.045, 1.75), mat=obsidian)
    add_cyl("BladeTip", (0, 0, 2.18), 0.11, 0.004, 0.36, verts=4, rot=(0, 0, math.pi / 4), mat=obsidian)
    add_box("EmberFuller", (0, 0, 1.1), (0.045, 0.055, 1.55), mat=ember)
    export_glb("weapon_ashen_greatsword.glb")


if __name__ == "__main__":
    build_cursed_knight_helm()
    build_knight_statue()
    build_gothic_shrine()
    build_ashen_greatsword()
    print("[ELDERMIRE] All Blender PS1/PS2 models exported successfully.")
