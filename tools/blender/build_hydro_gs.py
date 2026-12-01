#!/usr/bin/env python3
"""Build a run-of-river hydroelectric generating station (hydro GS) for the Ontario grid game.

This script creates a realistic 3D model of a hydroelectric generating station with:
- Concrete powerhouse with 8 unit bays
- Spillway section with radial gates
- Intake canal mouth
- Transformer deck
- Switchyard

The model is exported as GLB and a preview PNG.
"""

import argparse
import math
import os
import sys
import bpy

# Add the kit module to the path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import (  # noqa: E402
    reset_scene, parse_args, mat, box, cyl, pipe, valve, vessel_v, vessel_h,
    tank, bund, metal_building, pipe_rack, fence, gravel_pad, stack, light_pole,
    join_by_material, tri_count, export_glb, render_preview
)

# ESTIMATE: Station dimensions based on typical run-of-river stations
POWERHOUSE_LENGTH = 180.0  # m
POWERHOUSE_WIDTH = 45.0    # m
POWERHOUSE_HEIGHT = 30.0   # m
UNIT_BAY_WIDTH = POWERHOUSE_LENGTH / 8  # 8 unit bays

# ESTIMATE: Spillway dimensions
SPILLWAY_WIDTH = 60.0  # m
SPILLWAY_LENGTH = 30.0  # m
GATE_WIDTH = 10.0  # m
GATE_HEIGHT = 12.0  # m

# ESTIMATE: Water levels
HEADPOND_LEVEL = 25.0  # m above ground
TAILRACE_LEVEL = 0.0   # m (ground level)
NET_HEAD = HEADPOND_LEVEL - TAILRACE_LEVEL  # 25 m

# ESTIMATE: Transformer deck dimensions
TRANSFORMER_DECK_LENGTH = POWERHOUSE_LENGTH * 1.2  # m
TRANSFORMER_DECK_WIDTH = 20.0  # m
TRANSFORMER_DECK_HEIGHT = 3.0  # m

# ESTIMATE: Switchyard dimensions
SWITCHYARD_LENGTH = 40.0  # m
SWITCHYARD_WIDTH = 30.0   # m

def create_powerhouse():
    """Create the concrete powerhouse structure."""
    # Main powerhouse structure
    powerhouse = box(
        "powerhouse",
        (POWERHOUSE_LENGTH, POWERHOUSE_WIDTH, POWERHOUSE_HEIGHT),
        (0, 0, POWERHOUSE_HEIGHT / 2),
        "concrete"
    )

    # Upstream face (intake gates)
    upstream_face = box(
        "powerhouse_upstream_face",
        (POWERHOUSE_LENGTH, 0.5, POWERHOUSE_HEIGHT),
        (0, -POWERHOUSE_WIDTH / 2 + 0.25, POWERHOUSE_HEIGHT / 2),
        "concrete"
    )

    # Downstream face (draft tube outlets)
    downstream_face = box(
        "powerhouse_downstream_face",
        (POWERHOUSE_LENGTH, 0.5, POWERHOUSE_HEIGHT),
        (0, POWERHOUSE_WIDTH / 2 - 0.25, POWERHOUSE_HEIGHT / 2),
        "concrete"
    )

    # Roof
    roof = box(
        "powerhouse_roof",
        (POWERHOUSE_LENGTH * 1.05, POWERHOUSE_WIDTH * 1.05, 1.0),
        (0, 0, POWERHOUSE_HEIGHT + 0.5),
        "concrete"
    )

    # Gantry crane rails on the deck
    for i in range(2):  # Two rails
        rail_y = -POWERHOUSE_WIDTH / 2 + 0.3 + i * (POWERHOUSE_WIDTH - 0.6)
        cyl(
            f"powerhouse_crane_rail_{i}",
            0.1,  # radius
            POWERHOUSE_LENGTH * 1.1,
            (0, rail_y, POWERHOUSE_HEIGHT + 0.6),
            "steel_grey",
            verts=16
        )

    # Unit bays (intake gates on upstream face)
    for i in range(8):
        bay_x = -POWERHOUSE_LENGTH / 2 + (i + 0.5) * UNIT_BAY_WIDTH
        # Intake gate frame
        box(
            f"powerhouse_unit_{i}_gate_frame",
            (UNIT_BAY_WIDTH * 0.8, 0.3, POWERHOUSE_HEIGHT * 0.6),
            (bay_x, -POWERHOUSE_WIDTH / 2 + 0.15, POWERHOUSE_HEIGHT / 2),
            "steel_grey"
        )
        # Intake gate (movable part)
        box(
            f"powerhouse_unit_{i}_gate",
            (UNIT_BAY_WIDTH * 0.7, 0.2, POWERHOUSE_HEIGHT * 0.5),
            (bay_x, -POWERHOUSE_WIDTH / 2 + 0.1, POWERHOUSE_HEIGHT / 2),
            "steel_grey"
        )

