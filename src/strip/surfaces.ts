// Real materials for the whole city (Claude, owner notes #328 and #344): relief, shine and wear, not only color.
//
// A few seamless pictures (art/surfaces/make.py) are shared by everything. Each holds a whole material: the slope of
// its relief, its roughness, and a tone that becomes color through a three-step ramp. So a wall takes one picture where
// it took a color and a normal map, plus one all surfaces share that stains and cracks them over several metres, so the
// repeats don't show.
//
// They are laid by where a surface stands in the city, in metres: no model needs texture coordinates for it, bricks are
// the same size everywhere, and paving runs on across two models. That is why only things that stand still get one.
// Which surface a material gets follows from its name.
import * as THREE from "three";
import type { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { releaseAfterUpload } from "./pictureMemory";

type Picture = "brick" | "concrete" | "sidewalk" | "asphalt" | "plaster" | "paint" | "wood" | "tile";
/** Metres one picture covers, and its average roughness (make.py). */
const PICTURES: Record<Picture, { size: number; rough: number }> = {
  brick: { size: 1.92, rough: 0.82 }, concrete: { size: 3, rough: 0.8 }, sidewalk: { size: 1.5, rough: 0.82 }, asphalt: { size: 2, rough: 0.82 },
  plaster: { size: 2, rough: 0.77 }, paint: { size: 1, rough: 0.52 }, wood: { size: 1.2, rough: 0.7 }, tile: { size: 1.2, rough: 0.31 },
};

export interface Surface {
  picture: Picture;
  /** Linear colors for tone 0, 0.5 and 1. They replace the model's own picture; without them the tone only shades it. */
  ramp?: [number[], number[], number[]];
  /** How strongly the tone shades a surface that keeps its own color. */
  tone?: number;
  relief: number;
  /** Stains over several metres, and cracks. */
  stain: number;
  crack?: number;
  /** How far one slab differs from the next. */
  slab?: number;
  /** 1: the joints stay grey whatever color the wall is painted. */
  joint?: number;
}

// The middle of each ramp is the color the plain far copies use (TILES and tints in art/streets/mesh.py).
const BRICK: Surface = { picture: "brick", ramp: [[0.36, 0.33, 0.29], [0.3, 0.135, 0.09], [0.62, 0.34, 0.24]], relief: 1.5, stain: 0.3, joint: 1 };
const CONCRETE: Surface = { picture: "concrete", ramp: [[0.2, 0.175, 0.145], [0.48, 0.435, 0.375], [0.72, 0.68, 0.61]], relief: 1.5, stain: 0.24, crack: 0.15 };
const SIDEWALK: Surface = { picture: "sidewalk", ramp: [[0.1, 0.09, 0.08], [0.32, 0.29, 0.255], [0.58, 0.54, 0.49]], relief: 1.6, stain: 0.34, crack: 0.5, slab: 0.26 };
const ASPHALT: Surface = { picture: "asphalt", ramp: [[0.022, 0.023, 0.026], [0.095, 0.097, 0.102], [0.36, 0.355, 0.34]], relief: 1.4, stain: 0.26, crack: 0.7 };
const TILE: Surface = { picture: "tile", ramp: [[0.16, 0.15, 0.13], [0.51, 0.48, 0.43], [0.82, 0.79, 0.72]], relief: 1, stain: 0.04, slab: 0.05 };
const PLASTER: Surface = { picture: "plaster", tone: 0.5, relief: 1.3, stain: 0.12 };
const PAINT: Surface = { picture: "paint", tone: 0.35, relief: 1.2, stain: 0.1 };
const WOOD: Surface = { picture: "wood", tone: 0.9, relief: 1.4, stain: 0.12 };
const EARTH: Surface = { picture: "asphalt", tone: 0.35, relief: 0.8, stain: 0.25 };

/** Checked in order. null: leave it alone (glass, light, leaves, lettering, thin wire, and the far copies). */
const BY_NAME: readonly [RegExp, Surface | null][] = [
  [/Window|Glass|Bulb|Neon|Lens|Glow|Leaves|Wire|Fence|Decal|Sign|Lettering|SC_(North|Station|Fronts|Places|Far)|Palm(Frond|Skirt)|CarPaint|^Room|Backboard|Banner|Louver|S_Grass/, null],
  [/^SC_Mural$/, { picture: "brick", tone: 0.15, relief: 0.8, stain: 0.1 }],
  [/Brick$/, BRICK],
  [/Sidewalk$/, SIDEWALK],
  [/^SC_Tile$/, TILE],
  [/Asphalt$|LotPaving|CourtRed|SS_Gravel/, ASPHALT],
  [/^SC_Stone$|Concrete$|Limestone$|DarkStone$|StoneTrim$|Foundation$|S_Curb$|E_Curb/, CONCRETE],
  [/Yard$|^SC_Grass$|Roof$|S_Gravel$|Shingles$/, EARTH],
  [/Wood|Timber|Plywood|Pallet|Bark|PalmTrunk/, WOOD],
  [/_(Facade|Side|Front|Wall|Base|Stucco|Stone|Cream|Coral|Plinth|Paint|Soffit|Underside|Tile)$|Terracotta|Pavers|^SC_Plaster$/, PLASTER],
  [/./, PAINT],
];
/** The surface a city material gets, or null to leave it as it is. */
export const surfaceOf = (material: string): Surface | null => BY_NAME.find(([name]) => name.test(material))![1];

const VERTEX = /* glsl */ `
  vSurfaceAt = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vSurfaceOut = inverseTransformDirection(transformedNormal, viewMatrix);`;

const READ = /* glsl */ `
  // Across and up the surface, in the city's own directions. Walls take the nearest of eight, so a round post works too.
  vec3 surfaceOut = normalize(vSurfaceOut), surfaceAcross, surfaceUp;
  float surfaceWall = step(abs(surfaceOut.y), 0.7);
  vec2 surfaceFlat = abs(surfaceOut.xz);
  vec2 surfaceFace = sign(surfaceOut.xz) * step(vec2(0.41) * max(surfaceFlat.x, surfaceFlat.y), surfaceFlat);
  surfaceFace = normalize(surfaceFace + vec2(0.0, 1e-5));
  surfaceAcross = mix(vec3(1.0, 0.0, 0.0), vec3(surfaceFace.y, 0.0, -surfaceFace.x), surfaceWall);
  surfaceUp = mix(vec3(0.0, 0.0, -1.0), vec3(0.0, 1.0, 0.0), surfaceWall);
  vec2 surfaceMetres = vec2(dot(vSurfaceAt, surfaceAcross), dot(vSurfaceAt, surfaceUp));
  vec2 surfaceUv = surfaceMetres / surfaceSize;
  vec4 surface = texture2D(surfaceMap, surfaceUv);
  // Turned, so the weather's own repeats never line up with the streets.
  vec4 weather = texture2D(surfaceWeather, mat2(0.89, 0.454, -0.454, 0.89) * surfaceMetres / 9.0);
  vec2 surfaceSlab = floor(surfaceUv);
  float surfaceTone = surface.a + (weather.r - 0.5) * surfaceWear.x
    + (fract(sin(dot(surfaceSlab, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * surfaceWear.z;
  surfaceTone = clamp(surfaceTone, 0.0, 1.0);`;

const COLOR = /* glsl */ `
  #ifdef SURFACE_RAMP
    vec3 surfaceColor = surfaceTone < 0.5 ? mix(surfaceRamp[0], surfaceRamp[1], surfaceTone * 2.0) : mix(surfaceRamp[1], surfaceRamp[2], surfaceTone * 2.0 - 1.0);
    vec3 surfaceTint = diffuseColor.rgb;
    float surfaceJoint = surfaceWear.w * (1.0 - smoothstep(0.1, 0.26, surface.a));
    surfaceTint = mix(surfaceTint, vec3(dot(surfaceTint, vec3(0.3, 0.5, 0.2))), surfaceJoint);
    diffuseColor.rgb = surfaceTint * surfaceColor;
  #else
    diffuseColor.rgb *= 1.0 + (surfaceTone - 0.5) * 2.0 * surfaceShade;
  #endif
  diffuseColor.rgb *= 1.0 - weather.b * surfaceWear.y;
  // Street dirt splashed up the foot of every wall.
  diffuseColor.rgb *= 1.0 - 0.3 * surfaceWall * (1.0 - smoothstep(0.05, 0.9, vSurfaceAt.y + (weather.g - 0.5) * 1.1));`;

const ROUGH = /* glsl */ `
  float roughnessFactor = clamp(surface.b + surfaceRough + (weather.g - 0.5) * surfaceMottle, 0.12, 1.0);`;

const NORMAL = /* glsl */ `
  vec2 surfaceSlope = (surface.rg * 2.0 - 1.0) * surfaceRelief;
  normal = normalize((viewMatrix * vec4(surfaceOut + surfaceAcross * surfaceSlope.x + surfaceUp * surfaceSlope.y, 0.0)).xyz);`;

export function createSurfaces(ktx2: KTX2Loader, base: string, anisotropy: number) {
  const pictures = new Map<string, Promise<THREE.Texture>>();
  const picture = (name: string) => {
    let p = pictures.get(name);
    if (!p) {
      p = ktx2.loadAsync(`${base}surface_${name}.ktx2`).then((t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.colorSpace = THREE.NoColorSpace;
        t.anisotropy = anisotropy;
        t.needsUpdate = true;
        releaseAfterUpload(t);
        return t;
      });
      p.catch(() => pictures.delete(name));
      pictures.set(name, p);
    }
    return p;
  };

  function apply(m: THREE.MeshStandardMaterial, s: Surface, map: THREE.Texture, weather: THREE.Texture) {
    const { size, rough } = PICTURES[s.picture];
    const uniforms: Record<string, THREE.IUniform> = {
      surfaceMap: { value: map }, surfaceWeather: { value: weather },
      surfaceSize: { value: size }, surfaceMottle: { value: s.ramp && s.picture !== "tile" ? 0.4 : 0.1 }, surfaceRelief: { value: s.relief }, surfaceShade: { value: s.tone ?? 0 },
      // A surface that keeps its own color keeps its own average shine too.
      surfaceRough: { value: s.ramp ? 0 : m.roughness - rough },
      surfaceWear: { value: new THREE.Vector4(s.stain, s.crack ?? 0, s.slab ?? 0, s.joint ?? 0) },
      ...(s.ramp && { surfaceRamp: { value: s.ramp.map((c) => new THREE.Vector3(...c)) } }),
    };
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vSurfaceAt, vSurfaceOut;")
        .replace("#include <project_vertex>", `#include <project_vertex>${VERTEX}`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>
          ${s.ramp ? "#define SURFACE_RAMP\nuniform vec3 surfaceRamp[3];" : ""}
          varying vec3 vSurfaceAt, vSurfaceOut;
          uniform sampler2D surfaceMap, surfaceWeather;
          uniform float surfaceSize, surfaceMottle, surfaceRelief, surfaceShade, surfaceRough;
          uniform vec4 surfaceWear;`)
        .replace("#include <color_fragment>", `#include <color_fragment>${READ}${COLOR}`)
        .replace("#include <roughnessmap_fragment>", ROUGH)
        .replace("#include <normal_fragment_maps>", NORMAL);
    };
    m.customProgramCacheKey = () => (s.ramp ? "surface-ramp" : "surface-shade");
    m.userData.surface = s.picture;
    m.needsUpdate = true;
  }

  /** Give a model that stands still its surfaces. Before the shared pictures are fetched: some are no longer needed. */
  async function dress(root: THREE.Object3D) {
    const jobs: Promise<void>[] = [], seen = new Set<THREE.Material>();
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const raw of [mesh.material].flat()) {
        const m = raw as THREE.MeshStandardMaterial;
        if (seen.has(m) || !m.isMeshStandardMaterial) continue;
        seen.add(m);
        const s = surfaceOf(m.name);
        if (!s) continue;
        const shared = m.userData.shared as Record<string, unknown> | undefined;
        if (shared) {
          delete shared.normalMap;
          if (s.ramp) delete shared.map;
        }
        jobs.push(Promise.all([picture(s.picture), picture("weather")]).then(([map, weather]) => apply(m, s, map, weather)));
      }
    });
    await Promise.all(jobs);
  }
  return { dress };
}
