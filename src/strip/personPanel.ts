// Bottom sheet for talking to someone you walked up to on the street. It only displays: who they
// are, which prompts and choices exist, their costs and refusals, and what happened all come from
// Codex's street-conversation API (src/city/StreetInteractions.ts). The NPC pausing to face you and
// picking their routine back up afterwards is Gemini's simulation (begin/endPlayerConversation).
import { uiRoot } from "./uiRoot";
import type { LivingBlockSim } from "../sim";
import type { DayEndDecision } from "../core/ActionTiming";
import type { StreetConversationCommand, StreetPresenceObservation } from "../city/StreetInteractions";
import type { CombatFrame } from "../systems/Combat";
import { AMMO_UNIT_PRICE } from "../systems/Equipment";
import { equipmentContactError } from "../systems/Robbery";
import { TRIO } from "../systems/StreetAccess";
import { onTheHunt } from "../systems/Chains";
import { isAtWar } from "../systems/FactionDiplomacy";
import type { PreviewSession, StreetResult, StreetView } from "./previewSession";
import { confirmBlock, dialogueBlock, el, portrait, type Spoken } from "./placePanel";

export interface PersonPanelCombatHooks {
  buildFrame(): CombatFrame;
  offensiveErrorFor(targetId: string): string | null;
  startOffensive(targetId: string): { ok: boolean; reason: string | null };
}

export interface PersonPanelHost {
  session: PreviewSession;
  sim: LivingBlockSim;
  /** A fresh observation built from this frame's verified proximity (walk.ts owns range checks). */
  observe(targetId: string): StreetPresenceObservation | null;
  player(): { x: number; z: number };
  onClose(): void;
  combat?: PersonPanelCombatHooks;
}

type Action = StreetView["actions"][number];

const relationText: Record<string, string> = { "twin-brother": "twin brother" };

export class PersonPanel {
  readonly root = el("section", "place person");
  private targetId: string | null = null;
  private last: { label: string; result: StreetResult; greet: boolean } | null = null;
  private pending: { act: Action; warning: NonNullable<StreetResult["confirmation"]> } | null = null;
  private relationshipChanged = false;
  private released = false;

  constructor(private host: PersonPanelHost) {
    this.root.setAttribute("aria-live", "polite");
    this.root.hidden = true;
    uiRoot().append(this.root);
  }

  get open() { return !this.root.hidden; }
  get current() { return this.targetId; }

  /** Start a conversation: the NPC stops and turns to you, then the card opens. */
  show(targetId: string) {
    if (this.targetId && this.targetId !== targetId) this.end();
    this.targetId = targetId;
    this.released = false;
    this.host.session.resetConversation();
    this.last = null;
    this.pending = null;
    this.relationshipChanged = false;
    this.host.sim.beginPlayerConversation(targetId, this.host.player());
    this.root.hidden = false;
    document.body.classList.add("place-open");
    this.render();
  }

  /** Close the card; the NPC resumes or replans their routine. */
  hide() {
    if (!this.targetId) return;
    this.end();
    this.root.hidden = true;
    document.body.classList.remove("place-open");
    this.host.onClose();
  }

  private end() {
    const id = this.targetId!;
    this.releaseNpc(id);
    this.targetId = null;
  }

  /** Let the NPC resume their routine. Safe to call twice (an interruption releases them early). */
  private releaseNpc(id: string) {
    if (this.released) return;
    this.released = true;
    this.host.sim.endPlayerConversation(id, { npcId: id, ended: true, relationshipChanged: this.relationshipChanged });
  }

  refresh() { if (this.targetId) this.render(); }

