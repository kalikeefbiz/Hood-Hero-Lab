import { currentStop, stopView } from "../systems/PoliceContact";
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
  function overhear(x: number, z: number, busy: boolean) {
    const p = session.state.police;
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
    const hidden = phase === "pursuit" && stop?.contact.trail?.seen !== session.state.police?.at;
    const next =
      stop && !hidden ? [stop.call.source, stop.officer.id, phase, stop.contact.trip?.arrived].join("/") : "";
    if (key === next) return;
    key = next;
    root.close();
    if (!stop || !phase || hidden) return;
    const view = stopView(stop);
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
    for (const [action, label] of view.choices) {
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
