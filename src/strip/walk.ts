// Walk mode: the protagonist on the five streets, driven by the touch stick (or WASD),
// colliding with the map, followed by the camera. Walking up to a door offers the place (the same
// engine-backed card as the developer selector, after the engine's normal arrival there). Walking
// up to a person, standing or mid-walk, offers whatever gameplay says you can do with them
// (Greet, Talk, Talk business, Continue conversation) through the street-conversation API.
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { PLAYER_START } from "./cityMap";
import { anchorById, isInteractive, type CityAnchor } from "./anchors";
import { PlayerController } from "./player/controller";
import { MAP_SOLIDS, type Circle } from "./player/collision";
import { Avatar, PROTAGONIST_MALE_HEADS, protagonistMale, type AvatarSpec, type ProtagonistHead } from "./player/avatar";
import { WARDROBE_CATALOG, wardrobeOf } from "../systems/Wardrobe";
import { FollowCamera } from "./player/followCamera";
import type { startPreview } from "./preview";
import type { startLiving } from "./living";
import { PersonPanel } from "./personPanel";
import { homePromptText } from "./placePanel";
import { startCombatHost } from "./combat";

type PreviewApi = ReturnType<typeof startPreview>["api"];

export interface WalkHost {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  canvas: HTMLCanvasElement;
  loader: GLTFLoader;
  url: (p: string) => string;
  preview: PreviewApi;
  living: ReturnType<typeof startLiving>;
  avatar?: AvatarSpec;
  /** Where the player stands when the city opens (defaults to the map's player start). */
  start?: { x: number; z: number; heading: number };
}

