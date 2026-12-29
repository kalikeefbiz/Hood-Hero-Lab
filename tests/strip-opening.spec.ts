import { test, expect, type Page } from "@playwright/test";

// Season 1, Week 1 on strip.html: a new life opens with the arrival shot and Cuzzo's message, the
// objective leads to him at Southside Towers, and settling The Chains ends on its closing card.

const strip = <T>(page: Page, fn: (s: any) => T) => page.evaluate(`(${fn})(window.__strip)`) as Promise<T>;
const playing = (page: Page) => page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 180_000 });
const press = (page: Page, text: string) => page.locator(".place.person button:not([disabled])", { hasText: text }).first().click();
async function talkTo(page: Page, id: string) {
  // They may still be walking over; stand by them again until the prompt is theirs.
  // Cuzzo texts once Unc's truck pulls off, which can be on the way.
  const text = page.locator(".story-message .go");
  await expect(async () => {
    if (await text.isVisible()) await text.click();
    await page.evaluate((who) => { const s = (window as any).__strip, n = s.sim.getNpc(who); s.walk.standNear(n.x, n.z, 1.5); }, id);
    await expect(page.locator(`#prompt[data-person="${id}"]:not([disabled])`)).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 120_000 });
  await page.locator("#prompt").click();
  await expect(page.locator(".place.person")).toBeVisible();
}
const leave = (page: Page) => page.locator(".place.person .close").click();
async function newLife(page: Page) {
  await page.goto("strip.html");
  await page.locator("#menu button.primary").click();
  await playing(page);
  await page.locator(".story-title .skip").click();
  await expect(page.locator(".story-message .bubble")).toContainText("They’re asking $1,250");
}
async function endDay(page: Page, day: number) {
  await page.locator(".objective .rest").click();
  await page.locator(".story-sheet .go").click();
  await expect.poll(() => strip(page, (s) => s.session.state.day)).toBe(day);
  await expect(page.locator(".story-night")).toHaveCount(0, { timeout: 30_000 });
}

test("a new life: give your word, ask around, settle with Joker, take the chain home", async ({ page }) => {
  test.setTimeout(540_000);
  await newLife(page);
  const minute = await strip(page, (s) => s.session.time.minuteOfDay);
  await page.waitForTimeout(1500);
  expect(await strip(page, (s) => s.session.time.minuteOfDay)).toBe(minute);
  await page.locator(".story-message .go").click();
  const objective = page.locator(".objective");
  await expect(objective).toContainText("Find Cuzzo");
  await expect(objective.locator("small")).toHaveText(/^\d+ m$/);

  await talkTo(page, "mega");
  await expect(page.locator("body")).toHaveClass(/talking/);
  await expect(page.locator(".place.person")).not.toContainText("Pay");
  await press(page, "I give you my word");
  await leave(page);
  await expect(page.locator(".story-message .bubble")).toContainText("Link with me tomorrow");
  await page.locator(".story-message .go").click();
  await expect(page.locator(".story-note")).toContainText("Dizzy, Baby Canon and Joker are from the East Side");
  await expect(objective).toContainText("Ask around the Southside");
  // Mega has nothing more to say.
  await expect(page.locator('#prompt[data-person="mega"]')).toBeDisabled();

  await talkTo(page, "nique");
  await press(page, "Ask about the three");
  await expect(page.locator(".place.person")).toContainText("courtyard apartments");
  await leave(page);
  await expect(objective).toContainText("The day is yours");

  await talkTo(page, "joker");
  await expect(page.locator(".place.person")).toContainText("Come back tomorrow");
  await expect(page.locator(".place.person")).not.toContainText("for the chain");
  await leave(page);
  await endDay(page, 2);
  await expect(objective).toContainText("Link with Flacco");
  await talkTo(page, "flacco");
  await press(page, "Let’s go get that money");
  await leave(page);
  await expect(objective).toContainText("Load Unc’s truck: 0 of 12");
  // The job itself is tests/strip-moving.spec.ts.
  await strip(page, (s) => {
    for (const t of ["kitchen", "clothes", "dishes", "books", "tv", "bedding", "tools", "records", "coats", "shoes", "lamp", "grill"]) s.session.handleMovingItem(t, "player", "placed");
    s.session.payForMove();
  });
  await strip(page, (s) => s.session.devApply((g: any) => { g.characters[g.playerId].wallet.clean = 1400; }));
  await expect(objective).toContainText("Buy the chain back from Joker");
  await talkTo(page, "joker");
  if (await page.locator(".place.person button", { hasText: "for the chain" }).count() === 0) await press(page, "Talk about Cuzzo’s chain");
  await press(page, "Pay $1,250 for the chain");
  await leave(page);
  await expect(objective).toContainText("Take Cuzzo his chain");
  await talkTo(page, "mega");
  if (await page.locator(".place.person button", { hasText: "Hand Cuzzo his chain" }).count() === 0) await press(page, "Talk about the chain");
  await press(page, "Hand Cuzzo his chain");
  await leave(page);
  const ending = page.locator(".story-ending");
  await expect(ending).toContainText("The chain is home");
  await expect(ending).toContainText("You kept your word");
  await page.locator(".story-ending .go").click();
  await expect(objective).toContainText("See Cuzzo about a pack");

  // The settled story stays settled, without the intro or the card again.
  await page.locator("#menu-btn").click();
  await page.locator("#menu button.secondary").click();
  await playing(page);
  await page.waitForTimeout(1000);
  await expect(page.locator(".story")).toHaveCount(0);
});

test("turning Mega down is final, and the story carries on without the chain", async ({ page }) => {
  test.setTimeout(420_000);
  await newLife(page);
  await page.locator(".story-message .go").click();
  await talkTo(page, "mega");
  await press(page, "I can’t get involved in this");
  await expect(page.locator(".place.person")).toContainText("I’ll handle it myself");
  await press(page, "I hear you");
  await leave(page);
  await expect(page.locator(".story-ending")).toContainText("Cuzzo’s on his own");
  await page.locator(".story-ending .go").click();
  await expect(page.locator(".story-message .bubble")).toContainText("Link with me tomorrow");
  await page.locator(".story-message .go").click();
  await endDay(page, 2);
  await talkTo(page, "flacco");
  await expect(page.locator(".place.person")).toContainText("that’s what Mega woulda did for us");
  expect(await strip(page, (s) => s.session.state.properties.chains.possession.kind)).toBe("group");
});

test("an open city and a plain sandbox start with no opening", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("strip.html?playtest=open-city");
  await page.locator("#menu button.primary").click();
  await playing(page);
  await expect(page.locator(".story")).toHaveCount(0);
  await expect(page.locator(".objective")).toBeHidden();
  await page.goto("strip.html?sandbox");
  await playing(page);
  await expect(page.locator(".story, .objective")).toHaveCount(0);
});
