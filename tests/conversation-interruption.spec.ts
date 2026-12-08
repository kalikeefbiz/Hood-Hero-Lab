import { expect, test } from "@playwright/test";

test("the place card shows observed harm without announcing closeness", async ({ page }) => {
  await page.route("**/strip.html?interruption-test", route => route.fulfill({
    contentType: "text/html",
    body: '<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/src/strip/strip.css">',
  }));
  await page.goto("strip.html?interruption-test");
  await page.evaluate(async () => {
    const modules = [
      "/src/strip/previewSession.ts",
      "/src/strip/placePanel.ts",
      "/src/strip/anchors.ts",
      "/src/tests/conversationInterruptionFixture.ts",
    ];
    const [{ PreviewSession }, { PlacePanel }, { anchorById }, fixture] =
      await Promise.all(modules.map(path => import(path)));
    const { state } = fixture.interruptionFixture();
    const peopleAt = () => [fixture.targetId];
    const session = new PreviewSession({ peopleAt });
    session.state = state;
    new PlacePanel({ session, peopleAt, onClose() {} }).show(anchorById(fixture.locationId));
  });

  const card = page.locator(".place");
  await card.locator('.act[data-command="contact"][data-target="ty-ty"]').tap();
  await expect(card.locator(".result")).toContainText(/shooting|assault/i);
  await expect(card.locator(".result")).not.toContainText("You’re getting closer.");
});
