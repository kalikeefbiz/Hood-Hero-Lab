// Bottom sheet that shows what the engine says can be done at a city anchor, and what happened.
// It only displays: every label, cost, refusal and outcome comes from Codex's location API and the
// engine's event log. Nothing is calculated or awarded here.
import { uiRoot } from "./uiRoot";
import { presenceIdOf, type CityAnchor } from "./anchors";
import type { LocationQuery, LocationResult, PreviewSession } from "./previewSession";
import type { LocationAction } from "../city/LocationInteractions";
import { JOBS } from "../content/jobs";
import type { GameState } from "../core/GameState";
import type { DialogueSpeaker } from "../presentation/Dialogue";
import { artURL, type Illustration } from "../ui/characterArt";

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
/** Dialogue fields gameplay puts on character actions (docs/handoff/dialogue-art.md). */
export interface Spoken { line?: string; speaker?: DialogueSpeaker | null; groupPortrait?: Illustration | null }

/**
 * A speaker's authorized portrait, exactly as gameplay resolved it (character, expression and
 * art come from the engine's dialogue contract), or their initials when there is no approved art.
 */
export function portrait(speaker: DialogueSpeaker | null | undefined, fallbackName: string, size: "lg" | "sm" = "lg") {
  const art = speaker?.portrait ?? null;
  const name = speaker?.name ?? fallbackName;
  const box = el("span", `portrait ${size}${art ? "" : " none"}`);
  if (speaker) {
    box.dataset.portrait = speaker.characterId;
    box.dataset.expression = speaker.expression;
  }
  const initials = () => name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  if (art) {
    const img = el("img");
    img.src = artURL(art.path);
    img.alt = art.alt;
    img.decoding = "async";
    img.onerror = () => { img.remove(); box.classList.add("none"); box.textContent = initials(); };
    box.append(img);
  } else {
    box.setAttribute("role", "img");
    box.setAttribute("aria-label", `${name}, no portrait`);
    box.textContent = initials();
  }
  return box;
}

/**
 * The current line of an open conversation, with its speaker's face (or the authorized group
 * illustration). `withFace` is off when the card's header already shows that speaker.
 */
export function dialogueBlock(act: Spoken, withFace = true) {
  if (!act.line) return null;
  const box = el("div", "dialogue");
  if (act.groupPortrait) {
    const g = el("img", "group");
    g.src = artURL(act.groupPortrait.path);
    g.alt = act.groupPortrait.alt;
    box.classList.add("has-group");
    box.append(g);
  } else if (withFace && act.speaker) box.append(portrait(act.speaker, act.speaker.name));
  const copy = el("div", "copy");
  copy.append(el("span", "lbl", act.speaker?.name ?? "Someone"), el("p", "", act.line));
  box.append(copy);
  return box;
}

const money = (n: number) => `${n < 0 ? "−" : "+"}$${Math.abs(n)}`;

export interface PlacePanelHost {
  session: PreviewSession;
  /** Verified people for display (same list the API was given). */
  peopleAt(locationId: string): string[];
  onClose(): void;
}

export class PlacePanel {
  readonly root = el("section", "place");
  private anchor: CityAnchor | null = null;
  private lastResult: { label: string; result: LocationResult } | null = null;
  /** An action the engine asked the player to confirm (it would end the day). */
  private pending: { act: LocationAction; label: string; warning: NonNullable<LocationResult["confirmation"]> } | null = null;
  /** An apartment chosen from a building lobby's list (Southside Towers): actions apply to it. */
  private unit: string | null = null;

  constructor(private host: PlacePanelHost) {
    this.root.setAttribute("aria-live", "polite");
    this.root.hidden = true;
    uiRoot().append(this.root);
  }

  get open() { return !this.root.hidden; }
  get current() { return this.anchor; }

  show(anchor: CityAnchor, note?: string) {
    this.anchor = anchor;
    this.host.session.resetConversation();
    this.lastResult = null;
    this.pending = null;
    this.unit = null;
    this.render(note);
    this.root.hidden = false;
    document.body.classList.add("place-open");
  }

  hide() {
    this.root.hidden = true;
    this.anchor = null;
    document.body.classList.remove("place-open");
    this.host.onClose();
  }

  refresh() { if (this.anchor) this.render(); }

  /** Who is here, as the card last showed it (to re-render when the simulation moves people). */
  shownPeople = "";

