import { readFile, mkdir } from "node:fs/promises";
import { readActor, cast, io } from "./model.mjs";
import { motions } from "./motion.mjs";
import { jacket } from "./outerwear.mjs";
import { denim } from "./denim.mjs";
import { hands } from "./hands.mjs";
import { shoes } from "./shoes.mjs";
import { face } from "./face.mjs";
import { bakeFolds } from "./occlusion.mjs";
import { color } from "./surface.mjs";
import { phoneModel } from "../street-assets.mjs";

async function print(a) {
  const logo = a.doc
    .createTexture("Blocc Boys")
    .setImage(await readFile("art/wardrobe/prints/blocc-boys-script.png"))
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
  panel.grid(20, 8, (u, t) => {
    const s = a.printPanel((u - 0.5) * 1.58, 0.563 + 0.193 * t, 0.0035);
    s.uv = [1 - u, 1 - t];
    s.c = color(0xffffff);
    return s;
  });
}
export async function buildPeople(out, ids = cast) {
  await mkdir(out + "/people", { recursive: true });
  for (const id of ids) {
    const a = await readActor(id);
    if (a.player)
      motions(
        a,
        await io.read("public/assets/models/characters/anim-walk-idle-v2.glb"),
      );
    face(a);
    jacket(a);
    denim(a);
    shoes(a);
    hands(a);
    if (a.mookie) await print(a);
    for (const s of a.parts) s.normals();
    bakeFolds(a);
    const path = out + "/people/" + id + ".glb";
    await a.write(path);
    if (a.player) await phoneModel(path);
  }
}
