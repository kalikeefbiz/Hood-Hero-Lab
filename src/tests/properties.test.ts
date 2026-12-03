import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  executeLocationAction,
  queryLocation,
  queryProperty,
  type LocationCommand,
  type LocationContext,
} from "../city/LocationInteractions";
import { BALANCE } from "../content/balance";
import {
  PRIVATE_ROWHOUSE_ID,
  TOWERS_APARTMENT_ID,
} from "../content/properties";
import { player, type GameState } from "../core/GameState";
import { newGame } from "../core/Simulation";
import { deserialize, serialize } from "../persistence/SaveSystem";
import { queryGangWorld } from "../systems/gang";
import { connect } from "../systems/Relationships";
import { offerCareerLead } from "../systems/RobberyCareer";
import { baseline, newExchanges } from "../ui/exchanges";
import { at, base, crew, ok, person, ranks, shop } from "./robberyFixtures";

const prices = vi.hoisted(() => ({}) as Record<string, number>);
vi.mock("../content/properties", async (original) => ({
  ...(await original<typeof import("../content/properties")>()),
  PROPERTY_PRICES: prices,
}));

const homes = "reservoir.homes";
const towers = "south.towers";
const rowhouses = "south.rowhouses";
const sale = "res-home-07";
const otherSale = "res-home-10";
const house = (propertyId: string): LocationContext => ({
  actorId: "player",
  locationId: homes,
  propertyId,
});
const apartment = {
  actorId: "player",
  locationId: towers,
  propertyId: towers,
  unitId: TOWERS_APARTMENT_ID,
};
const command = (
  type: LocationCommand["type"],
  id: string,
): LocationCommand => ({ type, targetId: id });
const buy = command("buyProperty", sale);
const rent = command("rentProperty", TOWERS_APARTMENT_ID);

function campaign(locationId = homes) {
  const state = newGame("Resident", "reservoir", 42, { openCity: true });
  at(state, locationId);
  return state;
}

function apply(
  state: GameState,
  context: LocationContext,
  action: LocationCommand,
) {
  const result = executeLocationAction(state, context, action);
  expect(result.error).toBeNull();
  return result.state;
}

function deny(
  state: GameState,
  context: LocationContext,
  action: LocationCommand,
  reason: RegExp,
) {
  const result = executeLocationAction(state, context, action);
  expect(result.error).toMatch(reason);
  expect(result.propertyEntry).toBeUndefined();
  expect(result.state).toBe(state);
}

