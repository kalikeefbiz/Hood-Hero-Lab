// The player's custody, hospital stay or death, shown in the walkable city (C4).
//
// When the engine takes the player off the street, a card over the city says where they are, in
// the engine's own words (playerCondition.ts), and offers the one way through that gameplay has:
// serve the sentence, or rest until discharge. Those run the engine's own commands; the city never
// counts days, charges a bill or ends a life. When the engine lets them go, the card shows what it
// told them and sends them back to the street. A death ends this life: the card stays, and the
// only way on is the main menu (a new life, or another save).
//
// The avatar is off the street while held or admitted (walk.ts hides it from the same view). There
// is no jail or hospital destination in the engine yet, so the player comes back where they were.
import { uiRoot } from "./uiRoot";
import type { PreviewSession } from "./previewSession";
import { injuryChip, playerCondition, releaseNotice, type ConditionView } from "./playerCondition";

export interface ConditionPanel {
  /** Call every frame; cheap unless the state or the combat outcome screen changed. */
  update(): void;
  /** The condition being shown, or null (for tests and the avatar). */
  shown(): ConditionView["kind"] | "released" | null;
  dispose(): void;
}

export function mountConditionPanel(opts: {
  session: PreviewSession;
  /** The combat outcome card is open: it speaks first, and this card waits until it is closed. */
  combatOutcomeOpen: () => boolean;
  onMenu: () => void;
}): ConditionPanel {
  const { session } = opts;
  const root = document.createElement("div");
  root.className = "condition";
  root.hidden = true;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-labelledby", "condition-title");
  const card = document.createElement("div");
  card.className = "condition-card";
  root.append(card);
  uiRoot().append(root);

  // The minor-injury reminder sits in the HUD's title block, under the save state.
  const chip = document.createElement("small");
  chip.className = "hurt";
  chip.hidden = true;
  document.querySelector(".hud > div:first-of-type")?.append(chip);

  let key = "";
  let shown: ConditionView["kind"] | "released" | null = null;
  /** After the player serves or recovers: what the engine said, until they head back out. */
  let released: { title: string; text: string | null } | null = null;

  function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function button(label: string, data: string, primary: boolean, onClick: () => void) {
    const b = el("button", primary ? "act" : "act ghost", label);
    b.type = "button";
    b.dataset.condition = data;
    b.onclick = onClick;
    return b;
  }

  function renderCondition(v: ConditionView) {
    card.replaceChildren();
    card.dataset.kind = v.kind;
    const h = el("h2", "", v.title);
    h.id = "condition-title";
    card.append(h);
    if (v.told) card.append(el("p", "told", v.told));
    card.append(el("p", "status", v.status));
    const row = el("div", "actions");
    if (v.action) {
      const kind = v.action.kind;
      row.append(button(v.action.label, kind, true, () => pass(kind)));
    }
    if (v.kind === "dead") row.append(button("Main menu", "menu", true, () => opts.onMenu()));
    card.append(row);
  }

  function renderReleased(r: { title: string; text: string | null }) {
    card.replaceChildren();
    card.dataset.kind = "released";
    const h = el("h2", "", r.title);
    h.id = "condition-title";
    card.append(h);
    if (r.text) card.append(el("p", "told", r.text));
    card.append(el("p", "status", `Day ${session.state.day}.`));
    const row = el("div", "actions");
    row.append(button("Back to the street", "street", true, () => { released = null; key = ""; update(); }));
    card.append(row);
  }

  function pass(kind: "serve" | "recover") {
    const from = session.state.events.length;
    const moved = kind === "serve" ? session.serveSentence() : session.recoverInHospital();
    if (!moved) return;
    // The engine may have ended the life during those days; then the death card takes over.
    if (!playerCondition(session.state)) {
      released = {
        title: kind === "serve" ? "Released" : "Out of the hospital",
        text: releaseNotice(session.state, kind, from),
      };
    }
    key = "";
    update();
  }

  function update() {
    const outcome = opts.combatOutcomeOpen();
    const k = `${session.revision}|${outcome}|${released ? 1 : 0}`;
    if (k === key) return;
    key = k;
    const v = playerCondition(session.state);
    const c = injuryChip(session.state);
    chip.hidden = !c || Boolean(v);
    chip.textContent = c?.text ?? "";
    if (outcome) return hide();
    if (v) { released = null; renderCondition(v); shown = v.kind; }
    else if (released) { renderReleased(released); shown = "released"; }
    else return hide();
    const wasHidden = root.hidden;
    root.hidden = false;
    // Held, admitted or dead: off the street (walk.ts hides the avatar from the same view).
    document.body.classList.toggle("off-street", shown !== "released");
    if (wasHidden) card.querySelector<HTMLButtonElement>("button")?.focus();
  }
  function hide() {
    root.hidden = true;
    shown = null;
    document.body.classList.remove("off-street");
  }
  update();

  return {
    update,
    shown: () => (root.hidden ? null : shown),
    dispose() { root.remove(); chip.remove(); document.body.classList.remove("off-street"); },
  };
}
