import { test, expect } from "@playwright/test";
import north from "../src/strip/generated/northDoors.json" with { type: "json" };

const precinct = north.doors.find((d) => d.locationId === "downtown.precinct")!;

for (const scenario of ["player-stop", "robbery-stop"]) {
  test("the responding officer hands " + scenario + " to custody once", async ({ page }, info) => {
    test.setTimeout(1_200_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`strip.html?sandbox&scenario=${scenario}&crowd=0&sharp=0.65`);
    await page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 480_000 });
    // Allow dispatch time even on a slow software renderer.
    for (let i = 0; i < 2; i++) {
      await page.evaluate(async () => {
        const { session } = (window as any).__strip;
        session.advance(2500);
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
      });
    }
    const dialog = page.locator("dialog.police-stop[open]");
    await expect(dialog).toHaveAttribute("data-phase", "question", { timeout: 120_000 });
    const fits = () =>
      dialog.evaluate((el) => {
        const frame = el.getBoundingClientRect();
        const buttons = Array.from(el.querySelectorAll("button"));
        return (
          buttons.length === 3 &&
          buttons.every((b) => {
            const r = b.getBoundingClientRect();
            return (
              r.left >= frame.left && r.right <= frame.right && r.top >= frame.top && r.bottom <= frame.bottom
            );
          })
        );
      });
    expect(await fits()).toBe(true);
    await info.attach("question", {
      body: await page.screenshot({ timeout: 120_000 }),
      contentType: "image/png",
    });
    await page.setViewportSize({ width: 844, height: 390 });
    expect(await fits()).toBe(true);
    // Hit-test each newly rendered control in the page. The software GPU can spend
    // several seconds per frame while the rest of the city streams in.
    await page.evaluate(
      (actions) => {
        for (const action of actions) {
          const button = document.querySelector<HTMLButtonElement>(
            'dialog.police-stop[open] [data-police="' + action + '"]',
          );
          if (!button) throw new Error("Missing " + action);
          const r = button.getBoundingClientRect();
          if (document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) !== button)
            throw new Error("Covered button " + action);
          button.click();
        }
      },
      scenario === "player-stop" ? ["answer", "search", "ride"] : ["silent", "ride"],
    );
    // Exercise the actual game loop. Only the sandbox speed changes. Pause at
    // the first stretch of road for a stable shot even on a software renderer.
    await page.evaluate(() => (window as any).__strip.setSpeed(20));
    await page.waitForFunction(
      () => {
        const game = (window as any).__strip;
        const car = game.scene.getObjectByName("Central Precinct transport");
        if (!car?.visible || car.position.x <= 12) return false;
        game.setSpeed(0);
        return car.children.length > 0;
      },
      null,
      { timeout: 120_000 },
    );
    expect(
      await page.evaluate(() => {
        const { scene, walk, session } = (window as any).__strip;
        const car = scene.getObjectByName("Central Precinct transport");
        const p = walk.player(),
          patrol = session.state.police;
        const driver = patrol.officers.find((o: any) => o.id === patrol.calls[0].primary);
        return (
          car.position.x < 100 &&
          Math.hypot(p.x - car.position.x, p.z - car.position.z) < 0.5 &&
          Math.hypot(driver.x - p.x, driver.z - p.z) < 0.5 &&
          session.player.status === "active"
        );
      }),
    ).toBe(true);
    await expect(dialog.locator('[data-police="book"]')).toHaveCount(0);
    await info.attach("transport", {
      body: await page.screenshot({ timeout: 120_000 }),
      contentType: "image/png",
    });
    // One ride runs its course, the other is skipped. Both reach the same booking.
    const skip = dialog.locator('[data-police="skip"]');
    await expect(skip).toBeVisible();
    if (scenario === "robbery-stop") await skip.evaluate((b: HTMLButtonElement) => b.click());
    else await page.evaluate(() => (window as any).__strip.setSpeed(40));
    const book = dialog.locator('[data-police="book"]');
    await expect(book).toBeVisible({ timeout: 120_000 });
    await page.evaluate(() => (window as any).__strip.setSpeed(1));
    // The skip action updates the stop before the next city frame moves the camera.
    await page.waitForFunction(
      ({ x, z }) => {
        const { scene, walk } = (window as any).__strip;
        const car = scene.getObjectByName("Central Precinct transport");
        const p = walk.player();
        return car.visible && Math.hypot(p.x - x, p.z - z) < 10;
      },
      { x: precinct.x, z: precinct.z },
      { timeout: 120_000 },
    );
    await book.evaluate((b: HTMLButtonElement) => b.click());
    await expect(dialog).toHaveCount(0, { timeout: 120_000 });
    await expect(page.locator('.condition-card[data-kind="custody"]')).toBeVisible({ timeout: 120_000 });
    expect(
      await page.evaluate(() => {
        const s = (window as any).__strip.session.state;
        return [
          s.street.custody.filter((r: any) => r.character === s.playerId).length,
          s.police.calls[0].result,
          s.street.custody.find((r: any) => r.character === s.playerId)?.cause,
        ];
      }),
    ).toEqual([1, "booked", scenario === "player-stop" ? "witnessed violence" : "witnessed robbery"]);
    await page.waitForFunction(() => {
      const { walk, scene } = (window as any).__strip;
      const p = walk.player();
      return scene.children.some((o: any) => o.userData.file === "assets/downtown/downtown-3-1.glb" && o.visible) &&
        Math.hypot(p.x - 126, p.z - 38.6) < 0.35 &&
        !scene.getObjectByName("Central Precinct transport").visible;
    }, null, { timeout: 120_000 });
    await info.attach("holding", {
      body: await page.screenshot({ timeout: 120_000 }),
      contentType: "image/png",
    });
    const condition = page.locator(".condition:not([hidden])");
    await condition.locator('[data-condition="serve"]').evaluate((b: HTMLButtonElement) => b.click());
    await expect(condition.locator('[data-kind="released"]')).toBeVisible({ timeout: 120_000 });
    await condition.locator('[data-condition="street"]').evaluate((b: HTMLButtonElement) => b.click());
    await expect(condition).toHaveCount(0);
    const back = await page.evaluate(() => {
      const { scene, session, walk } = (window as any).__strip;
      const { x, z } = walk.player();
      return {
        x,
        z,
        status: session.player.status,
        driving: scene.getObjectByName("Central Precinct transport").visible,
        held: session.state.street.custody.some(
          (c: any) => c.character === session.player.id && c.status === "held",
        ),
      };
    });
    expect(back).toMatchObject({ driving: false, status: "active", held: false });
    expect(Math.hypot(back.x - precinct.x, back.z - precinct.z)).toBeLessThan(2);
    expect(errors).toEqual([]);
  });
}
