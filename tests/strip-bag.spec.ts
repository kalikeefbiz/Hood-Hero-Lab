import { test, expect, type Page } from "@playwright/test";

const play = (page: Page) =>
  page.waitForFunction(() => (window as any).__app?.phase === "playing" && (window as any).__strip?.walk?.avatarLoaded(), null, { timeout: 180_000, polling: 50 });
const cells = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__strip.session.state, inv = s.characters[s.playerId].inventory;
    return inv.layout.map((id: string | null) => inv.slots.find((x: any) => x.id === id)?.itemId ?? null);
  });
const held = (page: Page, item: string) =>
  page.evaluate((item) => {
    const s = (window as any).__strip.session.state;
    return s.characters[s.playerId].inventory.slots.filter((x: any) => x.itemId === item).reduce((n: number, x: any) => n + x.quantity, 0);
  }, item);
/** The sandbox fight's player: a Law-19 and ammunition. Food goes in beside them. */
async function start(page: Page) {
  await page.goto("strip.html?sandbox&scenario=offensive");
  await play(page);
  await page.evaluate(() => (window as any).__strip.session.devApply((s: any) => {
    const c = s.characters[s.playerId];
    c.inventory.slots.push({ id: "slot-food", kind: "possession", itemId: "necessities", quantity: 2, provenance: "purchase" });
    c.possessions = c.inventory.slots.filter((x: any) => x.kind === "possession").flatMap((x: any) => Array(x.quantity).fill(x.itemId));
    c.stress = 40;
  }));
}

test("a phone: tap a thing into a quick slot, then eat and pull a gun from the street", async ({ page }) => {
  test.setTimeout(240_000);
  await start(page);
  await expect(page.locator(".qslot.full")).toHaveCount(0);
  // Every button in the row is big enough for a thumb and clear of the movement buttons.
  const bag = (await page.locator("#gear").boundingBox())!, jump = (await page.locator("#jump").boundingBox())!;
  expect(Math.min(bag.width, bag.height)).toBeGreaterThanOrEqual(44);
  expect(bag.y + bag.height).toBeLessThanOrEqual(jump.y);
  await page.locator("#gear").tap();
  await page.locator('.bag .cell[aria-label^="Groceries"]').tap();
  await page.locator('.bag [data-cell="1"]').tap();
  await page.locator('.bag .cell[aria-label^="Law-19"]').tap();
  await page.locator('.bag [data-cell="0"]').tap();
  expect((await cells(page)).slice(0, 2)).toEqual(["law-19", "necessities"]);
  await page.locator(".bag .close").tap();
  await page.locator('[data-quick="2"]').tap();
  expect(await held(page, "necessities")).toBe(1);
  await expect(page.locator(".exchange").first()).toContainText("Eaten");
  const drawn = () => page.evaluate(() => (window as any).__strip.session.firearmOf().drawn);
  const was = await drawn();
  await page.locator('[data-quick="1"]').tap();
  expect(await drawn()).toBe(!was);
  // The last one eaten leaves the slot.
  await page.locator('[data-quick="2"]').tap();
  await expect(page.locator(".qslot.full")).toHaveCount(1);
});

test("a keyboard: I opens the bag, dragging arranges it, and 1 to 5 use it", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1100, height: 700 });
  await start(page);
  await page.keyboard.press("i");
  const from = (await page.locator('.bag .cell[aria-label^="Groceries"]').boundingBox())!, to = (await page.locator('.bag [data-cell="3"]').boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(to.x + 20, to.y + 20, { steps: 5 });
  await expect(page.locator(".bag-ghost")).toBeVisible();
  await page.mouse.up();
  await expect(page.locator(".bag-ghost")).toHaveCount(0);
  expect((await cells(page))[3]).toBe("necessities");
  await page.keyboard.press("Escape");
  await expect(page.locator(".bag")).toBeHidden();
  await page.keyboard.press("4");
  expect(await held(page, "necessities")).toBe(1);
  // Throwing away asks once.
  await page.keyboard.press("i");
  await page.locator('.bag [data-cell="3"]').click();
  await page.locator('.bag [data-gear="drop"]').click();
  expect(await held(page, "necessities")).toBe(1);
  await page.locator('.bag [data-gear="drop"]').click();
  expect(await held(page, "necessities")).toBe(0);
});
