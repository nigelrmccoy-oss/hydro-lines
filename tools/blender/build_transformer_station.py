import argparse
import math
import os
import sys
import bpy

# Add the kit module to the path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import (
    reset_scene, mat, box, cyl, pipe, valve, vessel_v, vessel_h, tank, bund, metal_building,
    pipe_rack, fence, gravel_pad, stack, light_pole, join_by_material, tri_count, export_glb,
    render_preview
)

def build_transformer_station():
    """Build a 500/230 kV transformer station."""
    reset_scene()

    # ESTIMATE: Site dimensions
    site_width = 400.0
    site_depth = 250.0
    site_height = 0.0

    # Create gravel yard
    gravel_pad("gravel_yard", site_width, site_depth)

    # Split into 500 kV and 230 kV areas
    # ESTIMATE: 500 kV area is larger
    area_500kV_width = site_width * 0.6
    area_500kV_depth = site_depth * 0.7

    # 500 kV bays - A-frame structures
    # ESTIMATE: 3 bays, each 25m tall
    bay_spacing = 30.0
    bay_start_x = -area_500kV_width / 2 + bay_spacing / 2
    bay_start_y = -area_500kV_depth / 2 + 20.0

    for i in range(3):
        bay_x = bay_start_x + i * bay_spacing
        # A-frame structure
        a_frame_height = 25.0
        a_frame_width = 12.0
        a_frame_depth = 8.0

        # Main vertical posts
        post_width = 0.5
        post_depth = 0.5
        post_height = a_frame_height

        # Left post
        box(f"500kV_bay_{i}_left_post", (post_width, post_depth, post_height),
            (bay_x - a_frame_width/2, bay_start_y, post_height/2), "steel_grey")
        # Right post
        box(f"500kV_bay_{i}_right_post", (post_width, post_depth, post_height),
            (bay_x + a_frame_width/2, bay_start_y, post_height/2), "steel_grey")
        # Cross beam at top
        box(f"500kV_bay_{i}_cross_beam", (a_frame_width, 0.3, 0.3),
            (bay_x, bay_start_y, a_frame_height), "steel_grey")
        # Diagonal braces
        brace_width = 0.3
        brace_height = math.sqrt((a_frame_width/2)**2 + (a_frame_height/2)**2)
        # Left diagonal
        box(f"500kV_bay_{i}_left_brace", (brace_width, brace_width, brace_height),
            (bay_x - a_frame_width/4, bay_start_y, brace_height/2), "steel_grey")
        # Right diagonal
        box(f"500kV_bay_{i}_right_brace", (brace_width, brace_width, brace_height),
            (bay_x + a_frame_width/4, bay_start_y, brace_height/2), "steel_grey")

        # Dead-end structures
        dead_end_height = 20.0
        dead_end_width = 8.0
        dead_end_depth = 4.0

        box(f"500kV_bay_{i}_dead_end", (dead_end_width, dead_end_depth, dead_end_height),
            (bay_x, bay_start_y + 15.0, dead_end_height/2), "steel_grey")

        # SF6 circuit breakers (3 per bay)
        for j in range(3):
            breaker_x = bay_x + (j - 1) * 5.0
            breaker_y = bay_start_y + 10.0
            breaker_height = 8.0
            breaker_width = 2.0
            breaker_depth = 2.0

            # Breaker base
            box(f"500kV_bay_{i}_breaker_{j}_base", (breaker_width, breaker_depth, 1.0),
                (breaker_x, breaker_y, 0.5), "steel_grey")
            # Insulator column
            insulator_height = breaker_height - 1.0
            cyl(f"500kV_bay_{i}_breaker_{j}_insulator", 0.2, insulator_height,
                (breaker_x, breaker_y, insulator_height/2), "steel_grey")
            # Breaker tank
            box(f"500kV_bay_{i}_breaker_{j}_tank", (breaker_width*0.8, breaker_depth*0.8, 2.0),
                (breaker_x, breaker_y, breaker_height - 1.0), "steel_grey")

        # Disconnect switches
        switch_radius = 1.5
        switch_height = 3.0
        for j in range(2):
            switch_x = bay_x + (j - 0.5) * 8.0
            switch_y = bay_start_y - 8.0
            # Rotating post
            cyl(f"500kV_bay_{i}_switch_{j}_post", 0.2, switch_height,
                (switch_x, switch_y, switch_height/2), "steel_grey")
            # Insulator
            cyl(f"500kV_bay_{i}_switch_{j}_insulator", 0.1, switch_height*0.8,
                (switch_x, switch_y, switch_height*0.9), "steel_grey")
            # Switch blade
            box(f"500kV_bay_{i}_switch_{j}_blade", (0.2, 0.2, 2.0),
                (switch_x, switch_y, switch_height + 1.0), "steel_grey")

        # Current and voltage transformers
        for j in range(2):
            trans_x = bay_x + (j - 0.5) * 6.0
            trans_y = bay_start_y - 15.0
            # Pedestal
            box(f"500kV_bay_{i}_transformer_{j}_pedestal", (1.5, 1.5, 2.0),
                (trans_x, trans_y, 1.0), "concrete")
            # Transformer
            cyl(f"500kV_bay_{i}_transformer_{j}", 0.8, 1.5,
                (trans_x, trans_y, 3.0), "steel_grey")

        # Tubular rigid bus
        bus_radius = 0.3
        bus_height = 6.0
        bus_points = [
            (bay_x - 10.0, bay_start_y + 5.0, bus_height),
            (bay_x, bay_start_y + 5.0, bus_height),
            (bay_x + 10.0, bay_start_y + 5.0, bus_height)
        ]
        pipe(f"500kV_bay_{i}_bus", bus_points, bus_radius, "steel_grey")

        # Post insulators for bus
        for point in bus_points:
            cyl(f"500kV_bay_{i}_bus_insulator", 0.1, 2.0,
                (point[0], point[1], 2.0), "steel_grey")

    # Perimeter fence
    fence("perimeter_fence", site_width, site_depth, 2.4)

    # Print triangle count
    print(f"Triangle count: {tri_count()}")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', required=True, help='Output GLB path')
    parser.add_argument('--preview', help='Preview PNG path (optional)')
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    args = parser.parse_args(argv)
    build_transformer_station()

    # Join meshes by material
    join_by_material("Collection")

    # Export GLB
    export_glb(args.out)

    # Render preview if requested
    if args.preview:
        render_preview(args.preview)

if __name__ == '__main__':
    main()
