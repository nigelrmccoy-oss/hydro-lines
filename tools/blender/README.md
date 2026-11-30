# Blender Kit for Ontario Power Grid Game

This directory contains Blender Python scripts for creating 3D models of power grid components.

## Usage

All scripts are designed to run in Blender's headless mode. They import the shared kit module:

```python
import sys
import os
sys.path.insert(0, os.path.dirname(__file__))
import kit as L
```

## Available Generators

### Transmission Tower
```bash
blender -b -P tools/blender/build_tower.py -- --out data/models/tower.glb --preview data/models/previews/tower.png
```

### Substation
```bash
blender -b -P tools/blnder/build_substation.py -- --out data/models/substation.glb --preview data/models/previews/substation.png
```

### Transmission Line
```bash
blender -b -P tools/blender/build_line.py -- --out data/models/line.glb --preview data/models/previews/line.png
```

## Model Specifications

All models are:
- Generic and unbranded (no logos or company names)
- Realistic proportions based on public sources
- Optimized for browser rendering
- Exported as glTF binary (Y-up)
- Origin at ground level in the center of the site
- Under stated triangle budgets

## Notes

1. All dimensions are in meters (1 Blender unit = 1 meter)
2. Z-up in Blender, Y-up in exported glTF
3. Models should be recognizable at game camera distance
4. No security-sensitive details beyond public aerial imagery
5. Every estimated dimension is marked with `# ESTIMATE` comment
