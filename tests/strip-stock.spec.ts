import { test, expect } from "@playwright/test";

// Ms. Tonya's missing stock on strip.html?sandbox&stock: take the job, watch the door, follow J-Money unseen, decide.
// `stage` runs the scene's own clock ahead, because a software-rendered page draws a few frames a second.

test("follow J-Money: crowding him gets you spotted, hanging back gets you to the yard, and it settles with Ms. Tonya", async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto("strip.html?sandbox&stock&crowd=0");
  await page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 180_000 });
  const strip = <T>(fn: (s: any) => T) => page.evaluate(`(${fn})(window.__strip)`) as Promise<T>;
  const ahead = (seconds: number) => page.evaluate((n) => { for (let i = 0; i < n * 20; i++) (window as any).__strip.opening.stage(0.05); }, seconds);
  const stand = (x: number, z: number) => page.evaluate(([x, z]) => (window as any).__strip.walk.standNear(x, z, 0, Math.PI), [x, z]);
  /** Walk in his footsteps this many metres back, stopping whenever he does, until he gets there or it ends. */
  const follow = (back: number) => page.evaluate((back) => {
    const s = (window as any).__strip, set = s.opening.stock.set, path = [[-7, 58.3]];
    for (let i = 0; i < 9000 && set.tail && set.phase === "tailing" && set.tail.doing !== "arrived"; i++) {
      const t = set.tail;
      path.push([t.x, t.z]);
      if (t.doing === "walking") {
        let k = path.length - 1, d = 0;
        while (k > 0 && d < back) { d += Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]); k--; }
        s.walk.standNear(path[k][0], path[k][1], 0, Math.PI);
      }
      s.opening.stage(0.05);
    }
  }, back);
  const objective = page.locator(".objective"), prompt = page.locator("#prompt"), stock = () => strip((s) => s.session.state.neighbors?.stock);

  await stand(-5.2, 48);
  await expect(prompt).toHaveText("Talk · Ms. Tonya");
  await prompt.click();
  await page.getByRole("button", { name: "I got you ($80)" }).click();
  await expect(objective).toContainText("Post up across the street");

  // Right on his heels.
  await stand(-7, 58.3);
  await ahead(1);
  await expect(objective).toContainText("Watch the door");
  await ahead(20);
  await expect(objective).toContainText("Follow him");
  await expect(page.locator(".tail-gauge")).toBeVisible();
  await follow(3);
  expect((await stock()).blown).toBe(1);
  await page.evaluate(() => { const o = (window as any).__strip.opening; for (let i = 0; i < 400 && o.stock.set.phase === "running"; i++) o.stage(0.05); });
  await expect(objective).toContainText("He saw you");

  // Let him walk off.
  await stand(-7, 58.3);
  await ahead(21);
  await expect(objective).toContainText("Follow him");
  await page.evaluate(() => { const o = (window as any).__strip.opening; for (let i = 0; i < 2000 && o.stock.set.phase === "tailing"; i++) o.stage(0.05); });
  await expect(objective).toContainText("You lost him");
  expect((await stock()).blown).toBe(1);

  // Hanging back.
  await stand(-7, 58.3);
  await ahead(21);
  await follow(13);
  await ahead(3);
  await expect(objective).toContainText("It’s J-Money");
  expect((await stock()).status).toBe("found");
  await stand(-32.4, -80.4);
  await expect(prompt).toHaveText("Talk · J-Money");
  await prompt.click();
  await page.getByRole("button", { name: "It needs to go back" }).click();
  await page.getByRole("button", { name: /granny/ }).click();
  await expect(objective).toContainText("Go see Ms. Tonya");

  const cash = await strip((s) => s.session.state.characters[s.session.state.playerId].wallet.clean);
  await stand(-5.2, 48);
  await expect(prompt).toHaveText("Talk · Ms. Tonya");
  await prompt.click();
  await page.getByRole("button", { name: "It’ll be back by morning" }).click();
  expect(await stock()).toMatchObject({ status: "done", outcome: "returned", blown: 1 });
  expect(await strip((s) => s.session.state.characters[s.session.state.playerId].wallet.clean)).toBe(cash + 65);
  await expect(objective).toContainText("See Cuzzo about a pack");
});