  private render(note?: string) {
    const a = this.anchor!;
    const s = this.host.session;
    const r = this.root;
    r.replaceChildren();
    r.dataset.anchor = a.id;

    const head = el("header");
    const titles = el("div", "titles");
    titles.append(el("h2", "", a.label));
    titles.append(el("small", "", [a.street, kindLabel(a), a.locationId ?? "scenery"].filter(Boolean).join(" · ")));
    const close = el("button", "close", "✕");
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.onclick = () => this.hide();
    head.append(titles, close);
    r.append(head);

    const p = s.player;
    // Where the player lives: with family in their home neighbourhood until they buy or rent (canon).
    const residence = s.state.housing.residencePropertyId;
    const home = residence ? `home: ${residence === a.propertyId || residence === this.unit ? "here" : "your place"}` : "home: with family";
    r.append(el("p", "status", `Day ${s.state.day} · ${s.state.ap} AP · $${p.wallet.clean} clean · $${p.wallet.illicit} street · ${home}`));
    if (note) r.append(el("p", "note", note));

    if (a.household) r.append(householdBlock(a, s));

    if (!a.locationId) {
      r.append(el("p", "empty", "Scenery for now. No game location is attached to this storefront yet."));
      return;
    }
    // At a lobby with an apartment chosen, ask gameplay about that apartment.
    const t: CityAnchor = this.unit ? { ...a, propertyId: this.unit } : a;
    const q = s.query(t);
    const people = this.host.peopleAt(presenceIdOf(a));
    this.shownPeople = people.join(",");
    if (people.length) {
      const row = el("div", "people");
      row.append(el("span", "lbl", "Here now"));
      for (const id of people) {
        const name = s.state.characters[id]?.name ?? id;
        const view = q.characters.find((c) => c.target.id === id);
        const chip = el("span", "chip");
        chip.append(portrait(view?.speaker, name, "sm"), el("span", "", name));
        row.append(chip);
      }
      r.append(row);
    }
    if (q.property) r.append(propertyBlock(q.property));
    if (this.unit) {
      const back = el("button", "ghost", "Back to the lobby");
      back.type = "button";
      back.dataset.lobby = "back";
      back.onclick = () => { this.unit = null; this.lastResult = null; this.render(); };
      r.append(back);
    } else if (q.units.length) r.append(this.unitList(q.units));
    if (q.politics) r.append(politicsBlock(q));
    if (q.error) r.append(el("p", "error", q.error));

    if (this.pending) r.append(confirmBlock(this.pending.warning, (decision) => {
      const p = this.pending!;
      this.pending = null;
      const result = s.run(t, p.act.command, decision);
      this.lastResult = decision === "cancel" ? null : { label: p.label, result };
      this.render();
    }));
    if (this.lastResult) r.append(resultBlock(this.lastResult.label, this.lastResult.result, s));

    // An open conversation: show what they're saying above your answers (as the main game's
    // encounter scene does), from the engine's own dialogue.
    const shown = new Set<string>();
    for (const act of q.actions as (LocationAction & Spoken)[]) {
      if (act.command.type !== "respondEncounter" || shown.has(act.command.targetId!)) continue;
      const line = dialogueBlock(act);
      if (line) { shown.add(act.command.targetId!); line.dataset.encounter = act.command.targetId!; r.append(line); }
    }

    // What you can do now first; everything the engine refuses goes in a fold, grouped by reason.
    const list = el("div", "actions");
    const ready = q.actions.filter((x) => !x.error);
    const blocked = q.actions.filter((x) => x.error);
    if (!q.actions.length && !q.politics) list.append(el("p", "empty", "Nothing the engine offers here right now."));
    else if (!ready.length && blocked.length) list.append(el("p", "empty", "Nothing available right now."));
    for (const act of ready) list.append(this.actionButton(t, act));
    r.append(list);
    if (blocked.length) {
      const fold = el("details", "blocked");
      fold.append(el("summary", "", `Not available now (${blocked.length})`));
      const reasons = new Map<string, LocationAction[]>();
      for (const x of blocked) reasons.set(x.error!, [...(reasons.get(x.error!) ?? []), x]);
      for (const [why, acts] of reasons) {
        fold.append(el("p", "why", why));
        const g = el("div", "actions");
        for (const act of acts) g.append(this.actionButton(t, act, false));
        fold.append(g);
      }
      r.append(fold);
    }

    const foot = el("footer");
    if (s.mode === "sandbox") {
      const day = el("button", "ghost", "Next day (test state)");
      day.type = "button";
      day.onclick = () => { s.nextDay(); this.lastResult = null; this.render(); };
      foot.append(day);
      r.append(foot);
    }
  }

