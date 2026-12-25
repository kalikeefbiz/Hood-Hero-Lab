import { test, expect } from "@playwright/test";

// Cruise night on strip.html?sandbox&cruise: ride out with Reggie, work the switches for the street, beat Ramirez, ride home.

test("cruise night: ride to Rio Gabriel, three rounds on the switches, get paid, ride back", async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto("strip.html?sandbox&cruise&crowd=0");
  await page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 180_000 });
  const strip = <T>(fn: (s: any) => T) => page.evaluate(`(${fn})(window.__strip)`) as Promise<T>;
  const stand = (x: number, z: number) => page.evaluate(([x, z]) => { const w = (window as any).__strip.walk; w.standNear(x, z, 0, Math.PI); w.turnTo(Math.PI); }, [x, z]);
  const objective = page.locator(".objective"), prompt = page.locator("#prompt"), box = page.locator(".switch-view");
  const night = () => strip((s) => s.session.state.neighbors?.cruise), cash = () => strip((s) => s.session.state.characters[s.session.state.playerId].wallet.clean);
  const arrived = () => expect(page.locator(".story-night")).toHaveCount(0, { timeout: 60_000 });

  await expect(objective).toContainText("Ride out with Reggie");
  await stand(-2.4, 94.6);
  await expect(prompt).toHaveText("Talk · Reggie");
  await prompt.click();
  await page.getByRole("button", { name: "Let’s ride" }).click();
  await expect(page.locator(".story-night")).toContainText("Cerveza Boulevard");
  await arrived();
  expect((await strip((s) => s.walk.player())).x).toBeGreaterThan(200);

  const before = await cash();
  for (const go of ["Hit it", "Make her walk", "Run it"]) {
    await stand(237, 10.9);
    await expect(prompt).toContainText("Take the switches");
    await prompt.click();
    await page.getByRole("button", { name: go, exact: true }).click();
    await expect(box.getByRole("button", { name: "Front" })).toBeVisible();
    // This machine draws a few frames a second, so the hits are given their moment instead of a finger.
    await page.evaluate(() => {
      const cruise = (window as any).__strip.opening.cruise;
      const hit = () => {
        const b = cruise.box;
        if (!b) return;
        b.hitter.round.notes.forEach((n: any, i: number) => { if (b.hitter.due(i) && b.time > n.t - 0.4) b.press(n.kind, n.t); });
        setTimeout(hit, 10);
      };
      hit();
    });
    await expect(box).toHaveCount(0, { timeout: 90_000 });
  }
  expect(await night()).toMatchObject({ status: "on", won: true, slams: 0 });

  await expect(objective).toContainText("See Reggie");
  await stand(235, 11.6);
  await expect(prompt).toHaveText("Talk · Reggie");
  await prompt.click();
  await page.getByRole("button", { name: "Take the $100" }).click();
  expect(await cash()).toBe(before + 100);
  await prompt.click();
  await page.getByRole("button", { name: "Take me home" }).click();
  await arrived();
  expect((await strip((s) => s.walk.player())).x).toBeLessThan(20);
  expect((await night()).status).toBe("done");
});
