"""Optional, independent Blender check of the GLB downloaded by architecture-browser.mjs."""

import sys

import bpy
from mathutils import Vector


def dimensions(objects):
    vertices = [obj.matrix_world @ Vector(p) for obj in objects for p in obj.bound_box]
    return tuple(round(max(v[i] for v in vertices) - min(v[i] for v in vertices), 5) for i in range(3))


def blocked(depth, height):
    # The glTF importer maps the floor's positive Z direction onto Blender's negative Y.
    origin = Vector((4.75, -depth, height))
    return bpy.context.scene.ray_cast(deps, origin, Vector((1, 0, 0)), distance=0.7)[0]


if not bpy.app.background:
    raise RuntimeError("Run this check in a separate Blender process with --background.")
path = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path)
meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
print("Model", len(meshes), dimensions(meshes))
assert dimensions(meshes) == (8.76, 6.76, 2.96)
for room, expected in [
    ("客厅", (5.10, 6.60, 0.16)),
    ("书房", (3.50, 3.06, 0.16)),
    ("卧室", (3.50, 3.54, 0.16)),
]:
    result = dimensions([bpy.data.objects[room]])
    print(room, result)
    assert result == expected
assert not any(image.has_data for image in bpy.data.images)
deps = bpy.context.evaluated_depsgraph_get()
assert not blocked(2.3, 1) and not blocked(3.8, 1)
assert blocked(2.3, 2.65) and blocked(3.12, 1)
print("PASS Blender dimensions and aperture raycasts")
