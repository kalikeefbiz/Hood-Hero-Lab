import { test, expect } from "@playwright/test";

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
    await page.evaluate(async () => {
      const { session } = (window as any).__strip;
      session.advance(4000);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    });
    await page.waitForFunction(
      () => {
        const car = (window as any).__strip.scene.getObjectByName("Central Precinct transport");
        return car?.visible && car.children.length && car.position.x > 5 && car.position.x < 100;
      },
      null,
      { timeout: 120_000 },
    );
    await expect(dialog.locator('[data-police="book"]')).toHaveCount(0);
    await info.attach("transport", {
      body: await page.screenshot({ timeout: 120_000 }),
      contentType: "image/png",
    });
    // One ride runs its course, the other is skipped. Both reach the same booking.
    const skip = dialog.locator('[data-police="skip"]');
    await expect(skip).toBeVisible();
    if (scenario === "robbery-stop") await skip.evaluate((b: HTMLButtonElement) => b.click());
    else await page.evaluate(() => (window as any).__strip.session.advance(20000));
    const book = dialog.locator('[data-police="book"]');
    await expect(book).toBeVisible({ timeout: 120_000 });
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
    expect(errors).toEqual([]);
  });
}
