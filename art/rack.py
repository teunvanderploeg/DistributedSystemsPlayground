"""Generate Quorum's rack in a fresh Blender process. See art/README.md."""
import math
import sys
from pathlib import Path
import bpy
import bmesh
from mathutils import Euler, Vector

if not bpy.app.background:
    raise RuntimeError("Run as a background job in a clean Blender instance.")

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
quick = "draft" in args
out = Path(__file__).resolve().parents[1] / ".capture"
out.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.name = "Quorum · edge rack"
sc.render.engine = "CYCLES"
sc.cycles.samples = 5 if quick else 30
sc.cycles.max_bounces = 5
sc.cycles.use_denoising = True
sc.cycles.seed = 29
sc.render.film_transparent = True
sc.render.resolution_x = sc.render.resolution_y = 600 if quick else 840
sc.render.resolution_percentage = 100
sc.render.image_settings.file_format = "PNG"
sc.render.image_settings.color_mode = "RGBA"
sc.view_settings.view_transform = "AgX"
sc.view_settings.look = "AgX - Medium High Contrast"
sc.world = bpy.data.worlds.new("Light tent")
sc.world.node_tree.nodes["Background"].inputs[0].default_value = (.61, .71, .86, 1)
sc.world.node_tree.nodes["Background"].inputs[1].default_value = .46
bpy.context.preferences.filepaths.save_version = 0


def group(name):
    global collection
    collection = bpy.data.collections.new(name)
    sc.collection.children.link(collection)


def rgb(code):
    return tuple(((v / 255 + .055) / 1.055) ** 2.4 for v in bytes.fromhex(code)) + (1,)


def finish(name, color, metal=0, rough=.35, light=0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = rgb(color)
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = rgb(color)
    p.inputs["Metallic"].default_value = metal
    p.inputs["Roughness"].default_value = rough
    p.inputs["Emission Color"].default_value = rgb(color)
    p.inputs["Emission Strength"].default_value = light
    return m


def item(name, data, pos, rotation=(0, 0, 0)):
    obj = bpy.data.objects.new(name, data)
    collection.objects.link(obj)
    obj.location = pos
    obj.rotation_euler = rotation
    return obj


# Linked meshes keep the repeated drive parts and louvers inexpensive.
meshes = {}
def part(name, pos, size, material, bevel=.008, sides=0, rotation=(0, 0, 0)):
    key = (size, material.name, bevel, sides)
    if key not in meshes:
        mesh = bpy.data.meshes.new(name)
        bm = bmesh.new()
        if sides:
            bmesh.ops.create_cone(bm, cap_ends=True, segments=sides,
                                  radius1=size[0] / 2, radius2=size[0] / 2, depth=size[2])
        else:
            bmesh.ops.create_cube(bm, size=1)
            bmesh.ops.scale(bm, verts=list(bm.verts), vec=size)
        if bevel:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(min(size) * .46, bevel),
                            segments=4 if bevel >= .02 else 2, affect="EDGES")
        bm.to_mesh(mesh)
        bm.free()
        mesh.materials.append(material)
        meshes[key] = mesh
    return item(name, meshes[key], pos, rotation)


def cable(name, points, radius, material):
    c = bpy.data.curves.new(name, "CURVE")
    c.dimensions = "3D"
    c.resolution_u = 12
    c.bevel_depth = radius
    c.bevel_resolution = 4
    c.use_fill_caps = True
    curve = c.splines.new("BEZIER")
    curve.bezier_points.add(len(points) - 1)
    for p, co in zip(curve.bezier_points, points):
        p.co = co
        p.handle_left_type = p.handle_right_type = "AUTO"
    c.materials.append(material)
    return item(name, c, (0, 0, 0))


def legend(text, pos, size, material, face=True):
    data = bpy.data.curves.new("Silkscreen", "FONT")
    data.body = text
    data.align_x = "CENTER"
    data.align_y = "CENTER"
    data.size = size
    data.materials.append(material)
    item(text, data, pos, (math.pi / 2 if face else 0, 0, 0))


aluminum = finish("Brushed aluminium", "a6b1bd", .78, .36)
bright = finish("Cut aluminium", "e2ebf5", .83, .25)
body = finish("Graphite powder coat", "37434f", .58, .36)
rail = finish("Anodized rails", "536578", .74, .31)
black = finish("Black rack steel", "161d27", .56, .39)
panel = finish("Titanium", "475463", .55, .4)
bay = finish("Drive carriers", "222e39", .48, .41)
rubber = finish("Rubber", "0e141b", .05, .6)
hole = finish("Recess", "04070b", .03, .86)
white = finish("Asset labels", "eaf2fa", .08, .45)
safety = finish("Release catches", "e49e36", .17, .36)
jacket = finish("Cable jacket", "009e93", .04, .33)
cyan = finish("Second patch lead", "3885c4", .07, .32)
trim = finish("Trim", "bac9d6", .58)
signal = finish("Status light", "4bcfff", .05, .26, 3)
green = finish("Link", "19ff9b", .1, .2, 4)
orange = finish("Activity", "ffbc38", .1, .2, 4)
glass = finish("Smoked glass", "07121a", .28, .14)
front = (math.pi / 2, 0, 0)
side = (0, math.pi / 2, 0)


