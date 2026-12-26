// Only this small part of the mixer is needed during startup. The map, decoded clips and street
// scheduling all stay with the city module. A failed decode or a silent device never blocks play.
import type { DistrictId } from "../districts";
import { createScore } from "./score";
import { channels, type Levels } from "./settings";

export interface Outputs {
  ctx: AudioContext;
  music: GainNode;
  city: GainNode;
  chatter: GainNode;
}

function route(ctx: AudioContext, levels: Levels) {
  const master = ctx.createGain();
  master.gain.value = levels.muted ? 0 : 1;
  master.connect(ctx.destination);
  const bus = (gain: number) => {
    const node = ctx.createGain();
    node.gain.value = gain / 100;
    node.connect(master);
    return node;
  };
  return { ctx, master, music: bus(levels.music), city: bus(levels.city), chatter: bus(levels.chatter) };
}

export function createSound(levels: Levels, changed: () => void) {
  const life = new AbortController(), { signal } = life;
  let out: ReturnType<typeof route> | undefined;
  let score: ReturnType<typeof createScore> | undefined;
  let district: DistrictId = "reservoir", volume = 0.52;
  let cruising = false, feedback = false, away = false;

  const paused = () => document.hidden || feedback || away;
  const enabled = () => !paused() && !signal.aborted && !levels.muted && channels.some((k) => levels[k] > 0);
  function sync() {
    if (!out) return;
    const ctx = out.ctx;
    if (paused()) void ctx.suspend().catch(() => {});
    else if (enabled() && ctx.state !== "running") void ctx.resume().catch(() => {});
    score?.enable(enabled() && levels.music > 0 && !cruising);
  }
  /** Called synchronously from Enter / Continue, or the first gesture in a sandbox. */
  function unlock() {
    if (!enabled()) return;
    if (!out) {
      const Ctx = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      try { out = route(new Ctx(), levels); } catch { return; }
      try {
        score = createScore(out.ctx, out.music, changed);
        score.update(district, volume);
      } catch { /* No media source support. Street sounds can still play. */ }
    }
    sync();
  }
  const gesture = (e: Event) => { if (e.isTrusted) unlock(); };
  // Listen in capture, including the joystick which swallows pointer events. Mobile Safari
  // can require a touchend even after pointerdown, and another gesture after an interruption.
  for (const type of ["pointerdown", "pointerup", "touchend", "keydown", "click"]) {
    window.addEventListener(type, gesture, { signal, capture: true, passive: true });
  }
  document.addEventListener("visibilitychange", sync, { signal });
  window.addEventListener("pagehide", () => { away = true; sync(); }, { signal });
  window.addEventListener("pageshow", () => { away = false; sync(); }, { signal });
  window.addEventListener("hh:pause", () => { feedback = true; sync(); }, { signal });
  window.addEventListener("hh:resume", () => { feedback = false; sync(); }, { signal });

  return {
    unlock, signal,
    get outputs(): Outputs | undefined { return enabled() && out?.ctx.state === "running" ? out : undefined; },
    get cruising() { return cruising; },
    get title() { return cruising ? "Cruise night" : score?.title ?? ""; },
    get canSkip() { return !cruising && !!score?.canSkip; },
    next() { score?.next(); },
    adjust() {
      if (out) {
        const t = out.ctx.currentTime;
        out.master.gain.setTargetAtTime(levels.muted ? 0 : 1, t, 0.012);
        for (const key of channels) out[key].gain.setTargetAtTime(levels[key] / 100, t, 0.02);
      }
      if (!enabled()) sync();
      else unlock();
    },
    music(here: DistrictId, gain: number) {
      district = here;
      volume = gain;
      score?.update(here, gain);
    },
    cruise() {
      cruising = true;
      unlock();
      changed();
      return {
        out: enabled() ? out : undefined,
        release() {
          cruising = false;
          if (!signal.aborted) { sync(); changed(); }
        },
      };
    },
    dispose() {
      if (signal.aborted) return;
      life.abort();
      score?.dispose();
      score = undefined;
      if (out) void out.ctx.close().catch(() => {});
      out = undefined;
    },
  };
}

export type CitySound = ReturnType<typeof createSound>;
