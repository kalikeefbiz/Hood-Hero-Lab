// The bag: everything the player carries, as a grid they arrange themselves, and the five quick slots that stay on
// screen while they walk. On a keyboard the quick slots are 1 to 5; on a phone they are a row of buttons above the
// right thumb. It shows and moves things. What using, splitting, throwing away or handing over does is the engine's
// (systems/Inventory.ts, InventoryUse.ts, InventoryExchanges.ts).
import { ITEMS, type ItemId } from "../content/economy";
import { ITEM_DEFINITIONS, QUICK_SLOTS } from "../content/inventory";
import { MERCHANDISE } from "../content/street";
import { capacityOf, cellsOf, inventoryOf, type ItemStack } from "../systems/Inventory";
import { giveItemError } from "../systems/InventoryExchanges";
import { isDrawn, useLabel, type UseResult, type Used } from "../systems/InventoryUse";
import { COMBAT_AMMO, EQUIPMENT, type EquipmentId } from "../systems/Equipment";
import { playerText } from "../presentation/PlayerInformation";
import { ITEM_ICONS } from "../ui/exchanges";
import type { PreviewSession } from "./previewSession";
import { el } from "./placePanel";
import { uiRoot } from "./uiRoot";

export interface BagHost {
  session: PreviewSession;
  signal: AbortSignal;
  onOpen?: () => void;
  /** Something has the player or the screen: the bag stays shut and the quick slots do nothing. */
  busy: () => boolean;
  /** Mid-fistfight, a gun comes out the way the fight's own button does it. True when it handled the press. */
  pullInFight: () => boolean;
  /** Show the player eating, smoking or drinking. */
  onUsed: (did: Used) => void;
  toast: (text: string) => void;
}

const nameOf = (x: ItemStack) => ITEM_DEFINITIONS[x.itemId].name;
const DRAG_FROM = 7;

