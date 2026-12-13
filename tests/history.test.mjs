import { test } from "node:test";
import assert from "node:assert/strict";
import { createHistoryLog, historyPayload } from "../src/historyLog.ts";
import { referencedPlan, validHistory } from "../server/history.mjs";

function board() {
  return {
    title: "Edit",
    shots: [
      { id: "shot1", name: "Wide", image: 0, duration: 3, line: "line1" },
      { id: "shot2", name: "Detail", image: 1, duration: 4, line: "" },
    ],
    lines: [{ id: "line1", name: "Opening", text: "A quiet start.", voice: 0 }],
    cuts: [],
    sections: [
      { kind: "shots", items: ["shot1", "shot2"] },
      { kind: "voice", items: ["line1"] },
    ],
  };
}

test("a session begins empty and exposes only a deliberately chosen exchange", () => {
  const log = createHistoryLog();
  const scene = board();
  assert.deepEqual(log.entries, []);
  assert.equal(log.record("one", scene, {}), undefined);
  const entry = log.record("one", scene, {
    text: "Trim the opening.",
    reply: "Shortened the first shot.",
    source: "typed",
    changed: ["shot1"],
  });
  log.record("two", scene, { text: "Unrelated direction." });
  const one = log.entries.filter((e) => e.page === "one");
  assert.equal(historyPayload(one), undefined);
  const pick = { entry, part: "reply", line: 1 };
  assert.equal(historyPayload(one, { ...pick, line: 0 }), undefined);
  assert.equal(historyPayload(one, { ...pick, line: 8 }), undefined);
  assert.equal(
    historyPayload(one, { entry, part: "target", target: 3 }),
    undefined,
  );
  assert.equal(
    historyPayload(
      log.entries.filter((e) => e.page === "two"),
      pick,
    ),
    undefined,
  );
  assert.deepEqual(historyPayload(one, pick), {
    request: "Trim the opening.",
    reply: "Shortened the first shot.",
    source: "typed",
    status: "applied",
    typed: true,
    part: "reply",
    quote: "Shortened the first shot.",
    targets: [{ id: "shot1", name: "Wide", kind: "shot", roles: ["changed"] }],
  });
  log.clear("one");
  assert.equal(historyPayload(log.entries, pick), undefined);
  assert.deepEqual(
    log.entries.map((e) => e.page),
    ["two"],
  );
  assert.equal(createHistoryLog().entries.length, 0);
});

test("spoken directions preserve pauses, replies and repeated timed pointings", () => {
  const log = createHistoryLog();
  const speech = [
    {
      text: "Start here. Then cut there.",
      start: 10000,
      end: 14000,
      replies: [{ after: "Start here.", text: "Which ending?" }],
      focus: [
        { id: "shot1", at: 10200, words: "Start here." },
        { id: "shot2", at: 12900, words: "Then cut there." },
      ],
    },
    {
      text: "Hold the first picture.",
      start: 14500,
      end: 15600,
      focus: [{ id: "shot1", at: 14800, words: "Hold the first picture." }],
    },
  ];
  const entry = log.record("one", board(), {
    speech,
    reply: "Held the opening.",
    marks: [{ kind: "hover", to: "shot2", through: ["shot2"], at: 12900 }],
    changed: ["shot1"],
  });
  const item = log.entries[0];
  assert.deepEqual(
    item.lines.map((l) => l.part),
    ["request", "live", "request", "request", "reply"],
  );
  assert.equal(
    item.request,
    "Start here. Then cut there. Hold the first picture.",
  );
  const payload = historyPayload(log.entries, { entry, part: "live", line: 1 });
  assert.equal(payload.quote, "Which ending?");
  assert.deepEqual(payload.replies, speech[0].replies);
  assert.deepEqual(
    payload.visits.map((v) => [payload.targets[v.target].name, v.at, v.words]),
    [
      ["Wide", 200, "Start here."],
      ["Detail", 2900, "Then cut there."],
      ["Wide", 4800, "Hold the first picture."],
    ],
  );
  assert.equal(payload.targets.length, 2);
  assert.deepEqual(payload.targets.find((t) => t.id === "shot1").roles, [
    "pointed",
    "changed",
  ]);
  payload.visits[0].words = "New words.";
  payload.targets[0].roles.length = 0;
  payload.replies.length = 0;
  assert.equal(item.visits[0].words, "Start here.");
  assert.deepEqual(item.targets[0].roles, ["pointed"]);
  assert.equal(item.replies.length, 1);
});

