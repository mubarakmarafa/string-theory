import assert from "node:assert/strict";
import test from "node:test";
import { resultView } from "../src/resultView.ts";

const camera = { x: -34, y: 59, zoom: 0.72 };
const shot = { x: -971, y: 320, width: 306, height: 198 };
const film = { x: 190, y: -205, width: 706, height: 740 };
const rect = (x, y, width, height) => ({ x, y, width, height });

function frame(subject, screen, note, start = camera) {
  const center = { x: screen.width / 2, y: screen.height / 2 - 42 };
  const top = screen.y + screen.height - 221;
  const summary = rect(screen.x + center.x - 166, top, 332, 203);
  const view = resultView(start, center, subject, screen, summary, note);
  const left = screen.x + center.x + view.x + subject.x * view.zoom;
  const upper = screen.y + center.y + view.y + subject.y * view.zoom;
  const right = left + subject.width * view.zoom;
  const lower = upper + subject.height * view.zoom;
  assert.ok(left >= screen.x + 11 && right <= screen.x + screen.width - 11);
  assert.ok(upper >= screen.y + 11 && lower <= top - 11);
  if (note)
    assert.ok(
      right <= note.x - 11 ||
        lower <= note.y - 11 ||
        left >= note.x + note.width + 11 ||
        upper >= note.y + note.height + 11,
      JSON.stringify({ left, upper, right, lower, note }),
    );
  assert.ok(view.zoom <= start.zoom);
  return {
    view,
    x: (left + right) / 2,
    y: (upper + lower) / 2,
    idealX: screen.x + center.x,
    idealY: (screen.y + top) / 2,
  };
}

test("the result is centred in the clear part of the surface with either drawer or both", () => {
  for (const left of [16, 314])
    for (const right of [16, 377]) {
      const screen = rect(left, 70, 1440 - left - right, 814);
      const first = frame(shot, screen);
      assert.equal(first.view.zoom, camera.zoom);
      assert.ok(Math.abs(first.x - first.idealX) < 0.001);
      assert.ok(Math.abs(first.y - first.idealY) < 0.001);
      const next = { ...first.view, x: first.view.x - 5 };
      assert.equal(frame(shot, screen, undefined, next).view, next);
    }
});

test("a nearby reply leaves a small card at its existing scale", () => {
  const f = frame(shot, rect(16, 70, 1408, 814), rect(380, 314, 316, 172));
  assert.equal(f.view.zoom, camera.zoom);
  assert.ok(f.x > 720 && f.x < 850);
  assert.ok(Math.abs(f.y - f.idealY) < 0.001);
});

test("keep every track in sight, even with a long reply and a zoomed-in start", () => {
  for (const width of [724, 900, 1130, 1408])
    for (const height of [634, 714, 814]) {
      const screen = rect(310, 70, width, height);
      for (const fraction of [0, 0.15, 0.5, 0.9, 1]) {
        const x = screen.x + 12 + fraction * (width - 340);
        const pad = rect(x, screen.y + 24, 316, height - 294);
        for (const zoom of [0.2, 0.7, 1.5, 3]) {
          const result = frame(film, screen, pad, { ...camera, zoom });
          assert.ok(result.view.zoom >= 0.15);
        }
      }
    }
});

test("an explicit landing holds its spot until a menu or an edge would obscure it", () => {
  const surface = rect(16, 70, 1408, 814);
  const card = rect(352, 190, 270, 184);
  const view = { x: 0, y: 0, zoom: 1 };
  const center = { x: 704, y: 407 };
  const bar = rect(465, 742, 510, 85);
  const fit = (pad) => resultView(view, center, card, surface, bar, pad, true);
  assert.equal(fit(), view);
  assert.equal(fit(rect(115, 72, 150, 100)), view);
  assert.notEqual(fit(rect(1260, 750, 100, 60)), view);
  assert.notEqual(
    resultView(
      view,
      center,
      card,
      surface,
      rect(885, 665, 440, 167),
      undefined,
      true,
    ),
    view,
  );
  assert.notEqual(
    resultView(view, center, shot, surface, bar, undefined, true),
    view,
  );
  assert.notEqual(resultView(view, center, card, surface, bar), view);
});
