// The clock chip and the "block right now" sheet: the campaign's day and time (World Clock V3),
// who is out on the street and what they're doing (Gemini's simulation), and saving.
// Display and a few levers only: every NPC decision stays in LivingBlockSim, every rule in the
// engine. Sandbox runs can speed the clock up; ?dev adds time skips and Gemini's inspector.
import { uiRoot } from "./uiRoot";
import { formatSimClock, type LivingBlockSim } from "../sim";
import type { PreviewSession } from "./previewSession";

const SPEEDS = [1, 10, 60];

export interface SimControlsHost {
  sim: LivingBlockSim;
  session: PreviewSession;
  where: () => { x: number; z: number };
  /** Clock speed for sandbox runs (the campaign always runs at 1×). */
  speed: { value: number };
  save: () => string | null;
  dev: boolean;
  /** Ask to end the day (the player's campaign). */
  endDay?: () => void;
  /** Stops the dev inspector's timer when the city closes. */
  signal?: AbortSignal;
  launchScenario?: (kind: "offensive" | "defensive", opts?: { unarmed?: boolean }) => void;
}

export function mountSimControls(host: SimControlsHost) {
  const { sim, session } = host;
  const chip = document.createElement("button");
  chip.id = "simclock";
  chip.type = "button";
  chip.setAttribute("aria-label", "Neighborhood time and people");
  document.querySelector(".hud")!.prepend(chip);

  const sandbox = session.mode === "sandbox";
  const sheet = document.createElement("section");
  sheet.className = "simsheet";
  sheet.hidden = true;
  sheet.innerHTML = `<header><div class="titles"><h2>The block right now</h2><small></small></div></header>
    <div class="row speeds"></div>
    <div class="row skips"></div>
    <div class="row scenarios"></div>
    <div class="row saves"></div>
    <p class="savenote"></p>
    <h3>People out</h3><div class="who"></div>`;
  sheet.querySelector("small")!.textContent = sandbox
    ? "Test campaign · never saved"
    : `Lab campaign · ${session.origin === "fresh" ? "new this session" : `loaded from ${session.origin === "autosave" ? "autosave" : "save slot"}`}`;
  const close = document.createElement("button");
  close.className = "close"; close.type = "button"; close.textContent = "✕"; close.setAttribute("aria-label", "Close");
  close.onclick = () => { sheet.hidden = true; };
  sheet.querySelector("header")!.append(close);
  const btn = (cls: string, text: string, onclick: () => void) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = cls; b.textContent = text; b.onclick = onclick;
    return b;
  };

  const speeds = sheet.querySelector<HTMLElement>(".speeds")!;
  if (sandbox) {
    for (const s of SPEEDS) {
      const b = btn("ghost", `${s}×`, () => { host.speed.value = s; paint(); });
      b.dataset.speed = String(s);
      speeds.append(b);
    }
  } else speeds.remove();

  const skips = sheet.querySelector<HTMLElement>(".skips")!;
  if (host.dev || sandbox) {
    for (const h of [1, 4]) {
      const b = btn("ghost", `Skip ${h} h (dev)`, () => { session.skip(h * 60); paint(); });
      b.dataset.skip = String(h * 60);
      skips.append(b);
    }
    skips.append(btn("ghost commotion", "Commotion here (dev)", () => {
      const p = host.where();
      sim.triggerDisturbance({ kind: "commotion", x: p.x, z: p.z, radius: 14, remainingSec: 25, label: "Commotion on the block" });
      sheet.hidden = true;
    }));
  } else skips.remove();

  const scenarios = sheet.querySelector<HTMLElement>(".scenarios")!;
  if (sandbox && host.launchScenario) {
    const offBtn = btn("ghost", "Scenario A: Offense", () => {
      host.launchScenario!("offensive");
      sheet.hidden = true;
    });
    offBtn.dataset.scenario = "offensive";
    const defBtn = btn("ghost", "Scenario B: Ambush", () => {
      host.launchScenario!("defensive");
      sheet.hidden = true;
    });
    defBtn.dataset.scenario = "defensive";
    const unarmedBtn = btn("ghost", "Scenario B: Unarmed", () => {
      host.launchScenario!("defensive", { unarmed: true });
      sheet.hidden = true;
    });
    unarmedBtn.dataset.scenario = "defensive-unarmed";
    scenarios.append(offBtn, defBtn, unarmedBtn);
  } else scenarios.remove();

  const note = sheet.querySelector<HTMLElement>(".savenote")!;
  const saves = sheet.querySelector<HTMLElement>(".saves")!;
  if (host.endDay) {
    const b = btn("pick", "End the day", () => {
      const err = session.dayEndError();
      if (err) { note.textContent = err; return; }
      sheet.hidden = true;
      host.endDay!();
    });
    b.dataset.endDay = "";
    saves.append(b);
  }
  if (!sandbox) {
    const b = btn("pick", "Save game", () => {
      const err = host.save();
      note.textContent = err ?? `Saved · Day ${session.state.day} ${formatSimClock(session.time.minuteOfDay)}`;
    });
    b.dataset.save = "manual";
    saves.append(b);
  } else if (!host.endDay) saves.remove();
  if (session.loadNote) note.textContent = `${session.loadNote} A new campaign started.`;

  uiRoot().append(sheet);
  chip.onclick = () => { sheet.hidden = !sheet.hidden; paint(); };

  const who = sheet.querySelector<HTMLElement>(".who")!;
  const label: Record<string, string> = {
    home_rest: "at home", shop_errand: "shopping", work_shift: "working", post_up: "posted up",
    visit_neighbor: "visiting", stroll: "out walking", social_chat: "talking", yield_wait: "stepping aside",
    react_disturbance: "reacting to a commotion", recover_route: "finding another way", player_talk: "talking with you",
    combat_engage: "in combat",
  };
  function paint() {
    for (const b of speeds.querySelectorAll<HTMLButtonElement>("button")) b.classList.toggle("on", Number(b.dataset.speed) === host.speed.value);
    if (sheet.hidden) return;
    who.replaceChildren(...sim.getNpcs().map((n) => {
      const p = document.createElement("p");
      p.className = "npcrow";
      p.dataset.npc = n.id;
      const where = n.atDestinationId ? `at ${n.goal.destinationLabel}` : `→ ${n.goal.destinationLabel}`;
      p.textContent = `${n.displayName} · ${label[n.goal.activity] ?? n.goal.activity} · ${where}`;
      return p;
    }));
  }
  let t = 0;
  function update(dt: number) {
    t += dt;
    if (t < 0.5) return;
    t = 0;
    const time = session.time;
    chip.textContent = `Day ${time.day} · ${formatSimClock(time.minuteOfDay)}${host.speed.value > 1 ? ` · ${host.speed.value}×` : ""}`;
    chip.dataset.day = String(time.day);
    paint();
  }
  update(1);

  if (host.dev) {
    void import("../sim/inspector").then(({ mountDevInspector }) => {
      const el = document.createElement("div");
      el.className = "sim-inspector-host";
      uiRoot().append(el);
      const h = mountDevInspector(el, sim, () => {});
      if (host.signal?.aborted) return;
      const timer = setInterval(() => h.update(), 500);
      host.signal?.addEventListener("abort", () => clearInterval(timer));
    });
  }
  return { update };
}
