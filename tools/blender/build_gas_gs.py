#!/usr/bin/env python3
"""
Build a combined-cycle gas generating station (CCGT) model.
Exports: data/models/gas_gs.glb and preview PNG.
"""
import argparse
import math
import os
import sys

# Add the kit module to path
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from kit import (  # noqa: E402
    reset_scene, parse_args, mat, box, cyl, pipe, valve, vessel_v, vessel_h,
    tank, bund, metal_building, pipe_rack, fence, gravel_pad, stack, light_pole,
    join_by_material, tri_count, export_glb, render_preview
)

# ESTIMATE: Site dimensions and layout
SITE_WIDTH = 120.0
SITE_DEPTH = 150.0
SITE_HEIGHT = 30.0

# ESTIMATE: Gas turbine hall dimensions (based on typical CCGT plants)
GT_HALL_WIDTH = 40.0
GT_HALL_DEPTH = 30.0
GT_HALL_HEIGHT = 20.0

# ESTIMATE: HRSG dimensions (Heat Recovery Steam Generator)
HRSG_WIDTH = 30.0
HRSG_DEPTH = 10.0
HRSG_HEIGHT = 25.0

# ESTIMATE: Steam turbine hall dimensions
ST_HALL_WIDTH = 50.0
ST_HALL_DEPTH = 40.0
ST_HALL_HEIGHT = 20.0

# ESTIMATE: Air-cooled condenser dimensions
ACC_WIDTH = 90.0
ACC_DEPTH = 60.0
ACC_HEIGHT = 30.0
ACC_ELEVATION = 10.0

# ESTIMATE: Stack dimensions
STACK_RADIUS = 3.0
STACK_HEIGHT = 60.0

# ESTIMATE: Duct dimensions
DUCT_RADIUS = 2.0

def create_gas_turbine_hall(name: str, loc: tuple[float, float, float]):
    """Create a gas turbine hall with exhaust duct."""
    # Main hall structure
    hall = box(f"{name}_hall", (GT_HALL_WIDTH, GT_HALL_DEPTH, GT_HALL_HEIGHT), loc, "cladding_beige")
    hall.location.z = GT_HALL_HEIGHT / 2

    # ESTIMATE: Gas turbine (simplified as cylinder)
    gt_loc = (loc[0], loc[1] - GT_HALL_DEPTH / 4, loc[2] + GT_HALL_HEIGHT / 2)
    gt = cyl(f"{name}_gt", 5.0, 10.0, gt_loc, "steel_grey")
    gt.rotation_euler.z = math.pi / 2

    # ESTIMATE: Exhaust duct leading to HRSG
    duct_end = (loc[0] + GT_HALL_WIDTH / 2 + 5, loc[1], loc[2] + GT_HALL_HEIGHT / 2)
    duct_points = [
        (loc[0] + GT_HALL_WIDTH / 2, loc[1], loc[2] + GT_HALL_HEIGHT / 2),
        duct_end
    ]
    pipe(f"{name}_exhaust_duct", duct_points, DUCT_RADIUS, "steel_grey")

    return hall

def create_hrsg(name: str, loc: tuple[float, float, float]):
    """Create a Heat Recovery Steam Generator."""
    # Main HRSG structure
    hrsg = box(f"{name}_hrsg", (HRSG_WIDTH, HRSG_DEPTH, HRSG_HEIGHT), loc, "steel_grey")
    hrsg.location.z = HRSG_HEIGHT / 2

    # ESTIMATE: Ducting details
    duct_loc = (loc[0], loc[1] + HRSG_DEPTH / 2, loc[2] + HRSG_HEIGHT / 2)
    duct = cyl(f"{name}_duct", 1.5, HRSG_DEPTH, duct_loc, "steel_grey")
    duct.rotation_euler.z = math.pi / 2

    return hrsg

def create_steam_turbine_hall(name: str, loc: tuple[float, float, float]):
    """Create a steam turbine hall."""
    # Main hall structure
    hall = box(f"{name}_hall", (ST_HALL_WIDTH, ST_HALL_DEPTH, ST_HALL_HEIGHT), loc, "cladding_beige")
    hall.location.z = ST_HALL_HEIGHT / 2

    # ESTIMATE: Steam turbine (simplified)
    st_loc = (loc[0], loc[1], loc[2] + ST_HALL_HEIGHT / 2)
    st = cyl(f"{name}_st", 6.0, 15.0, st_loc, "steel_grey")
    st.rotation_euler.z = math.pi / 2

    return hall

