import { precinct, transportPose } from "../sim/precinctRoute";
import type { GameState } from "../core/GameState";
import { record } from "../core/EventLog";
import { closeCall } from "../sim/police";
import { arrest } from "./Incarceration";
import { inventoryOf } from "./Inventory";
import { loseCarried } from "./InventoryExchanges";
import { officerName, type Report } from "./PoliceState";

export type PolicePhase = NonNullable<Report["contact"]>["phase"];
export type PoliceChoice = "answer" | "silent" | "run" | "surrender" | "search" | "ride" | "skip" | "book" | "leave" | "toss";

/** Metres: inside this an officer giving chase sees what leaves your hand. */
export const TOSS_SEEN = 6;
/** What a search would turn up. */
const contraband = (s: GameState) =>
  inventoryOf(s).slots.filter((item) => item.kind === "merchandise" || item.provenance.startsWith("stolen:"));
/** Only a search is worth beating: with a charge or a witnessed assault they don't need what's in your pockets. */
const canToss = (s: GameState, { contact, call }: { contact: NonNullable<Report["contact"]>; call: Report }) =>
  contact.phase === "pursuit" && contact.grounds === "observed" && !contact.witnessedViolence &&
  !call.charges?.some((q) => q.target === s.playerId) && contraband(s).length > 0;

export function currentStop(s: GameState) {
  if (!s.police || s.end || s.characters[s.playerId].status !== "active") return;
  const call = s.police.calls.find((c) => c.contact && c.contact.phase !== "pending");
  const contact = call?.contact;
  if (!call || !contact || contact.target !== s.playerId || call.status !== "assessing") return;
  const officer = s.police.officers.find((o) => o.id === call.primary && o.assignment === call.source);
  if (!officer || officer.health < 40 || !["assess", "respond"].includes(officer.duty)) return;
  return { call, contact, officer };
}

/** With `s`, what the player has on them counts too. */
export function stopView(stop: NonNullable<ReturnType<typeof currentStop>>, s?: GameState) {
  const { contact, officer } = stop;
  const title = officerName(officer);
  const charge = stop.call.charges?.find((q) => q.target === contact.target);
  // The player hears the allegation, never the simulation's internal risk or exposure label.
  const incident = stop.call.description === "Observed street sale" ? "that handoff I just saw" : charge?.cause === "witnessed shooting" ? "a shooting" : charge?.cause.includes("robbery")
    ? "a robbery"
    : charge?.cause.includes("street work")
      ? "a street sale"
      : charge?.cause === "witnessed violence" || contact.witnessedViolence
        ? "an assault"
        : "a report on this block";
  const card = (message: string, choices: [PoliceChoice, string][]) => ({ title, message, choices });
  switch (contact.phase) {
    case "question": {
      const file = stop.call.investigation;
      if (file?.phase === "contact") {
        const event = file.shooting ? "shooting" : "assault";
        const why = file.evidence.some(e => e.kind !== "observed" && e.target === contact.target)
          ? "Someone gave a statement." : "An officer saw what happened.";
        return card(`Detectives followed up on that ${event} earlier. ${why} What happened?`, [
          ["answer", "Give your account"], ["silent", "Stay silent"], ["run", "Run"],
        ]);
      }
      return card(`Hold up. I need to ask you about ${incident}. What happened?`, [
        ["answer", "Give your account"],
        ["silent", "Stay silent"],
        ["run", "Run"],
      ]);
    }
    case "search":
      return card("Stay here. I’m going to check what you’re carrying.", [["search", "Comply with search"]]);
    case "warning":
      if (contact.tossed) return card("You threw something back there. I can’t prove it. Get off this block.", [["leave", "Walk away"]]);
      return card("I’m letting you off with a warning. Keep it moving.", [["leave", "Walk away"]]);
    case "release":
      return card("I have no reason to hold you. You’re free to go.", [["leave", "Walk away"]]);
    case "detained":
      return card(
        charge
          ? "You’ve been identified in connection with " + incident + ". You’re under arrest."
          : contact.found && contact.tossed === "seen"
            ? "I watched you throw it. You’re under arrest."
          : contact.found
            ? "I found contraband. You’re under arrest."
            : "You’re under arrest for witnessed violence.",
        [["ride", "Go with the officer"]],
      );
    case "transport":
      if (!contact.trip?.arrived) return card("En route to Central Precinct", [["skip", "Skip ride"]]);
      return card("Central Precinct. Booking will start your sentence.", [["book", "Continue to booking"]]);
    case "pursuit":
      return card("Stop running!", [["surrender", "Surrender"], ...(s && canToss(s, stop) ? [["toss", "Toss it"] as [PoliceChoice, string]] : [])]);
  }
}

