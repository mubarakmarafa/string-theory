import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { boardReady, solaURL } from "./board-ready.mjs";

const browser = await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
const calls = [];
page.on("pageerror", (e) => errors.push(e.message));
const button = (name) => page.getByRole("button", { name, exact: true });
const slider = (name) => page.getByRole("slider", { name, exact: true });
const dotLinks = page.getByRole("radiogroup", { name: "Dot Links" });
const detail = page.getByRole("radiogroup", { name: "Level Of Detail" });
const enabled = () => dotLinks.getByRole("radio", { name: "On" }).isChecked();
const folded = async (name) => {
  await button(name).waitFor();
  assert.equal(
    await button(name).getAttribute("aria-expanded"),
    "false",
    name + " should start closed",
  );
};
const open = async () => {
  await folded("Tune");
  await button("Tune").click();
  for (const folder of [
    "Orb",
    "String",
    "Follow",
    "Magnet",
    "Wrapping",
    "Hover",
    "Surface",
  ])
    await folded(folder);
};
const disc = () => page.locator(".ball").boundingBox();
const save = async (name) => {
  if (!process.env.SCREENSHOTS) return;
  mkdirSync(process.env.SCREENSHOTS, { recursive: true });
  await page.waitForTimeout(440);
  await page.screenshot({
    path: process.env.SCREENSHOTS + "/" + name + ".png",
  });
};
try {
  await page.route("**/api/studio", (route) => {
    calls.push(route.request().postDataJSON().action);
    return route.fulfill({ json: { access: "open" } });
  });
  page.setDefaultTimeout(6500);
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => new Promise(() => {});
    const id = "dialkit:string-theory";
    if (!localStorage.getItem(id))
      localStorage.setItem(
        id,
        JSON.stringify({
          version: 1,
          values: {
            "string.followLag": 82,
            "string.followDamping": 0.73,
            "string.orbitRadius": 28,
            "string.tail": 102,
          },
        }),
      );
  });
  await page.goto(solaURL);
  await boardReady(page);
  const home = await disc();
  assert.equal(home.width, 45);
  assert.equal(home.height, 45);
  await open();
  await save("tuning");
  await button("Follow").click();
  assert.equal(await slider("Lag (ms)").getAttribute("aria-valuenow"), "82");
  assert.equal(await slider("Damping").getAttribute("aria-valuenow"), "0.73");
  assert.equal(
    await slider("Orbit Radius (px)").getAttribute("aria-valuenow"),
    "28",
  );
  assert.equal(await slider("Length (px)").getAttribute("aria-valuenow"), "72");
  await button("Follow").click();
  await button("Orb").click();
  await button("Shape Microphone").click();
  await page.getByRole("option", { name: "Orbit" }).click();
  await slider("Diameter").press("ArrowRight");
  assert.equal((await disc()).width, home.width + 1);
  await save("orb");
  await button("Orb").click();
  await button("Surface").click();
  assert.ok(await detail.getByRole("radio", { name: "On" }).isChecked());
  await detail.getByRole("radio", { name: "Off" }).click();
  await slider("Fade Below (%)").press("ArrowRight");
  const timeline = page.getByRole("radiogroup", { name: "Timeline" });
  await timeline.getByRole("radio", { name: "On" }).click();
  await page.locator(".composition-tracks[data-mode=timeline]").waitFor();
  assert.equal(await enabled(), false);
  await dotLinks.getByRole("radio", { name: "On" }).click();
  assert.equal(await enabled(), true);
  await slider("Radius").press("ArrowRight");
  assert.equal(
    await page
      .locator("main")
      .first()
      .evaluate((el) =>
        getComputedStyle(el).getPropertyValue("--card-radius").trim(),
      ),
    "16px",
  );
  // Reload with a folder expanded. Values persist locally, the panel state does not.
  await page.reload();
  await boardReady(page);
  await open();
  await button("Follow").click();
  assert.equal(await slider("Lag (ms)").getAttribute("aria-valuenow"), "82");
  await button("Reset Follow").click();
  assert.equal(await slider("Lag (ms)").getAttribute("aria-valuenow"), "56");
  await button("Follow").click();
  await button("Surface").click();
  assert.equal(await enabled(), true);
  assert.ok(await detail.getByRole("radio", { name: "Off" }).isChecked());
  assert.equal(
    await slider("Fade Below (%)").getAttribute("aria-valuenow"),
    "51",
  );
  await button("Surface").click();
  await button("Orb").click();
  await button("Shape Orbit").waitFor();
  assert.equal((await disc()).width, home.width + 1);
  await button("Reset tuning").click();
  await button("Shape Microphone").waitFor();
  assert.equal((await disc()).width, home.width);
  await button("Orb").click();
  await button("Surface").click();
  assert.equal(await enabled(), false);
  assert.ok(await detail.getByRole("radio", { name: "On" }).isChecked());
  assert.equal(
    await slider("Fade Below (%)").getAttribute("aria-valuenow"),
    "50",
  );
  await button("Surface").click();
  await button("Tune").click();
  await page.keyboard.press("/");
  await page.locator(".paper.plan").waitFor();
  const tile = await page.locator('[data-id="shot1"]').boundingBox();
  await page.mouse.click(tile.x + tile.width / 2, tile.y + tile.height / 2);
  await page.locator(".strand[data-orbit=shot1]").waitFor();
  await button("Tune").click();
  await button("String").click();
  assert.equal(await slider("Stroke").getAttribute("aria-valuenow"), "1.25");
  await slider("Light").press("Home");
  assert.equal(
    await page
      .locator(".shimmer")
      .evaluate((el) => getComputedStyle(el).opacity),
    "0",
  );
  await slider("Gap").press("Enter");
  const input = page.getByLabel("Gap value");
  await input.fill("8");
  await input.press("Enter");
  assert.equal(await slider("Gap").getAttribute("aria-valuenow"), "8");
  assert.equal(await page.locator(".paper.plan").count(), 1);
  await save("tuning-string");
  const change = async (name, value) => {
    await slider(name).press("Enter");
    const field = page.getByLabel(name + " value", { exact: true });
    await field.fill(String(value));
    await field.press("Enter");
    assert.equal(
      Number(await slider(name).getAttribute("aria-valuenow")),
      value,
    );
  };
  await change("Tautness", 0);
  await change("Opening", 12);
  await change("Rounding", 28);
  await save("slack");
  await button("String").click();
  await button("Follow").click();
  for (const [name, value] of Object.entries({
    "Orbit Radius (px)": 26,
    "Distance (px)": 32,
    "Length (px)": 54,
    "Lag (ms)": 80,
    Damping: 0.7,
    "Stretch (px)": 82,
    "Thinning (%)": 60,
    "Full Speed (px/s)": 950,
    "Orbit Delay (ms)": 600,
    "Orbit Speed": 1.25,
    "Swirl Size (px)": 22,
    "Swirl Speed": 0.85,
  }))
    await change(name, value);
  await page.locator(".strand[data-orbit=shot1]:not([data-waiting])").waitFor();
  await button("Follow").click();
  await button("Magnet").click();
  for (const name of [
    "Strength",
    "Radius",
    "Displacement",
    "Elasticity",
    "Damping",
    "Stretch",
  ]) {
    await slider(name).waitFor();
  }
  await change("Stretch", 80);
  await change("Thinning", 0.65);
  await save("tuning-magnet");
  await button("Magnet").click();
  await button("Wrapping").click();
  await change("Retract", 180);
  await change("Draw", 400);
  await change("Ease", 3);
  await save("wrapping");
  await button("Wrapping").click();
  await button("Hover").click();
  await change("Delay", 120);
  await change("Coverage", 0.7);
  await change("Release", 100);
  await button("Reset tuning").click();
  assert.equal(await slider("Delay").getAttribute("aria-valuenow"), "100");
  assert.ok(calls.every((action) => action === "status"));
  assert.deepEqual(errors, []);
  console.log(
    "Closed editor and folders, local tuning, reset and isolated keyboard edits passed.",
  );
} finally {
  await browser.close();
}