test("corrected words stay separate from earlier captions and inspector drafts", () => {
  const log = createHistoryLog();
  const scene = board();
  const after = structuredClone(scene);
  after.lines[0].text = "A brighter start.";
  const entry = log.record("edit", scene, {
    source: "inspector",
    status: "draft",
    speech: [
      {
        text: "Set level to 60 percent.",
        replies: [
          { after: "Set level to 90 percent.", text: "I can adjust that." },
        ],
        start: 100,
        end: 500,
        focus: [],
      },
    ],
    selected: ["line1"],
    changed: ["line1"],
    after,
  });
  const payload = historyPayload(log.entries, {
    entry,
    part: "target",
    target: 0,
  });
  assert.equal(payload.status, "draft");
  assert.equal(payload.source, "inspector");
  assert.equal(payload.request, "Set level to 60 percent.");
  assert.equal(payload.targets[0].detail, "A quiet start.");
  assert.doesNotMatch(JSON.stringify(payload), /90 percent|brighter/);
});

test("overlapping live captions keep replies between the right user phrases", () => {
  const log = createHistoryLog();
  log.record("edit", board(), {
    speech: [
      {
        text: "First. A little longer. Stop there.",
        start: 1000,
        end: 6000,
        focus: [{ id: "shot1", at: 1200, words: "First." }],
        replies: [
          { after: "First.", text: "How long?" },
          { after: "First. A little longer.", text: "Another second?" },
        ],
      },
    ],
    marks: [
      { kind: "hover", through: ["shot1"], at: 1200 },
      { kind: "point", through: ["shot1"], at: 5000 },
    ],
  });
  const { lines, visits } = log.entries[0];
  assert.deepEqual(
    lines.map(({ text }) => text),
    [
      "First.",
      "How long?",
      "A little longer.",
      "Another second?",
      "Stop there.",
    ],
  );
  assert.deepEqual(
    visits.map(({ at }) => at),
    [200, 4000],
  );
});

test("an ordered selection and a link name only intentional targets", () => {
  const scene = board();
  const log = createHistoryLog();
  const entry = log.record("edit", scene, {
    marks: [
      { kind: "group", through: ["shot2", "shot1"], at: 13 },
      {
        kind: "link",
        through: ["shot1", "note1", "line1"],
        from: "shot1",
        to: "line1",
        at: 15,
      },
    ],
    reply: "Paired the opening.",
    changed: ["shot1", "line1"],
  });
  const payload = historyPayload(log.entries, {
    entry,
    part: "target",
    target: 0,
  });
  assert.equal(payload.pointed, 0);
  assert.equal(payload.request, "");
  assert.deepEqual(
    payload.targets.map(({ id, roles }) => [id, roles]),
    [
      ["shot2", ["selected"]],
      ["shot1", ["selected", "from", "changed"]],
      ["line1", ["to", "changed"]],
    ],
  );
});

test("a serialized reference can ground a new plan without overriding fresh marks", () => {
  const scene = board();
  const log = createHistoryLog();
  const entry = log.record("edit", scene, {
    speech: [
      {
        text: "Hold this frame.",
        start: 4000,
        end: 5000,
        focus: [{ id: "shot1", at: 4250, words: "this frame" }],
        replies: [{ after: "Hold", text: "Which picture?" }],
      },
    ],
    reply: "Held the wide shot.",
    changed: ["shot1"],
    playhead: { id: "board", seconds: 1.25, speaking: true },
  });
  const visible = new Set(["shot1", "shot2", "line1"]);
  function plan(pick, marks = []) {
    const history = JSON.parse(
      JSON.stringify(historyPayload(log.entries, { entry, ...pick })),
    );
    assert.ok(validHistory(history, visible));
    return referencedPlan({ history, marks }).marks;
  }
  const thumbnail = { part: "target", target: 0 };
  const fresh = [{ kind: "group", through: ["shot2"] }];
  assert.deepEqual(plan(thumbnail), [{ kind: "group", through: ["shot1"] }]);
  assert.deepEqual(plan(thumbnail, fresh), fresh);
  assert.deepEqual(plan({ part: "live", line: 1 }), []);
  assert.deepEqual(plan({ part: "reply", line: 3 }), []);
  log.observe("edit", { ...scene, shots: [] });
  visible.delete("shot1");
  assert.deepEqual(plan(thumbnail), []);
});

