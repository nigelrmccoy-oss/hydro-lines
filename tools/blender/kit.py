import argparse
import math
import os
import random
import sys
from typing import List, Optional, Tuple

import bpy
import bmesh
from mathutils import Vector

# ESTIMATE: Default material properties
MATERIALS = {
    "concrete": {"base_color": (0.6, 0.6, 0.6), "roughness": 0.9},
    "gravel": {"base_color": (0.5, 0.45, 0.35), "roughness": 1.0},
    "asphalt": {"base_color": (0.1, 0.1, 0.1), "roughness": 0.8},
    "grass": {"base_color": (0.2, 0.4, 0.2), "roughness": 0.7},
    "steel_white": {"base_color": (0.9, 0.9, 0.85), "roughness": 0.5},
    "steel_grey": {"base_color": (0.4, 0.4, 0.4), "roughness": 0.3},
    "pipe_yellow": {"base_color": (1.0, 0.8, 0.0), "roughness": 0.2},
    "pipe_grey": {"base_color": (0.5, 0.5, 0.5), "roughness": 0.3},
    "rust": {"base_color": (0.4, 0.1, 0.1), "roughness": 0.8},
    "safety_yellow": {"base_color": (1.0, 0.8, 0.0), "roughness": 0.2},
    "cladding_beige": {"base_color": (0.7, 0.6, 0.5), "roughness": 0.4},
    "cladding_blue": {"base_color": (0.3, 0.4, 0.6), "roughness": 0.3},
    "roof_grey": {"base_color": (0.5, 0.5, 0.5), "roughness": 0.6},
    "glass_dark": {"base_color": (0.2, 0.2, 0.3), "roughness": 0.1, "transmission": 0.8},
    "fence": {"base_color": (0.5, 0.5, 0.6), "roughness": 0.4},
    "insulation_silver": {"base_color": (0.7, 0.7, 0.8), "roughness": 0.2},
}

def reset_scene():
    """Reset Blender scene to a clean state."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'
    bpy.context.scene.unit_settings.scale_length = 1.0

def parse_args():
    """Parse command line arguments after '--'."""
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', required=True, help='Output GLB path')
    parser.add_argument('--preview', help='Preview PNG path (optional)')
    parser.add_argument('--seed', type=int, default=42, help='Random seed')
    args, _ = parser.parse_known_args()
    return args

def mat(name: str):
    """Get or create a material by name."""
    if name not in bpy.data.materials:
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get('Principled BSDF')
        if bsdf:
            props = MATERIALS.get(name, {"base_color": (0.5, 0.5, 0.5), "roughness": 0.5})
            bsdf.inputs['Base Color'].default_value = props["base_color"] + (1.0,)
            bsdf.inputs['Roughness'].default_value = props["roughness"]
            if "transmission" in props:
                bsdf.inputs['Transmission'].default_value = props["transmission"]
    return bpy.data.materials[name]

def box(name: str, size: Tuple[float, float, float], loc: Tuple[float, float, float], mat_name: str):
    """Create a box primitive."""
    bpy.ops.mesh.primitive_cube_add(size=size, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.clear()
    obj.data.materials.append(mat(mat_name))
    return obj

def cyl(name: str, r: float, h: float, loc: Tuple[float, float, float], mat_name: str, verts: int = 24):
    """Create a cylinder primitive."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.clear()
    obj.data.materials.append(mat(mat_name))
    return obj

def pipe(name: str, points: List[Tuple[float, float, float]], r: float, mat_name: str):
    """Create a pipe with elbows at bends."""
    # ESTIMATE: Elbow sphere radius
    elbow_r = r * 1.5
    for i in range(len(points) - 1):
        start, end = points[i], points[i+1]
        direction = Vector(end) - Vector(start)
        length = direction.length
        if length < 0.01:
            continue
        direction.normalize()
        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=r, depth=length, location=(start + end)/2)
        obj = bpy.context.active_object
        obj.name = f"{name}_{i}"
        obj.rotation_mode = 'QUATERNION'
        obj.rotation_quaternion = direction.to_track_quat('Z', 'Y')
        obj.data.materials.clear()
        obj.data.materials.append(mat(mat_name))
        # Add elbow spheres at bends
        if i > 0 and i < len(points) - 2:
            prev_dir = Vector(points[i]) - Vector(points[i-1])
            next_dir = Vector(points[i+1]) - Vector(points[i])
            if prev_dir.length > 0.01 and next_dir.length > 0.01:
                prev_dir.normalize()
                next_dir.normalize()
                elbow_loc = points[i]
                bpy.ops.mesh.primitive_uv_sphere_add(radius=elbow_r, location=elbow_loc)
                obj = bpy.context.active_object
                obj.name = f"{name}_elbow_{i}"
                obj.data.materials.clear()
                obj.data.materials.append(mat(mat_name))

