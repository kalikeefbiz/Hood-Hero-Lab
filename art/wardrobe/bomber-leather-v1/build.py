"""Build the open leather bomber from the approved MC body's fitted shell.

Run with bpy, NumPy, SciPy and Pillow:
python art/wardrobe/bomber-leather-v1/build.py -- /absolute/path/to/bomber-source.blend
Bind BomberJacket=bomber-leather-v1 with art/pipeline/character/wd_extract.py.
"""
from pathlib import Path
import sys

import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import numpy as np
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[3]
MC = ROOT / "art/source/hood-hero/protagonist-mc/likeness-v1"
sys.path.insert(0, str(MC / "pipeline"))
import garment_lib
import garment_tex

HEM = 0.983
COLLAR = 1.533
CUFF = 2.72


def garment_coords(points, arm):
    x, y, z = points.T
    folded = points.copy()
    folded[:, 0] = np.abs(x)
    axial, distance = garment_lib.chain(folded, arm)
    sleeve = (np.abs(x) > 0.15) & (axial > 0.86) & (distance < 0.13)
    return axial, distance, sleeve


def cut_shell(body, arm):
    points = np.array([vertex.co[:] for vertex in body.data.vertices])
    x, y, z = points.T
    axial, _, sleeve = garment_coords(points, arm)
    folded = points.copy()
    folded[:, 0] = np.abs(x)
    elbow, wrist = arm[-2:]
    forearm = wrist - elbow
    along_forearm = (folded - elbow) @ forearm / (forearm @ forearm)
    past_cuff = (np.abs(x) > 0.24) & (along_forearm > CUFF - 2)
    neck_radius = np.hypot(x, y + 0.016)
    neck = (neck_radius < 0.112) & (z > COLLAR - 0.025 * (y < 0))
    region = (z > HEM - 0.04) & (z < 1.64) & ~neck & ~past_cuff
    mesh, _ = garment_lib.shell(body, region, ease=0.021, smooth_iters=22, name="bomber")
    garment_lib.subdivide(mesh)
    for vertex in mesh.verts:
        px, py, pz = vertex.co
        if pz < HEM:
            vertex.co.z = HEM
        # A slightly rounded body tapers into the knit band instead of hanging as a straight coat.
        if abs(px) < 0.18 and HEM + 0.02 < pz < 1.29:
            puff = 0.018 * np.sin(np.pi * (pz - HEM - 0.02) / (1.29 - HEM - 0.02))
            direction = Vector((px, py + 0.022, 0))
            vertex.co += direction.normalized() * puff

    front = [face for face in mesh.faces
             if face.calc_center_median().y < -0.027 and abs(face.calc_center_median().x) < 0.114]
    geom = list({edge for face in front for edge in face.edges} |
                {vertex for face in front for vertex in face.verts}) + front
    for sign in (-1, 1):
        result = bmesh.ops.bisect_plane(mesh, geom=geom, plane_co=(sign * 0.036, 0, HEM),
                                       plane_no=(sign, 0, 0.017), clear_outer=False)
        geom = [element for element in geom + result["geom_cut"] if element.is_valid]
    faces = [face for face in mesh.faces if (center := face.calc_center_median()).y < -0.032
             and abs(center.x) < 0.036 - 0.017 * (center.z - HEM)]
    bmesh.ops.delete(mesh, geom=faces, context="FACES")
    bmesh.ops.remove_doubles(mesh, verts=mesh.verts[:], dist=0.00025)
    mesh.verts.index_update()
    remaining = set(mesh.verts)
    islands = []
    while remaining:
        first = remaining.pop()
        island = [first]
        for current in island:
            for edge in current.link_edges:
                neighbor = edge.other_vert(current)
                if neighbor in remaining:
                    remaining.remove(neighbor)
                    island.append(neighbor)
        islands.append(island)
    largest = max(islands, key=len)
    bmesh.ops.delete(mesh, geom=[v for group in islands if group is not largest for v in group], context="VERTS")
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces[:])
    jacket = garment_lib.to_object(mesh, "BomberJacket")
    mesh.free()

    depsgraph = bpy.context.evaluated_depsgraph_get()
    layers = [BVHTree.FromObject(obj, depsgraph) for obj in
              (body, bpy.data.objects["MC_Tee"], bpy.data.objects["MC_Jeans"])]
    keep = np.ones(len(jacket.data.vertices))
    garment_lib.relax(jacket, keep, iters=4, keep_off=layers, gap=0.010)
    positions = np.array([vertex.co[:] for vertex in jacket.data.vertices])
    axial, distance, sleeve = garment_coords(positions, arm)
    radius = np.hypot(positions[:, 0], positions[:, 1] + 0.016)
    collar_ease = np.clip((positions[:, 2] - 1.39) / 0.09, 0, 1)
    collar_ease *= np.clip((0.25 - radius) / 0.10, 0, 1)
    for index in np.flatnonzero((collar_ease > 0) & ~sleeve):
        vertex = jacket.data.vertices[index]
        vertex.co += vertex.normal * float(0.015 * collar_ease[index])
    x, _, z = np.abs(positions).T
    armhole_ease = np.clip((x - 0.095) / 0.055, 0, 1) * np.clip((0.35 - x) / 0.085, 0, 1)
    armhole_ease *= np.clip((z - 1.20) / 0.10, 0, 1) * np.clip((1.55 - z) / 0.13, 0, 1)
    for index in np.flatnonzero(armhole_ease > 0):
        vertex = jacket.data.vertices[index]
        vertex.co += vertex.normal * float(0.022 * armhole_ease[index])
        # Bias the front armhole out over the tee's shoulder at the chest side of the joint.
        front = float(np.clip((-positions[index, 1] - 0.035) / 0.052, 0, 1))
        vertex.co.y -= 0.020 * front * float(armhole_ease[index])
    # Leave room for the forearm to twist where it emerges from the knit cuff.
    cuff = sleeve & (axial > 2.37)
    target_radius = 0.060
    for vertex in np.flatnonzero(cuff & (distance < target_radius)):
        position = positions[vertex]
        sign = np.sign(position[0])
        mirrored = position * np.array([sign, 1, 1])
        foot = elbow + (axial[vertex] - 2) * forearm
        radial = (mirrored - foot) / max(distance[vertex], 1e-6)
        blend = min(1, (axial[vertex] - 2.37) / 0.15)
        jacket.data.vertices[vertex].co = Vector((mirrored + radial * blend * (target_radius - distance[vertex]))
                                                * np.array([sign, 1, 1]))
    jacket.data.update()
    return jacket


