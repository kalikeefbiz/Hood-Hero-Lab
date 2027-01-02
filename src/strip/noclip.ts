// Noclip: lift the player over the rooftops and go anywhere, through anything, then drop them on the ground where
// they stop. A playtest tool for the real game (unlike ?fly, which is a camera in a test game): the save, the
// missions and the campaign clock all wait while it is on (city.ts), and landing counts as having walked there.
// The flying itself is walk.ts (`ghost`); this is the switch, by key (F) and by touch.
import { uiRoot } from "./uiRoot";

/** How high it holds you to begin with, and the limits (metres over the street). The fog starts to close below you past the top one. */
export const HOVER = 14, LOWEST = 1, HIGHEST = 80;
/** Metres a second. The player runs at 4.4. */
export const CRUISE = 35, SPRINT = 120, CLIMB = 25;
/** A stick's length (0..1) as a speed: gentle near the middle, for stopping over a spot. */
export const stickSpeed = (length: number) => (length < 0.12 ? 0 : 70 * Math.min(1, length) ** 2);

/** The nearest spot to a point where somebody can stand, ringing outwards; null if there is none within reach. */
export function nearestStand(x: number, z: number, blocked: (x: number, z: number) => boolean, reach = 60): { x: number; z: number } | null {
  for (let d = 0; d <= reach; d += 0.5) {
    const n = d ? Math.max(8, Math.ceil(d * 4)) : 1;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, at = { x: x + Math.sin(a) * d, z: z + Math.cos(a) * d };
      if (!blocked(at.x, at.z)) return at;
    }
  }
  return null;
}

export interface NoclipHost {
  signal: AbortSignal;
  /** Why it can't be used right now, in words for the player, or null. */
  refusal(): string | null;
  toast(text: string): void;
  /** Take off or come down. */
  ghost(on: boolean): void;
  /** Up (1), down (-1) or neither, from the two touch buttons. */
  climb(way: number): void;
  onChange(on: boolean): void;
}

export function mountNoclip(host: NoclipHost) {
  let on = false;
  const button = document.createElement("button");
  button.id = "noclip";
  button.type = "button";
  button.setAttribute("aria-pressed", "false");
  button.textContent = "Noclip";
  const climb = document.createElement("div");
  climb.id = "climb";
  climb.hidden = true;
  const tip = document.createElement("div");
  tip.id = "noclip-tip";
  tip.hidden = true;
  tip.innerHTML = `<span class="by-key">Noclip: WASD to move, Shift faster, E up, Q down, F to land</span><span class="by-touch">Noclip: stick to move, drag to look, Land to drop</span>`;
  for (const [text, way] of [["Down", -1], ["Up", 1]] as const) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); b.setPointerCapture(e.pointerId); host.climb(way); });
    for (const end of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(end, () => host.climb(0));
    climb.append(b);
  }
  uiRoot().append(button, climb, tip);

  function set(next: boolean) {
    if (next === on) return;
    const no = next ? host.refusal() : null;
    if (no) { host.toast(no); return; }
    on = next;
    host.climb(0);
    host.ghost(on);
    button.textContent = on ? "Land" : "Noclip";
    button.setAttribute("aria-pressed", String(on));
    climb.hidden = tip.hidden = !on;
    document.body.classList.toggle("noclip", on);
    host.onChange(on);
  }
  button.addEventListener("click", () => { set(!on); button.blur(); });
  addEventListener("keydown", (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== "f") return;
    if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]")) return;
    set(!on);
  }, { signal: host.signal });

  return {
    get on() { return on; },
    set,
    /** Something that needs the player on the ground has begun (a fight, an arrest, a scene): come down for it. */
    update() { if (on && host.refusal()) set(false); },
    dispose() { set(false); button.remove(); climb.remove(); tip.remove(); },
  };
}
