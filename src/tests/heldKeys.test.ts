import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { heldKeys, type HeldKeys } from "../strip/heldKeys";

// The player walked in circles by themselves when a key's release never reached the page (owner, issues #329 and #341).
let win: EventTarget, doc: EventTarget, clock = 0, off: AbortController, keys: HeldKeys;
const fire = (type: string, init: Record<string, unknown> = {}) => { const e = new Event(type, { cancelable: true }); win.dispatchEvent(Object.assign(e, { ...init })); return e; };
const key = (type: string, k: string, more = {}) => fire(type, { key: k, code: /^[a-z]$/i.test(k) ? `Key${k.toUpperCase()}` : k, repeat: false, ctrlKey: false, metaKey: false, ...more });
beforeEach(() => {
  win = new EventTarget(); doc = new EventTarget(); clock = 0; off = new AbortController();
  vi.stubGlobal("addEventListener", win.addEventListener.bind(win));
  vi.stubGlobal("document", doc);
  keys = heldKeys(off.signal, () => clock);
});
afterEach(() => { off.abort(); vi.unstubAllGlobals(); });

describe("movement keys", () => {
  it("are down from press to release, whatever Shift and Caps Lock make of the letter", () => {
    key("keydown", "a"); expect(keys.has("a")).toBe(true);
    key("keyup", "A"); expect(keys.has("a")).toBe(false);
    key("keydown", "ArrowUp"); expect(keys.has("arrowup")).toBe(true);
  });
  it("let go when a menu, another window or the note sheet takes the keyboard", () => {
    for (const taken of ["contextmenu", "blur", "hh:pause"]) { key("keydown", "d"); fire(taken); expect(keys.has("d"), taken).toBe(false); }
    key("keydown", "d"); doc.dispatchEvent(new Event("visibilitychange")); expect(keys.has("d")).toBe(false);
  });
  it("keep going through a right click that opens no menu", () => {
    const refused = new Event("contextmenu", { cancelable: true });
    refused.preventDefault();
    key("keydown", "w"); win.dispatchEvent(refused); expect(keys.has("w")).toBe(true);
  });
  it("let go of a key that was repeating and went quiet, and pick it up again if it speaks", () => {
    key("keydown", "a"); clock = 500; key("keydown", "a", { repeat: true }); clock = 1200; expect(keys.has("a")).toBe(true);
    clock = 1500; expect(keys.has("a")).toBe(false);
    key("keydown", "a", { repeat: true }); expect(keys.has("a")).toBe(true);
  });
  it("hold the first key while a second one is pressed and let go, when the first stops repeating", () => {
    key("keydown", "w"); key("keydown", "w", { repeat: true }); key("keydown", "d"); key("keydown", "d", { repeat: true }); key("keyup", "d");
    clock = 60_000; expect(keys.has("w")).toBe(true);
  });
  it("ignore writing and browser shortcuts", () => {
    key("keydown", "s", { ctrlKey: true }); expect(keys.has("s")).toBe(false);
  });
});
