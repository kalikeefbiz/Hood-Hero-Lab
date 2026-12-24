import { test, expect, type Page } from "@playwright/test";

// The player's workshop (src/strip/workshop): in through the alley door, a crate of raw goods carried,
// worked and packed by hand, and out again with something to sell. Throwaway sandbox campaigns only.

async function ready(page: Page, query: string) {
  await page.goto(`strip.html${query}`);
  await page.waitForFunction(() => (window as any).__app?.phase === "playing" && (window as any).__strip?.walk?.avatarLoaded(), null, { timeout: 90_000 });
}
const prompt = (page: Page) => page.locator("#shop-prompt");
const goTo = (page: Page, spot: string) => page.evaluate((id) => (window as any).__strip.workshop.standAt(id), spot);
const wait = (page: Page, ms: number) => page.evaluate((n) => (window as any).__strip.session.advance(n), ms);
const shop = (page: Page) => page.evaluate(() => (window as any).__strip.session.state.workshop);

/** Plays the open hands-on card well: holds or taps its button when the gauge says so. */
async function playWell(page: Page) {
  await expect(page.locator(".handson")).toBeVisible();
  const button = (await page.locator(".handson .work").boundingBox())!;
  expect(button.height).toBeGreaterThanOrEqual(44);
  await page.evaluate(() => new Promise<void>((done) => {
    const step = () => {
      const g = (window as any).__strip.workshop.gauge, b = document.querySelector<HTMLButtonElement>(".handson .work");
      if (!g || !b) return done();
      const send = (type: string) => b.dispatchEvent(new PointerEvent(type, { pointerId: 1, bubbles: true }));
      if (b.textContent!.includes("stir")) send(g.value < g.centre ? "pointerdown" : "pointerup");
      else if (!g.waiting && Math.abs(g.value - g.centre) < g.half * 0.6) send("pointerdown");
      requestAnimationFrame(step);
    };
    step();
  }));
}

test("makes a batch of Pink Magic by hand and leaves with it", async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await ready(page, "?sandbox&crowd=0&workshop");
  const ap = await page.evaluate(() => (window as any).__strip.session.state.ap);
  await expect(prompt(page)).toHaveText("Go in · Your workshop");
  await prompt(page).click();
  await expect(page.locator("body")).toHaveClass(/indoors/);

  await goTo(page, "board");
  await prompt(page).click();
  const order = page.locator(".place.shop .act", { hasText: "Raw pink rock" });
  await order.click();
  await page.locator(".place.shop .close").click();
  await goTo(page, "mat");
  await expect(prompt(page)).toContainText("Crate arriving");
  await wait(page, 41_000);
  await expect(prompt(page)).toHaveText("Pick up · Raw pink rock");
  await prompt(page).click();
  expect(await page.evaluate(() => (window as any).__strip.walk.player().carrying)).not.toBeNull();

  // It can't skip the mixing table, and it can't leave the building raw.
  await goTo(page, "bench");
  await expect(prompt(page)).toBeDisabled();
  await goTo(page, "door");
  await expect(prompt(page)).toBeDisabled();
  await goTo(page, "table");
  await prompt(page).click();
  // A real press on the button stirs, and letting go slows down.
  const gauge = () => page.evaluate(() => (window as any).__strip.workshop.gauge.value);
  const stir = (await page.locator(".handson .work").boundingBox())!;
  await page.mouse.move(stir.x + stir.width / 2, stir.y + stir.height / 2);
  await page.mouse.down();
  await expect.poll(gauge).toBeGreaterThan(0.5);
  await page.mouse.up();
  await expect.poll(gauge).toBeLessThan(0.3);
  await playWell(page);
  await expect(prompt(page)).toHaveText("Pick up · Tray of Pink Magic");
  await prompt(page).click();
  await goTo(page, "bench");
  await prompt(page).click();
  await playWell(page);

  const [pack] = (await shop(page)).shelf;
  expect(pack).toMatchObject({ product: "nightgoods" });
  await goTo(page, "shelf");
  await prompt(page).click();
  await page.locator(".place.shop .act").first().click();
  expect(await page.evaluate(() => (window as any).__strip.session.state.street.lots.at(-1))).toMatchObject({ category: "nightgoods", remaining: pack.units, quality: pack.quality });
  await goTo(page, "door");
  await expect(prompt(page)).toHaveText("Go outside");
  await prompt(page).click();
  await expect(page.locator("body")).not.toHaveClass(/indoors/);
  expect(await page.evaluate(() => (window as any).__strip.session.state.ap)).toBe(ap);
  expect(errors).toEqual([]);
});

test("the door is for rent, and says what has to come first", async ({ page }) => {
  await ready(page, "?sandbox&crowd=0&at=reservoir.warehouse");
  await page.evaluate(() => (window as any).__strip.walk.standAt({ x: -31.92, z: 86.2, facing: Math.PI / 2 }));
  await expect(prompt(page)).toHaveText("Workshop · for rent");
  await prompt(page).click();
  const rent = page.locator(".place.shop .act");
  await expect(rent).toBeDisabled();
  await expect(rent.locator(".why")).toContainText("Cuzzo");
  await page.locator(".place.shop .close").click();
  await page.evaluate(() => (window as any).__strip.session.devApply((s: any) => { Object.assign(s.streetLife, { decision: "decline", lesson: "complete", workEvent: "test" }); }));
  await prompt(page).click();
  await rent.click();
  await expect(page.locator("body")).toHaveClass(/indoors/);
  expect(await shop(page)).toMatchObject({ stations: { table: 1 } });
});
