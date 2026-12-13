import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { campaign } from "../src/campaign.ts";
import { composition } from "../src/composition.ts";
import {
  program,
  voiceWindows,
  preparedSeconds,
  measuredRead,
} from "../src/timing.mjs";
import { readBoard, visibleCards } from "../src/grounding.mjs";
import {
  pictures,
  isStill,
  takeFile,
  recordedTake,
  dinner,
  sisters,
} from "../src/sources.mjs";
import { trackNames } from "../src/tracks.mjs";
import {
  positions,
  sectionBox,
  sizeOf,
  emptyPage,
  track,
} from "../src/sections.ts";
import {
  addPhotos,
  applyEdit,
  author,
  contents,
  refresh,
  removeCards,
  starter,
} from "../src/workspace.ts";
import { author as propose } from "../server/authoring.mjs";
import { validScene } from "../server/scene.mjs";
import { mixMusic, shotSound, trimShot } from "../server/media.mjs";
import peaks from "../src/peaks.json" with { type: "json" };

const turn = (board, ids = []) => ({
  board,
  speech: [{ text: "Finish the scene", focus: [] }],
  marks: ids.length ? [{ kind: "group", through: ids }] : [],
});

function checkLayout(page) {
  const { board, layout } = page;
  assert.equal(validScene(turn(board)), true);
  assert.deepEqual(
    Object.keys(positions(page)).sort(),
    visibleCards(board)
      .map((c) => c.id)
      .sort(),
  );
  const items = [
    ...Object.entries(layout).map(([id, p]) => ({
      id,
      ...p,
      ...sizeOf(id, false, board),
    })),
    ...board.sections.map((s) => ({ id: s.id, ...sectionBox(s) })),
  ];
  for (const [i, a] of items.entries())
    for (const b of items.slice(i + 1)) {
      assert.ok(
        a.x + a.width <= b.x ||
          a.y + a.height <= b.y ||
          b.x + b.width <= a.x ||
          b.y + b.height <= a.y,
        a.id + " covers " + b.id + " in " + board.title,
      );
    }
}

test("the launch workspace is made of ordinary, independently editable pages", () => {
  const sample = campaign();
  for (const page of Object.values(sample)) checkLayout(page);
  assert.deepEqual(
    sample.home.board.assets.map((a) => [a.frame?.format, a.duration]),
    [
      [undefined, 13],
      ["9:16", 6],
      ["4:5", 7],
    ],
  );
  const { board } = sample.film;
  const cut = composition(board);
  assert.deepEqual(
    cut.pictures.map((p) => p.shot.image),
    [15, 6, 16, 8],
  );
  assert.deepEqual(
    cut.beds.map((b) => [b.music.track, b.start]),
    [
      [7, 0],
      [5, 4.72],
      [8, 6.84],
    ],
  );
  assert.equal(cut.layers.length, 0);
  assert.equal(cut.beds[0].volume, 0.23);
  assert.equal(cut.beds[0].music.duck, undefined);
  assert.deepEqual(
    cut.voices.map((v) => v.start),
    [0.5, 3.75],
  );
  assert.equal(board.shots.find((s) => s.id === board.cover).name, "Jo laughs");
  assert.equal(board.music.find((m) => m.track === 9).at, 21.2);
  board.shots[0].duration = 1;
  assert.equal(campaign().film.board.shots[0].duration, 3.75);
  assert.equal(starter().a1.board.shots[0].duration, 8);
});

test("both casts have prepared reads, and no photo asks for a video file", () => {
  const exists = (file) =>
    assert.ok(existsSync(new URL("../public" + file, import.meta.url)), file);
  for (const [id] of pictures.entries()) {
    exists("/clip-" + id + ".webp");
    if (!isStill(id)) exists("/clip-" + id + ".webm");
  }
  for (const id of trackNames.keys()) exists("/music-" + id + ".mp3");
  for (const text of [...dinner, ...sisters])
    for (const voice of [0, 2]) {
      exists(takeFile(text, voice));
      assert.ok(peaks[recordedTake(text, voice)].length);
      assert.equal(
        takeFile(text.replaceAll("’", "'"), voice),
        takeFile(text, voice),
      );
      assert.equal(takeFile(text + " Later", voice), undefined);
      assert.equal(takeFile(text, 1), undefined);
    }
});

const ending = {
  ids: ["shot5", "shot6", "shot7", "shot8", "shot9", "line3", "line4", "line5"],
  include: true,
  reads: [
    { line: "line3", first: "shot5", through: "shot6", delay: 1.55 },
    { line: "line4", first: "shot7", through: null, delay: 0.16 },
    { line: "line5", first: "shot8", through: null, delay: 3.47 },
  ],
};
const place = (board, args, ids = []) =>
  propose(turn(board, ids), [{ name: "place", args }], []);
function finish() {
  const pages = campaign();
  const input = structuredClone(pages);
  const proposal = place(pages.film.board, ending);
  const result = author(pages, "film", proposal.authoring, []);
  assert.equal(result.hint, undefined);
  assert.deepEqual(pages, input);
  return refresh({ ...pages, film: result.page });
}

test("a request to finish a rough cut preserves intentional silence and names the pictures to speak over", () => {
  const pages = finish();
  const { board } = pages.film;
  assert.equal(pages.home.board.assets[0].duration, 30);
  assert.deepEqual(
    program(board).cues.map((c) => c.line),
    [
      "line1",
      "line2",
      undefined,
      undefined,
      "line3",
      undefined,
      "line4",
      "line5",
      undefined,
    ],
  );
  assert.deepEqual(
    voiceWindows(board).map((w) => w.start),
    [0.5, 3.75, 14.55, 18.91, 24.47],
  );
  for (const cue of composition(board).voices) {
    const length = preparedSeconds(cue.line);
    assert.ok(length > 0);
    const played = measuredRead(cue, length);
    assert.ok(played.end <= cue.end);
  }
  checkLayout(pages.film);
});