def bolt(x, y, z, direction=front):
    part("Captive screw", (x, y, z), (.043, .043, .018), aluminum, .004, 12, direction)
    d = Vector((0, 0, .009))
    d.rotate(Euler(direction))
    part("Hex socket", Vector((x, y, z)) + d, (.021, .021, .004), black, 0, 6, direction)



group("01  Raised chassis and skirt")
part("Rubber isolation", (0, 0, .036), (2.43, 2.52, .072), rubber, .034)
part("Footplate", (0, 0, .097), (2.58, 2.65, .11), rail, .045)
part("Recessed reveal", (0, 0, .169), (2.49, 2.57, .068), black, .025)
part("ID light guide", (0, 0, .174), (2.51, 2.59, .037), signal, .018)
part("Stepped skirt", (0, 0, .25), (2.55, 2.63, .115), trim, .04)
part("Enclosure", (0, .02, 1.34), (2.31, 2.36, 2.14), black, .06)
for x in (-1.133, 1.133):
    part("Vertical frame", (x, .003, 1.333), (.16, 2.47, 2.14), body, .04)
    part("Extrusion", (x, -1.244, 1.34), (.145, .092, 2.08), trim, .026)
    part("Inset", (x, -1.293, 1.34), (.078, .012, 1.94), black)
    for z in (.447, .91, 1.39, 1.88, 2.236):
        bolt(x, -1.302, z)
    part("Locator", (x, -1.303, 2.053), (.044, .014, .155), signal)

group("02  Service panels and ventilation")
for sign in (-1, 1):
    x = sign * 1.208
    part("Outer skin", (x, .044, 1.34), (.056, 2.253, 1.95), panel, .023)
    part("Rear upright", (x, 1.223, 1.335), (.09, .089, 2.08), rail, .018)
    part("Gasket", (x, -1.137, 1.34), (.06, .045, 2.054), rubber)
    part("Service latch", (x + sign * .033, .02, 1.92), (.025, .32, .112), body)
    part("Latch lever", (x + sign * .045, .02, 1.92), (.02, .223, .053), black)
    for k in range(23):
        y = -.88 + k * .081
        for z, h in ((.805, .53), (2.115, .136)):
            part("Stamped vent", (x + sign * .028, y, z), (.011, .04, h), black, .005)
            part("Vent lip", (x + sign * .031, y + .02, z), (.01, .012, h), aluminum)
    for y in (-1., 1.08):
        for z in (.47, 2.20):
            bolt(x + sign * .035, y, z, side)

part("Lid gasket", (0, 0, 2.386), (2.43, 2.50, .064), rubber, .024)
part("Lid", (0, 0, 2.456), (2.5, 2.59, .124), trim, .047)
part("Inset border", (0, .045, 2.517), (2.207, 2.236, .008), rail)
part("Access hatch", (0, .045, 2.524), (2.175, 2.20, .012), aluminum)
for x in (-.99, .99):
    for y in (-.961, 1.051):
        bolt(x, y, 2.533, (0, 0, 0))
for i in range(24):
    for y in (.45, .8):
        part("Top exhaust", ((i - 11.5) * .074, y, 2.53), (.04, .276, .007), body)
part("Inventory", (-.556, -.785, 2.535), (.56, .245, .006), white)
for i in range(25):
    part("Barcode", (-.8 + i * .013, -.785, 2.54), (.004 if i % 3 else .01, .162, .003), black, 0)
legend("Q / 12", (-.38, -.78, 2.54), .059, black, False)
for i in range(3):
    part("Embossed mark", (.69, -.816 + i * .074, 2.54), (.38 - i * .07, .042, .012), rail)

for index in range(3):
    group(f"0{index + 3}  Compute tray {index + 1}")
    z = .57 + index * .445
    part("2U enclosure", (0, -1.19, z), (2.095, .188, .424), body, .018)
    part("Faceplate", (0, -1.292, z), (2.025, .035, .359), black, .012)
    part("Machined edge", (0, -1.301, z + .191), (1.977, .023, .017), rail)
    for x in (-.973, .973):
        cable("Pull handle", [(x, -1.29, z - .133), (x, -1.4, z - .104),
                              (x, -1.4, z + .104), (x, -1.29, z + .133)], .022, aluminum)
    for i in range(5):
        x = -.742 + .302 * i
        part("Hot swap caddy", (x, -1.32, z), (.28, .084, .299), bay, .014)
        part("Vent field", (x, -1.364, z + .037), (.238, .008, .166), hole)
        for k in range(5):
            part("Vent", (x, -1.371, z - .036 + k * .036), (.233, .016, .009), rail)
        part("Latch", (x, -1.375, z - .096), (.229, .044, .06), rail, .01)
        part("Catch", (x + .078, -1.4, z - .096), (.049, .016, .035), safety if i == 0 else black)
        part("Disk LED", (x - .066, -1.402, z - .096), (.05, .014, .024),
             green if (i + index) % 4 else orange)
    part("Diagnostics", (.741, -1.327, z), (.272, .08, .279), glass)
    for k in range(3):
        part("Activity bar", (.75, -1.374, z + .096 - k * .068), (.16 if k == 0 else .094, .014, .032),
             green if k == 0 else signal if k == 1 else black)
    legend("Q  /  0" + str(index + 1), (.744, -1.369, z - .09), .046, white)