test("a paused cut keeps its actual picture and audible source, with no hidden editable IDs", () => {
  const scene = board();
  scene.cuts.push({
    id: "cut1",
    name: "Joined view",
    first: "shot1",
    second: "shot2",
    before: 2,
    after: 3,
    offset: 0.5,
  });
  scene.shots.forEach((s) => {
    s.hidden = true;
  });
  scene.sections[0].items = ["cut1"];
  const log = createHistoryLog();
  const entry = log.record("edit", scene, {
    selected: ["cut1"],
    playhead: { id: "cut1", seconds: 2.25 },
    text: "Warm this frame.",
    changed: ["shot2"],
  });
  assert.deepEqual(log.entries[0].targets[0].pictures, [{ image: 1 }]);
  const payload = historyPayload(log.entries, {
    entry,
    part: "target",
    target: 0,
  });
  assert.deepEqual(payload.frame, {
    target: 0,
    seconds: 2.25,
    sourceSeconds: 0.25,
    name: "Detail",
    sound: "Wide",
  });
  assert.deepEqual(payload.targets[0].roles, ["selected", "frame", "changed"]);
  assert.equal(payload.targets.length, 1);
  assert.doesNotMatch(JSON.stringify(payload), /shot1|shot2/);
});

test("board playback preserves the edit clock, local clip time and spoken line", () => {
  const scene = board();
  const log = createHistoryLog();
  log.record("edit", scene, {
    playhead: { id: "board", seconds: 3.75, speaking: true },
  });
  const entry = log.entries[0];
  assert.equal(entry.frame.seconds, 3.75);
  assert.equal(entry.frame.sourceSeconds, 0.75);
  assert.equal(entry.frame.name, "Detail");
  assert.equal(entry.frame.voice, "Opening");
  assert.equal(entry.targets[entry.frame.target].id, "shot2");
  log.record("edit", scene, {
    text: "Check the ending.",
    playhead: { id: "board", seconds: 99 },
  });
  assert.equal(log.entries.at(-1).frame, undefined);
});

test("deletion and ID reuse never retarget a past reference, including identical copies", () => {
  const scene = board();
  const log = createHistoryLog();
  const entry = log.record("one", scene, { selected: ["shot1", "line1"] });
  const target = () =>
    historyPayload(log.entries, { entry, part: "target", target: 0 })
      .targets[0];
  const edited = structuredClone(scene);
  edited.shots[0].duration = 2.75;
  edited.shots[0].name = "Opening shot";
  log.observe("one", edited);
  assert.equal(target().id, "shot1");
  assert.equal(target().name, "Wide");
  log.observe("two", { ...scene, shots: [] });
  assert.equal(target().id, "shot1");
  log.observe("one", { ...edited, shots: edited.shots.slice(1) });
  assert.equal(target().missing, true);
  assert.equal("id" in target(), false);
  log.observe("one", structuredClone(scene));
  assert.equal(target().missing, true);
  log.observe("one", scene);
  assert.equal(target().id, "shot1");
  const swap = structuredClone(scene);
  swap.shots[0].image = 3;
  log.observe("one", swap);
  assert.equal(target().missing, true);
  assert.deepEqual(log.entries[0].targets[0].pictures, [{ image: 0 }]);
});

test("new assets, graphics and audio keep small, independent media snapshots", () => {
  const scene = board();
  scene.music = [
    { id: "music1", name: "Footsteps", track: 4, volume: 0.7, at: 4.2 },
  ];
  scene.graphics = [
    {
      id: "graphic1",
      name: "End title",
      text: "Evening",
      style: "title",
      color: "#ffffff",
    },
  ];
  const after = structuredClone(scene);
  after.assets = [
    {
      id: "asset1",
      name: "New cut",
      ref: "private-source",
      cover: 2,
      description: "Private brief",
    },
  ];
  const log = createHistoryLog();
  const entry = log.record("edit", scene, {
    source: "create",
    text: "Make an edit.",
    selected: ["music1", "graphic1"],
    created: "asset1",
    changed: ["asset1"],
    after,
  });
  scene.graphics[0].text = "Night";
  scene.music[0].track = 6;
  const [music, graphic, asset] = log.entries[0].targets;
  assert.equal(music.track, 4);
  assert.equal(music.detail, "Cue at 0:04.2");
  assert.equal(graphic.art.text, "Evening");
  assert.equal(asset.pictures[0].image, 2);
  assert.deepEqual(asset.roles, ["created"]);
  const pick = { entry, part: "target", target: 2 };
  const payload = historyPayload(log.entries, pick);
  assert.equal(payload.targets[2].id, "asset1");
  assert.doesNotMatch(
    JSON.stringify(log.entries),
    /private-source|Private brief/,
  );
  const other = structuredClone(after);
  other.assets[0].ref = "other";
  log.observe("edit", other);
  assert.equal(historyPayload(log.entries, pick).targets[2].missing, true);
});

