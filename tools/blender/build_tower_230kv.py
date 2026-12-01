#!/usr/bin/env python3
"""Build 230 kV transmission towers for Ontario grid game."""
import sys
import bpy
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import reset_scene, mat, box, cyl, join_by_material, tri_count, export_glb, render_preview

# ESTIMATE: Tower dimensions based on typical 230 kV lattice towers
LATTICE_HEIGHT = 35.0
CROSS_ARM_LENGTH = 12.0
LEG_WIDTH = 1.2
LEG_DEPTH = 0.8
LEG_THICKNESS = 0.3
CROSS_ARM_THICKNESS = 0.3
CONDUCTOR_RADIUS = 0.1
SHIELD_WIRE_RADIUS = 0.05
INSULATOR_LENGTH = 1.2
INSULATOR_RADIUS = 0.15

def build_lattice_tower():
    """Build a double-circuit 230 kV lattice tower."""
    reset_scene()

    # Create collection for the tower
    if "tower" not in bpy.data.collections:
        bpy.data.collections.new("tower")
    tower_col = bpy.data.collections["tower"]

    # Main legs (4 legs forming a square)
    leg_positions = [
        (-LEG_WIDTH/2, -LEG_WIDTH/2, LATTICE_HEIGHT/2),
        (LEG_WIDTH/2, -LEG_WIDTH/2, LATTICE_HEIGHT/2),
        (LEG_WIDTH/2, LEG_WIDTH/2, LATTICE_HEIGHT/2),
        (-LEG_WIDTH/2, LEG_WIDTH/2, LATTICE_HEIGHT/2),
    ]

    for i, pos in enumerate(leg_positions):
        # Vertical leg
        cyl(f"leg_{i}_vertical", LEG_THICKNESS/2, LATTICE_HEIGHT, pos, "steel_grey", verts=8)

        # Horizontal braces at 1/3 and 2/3 height
        for j, brace_h in enumerate([LATTICE_HEIGHT/3, 2*LATTICE_HEIGHT/3]):
            brace_pos = (pos[0], pos[1], brace_h)
            cyl(f"leg_{i}_brace_{j}", LEG_THICKNESS/2, LEG_WIDTH*0.8, brace_pos, "steel_grey", verts=8)

    # Cross-arms (3 per side)
    cross_arm_heights = [LATTICE_HEIGHT*0.2, LATTICE_HEIGHT*0.5, LATTICE_HEIGHT*0.8]
    for side in range(4):
        for arm_idx, height in enumerate(cross_arm_heights):
            # Determine cross-arm position based on side
            if side == 0:  # Front
                pos = (0, -LEG_WIDTH/2 - CROSS_ARM_LENGTH/2, height)
                rotation = (0, 0, 0)
            elif side == 1:  # Right
                pos = (LEG_WIDTH/2 + CROSS_ARM_LENGTH/2, 0, height)
                rotation = (0, 0, 90)
            elif side == 2:  # Back
                pos = (0, LEG_WIDTH/2 + CROSS_ARM_LENGTH/2, height)
                rotation = (0, 0, 180)
            else:  # Left
                pos = (-LEG_WIDTH/2 - CROSS_ARM_LENGTH/2, 0, height)
                rotation = (0, 0, 270)

            # Cross-arm beam
            box(f"cross_arm_{side}_{arm_idx}", (CROSS_ARM_LENGTH, CROSS_ARM_THICKNESS, CROSS_ARM_THICKNESS), pos, "steel_grey")

            # Insulators (simplified as small cylinders)
            # Twin conductors on I-string insulators
            insulator_positions = [
                (pos[0] - CROSS_ARM_LENGTH/4, pos[1], pos[2]),
                (pos[0] + CROSS_ARM_LENGTH/4, pos[1], pos[2]),
            ]

            for k, ins_pos in enumerate(insulator_positions):
                # Insulator string
                cyl(f"insulator_{side}_{arm_idx}_{k}", INSULATOR_RADIUS, INSULATOR_LENGTH, ins_pos, "safety_yellow", verts=8)

                # Conductor attachment point
                conductor_pos = (ins_pos[0], ins_pos[1], ins_pos[2] + INSULATOR_LENGTH/2 + CONDUCTOR_RADIUS)
                cyl(f"conductor_{side}_{arm_idx}_{k}", CONDUCTOR_RADIUS, 0.5, conductor_pos, "steel_grey", verts=8)

    # Shield wire at top
    shield_height = LATTICE_HEIGHT + 2.0
    shield_positions = [
        (-LEG_WIDTH/2, -LEG_WIDTH/2, shield_height),
        (LEG_WIDTH/2, -LEG_WIDTH/2, shield_height),
        (LEG_WIDTH/2, LEG_WIDTH/2, shield_height),
        (-LEG_WIDTH/2, LEG_WIDTH/2, shield_height),
        (0, 0, shield_height),  # Center shield
    ]

    for i, pos in enumerate(shield_positions):
        cyl(f"shield_{i}", SHIELD_WIRE_RADIUS, 0.5, pos, "steel_grey", verts=8)

    # Join meshes by material
    join_by_material("tower")

    return tower_col

