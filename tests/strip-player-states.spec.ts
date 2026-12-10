import { test, expect, type Page } from "@playwright/test";

// C4: the player's custody, hospital stay and death in the walkable city, from the engine's state
// (D2, docs/PLAYER_STATE_CONTRACTS.md). The developer levers run the engine's own arrest and
// hospital admission in the throwaway sandbox; the way out is the engine's serveSentence and
// recoverInHospital, pressed on the card like a player would.

async function ready(page: Page) {
  await page.goto("strip.html?sandbox&dev");
  await page.waitForFunction(
    () => (window as any).__app?.phase === "playing" && !document.querySelector("#progress") && (window as any).__strip?.walk?.avatarLoaded(),
    null,
    { timeout: 180_000 },
  );
}
const state = (page: Page) => page.evaluate(() => {
  const s = (window as any).__strip;
  const st = s.session.state;
  return { day: st.day, status: st.characters[st.playerId].status, end: st.end, shown: s.condition.shown(), offStreet: document.body.classList.contains("off-street") };
});
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) });

test("custody, a hospital stay and a death show in the city and resolve through the engine", async ({ page }) => {
  test.setTimeout(300_000);
  await ready(page);
  const card = page.locator(".condition");
  await expect(card).toBeHidden();

  // Arrest → custody card → serve the time → released → back on the street.
  const day0 = (await state(page)).day;
  await page.evaluate(() => { const s = (window as any).__strip; s.dev.arrest(s.session.state.playerId); });
  await expect(card).toBeVisible();
  await expect(card.locator("h2")).toHaveText("In custody");
  await expect(card).toContainText("Release is set for day");
  expect(await state(page)).toMatchObject({ status: "arrested", shown: "custody", offStreet: true });
  await expect(page.locator("#pad")).toBeHidden();
  await shot(page, "c4-custody");
  await card.locator('[data-condition="serve"]').click();
  await expect(card.locator("h2")).toHaveText("Released");
  await expect(card).toContainText("released");
  const released = await state(page);
  expect(released).toMatchObject({ status: "active", shown: "released", offStreet: false });
  expect(released.day).toBeGreaterThan(day0);
  await shot(page, "c4-released");
  await card.locator('[data-condition="street"]').click();
  await expect(card).toBeHidden();
  await expect(page.locator("#pad")).toBeVisible();

  // Hospital admission → hospital card with the bill → rest → discharged.
  await page.evaluate(() => (window as any).__strip.dev.hospitalize("shooting"));
  await expect(card.locator("h2")).toHaveText("In the hospital");
  await expect(card).toContainText("$480");
  await expect(card).toContainText("Discharge on day");
  expect(await state(page)).toMatchObject({ shown: "hospital", offStreet: true });
  await shot(page, "c4-hospital");
  await card.locator('[data-condition="recover"]').click();
  await expect(card.locator("h2")).toHaveText("Out of the hospital");
  await card.locator('[data-condition="street"]').click();
  await expect(card).toBeHidden();
  expect(await state(page)).toMatchObject({ status: "active", shown: null });

  // Death → the end of this life → the main menu.
  await page.evaluate(() => (window as any).__strip.dev.kill());
  await expect(card.locator("h2")).toHaveText("This life has ended");
  expect(await state(page)).toMatchObject({ status: "dead", end: "killed", shown: "dead" });
  await expect(card.locator('[data-condition="serve"], [data-condition="recover"]')).toHaveCount(0);
  await shot(page, "c4-dead");
  await card.locator('[data-condition="menu"]').click();
  await page.waitForFunction(() => (window as any).__app.phase === "menu", null, { timeout: 30_000 });
});

test("iPhone preview URLs open each condition in the sandbox", async ({ page }) => {
  test.setTimeout(400_000);
  for (const [cond, title] of [["custody", "In custody"], ["hospital", "In the hospital"], ["dead", "This life has ended"]] as const) {
    await page.goto(`strip.html?sandbox&condition=${cond}`);
    await page.waitForFunction(() => (window as any).__app?.phase === "playing" && !document.querySelector("#progress"), null, { timeout: 180_000 });
    await expect(page.locator(".condition h2")).toHaveText(title);
  }
});
