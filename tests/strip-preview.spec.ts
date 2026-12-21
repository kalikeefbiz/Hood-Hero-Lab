import { test, expect, type Page } from "@playwright/test";
import type { GameState } from "../src/core/GameState";

// The Reservoir integration preview (strip.html?select, developer location selector): physical anchors open Codex's location API on an
// isolated test campaign (never saved). Tapping uses the real on-screen pin position.

async function ready(page: Page) {
  await page.goto("strip.html?select");
  await page.waitForFunction(() => !document.querySelector("#progress"), null, { timeout: 180_000 });
}
const settled = (page: Page) =>
  page.waitForFunction(() => !(window as any).__strip.preview.flying(), null, { timeout: 30_000 });

async function tapPin(page: Page, id: string) {
  const pos = await page.evaluate((i) => (window as any).__strip.preview.screenOf(i), id);
  expect(pos?.visible, `${id} pin on screen`).toBe(true);
  await page.mouse.click(pos.x, pos.y);
  await settled(page);
}

test("tap Lil Jay's: people come from the NPC simulation, answers and purchases come from the engine; nothing is saved", async ({ page }) => {
  test.setTimeout(300_000);
  await ready(page);
  await page.evaluate(() => (window as any).__strip.session.skip(1440));
  const storageBefore = await page.evaluate(() => JSON.stringify(Object.keys(localStorage).sort()));

  await tapPin(page, "reservoir.lil-jays");
  const card = page.locator(".place");
  await expect(card.locator("h2")).toHaveText("Lil Jay's Market");
  // Dawn on day 2: the simulation has Quanny posted up outside.
  await expect(card.locator(".people .chip")).toContainText(["Quanny"]);

  // Arrival opened the engine's Quanny introduction: his line shows above your answers.
  await expect(card.locator(".dialogue")).toContainText("Quanny");
  await expect(card.locator(".dialogue p")).not.toBeEmpty();

  // Trying to leave mid-conversation says why, and brings you back to it.
  await page.click("#places");
  await page.locator('.places .pick[data-anchor="reservoir.pawn"]').click();
  await settled(page);
  await expect(card.locator("h2")).toHaveText("Lil Jay's Market");
  await expect(card.locator(".note")).toContainText("Quanny is still talking to you");

  await card.locator(".act[data-command=respondEncounter]:not([disabled])").first().click();
  await expect(card.locator(".result")).toContainText("Quanny");
  for (let i = 0; i < 3; i++) {
    const more = card.locator(".actions > .act[data-command=respondEncounter]:not([disabled])");
    if (!(await more.count())) break;
    await more.first().click();
  }

  await card.locator(".act[data-target=necessities]:not([disabled])").click();
  await expect(card.locator(".result .deltas")).toHaveText("−1 AP · −$16 clean");
  await expect(card.locator(".blocked summary")).toContainText("Not available now");

  expect(await page.evaluate(() => JSON.stringify(Object.keys(localStorage).sort()))).toBe(storageBefore);
});

test("presence follows the simulation: Quanny walks off and his actions go; Mr. Lewis arrives and his work appears", async ({ page }) => {
  // Mr. Lewis walks at his own animated pace (0.75 m/s) and opens up around 10:30 game time;
  // under software rendering in CI that is several real minutes away.
  test.setTimeout(900_000);
  await ready(page);
  await page.evaluate(() => (window as any).__strip.session.skip(1440));
  await tapPin(page, "reservoir.lil-jays");
  const card = page.locator(".place");
  // Answer Quanny's introduction so the card isn't held by an open conversation.
  for (let i = 0; i < 4; i++) {
    const r = card.locator(".actions > .act[data-command=respondEncounter]:not([disabled])");
    if (!(await r.count())) break;
    await r.first().click();
  }
  // Presence exposes the contextual trust-building action, never a blanket Hero dialogue verb.
  await expect(card.locator(".act[data-command=contact][data-target=quanny]")).toHaveCount(1);
  await expect(card.locator(".act[data-command=socialize][data-target=quanny]")).toHaveCount(0);

  // Move the test clock to just before 09:30, when Quanny leaves for Blocc Boy Blvd. The clock stays at
  // its real rate: at 10x, one eight-second chat on the way out lasts until his midday post at Lil Jay's.
  await page.evaluate(() => { const s = (window as any).__strip; s.session.skip(Math.max(0, 565 - s.session.time.minuteOfDay)); });
  await page.waitForFunction(
    () => !(window as any).__strip.sim.peopleHere("reservoir.lil-jays").some((p: any) => p.characterId === "quanny"),
    null, { timeout: 240_000 },
  );
  // The card re-reads presence: Quanny is no longer here, and the engine refuses his actions.
  await expect(card.locator(".people .chip", { hasText: "Quanny" })).toHaveCount(0, { timeout: 5_000 });
  await expect(card.locator(".act[data-target=quanny]:not([disabled])")).toHaveCount(0);

  // Mr. Lewis's shift: once the simulation has him at the market, the engine offers his work.
  await page.evaluate(() => { const s = (window as any).__strip; s.session.skip(Math.max(0, 615 - s.session.time.minuteOfDay)); s.setSpeed(10); });
  await page.waitForFunction(
    () => (window as any).__strip.sim.peopleHere("reservoir.lil-jays").some((p: any) => p.characterId === "mr-lewis"),
    null, { timeout: 420_000 },
  );
  await page.evaluate(() => (window as any).__strip.setSpeed(1));
  await expect(card.locator(".people .chip")).toContainText(["Mr. Lewis"], { timeout: 5_000 });
  await card.locator(".act[data-command=lewisDelivery]:not([disabled])").click();
  await expect(card.locator(".result")).toContainText("Mr. Lewis");
  await expect(card.locator(".result .deltas")).toContainText("+$38 clean");
});

