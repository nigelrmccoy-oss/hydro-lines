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

    # 230 kV bays - smaller scale
    # ESTIMATE: 230 kV area dimensions
    area_230kV_width = site_width * 0.4
    area_230kV_depth = site_depth * 0.4
    area_230kV_x = site_width / 2 - area_230kV_width / 2
    area_230kV_y = -site_depth / 2 + area_230kV_depth / 2

    # 230 kV bays - gantry structures
    # ESTIMATE: 2 bays, each 15m tall
    bay_230_spacing = 20.0
    bay_230_start_x = area_230kV_x - area_230kV_width / 2 + bay_230_spacing / 2
    bay_230_start_y = area_230kV_y - area_230kV_depth / 2 + 15.0

    for i in range(2):
        bay_x = bay_230_start_x + i * bay_230_spacing
        # Gantry structure
        gantry_height = 15.0
        gantry_width = 8.0
        gantry_depth = 6.0

        # Main vertical posts
        post_230_width = 0.4
        post_230_depth = 0.4
        post_230_height = gantry_height

        # Left post
        box(f"230kV_bay_{i}_left_post", (post_230_width, post_230_depth, post_230_height),
            (bay_x - gantry_width/2, bay_230_start_y, post_230_height/2), "steel_grey")
        # Right post
        box(f"230kV_bay_{i}_right_post", (post_230_width, post_230_depth, post_230_height),
            (bay_x + gantry_width/2, bay_230_start_y, post_230_height/2), "steel_grey")
        # Cross beam at top
        box(f"230kV_bay_{i}_cross_beam", (gantry_width, 0.2, 0.2),
            (bay_x, bay_230_start_y, gantry_height), "steel_grey")
        # Diagonal braces
        brace_230_width = 0.2
        brace_230_height = math.sqrt((gantry_width/2)**2 + (gantry_height/2)**2)
        # Left diagonal
        box(f"230kV_bay_{i}_left_brace", (brace_230_width, brace_230_width, brace_230_height),
            (bay_x - gantry_width/4, bay_230_start_y, brace_230_height/2), "steel_grey")
        # Right diagonal
        box(f"230kV_bay_{i}_right_brace", (brace_230_width, brace_230_width, brace_230_height),
            (bay_x + gantry_width/4, bay_230_start_y, brace_230_height/2), "steel_grey")

        # Dead-end structures for 230 kV
        dead_end_230_height = 15.0
        dead_end_230_width = 6.0
        dead_end_230_depth = 3.0

        box(f"230kV_bay_{i}_dead_end", (dead_end_230_width, dead_end_230_depth, dead_end_230_height),
            (bay_x, bay_230_start_y + 10.0, dead_end_230_height/2), "steel_grey")

        # SF6 circuit breakers (2 per bay for 230 kV)
        for j in range(2):
            breaker_x = bay_x + (j - 0.5) * 4.0
            breaker_y = bay_230_start_y + 8.0
            breaker_height = 6.0
            breaker_width = 1.5
            breaker_depth = 1.5

            # Breaker base
            box(f"230kV_bay_{i}_breaker_{j}_base", (breaker_width, breaker_depth, 0.8),
                (breaker_x, breaker_y, 0.4), "steel_grey")
            # Insulator column
            insulator_height = breaker_height - 0.8
            cyl(f"230kV_bay_{i}_breaker_{j}_insulator", 0.15, insulator_height,
                (breaker_x, breaker_y, 0.4 + insulator_height/2), "steel_grey")
            # Breaker tank
            box(f"230kV_bay_{i}_breaker_{j}_tank", (breaker_width*0.7, breaker_depth*0.7, 1.5),
                (breaker_x, breaker_y, breaker_height - 0.75), "steel_grey")

        # Disconnect switches for 230 kV
        switch_230_radius = 1.2
        switch_230_height = 2.5
        for j in range(2):
            switch_x = bay_x + (j - 0.5) * 6.0
            switch_y = bay_230_start_y - 6.0
            # Rotating post
            cyl(f"230kV_bay_{i}_switch_{j}_post", 0.15, switch_230_height,
                (switch_x, switch_y, switch_230_height/2), "steel_grey")
            # Insulator
            cyl(f"230kV_bay_{i}_switch_{j}_insulator", 0.1, switch_230_height*0.7,
                (switch_x, switch_y, switch_230_height*0.8), "steel_grey")
            # Switch blade
            box(f"230kV_bay_{i}_switch_{j}_blade", (0.15, 0.15, 1.5),
                (switch_x, switch_y, switch_230_height + 0.75), "steel_grey")

        # Current and voltage transformers for 230 kV
        for j in range(2):
            trans_x = bay_x + (j - 0.5) * 4.5
            trans_y = bay_230_start_y - 12.0
            # Pedestal
            box(f"230kV_bay_{i}_transformer_{j}_pedestal", (1.2, 1.2, 1.5),
                (trans_x, trans_y, 0.75), "concrete")
            # Transformer
            cyl(f"230kV_bay_{i}_transformer_{j}", 0.6, 1.2,
                (trans_x, trans_y, 2.25), "steel_grey")

        # Tubular rigid bus for 230 kV
        bus_230_radius = 0.2
        bus_230_height = 5.0
        bus_230_points = [
            (bay_x - 8.0, bay_230_start_y + 4.0, bus_230_height),
            (bay_x, bay_230_start_y + 4.0, bus_230_height),
            (bay_x + 8.0, bay_230_start_y + 4.0, bus_230_height)
        ]
        pipe(f"230kV_bay_{i}_bus", bus_230_points, bus_230_radius, "steel_grey")

        # Post insulators for 230 kV bus
        for point in bus_230_points:
            cyl(f"230kV_bay_{i}_bus_insulator", 0.1, 1.5,
                (point[0], point[1], 1.5), "steel_grey")

    # 4 large autotransformers
    # ESTIMATE: Autotransformer dimensions based on typical 500/230 kV units
    transformer_spacing = 30.0
    transformer_start_x = -site_width / 4
    transformer_start_y = 0.0

    for i in range(4):
        trans_x = transformer_start_x + i * transformer_spacing
        trans_y = transformer_start_y

        # Concrete pad
        pad_size = (20.0, 12.0, 0.5)
        box(f"transformer_{i}_pad", pad_size,
            (trans_x, trans_y, pad_size[2]/2), "concrete")

        # Oil containment curb
        curb_height = 0.3
        curb_width = 0.2
        # Front curb
        box(f"transformer_{i}_curb_front", (pad_size[0] + 1.0, curb_width, curb_height),
            (trans_x, trans_y - pad_size[1]/2 - curb_width/2, curb_height/2), "concrete")
        # Back curb
        box(f"transformer_{i}_curb_back", (pad_size[0] + 1.0, curb_width, curb_height),
            (trans_x, trans_y + pad_size[1]/2 + curb_width/2, curb_height/2), "concrete")
        # Side curbs
        box(f"transformer_{i}_curb_left", (curb_width, pad_size[1] + 1.0, curb_height),
            (trans_x - pad_size[0]/2 - curb_width/2, trans_y, curb_height/2), "concrete")
        box(f"transformer_{i}_curb_right", (curb_width, pad_size[1] + 1.0, curb_height),
            (trans_x + pad_size[0]/2 + curb_width/2, trans_y, curb_height/2), "concrete")

        # Firewall between transformers (except last one)
        if i < 3:
            firewall_width = 0.2
            firewall_height = 3.0
            firewall_loc = (trans_x + pad_size[0]/2 + firewall_width/2 + transformer_spacing/2 - pad_size[0]/2,
                           trans_y, firewall_height/2)
            box(f"firewall_{i}", (firewall_width, pad_size[1] + 2.0, firewall_height),
                firewall_loc, "concrete")

        # Main transformer tank
        tank_height = 9.0
        tank_width = 12.0
        tank_depth = 6.0
        box(f"transformer_{i}_tank", (tank_width, tank_depth, tank_height),
            (trans_x, trans_y, tank_height/2), "steel_grey")

        # Radiator banks (3 sides)
        radiator_width = 0.3
        radiator_height = 2.0
        radiator_depth = 0.1
        # Front radiators
        for j in range(4):
            rad_x = trans_x + (j - 1.5) * 2.5
            box(f"transformer_{i}_radiator_front_{j}", (2.0, radiator_depth, radiator_height),
                (rad_x, trans_y - tank_depth/2 - radiator_depth/2, tank_height/2 + radiator_height/2), "steel_grey")
        # Side radiators (left)
        for j in range(3):
            rad_y = trans_y + (j - 1) * 2.0
            box(f"transformer_{i}_radiator_left_{j}", (radiator_depth, 1.5, radiator_height),
                (trans_x - tank_width/2 - radiator_depth/2, rad_y, tank_height/2 + radiator_height/2), "steel_grey")
        # Side radiators (right)
        for j in range(3):
            rad_y = trans_y + (j - 1) * 2.0
            box(f"transformer_{i}_radiator_right_{j}", (radiator_depth, 1.5, radiator_height),
                (trans_x + tank_width/2 + radiator_depth/2, rad_y, tank_height/2 + radiator_height/2), "steel_grey")

        # Conservator tank
        conservator_radius = 1.5
        conservator_height = 3.0
        cyl(f"transformer_{i}_conservator", conservator_radius, conservator_height,
            (trans_x, trans_y - tank_depth/2 - conservator_radius - 0.5, tank_height + conservator_height/2), "steel_grey")

        # Bushings (8 m tall)
        bushing_radius = 0.3
        bushing_height = 8.0
        bushing_points = [
            (trans_x - tank_width/2 + 2.0, trans_y - tank_depth/2, bushing_height),
            (trans_x - tank_width/2 + 2.0, trans_y + tank_depth/2, bushing_height),
            (trans_x + tank_width/2 - 2.0, trans_y - tank_depth/2, bushing_height),
            (trans_x + tank_width/2 - 2.0, trans_y + tank_depth/2, bushing_height)
        ]
        for j, point in enumerate(bushing_points):
            cyl(f"transformer_{i}_bushing_{j}", bushing_radius, bushing_height,
                (point[0], point[1], bushing_height/2), "steel_grey")

    # Control/relay building
    # ESTIMATE: Building dimensions
    building_width = 25.0
    building_depth = 15.0
    building_height = 8.0
    building_x = site_width / 4
    building_y = -site_depth / 4

    metal_building("control_building", building_width, building_depth, building_height,
                   (building_x, building_y, building_height/2), "cladding_beige")

    # Cable trenches
    # ESTIMATE: 4 trenches connecting components
    trench_width = 0.3
    trench_height = 0.2
    trench_depth = 0.1

    # Trench from control building to first transformer
    trench_points = [
        (building_x, building_y - building_depth/2, 0),
        (building_x, building_y - building_depth/2, 0),
        (transformer_start_x - building_width/2, transformer_start_y - pad_size[1]/2, 0)
    ]
    for i, point in enumerate(trench_points):
        box(f"trench_{i}", (trench_width, trench_depth, trench_height),
            (point[0], point[1], trench_height/2), "concrete")

    # Trench connecting transformers
    for i in range(3):
        trench_start = (transformer_start_x + i * transformer_spacing + pad_size[0]/2,
                        transformer_start_y, 0)
        trench_end = (transformer_start_x + (i+1) * transformer_spacing - pad_size[0]/2,
                      transformer_start_y, 0)
        box(f"trench_transformer_{i}", (trench_width, trench_depth, trench_height),
            ((trench_start[0] + trench_end[0])/2, trench_start[1], trench_height/2), "concrete")

    # Capacitor bank or static VAR compensator
    # ESTIMATE: Dimensions based on typical equipment
    cap_width = 8.0
    cap_depth = 6.0
    cap_height = 4.0
    cap_x = -site_width / 4
    cap_y = site_depth / 4

    # Base structure
    box(f"capacitor_base", (cap_width, cap_depth, 1.0),
        (cap_x, cap_y, 0.5), "concrete")

    # Capacitor modules (6 modules)
    module_width = 1.5
    module_depth = 1.0
    module_height = 3.0
    module_spacing = 1.0

    for i in range(6):
        module_x = cap_x - cap_width/2 + i * (module_width + module_spacing)
        box(f"capacitor_module_{i}", (module_width, module_depth, module_height),
            (module_x, cap_y, module_height/2), "steel_grey")

    # Reactor coils on top
    coil_radius = 0.8
    coil_height = 0.5
    for i in range(3):
        coil_x = cap_x - cap_width/4 + i * 2.0
        cyl(f"capacitor_coil_{i}", coil_radius, coil_height,
            (coil_x, cap_y + cap_depth/2 - coil_radius, cap_height + coil_height/2), "steel_grey")

    # Shunt reactor
    # ESTIMATE: Dimensions
    reactor_radius = 2.0
    reactor_height = 3.0
    reactor_x = site_width / 4
    reactor_y = site_depth / 4

    # Base
    box(f"reactor_base", (4.0, 4.0, 1.0),
        (reactor_x, reactor_y, 0.5), "concrete")

    # Reactor tank
    cyl(f"reactor_tank", reactor_radius, reactor_height,
        (reactor_x, reactor_y, reactor_height/2), "steel_grey")

    # Cooling fins
    fin_width = 0.2
    fin_height = 0.3
    for i in range(8):
        angle = i * math.pi / 4
        fin_x = reactor_x + reactor_radius * math.cos(angle)
        fin_y = reactor_y + reactor_radius * math.sin(angle)
        box(f"reactor_fin_{i}", (fin_width, fin_height, fin_height),
            (fin_x, fin_y, reactor_height/2 + fin_height/2), "steel_grey")

    # Light poles around perimeter
    # ESTIMATE: 8 light poles
    for i in range(8):
        angle = i * math.pi / 4
        x = math.cos(angle) * (site_width / 2 - 10.0)
        y = math.sin(angle) * (site_depth / 2 - 10.0)
        light_pole((x, y, 0))

    # Perimeter fence with gate
    fence("perimeter_fence", site_width, site_depth, 2.4)

    # Access road
    # ESTIMATE: Road dimensions
    road_width = 8.0
    road_depth = 0.2
    road_height = 0.1

    # Main access road
    box(f"access_road", (road_width, site_depth + 20.0, road_height),
        (0, -site_depth/2 - 10.0, road_height/2), "asphalt")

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
