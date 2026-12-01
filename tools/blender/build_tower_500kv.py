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
import sys

# Constants
TOWER_HEIGHT = 50.0  # ESTIMATE: typical tangent tower height
BASE_WIDTH = 8.0     # ESTIMATE: base width in meters
TOP_WIDTH = 3.0      # ESTIMATE: top width in meters
LEG_RADIUS = 0.2     # ESTIMATE: leg thickness
MEMBER_DEPTH = 0.1   # ESTIMATE: member depth
CONDUCTOR_DIAMETER = 0.05  # ESTIMATE: conductor bundle diameter
INSULATOR_LENGTH = 1.5  # ESTIMATE: insulator string length
SHIELD_WIRE_DIAMETER = 0.1  # ESTIMATE: shield wire diameter
SPAN_LENGTH = 400.0  # ESTIMATE: span length in meters


def script_args():
    """Read --out / --preview passed after Blender's '--' separator."""
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = os.path.join("data", "models", "tower_500kv.glb")
    preview = os.path.join("data", "models", "previews", "tower_500kv.png")
    for i in range(len(argv) - 1):
        if argv[i] == "--out":
            out = argv[i + 1]
        elif argv[i] == "--preview":
            preview = argv[i + 1]
    return os.path.abspath(out), os.path.abspath(preview)


def edges_to_members(verts, edges, width):
    """Turn lattice edges into thin square box members (12 tris each) so they export as faces."""
    bm = bmesh.new()
    for a, b in edges:
        p, q = Vector(verts[a]), Vector(verts[b])
        d = q - p
        rot = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        m = Matrix.Translation((p + q) / 2) @ rot @ Matrix.Diagonal((width, width, d.length, 1.0))
        bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    mesh = bpy.data.meshes.new("TowerMesh")
    bm.to_mesh(mesh)
    bm.free()
    return mesh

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
    # Edges alone have no faces and would not export; build them as thin box members
    mesh = edges_to_members(base_vertices, edges, LEG_RADIUS)
    bpy.ops.object.mode_set(mode='OBJECT')
    tower.data = mesh  # assign after leaving Edit Mode, or the edit cube is written back
    tower.location = (0, 0, 0)  # mesh vertices already start at ground level (z=0)

    # Add materials
    mat_steel = bpy.data.materials.new(name="Steel")
    mat_steel.diffuse_color = (0.5, 0.5, 0.5, 1)  # Gray steel

    if tower.data.materials:
        tower.data.materials[0] = mat_steel
    else:
        tower.data.materials.append(mat_steel)

    return tower

def create_box_member(location, size, rotation=(0, 0, 0)):
    """Create a box member for the lattice structure"""
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    member = bpy.context.active_object
    member.scale = (size[0], size[1], size[2])
    member.rotation_euler = rotation
    return member

def create_conductor_bundle(location):
    """Create a 4-conductor bundle"""
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=16,
        radius=CONDUCTOR_DIAMETER/2,
        depth=0.5,
        location=location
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

def create_insulator_string(location=(0, 0, TOWER_HEIGHT - 3)):
    """Create a V-string of insulators"""
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=8,
        radius=0.05,
        depth=INSULATOR_LENGTH,
        location=location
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

def render_preview(preview_path):
    """Render a preview image"""
    # Set up camera
    bpy.ops.object.camera_add(location=(90, -90, 45))
    camera = bpy.context.active_object
    camera.rotation_euler = (math.radians(81), 0, math.radians(45))
    bpy.context.scene.camera = camera

    # Set up lighting
    bpy.ops.object.light_add(type='SUN', location=(10, -10, 15))
    light = bpy.context.active_object
    light.data.energy = 2.0

    # Render settings
    bpy.context.scene.render.engine = 'BLENDER_WORKBENCH'  # 4.5: BLENDER_EEVEE is now BLENDER_EEVEE_NEXT
    bpy.context.scene.render.image_settings.file_format = 'PNG'
    bpy.context.scene.render.resolution_x = 1024
    bpy.context.scene.render.resolution_y = 768

    # Render
    os.makedirs(os.path.dirname(preview_path), exist_ok=True)
    bpy.context.scene.render.filepath = preview_path
    bpy.ops.render.render(write_still=True)