def valve(loc: Tuple[float, float, float], r: float, axis: str):
    """Create a valve with body and handwheel."""
    # ESTIMATE: Valve dimensions
    body_h = r * 2
    handwheel_r = r * 1.5
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=r, depth=body_h, location=loc)
    body = bpy.context.active_object
    body.name = "valve_body"
    body.data.materials.clear()
    body.data.materials.append(mat("steel_grey"))
    # Handwheel
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=handwheel_r, depth=0.1, location=(loc[0], loc[1], loc[2] + body_h/2))
    handwheel = bpy.context.active_object
    handwheel.name = "valve_handwheel"
    handwheel.data.materials.clear()
    handwheel.data.materials.append(mat("steel_grey"))
    # Spokes
    for i in range(4):
        angle = math.pi * 2 * i / 4
        spoke_loc = (loc[0] + handwheel_r * math.cos(angle), loc[1] + handwheel_r * math.sin(angle), loc[2] + body_h/2)
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.05, depth=0.1, location=spoke_loc)
        spoke = bpy.context.active_object
        spoke.name = f"valve_spoke_{i}"
        spoke.rotation_mode = 'QUATERNION'
        spoke.rotation_quaternion = Vector((math.cos(angle), math.sin(angle), 0)).to_track_quat('Z', 'Y')
        spoke.data.materials.clear()
        spoke.data.materials.append(mat("steel_grey"))

def vessel_v(name: str, r: float, h: float, loc: Tuple[float, float, float]):
    """Create a vertical vessel with elliptical heads."""
    # ESTIMATE: Head dimensions
    head_h = r * 0.5
    # Body
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=r, depth=h - 2*head_h, location=(loc[0], loc[1], loc[2] + head_h))
    body = bpy.context.active_object
    body.name = f"{name}_body"
    body.data.materials.clear()
    body.data.materials.append(mat("steel_grey"))
    # Heads (approximated as spheres)
    for i, z in enumerate([loc[2] - head_h/2, loc[2] + h - head_h/2]):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(loc[0], loc[1], z))
        head = bpy.context.active_object
        head.name = f"{name}_head_{i}"
        head.scale.z = 0.5  # Flatten slightly
        head.data.materials.clear()
        head.data.materials.append(mat("steel_grey"))

def vessel_h(name: str, r: float, l: float, loc: Tuple[float, float, float]):
    """Create a horizontal drum on saddles."""
    # ESTIMATE: Drum dimensions
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=r, depth=l, location=loc)
    drum = bpy.context.active_object
    drum.name = f"{name}_drum"
    drum.rotation_mode = 'QUATERNION'
    drum.rotation_quaternion = Vector((0, 1, 0)).to_track_quat('Z', 'Y')
    drum.data.materials.clear()
    drum.data.materials.append(mat("steel_grey"))
    # Saddles
    for i, x in enumerate([loc[0] - l/2, loc[0] + l/2]):
        saddle_loc = (x, loc[1], loc[2] - r)
        bpy.ops.mesh.primitive_cube_add(size=(r*2, r*2, r/2), location=saddle_loc)
        saddle = bpy.context.active_object
        saddle.name = f"{name}_saddle_{i}"
        saddle.data.materials.clear()
        saddle.data.materials.append(mat("steel_grey"))

