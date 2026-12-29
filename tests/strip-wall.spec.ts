import { test, expect } from "@playwright/test";

// The wall on strip.html?sandbox&wall: scrub the tag off the memorial, get off it when two of the Blips come by, put him
// back, answer Zaire, and what went up stays up. `stage` runs the scene's own clock ahead, because a software-rendered
// page draws a few frames a second.

test("fix the memorial by hand: step away when Imani says, answer Zaire, and the painting stays on the wall", async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto("strip.html?sandbox&wall&crowd=0");
  await page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 180_000 });
  const strip = <T>(fn: (s: any) => T) => page.evaluate(`(${fn})(window.__strip)`) as Promise<T>;
  const ahead = (seconds: number) => page.evaluate((n) => { for (let i = 0; i < n * 20; i++) (window as any).__strip.opening.stage(0.05); }, seconds);
  const stand = (x: number, z: number, heading: number) => page.evaluate(([x, z, h]) => { const w = (window as any).__strip.walk; w.standNear(x, z, 0, Math.PI); w.turnTo(h); }, [x, z, heading]);
  /** Drag across the part of the wall on screen, row by row, with whatever is in hand. */
  const cover = (x0 = 0, x1 = 1024, y0 = 180, y1 = 600, step = 22) => page.evaluate(([x0, x1, y0, y1, step]) => {
    const c = document.querySelector<HTMLCanvasElement>(".wall-view canvas")!, r = c.getBoundingClientRect(), z = r.height / 694, across = r.width / z;
    const pan = document.querySelector<HTMLElement>(".wall-view .side.right")!.hidden ? 1024 - across : 0, from = Math.max(x0, pan), to = Math.min(x1, pan + across);
    const send = (type: string, x: number, y: number) => c.dispatchEvent(new PointerEvent(type, { pointerId: 7, clientX: r.left + (x - pan) * z, clientY: r.top + y * z, bubbles: true }));
    for (let y = y0; y < y1; y += step) { send("pointerdown", from, y); for (let x = from; x < to; x += 14) send("pointermove", x, y); send("pointerup", to, y); }
  }, [x0, x1, y0, y1, step]);
  const objective = page.locator(".objective"), prompt = page.locator("#prompt"), view = page.locator(".wall-view"), wall = () => strip((s) => s.session.state.neighbors?.wall);
  const other = async (name: string) => { await view.getByRole("button", { name }).click(); await page.waitForTimeout(1200); };
  const cash = () => strip((s) => s.session.state.characters[s.session.state.playerId].wallet.clean);

  await stand(16.3, -190, 0);
  await expect(prompt).toHaveText("Talk · Imani");
  await prompt.click();
  await page.getByRole("button", { name: "Give me the brush ($80)" }).click();
  await expect(objective).toContainText("Fix the wall");

  // The tag has to come off before paint goes on.
  await stand(16.6, -197, Math.PI / 2);
  await expect(prompt).toHaveText("Scrub it off", { timeout: 20_000 });
  await expect(async () => { if (!(await view.isVisible())) await prompt.click(); await expect(view).toBeVisible({ timeout: 1000 }); }).toPass({ timeout: 30_000 });
  await expect(view.getByRole("button", { name: "White", exact: true })).toBeDisabled();
  await cover();
  await other("The wing");
  await cover();
  await expect(view).toContainText("Somebody’s coming");
  await view.getByRole("button", { name: "Step off the wall" }).click();
  await expect(objective).toContainText("Get off the wall");

  // Standing down the block, nobody thinks anything of it.
  await stand(16, -182, 0);
  await ahead(50);
  expect(await wall()).toMatchObject({ status: "fixing", passes: 1, seen: 0 });

  // Standing right at the wall the second time, they do.
  await strip((s) => s.session.wall({ passed: { saw: true, tag: ["te1m7m8m7m"] } }));
  expect(await wall()).toMatchObject({ passes: 2, seen: 1 });
  await stand(16.6, -197, Math.PI / 2);
  await expect(prompt).toHaveText("Keep painting");
  await prompt.click();
  await expect(view).toBeVisible();
  await cover();
  await other("The wing");
  await cover();
  await view.getByRole("button", { name: "White", exact: true }).click();
  await cover(560, 1024);
  await view.getByRole("button", { name: "Grey" }).click();
  await cover(515, 552, 260, 400);
  await other("His side");
  await cover(0, 380, 350, 560);
  await view.getByRole("button", { name: "Brown" }).click();
  await cover(215, 490, 290, 345, 14);
  await expect(view).toContainText("He’s back");
  await view.getByRole("button", { name: "That’s him" }).click();
  await expect(objective).toContainText("Zaire wants a word");

  await ahead(20);
  await stand(15.2, -202.5, Math.PI);
  await expect(prompt).toHaveText("Talk · Zaire");
  await prompt.click();
  await page.getByRole("button", { name: "Put his name up" }).click();
  await stand(16.6, -197, Math.PI / 2);
  await expect(prompt).toHaveText("Add something");
  await prompt.click();
  await view.getByRole("button", { name: "Gold" }).click();
  await cover(60, 160, 60, 90, 20);
  await view.getByRole("button", { name: "Leave it like that" }).click();

  const had = await cash();
  await stand(16.3, -190, 0);
  await expect(prompt).toHaveText("Talk · Imani");
  await prompt.click();
  await expect(page.locator(".story-talk")).toContainText("Who is Reem?");
  await page.getByRole("button", { name: "He was nineteen" }).click();
  const end = await wall();
  expect(end).toMatchObject({ status: "done", name: true, seen: 1 });
  expect(end.marks.some((m: string) => m[0] === "2")).toBe(true);
  expect(await cash()).toBe(had + 65);
  // Still there with the job over.
  await stand(8, -197, Math.PI / 2);
  await ahead(2);
  expect(await strip((s) => Boolean(s.scene.getObjectByName("memorial-wall")))).toBe(true);
});
