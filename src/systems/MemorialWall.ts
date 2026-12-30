// The wall: somebody put the Blips' name across the Mudgang memorial in the Nawf. Nobody from either side can be
// seen touching it, so Imani asks somebody who isn't from there. The city shows the scrubbing and the painting
// (story/wall.ts); what each side makes of what goes up is decided here, and the painting itself is kept here,
// because it stays on that wall for the rest of the game.
//
// Imani's ask, Zaire's brother, his name and the pay are Claude's placeholders until the owner changes them.
import { z } from "zod";
import { record } from "../core/EventLog";
import { clamp, player, type GameState } from "../core/GameState";
import { worldTime } from "../core/TimeSystem";
import { cruisePending } from "./CruiseNight";
import { earn } from "./Economy";
import { movePaid } from "./MovingJob";
import { change, remember } from "./Relationships";
import { awardSkill } from "./Skills";

export const IMANI = "contact-muds", ZAIRE = "contact-blips";
/** What the family put together, and what each time you were seen takes out of it: that's more paint. */
export const WALL_PAY = 80, SEEN_COST = 15;
/** How much of him has to be back before it can be called fixed, out of 100. */
export const FIXED = 85;
/** The name Zaire asks for. */
export const ZAIRES_BROTHER = "REEM";
/** Characters of marks a save will carry, and marks. */
const MARKS_MAX = 64_000, MARK_COUNT = 4_000;
const OPEN = 8, CLOSED = 20;

export const wallSchema = z.object({
  /** fixing: the tag comes off and he goes back up. asked: Zaire has something to ask. own: the last touches. done: Imani has seen it. */
  status: z.enum(["fixing", "asked", "own", "done"]),
  /** Everything put on the wall, in order (story/mural.ts reads it). */
  marks: z.array(z.string().regex(/^[stgbw1-6][ace](?:[0-9A-Za-z_-]{4})+$/)).max(MARK_COUNT),
  /** 0 to 100 of what was under the tag. */
  restored: z.number().int().min(0).max(100),
  /** People have walked by this many times, and seen you at it this many. */
  passes: z.number().int().min(0).max(2),
  seen: z.number().int().min(0).max(2),
  /** Zaire's brother's name went up, or didn't. */
  name: z.boolean().optional(),
  eventId: z.string().optional(),
});
export type MemorialWall = z.infer<typeof wallSchema>;

export const wallOf = (s: GameState) => s.neighbors?.wall;
export const wallHours = (s: GameState) => { const h = worldTime(s).minuteOfDay / 60; return h >= OPEN && h < CLOSED; };
const around = (s: GameState, id: string) => s.characters[id]?.status === "active";

/** Four days after Uncle Jaybo's move, between other favors, to somebody who is on neither side up there. */
export function wallOffered(s: GameState) {
  const paid = movePaid(s) && s.events.find((e) => e.id === s.streetLife?.move?.eventId), { stock, cuts } = s.neighbors ?? {};
  return !wallOf(s) && !s.end && !!paid && s.day >= paid.day + 4 && around(s, IMANI) && around(s, ZAIRE) && !["blips", "muds"].includes(player(s).affiliation ?? "")
    && (!stock || stock.status === "done") && (!cuts || cuts.status === "done") && !cruisePending(s);
}
export const wallOn = (s: GameState) => { const w = wallOf(s); return !!w && w.status !== "done" && !s.end && around(s, IMANI); };