describe("authoritative housing at city locations", () => {
  beforeEach(() => {
    for (const key of Object.keys(prices)) delete prices[key];
  });

  it("lists the approved units while blocking payment without an authored amount", () => {
    const state = campaign();
    expect(queryLocation(state, house(sale)).unit?.listing).toEqual({
      kind: "sale",
      price: null,
    });
    expect(queryProperty(state, otherSale)?.units[0].listing).toEqual({
      kind: "sale",
      price: null,
    });
    expect(queryProperty(state, towers)?.units.map(({ id }) => id)).toEqual([
      TOWERS_APARTMENT_ID,
    ]);
    expect(queryGangWorld(state).housing.player.residence).toBeNull();
    deny(state, house(sale), buy, /price is pending/);
    at(state, towers);
    deny(state, apartment, rent, /rate is pending/);
  });

  it("checks funds, actor and exact property, then buys atomically and records the payment", () => {
    prices[sale] = 100;
    const state = campaign();
    player(state).wallet = { clean: 65, illicit: 34 };
    deny(state, house(sale), buy, /need \$100/);
    player(state).wallet.illicit += 1;
    deny(state, house(otherSale), buy, /unavailable/);
    deny(state, { ...house(sale), unitId: otherSale }, buy, /Unknown unit/);
    deny(
      state,
      { ...house(sale), actorId: "quanny", peopleHere: ["quanny"] },
      buy,
      /unavailable/,
    );
    at(state, towers);
    deny(state, house(sale), buy, /at this location/);
    at(state, homes);
    const result = executeLocationAction(state, house(sale), buy);
    expect(result.error).toBeNull();
    expect(result.changes.wallet).toEqual({ clean: -65, illicit: -35 });
    expect(player(state).wallet).toEqual({ clean: 65, illicit: 35 });
    expect(queryLocation(result.state, house(sale)).unit).toMatchObject({
      ownerId: state.playerId,
      isCurrentResidence: true,
      listing: null,
    });
    expect(newExchanges(result.state, baseline(state)).exchanges).toEqual([
      expect.objectContaining({
        give: expect.objectContaining({
          amount: 100,
          label: "Residence purchased",
        }),
      }),
    ]);
    deny(result.state, house(sale), buy, /unavailable/);
    const entry = executeLocationAction(
      result.state,
      house(sale),
      command("enterProperty", sale),
    );
    expect(entry.error).toBeNull();
    expect(entry.propertyEntry).toEqual({
      propertyId: sale,
      unitId: sale,
      locationId: homes,
    });
  });

  it("rents the exact apartment, moves the current residence, and restores both from a save", () => {
    prices[sale] = 100;
    prices[TOWERS_APARTMENT_ID] = 50;
    const start = campaign();
    player(start).wallet = { clean: 149, illicit: 0 };
    let state = apply(start, house(sale), buy);
    at(state, towers);
    deny(state, { ...apartment, unitId: undefined }, rent, /unavailable/);
    deny(state, apartment, rent, /need \$50/);
    player(state).wallet.clean += 1;
    state = apply(state, apartment, rent);
    expect(player(state).wallet.clean).toBe(0);
    expect(queryLocation(state, apartment).unit).toMatchObject({
      tenantId: state.playerId,
      ownerId: null,
      isCurrentResidence: true,
      listing: null,
    });
    expect(queryGangWorld(state).housing.households).toContainEqual({
      id: "household.player",
      propertyId: towers,
      locationId: towers,
      unitId: TOWERS_APARTMENT_ID,
      zone: "south",
      kind: "shared",
      residentIds: [state.playerId],
    });
    deny(state, apartment, rent, /unavailable/);

    const restored = deserialize(serialize(state));
    expect(restored.housing).toEqual(state.housing);
    expect(queryGangWorld(restored).housing.player).toEqual({
      id: state.playerId,
      originalNeighborhood: "reservoir",
      residence: {
        propertyId: towers,
        unitId: TOWERS_APARTMENT_ID,
        locationId: towers,
        zone: "south",
      },
    });
    const corrupted = structuredClone(restored);
    corrupted.housing.residenceUnitId = "res-home-04";
    expect(() => deserialize(serialize(corrupted))).toThrow(
      /invalid player residence/,
    );

    player(restored).stress = 45;
    const rested = executeLocationAction(
      restored,
      apartment,
      command("rest", TOWERS_APARTMENT_ID),
    );
    expect(rested.error).toBeNull();
    expect(rested.changes.apSpent).toBe(1);
    expect(player(rested.state).stress).toBe(31);
    at(rested.state, homes);
    deny(rested.state, house(sale), command("rest", sale), /unavailable/);
    deny(
      rested.state,
      { actorId: "player", locationId: homes },
      { type: "rest" },
      /unavailable/,
    );
    const moved = apply(
      rested.state,
      house(sale),
      command("setResidence", sale),
    );
    expect(player(moved).home).toBe("reservoir");
    expect(queryGangWorld(moved).housing.player.residence?.unitId).toBe(sale);
    expect(moved.housing.acquisitions).toEqual(
      rested.state.housing.acquisitions,
    );
  });

  it("requires the controlling crew's own standing at its bando", () => {
    const state = campaign();
    for (const id of ["res-home-03", "res-home-05", "res-home-15"])
      deny(state, house(id), command("enterProperty", id), /requires standing/);
    player(state).organizationStanding.blocks = BALANCE.affiliationStanding;
    for (const id of ["res-home-05", "res-home-15"])
      expect(
        executeLocationAction(state, house(id), command("enterProperty", id))
          .propertyEntry?.unitId,
      ).toBe(id);
    deny(
      state,
      house("res-home-03"),
      command("enterProperty", "res-home-03"),
      /Splash Gang/,
    );
    player(state).organizationStanding.blocks = 0;
    connect(state, "quanny", "player");
    state.characters.quanny.relationships.player.trust =
      BALANCE.affiliationTrust;
    expect(
      executeLocationAction(
        state,
        house("res-home-03"),
        command("enterProperty", "res-home-03"),
      ).propertyEntry?.unitId,
    ).toBe("res-home-03");
    deny(
      state,
      house("res-home-05"),
      command("enterProperty", "res-home-05"),
      /Blocc Boys/,
    );
    state.characters.quanny.status = "arrested";
    deny(
      state,
      house("res-home-03"),
      command("enterProperty", "res-home-03"),
      /Splash Gang/,
    );
  });

  it("keeps private homes and scenery closed, and projects existing named households", () => {
    const state = campaign();
    for (const id of [
      "res-home-04",
      "res-home-13",
      "res-home-14",
      "res-home-16",
      "res-home-01",
      "res-home-06",
      "res-home-09",
      "res-home-11",
    ]) {
      const site = house(id);
      expect(
        queryLocation(state, { ...site, peopleHere: ["mr-lewis"] }).actions,
      ).toEqual([]);
      deny(state, site, command("enterProperty", id), /unavailable/);
      deny(state, site, command("buyProperty", id), /unavailable/);
      deny(
        state,
        site,
        command("caseTarget", "home.reservoir.1"),
        /unavailable/,
      );
    }
    deny(state, house(sale), command("enterProperty", sale), /unavailable/);
    at(state, rowhouses);
    const site = {
      actorId: state.playerId,
      locationId: rowhouses,
      propertyId: rowhouses,
      unitId: PRIVATE_ROWHOUSE_ID,
    };
    expect(queryLocation(state, site).actions).toEqual([]);
    const world = queryGangWorld(state);
    expect(world.housing.households).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "household.lewis",
          unitId: "res-home-04",
          residentIds: ["mr-lewis"],
        }),
        expect.objectContaining({
          id: "household.duplex-721",
          residentIds: ["shay-reservoir"],
        }),
        expect.objectContaining({
          id: "household.duplex-723",
          residentIds: ["keisha-reservoir"],
        }),
        expect.objectContaining({
          id: "household.pat",
          residentIds: ["miss-pat"],
        }),
        expect.objectContaining({
          unitId: PRIVATE_ROWHOUSE_ID,
          kind: "family",
          residentIds: [],
        }),
      ]),
    );
    world.housing.households[0].residentIds.length = 0;
    expect(queryGangWorld(state).housing.households[0].residentIds).not.toEqual(
      [],
    );
  });

  it.each([
    [house("res-home-02"), "home.reservoir.1"],
    [house("res-home-12"), "home.reservoir.2"],
    [house("res-home-08"), "home.reservoir.3"],
    ...["home.south.1", "home.south.2", "home.south.3"].map(
      (id) =>
        [
          {
            actorId: "player",
            locationId: rowhouses,
            propertyId: rowhouses,
            unitId: id,
          },
          id,
        ] as const,
    ),
  ] as const)(
    "cases and starts the existing job at %j (%s)",
    (site, targetId) => {
      let state = base();
      ranks(state);
      person(state, "dizzy");
      state = ok(offerCareerLead(state, "dizzy", targetId));
      const job = state.robberies!.jobs.at(-1)!;
      state = shop(crew(state, job.id), "home");
      at(state, site.locationId);
      const caseActions = queryLocation(state, site).actions.filter(
        ({ command }) => command.type === "caseTarget",
      );
      expect(caseActions.map(({ command }) => command.targetId)).toEqual([
        targetId,
      ]);
      if (site.locationId === rowhouses)
        expect(
          queryLocation(state, { actorId: "player", locationId: rowhouses })
            .actions,
        ).toContainEqual(
          expect.objectContaining({
            command: command("caseTarget", targetId),
            error: null,
          }),
        );
      state = apply(state, site, command("caseTarget", targetId));
      state = apply(state, site, command("startRobbery", job.id));
      expect(state.activeRobbery?.career?.targetId).toBe(targetId);
    },
  );
});