  /** The apartments a lobby offers (gameplay decides which: on the market, or the player's own). */
  private unitList(units: LocationQuery["units"]) {
    const box = el("div", "units");
    box.append(el("span", "lbl", "Apartments"));
    for (const u of units) {
      const b = el("button", "act");
      b.type = "button";
      b.dataset.unit = u.id;
      b.append(el("span", "name", u.label), el("span", "cost", propertyStatus(u)));
      b.onclick = () => { this.unit = u.id; this.lastResult = null; this.render(); this.root.scrollTop = 0; };
      box.append(b);
    }
    return box;
  }

  private actionButton(a: CityAnchor, act: LocationAction, showWhy = true) {
    const s = this.host.session;
    const b = el("button", "act");
    b.type = "button";
    b.dataset.command = act.command.type;
    if (act.command.targetId) b.dataset.target = act.command.targetId;
    const top = el("span", "name", act.label);
    const target = targetName(act, s);
    if (target && !act.label.includes(target)) top.append(el("em", "", ` · ${target}`));
    const cost = [
      act.cost.ap ? `${act.cost.ap} AP` : "",
      act.cost.cash ? `$${act.cost.cash}` : "",
      act.proceeds ? `+$${act.proceeds}` : "",
    ].filter(Boolean).join(" · ");
    b.append(top);
    if (cost) b.append(el("span", "cost", cost));
    if (act.error) {
      b.disabled = true;
      if (showWhy) b.append(el("span", "why", act.error));
    }
    b.onclick = () => {
      const result = s.run(a, act.command);
      const label = act.label + (target && !act.label.includes(target) ? ` · ${target}` : "");
      if (result.confirmation && !result.error) {
        this.pending = { act, label, warning: result.confirmation };
        this.lastResult = null;
        this.render();
        this.root.scrollTop = 0;
        return;
      }
      this.lastResult = { label, result };
      this.render();
      this.root.scrollTop = 0;
    };
    return b;
  }
}

/** The engine's day-end warning, with its own wording and choices. Nothing is decided here. */
export function confirmBlock(
  w: { title: string; message: string; preferenceLabel: string },
  answer: (decision: "proceed" | "proceed-and-suppress" | "cancel") => void,
) {
  const box = el("div", "confirm");
  box.append(el("span", "lbl", w.title), el("p", "", w.message));
  const row = el("div", "actions");
  const go = el("button", "act", "Continue");
  go.type = "button"; go.dataset.decision = "proceed"; go.onclick = () => answer("proceed");
  const quiet = el("button", "act ghost", w.preferenceLabel);
  quiet.type = "button"; quiet.dataset.decision = "proceed-and-suppress"; quiet.onclick = () => answer("proceed-and-suppress");
  const no = el("button", "act ghost", "Cancel");
  no.type = "button"; no.dataset.decision = "cancel"; no.onclick = () => answer("cancel");
  row.append(go, quiet, no);
  box.append(row);
  return box;
}

function kindLabel(a: CityAnchor) {
  if (a.kind === "home") return a.targetId ? "house · robbery lead" : "house";
  return a.kind === "place" ? "place" : a.kind;
}

function targetName(act: LocationAction, s: PreviewSession) {
  const id = act.command.targetId;
  if (act.detail && act.command.type === "buy") return act.detail;
  if (!id) return act.detail ?? "";
  const c = s.state.characters[id];
  if (c) return c.name;
  const job = JOBS.find((j) => j.id === id);
  if (job) return job.name;
  if (act.command.type === "respondEncounter") return "";
  return act.detail ?? "";
}

function householdBlock(a: CityAnchor, s: PreviewSession) {
  const h = a.household!;
  const box = el("div", "household");
  box.append(el("span", "lbl", `Household · ${h.kind}`));
  const names = [
    ...h.residents.map((id) => s.state.characters[id]?.name ?? id),
    ...h.canonResidents.map((id) => `${id} (canon, no engine record yet)`),
  ];
  box.append(el("p", "", names.length ? names.join(", ") : "Occupants not assigned yet."));
  box.append(el("p", "dim", h.note));
  return box;
}

