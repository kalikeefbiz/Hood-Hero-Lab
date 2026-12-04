import { describe, expect, it } from "vitest";
import { HOUSING_TERMS, PROPERTY_PRICES, TOWERS_APARTMENT_ID } from "../content/properties";
import { advanceDay } from "../core/TimeSystem";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { anchorById } from "../strip/anchors";
import { PreviewSession } from "../strip/previewSession";
import { queryProperty, removeHolding } from "../systems/Properties";

// Owner decisions 2026-12-04: prices, rent, living with family, rent warning then eviction, and
// ownership that can be lost. Driven through the host session and the real location API.
const lobby = anchorById("south.towers")!;
const apartment = { ...lobby, propertyId: TOWERS_APARTMENT_ID };
const kirkwood = anchorById("res-home-07")!;

function session(cash: number) {
  const s = new PreviewSession({ peopleAt: () => [] }, { mode: "sandbox" });
  s.devApply((st) => {
    for (const e of st.encounters) e.status = "closed";
    st.characters[st.playerId].wallet = { clean: cash, illicit: 0 };
  });
  return s;
}
const types = (s: PreviewSession, a: Parameters<PreviewSession["query"]>[0]) => s.query(a).actions.map((x) => x.command.type);
const days = (s: PreviewSession, n: number) => { for (let i = 0; i < n; i++) s.devApply((st) => { Object.assign(st, advanceDay(st)); }); };

describe("approved prices", () => {
  it("are the owner's provisional values, kept in one place", () => {
    expect(PROPERTY_PRICES["res-home-07"]).toBe(145_000);
    expect(PROPERTY_PRICES["res-home-10"]).toBe(120_000);
    expect(PROPERTY_PRICES[TOWERS_APARTMENT_ID]).toBe(850);
    expect(HOUSING_TERMS.rentPeriodDays).toBe(30);
  });
  it("refuse a buyer who can't afford the house", () => {
    const s = session(1_000);
    s.arrive(kirkwood);
    const buy = s.query(kirkwood).actions.find((a) => a.command.type === "buyProperty")!;
    expect(buy.cost.cash).toBe(145_000);
    expect(buy.error).toBe("You need $145000.");
  });
});

describe("living with family, then a home of your own", () => {
  it("starts with no residence and the neighbourhood rest, and buying moves home and rest", () => {
    const s = session(200_000);
    expect(s.state.housing.residencePropertyId).toBeNull();
    s.arrive(kirkwood);
    const paid = s.run(kirkwood, { type: "buyProperty", targetId: "res-home-07" });
    expect(paid.error).toBeNull();
    expect(paid.changes.wallet?.clean).toBe(-145_000);
    expect(s.state.housing.residencePropertyId).toBe("res-home-07");
    expect(types(s, kirkwood)).toEqual(expect.arrayContaining(["enterProperty", "rest"]));
    // Persistence within the current build: housing survives save and load.
    const back = deserialize(serialize(s.state));
    expect(back.housing).toEqual(s.state.housing);
  });
});

describe("rent", () => {
  it("is charged each in-game month while the tenant can pay", () => {
    const s = session(5_000);
    s.arrive(lobby);
    expect(s.run(apartment, { type: "rentProperty", targetId: TOWERS_APARTMENT_ID }).error).toBeNull();
    expect(s.player.wallet.clean).toBe(5_000 - 850);
    days(s, HOUSING_TERMS.rentPeriodDays);
    // The game's other daily costs also come out of the wallet; the ledger shows the rent itself.
    expect(s.state.ledger.filter((l) => l.reason.startsWith("Rent ·")).map((l) => l.amount)).toEqual([-850]);
    expect(s.state.housing.acquisitions[TOWERS_APARTMENT_ID].rent?.overdueSince).toBeNull();
  });
  it("warns when unpaid, then ends the tenancy and access after the grace period", () => {
    const s = session(850);
    s.arrive(lobby);
    s.run(apartment, { type: "rentProperty", targetId: TOWERS_APARTMENT_ID });
    expect(s.player.wallet.clean).toBe(0);
    days(s, HOUSING_TERMS.rentPeriodDays);
    const held = s.state.housing.acquisitions[TOWERS_APARTMENT_ID];
    expect(held.rent?.overdueSince).not.toBeNull();
    expect(s.state.events.some((e) => /overdue/.test(e.text))).toBe(true);
    days(s, HOUSING_TERMS.rentGraceDays);
    expect(s.state.housing.acquisitions[TOWERS_APARTMENT_ID]).toBeUndefined();
    expect(s.state.housing.residencePropertyId).toBeNull();
    const view = queryProperty(s.state, TOWERS_APARTMENT_ID)!;
    expect(view.access.enter).toBe(false);
    expect(view.market?.mode).toBe("rent");
  });
});

describe("losing a purchased home", () => {
  it("removes ownership, residence and access, and lists the house again", () => {
    const s = session(200_000);
    s.arrive(kirkwood);
    s.run(kirkwood, { type: "buyProperty", targetId: "res-home-07" });
    s.devApply((st) => { removeHolding(st, "res-home-07", "Lost:"); });
    expect(s.state.housing.residencePropertyId).toBeNull();
    const view = queryProperty(s.state, "res-home-07")!;
    expect(view.access.enter).toBe(false);
    expect(view.market?.mode).toBe("sale");
    expect(types(s, kirkwood)).not.toContain("rest");
  });
});