test("every street's places are reachable from the selector; homes show households and scenery says so", async ({ page }) => {
  test.setTimeout(300_000);
  await ready(page);
  await page.click("#places");
  const sheet = page.locator(".places");
  await expect(sheet.locator("h3")).toHaveText([
    "Lil Bit Lane", "Blocc Boy Boulevard", "Big Mouth Boulevard", "Dirty Money Drive", "No Refund Road",
    "Mercy St", "No Love Lane", "Back Street Blvd", "Hard Times Rd",
  ]);

  // The Southside's doors open the engine's place card too: the Food Mart sells and hires.
  await sheet.locator('.pick[data-anchor="south.food-mart"]').click();
  await settled(page);
  await expect(page.locator(".place h2")).toHaveText("Southside Food Mart");
  await expect(page.locator(".place .act[data-target=necessities]")).toBeVisible();
  await page.click("#places");

  await sheet.locator('.pick[data-anchor="res-home-04"]').click();
  await settled(page);
  await expect(page.locator(".place h2")).toContainText("Mr. Lewis's home");
  await expect(page.locator(".place .household")).toContainText("Mr. Lewis");

  await page.click("#places");
  await sheet.locator('.pick[data-anchor="res-store-barber"]').click();
  await settled(page);
  await expect(page.locator(".place .empty")).toContainText("Scenery for now");

  // Last: arriving at the tower can open an engine street conversation, which then holds you there.
  await page.click("#places");
  await sheet.locator('.pick[data-anchor="reservoir.water-tower"]').click();
  await settled(page);
  await expect(page.locator(".place .politics .big")).toHaveText("Blocc Boys");

  // Touch targets stay thumb-sized on a phone.
  const close = await page.locator(".place .close").boundingBox();
  expect(close!.height).toBeGreaterThanOrEqual(44);
});