  private render() {
    const id = this.targetId;
    if (!id) return; // walked away while the last choice was being settled
    const s = this.host.session;
    const r = this.root;
    r.replaceChildren();
    r.dataset.person = id;
    const obs = this.host.observe(id);
    const view = obs ? s.talk(obs, id) : null;

    const head = el("header");
    const titles = el("div", "titles");
    const who = view?.target ?? null;
    // Their face: the current line's speaker (with the expression gameplay chose for this beat),
    // otherwise the default speaker for a greeting or prompt.
    const current = (view?.actions as (Action & Spoken)[] | undefined)?.find((a) => a.line);
    const face = current?.speaker !== undefined ? current.speaker : view?.speaker;
    head.append(portrait(face, who?.name ?? s.state.characters[id]?.name ?? id));
    titles.append(el("h2", "", who ? who.name : s.state.characters[id]?.name ?? id));
    const sub = [
      who?.alias && who.alias !== who.name ? `“${who.alias}”` : "",
      ...(who?.familyRelations ?? []).map((f) => `${s.state.characters[f.characterId]?.name ?? f.characterId}'s ${relationText[f.relation] ?? f.relation}`),
      who && who.status !== "active" ? who.status.replace(/-/g, " ") : "",
    ].filter(Boolean);
    if (sub.length) titles.append(el("small", "", sub.join(" · ")));
    const close = el("button", "close", "✕");
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.onclick = () => this.hide();
    head.append(titles, close);
    r.append(head);

    const p = s.player;
    r.append(el("p", "status", `Day ${s.state.day} · ${s.state.ap} AP · $${p.wallet.clean} clean · $${p.wallet.illicit} street`));

    if (this.pending) r.append(confirmBlock(this.pending.warning, (d) => this.run(this.pending!.act, d)));
    const result = this.last && this.resultBlock(view);
    if (result) r.append(result);

    if (!view || !view.present) {
      r.append(el("p", "error", view?.error ?? "They're not close enough to talk."));
      return;
    }

    // An authored scene in progress: their line above your answers, from the engine's dialogue. The
    // header already shows the speaker's face unless someone else is speaking this beat.
    if (current) {
      const line = dialogueBlock(current, current.speaker?.characterId !== id);
      if (line) r.append(line);
    }

    if (!view.prompts.length) r.append(el("p", "empty", view.error ?? "Nothing to say right now."));
    for (const prompt of view.prompts) {
      const box = el("div", `prompt k-${prompt.kind}`);
      box.dataset.prompt = prompt.kind;
      if (prompt.kind === view.preferredPrompt) box.classList.add("preferred");
      box.append(el("span", "lbl", prompt.label));
      const list = el("div", "actions");
      const ready = prompt.actions.filter((x) => !x.error);
      const blocked = prompt.actions.filter((x) => x.error);
      for (const act of ready) list.append(this.button(act));
      box.append(list);
      if (blocked.length) {
        const fold = el("details", "blocked");
        fold.append(el("summary", "", ready.length ? `Not available now (${blocked.length})` : blocked[0].error!));
        const g = el("div", "actions");
        for (const act of blocked) g.append(this.button(act));
        fold.append(g);
        box.append(fold);
      }
      r.append(box);
    }

    // CCJ-01: Authorized offensive combat initiation when a lethal conflict or active war exists.
    if (this.host.combat && !s.inCombat()) {
      const st = s.state;
      const pid = st.playerId;
      const target = st.characters[id];
      const pAff = st.characters[pid]?.affiliation;
      const tAff = target?.affiliation;
      const atWar = Boolean(st.politics && pAff && tAff && isAtWar(st, pAff, tAff));
      const lethalBeef = st.danger.conflicts.some(
        (c) =>
          c.lethal &&
          c.state !== "settled" &&
          c.participants.includes(pid) &&
          c.participants.includes(id),
      );
      if (atWar || lethalBeef) {
        const cErr = this.host.combat.offensiveErrorFor(id);
        const cBox = el("div", "prompt k-combat");
        cBox.append(el("span", "lbl", "Combat · Lethal Conflict"));
        const cList = el("div", "actions");
        const engage = el("button", "act combat-engage");
        engage.type = "button";
        engage.dataset.command = "startCombat";
        engage.dataset.target = id;
        engage.append(el("span", "name", `Engage ${who?.name ?? id} (Offensive)`));
        engage.append(el("span", "cost", "1 AP · 12s window"));
        if (cErr) {
          engage.disabled = true;
          engage.append(el("span", "why", cErr));
        } else {
          engage.onclick = () => {
            const res = this.host.combat!.startOffensive(id);
            if (res.ok) {
              this.hide();
            } else {
              this.last = {
                label: "Engage",
                result: { state: s.state, error: res.reason, eventIds: [] },
                greet: false,
              };
              this.render();
            }
          };
        }
        cList.append(engage);
        cBox.append(cList);
        r.append(cBox);
      }
    }

    // CCJ-01: Equipment & ammunition acquisition from canonical criminal equipment contacts.
    if (this.host.combat && !s.inCombat() && (id === "quanny" || (TRIO.includes(id) && !onTheHunt(s.state)))) {
      const eqBox = el("div", "prompt k-equipment");
      eqBox.append(el("span", "lbl", "Firearms & Ammunition"));
      const eqList = el("div", "actions");

      const weaponErr = equipmentContactError(s.state, id);
      const buyGun = el("button", "act");
      buyGun.type = "button";
      buyGun.dataset.command = "obtainLaw19";
      buyGun.dataset.target = id;
      buyGun.append(el("span", "name", "Get Law-19 Handgun"));
      buyGun.append(el("span", "cost", "1 AP · $75"));
      if (weaponErr) {
        buyGun.disabled = true;
        buyGun.append(el("span", "why", weaponErr));
      } else {
        buyGun.onclick = () => {
          const res = s.obtainContactWeapon(id);
          this.last = {
            label: "Law-19 Handgun",
            result: { state: s.state, error: res.ok ? null : res.reason, eventIds: [] },
            greet: false,
          };
          this.render();
        };
      }
      eqList.append(buyGun);

      for (const qty of [6, 12]) {
        const buyAmmo = el("button", "act");
        buyAmmo.type = "button";
        buyAmmo.dataset.command = `buyAmmo:${qty}`;
        buyAmmo.dataset.target = id;
        buyAmmo.append(el("span", "name", `Buy ${qty} rds Ammunition`));
        buyAmmo.append(el("span", "cost", `$${qty * AMMO_UNIT_PRICE}`));
        buyAmmo.onclick = () => {
          const frame = this.host.combat!.buildFrame();
          const res = s.combatBuyAmmo(
            s.state.playerId,
            id,
            qty,
            `street-ammo-${id}-${qty}-${Date.now()}`,
            frame,
          );
          this.last = {
            label: `Buy ${qty} rds Ammunition`,
            result: { state: s.state, error: res.ok ? null : res.reason, eventIds: [] },
            greet: false,
          };
          this.render();
        };
        eqList.append(buyAmmo);
      }

      eqBox.append(eqList);
      r.append(eqBox);
    }
  }