test("a recorded journal entry can miss by a fraction of a second", () => {
  const pages = campaign();
  const { board } = pages.film;
  const entry = board.lines[2];
  assert.equal(readBoard(board).lines[2].readSeconds, 4.04);
  assert.equal(preparedSeconds({ ...entry, voice: 2 }), 3.85);
  assert.equal(
    preparedSeconds({ ...entry, sound: { start: 0.04, rate: 1.25 } }),
    3.2,
  );
  assert.equal(
    preparedSeconds({ ...entry, text: "Another Sunday." }),
    undefined,
  );
  board.shots[5].duration = 3;
  const result = author(pages, "film", place(board, ending).authoring, []);
  assert.match(result.hint, /Sunday needs 4.04s. Only 3.95s available/);
  assert.match(result.hint, /Delay to 1.46s/);
  assert.equal(result.page.board.shots[4].voiceDelay, 1.55);
  assert.equal(board.shots[4].voiceDelay, undefined);
});

test("a disputed picture or an out-of-scope read cannot leave a half-finished edit", () => {
  const pages = campaign();
  const input = structuredClone(pages);
  const first = ending.reads[0];
  for (const args of [
    { ...ending, reads: [first, first] },
    { ...ending, reads: [{ ...first, line: "line9" }] },
    { ...ending, reads: [{ ...first, through: "note1" }] },
    { ...ending, reads: [null] },
    { ...ending, reads: [{ ...first, delay: -0.01 }] },
    { ...ending, include: false },
  ])
    assert.equal(place(pages.film.board, args).review, true);
  assert.equal(place(pages.film.board, ending, ["shot5"]).review, true);
  assert.throws(
    () =>
      author(
        pages,
        "film",
        { type: "place", ...ending, reads: [{ ...first, first: "shot1" }] },
        [],
      ),
    /Another read/,
  );
  assert.deepEqual(pages, input);
});

test("a quieter repeat shares the sound, never the timing or gain", () => {
  const pages = finish();
  const { board } = pages.film;
  const input = turn(board, ["music3"]);
  const repeat = { target: "music3", repeat: true, at: 14, volume: 0.3 };
  const posted = mixMusic(input, repeat);
  const next = applyEdit(pages.film, posted.board);
  assert.deepEqual(posted.changed, ["music5"]);
  assert.deepEqual(
    composition(next.board)
      .beds.filter((b) => b.music?.track === 8)
      .map((b) => [b.start, b.volume]),
    [
      [6.84, 0.89],
      [14, 0.3],
    ],
  );
  assert.equal(board.music.length, 4);
  checkLayout(next);
  for (const change of [{ target: "music1" }, { at: 6.84 }, { at: null }])
    assert.equal(mixMusic(input, { ...repeat, ...change }).review, true);
  assert.equal(
    mixMusic({ ...input, inspector: "music3" }, repeat).review,
    true,
  );
});

test("local stills keep their source through section placement, copies and recuts", () => {
  const photo = { image: 3_474_847_013, name: "Poster" };
  const page = emptyPage("Title");
  const at = track(page.board, "shots");
  const placed = addPhotos(page, [photo], { x: at.x + 40, y: at.y + 80 }).page;
  const scene = readBoard(placed.board);
  assert.equal(scene.shots[0].still, true);
  assert.match(scene.shots[0].picture, /Only the name/);
  assert.equal(scene.shots[0].name, "Poster");
  assert.equal(program(placed.board).duration, 4);
  assert.equal(composition(placed.board).beds.length, 0);
  assert.equal(
    shotSound(turn(placed.board), { target: "shot1", sourceMuted: false })
      .review,
    true,
  );
  assert.equal(validScene(turn(placed.board)), true);
  const pages = { home: emptyPage("Workspace", "", true), part: placed };
  const entries = contents(pages, "home");
  const copy = author(
    pages,
    "home",
    { type: "reuse", ids: ["part_shot1"], include: false },
    entries,
  );
  assert.equal(copy.page.board.shots[0].image, photo.image);
  const brief = {
    name: "Poster test",
    description: "",
    music: null,
    shots: [
      {
        image: photo.image,
        source: "part_shot1",
        duration: 3,
        words: "",
        voice: 0,
      },
    ],
  };
  const catalog = [{ id: "part_shot1", ...photo, kind: "shot" }];
  const run = (sources) =>
    propose(
      turn(pages.home.board),
      [{ name: "compose", args: brief }],
      sources,
    );
  assert.equal(run([]).review, true);
  assert.equal(
    author(pages, "home", run(catalog).authoring, entries).child.page.board
      .shots[0].image,
    photo.image,
  );
  assert.equal(
    trimShot(turn(placed.board), { target: "shot1", duration: 8 }).board
      .shots[0].duration,
    8,
  );
  assert.equal(
    trimShot(turn(campaign().film.board), { target: "shot1", duration: 8 })
      .review,
    true,
  );
});

test("deleting the last instance leaves raw footage on the right shelf", () => {
  const pages = campaign();
  pages.film = removeCards(pages.film, ["shot5"]);
  const items = contents(pages, "film");
  const raw = items.find((o) => o.groupId === "builtin" && o.image === 5);
  assert.ok(raw);
  const { page } = author(
    pages,
    "film",
    { type: "reuse", ids: [raw.key], include: false },
    items,
  );
  assert.equal(page.board.shots.at(-1).image, 5);
  assert.equal(
    items.some((o) => o.kind === "shot" && o.image < 4),
    false,
  );
  assert.equal(
    contents(starter(), "a1").some((o) => o.image >= 4),
    false,
  );
});
