import { expect, test } from "@playwright/test";

test("Quanny's refusal shows the words the player heard", async ({ page }) => {
  // Mount the production place card in a fresh sandbox with verified Quanny presence.
  // The card and game commands are real. The sandbox fixture skips world rendering.
  await page.route("**/strip.html?conversation-test", route => route.fulfill({
    contentType: "text/html",
    body: '<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/src/strip/strip.css">',
  }));
  await page.goto("strip.html?conversation-test");
  await page.evaluate(async () => {
    const sessionModule = "/src/strip/previewSession.ts";
    const panelModule = "/src/strip/placePanel.ts";
    const anchorsModule = "/src/strip/anchors.ts";
    const [{ PreviewSession }, { PlacePanel }, { anchorById }] = await Promise.all([
      import(sessionModule), import(panelModule), import(anchorsModule),
    ]);
    const peopleAt = () => ["quanny"];
    const session = new PreviewSession({ peopleAt });
    const anchor = anchorById("reservoir.lil-jays");
    session.arrive(anchor);
    new PlacePanel({ session, peopleAt, onClose() {} }).show(anchor);
  });

  const card = page.locator(".place");
  await expect(card.locator("h2")).toHaveText("Lil Jay's Market");
  await card.getByRole("button", { name: /This Big BB/ }).tap();
  await expect(card.locator(".result")).toContainText("He turns his back");
  await expect(card.locator(".result")).not.toContainText("recognized a false Blocc Boys claim");
  await expect(card.locator(".act[data-target=necessities]")).toBeVisible();
});