  private button(act: Action) {
    const b = el("button", "act");
    b.type = "button";
    const c = act.command;
    b.dataset.command = c.type === "location" ? `location:${c.command.type}` : c.type;
    b.dataset.target = c.targetId;
    b.append(el("span", "name", act.label));
    const minutes = act.timing.durationMinutes;
    const cost = [
      act.cost.ap ? `${act.cost.ap} AP` : "",
      act.cost.cash ? `$${act.cost.cash}` : "",
      minutes ? `${minutes} min` : "",
      act.timing.endsDay ? "ends the day" : "",
    ].filter(Boolean).join(" · ");
    if (cost) b.append(el("span", "cost", cost));
    if (act.error) {
      b.disabled = true;
      b.append(el("span", "why", act.error));
    }
    b.onclick = () => this.run(act);
    return b;
  }

  /** Run a choice with a fresh observation (proximity and the clock are re-checked by gameplay). */
  private run(act: Action, decision?: DayEndDecision) {
    const id = this.targetId!;
    const obs = this.host.observe(id);
    this.pending = null;
    if (!obs) {
      this.last = { label: act.label, result: { state: this.host.session.state, error: "They're not close enough any more.", eventIds: [] }, greet: false };
      this.render();
      return;
    }
    const result = this.host.session.say(obs, act.command as StreetConversationCommand, decision);
    if (result.confirmation && !result.error && !decision) {
      this.pending = { act, warning: result.confirmation };
    } else if (decision !== "cancel") {
      this.last = { label: act.label, result, greet: act.command.type === "greet" };
      if (!result.error && result.eventIds.length) this.relationshipChanged = true;
      // An interrupted exchange is result-only: show what happened, let the NPC go on their way, and
      // let the engine retire the rest of their commands (the session passes the phase back in).
      if (result.conversation?.targetId === id && result.conversation.phase === "interrupted") this.releaseNpc(id);
    }
    this.render();
    this.root.scrollTop = 0;
  }

  private resultBlock(view: StreetView | null) {
    const { label, result, greet } = this.last!;
    const s = this.host.session;
    const box = el("div", result.error ? "result bad" : "result");
    box.append(el("span", "lbl", label));
    if (result.error) {
      box.append(el("p", "", result.error));
      return box;
    }
    const name = s.state.characters[this.targetId!]?.name ?? "They";
    // A greeting changes nothing in the game; the person acknowledging you is the whole exchange.
    if (greet) { box.append(el("p", "", `${name} greets you back.`)); return box; }
    const all = s.eventsOf(result);
    // When something big just happened, say that; the bookkeeping around it is in the News.
    const events = all.some((e) => e.importance === "major") ? all.filter((e) => e.importance === "major" || e.importance === "personal") : all;
    // Opening a conversation shows what they say; there's nothing else to report.
    if (!events.length && view?.actions.some((a) => (a as Action & Spoken).line)) return null;
    for (const e of events) box.append(el("p", "", e.text));
    if (!events.length) box.append(el("p", "dim", "Done."));
    return box;
  }
}
