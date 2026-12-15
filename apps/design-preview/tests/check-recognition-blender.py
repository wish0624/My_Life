"""Optional geometry check on the measured scan, independent of the browser."""
import sys

import bpy
from mathutils import Vector


if not bpy.app.background:
    raise RuntimeError("Use a separate Blender process with --background.")
path = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path)
scene = bpy.context.scene
meshes = [obj for obj in scene.objects if obj.type == "MESH"]
points = [obj.matrix_world @ Vector(p) for obj in meshes for p in obj.bound_box]
dimensions = [max(p[i] for p in points) - min(p[i] for p in points) for i in range(3)]
print("Building dimensions including wall thickness", dimensions)
assert all(abs(a-b) < .025 for a,b in zip(dimensions, [10.58, 7.48, 2.96]))
assert not any(image.has_data for image in bpy.data.images)
total = 0
for name, expected in [("客餐厅",36.591),("主卧",16.192),("书房",15.928),("厨房",7.209)]:
    slab = bpy.data.objects[name]
    area = sum(face.area for face in slab.data.polygons if face.normal.z > .99)
    assert abs(area - expected) < .1, (name, area)
    assert abs(slab.dimensions.z - .16) < .001
    print(name, round(area,3))
    total += area
assert abs(total-75.92)<.03
deps = bpy.context.evaluated_depsgraph_get()


def blocked(x, y, vertical, height):
    # The plan's positive Y corresponds to Blender's negative Y after import.
    direction = Vector((1, 0, 0) if vertical else (0, -1, 0))
    origin = Vector((x,-y,height)) - direction * .24
    return scene.ray_cast(deps, origin, direction, distance=.48)[0]


doors = [(7.1,3.04,True),(7.1,6.525,True),(5.58,5.75,False),(2.66,8.42,False)]
windows = [(3.845,1.12,False),(9.235,1.12,False),(1.1,5.555,True),
           (11.50,6.505,True),(5.69,8.42,False)]
for pos in doors + windows:
    assert not blocked(*pos,1.2), pos
    assert blocked(*pos,2.6), pos
    assert blocked(*pos,.4) == (pos in windows), pos
print("PASS four floor slabs, total area, four doors and five windows, no image payload")