def create_air_cooled_condenser(name: str, loc: tuple[float, float, float]):
    """Create an air-cooled condenser (ACC)."""
    # Base structure
    base_loc = (loc[0], loc[1], ACC_ELEVATION / 2)
    base = box(f"{name}_base", (ACC_WIDTH, ACC_DEPTH, 2.0), base_loc, "steel_grey")

    # ESTIMATE: ACC modules (simplified as boxes with fins)
    for i in range(3):
        for j in range(4):
            module_loc = (
                loc[0] - ACC_WIDTH / 2 + (i + 0.5) * (ACC_WIDTH / 3),
                loc[1] - ACC_DEPTH / 2 + (j + 0.5) * (ACC_DEPTH / 4),
                ACC_ELEVATION + ACC_HEIGHT / 2
            )
            module = box(f"{name}_module_{i}_{j}", (15.0, 12.0, ACC_HEIGHT), module_loc, "steel_grey")

            # ESTIMATE: Fins on modules
            for k in range(2):
                fin_loc = (
                    module_loc[0] + (-1 if k == 0 else 1) * 7.5,
                    module_loc[1],
                    module_loc[2]
                )
                fin = box(f"{name}_fin_{i}_{j}_{k}", (0.2, 12.0, ACC_HEIGHT), fin_loc, "steel_grey")

    return base

def create_stack(name: str, loc: tuple[float, float, float]):
    """Create a stack with details."""
    stack_obj = stack(name, STACK_RADIUS, STACK_HEIGHT, loc)
    return stack_obj

def create_site_layout():
    """Create the overall site layout with buildings and infrastructure."""
    # Reset scene
    reset_scene()

    # ESTIMATE: Site layout - place components in a realistic arrangement
    # Gas turbine halls (2 of them)
    gt1_loc = (-SITE_WIDTH / 4, -SITE_DEPTH / 4, 0)
    gt2_loc = (SITE_WIDTH / 4, -SITE_DEPTH / 4, 0)

    create_gas_turbine_hall("gt_hall_1", gt1_loc)
    create_gas_turbine_hall("gt_hall_2", gt2_loc)

    # HRSGs (one for each GT)
    hrsg1_loc = (-SITE_WIDTH / 4 + GT_HALL_WIDTH / 2 + 10, -SITE_DEPTH / 4, 0)
    hrsg2_loc = (SITE_WIDTH / 4 - GT_HALL_WIDTH / 2 - 10, -SITE_DEPTH / 4, 0)

    create_hrsg("hrsg_1", hrsg1_loc)
    create_hrsg("hrsg_2", hrsg2_loc)

    # Steam turbine hall
    st_loc = (0, SITE_DEPTH / 4, 0)
    create_steam_turbine_hall("steam_turbine", st_loc)

    # Air-cooled condenser
    acc_loc = (0, -SITE_DEPTH / 2 + 20, 0)
    create_air_cooled_condenser("acc", acc_loc)

    # Stack (shared for both GTs)
    stack_loc = (0, SITE_DEPTH / 2 - 10, 0)
    create_stack("stack", stack_loc)

    # ESTIMATE: Connect HRSGs to steam turbine with steam pipes
    st_pipe_points = [
        (hrsg1_loc[0] + HRSG_WIDTH / 2, hrsg1_loc[1] + HRSG_DEPTH / 2, hrsg1_loc[2] + HRSG_HEIGHT / 2),
        (st_loc[0] - ST_HALL_WIDTH / 2, st_loc[1] - ST_HALL_DEPTH / 2, st_loc[2] + ST_HALL_HEIGHT / 2)
    ]
    pipe("steam_pipe_1", st_pipe_points, 1.5, "steel_grey")

    st_pipe_points2 = [
        (hrsg2_loc[0] - HRSG_WIDTH / 2, hrsg2_loc[1] + HRSG_DEPTH / 2, hrsg2_loc[2] + HRSG_HEIGHT / 2),
        (st_loc[0] + ST_HALL_WIDTH / 2, st_loc[1] - ST_HALL_DEPTH / 2, st_loc[2] + ST_HALL_HEIGHT / 2)
    ]
    pipe("steam_pipe_2", st_pipe_points2, 1.5, "steel_grey")

    # ESTIMATE: Add some site infrastructure
    # Fence around the site
    fence("site_fence", SITE_WIDTH + 10, SITE_DEPTH + 10, 2.4)

    # Gravel roads
    gravel_pad("road_north", SITE_WIDTH, 10)
    gravel_pad("road_south", SITE_WIDTH, 10)
    gravel_pad("road_east", 10, SITE_DEPTH)
    gravel_pad("road_west", 10, SITE_DEPTH)

    # Light poles
    light_pole((-SITE_WIDTH / 2, -SITE_DEPTH / 2, 0))
    light_pole((SITE_WIDTH / 2, -SITE_DEPTH / 2, 0))
    light_pole((-SITE_WIDTH / 2, SITE_DEPTH / 2, 0))
    light_pole((SITE_WIDTH / 2, SITE_DEPTH / 2, 0))

def main():
    """Main entry point."""
    args = parse_args()

    # Create the site
    create_site_layout()

    # Join meshes by material to reduce draw calls
    join_by_material("gas_gs")

    # Print triangle count
    print(f"Triangle count: {tri_count()}")

    # Export GLB
    export_glb(args.out)

    # Render preview if requested
    if args.preview:
        render_preview(args.preview)

if __name__ == "__main__":
    main()
