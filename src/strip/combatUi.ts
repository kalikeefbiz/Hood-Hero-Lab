// Mobile-first combat HUD, right-side touch controls, screen-space target reticle,
// and encounter / hospital / death outcome overlays (CCJ-01).
// All controls are DOM buttons with touch-action: none and >= 52 px targets so they never
// accidentally orbit the follow camera. Everybody's name fills with what they have left; displays only authoritative engine data.
import type { CombatEncounter } from "../systems/CombatState";
import { el } from "./placePanel";
import { uiRoot } from "./uiRoot";

export interface CombatHudSnapshot {
  active: boolean;
  mode: "offensive" | "defensive";
  remainingMs: number;
  equippedName: string | null;
  drawn: boolean;
  loaded: number;
  capacity: number;
  reserve: number;
  targetName: string | null;
  targetClear: boolean;
  targetScreen: { x: number; y: number; visible: boolean } | null;
  canCycleTarget: boolean;
  aimZone: "body" | "head";
  /** `health`: 100 to 0, in this shootout. */
  participants: { id: string; name: string; side: "ally" | "foe"; status: string; health: number }[];
}

export interface CombatOutcomeView {
  title: string;
  subtitle: string;
  details: string[];
  severity: "good" | "warn" | "bad";
  playerStatus: "active" | "hospitalized" | "dead";
  canResetSandbox: boolean;
}

export interface CombatUiCallbacks {
  onFire(): void;
  /** Their finger went down on the trigger, or came off it. */
  onTrigger(down: boolean): void;
  /** Body or head. */
  onAim(): void;
  onReload(): void;
  onToggleDraw(): void;
  onCycleTarget(): void;
  onDismissOutcome(): void;
  onSandboxReset?(): void;
}

export class CombatUi {
  readonly root: HTMLElement;
  private readonly topBar: HTMLElement;
  private readonly modeBadge: HTMLElement;
  private readonly timerEl: HTMLElement;
  private readonly rosterEl: HTMLElement;
  private readonly feedbackEl: HTMLElement;
  private readonly reticleEl: HTMLElement;
  private readonly reticleLabel: HTMLElement;
  private readonly controlsEl: HTMLElement;
  private readonly ammoEl: HTMLElement;
  private readonly fireBtn: HTMLButtonElement;
  private readonly drawBtn: HTMLButtonElement;
  private readonly reloadBtn: HTMLButtonElement;
  private readonly targetBtn: HTMLButtonElement;
  private readonly aimBtn: HTMLButtonElement;
  private readonly outcomeEl: HTMLElement;
  private feedbackTimer = 0;

