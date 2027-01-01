// Which movement keys are down. The browser only says when a key goes down and when it comes up, and the "up" goes missing
// whenever something else has the keyboard at that moment: a right-click menu, a recorder's overlay, another window. The
// player then walks on by themselves, and since the camera swings in behind them, a stuck A or D is a walk in circles.
/** Milliseconds: a key that was repeating and has said nothing for this long has been let go. */
const SILENT = 900;
/** The key's place on the keyboard, so Shift, Alt, Caps Lock or the layout can't give one key two names. */
const nameOf = (e: KeyboardEvent) => (/^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : e.key).toLowerCase();
const typing = (e: Event) => Boolean((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]"));

export interface HeldKeys { has(key: string): boolean; clear(): void }

export function heldKeys(signal?: AbortSignal, now = () => performance.now()): HeldKeys {
  const down = new Set<string>();
  /** The newest key down, the only one the system repeats, and when it last did. */
  let newest = "", repeated: number | null = null;
  const clear = () => { down.clear(); newest = ""; repeated = null; };
  // Capture: a panel that keeps its keys to itself must not keep a release from getting here.
  const opts = { signal, capture: true };
  addEventListener("keydown", (e) => {
    const k = nameOf(e);
    // Writing something, or a browser shortcut: not walking.
    if (typing(e) || e.ctrlKey || e.metaKey) return;
    if (k !== newest) { newest = k; repeated = null; }
    if (e.repeat) repeated = now();
    down.add(k);
  }, opts);
  addEventListener("keyup", (e) => {
    const k = nameOf(e);
    down.delete(k);
    // The system doesn't go back to repeating a key that was already down, so silence says nothing about that one.
    if (k === newest) { newest = ""; repeated = null; }
  }, opts);
  for (const type of ["blur", "hh:pause"]) addEventListener(type, clear, opts);
  // Only when a menu really opens (the city itself has none, see walk.ts).
  addEventListener("contextmenu", (e) => { if (!e.defaultPrevented) clear(); }, { signal });
  document.addEventListener("visibilitychange", clear, opts);
  return {
    has(key) {
      if (key === newest && repeated !== null && now() - repeated > SILENT) { down.delete(key); newest = ""; repeated = null; }
      return down.has(key);
    },
    clear,
  };
}