export function mountBag(host: BagHost) {
  const { session, signal } = host;
  const quick = el("div", "quick-row");
  quick.setAttribute("role", "group");
  quick.setAttribute("aria-label", "Quick slots");
  const slots = Array.from({ length: QUICK_SLOTS }, (_, i) => {
    const b = el("button", "qslot");
    b.type = "button";
    b.dataset.quick = String(i + 1);
    b.onclick = () => useCell(i);
    quick.append(b);
    return b;
  });
  const open = el("button");
  open.id = "gear";
  open.type = "button";
  open.setAttribute("aria-label", "Your bag");
  open.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 10a6 6 0 0 1 12 0v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z"/><path d="M9.5 4.6V3.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.1M9 14h6v4H9zM9 10h6"/></svg><kbd>I</kbd>`;
  open.onclick = () => (sheet.hidden ? show() : hide());
  quick.append(open);

  const sheet = el("section", "place gear bag");
  sheet.hidden = true;
  sheet.setAttribute("aria-label", "Your bag");
  uiRoot().append(quick, sheet);

  let picked: string | null = null, amount = 1, sure = false, peopleOpen = false;
  let note: { text: string; bad: boolean } | null = null;
  let drag: { id: string; ghost: HTMLElement | null; x: number; y: number; pointer: number; stale: boolean } | null = null;
  let tapped = { id: "", at: 0 };

  const me = () => session.state.playerId;
  const cells = () => cellsOf(inventoryOf(session.state));

  function picture(x: ItemStack) {
    const img = el("img");
    img.src = ITEM_ICONS[x.itemId] ?? "";
    img.alt = "";
    img.draggable = false;
    return img;
  }
  /** The corner of a tile: rounds in a gun, otherwise how many. */
  const count = (x: ItemStack) =>
    x.kind === "equipment" ? `${x.loaded ?? 0}/${EQUIPMENT[x.itemId as EquipmentId].capacity}` : x.quantity > 1 ? `×${x.quantity}` : "";

  // ------------------------------------------------------------ using things
  function told(r: UseResult) {
    if (r.ok) host.onUsed(r.did);
    const text = r.ok ? r.text : playerText(session.state, r.reason);
    if (sheet.hidden) { if (!r.ok || r.did === "load") host.toast(text); } // the exchange feed shows what was eaten
    else note = { text, bad: !r.ok };
    render();
  }
  function use(x: ItemStack) {
    if (x.kind === "equipment" && host.pullInFight()) return;
    told(session.useSlot(x.id));
  }
  function useCell(i: number) {
    if (host.busy()) return;
    const x = cells()[i];
    if (!x) return;
    slots[i].classList.remove("pressed");
    void slots[i].offsetWidth; // start the press again when it is tapped twice
    slots[i].classList.add("pressed");
    use(x);
  }

  // ------------------------------------------------------------ open and shut
  function hide() {
    if (sheet.hidden) return;
    endDrag();
    sheet.hidden = true;
    document.body.classList.remove("place-open");
  }
  function show() {
    if (host.busy() || session.inCombat()) return;
    host.onOpen?.();
    note = null; sure = false; amount = 1;
    const all = cells().filter((x) => x !== null);
    // The gun in your hand first; otherwise what you looked at last, otherwise the first thing there.
    picked = (all.find((x) => isDrawn(session.state, x)) ?? all.find((x) => x.id === picked) ?? all[0])?.id ?? null;
    sheet.hidden = false;
    sheet.scrollTop = 0;
    document.body.classList.add("place-open");
    render();
  }

  // ------------------------------------------------------------ moving things
  function endDrag() {
    drag?.ghost?.remove();
    sheet.classList.remove("dragging");
    sheet.querySelector(".cell.over")?.classList.remove("over");
    const stale = drag?.stale;
    drag = null;
    if (stale) render();
  }
  const cellAt = (x: number, y: number) => {
    const c = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-cell]");
    return c && sheet.contains(c) ? c : null;
  };
  function put(id: string, cell: number) {
    const there = cells()[cell];
    note = null;
    picked = id;
    session.moveStack(id, cell, there?.id);
    // Joined a stack: that one is what is left to look at.
    if (there && !cells().some((x) => x?.id === id)) picked = there.id;
    render();
  }
  sheet.addEventListener("pointerdown", (e) => {
    const c = (e.target as HTMLElement).closest<HTMLElement>("[data-stack]");
    if (!c || !e.isPrimary || e.button !== 0) return;
    drag = { id: c.dataset.stack!, ghost: null, x: e.clientX, y: e.clientY, pointer: e.pointerId, stale: false };
  });
  addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < DRAG_FROM) return;
      const x = cells().find((y) => y?.id === drag!.id);
      if (!x) { endDrag(); return; }
      drag.ghost = el("div", "bag-ghost");
      drag.ghost.append(picture(x));
      uiRoot().append(drag.ghost);
      sheet.classList.add("dragging");
    }
    drag.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -62%)`;
    const over = cellAt(e.clientX, e.clientY), was = sheet.querySelector(".cell.over");
    if (was !== over) { was?.classList.remove("over"); over?.classList.add("over"); }
  }, { signal });
  addEventListener("pointerup", (e) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    const { id, ghost } = drag, to = ghost ? cellAt(e.clientX, e.clientY) : null;
    endDrag();
    if (!ghost) return;
    // The click that follows a drag isn't a tap.
    sheet.addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => sheet.removeEventListener("click", swallow, { capture: true }), 0);
    if (to) put(id, Number(to.dataset.cell));
  }, { signal });
  addEventListener("pointercancel", (e) => { if (drag?.pointer === e.pointerId) endDrag(); }, { signal });
  const swallow = (e: Event) => { e.stopPropagation(); e.preventDefault(); };

  function tap(cell: number) {
    const x = cells()[cell];
    sure = false;
    if (!x) { if (picked) put(picked, cell); return; }
    const now = performance.now(), twice = tapped.id === x.id && now - tapped.at < 380;
    tapped = { id: twice ? "" : x.id, at: now };
    if (twice && useLabel(session.state, x)) { use(x); return; }
    if (picked !== x.id) { amount = 1; note = null; }
    picked = x.id;
    render();
  }

  // ------------------------------------------------------------ drawing it
  function tile(b: HTMLElement, x: ItemStack | null, key: number | null) {
    b.replaceChildren();
    b.classList.toggle("full", x !== null);
    b.classList.toggle("out", x !== null && isDrawn(session.state, x));
    if (x) b.append(picture(x), el("span", "n", count(x)));
    if (key) b.append(el("kbd", "", String(key)));
  }
  let shown = "";
  function renderQuick() {
    const all = cells().slice(0, QUICK_SLOTS);
    const key = all.map((x) => (x ? `${x.id}:${x.itemId}:${count(x)}:${isDrawn(session.state, x)}` : "")).join("|");
    if (key === shown) return;
    shown = key;
    all.forEach((x, i) => {
      const b = slots[i], was = b.dataset.count, now = x ? `${x.id} ${count(x)}` : "";
      tile(b, x, i + 1);
      b.setAttribute("aria-label", x ? `${i + 1}: ${nameOf(x)} ${count(x)}` : `${i + 1}: empty`);
      b.classList.toggle("changed", Boolean(was && x && was.startsWith(`${x.id} `) && was !== now));
      if (b.classList.contains("changed")) setTimeout(() => b.classList.remove("changed"), 450);
      b.dataset.count = now;
    });
  }

  const button = (text: string, cls: string, act: () => void, gear?: string) => {
    const b = el("button", `act ${cls}`, text);
    b.type = "button";
    if (gear) b.dataset.gear = gear;
    b.onclick = act;
    return b;
  };
  /** What there is to know about a stack, in the player's words. */
  function facts(x: ItemStack): string[] {
    const st = session.state, load = ITEM_DEFINITIONS[x.itemId].load * x.quantity;
    const out: string[] = [];
    if (x.kind === "equipment") {
      const gun = EQUIPMENT[x.itemId as EquipmentId];
      out.push(`${gun.type} · ${x.loaded ?? 0} of ${gun.capacity} loaded · ${session.firearmOf().reserve} more on you`);
    } else if (x.kind === "merchandise") {
      const lot = st.street.lots.find((l) => l.id === x.lotId);
      out.push(MERCHANDISE[x.itemId as keyof typeof MERCHANDISE]?.description ?? "For selling.");
      if (lot?.owed) out.push(`Fronted by ${st.characters[lot.supplier]?.alias ?? st.characters[lot.supplier]?.name}: you owe $${lot.owed} by day ${lot.dueDay}.`);
    } else if (x.itemId === COMBAT_AMMO) out.push("Goes in whatever gun you have out.");
    else if (ITEMS[x.itemId as ItemId]) out.push(ITEMS[x.itemId as ItemId].description);
    const item = ITEMS[x.itemId as ItemId];
    if (item && "use" in item) out.push("Takes some stress off you.");
    if (x.provenance.startsWith("stolen")) out.push("Stolen.");
    out.push(`Weight ${+load.toFixed(1)}`);
    return out;
  }

  function detail(x: ItemStack | undefined) {
    const box = el("div", "bag-detail");
    if (!x) {
      box.append(el("p", "dim", "Nothing on you yet. What you buy, earn or get handed ends up here."));
      return box;
    }
    const about = el("div", "about"), words = el("div");
    words.append(el("h3", "", x.quantity > 1 ? `${nameOf(x)} ×${x.quantity}` : nameOf(x)));
    for (const line of facts(x)) words.append(el("p", "dim", line));
    about.append(picture(x), words);
    box.append(about);
    if (note) box.append(el("p", note.bad ? "said bad" : "said", note.text));
    amount = Math.max(1, Math.min(amount, x.quantity));
    const acts = el("div", "bag-acts"), use1 = useLabel(session.state, x);
    if (use1) acts.append(button(use1, "main", () => use(x), x.kind === "equipment" ? (isDrawn(session.state, x) ? "holster" : "draw") : x.itemId === COMBAT_AMMO ? "load" : "use"));
    if (x.quantity > 1) {
      const step = el("div", "step");
      const by = (n: number, text: string, label: string) => {
        const b = button(text, "ghost", () => { amount = Math.max(1, Math.min(x.quantity, amount + n)); sure = false; render(); });
        b.setAttribute("aria-label", label);
        return b;
      };
      step.append(by(-1, "−", "One fewer"), el("output", "", String(amount)), by(1, "+", "One more"));
      const all = button("All", "ghost", () => { amount = x.quantity; sure = false; render(); });
      step.append(all);
      acts.append(step);
      if (amount < x.quantity) acts.append(button(`Split off ${amount}`, "ghost", () => {
        const error = session.splitStack(x.id, amount);
        note = error ? { text: playerText(session.state, error), bad: true } : null;
        amount = 1;
        render();
      }, "split"));
    }
    // Your people, when they are standing where you are. Packs are fronted to them in conversation, with terms.
    if (x.kind !== "merchandise") for (const id of session.state.crew.members) {
      if (giveItemError(session.state, id, x.id, amount)) continue;
      acts.append(button(`Give ${x.quantity > 1 ? `${amount} ` : ""}to ${session.state.characters[id].name}`, "ghost", () => {
        const r = session.giveSetItem(id, x.id, amount);
        note = r.ok ? { text: `${session.state.characters[id].name} has it now.`, bad: false } : { text: playerText(session.state, r.reason ?? ""), bad: true };
        render();
      }, `give:${id}`));
    }
    const what = x.quantity > 1 ? `Throw away ${amount}` : "Throw away";
    acts.append(button(sure ? `${what} for good?` : what, sure ? "danger" : "ghost", () => {
      if (!sure) { sure = true; render(); return; }
      sure = false;
      const error = session.throwAway(x.id, amount);
      note = error ? { text: playerText(session.state, error), bad: true } : null;
      amount = 1;
      if (!error && !cells().some((y) => y?.id === x.id)) picked = cells().find((y) => y !== null)?.id ?? null;
      render();
    }, "drop"));
    box.append(acts);
    return box;
  }

  /** What the player's own people carry, and their guns (CCJ-01). */
  function crew() {
    const st = session.state, ids = st.crew.members.filter((id) => Object.hasOwn(st.characters, id));
    if (!ids.length) return null;
    const box = el("details", "bag-people");
    box.open = peopleOpen;
    box.ontoggle = () => { peopleOpen = box.open; };
    box.append(el("summary", "", `Your people (${ids.length})`));
    for (const id of ids) {
      const who = st.characters[id], fs = session.firearmOf(id), row = el("div", "gear-card");
      row.dataset.member = id;
      row.append(el("strong", "", who.name));
      const carried = inventoryOf(st, id).slots.map((x) => (x.quantity > 1 ? `${nameOf(x)} ×${x.quantity}` : nameOf(x)));
      row.append(el("p", "dim", carried.length ? carried.join(", ") : "Nothing on them."));
      const acts = el("div", "bag-acts");
      const say = (r: { ok: true } | { ok: false; reason: string }, done: string) => {
        note = r.ok ? { text: done, bad: false } : { text: playerText(st, r.reason), bad: true };
        render();
      };
      const gun = inventoryOf(st, id).slots.find((x) => x.kind === "equipment");
      if (fs.equipped) {
        acts.append(button(fs.drawn ? "Tell them put it away" : "Tell them pull it out", "ghost", () =>
          say(session.combatCarry(id, fs.drawn ? "holster" : "draw"), `${who.name}: ${fs.drawn ? "put away" : "out"}.`)));
        if (fs.drawn && fs.reserve > 0 && fs.loaded < fs.capacity) acts.append(button("Tell them load up", "ghost", () =>
          say(session.combatPrepare(id, `crew-load-${id}-${st.nextId}`), `${who.name} loaded up.`)));
      } else if (gun) acts.append(button(`Tell them carry the ${nameOf(gun)}`, "ghost", () =>
        say(session.combatCarry(id, { equip: gun.itemId as EquipmentId }), `${who.name} has it on them.`)));
      if (acts.childElementCount) row.append(acts);
      box.append(row);
    }
    return box;
  }

  function render() {
    renderQuick();
    if (sheet.hidden) return;
    if (session.inCombat()) { hide(); return; }
    if (drag) { drag.stale = true; return; }
    const st = session.state, inv = inventoryOf(st), all = cells(), cap = capacityOf(inv), wallet = st.characters[me()].wallet;
    // Redrawing must not lose a keyboard player's place.
    const at = document.activeElement instanceof HTMLElement && sheet.contains(document.activeElement) ? document.activeElement.dataset : null;
    const focus = at?.cell ? `[data-cell="${at.cell}"]` : at?.gear ? `[data-gear="${at.gear}"]` : at ? ".close" : null;
    const head = el("header"), titles = el("div", "titles");
    titles.append(el("h2", "", "Your bag"), el("small", "", `$${wallet.clean} clean · $${wallet.illicit} street`));
    const weight = el("div", "weight"), bar = el("span", "bar"), fill = el("i");
    fill.style.width = `${Math.min(100, (cap.usedLoad / cap.maxLoad) * 100)}%`;
    weight.classList.toggle("heavy", cap.usedLoad > cap.maxLoad * 0.85);
    bar.append(fill);
    weight.append(el("span", "", `Weight ${+cap.usedLoad.toFixed(1)} of ${cap.maxLoad}`), bar);
    const close = el("button", "close", "✕");
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.onclick = hide;
    head.append(titles, weight, close);

    const grid = (from: number, to: number, label: string, cls: string) => {
      const g = el("div", `cells ${cls}`);
      g.setAttribute("role", "group");
      g.setAttribute("aria-label", label);
      for (let i = from; i < to; i++) {
        const x = all[i], c = el("button", "cell");
        c.type = "button";
        c.dataset.cell = String(i);
        if (x) c.dataset.stack = x.id;
        tile(c, x, i < QUICK_SLOTS ? i + 1 : null);
        if (x) c.append(el("span", "name", nameOf(x).split(" & ")[0]));
        c.classList.toggle("picked", x !== null && x.id === picked);
        c.setAttribute("aria-label", x ? `${nameOf(x)} ${count(x)}` : i < QUICK_SLOTS ? `Quick slot ${i + 1}, empty` : "Empty");
        c.onclick = () => tap(i);
        g.append(c);
      }
      return g;
    };
    const left = el("div", "bag-grid"), right = el("div", "bag-side");
    left.append(el("h3", "lbl", "Quick slots"), grid(0, QUICK_SLOTS, "Quick slots", "quick"), el("h3", "lbl", "Backpack"), grid(QUICK_SLOTS, all.length, "Backpack", "pack"));
    if (inv.slots.length) left.append(el("p", "how", "Drag it, or tap it and then a slot. Tap it twice to use it."));
    right.append(detail(inv.slots.find((x) => x.id === picked)));
    const people = crew();
    if (people) right.append(people);
    const body = el("div", "bag-body");
    body.append(left, right);
    sheet.replaceChildren(head, body);
    if (focus) (sheet.querySelector<HTMLElement>(focus) ?? close).focus({ preventScroll: true });
  }

  // ------------------------------------------------------------ keys
  addEventListener("keydown", (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const on = e.target as HTMLElement | null;
    if (on?.closest?.("input, textarea, select, [contenteditable], dialog[open]")) return;
    if (e.key === "Escape" && !sheet.hidden) { hide(); return; }
    // Tab still walks through buttons for anybody using the keyboard to do that.
    const bag = e.key.toLowerCase() === "i" || (e.key === "Tab" && !e.shiftKey && (!on || on === document.body));
    if (bag) {
      if (sheet.hidden && host.busy()) return;
      e.preventDefault();
      if (sheet.hidden) show(); else hide();
      return;
    }
    const n = /^Digit([1-9])$/.exec(e.code)?.[1];
    if (n && Number(n) <= QUICK_SLOTS) useCell(Number(n) - 1);
  }, { signal });

  session.onChange(render);
  render();
  return { show, hide, get open() { return !sheet.hidden; }, refresh: render, use: useCell };
}
