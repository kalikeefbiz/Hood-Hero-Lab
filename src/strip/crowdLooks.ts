// What an unnamed person on the street looks like: a body and clothes for each kind of person, by hood. crowd.ts draws them.
import type { StreetPersonKind } from "../sim/streetTypes";
import { DISTRICT_FRAMES, inBounds, type GeoDistrictId } from "./cityGeography";
import type { Tints } from "./player/castModel";

/** Everyday colours. None is a gang's: an ordinary passerby must not read as somebody's. */
const TOPS = ["#e8e4da", "#8d9094", "#3b3d42", "#a39a86", "#6f7466", "#c9b79c", "#59616b", "#d9dcdf", "#7a5a48"];
const LEGS = ["#8b98a8", "#4a5058", "#2f3136", "#a59a82", "#6b7480", "#5a5348"];
/**
 * Crew colours as cloth: the canon hood colours (docs/design/GOAL_002_IMPLEMENTATION_SPEC.md), darkened because the
 * originals glow on fabric. Two shades each, so a crew doesn't look like a team in uniform.
 */
const CREW: Partial<Record<StreetPersonKind, readonly string[]>> = {
  blocks: ["#2f5aa3", "#274b8f"], angels: ["#d6ab35", "#ece2c4"], blips: ["#70409f", "#5b3685"],
  muds: ["#b5652b", "#80513c"], backstreet: ["#a8333b", "#8a2a31"],
};
/** What someone sleeping outside has on. */
const WORN = ["#5a5348", "#6f6a5c", "#4b4d49", "#6b5a49", "#59564f"];

type Zone = "top" | "outer" | "legs";
type Role = "resident" | "elder" | "youth" | "worker" | "office" | "corner" | "rough";
/** One baked person (scripts/bake-cast/crowd/people.mjs): whose head scan they come from, the body they were made on, what they can be, where they live, and which of their clothes are baked pale, to be dyed here. */
export interface Passerby { kin: string; body: string; roles: readonly Role[]; hoods: readonly GeoDistrictId[]; dye: readonly Zone[] }
const who = (kin: string, body: string, roles: readonly Role[], hoods: readonly GeoDistrictId[], ...dye: Zone[]): Passerby => ({ kin, body, roles, hoods, dye });
/**
 * Each hood has its own faces, about a dozen, so one can be told from another by who is out, and a phone never holds
 * everybody at once. Nobody lives in a hood where a named person is made from the same head scan.
 */
export const PASSERSBY: Readonly<Record<string, Passerby>> = {
  "pp-malik": who("m1", "lil-vell", ["youth", "resident", "corner"], ["south", "southwest"], "top"),
  "pp-grady": who("m1", "walt", ["elder", "rough"], ["reservoir", "south", "southwest", "southeast"], "top"),
  "pp-dex": who("m1", "cliff", ["worker", "resident", "corner"], ["reservoir", "nawf", "southwest"], "top", "legs"),
  "pp-omar": who("m1", "vince", ["resident", "corner", "worker"], ["reservoir", "south", "southwest"], "outer"),
  "pp-luis": who("m2", "lamont", ["worker", "resident", "corner"], ["rio", "southeast", "nawf"], "outer", "legs"),
  "pp-frank": who("m2", "otis", ["elder", "office"], ["downtown", "nawf"], "outer"),
  "pp-evan": who("m2", "male-average", ["office"], ["downtown", "nawf"]),
  "pp-theo": who("m2", "lex", ["youth", "corner", "resident"], ["rio", "nawf", "southeast"]),
  "pp-rosa": who("f1", "nadine", ["resident", "worker"], ["rio", "southeast"], "outer", "legs"),
  "pp-camille": who("f1", "bianca", ["resident", "youth"], ["reservoir", "south", "southwest"]),
  "pp-ines": who("f1", "female-older", ["elder", "resident"], ["rio", "southeast"], "outer", "legs"),
  "pp-jo": who("f1", "tasha", ["youth", "resident"], ["reservoir", "nawf", "southwest"], "outer"),
  "pp-val": who("f1", "police-detective", ["office"], ["downtown", "nawf"]),
  "pp-sal": who("hector", "junebug", ["elder", "rough", "worker"], ["downtown", "nawf"]),
  "pp-manny": who("reggie", "rico", ["youth", "corner", "resident"], ["rio", "southeast"], "outer"),
  "pp-cecil": who("harris", "walt", ["elder", "rough"], ["nawf", "south", "southeast"], "top"),
  "pp-earl": who("leonard", "male-older-heavy", ["elder", "rough"], ["nawf", "downtown", "reservoir"], "outer"),
  "pp-mo": who("nell", "tone", ["worker", "resident", "corner"], ["south", "southeast"]),
  "pp-kareem": who("nell", "scoot", ["resident", "corner", "youth"], ["nawf", "southwest"]),
  "pp-jaylen": who("tyty", "junie", ["youth"], ["south", "southeast"]),
  "pp-rome": who("tyty", "trell", ["youth", "corner", "resident"], ["nawf", "rio"], "outer"),
  "pp-clyde": who("ray", "big-ro", ["worker", "rough", "elder"], ["south", "downtown", "southwest"], "top"),
  "pp-odessa": who("denise", "female-older", ["elder", "resident"], ["south", "nawf", "southwest"], "outer"),
  "pp-lorraine": who("rochelle", "female-heavy", ["resident", "worker", "elder"], ["reservoir", "downtown", "nawf"], "outer", "legs"),
  "pp-bev": who("viv", "female-heavy", ["resident", "office"], ["reservoir", "downtown"]),
  "pp-gloria": who("viv", "nadine", ["resident", "elder"], ["rio", "southeast"], "outer"),
  "pp-simone": who("tonya", "bianca", ["resident", "youth"], ["south", "nawf", "downtown"]),
  "pp-kiki": who("shay", "tasha", ["youth", "resident"], ["south", "southeast"]),
  "pp-nia": who("shay", "nadine", ["youth", "resident", "office"], ["rio", "downtown", "nawf"], "outer"),
  "pp-zay": who("dre", "lil-vell", ["youth", "corner", "resident"], ["reservoir", "southwest", "south"], "top"),
  "pp-ari": who("m3", "rico", ["resident", "worker", "corner"], ["reservoir", "downtown", "southwest"], "top", "legs"),
  "pp-len": who("m3", "male-older-heavy", ["elder", "worker", "resident"], ["rio", "southeast", "reservoir"], "outer", "legs"),
  "pp-dom": who("m3", "marty", ["office", "resident"], ["downtown", "nawf"]),
  "pp-tee": who("f2", "tasha", ["youth", "resident"], ["reservoir", "southwest"], "outer"),
  "pp-mona": who("f2", "female-heavy", ["elder", "worker", "resident"], ["south", "downtown", "southeast"], "outer"),
  "pp-lena": who("f2", "bianca", ["resident", "office"], ["downtown", "rio", "southeast"], "legs"),
};
/** Which people can be drawn as each kind. */
const ROLES: Partial<Record<StreetPersonKind, readonly Role[]>> = {
  resident: ["resident"], shopper: ["resident", "elder"], elder: ["elder"], youth: ["youth"], worker: ["worker"], commuter: ["office", "worker"],
  hustler: ["corner"], unhoused: ["rough"], blocks: ["corner"], angels: ["corner"], blips: ["corner"], muds: ["corner"], backstreet: ["corner"],
};
const EVERYONE = Object.keys(PASSERSBY);