def line(distance, radius):
    return np.exp(-0.5 * (distance / radius) ** 2)


def paint(jacket, arm, output):
    centers = np.array([face.center[:] for face in jacket.data.polygons])
    _, _, sleeve = garment_coords(centers, arm)
    panel = np.where(sleeve, 2 + (centers[:, 0] < 0), (centers[:, 1] > 0)).astype(int)
    garment_tex.pattern_uvs(jacket, panel)
    raster = garment_tex.raster(jacket, 1024, panel=panel)
    positions = raster["P"]
    x, y, z = np.moveaxis(positions, -1, 0)
    axial, _, sleeve = garment_coords(positions.reshape(-1, 3), arm)
    axial = axial.reshape(z.shape)
    sleeve = sleeve.reshape(z.shape)
    front = (y < -0.032) & ~sleeve
    knit = ((z < HEM + 0.042) & ~sleeve) | ((axial > CUFF - 0.055) & sleeve)
    knit |= (np.hypot(x, y + 0.016) < 0.127) & (z > COLLAR - 0.036) & ~sleeve
    dye_variation = garment_tex.value_noise(positions, 0.035, seed=29, octaves=4)
    worn = garment_tex.voronoi_crackle(positions, 0.017, seed=31)
    grain = 0.058 + 0.094 * dye_variation + 0.029 * line(worn, 0.0007)
    ribs = 0.5 + 0.5 * np.sin(2850 * (x + 0.22 * y))
    color = grain[..., None] * np.array([1.05, 1.0, 1.025])
    color *= np.where(knit, 0.62 + 0.25 * ribs, 1)[..., None]

    zip_distance = np.abs(np.abs(x) - (0.036 - 0.017 * (z - HEM)))
    piping = np.where(front & (z > HEM + 0.018), line(zip_distance - 0.009, 0.0019), 0)
    shoulder = np.where(sleeve & (z > 1.30), line(axial - 1.18, 0.024), 0)
    cuff_stripe = np.where(knit & sleeve, line(axial - (CUFF - 0.019), 0.009), 0)
    waist_stripe = np.where(knit & ~sleeve, line(z - (HEM + 0.021), 0.0015), 0)
    chest_piping = np.maximum.reduce([piping, shoulder, cuff_stripe, waist_stripe])[..., None]
    color = color * (1 - chest_piping) + np.array([0.48, 0.042, 0.052]) * chest_piping
    pocket = front & (np.abs(x) > 0.084) & (np.abs(x) < 0.156)
    pocket_slot = np.where(pocket, line(z - 1.095 - 0.46 * (np.abs(x) - 0.10), 0.0033), 0)
    zipper_tooth = np.where(front & ~knit & (np.mod(z, 0.004) < 0.0026),
                            line(zip_distance - 0.0024, 0.0016), 0)
    color = color * (1 - 0.66 * pocket_slot[..., None])
    color += 0.15 * zipper_tooth[..., None]

    height = 0.00027 * dye_variation - 0.00024 * pocket_slot
    height += np.where(knit, 0.00022 * ribs, 0.00007 * line(worn, 0.0007))
    normal = garment_tex.height_to_normal(height, raster["mpp"], raster["mask"])
    material = bpy.data.materials.new("Black leather and knit")
    material.use_nodes = True
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    shader = nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = 0.53
    for suffix, data, space in (("color", color, "sRGB"), ("normal", normal * 0.5 + 0.5, "Non-Color")):
        path = output.with_name(f"{output.stem}-{suffix}.png")
        garment_tex.save_png(str(path), data, raster["mask"])
        image = bpy.data.images.load(str(path))
        image.colorspace_settings.name = space
        image.pack()
        texture = nodes.new("ShaderNodeTexImage")
        texture.image = image
        if suffix == "color":
            links.new(texture.outputs["Color"], shader.inputs["Base Color"])
        else:
            normal_map = nodes.new("ShaderNodeNormalMap")
            links.new(texture.outputs["Color"], normal_map.inputs["Color"])
            links.new(normal_map.outputs["Normal"], shader.inputs["Normal"])
    jacket.data.materials.append(material)


