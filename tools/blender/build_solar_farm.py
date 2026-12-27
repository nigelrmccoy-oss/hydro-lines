#!/usr/bin/env python3
"""Build a realistic utility-scale solar farm block for the Ontario grid game.
Exports: data/models/solar_farm.glb and data/models/previews/solar_farm.png
Triangle budget: ~90k triangles
"""

import os
import sys
import bpy
import math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import (
    reset_scene, parse_args, mat, box, cyl, pipe, move_to_collection,
    export_glb, render_preview, tri_count
)

# ESTIMATE: Solar farm dimensions
# 20 rows × 100 m length × 100 m width = 20,000 m² site
# Each PV table: 2.2 m wide × 1.2 m high × 10 m long (typical fixed-tilt)
# Spacing between rows: 8 m (ESTIMATE for shading optimization)
# Inverter skids: 2 × 4 m × 2 m × 2 m (ESTIMATE)
# Gravel road: 6 m wide
# Fence: 2.4 m high chain-link

SITE_WIDTH = 100.0
SITE_LENGTH = 100.0
NUM_ROWS = 20
TABLE_LENGTH = 10.0
TABLE_WIDTH = 2.2
TABLE_HEIGHT = 1.2
TILT_ANGLE = math.radians(25)  # ESTIMATE: typical fixed-tilt angle
ROW_SPACING = 8.0  # ESTIMATE: spacing between rows
ROAD_WIDTH = 6.0
FENCE_HEIGHT = 2.4

def create_pv_table(name, loc, tilt_angle):
    """Create a single PV table (array of solar panels on steel frame)."""
    # ESTIMATE: PV table structure - simplified as a box with slight tilt
    # Base frame
    frame_size = (TABLE_LENGTH, TABLE_WIDTH, 0.3)
    frame_loc = (loc[0], loc[1], frame_size[2]/2)
    frame = box(f"{name}_frame", frame_size, frame_loc, "steel_grey")

    # Panels (simplified as a tilted box)
    panel_size = (TABLE_LENGTH, TABLE_WIDTH * 0.9, 0.05)  # panels slightly smaller than frame
    panel_loc = (loc[0], loc[1], TABLE_HEIGHT/2)
    panel = box(f"{name}_panel", panel_size, panel_loc, "safety_yellow")
    panel.rotation_mode = 'XYZ'
    panel.rotation_euler = (0, tilt_angle, 0)

    return [frame, panel]

def create_inverter_skid(name, loc):
    """Create an inverter/transformer skid."""
    # ESTIMATE: Skid dimensions
    skid_size = (4.0, 2.0, 2.0)
    skid = box(f"{name}_skid", skid_size, loc, "steel_grey")

    # ESTIMATE: Add some detail - control box on top
    box_size = (1.5, 1.0, 0.5)
    box_loc = (loc[0], loc[1], loc[2] + skid_size[2]/2 + box_size[2]/2)
    control_box = box(f"{name}_control", box_size, box_loc, "cladding_blue")

    return [skid, control_box]

def create_gravel_road(name, start, end):
    """Create a gravel road between two points."""
    direction = (end[0] - start[0], end[1] - start[1], 0)
    length = math.sqrt(direction[0]**2 + direction[1]**2)
    direction = (direction[0]/length, direction[1]/length, 0)

    # Road base
    road_width = ROAD_WIDTH
    road_height = 0.2
    road = box(f"{name}_road", (length, road_width, road_height),
               (start[0] + length/2, start[1] + road_width/2, road_height/2), "gravel")

    return [road]

