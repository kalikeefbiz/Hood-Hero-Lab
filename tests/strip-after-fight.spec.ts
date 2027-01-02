import { expect, test, type Page } from "@playwright/test";

// What is left of a fight must never keep the player from who the story sent them to (story/unfinished.ts).

const strip = <T, A = undefined>(page: Page, fn: (s: any, a: A) => T, arg?: A) => page.evaluate(`(${fn})(window.__strip, ${JSON.stringify(arg ?? null)})`) as Promise<T>;
async function enter(page: Page, query: string) {
  await page.goto(`strip.html?sandbox&block&crowd=8&set${query}`);
  await page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 180_000 });
  await strip(page, (s) => { s.renderer.render = () => {}; });
}
/** Have hands with whoever comes over on Lil Bit Lane, get pulled apart and walk off. */
async function fight(page: Page) {
  const mode = () => strip(page, (s) => s.street.mode);
  await strip(page, (s) => s.street.askNow());
  await expect.poll(mode, { timeout: 60_000 }).toBe("waiting");
  await page.evaluate(() => { Math.random = () => 0.9; });
  await page.getByRole("button", { name: /Back Street/ }).click();
  await page.getByRole("button", { name: "Put your hands up" }).click({ timeout: 20_000 });
  await strip(page, (s) => { s.street.fight.end = "broken-up"; });
  await page.getByRole("button", { name: "Walk off" }).click({ timeout: 20_000 });
  await expect.poll(mode).toBe("idle");
}

test("walk away from a fight and Imani still has the Talk button, with nothing left over it", async ({ page }) => {
  test.setTimeout(240_000);
  await enter(page, "&wall&came=fight");
  const tag = page.locator(".beef-tag"), call = page.locator(".beef-call"), prompt = page.locator("#prompt");
  await strip(page, (s) => s.walk.standNear(6, 2.4, 0, 0));
  await page.waitForTimeout(1500);
  await fight(page);
  await expect(tag).toBeVisible();
  await expect(call).toBeVisible();

  // Up by the memorial, ten metres off her: the fight is behind you.
  await strip(page, (s) => s.walk.standNear(16.5, -199, 0, Math.PI));
  await expect(tag).toBeHidden();
  await expect(call).toBeHidden();
  await strip(page, (s) => s.walk.standNear(16.3, -191.2, 0, Math.PI));
  await expect(prompt).toHaveText("Talk · Imani");
  await strip(page, (s) => { for (let i = 0; i < 500; i++) s.street.update(0.05); });
  expect(await strip(page, (s) => s.street.beef)).toBeNull();
  await prompt.click();
  await expect(page.getByRole("button", { name: "Give me the brush ($80)" })).toBeVisible();
});

test("who the story sent you to comes before somebody you aren't done with, even right beside them", async ({ page }) => {
  test.setTimeout(240_000);
  await enter(page, "&opening");
  await page.waitForTimeout(1500);
  const says = await strip(page, async (s) => {
    for (let i = 0; i < 100 && s.opening.arriving; i++) { s.opening.seek(99); await new Promise((r) => setTimeout(r, 200)); }
    document.querySelectorAll<HTMLElement>(".story button").forEach((b) => b.click());
    const id = s.opening.objective()?.characterId, n = id && s.sim.getNpc(id), crowd = s.sim.getStreetCrowd();
    if (!n) return { id, seen: [] };
    s.walk.standNear(n.x, n.z, 1.2);
    await new Promise((r) => setTimeout(r, 1500));
    const at = s.walk.player(), w = s.living.crowd.walkers.find((o: any) => crowd.canHold(o.id));
    if (!w) return { id, seen: ["nobody"] };
    s.street.owe({ id: w.id, name: "Kid from the block" }, "x");
    const seen: string[] = [];
    for (let i = 0; i < 12; i++) { crowd.hold(w.id, { x: at.x + 0.9, z: at.z, heading: 0, speed: 0, act: null }); await new Promise((r) => setTimeout(r, 150)); crowd.letGo(w.id, null); await new Promise((r) => setTimeout(r, 150)); seen.push(document.querySelector("#prompt")!.textContent!); }
    return { id, seen, story: document.querySelector(".story")?.textContent };
  });
  expect(says.seen.length).toBe(12);
  expect(says.seen.some((t) => /Stop them|Finish it|Walk them/.test(t))).toBe(false);
  expect(says.seen.every((t) => /Mega|Talk|Joker|Cuzzo/.test(t))).toBe(true);
});
