import { test, expect, type Page } from "@playwright/test";

// The player's moves in the real city, through the on-screen buttons, at the review spot on Lil Bit Lane
// (?sandbox&moves): vault a yard fence, climb the vacant lot's tall one, take cover behind a car.
// Where moves can happen and how the body meets the rail are unit tested (playerMoves.test.ts).

async function ready(page: Page) {
  await page.goto("strip.html?sandbox&moves");
  await page.waitForFunction(() => (window as any).__app?.phase === "playing" && (window as any).__strip?.walk?.avatarLoaded(), null, { timeout: 180_000 });
}
const at = (page: Page) => page.evaluate(() => {
  const p = (window as any).__strip.walk.player();
  return { x: p.x, z: p.z, action: p.action?.move.kind ?? null, crouched: p.crouched, cover: p.cover?.id ?? null };
});
/** Stand here, facing north. */
const stand = (page: Page, x: number, z: number) => page.evaluate(([x, z]) => {
  const w = (window as any).__strip.walk;
  w.standNear(x, z, 0.01);
  w.turnTo(Math.PI);
}, [x, z]);

for (const [name, x, label] of [["vaults a yard fence", -30.5, "Vault"], ["climbs the vacant lot's fence", -36, "Climb"]] as const) {
  test(`${name} from the jump button`, async ({ page }) => {
    test.setTimeout(240_000);
    await ready(page);
    await stand(page, x, 1);
    await expect(page.locator("#jump")).toHaveText(label);
    await page.locator("#jump").tap();
    await expect.poll(async () => (await at(page)).action).toBe(label.toLowerCase());
    await expect.poll(async () => (await at(page)).action, { timeout: 20_000 }).toBeNull();
    expect((await at(page)).z).toBeLessThan(-0.6); // the far side
  });
}

test("takes cover behind the car, and the jump button jumps in the open", async ({ page }) => {
  test.setTimeout(240_000);
  await ready(page);
  await stand(page, -30, 5.7);
  await expect(page.locator("#crouch")).toHaveText("Cover");
  await page.locator("#crouch").tap();
  await expect.poll(async () => (await at(page)).cover).toBe("review-car");
  await page.locator("#crouch").tap();
  expect(await at(page)).toMatchObject({ crouched: false, cover: null });
  await stand(page, -26, 9);
  await expect(page.locator("#jump")).toHaveText("Jump");
  await page.locator("#jump").tap();
  await expect.poll(async () => (await at(page)).action).toBe("jump");
});
