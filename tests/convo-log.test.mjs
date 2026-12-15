import test from "node:test";
import assert from "node:assert/strict";
import { workingDay } from "../src/campaign.ts";
import { editLedger } from "../src/editLedger.ts";
import { visibleCards } from "../src/grounding.mjs";
import { enroll } from "../src/sections.ts";
import {
  expanded,
  initialSurface,
  saveSurface,
  showComposition,
} from "../src/surface.ts";
import { applyEdit } from "../src/workspace.ts";
import { mixMusic, trimShot } from "../server/media.mjs";
import { validHistory, referencedPlan } from "../server/history.mjs";
import {
  createHistoryLog,
  historyActions,
  historyPayload,
} from "../src/historyLog.ts";

function scene() {
  return {
    title: "Wide edit",
    shots: [
      { id: "shot1", name: "Pier", image: 0, duration: 3, line: "line1" },
      { id: "shot2", name: "Waves", image: 1, duration: 4, line: "" },
    ],
    cuts: [],
    lines: [{ id: "line1", name: "Opening", text: "Listen.", voice: 0 }],
    music: [{ id: "music1", name: "Bell", track: 5, at: 0, volume: 1 }],
    sections: [
      { kind: "shots", items: ["shot1", "shot2"] },
      { kind: "voice", items: ["line1"] },
    ],
  };
}

test("the receipt and log describe the committed mix, independent of the spoken report", () => {
  const board = scene();
  const { board: after, changed } = mixMusic(
    { board, marks: [] },
    { target: "music1", at: 2.6, volume: 0.48 },
  );
  const log = createHistoryLog();
  const input = {
    board,
    after,
    changed,
    transaction: "turn-3",
    text: "Bring this in quietly.",
    reply: "I made a new version.",
  };
  const entry = log.record("wide", board, input);
  const actions = historyActions(input);
  assert.deepEqual(actions, ["Cued Bell at 0:02.6 · 48%"]);
  assert.deepEqual(log.entries[0].actions, actions);
  const pick = { entry, part: "reply", action: 0 };
  const payload = historyPayload(log.entries, pick, "wide");
  assert.ok(validHistory(payload, new Set(changed)));
  assert.equal(payload.quote, actions[0]);
  assert.equal(payload.reply, input.reply);
  assert.doesNotMatch(
    JSON.stringify(payload),
    /turn-3|transaction|action|wide/i,
  );
  for (const bad of [
    { action: -1 },
    { action: 1 },
    { line: 1 },
    { part: "live" },
  ])
    assert.equal(historyPayload(log.entries, { ...pick, ...bad }), undefined);
  for (const status of ["draft", "clarifying", "answered", "failed", "undone"])
    assert.deepEqual(historyActions({ ...input, status }), []);
  assert.deepEqual(
    historyActions({ ...input, after: structuredClone(board) }),
    [],
  );
});

test("picking a past card in another composition never points at a reused slot", () => {
  const log = createHistoryLog();
  const board = scene();
  const entry = log.record("wide", board, {
    selected: ["shot1"],
    text: "Open with this.",
    playhead: { id: "shot1", seconds: 1.2 },
  });
  log.record("square", scene(), { selected: ["shot1"] });
  const pick = { entry, part: "target", target: 0 };
  const history = historyPayload(log.entries, pick, "square");
  assert.ok(validHistory(history, new Set(["shot1"])));
  assert.equal(history.request, "Open with this.");
  assert.equal(history.targets[0].missing, true);
  assert.equal(history.targets[0].name, "Pier");
  assert.equal(history.frame.seconds, 1.2);
  assert.deepEqual(referencedPlan({ history, marks: [] }).marks, []);
  const original = historyPayload(log.entries, pick, "wide");
  assert.deepEqual(referencedPlan({ history: original, marks: [] }).marks, [
    { kind: "group", through: ["shot1"] },
  ]);
  log.clear();
  assert.deepEqual(log.entries, []);
  assert.equal(historyPayload(log.entries, pick), undefined);
});

test("keeping a draft binds just that exchange to undo and redo", () => {
  const log = createHistoryLog();
  const board = scene();
  const { board: after, changed } = trimShot(
    { board, marks: [] },
    { target: "shot1", duration: 2.75 },
  );
  const input = {
    board,
    after,
    changed,
    marks: [{ kind: "point", through: ["shot1"], at: 400 }],
    text: "A little tighter.",
  };
  const entry = log.record("wide", board, { ...input, status: "clarifying" });
  assert.deepEqual(log.entries[0].actions, []);
  log.promote(entry, { ...input, transaction: "first" });
  log.record("wide", after, {
    text: "Keep the ending.",
    selected: ["shot2"],
    changed: ["shot2"],
    transaction: "second",
  });
  const first = () => log.entries[0];
  assert.equal(log.entries.length, 2);
  assert.equal(first().id, entry);
  assert.deepEqual(first().actions, ["Set Pier to 2.75s"]);
  assert.deepEqual(first().visits, [{ at: 0, target: 0 }]);
  assert.deepEqual(
    first().targets.map((t) => t.roles),
    [["pointed", "changed"]],
  );
  assert.equal(first().status, "applied");
  log.promote(entry, { ...input, transaction: "second" });
  log.setUndone("first", true);
  assert.equal(first().status, "undone");
  assert.equal(log.entries[1].status, "applied");
  assert.equal(
    historyPayload(log.entries, { entry, part: "reply", action: 0 }).status,
    "undone",
  );
  log.setUndone("first", false);
  assert.equal(first().status, "applied");
  assert.equal(first().transaction, "first");
});