def build_steel_monopole():
    """Build a 230 kV steel monopole structure."""
    reset_scene()

    # Create collection for the monopole
    if "monopole" not in bpy.data.collections:
        bpy.data.collections.new("monopole")
    monopole_col = bpy.data.collections["monopole"]

    # ESTIMATE: Monopole dimensions based on typical 230 kV steel poles
    POLE_HEIGHT = 30.0
    POLE_RADIUS = 0.6
    POLE_THICKNESS = 0.1
    BRACE_LENGTH = 3.0
    BRACE_THICKNESS = 0.15
    INSULATOR_LENGTH = 1.2
    INSULATOR_RADIUS = 0.15
    CONDUCTOR_RADIUS = 0.1

    # Main pole
    cyl("pole", POLE_RADIUS, POLE_HEIGHT, (0, 0, POLE_HEIGHT/2), "steel_grey", verts=16)

    # Horizontal braces at different heights
    brace_heights = [POLE_HEIGHT*0.3, POLE_HEIGHT*0.6, POLE_HEIGHT*0.85]
    for i, height in enumerate(brace_heights):
        # Four braces forming a cross
        for angle in [0, 90, 180, 270]:
            brace_pos = (
                POLE_RADIUS + BRACE_LENGTH/2,
                0,
                height
            )
            # Rotate each brace
            cyl(f"brace_{i}_{angle}", BRACE_THICKNESS/2, BRACE_LENGTH, brace_pos, "steel_grey", verts=8)
            obj = bpy.context.active_object
            obj.rotation_euler.z = math.radians(angle)

    # Cross-arms for conductors (3 levels)
    cross_arm_heights = [POLE_HEIGHT*0.4, POLE_HEIGHT*0.7, POLE_HEIGHT*0.9]
    for i, height in enumerate(cross_arm_heights):
        # Two cross-arms per level (front/back and left/right)
        for axis in ['X', 'Z']:
            if axis == 'X':
                pos = (0, POLE_RADIUS + BRACE_LENGTH/2, height)
                rotation = (0, 0, 0)
            else:  # Z axis
                pos = (POLE_RADIUS + BRACE_LENGTH/2, 0, height)
                rotation = (0, 0, 90)

            # Cross-arm beam
            box(f"cross_arm_{i}_{axis}", (BRACE_LENGTH, BRACE_THICKNESS, BRACE_THICKNESS), pos, "steel_grey")

            # Braced post insulators (simplified)
            insulator_positions = [
                (pos[0] - BRACE_LENGTH/4, pos[1], pos[2]),
                (pos[0] + BRACE_LENGTH/4, pos[1], pos[2]),
            ]

            for j, ins_pos in enumerate(insulator_positions):
                # Insulator string
                cyl(f"insulator_{i}_{axis}_{j}", INSULATOR_RADIUS, INSULATOR_LENGTH, ins_pos, "safety_yellow", verts=8)

                # Conductor attachment point
                conductor_pos = (ins_pos[0], ins_pos[1], ins_pos[2] + INSULATOR_LENGTH/2 + CONDUCTOR_RADIUS)
                cyl(f"conductor_{i}_{axis}_{j}", CONDUCTOR_RADIUS, 0.5, conductor_pos, "steel_grey", verts=8)

    # Shield wire at top
    shield_height = POLE_HEIGHT + 2.0
    shield_positions = [
        (0, POLE_RADIUS + BRACE_LENGTH/2, shield_height),  # Front
        (POLE_RADIUS + BRACE_LENGTH/2, 0, shield_height),  # Right
        (0, -(POLE_RADIUS + BRACE_LENGTH/2), shield_height),  # Back
        (-(POLE_RADIUS + BRACE_LENGTH/2), 0, shield_height),  # Left
    ]

    for i, pos in enumerate(shield_positions):
        cyl(f"shield_{i}", SHIELD_WIRE_RADIUS, 0.5, pos, "steel_grey", verts=8)

    # Join meshes by material
    join_by_material("monopole")

    return monopole_col

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True, help="Output GLB path")
    parser.add_argument("--preview", help="Preview PNG path (optional)")
    parser.add_argument("--type", choices=["lattice", "monopole"], default="lattice",
                       help="Tower type to build (default: lattice)")
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    args = parser.parse_args(argv)

    # Build the selected tower type
    if args.type == "lattice":
        tower_col = build_lattice_tower()
    else:
        tower_col = build_steel_monopole()

    # Export
    export_glb(args.out)
    print(f"Exported to {args.out}")

    # Print triangle count
    print(f"Triangle count: {tri_count()}")

    # Render preview if requested
    if args.preview:
        render_preview(args.preview)
        print(f"Preview rendered to {args.preview}")