type PropertyView = NonNullable<LocationQuery["property"]>;
const GROUP_NAMES: Record<string, string> = { blocks: "Blocc Boys", "splash-gang": "Splash Gang" };
/** One line for what a property is to the player, from gameplay's property view. */
export function propertyStatus(p: PropertyView) {
  if (p.playerResidence) return "Your home";
  if (p.role === "residence") return "Yours · not where you live now";
  if (p.market) {
    const price = p.market.price === null ? (p.market.mode === "sale" ? "price pending" : "rent pending") : `$${p.market.price}`;
    return `${p.market.mode === "sale" ? "For sale" : "For rent"} · ${price}`;
  }
  if (p.role === "bando") return `${GROUP_NAMES[p.controllingGroupId ?? ""] ?? "Crew"} bando`;
  if (p.role === "private") return "Private home";
  if (p.role === "robbery") return "Somebody's house";
  return "A house on the street";
}
function propertyBlock(p: PropertyView) {
  const box = el("div", "property");
  box.dataset.role = p.playerResidence ? "home" : p.role;
  box.append(el("span", "lbl", p.label), el("p", "big", propertyStatus(p)));
  if (p.role === "bando" && !p.access.enter && p.access.reason) box.append(el("p", "dim", p.access.reason));
  if (p.rent) {
    const due = p.rent.overdueSince === null
      ? `Rent $${p.rent.amount} · next due day ${p.rent.dueDay}`
      : `Rent $${p.rent.amount} overdue since day ${p.rent.overdueSince}. Have it on you by day ${p.rent.overdueSince + p.rent.graceDays} (it is taken each morning) or lose the apartment.`;
    box.append(el("p", p.rent.overdueSince === null ? "dim" : "warn", due));
  }
  return box;
}

function politicsBlock(q: LocationQuery) {
  const box = el("div", "politics");
  const t = q.politics!.territory;
  box.append(el("span", "lbl", "Who runs the Reservoir"));
  box.append(el("p", "big", q.politics!.controller?.name ?? "Nobody holds it"));
  box.append(el("p", "dim", `${t.contested ? "Contested" : "Not contested"} · lawful economy ${Math.round(t.lawfulEconomy)}`));
  return box;
}

function resultBlock(label: string, res: LocationResult, s: PreviewSession) {
  const box = el("div", res.error ? "result bad" : "result");
  box.append(el("span", "lbl", label));
  if (res.error) {
    box.append(el("p", "", res.error));
    return box;
  }
  if (res.propertyEntry) box.append(el("p", "", "You're inside."));
  const events = s.eventsOf(res);
  for (const e of events) box.append(el("p", "", e.text));
  const c = res.changes;
  const deltas: string[] = [];
  if (c.apSpent) deltas.push(`${c.apSpent > 0 ? "−" : "+"}${Math.abs(c.apSpent)} AP`);
  if (c.wallet?.clean) deltas.push(`${money(c.wallet.clean)} clean`);
  if (c.wallet?.illicit) deltas.push(`${money(c.wallet.illicit)} street`);
  if (c.inventoryExchangeIds.length) deltas.push(`${c.inventoryExchangeIds.length} item exchange${c.inventoryExchangeIds.length > 1 ? "s" : ""}`);
  if (c.streetTransactionIds.length) deltas.push(`${c.streetTransactionIds.length} street sale${c.streetTransactionIds.length > 1 ? "s" : ""}`);
  if (c.daysElapsed) deltas.push(`${c.daysElapsed} day passed`);
  if (deltas.length) box.append(el("p", "deltas", deltas.join(" · ")));
  if (!events.length && !deltas.length && !res.propertyEntry) box.append(el("p", "dim", res.changed ? "Done." : "Nothing changed."));
  return box;
}

/** A house's door prompt from gameplay's property view: your home, for sale or rent, a bando you may enter, else "look". */
export function homePromptText(p: PropertyView | null, name: string) {
  if (!p) return `${name} · look`;
  if (p.playerResidence) return "Go in · Home";
  if (p.role === "residence") return `Go in · ${name}`;
  if (p.market) return `${p.market.mode === "sale" ? "For sale" : "For rent"} · ${name}`;
  if (p.role === "bando" && p.access.enter) return `Go in · ${name}`;
  return `${name} · look`;
}
