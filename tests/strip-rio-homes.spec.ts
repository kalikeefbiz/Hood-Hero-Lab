import { test, expect, type Page } from "@playwright/test";

// Rio Gabriel's six homes (rio.homes, D1 #179) are walkable house anchors: standing at one offers
// its door, and opening it shows the engine's own view of that property. Throwaway sandbox only.

async function ready(page: Page) {
  await page.goto("strip.html?sandbox&dev");
  await page.waitForFunction(
    () => (window as any).__app?.phase === "playing" && !document.querySelector("#progress") && (window as any).__strip?.walk?.avatarLoaded(),
    null,
    { timeout: 180_000 },
  );
}

test("Rio Gabriel homes offer their doors and resolve through the location API", async ({ page }) => {
  test.setTimeout(300_000);
  await ready(page);
  for (const [id, street] of [["rio-home-01", "Santa Rosa St"], ["rio-home-05", "Lorena Rd"]] as const) {
    expect(await page.evaluate((id) => (window as any).__strip.dev.standAt(id), id)).toBe(true);
    await page.waitForFunction((id) => (window as any).__strip.walk.offered() === id, id, { timeout: 30_000 });
    const prompt = page.locator("#prompt");
    await expect(prompt).toBeVisible();
    await expect(prompt).toContainText(street);
    // The engine's view of the property, as the host queries it for this door.
    const view = await page.evaluate((id) => {
      const s = (window as any).__strip;
      const a = s.walk.player().nearby.find((n: any) => n.id === id);
      const v = s.session.query(a);
      return { error: v.error, property: v.property && { id: v.property.id, role: v.property.role, street: v.property.street } };
    }, id);
    expect(view.error).toBeNull();
    expect(view.property).toEqual({ id, role: id === "rio-home-01" ? "robbery" : "private", street });
  }
  await page.screenshot({ path: test.info().outputPath("rio-home.png") });
});
