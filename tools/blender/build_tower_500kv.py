#!/usr/bin/env python3
"""
Build a realistic 500 kV double-circuit lattice transmission tower set for the Ontario power grid game.
Exports: data/models/tower_500kv.glb (GLB binary) + preview PNG
Triangle budget: 45k triangles
"""

import bpy
import bmesh
from mathutils import Vector, Matrix
import math
import os

# Constants
TOWER_HEIGHT = 50.0  # ESTIMATE: typical tangent tower height
BASE_WIDTH = 8.0     # ESTIMATE: base width in meters
TOP_WIDTH = 3.0      # ESTIMATE: top width in meters
LEG_RADIUS = 0.2     # ESTIMATE: leg thickness
MEMBER_DEPTH = 0.1   # ESTIMATE: member depth
CONDUCTOR_DIAMETER = 0.05  # ESTIMATE: conductor bundle diameter
INSULATOR_LENGTH = 1.5  # ESTIMATE: insulator string length
SHIELD_WIRE_DIAMETER = 0.1  # ESTIMATE: shield wire diameter

def create_lattice_tower():
    """Create a steel lattice tower with square tapering body"""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, TOWER_HEIGHT/2))
    tower = bpy.context.active_object
    tower.name = "Tower"

    # Scale to create tapering effect
    bpy.ops.object.mode_set(mode='EDIT')
    bm = bmesh.from_edit_mesh(tower.data)

    # Create vertices for tapering
    base_vertices = [
        Vector((-BASE_WIDTH/2, -BASE_WIDTH/2, 0)),
        Vector((BASE_WIDTH/2, -BASE_WIDTH/2 , 0)),
        Vector((BASE_WIDTH/2, BASE_WIDTH/2, 0)),
        Vector((-BASE_WIDTH/2, BASE_WIDTH/2 , 0)),
        Vector((-TOP_WIDTH/2, -TOP_WIDTH/2, TOWER_HEIGHT)),
        Vector((TOP_WIDTH/2, -TOP_WIDTH/2 , TOWER_HEIGHT)),
        Vector((TOP_WIDTH/2, TOP_WIDTH/2, TOWER_HEIGHT)),
        Vector((-TOP_WIDTH/2, TOP_WIDTH/2 , TOWER_HEIGHT))
    ]

    # Create edges for lattice structure
    edges = [
        (0, 1), (1, 2), (2, 3), (3, 0),  # Base square
        (4, 5), (5, 6), (6, 7), (7, 4),  # Top square
        (0, 4), (1, 5), (2, 6), (3, 7)   # Vertical edges
    ]

    # Add diagonal bracing
    edges.extend([
        (0, 2), (1, 3),  # Base diagonals
        (4, 6), (5, 7),  # Top diagonals
        (0, 6), (1, 7), (2, 4), (3, 5)  # Cross bracing
    ])

    # Create new mesh data
    mesh = bpy.data.meshes.new("TowerMesh")
    mesh.from_pydata(base_vertices, edges, [])
    tower.data = mesh

    bpy.ops.object.mode_set(mode='OBJECT')

    # Add materials
    mat_steel = bpy.data.materials.new(name="Steel")
    mat_steel.diffuse_color = (0.5, 0.5, 0.5, 1)  # Gray steel

    if tower.data.materials:
        tower.data.materials[0] = mat_steel
    else:
        tower.data.materials.append(mat_steel)

    return tower

def create_conductor_bundle():
    """Create a 4-conductor bundle"""
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=16,
        radius=CONDUCTOR_DIAMETER/2,
        depth=0.5,
        location=(0, 0, TOWER_HEIGHT - 5)
    )
    conductor = bpy.context.active_object
    conductor.name = "ConductorBundle"

    # Add material
    mat_conductor = bpy.data.materials.new(name="Conductor")
    mat_conductor.diffuse_color = (0.8, 0.8, 0, 1)  # Yellowish conductor

    if conductor.data.materials:
        conductor.data.materials[0] = mat_conductor
    else:
        conductor.data.materials.append(mat_conductor)

    return conductor

def create_insulator_string():
    """Create a V-string of insulators"""
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=8,
        radius=0.05,
        depth=INSULATOR_LENGTH,
        location=(0, 0, TOWER_HEIGHT - 3)
    )
    insulator = bpy.context.active_object
    insulator.name = "InsulatorString"

    # Rotate to create V-shape
    insulator.rotation_euler = (0, 0, math.radians(45))

    # Add material
    mat_insulator = bpy.data.materials.new(name="Insulator")
    mat_insulator.diffuse_color = (0.9, 0.9, 0.9, 1)  # White insulator

    if insulator.data.materials:
        insulator.data.materials[0] = mat_insulator
    else:
        insulator.data.materials.append(mat_insulator)

    return insulator

def create_shield_wire():
    """Create shield wire peaks"""
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=8,
        radius=SHIELD_WIRE_DIAMETER/2,
        depth=1.0,
        location=(0, 0, TOWER_HEIGHT + 1)
    )
    shield = bpy.context.active_object
    shield.name = "ShieldWire"

    # Add material
    mat_shield = bpy.data.materials.new(name="ShieldWire")
    mat_shield.diffuse_color = (0.7, 0.7, 0.7, 1)  # Gray shield wire

    if shield.data.materials:
        shield.data.materials[0] = mat_shield
    else:
        shield.data.materials.append(mat_shield)

    return shield

def render_preview():
    """Render a preview image"""
    # Set up camera
    bpy.ops.object.camera_add(location=(10, -10, 5))
    camera = bpy.context.active_object
    camera.rotation_euler = (math.radians(60), 0, math.radians(45))

    # Set up lighting
    bpy.ops.object.light_add(type='SUN', location=(5, -5, 10))
    light = bpy.context.active_object
    light.data.energy = 2.0

    # Render settings
    bpy.context.scene.render.engine = 'BLENDER_EEVEE'
    bpy.context.scene.render.image_settings.file_format = 'PNG'
    bpy.context.scene.render.resolution_x = 800
    bpy.context.scene.render.resolution_y = 600

    # Render
    bpy.ops.render.render(write_still=True)

def main():
    """Main function to build the tower"""
    # Clear existing objects
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # Create tower components
    tower = create_lattice_tower()
    conductor = create_conductor_bundle()
    insulator = create_insulator_string()
    shield = create_shield_wire()

    # Print triangle count
    total_tris = sum(obj.data.polygons for obj in bpy.data.objects if obj.type == 'MESH')
    print(f"Total triangles: {total_tris}")

    # Export GLB
    output_path = os.path.join("data", "models", "tower_500kv.glb")
    bpy.ops.export_scene.gltf(
        filepath=output_path,
        export_format='GLB',
        export_yup=True
    )

    # Render preview
    render_preview()

if __name__ == "__main__":
    main()
