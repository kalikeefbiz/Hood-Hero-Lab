import { isRetiredCharacter } from "../content/characterInteractions";
import { pabloError } from "./StreetAccess";
import {
  clamp,
  type Character,
  type GameState,
  type Relationship,
} from "../core/GameState";
export function relationship(c: Character, id: string): Relationship {
  return (c.relationships[id] ??= {
    trust: 10,
    respect: 10,
    affection: 0,
    grievance: 0,
    history: [],
  });
}
export function remember(
  s: GameState,
  who: string,
  about: string,
  eventId: string,
  meaning: string,
  weight: number,
) {
  const c = s.characters[who];
  if (!c) return;
  c.memories.push({ eventId, day: s.day, about, meaning, weight });
  relationship(c, about).history.push(eventId);
  if (!c.known.includes(about)) c.known.push(about);
}
export function change(
  c: Character,
  id: string,
  values: Partial<
    Pick<Relationship, "trust" | "respect" | "affection" | "grievance">
  >,
) {
  const r = relationship(c, id);
  for (const key of Object.keys(values) as (keyof typeof values)[])
    r[key] = clamp(
      r[key] + (values[key] ?? 0),
      key === "grievance" ? 0 : -100,
      100,
    );
}
function seedRelationship(s: GameState, a: Character, b: Character) {
  if (a.id === b.id) return;
  // Keep the previously approved starting scores. Family identity is authored
  // separately in characterFamilies.ts and adds no emotional-score bonus.
  if ([a.id, b.id].includes("quanny") && [a.id, b.id].includes("ty-ty")) {
    change(a, b.id, { trust: 8 });
    if (!a.known.includes(b.id)) a.known.push(b.id);
    return;
  }
  if (a.affiliation && a.affiliation === b.affiliation) {
    change(a, b.id, {
      trust: 18 + a.traits.loyalty / 10,
      respect: b.influence / 5,
    });
    a.known.push(b.id);
  } else if (a.home === b.home) {
    change(a, b.id, { trust: 8 });
    a.known.push(b.id);
  } else if (
    a.affiliation &&
    b.affiliation &&
    s.factions[a.affiliation].enemies.includes(b.affiliation)
  ) {
    change(a, b.id, { trust: -20, grievance: 15 });
  }
}

/** Seed only pairs involving a newly registered resident. Existing ties stay intact. */
export function initializeResidentRelationships(s: GameState, added: ReadonlySet<string>) {
  if (!added.size) return;
  const residents = [...added].map((id) => s.characters[id]);
  const existing = Object.values(s.characters);
  for (const resident of residents) {
    for (const other of existing) seedRelationship(s, resident, other);
    // New residents know their local network. Let introductions still establish
    // player access instead of making the whole expanded cast immediate contacts.
    resident.connections = resident.known.filter((id) => id !== s.playerId);
  }
  for (const [contactId, residentId, trust, affection] of [
    ["quanny", "baby-reek", 18, 35],
    ["quanny", "ty-ty", 0, 0],
    ["resident-reservoir", "miss-denise", 0, 0],
  ] as const) {
    const contact = s.characters[contactId];
    const resident = s.characters[residentId];
    if (!contact || !resident || !added.has(residentId)) continue;
    if (residentId === "baby-reek" && contact.affiliation !== resident.affiliation) continue;
    seedRelationship(s, contact, resident);
    connect(s, contact.id, resident.id);
    change(contact, resident.id, { trust, affection });
    change(resident, contact.id, { trust, affection });
  }
  const p = s.characters[s.playerId];
  if (added.has("ty-ty") && p.home === "reservoir") {
    seedRelationship(s, p, s.characters["ty-ty"]);
    connect(s, p.id, "ty-ty");
  }
}

