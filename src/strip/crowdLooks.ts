// What an unnamed person on the street looks like: a body and clothes for each kind of person, by hood. crowd.ts draws them.
import type { StreetPersonKind } from "../sim/streetTypes";
import { DISTRICT_FRAMES, inBounds, type GeoDistrictId } from "./cityGeography";
import type { Tints } from "./player/castModel";

/** Everyday colours. None is a gang's: an ordinary passerby must not read as somebody's. */
const TOPS = ["#e8e4da", "#8d9094", "#3b3d42", "#a39a86", "#6f7466", "#c9b79c", "#59616b", "#d9dcdf", "#7a5a48"];
const LEGS = ["#8b98a8", "#4a5058", "#2f3136", "#a59a82", "#6b7480", "#5a5348"];
const SHOES = ["#f1efe9", "#3a3a3c", "#a8a59d", "#6a4f3c"];
/**
 * Crew colours as cloth: the canon hood colours (docs/design/GOAL_002_IMPLEMENTATION_SPEC.md), darkened because the
 * originals glow on fabric. Two shades each, so a crew doesn't look like a team in uniform.
 */
const CREW: Partial<Record<StreetPersonKind, readonly string[]>> = {
  blocks: ["#2f5aa3", "#274b8f"], angels: ["#d6ab35", "#ece2c4"], blips: ["#70409f", "#5b3685"],
  muds: ["#b5652b", "#80513c"], backstreet: ["#a8333b", "#8a2a31"],
};
/** What goes with a crew colour, and what someone sleeping outside or working a corner has on. */
const DARK = ["#2f3136", "#3b3d42", "#4a5058", "#e8e4da"], WORN = ["#5a5348", "#6f6a5c", "#4b4d49", "#6b5a49", "#59564f"];
/** Baked bodies (scripts/bake-cast/people.mjs): file and body type. */
const BODIES = {
  tee: ["walker-tee", "male-average"], woman: ["walker-woman", "female-average"], hoodie: ["walker-hoodie", "male-lean"],
  lady: ["walker-lady", "female-heavy"], zip: ["walker-zip", "male-athletic"], girl: ["walker-girl", "female-young"],
  older: ["walker-older", "male-older"], big: ["walker-big", "male-heavy"],
} as const;
type Build = keyof typeof BODIES;
const ANYONE: readonly Build[] = ["tee", "woman", "hoodie", "lady", "zip", "girl", "big"];
/** Who can be what. A kind that isn't here is drawn as anyone. */
const BUILDS: Partial<Record<StreetPersonKind, readonly Build[]>> = {
  elder: ["older", "older", "lady"], youth: ["girl", "hoodie", "tee"], worker: ["zip", "big", "tee", "woman"],
  hustler: ["hoodie", "zip", "tee"], unhoused: ["older", "hoodie", "big", "zip"],
  blocks: ["hoodie", "zip", "tee", "big"], angels: ["hoodie", "zip", "tee", "big"], blips: ["hoodie", "zip", "tee", "big"],
  muds: ["hoodie", "zip", "tee", "big"], backstreet: ["hoodie", "zip", "tee", "big"],
};

/** What one person is drawn from: a baked file, the body type it was made on, and the colours of their clothes. */
export interface Look { file: string; body: string; tints: Tints }

/** The hood a place is in, or null between them. */
export const hoodAt = (x: number, z: number): GeoDistrictId | null =>
  (Object.keys(DISTRICT_FRAMES) as GeoDistrictId[]).find((h) => inBounds(DISTRICT_FRAMES[h].bounds, x, z)) ?? null;

/**
 * The same person always gets the same body and clothes, whoever is around, unless somebody nearby (`taken`: their
 * files) is already drawn from that one and there is another to use.
 */
export function dress(kind: StreetPersonKind, look: number, _hood: GeoDistrictId | null = null, taken: ReadonlySet<string> = new Set()): Look {
  let n = look >>> 0;
  const pick = <T>(list: readonly T[]): T => {
    n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d) >>> 0; n = (n ^ (n >>> 13)) >>> 0;
    return list[n % list.length];
  };
  const builds = BUILDS[kind] ?? ANYONE, first = pick(builds), free = builds.filter((b) => !taken.has(BODIES[b][0]));
  const build = taken.has(BODIES[first][0]) && free.length ? pick(free) : first, [file, body] = BODIES[build];
  const crew = CREW[kind];
  if (crew) {
    // The colour is on the piece you see most: the open hoodie on "zip", the top on the others. A few keep it to the shoes.
    const colour = pick(crew), quiet = pick([0, 0, 0, 0, 1]) === 1, plain = pick(DARK);
    const over = build === "zip";
    return { file, body, tints: { top: over || quiet ? plain : colour, outer: over && !quiet ? colour : plain, legs: pick(DARK.slice(0, 3)), feet: quiet ? colour : pick(SHOES) } };
  }
  if (kind === "unhoused") return { file, body, tints: { top: pick(WORN), outer: pick(WORN), legs: pick(WORN), feet: pick(WORN) } };
  return { file, body, tints: { top: pick(TOPS), outer: pick(TOPS), legs: pick(LEGS), feet: pick(SHOES) } };
}