export function startWalk(host: WalkHost) {
  const { scene, camera, canvas, preview, living } = host;
  // NPCs are solid where the simulation has them this frame, so you walk around people.
  const npcBodies: Circle[] = [];
  const solids = { ...MAP_SOLIDS, circles: npcBodies };
  // NPC arrival comes from the live simulation (below), not static spots.
  const start = host.start ?? { x: PLAYER_START.x, z: PLAYER_START.z, heading: PLAYER_START.rotY };
  const player = new PlayerController({
    x: start.x, z: start.z, heading: start.heading, solids,
    arrivalKinds: ["place", "home", "storefront"],
  });
  // The male protagonist, dressed in whatever gameplay's wardrobe has equipped (re-read after every
  // committed change). Which head is the player's choice; until character creation exists (a
  // game/save decision), ?face=face-02 … face-05 previews another head. Nothing is saved.
  const face = new URLSearchParams(location.search).get("face") ?? "";
  const head = (PROTAGONIST_MALE_HEADS as readonly string[]).includes(face) ? (face as ProtagonistHead) : undefined;
  const avatar = new Avatar(host.avatar ?? protagonistMale(head, WARDROBE_CATALOG), host.loader, host.url);
  let worn = "";
  const dress = () => {
    const outfit = wardrobeOf(preview.session.state).equipped;
    const key = JSON.stringify(outfit);
    if (key !== worn) { worn = key; void avatar.dress(outfit); }
  };
  dress();
  preview.session.onChange(dress);
  scene.add(avatar.root);
  const cam = new FollowCamera(camera, canvas, start.heading);
  const focus = new THREE.Vector3();
  preview.setFocus(() => focus.set(player.x, 0, player.z));

  // ------------------------------------------------------------ input: touch stick + keys
  const pad = document.querySelector<HTMLElement>("#pad")!;
  const knob = pad.querySelector<HTMLElement>(".knob")!;
  const stick = { x: 0, y: 0 };
  let padId: number | null = null;
  function padMove(e: PointerEvent) {
    const r = pad.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const max = r.width / 2;
    const len = Math.min(max, Math.hypot(dx, dy));
    const a = Math.atan2(dy, dx);
    knob.style.transform = `translate(${Math.cos(a) * len}px, ${Math.sin(a) * len}px)`;
    // Screen up is forward.
    stick.x = (Math.cos(a) * len) / max;
    stick.y = -(Math.sin(a) * len) / max;
    pad.classList.toggle("run", len / max >= player.runAt);
  }
  pad.addEventListener("pointerdown", (e) => { padId = e.pointerId; pad.setPointerCapture(e.pointerId); padMove(e); e.stopPropagation(); e.preventDefault(); });
  pad.addEventListener("pointermove", (e) => { if (e.pointerId === padId) padMove(e); });
  const padEnd = (e: PointerEvent) => {
    if (e.pointerId !== padId) return;
    padId = null; stick.x = stick.y = 0; knob.style.transform = ""; pad.classList.remove("run");
  };
  pad.addEventListener("pointerup", padEnd);
  pad.addEventListener("pointercancel", padEnd);
  const keys = new Set<string>();
  addEventListener("keydown", (e) => keys.add(e.key.toLowerCase()));
  addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
  addEventListener("blur", () => keys.clear());

  // ------------------------------------------------------------ the "use it" prompt
  const prompt = document.createElement("button");
  prompt.id = "prompt";
  prompt.type = "button";
  prompt.hidden = true;
  document.body.append(prompt);
  // A second prompt for the door when someone is also within talking range (Mr. Lewis by his own
  // door, a crowd on the stoop): you can always go in, as well as talk.
  const doorPrompt = document.createElement("button");
  doorPrompt.id = "prompt-door";
  doorPrompt.type = "button";
  doorPrompt.hidden = true;
  document.body.append(doorPrompt);
  let offered: CityAnchor | null = null;
  let offerKey = "";
  let offeredPerson: string | null = null;
  const nameOf = (a: CityAnchor) => a.label.split(" · ").pop()!;
  /** How close counts as "talking distance" (a bit more than the offer radius, so a card stays open). */
  const TALK_RADIUS = 1.9, KEEP_RADIUS = 3.2;

  let combatRef: ReturnType<typeof startCombatHost> | null = null;
  // Conversations. Physical range is ours; who is there comes from the simulation; what you can
  // do with them comes from gameplay, asked with a fresh observation every time.
  const people = new PersonPanel({
    session: preview.session,
    sim: living.sim,
    player: () => ({ x: player.x, z: player.z }),
    observe: (id) => {
      const near = living.peopleNear(player.x, player.z, KEEP_RADIUS);
      const who = near.find((p) => p.characterId === id);
      if (!who) return null;
      return preview.session.observe(near.map((p) => p.characterId), who.destinationId, id);
    },
    onClose: () => { offerKey = ""; },
    combat: {
      buildFrame: () => combatRef!.buildFrame(),
      offensiveErrorFor: (id) => combatRef!.offensiveErrorFor(id),
      startOffensive: (id) => combatRef!.startOffensiveEncounter(id),
    },
  });
  preview.onPanelOpen(() => people.hide());

  const combat = (combatRef = startCombatHost({
    scene,
    camera,
    session: preview.session,
    living,
    player,
    avatar,
    onClosePanels: () => {
      people.hide();
      if (preview.panel.open) preview.panel.hide();
    },
  }));

  /** The prompt gameplay prefers for someone right next to you, refreshed a few times a second. */
  let personCache: { id: string; at: number; text: string; disabled: boolean; engage?: boolean } | null = null;
  function personOffer(p: ReturnType<typeof living.peopleNear>[number], engageOnly = false) {
    const now = performance.now();
    if (personCache && personCache.id === p.characterId && now - personCache.at < 400 && Boolean(personCache.engage) === engageOnly) return personCache;
    if (engageOnly) {
      const err = combat.offensiveErrorFor(p.characterId);
      const name = preview.session.state.characters[p.characterId]?.name ?? p.displayName;
      personCache = err === null
        ? { id: p.characterId, at: now, text: `Engage · ${name} (1 AP)`, disabled: false, engage: true }
        : { id: p.characterId, at: now, text: "", disabled: true, engage: true };
      return personCache;
    }
    const view = preview.session.talk(preview.session.observe(living.peopleNear(player.x, player.z, KEEP_RADIUS).map((x) => x.characterId), p.destinationId, p.characterId), p.characterId);
    const pref = view.prompts.find((x) => x.kind === view.preferredPrompt);
    const name = view.target?.name ?? p.displayName;
    if (!pref && combat.offensiveErrorFor(p.characterId) === null) {
      personCache = { id: p.characterId, at: now, text: `Engage · ${name} (1 AP)`, disabled: false, engage: true };
      return personCache;
    }
    personCache = pref
      ? { id: p.characterId, at: now, text: `${pref.label} · ${name}`, disabled: false }
      : { id: p.characterId, at: now, text: `${name} · ${view.error ?? "busy"}`, disabled: true };
    return personCache;
  }

  /**
   * A house's door prompt from gameplay's property view (your home, for sale or rent, a bando you
   * may enter), otherwise "look". Re-asked only when the game state changes.
   */
  let homeCache: { key: string; text: string } | null = null;
  function homeDoorText(pick: CityAnchor) {
    const key = `${pick.id}|${preview.session.revision}`;
    if (homeCache?.key === key) return homeCache.text;
    const text = homePromptText(preview.session.query(pick).property, nameOf(pick));
    homeCache = { key, text };
    return text;
  }

  let engagePerson: string | null = null;
  function offer() {
    // Mid-fight or incapacitated: hide ordinary prompts and close panels.
    if (combat.active || combat.isPlayerMovementBlocked()) {
      if (offerKey !== "combat") {
        offerKey = "combat";
        offered = null;
        offeredPerson = null;
        engagePerson = null;
        prompt.hidden = true;
        doorPrompt.hidden = true;
      }
      return;
    }
    // A person (someone the simulation has right next to you, standing or walking past) and/or a
    // door. With both, the person takes the main prompt and the door gets its own button.
    const person = people.open ? null : living.peopleNear(player.x, player.z, TALK_RADIUS)[0];
    // Also check within 12 m for an eligible hostile target to offer direct offensive engagement.
    const hostileNear = !person && !people.open
      ? living.peopleNear(player.x, player.z, 12).find((p) => {
          const st = preview.session.state;
          return st.danger.conflicts.some(
            (c) => c.lethal && c.state !== "settled" && c.participants.includes(st.playerId) && c.participants.includes(p.characterId),
          );
        }) ?? null
      : null;
    const near = player.nearby;
    const pick = people.open ? null : near.find(isInteractive) ?? near.find((a) => a.kind === "storefront") ?? null;
    // Places you go into; storefronts you look at; a house says what gameplay says it is to you.
    const doorText = pick ? (pick.kind === "storefront" ? `${pick.label} · look` : pick.kind === "home" ? homeDoorText(pick) : `Go in · ${nameOf(pick)}`) : "";
    let text = doorText;
    let disabled = false;
    let isEngage = false;
    if (person) {
      const o = personOffer(person, false);
      text = o.text;
      disabled = o.disabled;
      isEngage = Boolean(o.engage);
    } else if (hostileNear) {
      const o = personOffer(hostileNear, true);
      if (o.text) {
        text = o.text;
        disabled = o.disabled;
        isEngage = true;
      }
    }
    const targetPerson = person ?? (isEngage ? hostileNear : null);
    const key = `${pick?.id ?? ""}|${targetPerson?.characterId ?? ""}|${text}|${disabled}|${isEngage}`;
    if (key === offerKey) return;
    offerKey = key;
    offered = pick;
    offeredPerson = isEngage ? null : (person?.characterId ?? null);
    engagePerson = isEngage ? (targetPerson?.characterId ?? null) : null;
    prompt.hidden = !text;
    prompt.disabled = disabled;
    prompt.textContent = text;
    prompt.classList.toggle("engage", isEngage);
    if (pick && !targetPerson) prompt.dataset.anchor = pick.id; else delete prompt.dataset.anchor;
    if (offeredPerson) prompt.dataset.person = offeredPerson; else delete prompt.dataset.person;
    if (engagePerson) prompt.dataset.engage = engagePerson; else delete prompt.dataset.engage;
    doorPrompt.hidden = !(targetPerson && pick);
    doorPrompt.textContent = doorText;
    if (targetPerson && pick) doorPrompt.dataset.anchor = pick.id; else delete doorPrompt.dataset.anchor;
  }
  doorPrompt.onclick = () => { if (offered && !combat.active) preview.use(offered); };
  prompt.onclick = () => {
    if (combat.active) return;
    if (engagePerson) {
      combat.startOffensiveEncounter(engagePerson);
      offerKey = "";
      prompt.hidden = true;
      return;
    }
    if (offeredPerson) {
      const id = offeredPerson;
      const who = living.peopleNear(player.x, player.z, KEEP_RADIUS).find((p) => p.characterId === id);
      // Standing at a place together: the engine's normal arrival there first, so that place's
      // services and scenes with this person can come back too.
      const place = who?.destinationId ? anchorById(who.destinationId) : undefined;
      if (place && isInteractive(place) && within(place, 6) && !combat.active) preview.session.arrive(place);
      preview.panel.open && preview.panel.hide();
      people.show(id);
      offerKey = "";
      prompt.hidden = true;
      return;
    }
    if (offered) preview.use(offered);
  };
  const within = (a: CityAnchor, r: number) => Math.hypot(a.x - player.x, a.z - player.z) <= r;
  // Walking away from a place closes its card.
  player.onLeave((a) => {
    const open = preview.panel.current;
    if (!open) return;
    const stillNear = player.nearby.some((n) => n.id === open.id || (n.kind === "npc" && n.locationId === open.id));
    if (!stillNear && (a.id === open.id || a.locationId === open.id)) preview.panel.hide();
  });

  document.body.classList.add("walking");

  function update(dt: number) {
    const blocked = combat.isPlayerMovementBlocked();
    const kx = blocked ? 0 : (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0);
    const ky = blocked ? 0 : (keys.has("w") || keys.has("arrowup") ? 1 : 0) - (keys.has("s") || keys.has("arrowdown") ? 1 : 0);
    const kLen = Math.hypot(kx, ky) || 1;
    const x = blocked ? 0 : (kx ? (kx / kLen) * 0.7 : stick.x);
    const y = blocked ? 0 : (ky ? (ky / kLen) * 0.7 : stick.y);
    npcBodies.length = 0;
    for (const n of living.sim.getNpcs()) {
      if (Math.abs(n.x - player.x) < 4 && Math.abs(n.z - player.z) < 4) npcBodies.push({ x: n.x, z: n.z, r: 0.3 });
    }
    player.update(dt, { x, y, cameraYaw: cam.groundYaw, run: !blocked && keys.has("shift") });
    avatar.update(dt, player);
    cam.update(dt, player);
    // Walking away (or them being taken off the street, or combat starting) ends the conversation.
    if (people.open && (combat.active || !living.peopleNear(player.x, player.z, KEEP_RADIUS).some((p) => p.characterId === people.current))) people.hide();
    offer();
  }

  return {
    update,
    /** Run combat aim, AI, separation and HUD after movement, clock and living.update. */
    updateCombat: (dt: number) => combat.update(dt),
    combat,
    /** Live player position for things that follow it (the sun's shadow box). */
    focus: () => focus.set(player.x, 0, player.z),
    api: {
      /** Read-only player state: position, heading, speed, motion, nearby anchors. */
      player: () => player.view(),
      avatarState: () => avatar.state,
      avatarLoaded: () => avatar.loaded,
      avatarOutfit: () => avatar.outfit,
      offered: () => offered?.id ?? null,
      offeredPerson: () => offeredPerson,
      people,
      combat,
      camera: () => ({ yaw: cam.yaw, distance: cam.distance, shown: cam.shown, x: camera.position.x, y: camera.position.y, z: camera.position.z }),
      onArrive: (fn: (a: CityAnchor) => void) => player.onArrive(fn),
      onLeave: (fn: (a: CityAnchor) => void) => player.onLeave(fn),
    },
  };
}
