import { describe, expect, it } from "vitest";
import { CITY_ANCHORS, anchorById, anchorsAt, isInteractive, presenceIdOf } from "../strip/anchors";
import { HOUSES, HOUSEHOLDS, NPC_SPOTS, WALLS, DOORS, GATHERING_SPOTS } from "../strip/cityMap";
import { resolveReservoirLocation } from "../city/LocationInteractions";
import { PreviewSession } from "../strip/previewSession";
import { newGame } from "../core/Simulation";
import { propertyDesignation } from "../content/properties";

const inWall = (x: number, z: number) => WALLS.some((w) => x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1);

describe("city anchors", () => {
  it("have unique stable ids", () => {
    const ids = CITY_ANCHORS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("cover every location assigned to a door or home, and every interactive anchor resolves in the location API", () => {
    const located = new Set(CITY_ANCHORS.filter(isInteractive).map((a) => a.locationId));
    for (const { locationId } of [...DOORS, ...HOUSES]) {
      if (locationId) expect(located.has(locationId), locationId).toBe(true);
    }
    for (const a of CITY_ANCHORS.filter(isInteractive)) {
      const loc = resolveReservoirLocation(a.locationId!);
      expect(loc, a.id).not.toBeNull();
      if (a.propertyId) expect(loc!.properties.map((p) => p.id)).toContain(a.propertyId);
    }
  });

  it("place Rio Gabriel's six homes, with the map's targets matching the engine's designations", () => {
    const rio = HOUSES.filter((h) => h.locationId === "rio.homes");
    expect(rio.map((h) => h.id).sort()).toEqual(
      ["rio-home-01", "rio-home-02", "rio-home-03", "rio-home-04", "rio-home-05", "rio-home-06"]);
    for (const h of HOUSES) {
      const d = propertyDesignation(h.id);
      if (h.targetId) expect(d, h.id).toEqual({ role: "robbery", robberyTargetId: h.targetId });
      else expect(d.role, h.id).not.toBe("robbery");
    }
    for (const id of ["rio-home-04", "rio-home-05", "rio-home-06"])
      expect(propertyDesignation(id).role).toBe("private");
    for (const h of rio) expect(anchorById(h.id)?.kind).toBe("home");
  });

  it("stand on open ground, never inside a building", () => {
    for (const a of CITY_ANCHORS) expect(inWall(a.x, a.z), a.id).toBe(false);
  });

  it("find the nearest anchor at a point", () => {
    const door = DOORS.find((d) => d.locationId === "reservoir.lil-jays")!;
    expect(anchorsAt(door.x, door.z, ["place"])[0].id).toBe("reservoir.lil-jays");
    expect(anchorsAt(500, 500)).toEqual([]);
  });

  it("put NPC spots and gathering spots at real game locations, for real characters", () => {
    const characters = newGame("T", "reservoir").characters;
    for (const s of NPC_SPOTS) {
      expect(characters[s.characterId], s.characterId).toBeDefined();
      expect(resolveReservoirLocation(s.locationId), s.locationId).not.toBeNull();
    }
    for (const g of GATHERING_SPOTS) expect(resolveReservoirLocation(g.locationId)).not.toBeNull();
    expect(anchorById("npc:mr-lewis")?.locationId).toBe("reservoir.lil-jays");
    expect(anchorById("res-court-sideline")?.locationId).toBe("reservoir.lot-court");
  });
});

describe("hangout spots", () => {
  it("are real places with a capacity, on all five streets", () => {
    for (const g of GATHERING_SPOTS) {
      expect(resolveReservoirLocation(g.locationId), g.id).not.toBeNull();
      expect(Number.isInteger(g.capacity) && g.capacity >= 1, g.id).toBe(true);
      if (g.propertyId) {
        expect(g.locationId).toBe("reservoir.homes");
        expect(HOUSES.some((h) => h.id === g.propertyId), g.id).toBe(true);
      }
    }
    const streets = new Set(GATHERING_SPOTS.map((g) => g.street));
    for (const s of ["Lil Bit Lane", "Blocc Boy Blvd", "Big Mouth Blvd", "Dirty Money Dr", "No Refund Road"]) expect(streets.has(s), s).toBe(true);
  });

  it("include both Blocc Boys bando yards and Splash Gang's, the corners, the court and porches", () => {
    const byProperty = (id: string) => GATHERING_SPOTS.filter((g) => g.propertyId === id);
    for (const h of HOUSEHOLDS.filter((q) => q.kind === "bando")) expect(byProperty(h.propertyId).length, h.id).toBeGreaterThan(0);
    expect(GATHERING_SPOTS.filter((g) => g.street === "Blocc Boy Blvd").length).toBeGreaterThanOrEqual(2);
    expect(GATHERING_SPOTS.filter((g) => g.locationId === "reservoir.lot-court").length).toBeGreaterThanOrEqual(2);
    expect(GATHERING_SPOTS.filter((g) => g.label.toLowerCase().includes("porch") || g.label.toLowerCase().includes("stoop")).length).toBeGreaterThanOrEqual(3);
  });

  it("don't overlap each other", () => {
    for (const a of GATHERING_SPOTS) for (const b of GATHERING_SPOTS) {
      if (a === b) continue;
      expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.id} / ${b.id}`).toBeGreaterThan(a.radius + b.radius);
    }
  });
});

describe("households (RESERVOIR_CANON section E)", () => {
  const house = (id: string) => HOUSES.find((h) => h.id === id)!;
  it("live in mapped houses, one household per house", () => {
    const props = HOUSEHOLDS.map((h) => h.propertyId);
    expect(new Set(props).size).toBe(props.length);
    for (const h of HOUSEHOLDS) expect(house(h.propertyId), h.id).toBeDefined();
    expect(new Set(HOUSEHOLDS.map((h) => h.id)).size).toBe(HOUSEHOLDS.length);
  });

  it("give Mr. Lewis his own home that is not a robbery target", () => {
    const lewis = HOUSEHOLDS.find((h) => h.residents.includes("mr-lewis"))!;
    expect(lewis.kind).toBe("owner-occupied");
    expect(house(lewis.propertyId).targetId).toBeNull();
  });

  it("put Splash Gang in a shared abandoned house that is not the street-work boarded house", () => {
    const bando = HOUSEHOLDS.find((h) => h.id === "household.splash-gang")!;
    expect(bando.kind).toBe("bando");
    // All five have engine records now (PR #87), so they are residents, not canon-only names.
    expect([...bando.residents].sort()).toEqual(["baby-reek", "k3", "lil-deuce", "quanny", "tay-savage"]);
    expect(bando.canonResidents).toEqual([]);
    expect(house(bando.propertyId).look).toBe("abandoned");
    expect(house(bando.propertyId).locationId).toBe("reservoir.homes");
  });

  it("never assign an existing engine character to two households", () => {
    const all = HOUSEHOLDS.flatMap((h) => [...h.residents, ...h.canonResidents]);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("preview session", () => {
  it("runs the real location API on throwaway state and never touches storage", () => {
    const g = globalThis as { localStorage?: unknown };
    const prior = g.localStorage;
    g.localStorage = new Proxy({}, { get() { throw new Error("preview touched localStorage"); } });
    try {
      const s = new PreviewSession({ peopleAt: (id) => (id === "reservoir.lil-jays" ? ["mr-lewis", "quanny"] : []) });
      const market = anchorById("reservoir.lil-jays")!;
      expect(s.arrive(market)).toBe(true);
      const delivery = s.query(market).actions.find((a) => a.command.type === "lewisDelivery")!;
      expect(delivery.error).toBeNull();
      const before = s.player.wallet.clean;
      const result = s.run(market, delivery.command);
      expect(result.error).toBeNull();
      expect(s.player.wallet.clean).toBe(before + result.changes.wallet!.clean);
      expect(s.eventsOf(result).length).toBeGreaterThan(0);
    } finally {
      g.localStorage = prior;
    }
  });

  it("only treats people as present when the presence source says so", () => {
    const s = new PreviewSession({ peopleAt: () => [] });
    const market = anchorById("reservoir.lil-jays")!;
    s.arrive(market);
    const delivery = s.query(market).actions.find((a) => a.command.type === "lewisDelivery");
    expect(delivery?.error ?? "absent").not.toBeNull();
  });
});

describe("who is at a house", () => {
  it("asks the simulation for that house, not every home in the Reservoir", () => {
    const asked: string[] = [];
    const s = new PreviewSession({ peopleAt: (id) => { asked.push(id); return id === "res-home-04" ? ["mr-lewis"] : []; } });
    const lewis = anchorById("res-home-04")!;
    expect(presenceIdOf(lewis)).toBe("res-home-04");
    s.query(lewis);
    expect(asked).toContain("res-home-04");
    expect(asked).not.toContain("reservoir.homes");
    // A place (not a house) is still asked for by its game location.
    expect(presenceIdOf(anchorById("reservoir.lil-jays")!)).toBe("reservoir.lil-jays");
  });
});
