// What the city shows about the player's own condition: custody, a hospital stay, a minor injury,
// or the end of this life (C4). Presentation only.
//
// Every fact here is one the engine already told the player, through an event they observed
// (eventView, 00K): the arrest and its release day, the admission with its days and bill, the
// injury, the ending. The availability classification is the engine's (worldCharacterStatus), and
// the transitions are the engine's (serveSentence, recoverInHospital: docs/PLAYER_STATE_CONTRACTS.md).
// Nothing here decides a rule, computes a sentence or a bill, or reads a private score.
//
// D2 has no dedicated current-state projection yet, so this adapter reads the player's own documented
// state through the fields those observed events disclose. When gameplay publishes one, this file
// should switch to it (tracker C4 defects).
import { player, type GameState } from "../core/GameState";
import { worldCharacterStatus } from "../systems/CharacterAvailability";
import { hospitalStay } from "../systems/Danger";
import { eventView } from "../presentation/PlayerInformation";

export type ConditionKind = "custody" | "hospital" | "dead";

export interface ConditionView {
  kind: ConditionKind;
  title: string;
  /** The observed event that put the player here, as the engine worded it for them. */
  told: string | null;
  /** Where things stand today, from facts the player has been told. */
  status: string;
  /** The engine command the player can take from here, if any. */
  action: { kind: "serve" | "recover"; label: string } | null;
}

export interface InjuryChip { text: string }

const playerEventText = (s: GameState, id: string | undefined) => {
  if (!id) return null;
  const e = s.events.find((e) => e.id === id);
  return e ? eventView(s, e)?.text ?? null : null;
};

/** The player's held custody record, if any. */
const heldRecord = (s: GameState) =>
  s.street.custody.find((r) => r.character === s.playerId && r.status === "held") ?? null;

/** The admission notice for the current stay (the engine records one per admission). */
function admissionEventId(s: GameState): string | undefined {
  for (let i = s.events.length - 1; i >= 0; i--) {
    const w = s.events[i].world;
    if (w?.transition === "hospital-admission" && w.subjectId === s.playerId) return s.events[i].id;
  }
  return undefined;
}

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/** The player's condition when it keeps them off the street, or null when they're free to walk. */
export function playerCondition(s: GameState): ConditionView | null {
  const p = player(s);
  const status = worldCharacterStatus(s, p);
  if (status === "dead" || s.end === "killed") {
    return {
      kind: "dead",
      title: "This life has ended",
      told: playerEventText(s, s.strategic.ending?.eventId),
      status: `Day ${s.day}.`,
      action: null,
    };
  }
  if (status === "incarcerated") {
    const r = heldRecord(s);
    const left = r?.releaseDay != null ? r.releaseDay - s.day : null;
    return {
      kind: "custody",
      title: "In custody",
      told: playerEventText(s, r?.eventId),
      status: left != null
        ? `Day ${s.day}. Release on day ${r!.releaseDay}${left > 0 ? `, ${days(left)} from now` : ""}.`
        : `Day ${s.day}.`,
      action: r?.releaseDay != null && !s.end ? { kind: "serve", label: "Serve the time" } : null,
    };
  }
  const stay = hospitalStay(s);
  if (status === "hospitalized" || stay) {
    const left = stay ? stay.releaseDay - s.day : null;
    return {
      kind: "hospital",
      title: "In the hospital",
      told: playerEventText(s, admissionEventId(s)),
      status: stay
        ? `Day ${s.day}. Discharge on day ${stay.releaseDay}${left! > 0 ? `, ${days(left!)} from now` : ""}.`
        : `Day ${s.day}.`,
      action: stay && !s.end ? { kind: "recover", label: "Rest until you're out" } : null,
    };
  }
  return null;
}

/** A small reminder while a minor injury costs the player AP (the injury event told them how long). */
export function injuryChip(s: GameState): InjuryChip | null {
  if (s.end) return null;
  const minor = s.danger.injuries.find((i) => !i.discharged && i.severity === "minor");
  if (!minor) return null;
  return { text: `Hurt · 1 less AP a day until day ${minor.releaseDay}` };
}

/** What the engine told the player when the stay or sentence ended (release or discharge). */
export function releaseNotice(s: GameState, kind: "serve" | "recover", after: number): string | null {
  const want = kind === "serve" ? "custody-end" : "hospital-discharge";
  for (let i = s.events.length - 1; i >= after; i--) {
    const e = s.events[i];
    if (e.world?.transition === want && e.world.subjectId === s.playerId) return eventView(s, e)?.text ?? null;
  }
  return null;
}
