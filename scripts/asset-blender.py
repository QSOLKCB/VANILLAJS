# SPDX-License-Identifier: Apache-2.0
"""Run with factory-startup Blender. Generate the original ramp or check its baked re-export."""
import json
from pathlib import Path
import struct
import sys
from math import pi
import bpy

directory = Path(__file__).resolve().parents[1] / "tests/fixtures/asset-gateway"
args = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)


def world_points():
    bpy.context.view_layer.update()
    return sorted(set(tuple(round(c, 6) for c in obj.matrix_world @ v.co)
                      for obj in bpy.context.scene.objects if obj.type == 'MESH'
                      for v in obj.data.vertices))


if args == ["generate"]:
    mesh = bpy.data.meshes.new("Ramp")
    mesh.from_pydata([(x, y, z) for y in (0, 2) for x, z in ((0, 0), (3, 0), (0, 1))],
                     [], [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)])
    frame = bpy.data.objects.new("Frame", None)
    frame.location = (2, 3, 1)
    frame.rotation_euler.z = pi / 2
    ramp = bpy.data.objects.new("Ramp", mesh)
    ramp.parent = frame
    ramp.location = (1, -1, 0.5)
    ramp.scale = (2, 0.5, 1.5)
    for obj in (frame, ramp):
        bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.update()
    print("Blender pivot", tuple(ramp.matrix_world.translation), "world", world_points())
    glb = directory / "ramp.glb"
    bpy.ops.export_scene.gltf(filepath=str(glb), export_format='GLB', export_yup=True,
                              export_animations=False, export_materials='NONE')
    data = glb.read_bytes()
    size, = struct.unpack_from("<I", data, 12)
    doc = json.loads(data[20:20+size])
    doc["buffers"][0]["uri"] = "https://assets.invalid/ramp.bin"
    (directory / "linked.gltf").write_text(json.dumps(doc, indent=2) + "\n", encoding="utf8")
elif len(args) == 2 and args[0] == "check":
    bpy.ops.import_scene.gltf(filepath=str(directory / "ramp.glb"))
    source = world_points()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(Path(args[1]).resolve()))
    baked = world_points()
    expected = sorted((x, y, z) for x in (2, 3) for y, z in ((4, 1.5), (10, 1.5), (4, 3)))
    for points in (source, baked):
        assert len(points) == len(expected)
        error = max(min(max(abs(a-b) for a, b in zip(p, q)) for q in points) for p in expected)
        assert error <= 2e-6, (error, points)
        print("World corner maximum component error (metres)", error)
    assert len(bpy.context.scene.objects) == 1
    assert tuple(bpy.context.scene.objects[0].matrix_world.translation) == (0, 0, 0)
else:
    raise ValueError("Use -- generate or -- check path/to/baked.glb")