export function takeWall(s: GameState) {
  if (!wallOffered(s)) return;
  (s.neighbors ??= {}).wall = { status: "fixing", marks: [], restored: 0, passes: 0, seen: 0 };
  record(s, "social", "Somebody wrote on the memorial wall in the Nawf. Imani wants him fixed before his family comes by, and nobody from up there can be seen doing it.", [IMANI, s.playerId], undefined, { title: "The wall", importance: "personal" });
}
/** What is on the wall now. */
export function keepMarks(s: GameState, marks: readonly string[], restored: number) {
  const w = wallOf(s);
  if (!w || !wallOn(s) || w.status === "asked" || marks.length > MARK_COUNT || marks.reduce((n, m) => n + m.length, 0) > MARKS_MAX) return;
  w.marks = [...marks];
  if (w.status !== "fixing") return;
  w.restored = Math.round(clamp(restored, 0, 100));
  if (w.restored >= FIXED && !around(s, ZAIRE)) w.status = "own";
  else if (w.restored >= FIXED) w.status = "asked";
}
/** Two of the Blips walked by. If they saw you, `tag` is what they put on it. */
export function walkedBy(s: GameState, saw: boolean, tag: readonly string[]) {
  const w = wallOf(s);
  if (w?.status !== "fixing" || w.passes >= 2) return;
  w.passes++;
  if (!saw) return;
  w.seen++;
  w.marks = [...w.marks, ...tag];
  for (const x of Object.values(s.characters)) if (x.affiliation === "blips" && x.id !== ZAIRE && x.id !== s.playerId) change(x, s.playerId, { trust: -3, respect: -2 });
}
/** Zaire asked for one name. */
export function answerZaire(s: GameState, yes: boolean) {
  const w = wallOf(s);
  if (w?.status !== "asked") return;
  w.name = yes;
  w.status = "own";
  const e = record(s, "social", yes ? "You put Zaire’s brother’s name on the memorial wall." : "Zaire asked you to put a name on the memorial wall. You said no.", [ZAIRE, s.playerId]);
  change(s.characters[ZAIRE], s.playerId, yes ? { trust: 25, respect: 12, affection: 10 } : { trust: -6 });
  remember(s, ZAIRE, s.playerId, e.id, yes ? "Put my brother’s name up when nobody else would." : "I asked for one name.", yes ? 24 : -6);
}
export const wallPay = (w: MemorialWall) => Math.max(0, WALL_PAY - SEEN_COST * w.seen);

/** Imani has a look. */
export function finishWall(s: GameState) {
  const w = wallOf(s);
  if (w?.status !== "own" || !wallOn(s)) return;
  const pay = wallPay(w), me = player(s);
  earn(s, me, pay, "clean", "Fixed the memorial wall");
  const e = record(s, "money", `You fixed the memorial wall in the Nawf. The family put together $${pay} for you.${w.name ? " Imani saw the other name on it." : ""}`, [IMANI, s.playerId], undefined, { title: "The wall", importance: "major" });
  Object.assign(w, { status: "done", eventId: e.id });
  s.progression.jobs++;
  awardSkill(s, s.playerId, "work", 100, e.id);
  change(s.characters[IMANI], s.playerId, w.name ? { trust: -20, respect: -10, grievance: 25 } : { trust: 22, respect: 14, affection: 8 });
  remember(s, IMANI, s.playerId, e.id, w.name ? "Put one of their names on his wall." : "Put him back up there like nothing happened.", w.name ? -22 : 20);
  const side = (id: "muds" | "blips", by: number) => {
    me.organizationStanding[id] = clamp(me.organizationStanding[id] + by, -100, 100);
    for (const x of Object.values(s.characters)) if (x.affiliation === id && x.id !== s.playerId && x.id !== IMANI && x.id !== ZAIRE) change(x, s.playerId, by > 0 ? { trust: 3, respect: 4 } : { trust: -4, respect: -3 });
  };
  side("muds", w.name ? -5 : 7);
  if (w.name) side("blips", 6);
}

/** For the save: a record that couldn't have come from playing. */
export const wallDamaged = (w: MemorialWall, eventIds: ReadonlySet<string>) =>
  (w.status === "done") !== !!w.eventId || (!!w.eventId && !eventIds.has(w.eventId)) || w.seen > w.passes
  || (["asked", "fixing"].includes(w.status) && w.name !== undefined) || (w.status !== "fixing" && w.restored < FIXED)
  || w.marks.reduce((n, m) => n + m.length, 0) > MARKS_MAX;
