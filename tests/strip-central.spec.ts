import { expect, test } from "@playwright/test";

test("walk through Central, change the cruiser roof kit and return after streaming", async ({
  page,
}, info) => {
  test.setTimeout(1_200_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("strip.html?sandbox&precinct&crowd=0&sharp=0.75");
  await page.waitForFunction(
    () => {
      const s = (window as any).__strip;
      return (
        (window as any).__app?.phase === "playing" &&
        s?.scene.getObjectByName("Central motor pool")
      );
    },
    null,
    { timeout: 480000 },
  );
  async function shot(name: string) {
    await page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    });
    await info.attach(name, {
      body: await page.screenshot({ timeout: 120000 }),
      contentType: "image/png",
    });
  }
  const stand = (x: number, z: number, heading = 0) =>
    page.evaluate(
      ([x, z, heading]) => {
        const { walk } = (window as any).__strip;
        walk.stepTo({ x, z, heading });
        walk.turnTo(heading);
      },
      [x, z, heading],
    );
  await shot("Central from the street");
  // Keyboard and touch feed the same collision controller. Enter on foot.
  await stand(127.55, 19.45);
  await page.keyboard.down("w");
  await page.waitForFunction(
    () => (window as any).__strip.walk.player().z > 21.7,
    null,
    { timeout: 240000 },
  );
  await page.keyboard.up("w");
  await page.waitForFunction(
    () =>
      (window as any).__strip.scene.getObjectByName("npc:central:records")
        ?.children.length,
    null,
    { timeout: 200000 },
  );
  await stand(129, 22.58, 0.7);
  await shot("Lobby");
  await stand(129, 29);
  await page.waitForFunction(
    () =>
      (window as any).__strip.scene.getObjectByName("npc:central:guard")
        ?.children.length,
    null,
    { timeout: 120000 },
  );
  await shot("Booking and holding");
  await stand(136.9, 30, Math.PI / 2);
  await shot("Interview wing");
  await stand(139, 35.1, 0);
  await shot("Evidence");
  await stand(121.18, 23.8, -0.9);
  await shot("Chief");
  await stand(130.45, 21.38, Math.PI);
  await page.keyboard.down("w");
  await page.waitForFunction(
    () => (window as any).__strip.walk.player().z < 19.7,
    null,
    { timeout: 180000 },
  );
  await page.keyboard.up("w");
  await stand(118.3, 15.6, 0.5);
  const kit = page.locator(".roof-kit");
  await expect(kit).toBeVisible({ timeout: 120000 });
  const roof = () =>
    page.evaluate(
      () =>
        !!(window as any).__strip.scene
          .getObjectByName("Central motor pool")
          ?.getObjectByName("Removable light bar"),
    );
  expect(await roof()).toBe(false);
  expect(await kit.evaluate((button) => {
    const b = button.getBoundingClientRect();
    return [b.left + 5, b.right - 5].every(x => document.elementFromPoint(x, b.top + b.height / 2) === button)
      && [...document.querySelectorAll("#moves button")].every(move => {
        const m = move.getBoundingClientRect();
        return m.bottom <= b.top || m.top >= b.bottom || m.left >= b.right || m.right <= b.left;
      });
  })).toBe(true);
  await kit.evaluate((b: HTMLButtonElement) => b.click());
  expect(await roof()).toBe(true);
  await shot("Equipped");
  await kit.evaluate((b: HTMLButtonElement) => b.click());
  expect(await roof()).toBe(false);
  await stand(0, 3);
  await page.waitForFunction(
    () => !(window as any).__strip.scene.getObjectByName("Central Precinct"),
    null,
    { timeout: 120000 },
  );
  await stand(129, 12.7);
  await page.waitForFunction(
    () => (window as any).__strip.scene.getObjectByName("Central motor pool"),
    null,
    { timeout: 120000 },
  );
  await page.evaluate(() => (window as any).__strip.setMode("night"));
  await shot("Central at night");
  expect(errors).toEqual([]);
});
