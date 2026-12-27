import argparse
import math
import os
import sys
import bmesh  # Import bmesh module
import bpy
from mathutils import Vector, Euler

def _nig_safe_link(objs, obj):
    if obj is None:
        return None
    try:
        if obj.name in objs:
            return None
    except Exception:
        pass
    try:
        return objs.link(obj)
    except RuntimeError as e:
        if "already in collection" in str(e).lower():
            return None
        raise


def _nig_safe_unlink(objs, obj):
    if obj is None:
        return None
    try:
        if obj.name not in objs:
            return None
    except Exception:
        pass
    try:
        return objs.unlink(obj)
    except RuntimeError as e:
        if "not in collection" in str(e).lower():
            return None
        raise


# Import the kit functions
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import (
    reset_scene,
    parse_args,
    mat,
    box,
    cyl,
    pipe,
    valve,
    vessel_v,
    vessel_h,
    tank,
    bund,
    metal_building,
    pipe_rack,
    fence,
    gravel_pad,
    stack,
    light_pole,
    join_by_material,
    tri_count,
    export_glb,
    render_preview,
)

def create_wind_turbine():
    """Create a realistic 3-blade upwind wind turbine."""
    # ESTIMATE: Dimensions based on typical 2-3 MW turbines in Ontario
    # Tower: 95 m hub height, 3.5 m diameter at base, 2.5 m at top
    tower_height = 95.0
    tower_base_radius = 1.75
    tower_top_radius = 1.25

    # Nacelle: 25 m long, 4 m diameter
    nacelle_length = 25.0
    nacelle_radius = 2.0

    # Blades: 55 m long, tapered from 3.5 m to 1.0 m, with twist
    blade_length = 55.0
    blade_root_radius = 1.75
    blade_tip_radius = 0.5

    # Create tower (tubular)
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=32,
        radius=tower_base_radius,
        depth=tower_height,
        location=(0, 0, tower_height / 2)
    )
    tower = bpy.context.active_object
    tower.name = "tower"
    tower.rotation_mode = 'QUATERNION'
    tower.rotation_quaternion = Vector((1, 0, 0)).to_track_quat('Z', 'Y')
    tower.data.materials.clear()
    tower.data.materials.append(mat("steel_grey"))

    # Create nacelle (cylinder with spinner)
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=32,
        radius=nacelle_radius,
        depth=nacelle_length,
        location=(0, 0, tower_height + nacelle_length / 2)
    )
    nacelle = bpy.context.active_object
    nacelle.name = "nacelle"
    nacelle.rotation_mode = 'QUATERNION'
    nacelle.rotation_quaternion = Vector((1, 0, 0)).to_track_quat('Z', 'Y')
    nacelle.data.materials.clear()
    nacelle.data.materials.append(mat("steel_grey"))

    # Create spinner (hemisphere on top of nacelle)
    bpy.ops.mesh.primitive_uv_sphere_add(
        radius=nacelle_radius,
        location=(0, 0, tower_height + nacelle_length + nacelle_radius)
    )
    spinner = bpy.context.active_object
    spinner.name = "spinner"
    spinner.scale.z = 0.5  # Flatten to hemisphere
    spinner.data.materials.clear()
    spinner.data.materials.append(mat("steel_grey"))

    # Create rotor (empty object to hold blades and nacelle)
    bpy.ops.object.add()
    rotor = bpy.context.active_object
    rotor.name = "rotor"
    rotor.location = (0, 0, tower_height + nacelle_length / 2)

    # Parent nacelle and spinner to rotor
    nacelle.parent = rotor
    spinner.parent = rotor

    # Create 3 blades with realistic taper and twist
    for i in range(3):
        angle = i * 2 * math.pi / 3

        # Create blade as a mesh with taper and twist
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=32,
            radius=blade_root_radius,
            depth=blade_length,
            location=(0, 0, 0)
        )
        blade = bpy.context.active_object
        blade.name = f"blade_{i}"

        # Apply taper (reduce radius along length)
        bmesh_obj = bmesh.new()
        bmesh_obj.from_mesh(blade.data)
        for v in bmesh_obj.verts:
            # Scale radius based on position along blade
            z_pos = v.co.z
            taper_factor = 1.0 - (z_pos / blade_length) * 0.7  # 70% taper
            v.co.x *= taper_factor
            v.co.y *= taper_factor
        bmesh_obj.to_mesh(blade.data)
        bmesh_obj.free()

        # Apply twist (rotate blade along length)
        for v in blade.data.vertices:
            z_pos = v.co.z
            twist_angle = (z_pos / blade_length) * (math.pi / 4)  # 45 degree twist
            v.co.rotate(Euler((0, 0, twist_angle)))

        # Position and orient blade
        blade.location = (
            blade_length * math.cos(angle),
            blade_length * math.sin(angle),
            tower_height + nacelle_length / 2
        )
        blade.rotation_mode = 'QUATERNION'
        blade.rotation_quaternion = Vector((math.cos(angle), math.sin(angle), 0)).to_track_quat('Z', 'Y')

        blade.data.materials.clear()
        blade.data.materials.append(mat("pipe_yellow"))

        # Parent blade to rotor
        blade.parent = rotor

