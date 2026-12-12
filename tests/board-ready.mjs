// Hosted fonts, the stills and the drawing runtime can finish at different times.
export async function boardReady(page) {
  await page.locator(".strand[data-engine=rive]").waitFor({ timeout: 60000 });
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
