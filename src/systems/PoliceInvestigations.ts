import type { GameState } from "../core/GameState";
import { CYCLE_MS } from "../content/worldClock";
import type { Officer, Police, Report } from "./PoliceState";
import { wardrobeOf } from "./Wardrobe";

type File = NonNullable<Report["investigation"]>;
type Statement = File["evidence"][number];

export function visibleOutfit(s: GameState) {
  const { outerwear, top, bottom, footwear } = wardrobeOf(s).equipped;
  return [outerwear ?? top, bottom, footwear].join("/");
}

/** Keep only the strongest statement per person. A burst isn't corroboration.
 * The subject of a description is a private matching key, never a named suspect. */
export function statement(c: Report, evidence: Statement, shooting: boolean) {
  if (c.closed !== null || c.charges?.length) return;
  const file: File = (c.investigation ??= {
    phase: "reported",
    detective: null,
    due: 0,
    expires: c.at + CYCLE_MS / 1000,
    shooting: false,
    evidence: [],
  });
  if (file.phase !== "reported") return;
  file.shooting ||= shooting;
  const weight = { account: 0, appearance: 1, description: 1, recognized: 2, observed: 3 };
  const old = file.evidence.find((e) => e.witness === evidence.witness);
  if (old && weight[old.kind] >= weight[evidence.kind]) return;
  if (old) file.evidence.splice(file.evidence.indexOf(old), 1);
  file.evidence.push(evidence);
  file.evidence.sort((a, b) => weight[b.kind] - weight[a.kind]);
  if (file.evidence.length > 12) file.evidence.pop();
}

/** Called before releasing the unit. Only unresolved incidents can return. */
export function conclude(p: Police, c: Report, result: Report["result"]) {
  const file = c.investigation;
  if (!file) return;
  if (result === "booked" || result === "resolved" || result === "warned" || result === "released") {
    file.phase = "resolved";
  } else if (p.at >= file.expires || (c.charges?.length && file.phase !== "contact")) {
    file.phase = "cold";
  } else if (file.phase === "contact") {
    // Lost sight, including a successful escape. Need a new sighting.
    delete c.charges;
    file.phase = "actionable";
    file.due = p.at + 45;
  } else {
    file.phase = "waiting";
    file.due = p.at + 12;
  }
}

export function review(p: Police, c: Report, detective: Officer) {
  const file = c.investigation!;
  file.detective = detective.id;
  const lead = file.evidence.find((e) => e.target);
  file.phase = lead ? "actionable" : "cold";
  file.due = p.at + 3;
  if (lead?.target && lead.kind !== "description" && lead.kind !== "appearance" && !c.suspects.includes(lead.target))
    c.suspects.push(lead.target);
}

/** Require fresh line of sight even for a positive ID. A positive recognition
 * needs a second statement unless an officer saw the act. One clothing description supports questions only. */
export function match(s: GameState, file: File) {
  const lead = file.evidence.find((e) => e.target);
  if (!lead?.target || s.characters[lead.target]?.status !== "active") return;
  const target = lead.target;
  const matches = file.evidence.filter(
    (e) => e.target === target && (!e.outfit || (target === s.playerId && e.outfit === visibleOutfit(s))),
  );
  if (!matches.length) return;
  const charge =
    matches.some((e) => e.kind === "observed") ||
    (matches.length >= 2 && matches.some((e) => e.kind === "recognized"));
  return { target, charge };
}
