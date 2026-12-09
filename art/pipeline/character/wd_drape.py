"""Cloth drape for loose garment parts (hoods first): Blender's cloth solver lets a part fall and fold
under gravity against the body and the garment it hangs on, instead of shaping it by formula.

Use from a garment build script (bpy), before UVs and textures are made:

    import wd_drape as D
    D.drape(part_obj, colliders=[body, garment], pin=weights, start=start_positions, frames=90)

- part_obj: the loose part, modelled in its natural sewn shape (the rest shape the cloth keeps).
- pin: per-vertex weight 0..1; 1 holds the vertex where it is (the seam where the part is sewn on).
- start: optional per-vertex start positions (e.g. the hood swung back off the head), also used as
  the cloth's rest shape; gravity and the colliders then fold it.
- colliders: meshes the cloth rests on. They get a Collision modifier for the run, removed after.

The result is written into part_obj's mesh (no modifiers or shape keys left). Proven on the pullover
hoodie's hood (2026-12-09); see docs/character-foundation/CHARACTER_LIKENESS_PROCESS.md, wardrobe.
"""
import bpy, numpy as np

FLEECE = dict(mass=0.5, tension=12.0, compression=12.0, shear=6.0, bending=float(__import__("os").environ.get("FLEECE_BEND", 2.0)), air=8.0)


def drape(ob, colliders, pin, start=None, frames=90, fabric=FLEECE, thickness=0.004, self_collide=True):
    sc = bpy.context.scene
    me = ob.data; n = len(me.vertices)
    pin = np.asarray(pin, float)
    vg = ob.vertex_groups.new(name="_pin")
    for i in np.nonzero(pin > 0)[0]: vg.add([int(i)], float(min(1.0, pin[i])), "REPLACE")
    if start is not None:
        # the start pose is also the cloth's rest: with the sewn shape as rest, the solver keeps its fold
        # angles and a hood swung back springs up onto the head again (seen 2026-12-09)
        me.vertices.foreach_set("co", np.asarray(start, np.float32).ravel()); me.update()
    added = []
    for c in colliders:
        if not any(m.type == "COLLISION" for m in c.modifiers):
            m = c.modifiers.new("_col", "COLLISION"); added.append((c, m))
        c.collision.thickness_outer = thickness; c.collision.thickness_inner = 0.02; c.collision.cloth_friction = 30.0
    cm = ob.modifiers.new("_cloth", "CLOTH"); s = cm.settings; cs = cm.collision_settings
    s.quality = 10; s.mass = fabric["mass"]; s.air_damping = fabric["air"]
    s.tension_stiffness = fabric["tension"]; s.compression_stiffness = fabric["compression"]
    s.shear_stiffness = fabric["shear"]; s.bending_stiffness = fabric["bending"]
    s.vertex_group_mass = "_pin"; s.pin_stiffness = 1.0
    cs.use_collision = True; cs.distance_min = thickness; cs.collision_quality = 2
    cs.use_self_collision = self_collide; cs.self_distance_min = thickness * 0.75
    cm.point_cache.frame_start = 1; cm.point_cache.frame_end = frames
    sc.frame_start = 1; sc.frame_end = frames
    for f in range(1, frames + 1): sc.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg); co = np.empty(n * 3, np.float32); ev.data.vertices.foreach_get("co", co)
    sc.frame_set(1)
    ob.modifiers.remove(cm)
    if me.shape_keys: ob.shape_key_clear()
    me.vertices.foreach_set("co", co); me.update()
    ob.vertex_groups.remove(vg)
    for c, m in added: c.modifiers.remove(m)
    return co.reshape(n, 3)
