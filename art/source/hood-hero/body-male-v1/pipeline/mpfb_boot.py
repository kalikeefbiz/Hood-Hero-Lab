# Load MPFB (makehumancommunity/mpfb2, GPL code, CC0 assets) into a headless Blender as an extension.
# MPFB_SRC: path to a checkout of mpfb2/src/mpfb (pinned commit in docs/character-foundation/BODY_MALE_V1.md).
import sys, os, bpy, addon_utils
ext = bpy.utils.user_resource('EXTENSIONS', path="user_default", create=True)
link = os.path.join(ext, "mpfb")
if not os.path.exists(link):
    os.symlink(os.environ.get("MPFB_SRC", "/home/user/makehumancommunity/mpfb2/src/mpfb"), link)
bpy.ops.preferences.addon_enable(module="bl_ext.user_default.mpfb")
bpy.ops.preferences.addon_enable(module="rigify")
M = "bl_ext.user_default.mpfb"
import importlib
HumanService = importlib.import_module(M + ".services.humanservice").HumanService
TargetService = importlib.import_module(M + ".services.targetservice").TargetService
RigService = importlib.import_module(M + ".services.rigservice").RigService
HumanObjectProperties = importlib.import_module(M + ".entities.objectproperties").HumanObjectProperties
