import * as T from "three";

// Tileable fabric in pattern coordinates (metres). One shared pair of maps per
// weave instead of a new set of 2K texture uploads for every person.
type Fiber = "BrushedCotton" | "Twill" | "Leather" | "Dermis";
const tiles = new Map<Fiber, { dye: T.DataTexture; relief: T.DataTexture }>();
function weave(kind: Fiber) {
  const cached = tiles.get(kind);
  if (cached) return cached;
  const n = 256,
    count = n * n;
  const dye = new Uint8Array(count * 4),
    relief = new Uint8Array(count * 4);
  let seed = 3049;
  const rnd = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296 - 0.5;
  const fields = [4, 8, 16, 32, 64].map((scale) => {
    const noise = Float32Array.from({ length: scale * scale }, rnd);
    return (x: number, y: number) => {
      const u = (x * scale) / n,
        v = (y * scale) / n,
        i = Math.floor(u),
        j = Math.floor(v);
      const a = u - i,
        b = v - j;
      const at = (k: number, l: number) =>
        noise[(k % scale) + (l % scale) * scale];
      return T.MathUtils.lerp(
        T.MathUtils.lerp(at(i, j), at(i + 1, j), a),
        T.MathUtils.lerp(at(i, j + 1), at(i + 1, j + 1), a),
        b,
      );
    };
  });
  const density =
    kind === "Twill" ? 0.33 : kind === "BrushedCotton" ? 0.25 : 0.13;
  const step = (2 * Math.PI) / n;
  const surface = new Float32Array(count);
  const texel = (x: number, y: number) => (x & (n - 1)) + (y & (n - 1)) * n;
  for (let y = 0; y < n; y++) {
    const weft = rnd();
    for (let x = 0; x < n; x++) {
      const i = texel(x, y);
      const stain =
        fields[0](x, y) * 0.72 +
        fields[1](x, y) * 0.58 +
        fields[2](x, y) * 0.42 +
        fields[3](x, y) * 0.35 +
        fields[4](x, y) * 0.27;
      const fiber =
        kind === "Twill"
          ? Math.sin((x * 46 + y * 62) * step + stain) * 0.57 + weft * 0.44
          : kind === "BrushedCotton"
            ? Math.cos((x * 85 + y * 12) * step + stain) * 0.24 +
              Math.sin(y * step * 83) * 0.19
            : 0;
      const grain = rnd() * 0.89;
      surface[i] = 0.4 * stain + grain + fiber * 0.68;
      const value = Math.max(
        0,
        Math.min(
          255,
          Math.round(183 * (1 + density * (stain + 0.63 * grain + fiber))),
        ),
      );
      dye.set([value, value, value, 255], 4 * i);
    }
  }
  const vector = new T.Vector3();
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = texel(x, y);
      vector
        .set(
          surface[texel(x - 1, y)] - surface[texel(x + 1, y)],
          surface[texel(x, y - 1)] - surface[texel(x, y + 1)],
          1.1,
        )
        .normalize();
      relief.set(
        [128 + 127 * vector.x, 128 + 127 * vector.y, 128 + 127 * vector.z, 255],
        i * 4,
      );
    }
  function tile(data: Uint8Array<ArrayBuffer>) {
    const t = new T.DataTexture(data, n, n);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.setScalar(kind === "Leather" ? 6 : 3.3);
    t.generateMipmaps = true;
    t.magFilter = T.LinearFilter;
    t.minFilter = T.LinearMipmapLinearFilter;
    t.needsUpdate = true;
    return t;
  }
  const pair = { dye: tile(dye), relief: tile(relief) };
  tiles.set(kind, pair);
  return pair;
}

export function dressSurface(m: T.MeshStandardMaterial) {
  const kind = m.name as Fiber;
  if (!["Twill", "BrushedCotton", "Leather", "Dermis"].includes(kind)) return;
  const { dye, relief } = weave(kind);
  m.map = dye;
  m.normalMap = relief;
  const cloth = kind === "BrushedCotton" || kind === "Twill";
  m.normalScale.setScalar(cloth ? 0.49 : 0.24);
  m.color.setScalar(((cloth ? 1.16 : 1) * 255) / 183);
  if (!cloth) return;
  // Grazing fibre lobe. Leave the existing directional shadows and ACES
  // exposure in place so the cloth reacts to the same light as the block.
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      "float grazing = 1.0 - abs(dot(normal, normalize(vViewPosition)));\n" +
        "vec3 skyward = inverseTransformDirection(normal, viewMatrix);\n" +
        "float soft = clamp(.33+.53*skyward.y-.26*skyward.x,0.,1.);\n" +
        "outgoingLight += (vec3(.037,.036,.040)+diffuseColor.rgb*.165) * pow(grazing,2.6)*(.34+soft);\n" +
        "outgoingLight += vec3(.009,.009,.011)*soft;\n" +
        "#include <opaque_fragment>",
    );
  };
  m.customProgramCacheKey = () => "cotton-edge-1";
}