test("the Lab playtest note button works on the city page", async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto("strip.html?select&feedback");
  await page.waitForFunction(() => !document.querySelector("#progress"), null, { timeout: 180_000 });
  const fab = page.getByRole("button", { name: "Dev note (N)" });
  await expect(fab).toBeVisible();
  const box = (await fab.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  await fab.click();
  await expect(page.getByRole("dialog", { name: "Dev feedback" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Note" })).toBeVisible();
});

test("house doors show the engine's listing, private access and robbery rules", async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto("strip.html?select");
  await page.waitForFunction(() => !!(window as any).__strip?.preview);
  await page.evaluate(() => {
    // The isolated selector starts during the opening. Exercise housing after that encounter closes.
    (window as any).__strip.session.devApply((state: GameState) => {
      for (const encounter of state.encounters) encounter.status = "closed";
    });
  });
  const card = page.locator(".place");
  // Use the developer selector's controls while the world streams in the background.
  const activate = (selector: string) => page.locator(selector).evaluate((control: HTMLElement) => control.click());
  const chooseHouse = async (id: string) => {
    await activate("#places");
    await activate(`.places .pick[data-anchor="${id}"]`);
  };

  await chooseHouse("res-home-07");
  await activate(".place .blocked summary");
  await expect(card.getByRole("button", { name: "Buy home" })).toBeDisabled();
  await expect(card.locator(".why")).toHaveText("You need $145000.");

  await chooseHouse("res-home-04");
  await expect(card.locator(".household")).toContainText("Mr. Lewis");
  await expect(card.locator(".act")).toHaveCount(0);

  await chooseHouse("res-home-02");
  await activate(".place .blocked summary");
  await expect(card.locator(".act[data-command=caseTarget][data-target='home.reservoir.1']")).toBeVisible();
  await expect(card.locator(".act[data-command=enterProperty], .act[data-command=rest]")).toHaveCount(0);
});

test("property cards: listings, the Towers lobby, a crew's bando, and your own home", async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto("strip.html?select");
  await page.waitForFunction(() => !!(window as any).__strip?.preview);
  await page.evaluate(() => (window as any).__strip.session.devApply((state: GameState) => {
    for (const encounter of state.encounters) encounter.status = "closed";
  }));
  const card = page.locator(".place");
  const activate = (selector: string) => page.locator(selector).evaluate((control: HTMLElement) => control.click());
  const choose = async (id: string) => { await activate("#places"); await activate(`.places .pick[data-anchor="${id}"]`); };

  // A house on the market: the card says so; payment waits on an approved price.
  await choose("res-home-07");
  await expect(card.locator(".property .big")).toHaveText("For sale · $145000");
  await expect(card.locator(".status")).toContainText("home: with family");

  // Southside Towers: the lobby lists the one apartment for rent, not the whole building.
  await choose("south.towers");
  await expect(card.locator(".units [data-unit]")).toHaveCount(1);
  await activate('.units [data-unit="south-tower-a-0201"]');
  await expect(card.locator(".property .lbl")).toHaveText("Tower A, apartment 2A");
  await expect(card.locator(".property .big")).toHaveText("For rent · $850");
  await expect(card.locator(".act[data-command=rentProperty]")).toBeDisabled();
  await activate("[data-lobby=back]");
  await expect(card.locator(".units [data-unit]")).toHaveCount(1);
  const back = await card.locator(".units [data-unit]").boundingBox();
  expect(back!.height).toBeGreaterThanOrEqual(44);

  // Splash Gang's bando: closed to an outsider, with gameplay's reason.
  await choose("res-home-03");
  await expect(card.locator(".property .big")).toHaveText("Splash Gang bando");
  await expect(card.locator(".property .dim")).toContainText("Splash Gang");

  // Money for the test (test state only), then rent the apartment through its card.
  await page.evaluate(() => (window as any).__strip.session.devApply((state: GameState) => {
    state.characters[state.playerId].wallet.clean = 200000;
    // Visiting the Reservoir houses opened Quanny's first contact, which holds you there; finish it.
    for (const encounter of state.encounters) encounter.status = "closed";
  }));
  await choose("south.towers");
  await activate('.units [data-unit="south-tower-a-0201"]');
  await activate(".act[data-command=rentProperty]");
  await expect(card.locator(".result .deltas")).toContainText("−$850 clean");
  await expect(card.locator(".property .big")).toHaveText("Your home");
  await expect(card.locator(".property .dim")).toContainText("Rent $850 · next due day");

  // Then buy the Kirkwood house: it becomes home, and you can go in and rest there.
  await choose("res-home-07");
  // Arriving in the Reservoir opens Quanny's first contact; finish it (test state) first.
  await page.evaluate(() => (window as any).__strip.session.devApply((state: GameState) => {
    for (const encounter of state.encounters) encounter.status = "closed";
  }));
  await choose("res-home-07");
  await activate(".act[data-command=buyProperty]");
  await expect(card.locator(".result .deltas")).toContainText("−$145000 clean");
  await expect(card.locator(".property .big")).toHaveText("Your home");
  await expect(card.locator(".act[data-command=rest]")).toHaveCount(1);
  await activate(".act[data-command=enterProperty]");
  await expect(card.locator(".result")).toContainText("You're inside.");

  // The apartment is still held, no longer home: it offers to become home again.
  await choose("south.towers");
  await activate('.units [data-unit="south-tower-a-0201"]');
  await expect(card.locator(".property .big")).toHaveText("Yours · not where you live now");
  await expect(card.locator(".act[data-command=setResidence]")).toHaveCount(1);
});
