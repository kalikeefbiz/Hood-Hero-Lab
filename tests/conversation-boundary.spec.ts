import { expect, test } from "@playwright/test";

test("Quanny's refusal shows the words the player heard", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("strip.html?select");
  await page.waitForFunction(() => !document.querySelector("#progress"), null, { timeout: 120_000 });
  await page.locator("#places").tap();
  await page.locator('.places .pick[data-anchor="reservoir.lil-jays"]').tap();

  const card = page.locator(".place");
  await expect(card.locator("h2")).toHaveText("Lil Jay's Market");
  await card.getByRole("button", { name: /This Big BB/ }).tap();
  await expect(card.locator(".result")).toContainText("He turns his back");
  await expect(card.locator(".result")).not.toContainText("recognized a false Blocc Boys claim");
  await expect(card.locator(".act[data-target=necessities]")).toBeVisible();
});