  constructor(private readonly cb: CombatUiCallbacks) {
    this.root = el("div", "combat-hud");
    this.root.hidden = true;

    // Top compact encounter pill (timer + mode + participant status dots)
    this.topBar = el("div", "combat-top");
    this.modeBadge = el("span", "combat-mode", "COMBAT");
    this.timerEl = el("span", "combat-timer", "12.0s");
    this.rosterEl = el("div", "combat-roster");
    this.topBar.append(this.modeBadge, this.timerEl, this.rosterEl);

    // Brief feedback toast (hit/miss/blocked/denial reason)
    this.feedbackEl = el("div", "combat-feedback");
    this.feedbackEl.hidden = true;

    // Subtle screen-space aim bracket over locked opponent (tappable to cycle)
    this.reticleEl = el("button", "combat-reticle");
    (this.reticleEl as HTMLButtonElement).type = "button";
    this.reticleEl.hidden = true;
    this.reticleLabel = el("span", "combat-reticle-lbl", "");
    this.reticleEl.append(this.reticleLabel);
    this.bindTouchButton(this.reticleEl, () => this.cb.onCycleTarget());

    // Right-side touch controls (DOM buttons, touch-action: none, >= 52px)
    this.controlsEl = el("div", "combat-controls");
    this.ammoEl = el("div", "combat-ammo", "0 / 0 · 0 rds");

    this.targetBtn = el("button", "cbtn cbtn-target", "Target") as HTMLButtonElement;
    this.targetBtn.type = "button";
    this.targetBtn.dataset.combat = "target";
    this.bindTouchButton(this.targetBtn, () => this.cb.onCycleTarget());

    this.drawBtn = el("button", "cbtn cbtn-draw", "Draw") as HTMLButtonElement;
    this.drawBtn.type = "button";
    this.drawBtn.dataset.combat = "draw";
    this.bindTouchButton(this.drawBtn, () => this.cb.onToggleDraw());

    this.reloadBtn = el("button", "cbtn cbtn-reload", "Reload") as HTMLButtonElement;
    this.reloadBtn.type = "button";
    this.reloadBtn.dataset.combat = "reload";
    this.bindTouchButton(this.reloadBtn, () => this.cb.onReload());

    this.fireBtn = el("button", "cbtn cbtn-fire", "FIRE") as HTMLButtonElement;
    this.fireBtn.type = "button";
    this.fireBtn.dataset.combat = "fire";
    // The round goes when the finger lands. A keyboard or assistive tap has no pointer behind it.
    this.fireBtn.addEventListener("pointerdown", (e) => {
      e.preventDefault(); e.stopPropagation();
      if (this.fireBtn.disabled) return;
      this.fireBtn.setPointerCapture(e.pointerId);
      this.cb.onFire();
      this.cb.onTrigger(true);
    });
    for (const up of ["pointerup", "pointercancel", "lostpointercapture"]) this.fireBtn.addEventListener(up, () => this.cb.onTrigger(false));
    this.fireBtn.addEventListener("click", (e) => { e.stopPropagation(); if (e.detail === 0) this.cb.onFire(); });

    this.aimBtn = el("button", "cbtn cbtn-aim", "Aim: body") as HTMLButtonElement;
    this.aimBtn.type = "button";
    this.aimBtn.dataset.combat = "aim";
    this.bindTouchButton(this.aimBtn, () => this.cb.onAim());

    const row = el("div", "combat-subrow");
    row.append(this.drawBtn, this.reloadBtn, this.targetBtn, this.aimBtn);
    this.controlsEl.append(this.ammoEl, row, this.fireBtn);

    this.root.append(this.topBar, this.feedbackEl, this.reticleEl, this.controlsEl);

    // Outcome / Hospital / Death modal card
    this.outcomeEl = el("section", "combat-outcome");
    this.outcomeEl.hidden = true;
    this.outcomeEl.setAttribute("aria-live", "assertive");

    uiRoot().append(this.root, this.outcomeEl);
  }

