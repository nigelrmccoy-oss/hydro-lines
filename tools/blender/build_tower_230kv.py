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

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True, help="Output GLB path")
    parser.add_argument("--preview", help="Preview PNG path (optional)")
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    args = parser.parse_args(argv)
    # Build the tower
    tower_col = build_lattice_tower()

    # Export
    export_glb(args.out)
    print(f"Exported to {args.out}")

    # Print triangle count
    print(f"Triangle count: {tri_count()}")

    # Render preview if requested
    if args.preview:
        render_preview(args.preview)
        print(f"Preview rendered to {args.preview}")