def weight_sample(points):
    samples = points.copy()
    axial, distance, sleeve = garment_coords(samples, arm)
    z = samples[:, 2]
    waist = ~sleeve & (z < 1.06)
    z[waist] = np.minimum(0.90 + 2 * (z[waist] - 0.90) + 0.01, 1.06)
    mirror = np.c_[np.sign(samples[:, 0]), np.ones((len(samples), 2))]
    folded = samples * mirror
    lower = sleeve & (axial >= 2)
    feet = elbow + (axial[lower, None] - 2) * (wrist - elbow)
    folded[lower] = feet + (folded[lower] - feet) / np.maximum(distance[lower, None], 1e-6) * 0.03
    return folded * mirror


def tune_collar_weights(jacket):
    # The tee uses the same blend. Keeping it on the bomber's collar reduces
    # relative movement when the head turns or the shoulder comes up.
    groups = {group.index: group for group in jacket.vertex_groups}
    neck_groups = {i for i, group in groups.items() if group.name.startswith(("neck", "head"))}
    for vertex in jacket.data.vertices:
        keep = 1 - 0.40 * np.clip((vertex.co.z - 1.38) / 0.05, 0, 1)
        weights = {entry.group: entry.weight * (keep if entry.group in neck_groups else 1)
                   for entry in vertex.groups}
        total = sum(weights.values())
        for index, weight in weights.items():
            groups[index].add([vertex.index], float(weight / total), "REPLACE")


def follow_tee_shoulder(jacket, tee):
    """Share sleeve-root weights with the layer underneath at the armhole."""
    inner_points = np.array([vertex.co[:] for vertex in tee.data.vertices])
    outer_points = np.array([vertex.co[:] for vertex in jacket.data.vertices])
    distances, nearest = cKDTree(inner_points).query(outer_points, k=3)
    x, _, z = np.abs(outer_points).T
    near_armhole = np.clip((x - 0.09) / 0.06, 0, 1) * np.clip((0.34 - x) / 0.07, 0, 1)
    near_armhole *= np.clip((z - 1.24) / 0.10, 0, 1) * np.clip((1.58 - z) / 0.12, 0, 1)
    blend = near_armhole * np.clip((0.074 - distances[:, 0]) / 0.044, 0, 1)
    groups = {group.name: group for group in jacket.vertex_groups}

    for index in np.flatnonzero(blend > 0.01):
        vertex = jacket.data.vertices[index]
        existing = [(jacket.vertex_groups[entry.group].name, entry.weight) for entry in vertex.groups]
        weights = {name: value * (1 - blend[index]) for name, value in existing}
        proximity = 1 / np.maximum(distances[index], 0.002)
        proximity /= proximity.sum()
        for inner_index, influence in zip(nearest[index], proximity):
            for entry in tee.data.vertices[inner_index].groups:
                name = tee.vertex_groups[entry.group].name
                weights[name] = weights.get(name, 0) + entry.weight * influence * blend[index]
        strongest = sorted(weights.items(), key=lambda pair: pair[1], reverse=True)[:4]
        total = sum(value for _, value in strongest)
        for name, _ in existing:
            groups[name].remove([int(index)])
        for name, value in strongest:
            if name not in groups:
                groups[name] = jacket.vertex_groups.new(name=name)
            groups[name].add([int(index)], float(value / total), "REPLACE")


output = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
body, rig = garment_lib.open_base(str(MC / "mc_outfit_stack_v2.blend"))
bones = garment_lib.bones(rig)
shoulder, elbow, wrist = (bones[name][0] for name in ("upperarm_l", "lowerarm_l", "hand_l"))
arm = [shoulder - np.array([0.03, 0, 0]), shoulder, elbow, wrist]
jacket = cut_shell(body, arm)
paint(jacket, arm, output)
assert garment_lib.weights_from_body(jacket, body, rig, remap=weight_sample) == 0
tune_collar_weights(jacket)
follow_tee_shoulder(jacket, bpy.data.objects["MC_Tee"])
bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)