  private bindTouchButton(node: HTMLElement, fn: () => void) {
    node.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
    });
    node.addEventListener("click", (e) => {
      e.stopPropagation();
      fn();
    });
  }

  /** The player was hit. */
  showHurt() {
    document.body.classList.remove("took-one");
    void document.body.offsetWidth;
    document.body.classList.add("took-one");
  }

  showFeedback(text: string, tone: "info" | "hit" | "bad" = "info", durationSec = 2.0) {
    this.feedbackEl.textContent = text;
    this.feedbackEl.dataset.tone = tone;
    this.feedbackEl.hidden = false;
    this.feedbackTimer = durationSec;
  }

  update(dt: number, snap: CombatHudSnapshot) {
    if (this.feedbackTimer > 0) {
      this.feedbackTimer -= dt;
      if (this.feedbackTimer <= 0) this.feedbackEl.hidden = true;
    }

    document.body.classList.toggle("in-combat", snap.active);
    this.root.hidden = !snap.active;
    if (!snap.active) { this.cb.onTrigger(false); return; }

    this.modeBadge.textContent = snap.mode === "defensive" ? "AMBUSH · DEFEND" : "OFFENSE";
    this.modeBadge.dataset.mode = snap.mode;
    this.timerEl.textContent = `${(snap.remainingMs / 1000).toFixed(1)}s`;
    this.timerEl.classList.toggle("urgent", snap.remainingMs <= 3500);

    // Compact participant status pills
    this.rosterEl.replaceChildren(
      ...snap.participants.map((p) => {
        const chip = el("span", `cpill side-${p.side} st-${p.status}`, p.name);
        chip.dataset.health = String(p.health);
        chip.style.setProperty("--left", `${p.health}%`);
        return chip;
      }),
    );

    // Weapon & ammo status
    if (!snap.equippedName) {
      this.ammoEl.textContent = "UNARMED · Move to cover or escape";
      this.fireBtn.hidden = true;
      this.drawBtn.hidden = true;
      this.reloadBtn.hidden = true;
      this.aimBtn.hidden = true;
      this.targetBtn.hidden = true;
    } else {
      this.fireBtn.hidden = false;
      this.drawBtn.hidden = false;
      this.reloadBtn.hidden = false;
      this.aimBtn.hidden = false;
      this.aimBtn.textContent = `Aim: ${snap.aimZone}`;
      this.aimBtn.classList.toggle("urgent", snap.aimZone === "head");
      this.targetBtn.hidden = !snap.canCycleTarget;

      this.ammoEl.textContent = `${snap.equippedName} · ${snap.loaded}/${snap.capacity} · ${snap.reserve} rds`;
      this.drawBtn.textContent = snap.drawn ? "Holster" : "DRAW";
      this.drawBtn.classList.toggle("urgent", !snap.drawn);

      const canReload = snap.drawn && snap.reserve > 0 && snap.loaded < snap.capacity;
      this.reloadBtn.disabled = !canReload;
      this.reloadBtn.textContent = snap.loaded === 0 && snap.reserve > 0 ? "RELOAD" : "Reload";

      this.fireBtn.disabled = !snap.drawn || snap.loaded <= 0;
      this.fireBtn.textContent = !snap.drawn
        ? "DRAW FIRST"
        : snap.loaded <= 0
          ? "EMPTY"
          : snap.targetName
            ? `FIRE · ${snap.targetName}`
            : "FIRE";
    }

    // Screen-space reticle over targeted opponent
    if (snap.equippedName && snap.targetScreen?.visible && snap.targetName) {
      this.reticleEl.hidden = false;
      this.reticleEl.style.left = `${snap.targetScreen.x.toFixed(1)}px`;
      this.reticleEl.style.top = `${snap.targetScreen.y.toFixed(1)}px`;
      this.reticleEl.dataset.zone = snap.aimZone;
      this.reticleEl.dataset.clear = snap.targetClear ? "1" : "0";
      this.reticleLabel.textContent = snap.targetClear
        ? snap.targetName
        : `${snap.targetName} · BLOCKED`;
    } else {
      this.reticleEl.hidden = true;
    }
  }

  showOutcome(view: CombatOutcomeView) {
    this.outcomeEl.replaceChildren();
    this.outcomeEl.dataset.severity = view.severity;
    this.outcomeEl.dataset.status = view.playerStatus;

    const card = el("div", "combat-outcome-card");
    card.append(el("h2", "", view.title));
    card.append(el("p", "combat-outcome-sub", view.subtitle));
    for (const line of view.details) {
      card.append(el("p", "combat-outcome-line", line));
    }

    const actions = el("div", "combat-outcome-actions");
    if (view.playerStatus === "active") {
      const okBtn = el("button", "cbtn cbtn-primary", "Continue") as HTMLButtonElement;
      okBtn.type = "button";
      okBtn.dataset.outcome = "continue";
      okBtn.onclick = () => {
        this.hideOutcome();
        this.cb.onDismissOutcome();
      };
      actions.append(okBtn);
    } else {
      if (view.canResetSandbox && this.cb.onSandboxReset) {
        const retryBtn = el("button", "cbtn cbtn-primary", "Restart Scenario") as HTMLButtonElement;
        retryBtn.type = "button";
        retryBtn.dataset.outcome = "restart";
        retryBtn.onclick = () => {
          this.hideOutcome();
          this.cb.onSandboxReset?.();
        };
        actions.append(retryBtn);
      }
      const closeBtn = el(
        "button",
        "cbtn cbtn-secondary",
        view.playerStatus === "dead" ? "Continue" : "Acknowledge",
      ) as HTMLButtonElement;
      closeBtn.type = "button";
      closeBtn.dataset.outcome = "ack";
      closeBtn.onclick = () => {
        // Hospital or death: the condition card (conditionPanel.ts) takes over from here.
        this.hideOutcome();
        this.cb.onDismissOutcome();
      };
      actions.append(closeBtn);
    }

    card.append(actions);
    this.outcomeEl.append(card);
    this.outcomeEl.hidden = false;
  }

  hideOutcome() {
    this.outcomeEl.hidden = true;
  }

  get outcomeOpen() {
    return !this.outcomeEl.hidden;
  }

  dispose() {
    this.root.remove();
    this.outcomeEl.remove();
    document.body.classList.remove("in-combat");
  }
}

