import { test, expect } from "@playwright/test";

// Sidewalk cuts on strip.html?sandbox&cuts: take the clippers, line three heads up by hand, and mess the last one up.

test("cut three heads outside Unc Ray’s: a steady line pays, a wild one puts a hat on Boogie", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("strip.html?sandbox&cuts&crowd=0");
  await page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 180_000 });
  const strip = <T>(fn: (s: any) => T) => page.evaluate(`(${fn})(window.__strip)`) as Promise<T>;
  const stand = (x: number, z: number) => page.evaluate(([x, z]) => { const w = (window as any).__strip.walk; w.standNear(x, z, 0, Math.PI); w.turnTo(Math.PI); }, [x, z]);
  const objective = page.locator(".objective"), prompt = page.locator("#prompt"), chair = page.locator(".chair-view");
  const cuts = () => strip((s) => s.session.state.neighbors?.cuts), cash = () => strip((s) => s.session.state.characters[s.session.state.playerId].wallet.clean);

  await expect(objective).toContainText("Help Unc Ray");
  await stand(-22.2, 48.2);
  await expect(prompt).toHaveText("Talk · Unc Ray");
  await prompt.click();
  await page.getByRole("button", { name: "Give me the clippers" }).click();
  const before = await cash();

  /** Sit them down and drag along the line, this many picture pixels past it. */
  const cut = async (name: string, ahead: 1 | -1, past = 0) => {
    await stand(-20.2, 48.9);
    await expect(prompt).toHaveText(`Cut · ${name}`);
    await prompt.click();
    await page.getByRole("button", { name: "Sit back" }).click();
    await expect(chair.getByText(/drag along it/)).toBeVisible();
    await expect(chair.getByRole("button", { name: "All done" })).toBeDisabled();
    const path = await page.evaluate(([ahead, past]) => {
      const r = document.querySelector(".chair-view canvas")!.getBoundingClientRect(), k = r.width / 780;
      return (window as any).__strip.opening.cuts.line.spots.map((s: any) => [r.left + (s.x + s.nx * past) * k, (s.y + s.ny * past + ahead * 118) * k]);
    }, [ahead, past]);
    let last: number[] | null = null;
    for (let i = 0; i < path.length; i += 3) {
      const [x, y] = path[i];
      // Lift between two lines, as anybody would.
      if (!last || Math.hypot(x - last[0], y - last[1]) > 40) { await page.mouse.up(); await page.mouse.move(x, y); await page.mouse.down(); }
      else await page.mouse.move(x, y);
      await page.waitForTimeout(40);
      last = [x, y];
    }
    await page.mouse.up();
    await chair.getByRole("button", { name: "All done" }).click();
    await expect(chair.getByRole("heading")).toBeVisible();
    await chair.getByRole("button", { name: "Take the cape off" }).click();
    await expect(chair).toHaveCount(0);
  };
  await cut("Mr. Lewis", 1);
  await cut("Big Riq", -1);
  const paid = await cash();
  expect(paid).toBeGreaterThan(before);
  await cut("Boogie", 1, 46);
  expect((await cuts()).scores.boogie).toBeLessThan(40);
  expect((await cuts()).hatUntil).toBeGreaterThan(0);
  expect(await cash()).toBe(paid);

  await expect(objective).toContainText("See Unc Ray");
  await stand(-22.2, 48.2);
  await expect(prompt).toHaveText("Talk · Unc Ray");
  await prompt.click();
  await page.getByRole("button", { name: /Unc$/ }).click();
  expect((await cuts()).status).toBe("done");
});
