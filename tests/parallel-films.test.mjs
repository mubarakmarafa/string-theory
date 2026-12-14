import { test } from "node:test";
import assert from "node:assert/strict";
import { workingDay, campaign } from "../src/campaign.ts";
import { openFilms, place, track } from "../src/sections.ts";
import {
  initialSurface,
  focusFilm,
  toggleFilm,
  saveSurface,
} from "../src/surface.ts";
import { removeCards } from "../src/workspace.ts";

test("a saved one-film sheet can open a second without losing the first", () => {
  const before = initialSurface(workingDay());
  assert.equal(before.home.surface.opened, undefined);
  const both = toggleFilm(before, "asset2");
  assert.deepEqual(openFilms(both.home), ["asset1", "asset2"]);
  assert.equal(both.home.surface.open, "asset2");
  const back = focusFilm(JSON.parse(JSON.stringify(both)), "asset1");
  assert.deepEqual(openFilms(back.home), ["asset1", "asset2"]);
  assert.deepEqual(back.home.layout, before.home.layout);
  assert.deepEqual(back.home.board.sections, before.home.board.sections);
  const foldFirst = toggleFilm(back, "asset1");
  assert.deepEqual(openFilms(foldFirst.home), ["asset2"]);
  assert.equal(foldFirst.home.surface.open, "asset2");
  const foldSecond = toggleFilm(back, "asset2");
  assert.deepEqual(openFilms(foldSecond.home), ["asset1"]);
  assert.equal(foldSecond.home.surface.open, "asset1");
  assert.deepEqual(openFilms(toggleFilm(foldSecond, "asset1").home), []);
});

test("row edits always return to the film that owned the strip", () => {
  let pages = toggleFilm(initialSurface(workingDay()), "asset2");
  const row = (page) => track(page.board, "shots").items;
  const main = [...row(pages.film)];
  const portrait = [...row(pages.vertical)];
  assert.equal(portrait.length, 2);
  pages = saveSurface(
    pages,
    place(pages.home, [portrait[0]], { kind: "shots", index: 2 }),
  );
  assert.deepEqual(row(pages.vertical), [...portrait].reverse());
  pages = focusFilm(pages, "asset1");
  assert.deepEqual(row(pages.home), main);
  pages = saveSurface(
    pages,
    place(pages.home, [main[1]], { kind: "shots", index: 0 }),
  );
  pages = focusFilm(pages, "asset2");
  assert.deepEqual(row(pages.home), [...portrait].reverse());
  assert.deepEqual(row(pages.film), [main[1], main[0], ...main.slice(2)]);
  assert.deepEqual(openFilms(pages.home), ["asset1", "asset2"]);
});

test("removing a film keeps the other timelines and never reopens a recycled ID", () => {
  const all = toggleFilm(
    toggleFilm(initialSurface(campaign()), "asset2"),
    "asset3",
  );
  for (const id of ["asset1", "asset2", "asset3"]) {
    const pages = saveSurface(all, removeCards(all.home, [id]));
    const left = openFilms(all.home).filter((key) => key !== id);
    assert.deepEqual(openFilms(pages.home), left);
    assert.equal(pages.home.surface.open, left.at(-1));
    assert.deepEqual(pages.home.surface.opened, left);
  }
});

test("an unused take and notes stay in Assets even when a new strip wants the same local address", () => {
  const start = initialSurface(workingDay());
  const first = toggleFilm(start, "asset2");
  const extra = first.vertical.board.shots.find((s) => s.id === "shot3");
  assert.ok(extra);
  assert.ok(!first.home.layout.shot3);
  const next = saveSurface(
    first,
    place(first.home, ["shot6"], { kind: "shots", index: 2 }),
  );
  const spare = next.vertical.board.shots.find(
    (s) => next.vertical.layout[s.id] && s.image === extra.image,
  );
  assert.ok(spare);
  assert.notEqual(spare.id, "shot3");
  assert.equal(
    next.vertical.board.notes.length,
    first.vertical.board.notes.length,
  );
  assert.deepEqual(next.home.layout, start.home.layout);
  const reopened = focusFilm(focusFilm(next, "asset1"), "asset2");
  assert.equal(track(reopened.home.board, "shots").items.length, 3);
  assert.deepEqual(reopened.home.layout, start.home.layout);
  assert.deepEqual(reopened.vertical.layout, next.vertical.layout);
});
