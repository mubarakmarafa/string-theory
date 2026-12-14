import assert from "node:assert/strict";
import { stringFlow } from "./string-flow.mjs";

const { browser, page, button, open, key, actions, errors, snap } =
  await stringFlow({
    safari: process.env.BROWSER === "webkit",
  });
const toggle = page.getByRole("radiogroup", { name: "String Demo" });
const mode = (name) => toggle.getByRole("radio", { name });
const lag = page.getByRole("slider", { name: "Lag (ms)" });
const end = button("End string demo");
const ink = page.locator(".strand[data-engine=rive]");

// Check the actual rendered strand. The moving pointer is a separate layer.
async function follow(x, y) {
  await page.mouse.move(x, y);
  await page.waitForFunction(
    ([x, y]) => {
      const canvas = document.querySelector(".strand");
      const pixels = canvas
        .getContext("2d")
        .getImageData(x - 34, y - 34, 84, 84).data;
      let count = 0;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 127) count++;
      return count > 80 && !canvas.hasAttribute("data-waiting");
    },
    [x, y],
  );
}
try {
  await open();
  await page.evaluate(() => {
    window.requests = 0;
    navigator.mediaDevices.getUserMedia = () => {
      window.requests++;
      return new Promise((resolve) => {
        window.grant = () =>
          resolve({
            getTracks: () => [
              {
                stop() {
                  window.released = true;
                },
              },
            ],
          });
      });
    };
  });
  await button("Tune").click();
  assert.ok(await mode("Off").isChecked());
  await mode("On").click();
  await end.waitFor();
  assert.equal(await page.locator(".paper").count(), 0);
  assert.equal(await button("Start call").count(), 0);
  await button("Follow").click();
  await follow(530, 724);
  const original = Number(await lag.getAttribute("aria-valuenow"));
  await lag.hover();
  await page.locator(".strand[data-waiting]").waitFor();
  await lag.press("ArrowRight");
  assert.ok(Number(await lag.getAttribute("aria-valuenow")) > original);
  await follow(913, 716);
  await snap("string-demo");
  await key("Escape");
  await button("Pull string").waitFor();
  assert.ok(await mode("Off").isChecked());

  // Closing the dials leaves the preview available for a full-width pass.
  await mode("On").click();
  await button("Tune").click();
  const face = page.locator(".surface .tile > [data-id]").first();
  await face.hover();
  await page.locator(".strand[data-hover]").waitFor();
  await face.click();
  await page.locator(".surface .tile.picked").first().waitFor();
  await key("/");
  await end.waitFor();
  assert.equal(await page.evaluate(() => window.requests), 0);
  await end.click();
  await button("Pull string").waitFor();
  await key("/");
  await page.waitForFunction(() => window.requests === 1);

  // A late grant belongs to the old pickup. Demo must release it immediately.
  await button("Tune").click();
  await mode("On").click();
  await page.evaluate(() => window.grant());
  await page.waitForFunction(() => window.released);
  await mode("Off").click();
  await button("Tune").click();
  await key("Escape");
  await button("Pull string").waitFor();
  assert.equal(await page.evaluate(() => window.requests), 1);

  // Reload remembers the tuning without leaving a strand out. A locked
  // board should give the same preview without prompting for a code.
  await button("Tune").click();
  await mode("On").click();
  await end.waitFor();
  await page.route("**/api/studio", (r) =>
    r.request().postDataJSON().action === "status"
      ? r.fulfill({ json: { access: "locked" } })
      : r.fallback(),
  );
  await page.reload();
  await ink.waitFor({ timeout: 60000 });
  await button("Tune").click();
  assert.ok(await mode("Off").isChecked());
  await button("Follow").click();
  assert.ok(Number(await lag.getAttribute("aria-valuenow")) > original);
  await mode("On").click();
  await follow(530, 724);
  await mode("Off").click();
  await button("Pull string").waitFor();
  assert.equal(await page.getByLabel("Private demo code").count(), 0);
  assert.ok(
    actions.every((action) => action === "status"),
    JSON.stringify(actions),
  );
  assert.deepEqual(errors, []);
  console.log(
    "String demo follows, waits, retunes and releases late permission without sending a plan.",
  );
} finally {
  await browser.close();
}
