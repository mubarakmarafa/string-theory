import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { author, readCatalog } from "../server/authoring.mjs";
import { validScene } from "../server/scene.mjs";
import { workspaceReady } from "./board-ready.mjs";

// Exercise cancellation and recovery in the real dialog. The only simulated
// decision is the set of takes in the draft, so this never spends a live call.
const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: "chromium" });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 760 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(6000);
  const errors = [],
    turns = [];
  const dialog = page.getByRole("dialog");
  const button = (name, root = page) =>
    root.getByRole("button", { name, exact: true });
  const card = (id) => page.locator('[data-id="' + id + '"]');
  page.on("pageerror", (e) => errors.push(e.message));
  let resume;
  const hold = new Promise((resolve) => {
    resume = resolve;
  });
  await page.route("**/api/studio", async (route) => {
    const input = route.request().postDataJSON();
    if (input.action === "status")
      return route.fulfill({ json: { access: "open" } });
    if (input.action !== "direct" || !input.brief || !validScene(input)) {
      errors.push(input.action + " was not an expected draft request");
      return route.abort();
    }
    turns.push(input);
    if (turns.length === 1) await hold;
    if (turns.length === 2)
      return route.fulfill({
        status: 503,
        json: { error: "Try the draft again." },
      });
    const draft = {
      name: "A suggested title",
      description: "A silent cut",
      shots: [0, 2, 3].map((image) => ({
        source: "a1_shot" + (image + 1),
        image,
        duration: 5,
        sourceMuted: true,
        words: "",
        voice: 0,
      })),
      music: null,
    };
    const result = author(
      input,
      [{ name: "compose", args: draft }],
      readCatalog(input),
    );
    await route.fulfill({ json: result }).catch(() => {});
  });
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
  await workspaceReady(page);
  // Escape from a menu should keep the next keyboard action in its header.
  const trigger = button("Add to board");
  await trigger.press("Enter");
  await button("Note").focus();
  await page.keyboard.press("Escape");
  assert.equal(await trigger.getAttribute("aria-expanded"), "false");
  assert.ok(await trigger.evaluate((el) => el === document.activeElement));
  const brief =
    "Make a silent cut from the grove, the slice and the coast. Five seconds each.";
  async function setup() {
    await button("New asset").click();
    await dialog.getByLabel("Name").fill("Weekend cut");
    await dialog.locator("textarea").fill(brief);
    await button("Draft with agent").click();
  }
  await setup();
  await button("Cancel").click();
  resume();
  assert.equal(await card("asset2").count(), 0);
  await setup();
  await dialog.getByText("Try the draft again.").waitFor();
  assert.equal(await dialog.locator("textarea").inputValue(), brief);
  await button("Draft with agent").click();
  await page.locator('[data-id="asset2"][aria-pressed="true"]').waitFor();
  assert.equal(turns.length, 3);
  assert.ok(
    turns.every((t) => t.board.workspace && t.speech[0].text.includes(brief)),
  );
  assert.equal(await card("asset2").getAttribute("aria-label"), "Weekend cut");
  assert.equal(await button("Play Weekend cut").innerText(), "0:15");
  await page.keyboard.press("Space");
  await page.locator('[data-section="shots"]').waitFor();
  assert.equal(await page.locator(".duration").first().innerText(), "15 sec");
  assert.equal(await page.locator("[data-member=shots]").count(), 3);
  assert.equal(await page.locator("[data-member=voice]").count(), 0);
  const heading = page.locator('[data-section="shots"] .section-name');
  await heading.dblclick();
  await page.getByLabel("Section title").fill("Picture");
  await page.keyboard.press("Enter");
  assert.equal(await heading.innerText(), "Picture");
  await heading.dblclick();
  await page.getByLabel("Section title").fill("Cancel this change");
  await page.keyboard.press("Escape");
  assert.equal(await heading.innerText(), "Picture");
  await button("Undo").click();
  assert.equal(await heading.innerText(), "Shots");
  await button("Workspace").click();

  // Only plain text is accepted. An imported file should stay editable.
  await button("Add to board").click();
  await button("Document").click();
  const picker = dialog.locator("input[type=file]");
  const file = (name, text) =>
    picker.setInputFiles({
      name,
      mimeType: "text/plain",
      buffer: Buffer.from(text),
    });
  await file("draft.pdf", "unreadable");
  await dialog.getByRole("alert").waitFor();
  assert.equal(await dialog.locator("textarea").inputValue(), "");
  await file("Opening notes.md", "Hold on the tree.\n\nThen cut to the coast.");
  await button("Add document").click();
  await card("note1").dblclick();
  assert.equal(await dialog.getByLabel("Name").inputValue(), "Opening notes");
  assert.equal(
    await dialog.locator("textarea").inputValue(),
    "Hold on the tree.\n\nThen cut to the coast.",
  );
  await page.keyboard.press("Escape");
  await button("Assets").click();
  await page.locator("#asset-query").fill("Hold on the tree");
  await page.locator(".library-item").first().waitFor();
  assert.equal(await page.locator(".library-item").count(), 1);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#asset-query").inputValue(), "");
  await page.keyboard.press("Escape");
  await page.locator(".library").waitFor({ state: "hidden" });

  // Open a newly selected card at once. Returning with the library still
  // open must leave all three cards in reach on a small desktop.
  await button("New asset").click();
  await dialog.getByLabel("Name").fill("Voice study");
  await button("Create empty").click();
  await page.locator('[data-id="asset3"][aria-pressed="true"]').waitFor();
  await page.keyboard.press("Space");
  await page.locator('[data-section="voice"]').waitFor();
  await button("Assets").click();
  await button("Add a copy of Line 1").first().click();
  await page.locator('[data-member="voice"]').waitFor();

  // Escape belongs to the drawer after a click, even if the link button
  // disables itself. Keep the new selection ready for the next command.
  async function dismissAfterAdd(id) {
    assert.equal(await card(id).getAttribute("aria-pressed"), "true");
    await page.keyboard.press("Escape");
    await page.locator(".library").waitFor({ state: "hidden" });
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      "library-toggle",
    );
    assert.equal(await card(id).getAttribute("aria-pressed"), "true");
  }
  await dismissAfterAdd("line1");
  await button("Assets").click();
  await button("Link Weekend cut").click();
  await button("Weekend cut · Already on board").waitFor();
  await dismissAfterAdd("asset1");
  await button("Undo").click();
  await button("Assets").click();
  await page.locator(".library").waitFor();
  await button("Workspace").click();
  assert.equal(await button("Play Voice study").innerText(), "0:08");
  const area = await page.locator(".surface").boundingBox();
  for (const id of ["asset1", "asset2", "asset3"]) {
    const box = await card(id).boundingBox();
    assert.ok(box.x >= area.x && box.x + box.width <= area.x + area.width, id);
  }
  assert.deepEqual(errors, []);
  console.log(
    "Draft cancellation, retry, brief, navigation, section title, import, library search and focus after adding passed.",
  );
} finally {
  await browser.close();
}