test("a kept result gets a live thumbnail that follows undo and redo", () => {
  const log = createHistoryLog();
  const board = scene();
  const after = {
    ...board,
    notes: [
      { id: "note1", name: "Reminder", kind: "note", text: "private body" },
    ],
  };
  const input = {
    board,
    after,
    selected: ["shot2"],
    created: "note1",
    changed: ["note1"],
  };
  const entry = log.record("wide", board, { ...input, status: "draft" });
  log.promote(entry, { ...input, transaction: "note" });
  const target = () =>
    historyPayload(log.entries, { entry, part: "target", target: 1 })
      .targets[1];
  assert.equal(target().id, "note1");
  assert.deepEqual(target().roles, ["created"]);
  assert.doesNotMatch(JSON.stringify(log.entries), /private body/);
  log.observe("wide", board);
  assert.equal(target().missing, true);
  log.observe("wide", after);
  assert.equal(target().id, "note1");
});

test("reordering, changing the read and moving loose work produce distinct actions", () => {
  const board = scene();
  const after = structuredClone(board);
  after.sections[0].items.reverse();
  after.shots[0].voiceDelay = 0.4;
  after.lines[0].text = "Listen closely.";
  after.shots[0].look = { warmth: 12 };
  after.shots[1].look = { warmth: 16 };
  after.shots[1].dials = [
    { name: "Sun", amount: 30, samples: [{ warmth: 16 }] },
  ];
  const input = {
    board,
    after,
    beforeOffsets: { music1: { x: 0, y: 2, z: 4 } },
    afterOffsets: { music1: { x: 0, y: 4, z: 6 } },
  };
  assert.deepEqual(historyActions(input), [
    "Reordered Shots",
    "Set delay to 0.4s on Opening",
    "Added Sun control to Waves",
    "Rewrote Opening",
    "Adjusted color on 2 cards",
    "Moved Bell",
  ]);
  assert.deepEqual(historyActions({ ...input, changed: ["line1"] }), [
    "Reordered Shots",
    "Rewrote Opening",
  ]);
});

test("summaries protect private source names, code, media links and documents", () => {
  const board = scene();
  board.shots[0].hidden = true;
  board.cuts.push({
    id: "cut1",
    name: "Outro",
    first: "shot1",
    second: "shot2",
    offset: 0,
  });
  const after = structuredClone(board);
  after.shots[0].look = { warmth: 25 };
  after.cuts[0].dials = [{ name: "Echo", samples: [{ code: "private" }] }];
  after.notes = [
    {
      id: "note1",
      name: "See https://example.invalid",
      text: "private",
      kind: "document",
    },
  ];
  const actions = historyActions({ board, after, changed: ["cut1", "note1"] });
  assert.deepEqual(actions, [
    "Added Echo control to Outro",
    "Added document · See [link]",
    "Adjusted color on Outro",
  ]);
});

// Use the same projected cards and transaction keys as a mounted workspace.
function project() {
  const log = createHistoryLog({ singleSurface: true });
  const ledger = editLedger(initialSurface(workingDay()));
  const page = () => ledger.pages.home;
  const board = () => page().board;
  const scope = () => expanded(page())?.ref ?? "home";
  function observe(reversal) {
    if (reversal) log.setUndone(reversal.key, reversal.undone);
    log.observe(scope(), board());
  }
  function open(id) {
    ledger.view(showComposition(ledger.pages, id));
    observe();
  }
  function save(next) {
    const transaction = ledger.record(saveSurface(ledger.pages, next));
    observe();
    return transaction;
  }
  function ids(entry) {
    const payload = historyPayload(
      log.entries,
      { entry, part: "target", target: 0 },
      scope(),
    );
    assert.ok(
      validHistory(payload, new Set(visibleCards(board()).map((c) => c.id))),
    );
    return payload.targets.map((t) => t.id);
  }
  return { log, ledger, page, board, scope, open, save, ids, observe };
}

test("folds retain loose references, isolate member slots and follow a renumbered shot", () => {
  const { log, scope, board, open, ids, save, page } = project();
  const entry = log.record(scope(), board(), {
    selected: ["shot1", "shot3", "shot5", "note1", "asset1"],
  });
  const outside = [undefined, undefined, "shot5", "note1", "asset1"];
  open();
  assert.deepEqual(ids(entry), outside);
  open("asset2");
  // Both cuts have a shot1. Opening the portrait leaves its spare in
  // Assets. Deliberately add a loose take using the first film's shot3.
  assert.deepEqual(ids(entry), outside);
  assert.ok(!board().shots.some((s) => s.id === "shot3"));
  const loose = { ...board().shots.find((s) => s.id === "shot6"), id: "shot3" };
  save({
    ...page(),
    layout: { ...page().layout, shot3: { x: 1200, y: 0, z: 99 } },
    board: { ...board(), shots: [...board().shots, loose] },
  });
  assert.deepEqual(ids(entry), outside);
  open("asset1");
  const third = board().sections.find((s) => s.kind === "shots").items[2];
  assert.notEqual(third, "shot3");
  assert.deepEqual(ids(entry), ["shot1", third, "shot5", "note1", "asset1"]);
  assert.equal(log.entries[0].page, "film");
});

