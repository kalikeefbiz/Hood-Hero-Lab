import { test, expect, type Page } from "@playwright/test";

// strip.html's application lifecycle: the main menu loads without the 3D city; New Game and
// Continue run the staged loading screen; the Menu button disposes the city; re-entry never leaves
// a second city, simulation or canvas behind; a failed download offers Try again and Main menu.

const app = (page: Page) => page.evaluate(() => {
  const a = (window as any).__app;
  return {
    phase: a.phase as string,
    live: a.stats?.live ?? 0,
    canvases: document.querySelectorAll("canvas").length,
    news: document.querySelectorAll("section.news").length,
    strip: !!(window as any).__strip,
  };
});
const playing = (page: Page) =>
  page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 180_000 });

test("menu → New Game → loading → play → Menu → Continue, with one city at a time", async ({ page }) => {
  test.setTimeout(420_000);
  const heavy: string[] = [];
  page.on("request", (r) => { if (/\.(glb|ktx2)(\?|$)|\/three\b|\/city[.-]/.test(r.url())) heavy.push(r.url()); });
  await page.goto("strip.html");
  await expect(page.locator("#menu button.primary")).toBeVisible();
  // The menu is light: no canvas, no city code, no models.
  expect(await app(page)).toMatchObject({ phase: "menu", canvases: 0, strip: false });
  expect(heavy).toEqual([]);
  expect(await page.evaluate(() => (window as any).__app.metrics.menu.interactiveMs)).toBeGreaterThan(0);
  await expect(page.locator("#menu button.secondary")).toHaveCount(0); // nothing saved yet

  // New Game with a name: the loading screen shows its real stages, then play starts.
  await page.locator("#player-name").fill("Dre");
  await page.locator("#menu button.primary").click();
  await expect(page.locator("#boot")).toBeVisible();
  await expect(page.locator("#boot .boot-stages li")).toHaveCount(7);
  await playing(page);
  await expect(page.locator("#boot")).toBeHidden();
  expect(await app(page)).toMatchObject({ phase: "playing", live: 1, canvases: 1, news: 1, strip: true });
  const first = await page.evaluate(() => ({
    name: (window as any).__strip.session.player.name,
    origin: (window as any).__strip.session.origin,
    opening: (window as any).__strip.session.state.incidents["the-chains"]?.status,
    quannyMet: (window as any).__strip.session.state.quanny.met,
    play: (window as any).__app.metrics.plays[0],
  }));
  expect(first.origin).toBe("fresh");
  expect(first.name).toBe("Dre");
  expect(first.opening).toBe("active");
  expect(first.quannyMet).toBe(false);
  expect(Object.keys(first.play.stages)).toEqual(["code", "renderer", "campaign", "simulation", "environment", "characters", "shaders"]);
  expect(first.play.envFiles).toBeGreaterThan(0);

  // Past the opening's arrival shot and message (strip-opening.spec.ts covers them).
  await page.locator(".story-title .skip").click();
  await page.locator(".story-message .go").click();

  // Menu: the city saves and is torn down; its simulation stops.
  await page.evaluate(() => { (window as any).__oldSim = (window as any).__strip.sim; });
  await page.locator("#menu-btn").click();
  await expect(page.locator("#menu button.secondary")).toBeVisible();
  expect(await app(page)).toMatchObject({ phase: "menu", live: 0, canvases: 0, news: 0, strip: false });
  expect(await page.evaluate(() => document.querySelector("#game")!.children.length)).toBe(0);
  const clock = () => page.evaluate(() => JSON.stringify((window as any).__oldSim.getClock()));
  const c0 = await clock();
  await page.waitForTimeout(1500);
  expect(await clock()).toBe(c0);

  // Continue: the saved campaign comes back; still exactly one city.
  await page.locator("#menu button.secondary").click();
  await playing(page);
  expect(await app(page)).toMatchObject({ phase: "playing", live: 1, canvases: 1, news: 1 });
  expect(await page.evaluate(() => (window as any).__strip.session.origin)).toBe("autosave");
  expect(await page.evaluate(() => (window as any).__strip.session.player.name)).toBe("Dre");
  expect(await page.evaluate(() => (window as any).__strip.session.state.incidents["the-chains"]?.status)).toBe("active");

  // A second round trip leaks nothing either.
  await page.locator("#menu-btn").click();
  await page.locator("#menu button.secondary").click();
  await playing(page);
  expect(await app(page)).toMatchObject({ live: 1, canvases: 1, news: 1 });
  expect(await page.evaluate(() => (window as any).__app.stats)).toMatchObject({ started: 3, disposed: 2, live: 1 });
});

test("a failed download shows what is missing, and Try again recovers", async ({ page }) => {
  test.setTimeout(300_000);
  await page.route(/\.glb(\?|$)/, (r) => r.abort());
  await page.goto("strip.html");
  await page.locator("#menu button.primary").click();
  const error = page.locator("#boot .boot-error");
  await expect(error).toBeVisible({ timeout: 120_000 });
  await expect(error.locator(".files")).toContainText("Missing:");
  await expect(error.locator(".retry")).toBeVisible();
  expect(await app(page)).toMatchObject({ phase: "error", live: 0, canvases: 0, strip: false });

  // Main menu goes back cleanly; then the network returns and Try again starts the city.
  await error.locator(".tomenu").click();
  expect(await app(page)).toMatchObject({ phase: "menu", live: 0 });
  await page.locator("#menu button.primary").click();
  await expect(error).toBeVisible({ timeout: 120_000 });
  await page.unroute(/\.glb(\?|$)/);
  await error.locator(".retry").click();
  await playing(page);
  expect(await app(page)).toMatchObject({ phase: "playing", live: 1, canvases: 1, news: 1 });
});