export function initializeRelationships(s: GameState) {
  const chars = Object.values(s.characters);
  for (const a of chars)
    for (const b of chars) seedRelationship(s, a, b);
  for (const [a, b] of [
    ["player", "mega"],
    ["mega", "player"],
    ["player", "flacco"],
    ["flacco", "player"],
  ]) {
    change(s.characters[a], b, {
      trust: a === "player" ? 50 : 60,
      affection: 65,
      respect: 25,
    });
    if (!s.characters[a].known.includes(b)) s.characters[a].known.push(b);
  }
  for (const c of chars) {
    c.connections = c.known.filter(
      (id) =>
        c.id !== s.playerId ||
        ["mega", "flacco"].includes(id) ||
        id.startsWith("resident-") ||
        (id.startsWith("contact-") && id !== "contact-angels"),
    );
  }
  // Cordial awareness of Mega's established name is not friendship or player protection.
  const q = s.characters.quanny;
  if (q) {
    if (!q.known.includes("mega")) q.known.push("mega");
    q.relationships.mega = {
      trust: 10,
      respect: 35,
      affection: 0,
      grievance: 0,
      history: [],
    };
    // The authored introduction, not shared home or membership, establishes personal recognition.
    q.known = q.known.filter((id) => id !== s.playerId);
    q.connections = q.connections.filter((id) => id !== s.playerId);
    s.characters[s.playerId].known = s.characters[s.playerId].known.filter(
      (id) => id !== "quanny",
    );
    s.characters[s.playerId].connections = s.characters[
      s.playerId
    ].connections.filter((id) => id !== "quanny");
  }
  const p = s.characters[s.playerId];
  for (const c of chars)
    if (c.id !== p.id && !p.connections.includes(c.id))
      c.connections = c.connections.filter((id) => id !== p.id);
}

// Awareness is not a means of contact. Trust remains directional and independent.
export function connect(s: GameState, actor: string, target: string) {
  for (const [a, b] of [
    [actor, target],
    [target, actor],
  ]) {
    const c = s.characters[a];
    relationship(c, b);
    if (!c.known.includes(b)) c.known.push(b);
    if (!c.connections.includes(b)) c.connections.push(b);
  }
}
export function accessStatus(s: GameState, actor: string, target: string) {
  const c = s.characters[actor],
    n = s.characters[target];
  if (!c?.known.includes(target)) return "Stranger";
  if (!c.connections.includes(target)) return "Heard of";
  return (n?.relationships[actor]?.trust ?? 0) >= 35 &&
    (n?.relationships[actor]?.grievance ?? 0) < 40
    ? "Trusted"
    : "Connected";
}
export function contactError(
  s: GameState,
  actor: string,
  target: string,
): string | null {
  if (isRetiredCharacter(target)) return "This contact is retired.";
  if (actor === s.playerId && pabloError(s, target)) return pabloError(s,target);
  const c = s.characters[actor],
    n = s.characters[target];
  if (!n || !c?.known.includes(target))
    return "You need to learn who this person is first.";
  if (!c.connections.includes(target))
    return "You’ve heard of them, but you’ve never met. Ask someone you know to introduce you.";
  if (n.status !== "active") return ({ arrested: "They’re locked up.", dead: "They’re gone.", "laying-low": "They’re laying low." } as Record<string, string>)[n.status] ?? "They’re not around.";
  if (n.availableDay > s.day)
    return `They’re busy until day ${n.availableDay}.`;
  if (
    (n.relationships[actor]?.trust ?? 0) < -10 ||
    (n.relationships[actor]?.grievance ?? 0) > 55
  )
    return "They don’t want to talk to you right now.";
  return null;
}
export function introductionCandidates(
  s: GameState,
  actor: string,
  sponsor: string,
) {
  const c = s.characters[actor],
    n = s.characters[sponsor];
  if (!n || contactError(s, actor, sponsor)) return [];
  return n.connections.filter((id) => {
    const x = s.characters[id];
    const leader = Object.values(s.factions).some((f) =>
      f.leaders.includes(id),
    );
    return (
      (actor !== s.playerId || (!pabloError(s,id) && id!=="contact-angels")) &&
      !isRetiredCharacter(id) &&
      id !== actor &&
      x?.status === "active" &&
      !c.connections.includes(id) &&
      (!leader ||
        (n.affiliation === x.affiliation &&
          (n.relationships[actor]?.trust ?? 0) >= 35))
    );
  });
}
