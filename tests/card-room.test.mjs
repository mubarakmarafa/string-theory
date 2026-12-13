import { test } from "node:test";
import assert from "node:assert/strict";
import { workingDay } from "../src/campaign.ts";
import { initialSurface } from "../src/surface.ts";
import { surfaceLayout } from "../src/surfaceLayout.ts";
import { openInPlace, openedBox, spreadCards } from "../src/cardRoom.ts";

const distance = (a, b) =>
  Math.max(
    a.x - b.x - b.width,
    b.x - a.x - a.width,
    a.y - b.y - b.height,
    b.y - a.y - a.height,
  );
const viewport = { x: 0, y: 0, width: 1300, height: 720 };
const card = { x: 490, y: 270, width: 270, height: 214 };

test("a card opens from its own position and then travels with the board", () => {
  const open = openInPlace("shot1", card, viewport, 1);
  const a = openedBox(open, card);
  assert.equal(a.x + a.width / 2, card.x + card.width / 2);
  assert.equal(a.y + a.height / 2, card.y + card.height / 2);
  const b = openedBox(open, { x: card.x - 420, y: card.y + 35 });
  assert.deepEqual(b, { ...a, x: a.x - 420, y: a.y + 35 });
  const note = openedBox(
    openInPlace("note3", { ...card, x: -20, y: 500 }, viewport, 0.65),
    { x: -20, y: 500 },
  );
  assert.equal(note.x, viewport.x);
  assert.ok(note.y + note.height <= viewport.height);
});

test("a row makes room in order, using existing gaps first and leaving distant cards alone", () => {
  const rects = {
    one: card,
    two: { ...card, x: 790 },
    three: { ...card, x: 1130 },
    far: { ...card, x: 1900 },
  };
  const layout = Object.fromEntries(
    Object.entries(rects).map(([id, { x, y }], z) => [id, { x, y, z }]),
  );
  const before = structuredClone(layout);
  const open = openInPlace("one", card, viewport, 1);
  const shown = spreadCards(layout, rects, Object.keys(layout), open);
  assert.ok(shown.two.x > layout.two.x);
  assert.equal(shown.two.y, layout.two.y);
  assert.ok(shown.three.x > layout.three.x);
  assert.ok(shown.three.x - layout.three.x < shown.two.x - layout.two.x);
  assert.deepEqual(shown.far, layout.far);
  assert.deepEqual(layout, before);
  assert.deepEqual(
    spreadCards(layout, rects, Object.keys(layout).reverse(), open),
    shown,
  );
  assert.deepEqual(
    spreadCards(layout, rects, Object.keys(layout), open, undefined, ["two"])
      .two,
    layout.two,
  );
});

test("each loose card and track can open without scattering a cut or crossing its neighbours", () => {
  const pages = initialSurface(workingDay());
  const page = pages.home;
  const loose = Object.keys(page.layout);
  for (const timeline of [false, true]) {
    const { layout, rects } = surfaceLayout(
      page,
      timeline,
      (r) => pages[r]?.board,
    );
    for (const zoom of [0.35, 0.49, 0.58, 0.685535, 0.8, 1, 1.4, 2.1, 3.25]) {
      for (const [id, face] of Object.entries(rects)) {
        if (id.startsWith("asset")) continue;
        const view = {
          x: -682 / zoom,
          y: -327 / zoom,
          width: 1372 / zoom,
          height: 702 / zoom,
        };
        if (zoom >= 0.8) {
          view.x = face.x + (face.width - view.width) / 2;
          view.y = face.y + (face.height - view.height) / 2;
        }
        const host = page.layout[id] ? undefined : "asset1";
        const open = openInPlace(id, face, view, zoom, rects[host]);
        const shown = spreadCards(layout, rects, loose, open, host);
        const expanded = openedBox(open, face);
        assert.ok(
          expanded.x >= view.x - 0.01 &&
            expanded.x + expanded.width <= view.x + view.width + 0.01,
        );
        assert.ok(
          expanded.y >= view.y - 0.01 &&
            expanded.y + expanded.height <= view.y + view.height + 0.01,
        );
        const others = loose.filter((key) => key !== id);
        for (const step of [0.1, 0.3, 0.5, 0.7, 0.85, 1]) {
          const growing = {
            x: face.x + step * (expanded.x - face.x),
            y: face.y + step * (expanded.y - face.y),
            width: face.width + step * (expanded.width - face.width),
            height: face.height + step * (expanded.height - face.height),
          };
          const boxes = others.map((key) => {
            const b = rects[key];
            return {
              ...b,
              x: b.x + step * (shown[key].x - b.x),
              y: b.y + step * (shown[key].y - b.y),
            };
          });
          for (const [i, a] of boxes.entries()) {
            if (step === 1 || distance(face, rects[others[i]]) >= 0)
              assert.ok(
                distance(a, growing) >= -0.01,
                [id, "covered", others[i], step, zoom].join(" "),
              );
            for (let j = i + 1; j < boxes.length; j++) {
              if (distance(rects[others[i]], rects[others[j]]) >= 0)
                assert.ok(
                  distance(a, boxes[j]) >= -0.01,
                  [id, others[i], others[j], step, zoom].join(" "),
                );
            }
          }
        }
      }
    }
  }
});