def tank(name: str, diameter: float, height: float, loc: Tuple[float, float, float], roof: str = 'floating'):
    """Create a tank with wind girder and spiral stair."""
    r = diameter / 2
    # Shell
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=r, depth=height, location=loc)
    shell = bpy.context.active_object
    shell.name = f"{name}_shell"
    shell.data.materials.clear()
    shell.data.materials.append(mat("steel_grey"))
    # Wind girder ring
    bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=0.1, location=(loc[0], loc[1], loc[2] + height*0.8))
    girder = bpy.context.active_object
    girder.name = f"{name}_girder"
    girder.rotation_mode = 'QUATERNION'
    girder.rotation_quaternion = Vector((1, 0, 0)).to_track_quat('Z', 'Y')
    girder.data.materials.clear()
    girder.data.materials.append(mat("steel_grey"))
    # Roof
    if roof == 'floating':
        bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=r*0.95, depth=0.1, location=(loc[0], loc[1], loc[2] + height))
        roof_obj = bpy.context.active_object
    elif roof == 'cone':
        bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=r*0.95, depth=0.5, location=(loc[0], loc[1], loc[2] + height))
        roof_obj = bpy.context.active_object
    elif roof == 'dome':
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r*0.95, location=(loc[0], loc[1], loc[2] + height))
        roof_obj = bpy.context.active_object
        roof_obj.scale.z = 0.5
    roof_obj.name = f"{name}_roof"
    roof_obj.data.materials.clear()
    roof_obj.data.materials.append(mat("steel_grey"))
    # Spiral stair
    bpy.ops.mesh.primitive_torus_add(major_radius=r*0.8, minor_radius=0.1, location=(loc[0], loc[1], loc[2] + height/2))
    stair = bpy.context.active_object
    stair.name = f"{name}_stair"
    stair.rotation_mode = 'QUATERNION'
    stair.rotation_quaternion = Vector((0, 1, 0)).to_track_quat('Z', 'Y')
    stair.data.materials.clear()
    stair.data.materials.append(mat("steel_grey"))

def bund(name: str, size: Tuple[float, float, float], loc: Tuple[float, float, float], wall_h: float = 1.5):
    """Create a containment berm."""
    w, d, _ = size
    # Floor
    bpy.ops.mesh.primitive_cube_add(size=(w, d, 0.2), location=(loc[0], loc[1], -0.1))
    floor = bpy.context.active_object
    floor.name = f"{name}_floor"
    floor.data.materials.clear()
    floor.data.materials.append(mat("concrete"))
    # Walls
    for i, (x, y) in enumerate([(w/2, 0), (-w/2, 0), (0, d/2), (0, -d/2)]):
        bpy.ops.mesh.primitive_cube_add(size=(w if i < 2 else d, 0.2, wall_h), location=(loc[0] + x, loc[1] + y, wall_h/2))
        wall = bpy.context.active_object
        wall.name = f"{name}_wall_{i}"
        wall.data.materials.clear()
        wall.data.materials.append(mat("concrete"))

def metal_building(name: str, w: float, d: float, h: float, loc: Tuple[float, float, float], mat_name: str):
    """Create a gable-roofed metal building."""
    # Walls
    for i, (x, y) in enumerate([(w/2, 0), (-w/2, 0), (0, d/2), (0, -d/2)]):
        bpy.ops.mesh.primitive_cube_add(size=(w if i < 2 else d, 0.1, h), location=(loc[0] + x, loc[1] + y, h/2))
        wall = bpy.context.active_object
        wall.name = f"{name}_wall_{i}"
        wall.data.materials.clear()
        wall.data.materials.append(mat(mat_name))
    # Roof (gable)
    roof_w = w * 1.1
    roof_d = d + h/12 * 2
    bpy.ops.mesh.primitive_cube_add(size=(roof_w, roof_d, 0.1), location=(loc[0], loc[1] + d/2 - h/24, h + 0.05))
    roof = bpy.context.active_object
    roof.name = f"{name}_roof"
    roof.rotation_mode = 'QUATERNION'
    roof.rotation_quaternion = Vector((1, 0, 0)).to_track_quat('Z', 'Y')
    roof.data.materials.clear()
    roof.data.materials.append(mat(mat_name))
    # Roll-up door
    bpy.ops.mesh.primitive_cube_add(size=(3, 4, 2.5), location=(loc[0] - w/2 + 1.5, loc[1], h/2))
    door = bpy.context.active_object
    door.name = f"{name}_door"
    door.data.materials.clear()
    door.data.materials.append(mat("steel_grey"))
    # Man door
    bpy.ops.mesh.primitive_cube_add(size=(1, 2, 2), location=(loc[0] + w/2 - 0.5, loc[1], h/2))
    mdoor = bpy.context.active_object
    mdoor.name = f"{name}_mdoor"
    mdoor.data.materials.clear()
    mdoor.data.materials.append(mat("steel_grey"))
    # Roof vents
    for i in range(2):
        vent_loc = (loc[0] + (-1 if i == 0 else 1) * (w/2 - 0.5), loc[1], h + 0.1)
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.3, depth=0.2, location=vent_loc)
        vent = bpy.context.active_object
        vent.name = f"{name}_vent_{i}"
        vent.data.materials.clear()
        vent.data.materials.append(mat("steel_grey"))