def create_spillway():
    """Create the spillway section with radial gates."""
    # Spillway structure
    spillway = box(
        "spillway",
        (SPILLWAY_LENGTH, SPILLWAY_WIDTH, POWERHOUSE_HEIGHT),
        (-POWERHOUSE_LENGTH / 2 - SPILLWAY_LENGTH / 2, 0, POWERHOUSE_HEIGHT / 2),
        "concrete"
    )

    # Radial gates (6 gates)
    for i in range(6):
        gate_x = -POWERHOUSE_LENGTH / 2 - SPILLWAY_LENGTH / 2 + (i + 0.5) * (SPILLWAY_LENGTH / 6)
        # Gate frame
        box(
            f"spillway_gate_frame_{i}",
            (GATE_WIDTH * 0.9, 0.4, GATE_HEIGHT),
            (gate_x, -SPILLWAY_WIDTH / 2 + 0.2, GATE_HEIGHT / 2),
            "steel_grey"
        )
        # Gate (movable part)
        box(
            f"spillway_gate_{i}",
            (GATE_WIDTH * 0.8, 0.3, GATE_HEIGHT * 0.9),
            (gate_x, -SPILLWAY_WIDTH / 2 + 0.15, GATE_HEIGHT / 2),
            "steel_grey"
        )
        # Gate pier (between gates)
        if i < 5:
            pier_x = -POWERHOUSE_LENGTH / 2 - SPILLWAY_LENGTH / 2 + (i + 1) * (SPILLWAY_LENGTH / 6)
            box(
                f"spillway_pier_{i}",
                (0.5, SPILLWAY_WIDTH, GATE_HEIGHT * 1.2),
                (pier_x, 0, GATE_HEIGHT * 0.6),
                "concrete"
            )

    # Headpond water plane (upstream)
    headpond = box(
        "headpond_water",
        (POWERHOUSE_LENGTH * 1.5, SPILLWAY_WIDTH * 1.5, 0.5),
        (-POWERHOUSE_LENGTH / 2 - SPILLWAY_LENGTH / 2 - 30, 0, HEADPOND_LEVEL + 0.25),
        "water"
    )
    headpond.scale.z = 0.5

    # Tailrace water plane (downstream)
    tailrace = box(
        "tailrace_water",
        (POWERHOUSE_LENGTH * 1.5, SPILLWAY_WIDTH * 1.5, 0.5),
        (POWERHOUSE_LENGTH / 2 + 30, 0, TAILRACE_LEVEL + 0.25),
        "water"
    )
    tailrace.scale.z = 0.5

