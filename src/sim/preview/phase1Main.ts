/**
 * Independently testable Phase 1 developer preview (mobile-first 390px viewport).
 * Exercises the consolidated campaign clock (World Clock V3), canonical Reservoir population
 * hydration from `queryGangWorld`, status suspension/recovery, mid-walk conversation interrupts,
 * structured world events, and SaveSystem snapshot round-tripping — without touching `src/strip/**`.
 */
import { queryStreetConversation } from "../../city/StreetInteractions";
import { newGame } from "../../core/Simulation";
import { advanceActiveTime, advanceDay, advanceWorldTime, worldTime } from "../../core/TimeSystem";
import { deserialize, serialize } from "../../persistence/SaveSystem";
import { withSimulationSnapshot } from "../../persistence/SimulationSnapshot";
import { AvatarAdapter } from "../../render/AvatarAdapter";
import { RESERVOIR_NAV_MAP } from "../../strip/navMap";
import { queryGangWorld } from "../../systems/gang";
import { arrest } from "../../systems/Incarceration";
import { extractSimSnapshot, formatSimClock, LivingBlockSim, reconcileSimFromCampaign } from "../index";

let state = newGame("Phase1Preview", "reservoir", 20261128);
let sim = new LivingBlockSim({
  gangWorld: queryGangWorld(state),
  setMemberIds: state.crew.members,
  seed: 20261128,
});
const adapter = new AvatarAdapter();
const playerPos = { x: 2.0, z: 2.2 };
let talkingNpcId: string | null = null;
let eventSeq = 1;

const canvas = document.querySelector<HTMLCanvasElement>("#map")!;
const ctx = canvas.getContext("2d")!;
const clockEl = document.querySelector<HTMLElement>("#clock")!;
const statusEl = document.querySelector<HTMLElement>("#status")!;
const rosterEl = document.querySelector<HTMLElement>("#roster")!;

function setStatus(msg: string) {
  statusEl.textContent = msg;
}

function renderRoster() {
  const poses = adapter.sync(sim, 0);
  const poseById = new Map(poses.map((p) => [p.id, p]));
  const rows = sim.getStatusRecords().map((rec) => {
    const pose = poseById.get(rec.id);
    const ctrl = pose?.controllerKind === "hero" ? "Hero" : "Ord";
    const badge = !rec.canRunPublicRoutine
      ? `<span class="badge off">${rec.worldStatus}</span>`
      : pose?.isTemporaryVisual
        ? `<span class="badge temp">${ctrl} · temp</span>`
        : `<span class="badge">${ctrl} · GLB</span>`;
    const act = pose
      ? `${pose.agendaKind ?? pose.activity} (${pose.demeanorCue ?? pose.locomotion})`
      : "off-street";
    return `<div class="roster-row"><span><strong>${rec.displayName}</strong> <small>${rec.id}</small></span><span>${act} ${badge}</span></div>`;
  });
  rosterEl.innerHTML = rows.join("");
}

document.querySelector("#btn-jump")!.addEventListener("click", () => {
  state = advanceWorldTime(state, 120);
  sim.syncCampaignState(queryGangWorld(state), { setMemberIds: state.crew.members });
  setStatus(`Time jumped +2h -> D${worldTime(state).day} ${formatSimClock(worldTime(state).minuteOfDay)}`);
  renderRoster();
});

document.querySelector("#btn-dawn")!.addEventListener("click", () => {
  state = advanceDay(state);
  sim.syncCampaignState(queryGangWorld(state), { setMemberIds: state.crew.members });
  setStatus(`Dawn transition -> Day ${state.day} (single daily engine settlement)`);
  renderRoster();
});

document.querySelector("#btn-talk")!.addEventListener("click", () => {
  if (talkingNpcId) {
    sim.endPlayerConversation(talkingNpcId, {
      npcId: talkingNpcId,
      ended: true,
      summary: "Ended preview conversation",
    });
    setStatus(`Resumed ${talkingNpcId}'s interrupted routine.`);
    talkingNpcId = null;
    renderRoster();
    return;
  }
  const nearby = sim.peopleNear(playerPos.x, playerPos.z, 40).sort(
    (a, b) => Math.hypot(a.x - playerPos.x, a.z - playerPos.z) - Math.hypot(b.x - playerPos.x, b.z - playerPos.z),
  );
  const target = nearby[0];
  if (!target) {
    setStatus("No public-eligible NPC nearby.");
    return;
  }
  sim.beginPlayerConversation(target.characterId, { x: target.x + 1, z: target.z });
  talkingNpcId = target.characterId;
  const view = queryStreetConversation(
    state,
    {
      time: worldTime(state),
      zone: "reservoir",
      playerPresent: true,
      nearbyCharacterIds: [target.characterId],
    },
    target.characterId,
  );
  setStatus(`Paused ${target.displayName} (street query present=${view.present}, actions=${view.actions.length}).`);
  renderRoster();
});

