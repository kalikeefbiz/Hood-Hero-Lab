import { test, expect, type Page } from "@playwright/test";

// The News panel in the walkable city (strip.html): what the player has heard, read from the
// engine's player-safe channels. Sandbox mode, so nothing is saved.

async function ready(page: Page, query = "?sandbox") {
  await page.goto("strip.html" + query);
  await page.waitForFunction(
    () => !document.querySelector("#progress") && (window as any).__strip.walk?.avatarLoaded(),
    null,
    { timeout: 180_000 },
  );
}

test("the Station Incident shows up as an update, a rumor arrives from Ty Ty, and reading marks it", async ({ page }) => {
  test.setTimeout(180_000); // the whole city (three neighborhoods) loads first; ready() allows 180 s
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await ready(page);
  const news = page.locator("#news");
  await expect(news).toBeVisible();
  await expect(news.locator(".badge")).toBeHidden();

  // Live Week 1 into Week 2 on the engine's own day advance (sandbox lever).
  const eventId = await page.evaluate(() => {
    const s = (window as any).__strip.session;
    for (let i = 0; i < 14 && !s.state.politics?.stationIncident?.resolved; i++) s.nextDay();
    return s.state.politics.stationIncident.eventId as string;
  });
  expect(eventId).toBeTruthy();
  await expect(news.locator(".badge")).toHaveText("1");
  await expect(page.locator(".newstoast")).toHaveText("Altercation at Nawf Ave Station");

  // The simulation spreads it to the player through Ty Ty; the host hands that to the engine.
  await page.evaluate((id) => {
    const s = (window as any).__strip.session;
    s.settleWorld([], {
      seenEventIds: [id],
      rumors: [{
        id: `sim-rumor:${id}`, sourceEventId: id, title: "Altercation at Nawf Ave Station",
        summary: "Quanny and Baby Canon had an altercation at Nawf Ave Station.",
        kind: "faction-development", zone: "nawf", locationId: "nawf.el-station",
        actorIds: ["quanny", "babycanon"], factionIds: ["blocks", "angels"], visibility: "street_public",
        originDay: 9, originMinute: 600, holders: {}, heardByPlayer: true, playerHeardFromId: "ty-ty", playerHeardDay: 9,
      }],
      activityFeed: [], news: [],
    });
  }, eventId);

  await news.click();
  const sheet = page.locator("section.news");
  await expect(sheet).toBeVisible();
  await expect(sheet.locator(".channel").nth(0)).toContainText("from Ty Ty");
  await expect(sheet.locator(".channel").nth(1)).toContainText("Altercation at Nawf Ave Station");
  await expect(sheet.locator(".channel").nth(1).locator("article.fresh")).toHaveCount(1);
  await expect(sheet.locator(".channel").nth(2)).toContainText("No big stories right now.");
  // Read: the badge clears and the engine has the feed marked.
  await expect(news.locator(".badge")).toBeHidden();
  expect(await page.evaluate(() => (window as any).__strip.session.state.channels.activityFeed.every((f: any) => f.acknowledged))).toBe(true);

  // Phone layout: the sheet stays below the HUD, and its close button is a full tap target.
  const box = (await sheet.boundingBox())!;
  const hud = (await page.locator(".hud").boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(hud.y + hud.height - 1);
  const close = (await sheet.locator(".close").boundingBox())!;
  expect(close.width).toBeGreaterThanOrEqual(44);
  expect(close.height).toBeGreaterThanOrEqual(44);
  await sheet.locator(".close").click();
  await expect(sheet).toBeHidden();

  // The background hand-off to the engine runs every few seconds without errors.
  await page.waitForTimeout(9_000);
  expect(errors).toEqual([]);
});