test("replacing loose work while folded cannot revive a reference in a reopened cut", () => {
  const { log, ledger, page, scope, board, open, ids, save, observe } =
    project();
  const entry = log.record(scope(), board(), { selected: ["shot5", "note1"] });
  open();
  const original = board();
  const removed = {
    ...original,
    shots: original.shots.filter((s) => s.id !== "shot5"),
    notes: original.notes.filter((n) => n.id !== "note1"),
  };
  save({ ...page(), board: removed });
  save({ ...page(), board: structuredClone(original) });
  open("asset1");
  assert.deepEqual(ids(entry), [undefined, undefined]);
  observe(ledger.undo());
  observe(ledger.undo());
  assert.deepEqual(ids(entry), ["shot5", "note1"]);
});

test("a reference to the original stays valid after adding and removing a timeline instance", () => {
  const { log, page, scope, board, open, ids, save } = project();
  const entry = log.record(scope(), board(), { selected: ["shot5"] });
  open("asset2");
  save(enroll(page(), ["shot5"], true));
  assert.deepEqual(ids(entry), ["shot5"]);
  const instance = Object.keys(board().instances).find(
    (id) => board().instances[id] === "shot5",
  );
  assert.ok(instance && instance !== "shot5");
  open("asset1");
  assert.deepEqual(ids(entry), ["shot5"]);
  open("asset2");
  assert.deepEqual(ids(entry), ["shot5"]);
  save(enroll(page(), [instance], false));
  assert.ok(!visibleCards(board()).some((card) => card.id === instance));
  open();
  assert.deepEqual(ids(entry), ["shot5"]);
});

test("correcting the receipt then undoing a kept draft affects only its own exchange", () => {
  const { log, ledger, scope, board, page, open, observe } = project();
  function trim(duration, review) {
    const before = board();
    const { board: after, changed } = trimShot(
      { board: before, marks: [] },
      { target: "shot5", duration },
    );
    const input = {
      board: before,
      after,
      changed,
      selected: ["shot5"],
      text: "Try a trim.",
    };
    const draft =
      review && log.record(scope(), before, { ...input, status: "clarifying" });
    const key = ledger.record(
      saveSurface(ledger.pages, applyEdit(page(), after)),
    );
    const kept = { ...input, transaction: key };
    if (draft) log.promote(draft, kept);
    else log.record(scope(), before, kept);
    observe();
    return key;
  }
  const original = trim(1.5, false);
  observe(ledger.revert(original));
  const correction = trim(2, true);
  const before = board();
  const after = {
    ...before,
    notes: before.notes.map((n) =>
      n.id === "note1" ? { ...n, text: "More room." } : n,
    ),
  };
  const transaction = ledger.record(
    saveSurface(ledger.pages, applyEdit(page(), after)),
  );
  log.record(scope(), before, { after, changed: ["note1"], transaction });
  observe();
  open();
  open("asset1");
  function check(status) {
    assert.deepEqual(
      log.entries.map((e) => e.status),
      ["undone", status, "applied"],
    );
    assert.equal(
      board().notes.find((n) => n.id === "note1").text,
      "More room.",
    );
    assert.equal(
      board().shots.find((s) => s.id === "shot5").duration,
      status === "applied" ? 2 : 2.5,
    );
  }
  check("applied");
  assert.ok(ledger.available(correction));
  observe(ledger.revert(correction));
  check("undone");
  observe(ledger.undo());
  check("applied");
  observe(ledger.redo());
  check("undone");
});

test("a paused frame, a pointed line and a correction have separate roles in the log", () => {
  const board = scene();
  board.lines[0].text = "Wait until Sunday.";
  const after = structuredClone(board);
  after.lines[0].text = "Wait until Monday.";
  const log = createHistoryLog();
  const entry = log.record("wide", board, {
    board,
    after,
    playhead: { id: "board", seconds: 1 },
    marks: [
      { kind: "group", through: ["shot1"], at: 1, playback: true },
      { kind: "hover", through: ["line1"], at: 2 },
    ],
    changed: ["line1"],
    text: "Change Sunday to Monday.",
    reply: "Updated the line.",
    transaction: "revision",
  });
  const action = historyPayload(
    log.entries,
    { entry, part: "reply", action: 0 },
    "wide",
  );
  assert.equal(action.quote, "“Sunday” → “Monday” · Opening");
  const roles = (id) => action.targets.find((target) => target.id === id).roles;
  assert.deepEqual(roles("shot1"), ["frame"]);
  assert.deepEqual(roles("line1"), ["pointed", "changed"]);
});