/** What one person is drawn from: a baked file, the body type it was made on, and the colours of their clothes. */
export interface Look { file: string; body: string; tints: Tints }

/** Somebody in one set of colours, for looking them over outside a street. */
export function sample(id: string): Look {
  const { body, dye } = PASSERSBY[id], n = EVERYONE.indexOf(id), tints: Tints = {};
  for (const zone of dye) tints[zone] = zone === "legs" ? LEGS[n % LEGS.length] : TOPS[n % TOPS.length];
  return { file: id, body, tints };
}

/** The hood a place is in, or null between them. */
export const hoodAt = (x: number, z: number): GeoDistrictId | null =>
  (Object.keys(DISTRICT_FRAMES) as GeoDistrictId[]).find((h) => inBounds(DISTRICT_FRAMES[h].bounds, x, z)) ?? null;

/**
 * The same person always gets the same body and clothes, whoever is around, unless somebody nearby (`taken`: their
 * files) is already drawn from that one and there is another to use.
 */
export function dress(kind: StreetPersonKind, look: number, hood: GeoDistrictId | null = null, taken: ReadonlySet<string> = new Set()): Look {
  let n = look >>> 0;
  const pick = <T>(list: readonly T[]): T => {
    n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d) >>> 0; n = (n ^ (n >>> 13)) >>> 0;
    return list[n % list.length];
  };
  const roles = ROLES[kind] ?? ["resident"], colours = CREW[kind], fits = (id: string) => {
    const p = PASSERSBY[id];
    // A crew member needs something in the crew's colour.
    return p.roles.some((r) => roles.includes(r)) && (!colours || p.dye.some((z) => z !== "legs"));
  };
  const able = EVERYONE.filter(fits), here = hood ? able.filter((id) => PASSERSBY[id].hoods.includes(hood)) : able;
  const local = here.length ? here : able, near = new Set([...taken].map((id) => PASSERSBY[id]?.kin));
  // Who they are, always the same, unless that face is already about. Then somebody else of the kind, preferably not
  // off the same scan as anybody here; then anyone at all from the hood; and only then the same face twice.
  const free = (ids: readonly string[]) => ids.filter((id) => !taken.has(id)), strange = (ids: readonly string[]) => ids.filter((id) => !near.has(PASSERSBY[id].kin));
  const first = pick(local), others = [strange(local), free(local), hood && !colours && kind !== "unhoused" ? free(EVERYONE.filter((id) => PASSERSBY[id].hoods.includes(hood) && !PASSERSBY[id].roles.includes("rough"))) : []];
  const file = taken.has(first) ? pick(others.find((ids) => ids.length) ?? [first]) : first;
  const { body, dye } = PASSERSBY[file], tints: Tints = {};
  for (const zone of dye) tints[zone] = kind === "unhoused" ? pick(WORN) : zone === "legs" ? pick(LEGS) : pick(TOPS);
  if (colours) tints[dye.includes("outer") ? "outer" : "top"] = pick(colours);
  return { file, body, tints };
}