def create_conductor_span():
    """Create a 3-span conductor sample with realistic sag"""
    spans = []
    for i in range(3):
        # Create catenary curve
        curve_data = bpy.data.curves.new(name=f"ConductorSpan_{i+1}", type='CURVE')
        curve_data.dimensions = '3D'
        curve_data.resolution_u = 32

        curve_data.bevel_depth = CONDUCTOR_DIAMETER / 2
        curve_data.bevel_resolution = 1

        spline = curve_data.splines.new('NURBS')
        spline.points.add(2)  # a new spline has 1 point; NURBS points are (x, y, z, w)
        spline.points[0].co = (i * SPAN_LENGTH, 0, TOWER_HEIGHT - 5, 1)
        spline.points[1].co = ((i+0.5) * SPAN_LENGTH, 0, TOWER_HEIGHT - 10, 1)  # Sag point
        spline.points[2].co = ((i+1) * SPAN_LENGTH, 0, TOWER_HEIGHT - 5, 1)
        spline.use_endpoint_u = True
        spline.order_u = 3

        # Create curve object
        curve_obj = bpy.data.objects.new(curve_data.name, curve_data)
        bpy.context.collection.objects.link(curve_obj)

        # Convert the bevelled curve to a mesh so it exports and counts as triangles
        bpy.ops.object.select_all(action='DESELECT')
        bpy.context.view_layer.objects.active = curve_obj
        curve_obj.select_set(True)
        bpy.ops.object.convert(target='MESH')
        curve_obj = bpy.context.active_object

        spans.append(curve_obj)

    return spans

def create_strain_tower():
    """Create a strain/dead-end tower (wider, horizontal insulator strings)"""
    # Wider base
    base = create_box_member((0, 0, 0), (BASE_WIDTH*1.5, BASE_WIDTH*1.5, 0.2))
    base.name = "StrainTowerBase"

    # Taller legs
    legs = []
    for i, pos in enumerate([
        (-BASE_WIDTH/2*1.5, -BASE_WIDTH/2*1.5, 0),
        (BASE_WIDTH/2*1.5, -BASE_WIDTH*0.75, 0),
        (BASE_WIDTH/2*1.5, BASE_WIDTH*0.75, 0),
        (-BASE_WIDTH/2*1.5, BASE_WIDTH/2*1.5, 0)
    ]):
        leg = create_box_member(pos, (LEG_RADIUS*1.5, LEG_RADIUS*1.5, TOWER_HEIGHT*1.2))
        leg.name = f"StrainLeg_{i+1}"
        legs.append(leg)

    # Horizontal cross-arms
    cross_arms = []
    for i in range(4):
        arm = create_box_member((0, 0, TOWER_HEIGHT*0.8), (BASE_WIDTH*1.2, 0.3, 0.3))
        arm.rotation_euler = (0, 0, math.radians(i*90))
        arm.name = f"StrainCrossArm_{i+1}"
        cross_arms.append(arm)

    # Add materials
    mat_steel = bpy.data.materials.get("Steel")
    if not mat_steel:
        mat_steel = bpy.data.materials.new(name="Steel")
        mat_steel.diffuse_color = (0.5, 0.5, 0.51, 1)  # Galvanized gray steel

    for obj in [base] + legs + cross_arms:
        if obj.data.materials:
            obj.data.materials[0] = mat_steel
        else:
            obj.data.materials.append(mat_steel)

    return [base] + legs + cross_arms

def main():
    """Main function to build the tower set"""
    out_path, preview_path = script_args()
    # Clear existing objects
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # Create tangent tower components
    tangent_tower = create_lattice_tower()

    # Add conductors and insulators to tangent tower
    for i in range(4):  # 4 conductor bundles per circuit
        bundle = create_conductor_bundle((i*2-3.5, BASE_WIDTH/2, TOWER_HEIGHT-5))
        insulator = create_insulator_string((i*2-3.5, BASE_WIDTH*0.7, TOWER_HEIGHT-3))

    # Add shield wires
    shield_wires = []
    for i in range(2):
        wire = create_shield_wire()
        wire.location = (-TOP_WIDTH/4 + i*TOP_WIDTH/2, 0, TOWER_HEIGHT+1)
        shield_wires.append(wire)

    # Create strain/dead-end tower
    strain_tower = create_strain_tower()

    # Create conductor spans
    spans = create_conductor_span()

    # Print triangle count
    total_tris = sum(len(p.vertices) - 2 for obj in bpy.data.objects if obj.type == 'MESH' for p in obj.data.polygons)
    print(f"Total triangles: {total_tris}")

    # Export GLB
    output_path = out_path
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=output_path,
        export_format='GLB',
        export_yup=True
    )

    # Render preview
    render_preview(preview_path)

if __name__ == "__main__":
    main()
