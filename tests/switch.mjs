import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { lines } from "../src/model.ts";
import { boardReady, solaURL } from "./board-ready.mjs";

const browser = await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(10000);
const dialog = page.locator("dialog");
const card = (id) => page.locator(`[data-id="${id}"]`);
const button = (name) => dialog.getByRole("button", { name, exact: true });
const toggle = dialog.getByRole("switch", {
  name: "Straight face",
  exact: true,
});
const input = dialog.getByLabel("Ask for a control");
const original = lines[3],
  short = "Yep. It’s orange.",
  dry = "Orange.";
const create =
  "Put a switch behind this shot called “Straight face”. Off is our current sign-off. On, the same person just says “Yep. It’s orange.” Let me flip it while we watch.";
const refine =
  "Make the straight-face one even drier. Just “Orange.” Keep the other take.";
const errors = [],
  readings = [];
page.on("pageerror", (error) => errors.push(error.message));
async function open(id) {
  // The same recording can have multiple entrances on the voice track.
  const item = card(id).first();
  await item.click();
  assert.equal(await item.getAttribute("aria-pressed"), "true", id);
  await page.keyboard.press("Meta+i");
  await dialog.waitFor();
  assert.ok(
    (await dialog.getAttribute("aria-label")).includes(
      await item.getAttribute("aria-label"),
    ),
    id,
  );
  assert.equal(await dialog.evaluate((el) => el.matches(":modal")), false);
}
async function close(save = true) {
  if (save) await button("Done").click();
  else await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
}
// The voice row shows sound, not a second copy of the script. Check both
// the visible composition and its source after saving, cancelling or undoing.
async function savedWords(words) {
  await page.waitForFunction((expected) => {
    const pages = JSON.parse(localStorage.getItem("studio.workspace.1"));
    return ["home", "a1"].every(
      (ref) =>
        pages[ref].board.lines.find((l) => l.id === "line4")?.text === expected,
    );
  }, words);
  assert.equal(await card("line4").locator("p").count(), 0);
}
async function ask(text) {
  await input.fill(text);
  await input.press("Enter");
  await page.waitForFunction(
    () =>
      document.querySelector('[aria-label="Ask for a control"]')?.value === "",
  );
}
async function wording(text, on) {
  assert.equal(await toggle.getAttribute("aria-checked"), String(on));
  assert.equal(await dialog.locator(".parameters .quote").innerText(), text);
}
async function audio(n, expected) {
  await page.waitForFunction((i) => window.played.length >= i, n);
  assert.equal(await page.evaluate((i) => window.played[i - 1], n), expected);
}
async function snap(name) {
  if (!process.env.SCREENSHOTS) return;
  mkdirSync(process.env.SCREENSHOTS, { recursive: true });
  await page.mouse.move(60, 100);
  await page.waitForTimeout(550);
  await page.screenshot({
    path: process.env.SCREENSHOTS + "/wording-" + name + ".png",
  });
}
try {
  await page.addInitScript(() => {
    window.played = [];
    const play = HTMLAudioElement.prototype.play;
    HTMLAudioElement.prototype.play = function () {
      this.addEventListener(
        "playing",
        () =>
          window.played.push(
            this.src.startsWith("blob:")
              ? "spoken"
              : new URL(this.src).pathname,
          ),
        { once: true },
      );
      return play.call(this);
    };
  });
  // Keep the decision and speech deterministic. Playback uses real recordings.
  await page.route("**/api/studio", (route) => {
    const { action, board, inspector, speech, text, voice } = route
      .request()
      .postDataJSON();
    if (action === "status") return route.fulfill({ json: { access: "open" } });
    if (action === "speak") {
      readings.push([text, voice]);
      return route.fulfill({
        path: "public/take-0-2.mp3",
        contentType: "audio/mpeg",
      });
    }
    assert.equal(action, "direct");
    assert.equal(inspector, "shot4");
    const line = board.lines.find((l) => l.id === board.shots[3].line);
    if (speech[0].text === create) {
      assert.equal(line.text, original);
      line.wording = { name: "Straight face", other: short, on: false };
    } else {
      assert.equal(speech[0].text, refine);
      if (line.wording.on) line.text = dry;
      else line.wording.other = dry;
    }
    return route.fulfill({
      json: { board, changed: [inspector, line.id], report: "Straight face." },
    });
  });
  await page.goto(solaURL);
  await boardReady(page);
  await open("shot4");
  await ask(create);
  await wording(original, false);
  await snap("original");
  await button("Play preview").click();
  await audio(1, "/take-0-3.mp3");
  await toggle.click();
  await wording(short, true);
  await audio(2, "spoken");
  await toggle.press("Enter");
  await audio(3, "/take-0-3.mp3");
  await button("Stop preview").click();
  await toggle.click();
  await snap("shot");
  await close();
  await savedWords(short);
  assert.equal(
    await page.getByRole("switch", { name: "Straight face" }).count(),
    0,
  );

  // Edit the active side, cancel, then edit the same take while it is off.
  await open("shot4");
  await ask(refine);
  await wording(dry, true);
  await toggle.click();
  await wording(original, false);
  await close(false);
  await savedWords(short);
  await open("shot4");
  await toggle.click();
  await ask(refine);
  await wording(original, false);
  await toggle.click();
  await wording(dry, true);
  await button("Swap with First look").click();
  await wording(dry, true);
  await close();
  await page.keyboard.press("Meta+z");
  await savedWords(short);
  await page.keyboard.press("Meta+Shift+z");
  await savedWords(dry);

  // Use the line over two shots. The first ad cue should play the alternate,
  // and the expanded voice card should use the same cached recording.
  await open("shot1");
  await dialog.getByLabel("Voiceover").selectOption("line4");
  assert.ok(await toggle.isDisabled());
  await dialog.getByText(/Open Line 4/).waitFor();
  await snap("shared");
  await close();
  assert.equal(await card("line4").count(), 2);
  const play = card("asset1").locator(".reel-transport");
  await play.click();
  await audio(4, "spoken");
  await play.click();
  await open("line4");
  await button("Play preview").click();
  await audio(5, "spoken");
  assert.deepEqual(readings, [
    [short, 0],
    [dry, 0],
  ]);

  await button("Stop preview").click();
  assert.ok(await toggle.isEnabled());
  const script = dialog.getByLabel("Script wording");
  assert.equal(await script.inputValue(), dry);
  await snap("line");
  await toggle.click();
  assert.equal(await script.inputValue(), original);
  await script.fill("A little sunshine.");
  await toggle.click();
  assert.equal(await script.inputValue(), dry);
  await toggle.click();
  assert.equal(await script.inputValue(), "A little sunshine.");
  await close();
  await page.keyboard.press("Meta+z");
  await open("line4");
  assert.equal(await script.inputValue(), dry);
  await toggle.click();
  assert.equal(await script.inputValue(), original);
  await close(false);
  await open("shot1");
  await dialog.getByLabel("Voiceover").selectOption("line1");
  assert.equal(await toggle.count(), 0);
  await close();
  await open("shot4");
  await wording(dry, true);
  assert.ok(await toggle.isEnabled());
  assert.deepEqual(errors, []);
  console.log(
    "Wording switch, preview, shared uses, swaps, undo and ad playback passed.",
  );
} finally {
  await browser.close();
}