def create_intake_canal():
    """Create the intake canal mouth."""
    # Canal mouth structure
    canal_width = 20.0  # m
    canal_length = 30.0  # m
    canal_height = 5.0  # m

    box(
        "intake_canal_mouth",
        (canal_length, canal_width, canal_height),
        (-POWERHOUSE_LENGTH / 2 - canal_length / 2 - 10, -POWERHOUSE_WIDTH / 2 - canal_width / 2 - 5, canal_height / 2),
        "concrete"
    )

    # Canal walls
    for i in range(2):  # Left and right walls
        wall_x = -POWERHOUSE_LENGTH / 2 - canal_length / 2 - 10 + (i * (canal_length - 1))
        box(
            f"intake_canal_wall_{i}",
            (1, canal_width, canal_height * 2),
            (wall_x, -POWERHOUSE_WIDTH / 2 - canal_width / 2 - 5, canal_height),
            "concrete"
        )

def create_transformer_deck():
    """Create the transformer deck with 8 step-up transformers."""
    deck_x = 0
    deck_y = POWERHOUSE_WIDTH / 2 + TRANSFORMER_DECK_WIDTH / 2 + 5
    deck_z = POWERHOUSE_HEIGHT + TRANSFORMER_DECK_HEIGHT / 2

    # Transformer deck structure
    deck = box(
        "transformer_deck",
        (TRANSFORMER_DECK_LENGTH, TRANSFORMER_DECK_WIDTH, TRANSFORMER_DECK_HEIGHT),
        (deck_x, deck_y, deck_z),
        "concrete"
    )

    # Support columns
    for i in range(4):
        col_x = -TRANSFORMER_DECK_LENGTH / 2 + (i + 0.5) * (TRANSFORMER_DECK_LENGTH / 4)
        cyl(
            f"transformer_deck_column_{i}",
            0.5,  # radius
            POWERHOUSE_HEIGHT + 2,
            (col_x, deck_y, (POWERHOUSE_HEIGHT + TRANSFORMER_DECK_HEIGHT / 2) / 2),
            "concrete",
            verts=16
        )

    # 8 transformers
    for i in range(8):
        trans_x = -TRANSFORMER_DECK_LENGTH / 2 + (i + 0.5) * (TRANSFORMER_DECK_LENGTH / 8)
        # Transformer tank
        vessel_h(
            f"transformer_{i}",
            3.0,  # radius
            6.0,  # length
            (trans_x, deck_y, deck_z + TRANSFORMER_DECK_HEIGHT / 2 + 1.5)
        )

def create_switchyard():
    """Create a small switchyard behind the powerhouse."""
    yard_x = POWERHOUSE_LENGTH / 2 + SWITCHYARD_LENGTH / 2 + 5
    yard_y = 0

    # Switchyard fence
    fence(
        "switchyard_fence",
        SWITCHYARD_LENGTH * 1.2,
        SWITCHYARD_WIDTH * 1.2,
        2.4
    )

    # Switchyard gravel pad
    gravel_pad(
        "switchyard_pad",
        SWITCHYARD_LENGTH,
        SWITCHYARD_WIDTH
    )

    # Light poles
    for i in range(4):
        pole_x = -SWITCHYARD_LENGTH / 2 + (i + 0.5) * (SWITCHYARD_LENGTH / 4)
        light_pole((pole_x, yard_y, 3.0))

def create_hydro_station():
    """Create the complete hydroelectric generating station."""
    reset_scene()

    # Create all components
    create_powerhouse()
    create_spillway()
    create_intake_canal()
    create_transformer_deck()
    create_switchyard()

    # Merge meshes by material to reduce draw calls
    join_by_material("powerhouse")
    join_by_material("spillway")
    join_by_material("intake_canal")
    join_by_material("transformer_deck")
    join_by_material("switchyard")

    # Print triangle count
    print(f"Total triangles: {tri_count()}")

def main():
    """Main entry point."""
    args = parse_args()

    # Create the hydro station
    create_hydro_station()

    # Export GLB
    export_glb(args.out)

    # Render preview if requested
    if args.preview:
        render_preview(args.preview)

if __name__ == "__main__":
    main()
