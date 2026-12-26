"""Render the trailer cover from the editable rack scene."""
import sys
from pathlib import Path
import bpy
from mathutils import Vector

sc = bpy.context.scene
out = Path(__file__).resolve().parents[1] / ".capture"
out.mkdir(exist_ok=True)
draft = "draft" in sys.argv
sc.render.resolution_x = 1480 if draft else 2960
sc.render.resolution_y = 610 if draft else 1220
sc.render.film_transparent = False
sc.render.filepath = str(out / "studio.png")
sc.camera.data.ortho_scale = 18.7
sc.cycles.samples = 4 if draft else 18
sc.cycles.max_bounces = 4
sc.world.node_tree.nodes["Background"].inputs[1].default_value = .18

right = Vector((.891, .454, 0))
back = Vector((-.454, .891, 0))
up = Vector((0, 0, 1))
rack = [o for o in sc.objects if "Studio" not in o.users_collection[0].name]
# Retain the two satellite cabinets with linked geometry. The front
# unit gets independent light guides and trim.
for x in (1.88, 6.87):
    for obj in rack:
        other = obj.copy()
        other.location += right * x + back * 2.74
        obj.users_collection[0].objects.link(other)

accents = {}
for key, color in [("Trim", (.005, .55, .4, 1)), ("Status light", (.02, 1, .56, 1))]:
    accent = bpy.data.materials[key].copy()
    shader = accent.node_tree.nodes["Principled BSDF"]
    for field in ("Base Color", "Emission Color"):
        shader.inputs[field].default_value = color
    accents[key] = accent
for obj in rack:
    obj.location = obj.location * 1.22 + right * 4.41 - back * 2.23
    obj.scale *= 1.22
    mat = obj.material_slots[0]
    if mat.material.name in accents:
        new = accents[mat.material.name]
        mat.link = "OBJECT"
        mat.material = new

floor = bpy.data.objects["Studio bounce"]
floor.visible_camera = True
floor.scale.x = floor.scale.y = 5
surface = floor.active_material.node_tree.nodes["Principled BSDF"]
surface.inputs["Base Color"].default_value = (.009, .028, .04, 1)
surface.inputs["Roughness"].default_value = .31
surface.inputs["Metallic"].default_value = .38

for lamp in (o for o in sc.objects if o.type == "LIGHT"):
    lamp.location += right * 4.41 - back
    lamp.data.energy *= 1.19


def strip(name, x, y, z, tint, power, size):
    light = bpy.data.lights.new(name, "AREA")
    light.shape = "DISK"
    light.size, light.energy, light.color = size, power, tint
    lamp = bpy.data.objects.new(name, light)
    lamp.location = right * x + back * y + up * z
    sc.collection.objects.link(lamp)


strip("Teal edge", 4.6, 4.6, 5, (.08, 1, .8), 1250, 4.5)
strip("Ice blue", 7.6, -.2, 4.8, (.45, .71, 1), 360, 3)
strip("Floor glow", 4.6, -2.23, .36, (.05, 1, .74), 60, 4.3)

# Inlaid light paths on the dark floor.
glow = bpy.data.materials.new("Signal path")
glow.diffuse_color = (.04, .8, .65, 1)
shader = glow.node_tree.nodes["Principled BSDF"]
shader.inputs["Emission Color"].default_value = (.02, .89, .64, 1)
shader.inputs["Emission Strength"].default_value = 1.7
for points in [[(-3, -6.9), (1.55, -6.9), (4.41, -2.23)],
               [(4.41, -2.23), (1.88, 2.74), (-.66, 2.74), (-3.88, -7.23), (-4.65, -12.4)],
               [(4.41, -2.23), (6.87, 2.74), (13.5, 2.74)],
               [(4.41, -2.23), (7.8, -5.15), (15, -5.15)]]:
    line = bpy.data.curves.new("Channel", "CURVE")
    line.dimensions = "3D"
    line.bevel_depth = .018
    line.bevel_resolution = 2
    spline = line.splines.new("POLY")
    spline.points.add(len(points)-1)
    for p, (x, y) in zip(spline.points, points):
        p.co = (*(right * x + back * y + up * .005), 1)
    line.materials.append(glow)
    sc.collection.objects.link(bpy.data.objects.new("Light path", line))
bpy.ops.render.render(write_still=True)