/** Commands are tied to a particular officer, report and phase. No client-supplied evidence or sentence. */
export function resolveStop(
  s: GameState,
  source: string,
  unit: string,
  phase: PolicePhase,
  choice: PoliceChoice,
): boolean {
  const stop = currentStop(s);
  if (
    !stop ||
    stop.call.source !== source ||
    stop.officer.unit !== unit ||
    stop.contact.phase !== phase ||
    !stopView(stop, s)?.choices.some(([action]) => action === choice)
  )
    return false;
  const { contact, call, officer } = stop;
  const p = s.police!;
  const charge = call.charges?.find((q) => q.target === s.playerId);
  const witnessed = contact.grounds === "observed";
  const violence = witnessed && contact.witnessedViolence;
  switch (choice) {
    case "answer":
    case "silent":
      // Declining to answer is not evidence. Only an observed offense supports a search.
      contact.phase = charge ? "detained" : witnessed ? "search" : "release";
      break;
    case "run":
      contact.trail = { x: officer.x, z: officer.z, started: p.at, seen: p.at };
      contact.phase = "pursuit";
      break;
    case "surrender":
      if (contact.trail?.seen !== p.at) return false;
      delete contact.trail;
      contact.phase = charge ? "detained" : witnessed ? "search" : "release";
      officer.speed = 0;
      officer.route = [];
      officer.duty = "assess";
      break;
    case "toss": {
      const trail = contact.trail;
      if (!trail) return false;
      // Whatever they can see go is as good as finding it on you. Gone is gone either way.
      const close = trail.seen === p.at && Math.hypot(officer.x - trail.x, officer.z - trail.z) < TOSS_SEEN;
      contact.tossed = close || contact.tossed === "seen" ? "seen" : "clean";
      for (const item of contraband(s)) loseCarried(s, s.playerId, item.id, item.quantity, "tossed running from the police");
      break;
    }
    case "search":
      if (!witnessed) return false;
      contact.found = contact.tossed === "seen" || contraband(s).length > 0;
      contact.phase = violence || contact.found ? "detained" : "warning";
      break;
    case "ride":
      contact.trip = { start: { x: officer.x, z: officer.z }, started: p.at, arrived: false };
      contact.phase = "transport";
      break;
    case "skip": {
      // Straight to the door. The car, the officer and the booking are the ones a full ride ends with.
      if (!contact.trip) return false;
      contact.trip.skipped = contact.trip.arrived = true;
      const { x, z, heading } = transportPose(contact.trip, p.at);
      Object.assign(officer, { x, z, heading });
      break;
    }
    case "book":
      if (!contact.trip || !transportPose(contact.trip, p.at).arrived) return false;
      if (!charge && (!witnessed || (!violence && !contact.found))) return false;
      arrest(
        s,
        s.playerId,
        charge?.cause ?? (violence ? "witnessed violence" : "contraband found during a stop"),
        charge?.severity ?? (violence ? 2 : 1),
        source,
      );
      // Hand the driver back to foot patrol on the pavement, out of the traffic lane.
      officer.x = precinct.x;
      officer.z = precinct.z;
      officer.heading = precinct.facing;
      closeCall(p, call, "booked");
      break;
    case "leave": {
      const warning = phase === "warning";
      record(
        s,
        "risk",
        officerName(officer) + (warning ? " gave you a warning." : " let you go without charges."),
        [s.playerId],
      );
      closeCall(p, call, warning ? "warned" : "released");
      break;
    }
  }
  return true;
}