def pipe_rack(name: str, start: Tuple[float, float, float], end: Tuple[float, float, float], height: float, tiers: int):
    """Create a pipe rack with steel bents."""
    # ESTIMATE: Bent spacing and dimensions
    bent_spacing = 6.0
    bent_w = 0.3
    bent_d = 0.3
    direction = Vector(end) - Vector(start)
    length = direction.length
    num_bents = int(length / bent_spacing) + 1
    for i in range(num_bents):
        t = i / (num_bents - 1) if num_bents > 1 else 0
        loc = start + t * direction
        # Bent posts
        for j in range(2):
            post_loc = (loc[0] + (-1 if j == 0 else 1) * bent_w/2, loc[1], height/2)
            bpy.ops.mesh.primitive_cube_add(size=(bent_w, bent_d, height), location=post_loc)
            post = bpy.context.active_object
            post.name = f"{name}_bent_{i}_post_{j}"
            post.data.materials.clear()
            post.data.materials.append(mat("steel_grey"))
        # Cross beams
        for k in range(tiers):
            beam_h = height * (k + 1) / (tiers + 1)
            bpy.ops.mesh.primitive_cube_add(size=(bent_w*2, bent_d, 0.2), location=(loc[0], loc[1], beam_h))
            beam = bpy.context.active_object
            beam.name = f"{name}_bent_{i}_beam_{k}"
            beam.data.materials.clear()
            beam.data.materials.append(mat("steel_grey"))

def fence(name: str, w: float, d: float, h: float = 2.4):
    """Create a chain-link fence."""
    # ESTIMATE: Post spacing and dimensions
    post_spacing = 3.0
    post_r = 0.05
    num_posts_w = int(w / post_spacing) + 1
    num_posts_d = int(d / post_spacing) + 1
    # Posts
    for i in range(num_posts_w):
        for j in range(num_posts_d):
            x = -w/2 + i * post_spacing
            y = -d/2 + j * post_spacing
            bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=post_r, depth=h, location=(x, y, h/2))
            post = bpy.context.active_object
            post.name = f"{name}_post_{i}_{j}"
            post.data.materials.clear()
            post.data.materials.append(mat("steel_grey"))
    # Mesh (simplified as a plane with transparency)
    bpy.ops.mesh.primitive_plane_add(size=(w, d), location=(0, 0, h/2))
    mesh = bpy.context.active_object
    mesh.name = f"{name}_mesh"
    mesh.scale.z = 0.1
    mesh.data.materials.clear()
    mesh_mat = mat("fence")
    mesh_mat.blend_method = 'BLEND'
    mesh_mat.use_screen_refraction = True
    mesh_mat.transmission_alpha = 0.5
    mesh.data.materials.append(mesh_mat)

def gravel_pad(name: str, w: float, d: float):
    """Create a gravel pad."""
    bpy.ops.mesh.primitive_cube_add(size=(w, d, 0.1), location=(0, 0, 0.05))
    pad = bpy.context.active_object
    pad.name = name
    pad.data.materials.clear()
    pad.data.materials.append(mat("gravel"))

