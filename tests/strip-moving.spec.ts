import { test, expect, type Page } from "@playwright/test";

// Flacco's uncle's move on strip.html?sandbox&move: grab, load, toss, break, get paid, and the truck leaves.
// `stage` runs the job's own clock ahead, because a software-rendered page draws a few frames a second.

test("load Unc’s truck by hand: placing is safe, a miss costs you both, and he pays and drives off", async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto("strip.html?sandbox&move&crowd=0");
  await page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 180_000 });
  const strip = <T>(fn: (s: any) => T) => page.evaluate(`(${fn})(window.__strip)`) as Promise<T>;
  const ahead = (seconds: number) => page.evaluate((n) => { for (let i = 0; i < n * 20; i++) (window as any).__strip.opening.stage(0.05); }, seconds);
  const stand = (x: number, z: number, heading: number) => page.evaluate(([x, z, h]) => { const w = (window as any).__strip.walk; w.standNear(x, z + 1, 1, Math.PI); w.turnTo(h); }, [x, z, heading]);
  const objective = page.locator(".objective"), prompt = page.locator("#prompt"), buttons = page.locator("body");
  const grab = async (p: Page) => {
    const t = await strip((s) => s.opening.moving.set.things().find((t: any) => t.at === "ground"));
    if (!t) return null;
    await stand(t.x + 0.5, t.z, -Math.PI / 2);
    await expect(prompt).toContainText("Grab");
    await prompt.click();
    return t.id as string;
  };

  await expect(objective).toContainText("Load Unc’s truck: 0 of 12");
  const cash = await strip((s) => s.session.state.characters[s.session.state.playerId].wallet.clean);

  // Set in the truck: whole.
  await grab(page);
  await expect(buttons.getByRole("button", { name: "Set down" })).toBeVisible();
  await stand(127, 254.05, Math.PI / 2);
  await expect(prompt).toHaveText("Load it");
  await prompt.click();
  await ahead(1);
  await expect(objective).toContainText("1 of 12");
  await expect(objective).toContainText("$120 each");

  // Sturdy, thrown at the open street instead: broken, once.
  await strip((s) => { const w = s.walk, t = s.opening.moving.set.things().find((t: any) => t.id === "books"); w.standNear(t.x + 0.5, t.z + 1, 1, Math.PI); w.turnTo(-Math.PI / 2); });
  await expect(prompt).toContainText("Box of books");
  await prompt.click();
  await stand(118, 254.05, -Math.PI / 2);
  await page.getByRole("button", { name: "Toss" }).click();
  await ahead(1);
  await expect(objective).toContainText("1 broken. You’re both down to $110");

  // Flacco does his part once you're there, and you do the rest.
  await expect(async () => {
    await ahead(3);
    if (await grab(page)) { await stand(127, 254.05, Math.PI / 2); await expect(prompt).toHaveText("Load it"); await prompt.click(); await ahead(1); }
    await expect(objective).toContainText("Get your money from Unc", { timeout: 300 });
  }).toPass({ timeout: 200_000, intervals: [50] });
  expect(await strip((s) => Object.values(s.session.state.streetLife.move.items).filter((i: any) => i.loadedBy === "flacco").length)).toBeGreaterThan(0);

  await stand(129.2, 257.6, Math.PI);
  await expect(prompt).toHaveText("Get paid · $110");
  await prompt.click();
  expect(await strip((s) => s.session.state.characters[s.session.state.playerId].wallet.clean)).toBe(cash + 110);
  await expect(objective).toContainText("See Cuzzo about a pack");
  await ahead(40);
  await expect.poll(() => strip((s) => s.opening.moving.set)).toBeNull();
  // Then Cuzzo texts, and the story picks up from there.
  await expect(page.locator(".phone")).toContainText("Come see me about a pack");
  await page.locator(".phone .go").click();
  await expect(objective).toContainText("See Cuzzo about a pack");
});