document.querySelector("#btn-arrest")!.addEventListener("click", () => {
  const bam = state.characters.bam;
  if (!bam) return;
  if (bam.status === "arrested") {
    bam.status = "active";
    bam.availableDay = state.day;
    setStatus("Released Bam -> re-admitted to public simulation.");
  } else {
    arrest(state, "bam", "Preview arrest check", 2);
    setStatus("Arrested Bam -> suspended from public presence, identity preserved.");
  }
  sim.syncCampaignState(queryGangWorld(state), { setMemberIds: state.crew.members });
  renderRoster();
});

document.querySelector("#btn-event")!.addEventListener("click", () => {
  const id = `preview-wev-${eventSeq++}`;
  state.events.push({
    id,
    day: state.day,
    category: "risk",
    title: "Commotion outside Lil Jay's",
    text: "Preview located disturbance at reservoir.lil-jays.",
    actors: ["quanny"],
    observedBy: ["quanny"],
    world: { kind: "disturbance", zone: "reservoir", locationId: "reservoir.lil-jays" },
  });
  sim.syncCampaignState(queryGangWorld(state), { setMemberIds: state.crew.members });
  setStatus(`Consumed located world event ${id} (reactions=${sim.getWorldEventReactions().length}).`);
});

document.querySelector("#btn-save")!.addEventListener("click", () => {
  const saved = withSimulationSnapshot(state, extractSimSnapshot(sim));
  const reloaded = deserialize(serialize(saved));
  const restored = reconcileSimFromCampaign(reloaded, { seed: 20261128 });
  state = reloaded;
  sim = restored.sim;
  setStatus(
    `Save/reload complete: restoredFromSnapshot=${restored.restoredFromSnapshot}` +
      (restored.droppedReason ? ` (fallback: ${restored.droppedReason})` : ""),
  );
  renderRoster();
});

function draw(alpha: number) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || 390;
  const h = canvas.clientHeight || 300;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = "#0a0c10";
  ctx.fillRect(0, 0, w, h);

  const b = RESERVOIR_NAV_MAP.bounds;
  const pad = 16;
  const sx = (w - pad * 2) / (b.x1 - b.x0);
  const sz = (h - pad * 2) / (b.z1 - b.z0);
  const scale = Math.min(sx, sz);
  const toX = (x: number) => pad + (x - b.x0) * scale;
  const toY = (z: number) => pad + (z - b.z0) * scale;

  // Draw walls
  ctx.fillStyle = "#1c2230";
  for (const r of RESERVOIR_NAV_MAP.obstacles) {
    ctx.fillRect(toX(r.x0), toY(r.z0), (r.x1 - r.x0) * scale, (r.z1 - r.z0) * scale);
  }

  // Draw nav edges
  const nodeById = new Map(RESERVOIR_NAV_MAP.nodes.map((n) => [n.id, n]));
  ctx.strokeStyle = "#2b354a";
  ctx.lineWidth = 1;
  for (const e of RESERVOIR_NAV_MAP.edges) {
    const a = nodeById.get(e.from);
    const c = nodeById.get(e.to);
    if (!a || !c) continue;
    ctx.beginPath();
    ctx.moveTo(toX(a.x), toY(a.z));
    ctx.lineTo(toX(c.x), toY(c.z));
    ctx.stroke();
  }

  // Draw NPCs
  const poses = adapter.sync(sim, alpha);
  for (const p of poses) {
    ctx.fillStyle = p.isTemporaryVisual ? "#a78bfa" : "#f5c34b";
    ctx.beginPath();
    ctx.arc(toX(p.x), toY(p.z), p.isTemporaryVisual ? 3.5 : 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

let lastMs = performance.now();
let uiAcc = 0;
function loop(now: number) {
  const dt = Math.min(0.05, (now - lastMs) / 1000);
  lastMs = now;

  // Advance authoritative World Clock V3 using foreground elapsed time.
  state = advanceActiveTime(state, dt * 1000);
  const t = worldTime(state);
  const alpha = sim.updateWithClock(dt, t);
  draw(alpha);

  uiAcc += dt;
  if (uiAcc >= 0.5) {
    uiAcc = 0;
    clockEl.textContent = `D${t.day} ${formatSimClock(t.minuteOfDay)} ${t.isDaytime ? "DAY" : "NIGHT"}`;
    renderRoster();
  }
  requestAnimationFrame(loop);
}

setStatus(`Hydrated ${sim.getNpcs().length} canonical Reservoir NPCs on authoritative World Clock V3.`);
renderRoster();
requestAnimationFrame(loop);