def create_fence(name, w, d, h=FENCE_HEIGHT):
    """Create a perimeter fence around the site."""
    # Posts
    post_spacing = 3.0
    post_radius = 0.05

    posts = []
    # Corner posts
    corners = [
        (-w/2, -d/2), (-w/2, d/2),
        (w/2, -d/2), (w/2, d/2)
    ]
    for i, (x, y) in enumerate(corners):
        post_loc = (x, y, h/2)
        post = cyl(f"{name}_post_{i}", radius=post_radius, height=h, loc=post_loc, mat_name="steel_grey")
        posts.append(post)

    # Side posts
    for i in range(1, int(w/post_spacing)):
        x = -w/2 + i * post_spacing
        # Bottom side
        post_loc = (x, -d/2, h/2)
        post = cyl(f"{name}_post_bottom_{i}", radius=post_radius, height=h, loc=post_loc, mat_name="steel_grey")
        posts.append(post)
        # Top side
        post_loc = (x, d/2, h/2)
        post = cyl(f"{name}_post_top_{i}", radius=post_radius, height=h, loc=post_loc, mat_name="steel_grey")
        posts.append(post)

    for j in range(1, int(d/post_spacing)):
        y = -d/2 + j * post_spacing
        # Left side
        post_loc = (-w/2, y, h/2)
        post = cyl(f"{name}_post_left_{j}", radius=post_radius, height=h, loc=post_loc, mat_name="steel_grey")
        posts.append(post)
        # Right side
        post_loc = (w/2, y, h/2)
        post = cyl(f"{name}_post_right_{j}", radius=post_radius, height=h, loc=post_loc, mat_name="steel_grey")
        posts.append(post)

    # Fence mesh (chain-link)
    fence_mesh = []
    # Bottom side
    mesh_loc = (0, -d/2, h/2)
    fence_mesh.append(box(f"{name}_mesh_bottom", (w, h, 0.1), mesh_loc, "fence"))
    fence_mesh[-1].rotation_mode = 'XYZ'
    fence_mesh[-1].rotation_euler = (0, 0, math.pi/2)  # Rotate to be vertical

    # Top side
    mesh_loc = (0, d/2, h/2)
    fence_mesh.append(box(f"{name}_mesh_top", (w, h, 0.1), mesh_loc, "fence"))
    fence_mesh[-1].rotation_mode = 'XYZ'
    fence_mesh[-1].rotation_euler = (0, 0, math.pi/2)

    # Left side
    mesh_loc = (-w/2, 0, h/2)
    fence_mesh.append(box(f"{name}_mesh_left", (d, h, 0.1), mesh_loc, "fence"))
    fence_mesh[-1].rotation_mode = 'XYZ'
    fence_mesh[-1].rotation_euler = (0, 0, 0)

    # Right side
    mesh_loc = (w/2, 0, h/2)
    fence_mesh.append(box(f"{name}_mesh_right", (d, h, 0.1), mesh_loc, "fence"))
    fence_mesh[-1].rotation_mode = 'XYZ'
    fence_mesh[-1].rotation_euler = (0, 0, 0)

    return posts + fence_mesh

def create_solar_farm():
    """Create a complete solar farm block."""
    reset_scene()

    # Create collection for the solar farm
    col_name = "solar_farm"
    if col_name not in bpy.data.collections:
        col = bpy.data.collections.new(col_name)
        bpy.context.scene.collection.children.link(col)
    else:
        col = bpy.data.collections[col_name]

    # Create PV tables in rows
    for i in range(NUM_ROWS):
        # Alternate row direction for better packing
        if i % 2 == 0:
            start_x = -SITE_LENGTH/2 + TABLE_LENGTH/2
            end_x = SITE_LENGTH/2 - TABLE_LENGTH/2
            y_pos = -SITE_WIDTH/2 + i * ROW_SPACING + ROW_SPACING/2
        else:
            start_x = SITE_LENGTH/2 - TABLE_LENGTH/2
            end_x = -SITE_LENGTH/2 + TABLE_LENGTH/2
            y_pos = -SITE_WIDTH/2 + i * ROW_SPACING + ROW_SPACING/2

        for j in range(0, int(SITE_LENGTH), int(TABLE_LENGTH * 1.1)):  # 10% gap between tables
            x_pos = start_x + j
            table_loc = (x_pos, y_pos, 0)
            tables = create_pv_table(f"pv_table_{i}_{j}", table_loc, TILT_ANGLE)
            for obj in tables:
                move_to_collection(obj, col)

    # Create inverter skids (2 total)
    skids = []
    # Skid 1 - near center
    skid_loc = (-SITE_LENGTH/4, -SITE_WIDTH/4, 0)
    skids.extend(create_inverter_skid("inverter_1", skid_loc))
    for obj in skids:
        move_to_collection(obj, col)

    # Skid 2 - opposite corner
    skid_loc = (SITE_LENGTH/4, SITE_WIDTH/4, 0)
    skids.extend(create_inverter_skid("inverter_2", skid_loc))
    for obj in skids:
        move_to_collection(obj, col)

    # Create gravel roads
    roads = []
    # Main road - diagonal
    roads.extend(create_gravel_road("road_main", (-SITE_LENGTH/2, -SITE_WIDTH/2, 0),
                                   (SITE_LENGTH/2, SITE_WIDTH/2, 0)))
    # Side road - perpendicular
    roads.extend(create_gravel_road("road_side", (-SITE_LENGTH/2, 0, 0),
                                   (SITE_LENGTH/2, 0, 0)))
    for obj in roads:
        move_to_collection(obj, col)

    # Create fence
    fence = create_fence("fence", SITE_LENGTH, SITE_WIDTH, FENCE_HEIGHT)
    for obj in fence:
        move_to_collection(obj, col)

    # Join meshes by material to reduce draw calls
    # move_to_collection(col, "Scene Collection")  # Not needed - collection is already linked

    print(f"Solar farm created with {tri_count()} triangles")

def main():
    args = parse_args()
    create_solar_farm()
    export_glb(args.out)
    if args.preview:
        # Add a camera before rendering a preview
        bpy.ops.object.camera_add(location=(0, 0, 10))
        cam = bpy.context.active_object
        cam.rotation_euler = (math.pi/4, 0, math.pi/4)
        render_preview(args.preview)

if __name__ == "__main__":
    main()