group("06  Fabric switch and interconnects")
part("Top of rack", (0, -1.197, 2.026), (2.073, .179, .596), rail, .021)
for i in range(2):
    z = 1.907 + i * .245
    part("Port surround", (0, -1.297, z), (1.991, .046, .213), black, .014)
    for k in range(10):
        x = -.838 + k * .155
        part("Shield", (x, -1.323, z), (.142, .046, .125), aluminum)
        part("Socket", (x, -1.349, z), (.112, .018, .092), hole)
        part("Status LED", (x - .03, -1.347, z + .078), (.056, .018, .018), green if k % 3 else orange)
    part("Switch display", (.799, -1.33, z), (.268, .06, .14), glass)
    part("Link indicator", (.799, -1.363, z), (.17, .009, .044), signal)
for a, b, color, depth in [(0, 3, jacket, .033), (1, 4, cyan, .019), (5, 8, jacket, .022), (6, 9, jacket, .018)]:
    x1, x2 = -.838 + a * .155, -.838 + b * .155
    for x, z in ((x1, 2.152), (x2, 1.907)):
        part("RJ45 boot", (x, -1.407, z), (.103, .144, .086), color, .016)
        part("Retention clip", (x, -1.377, z + .048), (.06, .052, .017), rubber)
    y = -1.56 - 3 * depth
    cable("Patch cord", [(x1, -1.453, 2.152), (x1, y + .03, 2.12),
                         (x1 + .091, y, 1.90), (x2 - .07, y, 1.826),
                         (x2, y + .023, 1.866), (x2, -1.449, 1.907)], .027, color)

group("07  Studio")
target = Vector((0, -.05, 1.2))
def aim(o):
    o.rotation_euler = (target - o.location).to_track_quat("-Z", "Y").to_euler()


cam = item("Rack camera", bpy.data.cameras.new("Orthographic"), (5.4, -10.6, 6.46))
cam.data.type = "ORTHO"
cam.data.ortho_scale = 4.65
aim(cam)
sc.camera = cam


def softbox(name, pos, power, size, color):
    data = bpy.data.lights.new(name, "AREA")
    data.energy, data.shape, data.size, data.color = power, "DISK", size, color
    obj = item(name, data, pos)
    aim(obj)


softbox("Key", (-3.7, -4.7, 7.7), 970, 4.5, (1, .973, .926))
softbox("High rim", (2.8, 3.5, 5.2), 890, 3.15, (.78, .88, 1))
softbox("Front strip", (2.35, -6.0, 2.9), 205, 3.5, (.86, .93, 1))
softbox("Return", (5.5, -2.8, 4.8), 190, 3.6, (.76, .9, 1))
ground = part("Studio bounce", (0, 0, -.058), (18., 18., .11), finish("Porcelain", "dfe6ea"), 0)
ground.visible_camera = False


def set_finish(mat, color, brightness):
    mat.diffuse_color = rgb(color)
    p = mat.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = rgb(color)
    p.inputs["Emission Color"].default_value = rgb(color)
    p.inputs["Emission Strength"].default_value = brightness


states = {
    "follower": ("bdcad9", "54dfff", 2.5),
    "leader": ("12b99d", "30ffd1", 4),
    "candidate": ("9893cf", "a67aff", 4),
    "offline": ("566270", "fc3918", 1.7)
}
for name, (shell, led, power) in states.items():
    if quick and name not in ("follower", "leader"):
        continue
    set_finish(trim, shell, 0)
    set_finish(signal, led, power)
    if name == "offline":
        set_finish(green, "132222", 0)
        set_finish(orange, "21201e", 0)
        set_finish(jacket, "43676e", 0)
        set_finish(cyan, "415068", 0)
        sc.view_settings.exposure = -.87
    if not quick and name == "follower":
        sc.render.filepath = "//follower.png"
        for screen in bpy.data.screens:
            for area in screen.areas:
                if area.type == "VIEW_3D":
                    view = area.spaces.active
                    view.region_3d.view_rotation = cam.rotation_euler.to_quaternion()
                    view.region_3d.view_location = target
                    view.region_3d.view_distance = 6.1
                    view.region_3d.view_perspective = "ORTHO"
                    view.shading.color_type = "MATERIAL"
                    view.overlay.show_overlays = False
        bpy.ops.wm.save_as_mainfile(filepath=str(out / "Quorum.blend"), compress=True)
        if "scene-only" in args:
            break
    sc.render.filepath = str(out / (name + ".png"))
    bpy.ops.render.render(write_still=True)