def stack(name: str, r: float, h: float, loc: Tuple[float, float, float]):
    """Create a cylindrical stack."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=r, depth=h, location=loc)
    stack_obj = bpy.context.active_object
    stack_obj.name = name
    stack_obj.data.materials.clear()
    stack_obj.data.materials.append(mat("steel_grey"))
    # ESTIMATE: Stack details (flanges, ladder)
    for i in range(3):
        flange_loc = (loc[0], loc[1], loc[2] + h * (i + 1) / 4)
        bpy.ops.mesh.primitive_torus_add(major_radius=r*1.1, minor_radius=0.1, location=flange_loc)
        flange = bpy.context.active_object
        flange.name = f"{name}_flange_{i}"
        flange.rotation_mode = 'QUATERNION'
        flange.rotation_quaternion = Vector((1, 0, 0)).to_track_quat('Z', 'Y')
        flange.data.materials.clear()
        flange.data.materials.append(mat("steel_grey"))
    # Ladder
    ladder_h = h * 0.8
    bpy.ops.mesh.primitive_cube_add(size=(0.1, 0.1, ladder_h), location=(loc[0] + r*0.9, loc[1], ladder_h/2))
    ladder = bpy.context.active_object
    ladder.name = f"{name}_ladder"
    ladder.data.materials.clear()
    ladder.data.materials.append(mat("steel_grey"))

def light_pole(loc: Tuple[float, float, float]):
    """Create a light pole."""
    # ESTIMATE: Pole dimensions
    pole_h = 6.0
    pole_r = 0.1
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=pole_r, depth=pole_h, location=(loc[0], loc[1], pole_h/2))
    pole = bpy.context.active_object
    pole.name = "light_pole"
    pole.data.materials.clear()
    pole.data.materials.append(mat("steel_grey"))
    # Light fixture
    fixture_loc = (loc[0], loc[1], pole_h + 0.5)
    bpy.ops.mesh.primitive_cube_add(size=(0.5, 0.5, 0.2), location=fixture_loc)
    fixture = bpy.context.active_object
    fixture.name = "light_fixture"
    fixture.data.materials.clear()
    fixture.data.materials.append(mat("steel_grey"))

def join_by_material(collection: str):
    """Join meshes by material to reduce draw calls."""
    # ESTIMATE: Simple implementation - join all objects in the collection
    if collection not in bpy.data.collections:
        return
    col = bpy.data.collections[collection]
    bpy.ops.object.select_all(action='DESELECT')
    for obj in col.objects:
        obj.select_set(True)
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = collection
    return joined

def tri_count():
    """Return total triangle count of all meshes."""
    return sum(len(p.vertices) - 2 for obj in bpy.data.objects if obj.type == 'MESH' for p in obj.data.polygons)

def export_glb(path: str):
    """Export scene as GLB with Y-up."""
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_materials='PRINCIPLED',
        export_colors=True
    )

def render_preview(path: str):
    """Render a preview image with Eevee or Workbench."""
    # Add sun
    bpy.ops.object.light_add(type='SUN', location=(10, -10, 20))
    sun = bpy.context.active_object
    sun.name = "sun"
    sun.data.energy = 5.0
    # Add camera
    bpy.ops.object.camera_add(location=(15, -15, 15), rotation=(math.radians(60), 0, math.radians(-45)))
    cam = bpy.context.active_object
    cam.name = "preview_camera"
    cam.data.lens = 35
    bpy.context.scene.camera = cam
    # Set up render
    scene = bpy.context.scene
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 800
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    # Blender 4.5: BLENDER_EEVEE is now BLENDER_EEVEE_NEXT; Workbench is fast and reliable headless
    scene.render.engine = 'BLENDER_WORKBENCH'
    # Render
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.context.scene.render.filepath = os.path.abspath(path)
    bpy.ops.render.render(write_still=True)
    # Clean up
    bpy.data.objects.remove(sun, do_unlink=True)
    bpy.data.objects.remove(cam, do_unlink=True)

# Initialize random seed from args if available
if '--' in sys.argv:
    idx = sys.argv.index('--')
    if idx + 1 < len(sys.argv):
        try:
            seed = int(sys.argv[idx + 1].split('=')[1])
            random.seed(seed)
        except (IndexError, ValueError):
            pass