test("a picture replaced by the exchange itself can only be addressed again after undo", () => {
  const scene = board();
  const replacement = structuredClone(scene);
  replacement.shots[0].image = 2;
  const log = createHistoryLog();
  const entry = log.record("edit", scene, {
    selected: ["shot1"],
    after: replacement,
    changed: ["shot1"],
    status: "applied",
  });
  const pick = { entry, part: "target", target: 0 };
  assert.equal(historyPayload(log.entries, pick).targets[0].missing, true);
  assert.equal(log.entries[0].targets[0].pictures[0].image, 0);
  log.observe("edit", scene);
  assert.equal(historyPayload(log.entries, pick).targets[0].id, "shot1");
  log.observe("edit", replacement);
  assert.equal(historyPayload(log.entries, pick).targets[0].missing, true);
});

test("large boards, documents, sample paths and URLs are not retained or sent", () => {
  const scene = board();
  scene.shots[0].image = 12345678;
  scene.shots[0].dials = [
    { name: "Control", samples: new Array(101).fill("sample") },
  ];
  scene.notes = [
    {
      id: "note1",
      name: "Brief",
      kind: "document",
      text: "Private document body",
    },
    { id: "note2", name: "Unrelated", kind: "note", text: "Unrelated note" },
  ];
  const log = createHistoryLog();
  const entry = log.record("edit", scene, {
    selected: ["note1", "shot1"],
    text: "Check https://example.invalid/reference and blob:private-content now.",
    marks: [
      {
        kind: "group",
        through: ["shot1"],
        points: new Array(2000).fill([313, 811]),
      },
    ],
  });
  assert.doesNotMatch(
    JSON.stringify(log.entries),
    /Unrelated|Private document|sample|313,811|blob:|https:/,
  );
  const payload = historyPayload(log.entries, {
    entry,
    part: "target",
    target: 1,
  });
  assert.doesNotMatch(
    JSON.stringify(payload),
    /12345678|pictures|dials|points|life|page/,
  );
});

test("history is bounded across pages and within each exchange", () => {
  const scene = board();
  const log = createHistoryLog();
  for (let i = 0; i < 150; i++) log.record("first", scene, { text: String(i) });
  assert.equal(log.entries.length, 60);
  assert.equal(log.entries[0].request, "90");
  for (let i = 0; i < 150; i++) log.record(String(i), scene, { text: "Next" });
  assert.equal(log.entries.length, 120);
  assert.ok(log.entries.every((item) => item.page !== "first"));
  const entry = log.record("last", scene, {
    selected: Array.from({ length: 50 }, (_, i) => "shot" + (i + 1)),
    speech: [
      {
        text: "Word ".repeat(2000),
        start: 100,
        end: 200,
        focus: Array.from({ length: 50 }, (_, i) => ({
          at: i + 100,
          id: "shot1",
        })),
        replies: Array.from({ length: 25 }, () => ({
          after: "Word",
          text: "Reply",
        })),
      },
    ],
    reply: "Result ".repeat(500),
  });
  const data = historyPayload(log.entries, { entry, part: "request", line: 0 });
  assert.equal(data.targets.length, 24);
  assert.equal(data.visits.length, 32);
  assert.equal(data.replies.length, 8);
  assert.equal(data.request.length, 2000);
  assert.equal(data.reply.length, 600);
});

test("an earlier picture follows a swap in both directions, including the exchange that swapped it", () => {
  const original = board(),
    next = structuredClone(original);
  [next.shots[0].image, next.shots[1].image] = [1, 0];
  [next.shots[0].name, next.shots[1].name] = ["Detail", "Wide"];
  const log = createHistoryLog();
  const first = log.record("one", original, {
    selected: ["shot1"],
    text: "What is this?",
  });
  const swap = log.record("one", original, {
    after: next,
    changed: ["shot1", "shot2"],
    marks: [
      { kind: "link", from: "shot1", to: "shot2", through: ["shot1", "shot2"] },
    ],
  });
  const card = (entry) =>
    historyPayload(log.entries, { entry, part: "target", target: 0 })
      .targets[0];
  for (const entry of [first, swap]) {
    assert.equal(card(entry).id, "shot2");
    assert.equal(card(entry).name, "Wide");
  }
  log.observe("one", original);
  assert.equal(card(first).id, "shot1");
  assert.equal(card(swap).id, "shot1");
  log.observe("one", next);
  assert.equal(card(first).id, "shot2");
});
