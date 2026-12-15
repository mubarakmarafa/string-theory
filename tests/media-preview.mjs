// Play the actual local media. Only the request to make a new J-cut is
// scripted, and its result comes from the same join tool as a live edit.
import assert from "node:assert/strict";
import { joinClips } from "../server/join.mjs";
import { stringFlow } from "./string-flow.mjs";

const safari = process.env.BROWSER === "webkit";
const {
  browser,
  page,
  studio,
  open,
  card,
  button,
  key,
  picked,
  point,
  snap,
  errors,
} = await stringFlow({ safari });
const viewer = page.locator("dialog.media-preview");
const screen = viewer.locator(".preview-screen");
const slider = viewer.getByRole("slider", { name: "Seek preview" });
const tile = (id) => page.locator('[data-card="' + id + '"]');
const trigger = (id) => tile(id).locator(".preview-open");
const camera = () =>
  page.locator(".workspace-board").evaluate((el) => el.style.transform);
const position = () => slider.evaluate((el) => el.valueAsNumber);
const hasFocus = (locator) =>
  locator.evaluate((el) => el === document.activeElement);
const advanced = (after = 0.1) =>
  page.waitForFunction(
    (t) => document.querySelector(".media-preview input")?.valueAsNumber > t,
    after,
  );
async function capture(name) {
  if (!process.env.SCREENSHOTS) return;
  await page.waitForTimeout(250);
  await snap(name);
}

async function preview(id) {
  await tile(id).hover();
  const opener = trigger(id);
  assert.equal(await opener.getAttribute("aria-haspopup"), "dialog");
  await opener.click();
  await viewer.waitFor();
  assert.equal(
    await viewer.getAttribute("aria-label"),
    await opener.getAttribute("aria-label"),
  );
  assert.ok(await viewer.evaluate((el) => el.matches(":modal")));
}

async function dismiss(id, how = "escape") {
  if (how === "outside") await page.mouse.click(12, 180);
  else if (how === "close") await button("Close preview").click();
  else await key("Escape");
  await viewer.waitFor({ state: "detached" });
  assert.ok(await hasFocus(trigger(id)));
}

async function audition(id, how) {
  await preview(id);
  assert.ok(await hasFocus(button("Play preview")));
  if (id === "shot5" || id === "asset1") await advanced(0.15);
  const openedAt = await position();
  await key("Space");
  await advanced(openedAt + 0.1);
  // A seek during playback should resume at the new position.
  const bounds = await slider.boundingBox();
  const duration = Number(await slider.getAttribute("max"));
  await slider.click({
    position: { x: bounds.width * 0.55, y: bounds.height / 2 },
  });
  await advanced(duration * 0.55 + 0.08);
  await screen.click();
  await button("Play preview").waitFor();
  const at = await position();
  await capture("preview-" + id);
  assert.equal(await position(), at);
  if (id === "asset2") {
    const picture = await screen.boundingBox();
    assert.ok(Math.abs(picture.width / picture.height - 9 / 16) < 0.01);
  }
  await button("Play preview").click();
  await advanced(at + 0.08);
  await dismiss(id, how);
  await picked("shot6");
}

try {
  // At Fit the preview target still needs room above the first spoken line.
  await page.setViewportSize({ width: 960, height: 760 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open();
  const voice = await trigger("line3").boundingBox();
  const words = await tile("line3").locator("p").boundingBox();
  assert.ok(voice.width >= 26 && voice.height >= 26);
  assert.ok(voice.y + voice.height <= words.y);
  await preview("line3");
  assert.equal(await viewer.evaluate((el) => el.getAnimations().length), 0);
  await dismiss("line3");

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await open();
  assert.equal(await page.locator(".caption .icon, .music-info").count(), 0);
  assert.doesNotMatch(await tile("music4").innerText(), /Cue at/);
  assert.equal(
    await trigger("shot5").evaluate((el) => getComputedStyle(el).opacity),
    "0",
  );

  // The keyboard can find the same control without moving the pointer.
  await card("shot5").focus();
  const tab = safari ? "Alt+Tab" : "Tab";
  await key(tab);
  await key(tab);
  assert.ok(await hasFocus(trigger("shot5")));
  await key("Enter");
  await viewer.waitFor();
  await key("/");
  assert.equal(await page.locator(".paper").count(), 0);
  // Space can start the film during the lift. Once the clock advances,
  // a transition on the poster must not keep the moving frame hidden.
  await key("Space");
  await advanced(0.02);
  assert.equal(
    await screen
      .locator("video")
      .evaluate((el) => getComputedStyle(el).opacity),
    "1",
  );
  await dismiss("shot5");

  await point("shot6");
  const before = await camera();
  await tile("shot5").locator(".clip-toggle").click();
  await page.waitForFunction(
    () =>
      Number(
        document.querySelector('[data-card="shot5"] .cut-frames')?.dataset
          .seconds,
      ) > 0.15,
  );
  await card("shot5").hover();
  await capture("preview-affordance");
  await audition("shot5", "outside");
  assert.equal(await tile("shot5").locator("video").count(), 0);
  await audition("line3");
  await audition("music4");
  await card("asset1").locator(".reel-transport").click();
  await page.waitForFunction(
    () =>
      Number(
        document.querySelector('[data-card="asset1"] .reel-screen')?.dataset
          .seconds,
      ) > 0.15,
  );
  await audition("asset1", "close");
  await audition("asset2");
  for (const id of ["graphic1", "graphic2"]) {
    await preview(id);
    assert.equal(await slider.count(), 0);
    await screen.locator(".artwork").waitFor();
    await dismiss(id);
  }
  assert.equal(await camera(), before);

  // The full view and the inline inspector have different keyboard scopes.
  await card("shot5").click();
  await key("Meta+i");
  await tile("shot5").locator(".inspector-head").waitFor();
  await key("Escape");
  await page.locator(".inline-card").waitFor({ state: "detached" });

  await page.getByLabel("Choose images").setInputFiles("public/clip-14.webp");
  const still = button("Preview clip-14");
  await still.waitFor();
  await key("f");
  const photoId = await still.evaluate(
    (el) => el.closest("[data-card]").dataset.card,
  );
  await preview(photoId);
  const image = screen.getByRole("img");
  await image.evaluate((el) => el.decode());
  const ratio = await image.evaluate(
    (el) => el.naturalWidth / el.naturalHeight,
  );
  const frame = await screen.boundingBox();
  assert.ok(Math.abs(frame.width / frame.height - ratio) < 0.01);
  assert.equal(await slider.count(), 0);
  await capture("preview-photo");
  await dismiss(photoId);

  studio.answer = (body) =>
    joinClips(
      { ...body, layout: body.world ?? body.layout },
      { first: "shot5", second: "shot6", target: null, offset: -0.6 },
    );
  await point("shot5");
  await point("shot6", true);
  await key("/");
  await page.keyboard.type("Join these two.");
  await key("Enter");
  await card("cut1").waitFor();
  await button("Back to tools").click();
  await preview("cut1");
  await slider.press("End");
  await screen.locator(".cut-picture").last().waitFor();
  assert.equal(
    await screen
      .locator(".cut-picture")
      .last()
      .evaluate((el) => getComputedStyle(el).opacity),
    "1",
  );
  await key("Space");
  await advanced();
  assert.ok((await position()) < 2.5);
  await dismiss("cut1");
  assert.deepEqual(errors, []);
  console.log(
    "Clip, voice, music, composition, portrait, graphics, photo and J-cut previews passed.",
  );
} catch (error) {
  await snap("preview-failure");
  throw error;
} finally {
  await browser.close();
}
