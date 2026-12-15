import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { author, readCatalog } from "../server/authoring.mjs";
import { validScene } from "../server/scene.mjs";
import { workspaceReady, solaURL } from "./board-ready.mjs";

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
  const card = (id) => page.locator('.surface [data-id="' + id + '"]');
  const title = page.locator(".project-title");
  const tracks = page.locator(".reel[data-current] .composition-tracks");
  const ingredient = (key) => page.locator('[data-library-key="' + key + '"]');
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
    const turn = turns.length;
    if (turn === 1) await hold;
    if (turn === 2)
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
  await page.goto(solaURL);
  await workspaceReady(page);
  // Escape from a menu should put keyboard focus back on its trigger.
  const trigger = button("Add to board");
  await trigger.press("Enter");
  await button("Note").focus();
  await page.keyboard.press("Escape");
  assert.equal(await trigger.getAttribute("aria-expanded"), "false");
  assert.ok(await trigger.evaluate((el) => el === document.activeElement));
  const brief =
    "Make a silent cut from the grove, the slice and the coast. Five seconds each.";
  async function create(name) {
    await trigger.click();
    await button("Composition").click();
    await dialog.getByLabel("Name").fill(name);
  }
  async function setup() {
    await create("Weekend cut");
    await dialog.locator("textarea").fill(brief);
    await button("Draft with agent").click();
  }
  const pending = page.waitForRequest(
    (request) =>
      request.url().endsWith("/api/studio") && request.postDataJSON().brief,
  );
  await setup();
  await pending;
  await button("Cancel", dialog).click();
  resume();
  assert.equal(await card("asset2").count(), 0);
  assert.equal(await page.locator(".brief-reply").count(), 0);
  await setup();
  await dialog.getByText("Try the draft again.").waitFor();
  assert.equal(await dialog.locator("textarea").inputValue(), brief);
  await button("Draft with agent").click();
  await page
    .locator('.reel-face[data-id="asset2"][aria-pressed="true"]')
    .waitFor();
  assert.equal(turns.length, 3);
  assert.ok(
    turns.every((t) => !t.board.workspace && t.speech[0].text.includes(brief)),
  );
  assert.equal(await card("asset2").getAttribute("aria-label"), "Weekend cut");
  assert.equal(await button("Play Weekend cut").innerText(), "0:15");
  assert.equal(await card("asset2").getAttribute("aria-expanded"), "false");
  const confirmation = page.locator(".brief-reply");
  assert.equal(
    await confirmation.locator(".turn-update").textContent(),
    "Added composition · Weekend cut",
  );
  await page.waitForFunction(() => {
    const rect = (name) => document.querySelector(name).getBoundingClientRect();
    const card = rect('.reel:has(.reel-face[data-id="asset2"])');
    const board = rect(".surface");
    const summary = rect(".brief-reply");
    return (
      Math.abs(card.x + card.width / 2 - board.x - board.width / 2) < 4 &&
      Math.abs(card.y + card.height / 2 - (board.top + summary.top) / 2) < 4
    );
  });
  assert.equal(
    await confirmation.evaluate(
      (el) => getComputedStyle(el.closest(".dock")).overflow,
    ),
    "visible",
    "The toolbar must not clip the check",
  );
  // Only the accepted draft should leave an edit in the Convo log.
  await button("Convo log").click();
  const entry = page.locator(".history-entry");
  await entry.waitFor();
  assert.equal(await entry.count(), 1);
  assert.ok((await entry.innerText()).includes(brief));
  assert.equal(
    await entry.locator(".history-action").innerText(),
    "Added composition · Weekend cut",
  );
  await button("Undo this edit", entry).click();
  await page.locator('.history-entry[data-status="undone"]').waitFor();
  assert.equal(await card("asset2").count(), 0);
  assert.equal(await confirmation.count(), 0);
  await button("Redo").click();
  await page.locator('.history-entry[data-status="applied"]').waitFor();
  await button("Close Convo log").click();
  await page.waitForFunction(() => !document.documentElement.dataset.drawer);
  await card("asset2").locator(".reel-header strong").click();
  await page.keyboard.press("Meta+i");
  await card("asset2").locator('[aria-label^="Collapse "]').waitFor();
  await tracks.locator('.ct-ruler[aria-valuemax="15"]').waitFor();
  assert.equal(
    await tracks.locator('[data-track-kind="shots"] .ct-clip').count(),
    3,
  );
  assert.equal(
    await tracks.locator('[data-track-kind="voice"] .ct-clip').count(),
    0,
  );
  // The project name stays independent of the expanded composition.
  await title.click();
  await dialog.getByLabel("Name").fill("Weekend project");
  await button("Save changes", dialog).click();
  assert.equal(await title.innerText(), "Weekend project");
  await title.click();
  await dialog.getByLabel("Name").fill("Cancel this change");
  await page.keyboard.press("Escape");
  assert.equal(await title.innerText(), "Weekend project");
  await button("Undo").click();
  assert.equal(await title.innerText(), "Workspace");
  assert.equal(await card("asset2").getAttribute("aria-label"), "Weekend cut");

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
  await page.waitForFunction(() =>
    document.getElementById("card-body")?.value.startsWith("Hold on the tree."),
  );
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

  // Open a newly selected composition in place and copy a picture and read.
  await create("Voice study");
  await button("Create empty").click();
  await page.locator('[data-id="asset3"][aria-pressed="true"]').waitFor();
  await page.keyboard.press("Meta+i");
  await tracks.locator(".ct-empty").waitFor();
  assert.equal(await page.locator(".reel[data-expanded]").count(), 3);
  await button("Assets").click();
  await ingredient("a1_shot1").click();
  await tracks.locator('.ct-ruler[aria-valuemax="8"]').waitFor();
  await ingredient("a1_line1").click();
  await tracks.locator('[data-track-kind="voice"] .ct-clip').waitFor();

  // Escape belongs to the drawer after a click and retains the selection.
  assert.equal(await card("line1").getAttribute("aria-pressed"), "true");
  await page.keyboard.press("Escape");
  await page.locator(".library").waitFor({ state: "hidden" });
  assert.equal(
    await page.evaluate(() => document.activeElement.id),
    "library-toggle",
  );
  assert.equal(await card("line1").getAttribute("aria-pressed"), "true");
  await button("Undo").click();
  assert.equal(await card("line1").count(), 0);
  await button("Assets").click();
  assert.ok(await button("Weekend cut · Already on board").isDisabled());
  await page.locator(".surface").focus();
  await page.keyboard.press("f");
  await card("asset3").hover();
  assert.equal(await button("Play Voice study").innerText(), "0:08");
  const area = await page.locator(".surface").boundingBox();
  for (const id of ["asset1", "asset2", "asset3"]) {
    const box = await card(id).boundingBox();
    assert.ok(box.x >= area.x && box.x + box.width <= area.x + area.width, id);
  }
  assert.deepEqual(errors, []);
  console.log(
    "Draft cancellation, retry, Convo log undo, project title, document import, library search and focus after adding passed.",
  );
} finally {
  await browser.close();
}
