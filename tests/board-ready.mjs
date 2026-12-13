// Keep these flows reproducible even when the first board changes.
const example = new URL(process.env.STUDIO_URL || "http://127.0.0.1:5187");
example.searchParams.set("workspace", "sola");
export const solaURL = example.href;

// Hosted fonts, the stills and the drawing runtime can finish at different times.
export async function workspaceReady(page) {
  await page.locator(".strand[data-engine=rive]").waitFor({ timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
}

// The example is already open beside the loose work.
export async function boardReady(page) {
  await workspaceReady(page);
  await page.locator(".composition-tracks [data-id]").first().waitFor();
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
