import { articulation } from "./bends.mjs";
import { readFile, mkdir } from "node:fs/promises";
import { readActor, cast, io } from "./model.mjs";
import { motions } from "./motion.mjs";
import { jacket } from "./outerwear.mjs";
import { denim } from "./denim.mjs";
import { hands } from "./hands.mjs";
import { shoes } from "./shoes.mjs";
import { hair } from "./hair.mjs";
import { face } from "./face.mjs";
import { bakeFolds } from "./occlusion.mjs";
import { color, v, stitch } from "./surface.mjs";
import { phoneModel } from "../street-assets.mjs";

async function print(a) {
  const file = a.deuce ? "bb-cap" : "blocc-boys-script";
  const logo = a.doc
    .createTexture("Blocc Boys")
    .setImage(await readFile("art/wardrobe/prints/" + file + ".png"))
    .setMimeType("image/png");
  const decal = a.doc
    .createMaterial("Embroidery")
    .setBaseColorTexture(logo)
    .setRoughnessFactor(0.7)
    .setMetallicFactor(0)
    .setDoubleSided(true)
    .setAlphaMode("MASK")
    .setAlphaCutoff(0.32);
  const panel = a.part("BloccBoys", 0.9, 0, decal);
  if (a.deuce) {
    const cap = (u, t, rise) => {
      const x = (u - 0.5) * 0.06 - 0.006;
      const y = 0.291 + (t - 0.5) * 0.035;
      return stitch(
        v(x, a.height + y, 0.166 - 0.233 * (y - 0.277) - 3.6 * x * x + rise),
        "head",
        color(0x162980),
      );
    };
    a.fleece.grid(12, 6, (u, t) => cap(u, t, 0));
    panel.grid(12, 6, (u, t) => {
      const s = cap(0.086 + 0.828 * u, 0.1 + 0.8 * t, 0.00096);
      s.c = color(0xffffff);
      s.uv = [u, 1 - t];
      return s;
    });
    return;
  }
  panel.grid(20, 8, (u, t) => {
    const s = a.printPanel((u - 0.5) * 1.58, 0.563 + 0.193 * t, 0.0035);
    s.uv = [u, 1 - t];
    s.c = color(0xffffff);
    return s;
  });
}
export async function fitActor(id) {
  const a = await readActor(id);
  if (a.player)
    motions(
      a,
      await io.read("public/assets/models/characters/anim-walk-idle-v2.glb"),
    );
  a.removeGarments();
  face(a);
  hair(a);
  articulation(a);
  jacket(a);
  denim(a);
  shoes(a);
  hands(a);
  if (!a.player) await print(a);
  for (const s of a.parts) s.normals();
  bakeFolds(a);
  a.finish();
  return a;
}
export async function buildPeople(out, ids = cast) {
  await mkdir(out + "/people", { recursive: true });
  for (const id of ids) {
    const a = await fitActor(id);
    const path = out + "/people/" + id + ".glb";
    await a.write(path);
    if (a.player) await phoneModel(path);
    else {
      const asset = (await io.read(path)).getRoot();
      const badge = asset
        .listNodes()
        .find((n) => n.getName() === "BloccBoys")
        ?.getMesh()
        ?.listPrimitives()[0];
      const mark = badge?.getMaterial()?.getBaseColorTexture();
      if (mark?.getMimeType() !== "image/png" || !mark.getImage()?.byteLength)
        throw Error("Missing embroidered print in " + path);
    }
  }
}