/** Build a clear player-facing outcome summary from authoritative encounter & participant states. */
export function buildOutcomeView(
  encounter: CombatEncounter,
  playerId: string,
  playerStatus: "active" | "hospitalized" | "dead",
  names: (id: string) => string,
  statusOf: (id: string) => string,
  hospitalInfo: { days: number; bill: number } | null,
  canResetSandbox: boolean,
): CombatOutcomeView {
  const isAttacker = encounter.attackers.includes(playerId);
  const foes = isAttacker ? encounter.defenders : encounter.attackers;
  const allFoesDown = foes.every((id) => statusOf(id) !== "active");
  const outcome = encounter.outcome;

  let title = "Encounter Concluded";
  let subtitle = "";
  let severity: "good" | "warn" | "bad" = "warn";

  if (playerStatus === "dead") {
    title = "Fatal Injury";
    subtitle = "You did not survive the encounter.";
    severity = "bad";
  } else if (playerStatus === "hospitalized") {
    title = "Admitted to Hospital";
    subtitle = hospitalInfo
      ? `Shot in the encounter · Recovery: ${hospitalInfo.days} day(s) · Hospital bill: $${hospitalInfo.bill}`
      : "You were shot and admitted to the hospital.";
    severity = "bad";
  } else if (!isAttacker && allFoesDown) {
    // Handle the defensive win case cleanly regardless of engine's `unavailable` reason.
    title = "Ambush Repelled";
    subtitle = "Threat neutralized — you survived the ambush.";
    severity = "good";
  } else if (outcome?.reason === "objective" && outcome.achieved) {
    title = isAttacker ? "Objective Achieved" : "Attack Succeeded";
    subtitle = isAttacker
      ? `${names(encounter.defenders[0]!)} was incapacitated.`
      : "The attackers achieved their objective.";
    severity = isAttacker ? "good" : "bad";
  } else if (outcome?.reason === "separated") {
    title = outcome.achieved ? "Escaped" : "Encounter Separated";
    subtitle = outcome.achieved
      ? "You broke out of range and escaped the ambush."
      : "Participants separated before the objective was completed.";
    severity = outcome.achieved ? "good" : "warn";
  } else if (outcome?.reason === "expired") {
    title = "Window Expired";
    subtitle = isAttacker
      ? "Combat window closed with the objective incomplete."
      : "You survived until the combat window closed.";
    severity = isAttacker ? "warn" : "good";
  } else {
    title = "Combat Ended";
    subtitle = "The encounter concluded.";
    severity = "warn";
  }

  const shots = encounter.actions.filter((a) => a.kind === "fire").length;
  const reloads = encounter.actions.filter((a) => a.kind === "reload").length;
  const details: string[] = [
    `Shots fired: ${shots} · Reloads: ${reloads}`,
    ...foes.map((id) => `${names(id)}: ${statusOf(id)}`),
  ];

  return { title, subtitle, details, severity, playerStatus, canResetSandbox };
}
