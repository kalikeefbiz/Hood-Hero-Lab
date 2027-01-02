import { currentStop, stopView } from "../systems/PoliceContact";
import { officerName } from "../systems/PoliceState";
import { sessionRunning } from "../systems/StreetSessions";
import type { PreviewSession } from "./previewSession";
import { edgeBlocked } from "./navMap";
import { uiRoot } from "./uiRoot";

/** A blocking decision uses the same card as custody. During flight the stick remains usable. */
export function mountPolicePanel(session: PreviewSession) {
  const root = document.createElement("dialog");
  root.className = "police-stop";
  root.setAttribute("aria-labelledby", "police-title");
  root.addEventListener("cancel", (e) => e.preventDefault());
  uiRoot().append(root);
  // Only an audible question on this street. No case details or hidden names.
  const appeal = document.createElement("div");
  appeal.className = "police-appeal";
  appeal.setAttribute("role", "status");
  appeal.hidden = true;
  uiRoot().append(appeal);
  /** When each officer was last called out, so one walking past is one warning. */
  const called = new Map<string, number>();
  /** What the player catches while working a corner: the block's warning, then the officer's own words. */
  function corner(x: number, z: number): string | undefined {
    const s = session.state, p = s.police;
    if (!p || !s.activeSession || !sessionRunning(s)) return;
    const near = (o: { x: number; z: number }, r: number) => Math.hypot(o.x - x, o.z - z) < r && !edgeBlocked(o.x, o.z, x, z, 0.04);
    for (const o of p.officers) {
      const w = o.watch;
      if (!w || !near(o, 20)) continue;
      if (w.approach !== null && p.at >= w.approach) return officerName(o) + " · Hey. Stay right there for me.";
      // Long enough to still be there once the sale's pop-up (about three seconds) has gone.
      if (p.at - w.seen < 6.5) return officerName(o) + (w.approach === null ? " · (radio) Got my eye on a hand-to-hand." : " · (radio) I’m about to step to one.");
    }
    for (const o of p.officers) {
      if ((o.duty !== "patrol" && o.duty !== "return") || o.watch || !near(o, 26)) continue;
      const at = called.get(o.id);
      if (at === undefined || p.at < at || p.at - at > 75) called.set(o.id, p.at);
      if (p.at - called.get(o.id)! < 5) return "Somebody up the block · Twelve! Twelve!";
    }
  }
  function overhear(x: number, z: number, busy: boolean) {
    const p = session.state.police;
    const heard = busy || root.open ? undefined : corner(x, z);
    if (heard) {
      appeal.hidden = false;
      if (appeal.textContent !== heard) appeal.textContent = heard;
      return;
    }
    const call = !busy && !root.open && p?.calls.find(c => {
      if (c.investigation?.phase !== "canvass" || c.arrived === null) return false;
      const o = p.officers.find(unit => unit.id === c.primary);
      return o && Math.hypot(o.x - x, o.z - z) < 10 && !edgeBlocked(o.x, o.z, x, z, 0.04);
    });
    appeal.hidden = !call;
    if (call) {
      const line = call.investigation?.shooting
        ? "Detective · Anybody see who fired those shots?"
        : "Detective · Anybody here see how that fight started?";
      if (appeal.textContent !== line) appeal.textContent = line;
    }
  }
  let key = "";
  function update(busy: boolean) {
    const stop = busy ? undefined : currentStop(session.state);
    const phase = stop?.contact.phase;
    const view = stop && stopView(stop, session.state);
    // Out of their sight there is nobody to surrender to, but there is still time to get rid of it.
    const unseen = phase === "pursuit" && stop?.contact.trail?.seen !== session.state.police?.at;
    const choices = view?.choices.filter(([action]) => !unseen || action === "toss") ?? [];
    const hidden = unseen && !choices.length;
    const next =
      stop && !hidden ? [stop.call.source, stop.officer.id, phase, stop.contact.trip?.arrived, ...choices.map(([c]) => c)].join("/") : "";
    if (key === next) return;
    key = next;
    root.close();
    if (!stop || !phase || hidden) return;
    if (!view) return;
    const card = document.createElement("div");
    card.className = "condition-card";
    const name = document.createElement("h2");
    name.id = "police-title";
    name.textContent = view.title;
    const line = document.createElement("p");
    line.className = "told";
    line.textContent = view.message;
    const actions = document.createElement("div");
    actions.className = "actions";
    for (const [action, label] of choices) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = actions.childElementCount ? "act ghost" : "act";
      button.dataset.police = action;
      button.textContent = label;
      button.onclick = () => {
        if (key === next && session.policeChoice(stop.call.source, stop.officer.unit, phase, action))
          update(false);
      };
      actions.append(button);
    }
    card.append(name, line, actions);
    root.replaceChildren(card);
    root.dataset.phase = phase;
    root.dataset.riding = String(phase === "transport" && !stop.contact.trip?.arrived);
    if (phase === "pursuit") root.show();
    else root.showModal();
  }
  return {
    update,
    visible: () => root.open,
    riding: () => root.open && root.dataset.riding === "true",
    blocking: () => root.open && root.dataset.phase !== "pursuit",
    overhear,
    dispose: () => { root.remove(); appeal.remove(); },
  };
}