def move_to_collection(obj, collection_name):
    """Move an object to a specific collection."""
    # Get or create the collection
    if collection_name not in bpy.data.collections:
        col = bpy.data.collections.new(collection_name)
        bpy.context.scene.collection.children.link(col)
    else:
        col = bpy.data.collections[collection_name]

    # Move object to collection
    for c in obj.users_collection:
        _nig_safe_unlink(c.objects, obj)
    _nig_safe_link(col.objects, obj)

def create_substation():
    """Create a small wind farm collector substation."""
    # ESTIMATE: Dimensions based on typical substations
    # Transformer: 4 m x 3 m x 3 m
    transformer_size = (4.0, 3.0, 3.0)

    # Dead-end structure: 6 m tall, 4 m wide, 3 m deep
    structure_size = (4.0, 3.0, 6.0)

    # Control building: 6 m x 4 m x 3 m
    building_size = (6.0, 4.0, 3.0)

    # Fence: 20 m x 20 m, 2.4 m tall
    fence_size = (20.0, 20.0, 2.4)

    # Create substation collection
    substation_col = bpy.data.collections.new("substation")
    bpy.context.scene.collection.children.link(substation_col)

    # Create transformer
    bpy.ops.mesh.primitive_cube_add(
        size=1.0,
        location=(0, -5, transformer_size[2] / 2),
        scale=transformer_size
    )
    transformer = bpy.context.active_object
    transformer.name = "transformer"
    transformer.data.materials.clear()
    transformer.data.materials.append(mat("steel_grey"))
    move_to_collection(transformer, "substation")

    # Create dead-end structure (simplified as box)
    bpy.ops.mesh.primitive_cube_add(
        size=1.0,
        location=(0, 0, structure_size[2] / 2),
        scale=structure_size
    )
    structure = bpy.context.active_object
    structure.name = "structure"
    structure.data.materials.clear()
    structure.data.materials.append(mat("steel_grey"))
    move_to_collection(structure, "substation")

    # Create control building
    bpy.ops.mesh.primitive_cube_add(
        size=1.0,
        location=(0, 5, building_size[2] / 2),
        scale=building_size
    )
    building = bpy.context.active_object
    building.name = "building"
    building.data.materials.clear()
    building.data.materials.append(mat("cladding_beige"))
    move_to_collection(building, "substation")

    # Create fence
    fence("fence", fence_size[0], fence_size[1], fence_size[2])

def main():
    reset_scene()

    # Create wind turbine
    create_wind_turbine()

    # Create substation
    create_substation()

    # Join meshes by material to reduce draw calls
    join_by_material("wind_turbine")
    join_by_material("substation")

    # Print triangle count
    print(f"Total triangles: {tri_count()}")

    # Parse arguments and export
    args = parse_args()
    export_glb(args.out)
    if args.preview:
        # Add a camera before rendering a preview
        bpy.ops.object.camera_add(location=(0, 0, 10), rotation=(math.pi / 4, 0, 0))
        render_preview(args.preview)

if __name__ == "__main__":
    main()
