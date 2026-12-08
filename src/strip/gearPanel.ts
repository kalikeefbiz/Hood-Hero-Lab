// Player & Set equipment/ammunition management sheet for the walkable city (CCJ-01).
// Uses only authoritative engine state and PreviewSession transactions — never duplicates rules
// or invents a separate weapons economy.
import { EQUIPMENT, COMBAT_AMMO, type EquipmentId } from "../systems/Equipment";
import { skillRank } from "../systems/Skills";
import { inventoryOf } from "../systems/Inventory";
import type { PreviewSession } from "./previewSession";
import { el } from "./placePanel";
import { uiRoot } from "./uiRoot";

export interface GearPanelHost {
  session: PreviewSession;
  url: (p: string) => string;
  onOpen?: () => void;
}

export function mountGearPanel(host: GearPanelHost) {
  const { session } = host;

  const btn = document.createElement("button");
  btn.id = "gear";
  btn.type = "button";
  btn.textContent = "Gear";
  btn.setAttribute("aria-label", "Equipment and ammunition");
  const hud = document.querySelector(".hud")!;
  // On the right, by Menu: News and the day/night button keep their places (and the pins under them stay clear).
  const menuBtn = hud.querySelector("#menu-btn");
  if (menuBtn) hud.insertBefore(btn, menuBtn);
  else hud.append(btn);

  const sheet = el("section", "place gear");
  sheet.hidden = true;
  uiRoot().append(sheet);

  let note: { text: string; bad: boolean } | null = null;
  let opSeq = 0;

  function hide() {
    if (sheet.hidden) return;
    sheet.hidden = true;
    document.body.classList.remove("place-open");
  }

  function show() {
    if (session.inCombat()) return;
    host.onOpen?.();
    note = null;
    sheet.hidden = false;
    document.body.classList.add("place-open");
    render();
  }

  btn.onclick = () => {
    if (sheet.hidden) show();
    else hide();
  };

  function render() {
    if (sheet.hidden) return;
    if (session.inCombat()) {
      hide();
      return;
    }
    const st = session.state;
    const pid = st.playerId;
    const player = st.characters[pid];
    const rank = skillRank(player, "combat");
    const certified = rank >= 2;
    const fs = session.firearmOf(pid);
    const inv = inventoryOf(st, pid);
    const ownedWeapons = inv.slots.filter((x) => x.kind === "equipment");
    const ammoSlots = inv.slots.filter((x) => x.itemId === COMBAT_AMMO);

    sheet.replaceChildren();

    const head = el("header");
    const titles = el("div", "titles");
    titles.append(el("h2", "", "Equipment & Carry"));
    titles.append(
      el(
        "small",
        "",
        `Combat Rank ${rank}${certified ? " · Certified" : " · Rank 2 required for firearms"} · $${player.wallet.clean} clean · $${player.wallet.illicit} street`,
      ),
    );
    const close = el("button", "close", "✕");
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.onclick = hide;
    head.append(titles, close);
    sheet.append(head);

    if (note) {
      const box = el("div", note.bad ? "result bad" : "result");
      box.append(el("p", "", note.text));
      sheet.append(box);
    }

    // Active carry status card
    const card = el("div", "gear-card");
    if (fs.equipped) {
      const def = EQUIPMENT[fs.equipped];
      const top = el("div", "gear-row");
      const img = document.createElement("img");
      img.className = "gear-icon";
      img.src = host.url("assets/items/law-19.webp");
      img.alt = def.name;
      const meta = el("div", "gear-meta");
      meta.append(el("strong", "", `${def.name} · ${fs.drawn ? "Drawn" : "Holstered"}`));
      meta.append(
        el(
          "span",
          "dim",
          `Loaded ${fs.loaded}/${fs.capacity} · Reserve ${fs.reserve} rds`,
        ),
      );
      top.append(img, meta);
      card.append(top);
    } else {
      card.append(
        el(
          "p",
          "dim",
          ownedWeapons.length
            ? "No firearm equipped. Equip one below to carry it."
            : `No firearm carried. ${certified ? "Talk to an equipment contact (Quanny, Dizzy, Baby Canon, or Joker) to obtain a Law-19 and ammo." : "Build Combat Rank 2 (via robbery jobs) to certify for firearms."}`,
        ),
      );
    }

    const actions = el("div", "actions");
    if (fs.equipped) {
      const toggle = el("button", "act", fs.drawn ? "Holster firearm" : "Draw firearm");
      toggle.type = "button";
      toggle.dataset.gear = fs.drawn ? "holster" : "draw";
      toggle.onclick = () => {
        const res = session.combatCarry(pid, fs.drawn ? "holster" : "draw");
        note = res.ok
          ? { text: fs.drawn ? "Firearm holstered." : "Firearm drawn. Visible carry only — firing requires an authorized encounter.", bad: false }
          : { text: res.reason, bad: true };
        render();
      };
      actions.append(toggle);

      if (fs.drawn && fs.reserve > 0 && fs.loaded < fs.capacity) {
        const loadBtn = el("button", "act", `Load magazine (${fs.loaded}/${fs.capacity})`);
        loadBtn.type = "button";
        loadBtn.dataset.gear = "load";
        loadBtn.onclick = () => {
          const res = session.combatPrepare(pid, `gear-load-${Date.now()}-${++opSeq}`);
          note = res.ok
            ? { text: "Magazine loaded from carried reserve.", bad: false }
            : { text: res.reason, bad: true };
          render();
        };
        actions.append(loadBtn);
      }

      const unequipBtn = el("button", "act ghost", "Unequip firearm");
      unequipBtn.type = "button";
      unequipBtn.dataset.gear = "unequip";
      unequipBtn.onclick = () => {
        const res = session.combatCarry(pid, { equip: null });
        note = res.ok
          ? { text: "Firearm unequipped.", bad: false }
          : { text: res.reason, bad: true };
        render();
      };
      actions.append(unequipBtn);
    } else {
      for (const slot of ownedWeapons) {
        const id = slot.itemId as EquipmentId;
        const def = EQUIPMENT[id];
        if (!def) continue;
        const eqBtn = el("button", "act", `Equip ${def.name}`);
        eqBtn.type = "button";
        eqBtn.dataset.gear = `equip:${id}`;
        eqBtn.onclick = () => {
          const res = session.combatCarry(pid, { equip: id });
          note = res.ok
            ? { text: `${def.name} equipped.`, bad: false }
            : { text: res.reason, bad: true };
          render();
        };
        actions.append(eqBtn);
      }
    }
    card.append(actions);
    sheet.append(card);

    // Reserve ammo readout
    sheet.append(
      el(
        "p",
        "status",
        `Carried reserve ammunition: ${fs.reserve} rounds${ammoSlots.length ? "" : " (buy from an equipment contact)"}`,
      ),
    );

    // Autonomous Set members equipment & ammo management
    const crewIds = st.crew.members.filter((id) => Object.hasOwn(st.characters, id));
    if (crewIds.length) {
      sheet.append(el("h3", "", "Set Members (Autonomous)"));
      for (const memberId of crewIds) {
        const m = st.characters[memberId]!;
        const mfs = session.firearmOf(memberId);
        const mInv = inventoryOf(st, memberId);
        const mWeapons = mInv.slots.filter((x) => x.kind === "equipment");
        const mBox = el("div", "gear-card");
        mBox.dataset.member = memberId;
        mBox.append(
          el(
            "strong",
            "",
            `${m.name} · Combat Rank ${skillRank(m, "combat")} · ${m.status}`,
          ),
        );
        mBox.append(
          el(
            "p",
            "dim",
            mfs.equipped
              ? `${EQUIPMENT[mfs.equipped].name} (${mfs.drawn ? "Drawn" : "Holstered"}) · ${mfs.loaded}/${mfs.capacity} loaded · ${mfs.reserve} reserve`
              : `Unarmed · ${mfs.reserve} reserve rounds`,
          ),
        );

        const mActs = el("div", "actions");
        if (mfs.equipped) {
          const mToggle = el("button", "act", mfs.drawn ? "Holster" : "Draw");
          mToggle.type = "button";
          mToggle.onclick = () => {
            const res = session.combatCarry(memberId, mfs.drawn ? "holster" : "draw");
            note = res.ok ? { text: `${m.name}: ${mfs.drawn ? "holstered" : "drawn"}.`, bad: false } : { text: res.reason, bad: true };
            render();
          };
          mActs.append(mToggle);
          if (mfs.drawn && mfs.reserve > 0 && mfs.loaded < mfs.capacity) {
            const mLoad = el("button", "act", "Load magazine");
            mLoad.type = "button";
            mLoad.onclick = () => {
              const res = session.combatPrepare(memberId, `crew-load-${memberId}-${Date.now()}-${++opSeq}`);
              note = res.ok ? { text: `${m.name} loaded their firearm.`, bad: false } : { text: res.reason, bad: true };
              render();
            };
            mActs.append(mLoad);
          }
        } else if (mWeapons.length) {
          const id = mWeapons[0]!.itemId as EquipmentId;
          const mEq = el("button", "act", `Equip ${EQUIPMENT[id]?.name ?? id}`);
          mEq.type = "button";
          mEq.onclick = () => {
            const res = session.combatCarry(memberId, { equip: id });
            note = res.ok ? { text: `${m.name} equipped ${EQUIPMENT[id]?.name ?? id}.`, bad: false } : { text: res.reason, bad: true };
            render();
          };
          mActs.append(mEq);
        }

        // Give carried ammo to Set member through authoritative InventoryExchanges
        if (ammoSlots.length) {
          const slot = ammoSlots[0]!;
          const qty = Math.min(6, slot.quantity);
          const giveAmmo = el("button", "act ghost", `Give ${qty} rds ammo`);
          giveAmmo.type = "button";
          giveAmmo.onclick = () => {
            const res = session.giveSetItem(memberId, slot.id, qty);
            note = res.ok
              ? { text: `Gave ${qty} rounds to ${m.name}.`, bad: false }
              : { text: res.reason ?? "Could not transfer ammo.", bad: true };
            render();
          };
          mActs.append(giveAmmo);
        }
        mBox.append(mActs);
        sheet.append(mBox);
      }
    }
  }

  function updateBadge() {
    const fs = session.firearmOf();
    btn.textContent = fs.equipped
      ? `Gear · ${fs.loaded}/${fs.capacity}${fs.drawn ? " •" : ""}`
      : "Gear";
    btn.classList.toggle("armed", fs.drawn);
  }

  session.onChange(() => {
    updateBadge();
    if (!sheet.hidden) render();
  });
  updateBadge();

  return { show, hide, get open() { return !sheet.hidden; }, refresh: render };
}
