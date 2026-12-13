// Keep these flows reproducible even when the first board changes.
const example = new URL(process.env.STUDIO_URL || "http://127.0.0.1:5187");
example.searchParams.set("workspace", "sola");
export const solaURL = example.href;

// Hosted fonts, the stills and the drawing runtime can finish at different times.
export async function workspaceReady(page) {
  await page.locator(".strand[data-engine=rive]").waitFor({ timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
}

// Existing editing checks start inside the example asset.
export async function boardReady(page) {
  await workspaceReady(page);
  const example = page.locator('[data-ref="a1"]');
  if (
    (await example.count()) &&
    !(await page.locator("[data-section]").count())
  ) {
    await example.dblclick();
    await page.locator("[data-section=shots]").waitFor();
    await page.waitForFunction(() => !document.documentElement.dataset.travel);
  }
  await page.evaluate(async () => {
    const stills = new Image();
    stills.src = "/sola.png";
    await Promise.all([
      stills.decode(),
      document.fonts.ready,
      ...Array.from(document.querySelectorAll(".clip-poster"), (image) =>
        image.decode(),
      ),
    ]);
  });
}
