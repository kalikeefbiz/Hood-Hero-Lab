import { test, expect, type Page } from "@playwright/test";

// Season 1, Week 1 on strip.html: a new life opens with the arrival shot and Cuzzo's message, the
// objective leads to him at Southside Towers, and settling The Chains ends on its closing card.

const strip = <T>(page: Page, fn: (s: any) => T) => page.evaluate(`(${fn})(window.__strip)`) as Promise<T>;
const playing = (page: Page) => page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 180_000 });
const press = (page: Page, text: string) => page.locator(".place.person button:not([disabled])", { hasText: text }).first().click();
async function talkToMega(page: Page) {
  await strip(page, (s) => { const n = s.sim.getNpc("mega"); s.walk.standNear(n.x, n.z, 1.5); });
  await page.locator('#prompt[data-person="mega"]:not([disabled])').click();
  await expect(page.locator(".place.person")).toBeVisible();
}

test("a new life: message, find Cuzzo, buy the chain back, closing card, and Continue", async ({ page }) => {
  test.setTimeout(420_000);
  await page.goto("strip.html");
  await page.locator("#menu button.primary").click();
  await playing(page);

  // The arrival shot can be skipped; the clock waits for the player.
  await page.locator(".story-title .skip").click();
  await expect(page.locator(".story-message .bubble")).toContainText("Three young Angels took my chains.");
  const minute = await strip(page, (s) => s.session.time.minuteOfDay);
  await page.waitForTimeout(1500);
  expect(await strip(page, (s) => s.session.time.minuteOfDay)).toBe(minute);
  await page.locator(".story-message .go").click();

  const objective = page.locator(".objective");
  await expect(objective).toContainText("Find Cuzzo");
  await expect(objective.locator("small")).toHaveText(/^\d+ m$/);

  await talkToMega(page);
  await expect(page.locator("body")).toHaveClass(/talking/);
  await press(page, "I give you my word");
  await page.locator(".place.person .close").click();
  await expect(objective).toContainText("Get Cuzzo’s chain back");

  // Turning in for the night, from the clock's sheet.
  await page.locator("#simclock").click();
  await page.locator("[data-end-day]").click();
  await page.locator(".story-sheet .go").click();
  await expect.poll(() => strip(page, (s) => s.session.state.day)).toBe(2);
  await expect(page.locator(".story-night")).toHaveCount(0, { timeout: 30_000 });

  await strip(page, (s) => s.session.devApply((g: any) => { g.characters[g.playerId].wallet.clean = 400; }));
  await talkToMega(page);
  if (await page.locator(".place.person button", { hasText: "Pay to return" }).count() === 0) await press(page, "Continue conversation");
  await press(page, "Pay to return the chains");
  await press(page, "I hear you");
  await page.locator(".place.person .close").click();
  const ending = page.locator(".story-ending");
  await expect(ending).toContainText("The chain is home");
  await expect(ending).toContainText("You kept your word");
  await page.locator(".story-ending .go").click();
  await expect(objective).toBeHidden();

  // The settled story stays settled, without the intro or the card again.
  await page.locator("#menu-btn").click();
  await page.locator("#menu button.secondary").click();
  await playing(page);
  await page.waitForTimeout(1000);
  await expect(page.locator(".story")).toHaveCount(0);
  await expect(objective).toBeHidden();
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
