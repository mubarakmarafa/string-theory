import { assignLine } from "../src/narration.mjs";
import { reviseWords } from "./wording.mjs";
import { spotIds } from "./pointing.mjs";
import { cast } from "../src/sources.mjs";
import { swapPictures } from "../src/clipReferences.mjs";
import { boardTools, runPlan, withoutOverlap } from "./runtime.mjs";
import {
  readBoard,
  neighbors,
  trackParents,
  voiceTargets,
  visibleCards,
} from "../src/grounding.mjs";
import {
  author,
  authoringTools,
  libraryItem,
  readCatalog,
  authoringContext,
} from "./authoring.mjs";
import {
  editable,
  selectedIds,
  addressedIds,
  gestureOrder,
  activeFrame,
  performanceTargets,
  scriptScope,
  voiceScope,
} from "./scope.mjs";
import { nextCutId } from "./join.mjs";
import { referencedPlan } from "./history.mjs";
import { guide, reference } from "./guide.mjs";
import { choicesFor, tool, pick, sides } from "./choices.mjs";
import { planEdits, needsOutline } from "./outline.mjs";
import { validOutline } from "../src/planValidation.mjs";
import { respond } from "./respond.mjs";

export { readBoard };

const text = { type: "string" };
const sliders = ["saturation", "contrast", "brightness", "warmth"];
const controls = {
  type: "array",
  minItems: 1,
  maxItems: sliders.length,
  description: "Ordered sliders for the inspector. Each key may appear once.",
  items: {
    type: "object",
    properties: {
      key: pick(...sliders),
      value: {
        type: ["integer", "null"],
        minimum: -100,
        maximum: 100,
        description:
          "Absolute setting. Zero is neutral. Use null to leave a slider without changing its value.",
      },
    },
    required: ["key", "value"],
    additionalProperties: false,
  },
};
const report = tool(
  "report",
  "Use alone. Answer for questions about the board or how to do something. Clarify when an edit needs a missing target, choice or supported alternative. Use display names. Omit internal IDs. Up to 145 characters.",
  { purpose: pick("answer", "clarify"), message: text },
);

// Build the choices from the visible cards in this request. No numbered
// placeholders, hidden cut sources or cards from another board are targets.
function toolsFor({ board, marks, speech }) {
  const shots = board.shots.filter((s) => !s.hidden).map((s) => s.id);
  const pictures = voiceTargets(board).map((s) => s.id);
  const lines = board.lines.map((l) => l.id);
  const cuts = board.cuts?.map((c) => c.id) ?? [];
  const spoken = speech.some((s) => s.text?.trim());
  const result = (tools, batch = false, connection) => ({
    connection,
    shots,
    pictures,
    lines,
    spoken,
    tools,
    batch,
  });
  if (!spoken && marks.length && marks.every((m) => m.kind === "group"))
    return result([report]);

  const assign = (shot, line) =>
    tool(
      "assign",
      "Use a voice line for one picture in playback. Use a direction for a line described by its location relative to the picture, otherwise use its ID.",
      { shot, line },
    );
  const swap = (first, second) =>
    tool(
      "swap",
      "Exchange two pictures. With one timeline shot and one loose take, replace the shot and keep the loose take. Keep script timing.",
      { first, second },
    );
  // A single silent link supplies both operands. Leave a clarification
  // available, but never suggest an unrelated edit.
  if (!spoken && marks.length === 1 && marks[0].kind === "link") {
    const { from, to } = marks[0];
    const target = [from, to].find((id) => pictures.includes(id));
    const script = [from, to].find((id) => lines.includes(id));
    if (target && script)
      return result([assign(pick(target), pick(script)), report], false, {
        name: "assign",
        args: { shot: target, line: script },
      });
    if (from !== to && shots.includes(from) && shots.includes(to))
      return result([swap(pick(from), pick(to)), report], false, {
        name: "swap",
        args: { first: from, second: to },
      });
    return result([report]);
  }

  const tools = [
    report,
    tool("undo", "Roll back the previous edit. Use on its own.", {}),
  ];
  if (lines.length) {
    const line = pick(...lines);
    tools.push(
      tool(
        "rewrite",
        "Revise an existing voice line in place, including rewrites and dubbing. For a specific word or phrase prefer replace_words.",
        {
          line,
          words: {
            ...text,
            description: "The complete revised script, up to 120 characters.",
          },
        },
      ),
      tool(
        "cast",
        "Change the speaker for a line. Mara is lighter, Leo deeper and Nell has a dry British delivery. For a picture use its assigned line.",
        {
          line,
          voice: pick(...cast),
        },
      ),
    );
    if (spoken)
      tools.push(
        tool(
          "replace_words",
          "Correct a word or phrase in one existing voice line. Keep all surrounding text, voice, timing and placement. Use rewrite for a full revision.",
          {
            line,
            find: {
              ...text,
              description:
                "One unique, verbatim span of the current line text. Include surrounding words if needed.",
            },
            replacement: {
              ...text,
              description:
                "Only the replacement for that span. Keep any surrounding words included in find.",
            },
          },
        ),
      );
    if (pictures.length)
      tools.push(
        assign(pick(...pictures), spoken ? pick(...lines, ...sides) : line),
      );
  }
  if (shots.length >= 2) tools.push(swap(pick(...shots), pick(...shots)));
  if (!spoken) return result(tools, true);
  if (shots.length || cuts.length)
    tools.push(
      tool(
        "grade",
        "Create or refine a color treatment on an existing shot. Use only when asked to adjust the picture or its controls. For a paused clip use frame.",
        {
          shot: pick(...shots, ...sides, "frame"),
          name: {
            ...text,
            description: "A short look name, up to 36 characters.",
          },
          controls,
        },
      ),
    );
  const boardActions = {
    arrange: visibleCards(board).length,
    move: visibleCards(board).length,
    tidy: pictures.length && lines.length,
    control: shots.length || cuts.length || lines.length,
    join: shots.length >= 2 || cuts.length,
    edit_cut: cuts.length || shots.length >= 2,
    mix_voice: lines.length,
    mix_music: board.music?.length,
    graphic: board.sections || board.graphics?.length,
    reframe: board.assets?.some((a) => a.frame),
    place_read:
      !board.workspace && board.sections && pictures.length && lines.length,
    trim_shot: board.sections && shots.length,
    shot_sound: board.sections && shots.length,
    alternate_take: lines.length,
    handoff: lines.length >= 2,
  };
  for (const action of boardTools) {
    const { name, description, parameters } = action.function;
    if (!boardActions[name]) continue;
    if (name !== "join") {
      tools.push(action);
      continue;
    }
    const shot = { type: ["string", "null"], enum: [...shots, null] };
    tools.push(
      tool(name, description, {
        ...parameters.properties,
        first: shot,
        second: shot,
        target: { type: ["string", "null"], enum: [...cuts, null] },
      }),
    );
  }
  return result(tools, true);
}

export function readString({
  board,
  marks,
  speech,
  spots,
  expanded,
  otherStrips,
}) {
  const cards = new Map(visibleCards(board).map((c) => [c.id, c.name]));
  const parents = trackParents(board, expanded);
  for (const { id, name, parent } of otherStrips ?? []) {
    cards.set(id, name);
    parents.set(id, { id: parent.id, name: parent.name, track: parent.track });
  }
  const target = (id) =>
    id && {
      id,
      name: cards.get(id),
      ...(parents.has(id) && { parent: parents.get(id) }),
    };
  const order = gestureOrder(marks);
  return {
    ...(order.length > 1 && { order }),
    ...(spots?.length && {
      spots: spotIds(spots).map((id, i) => ({
        id,
        ...spots[i],
        from: target(spots[i].from),
      })),
    }),
    marks: marks.map((m) => ({
      kind: m.playback ? "frame" : m.kind,
      ...(m.shape && { shape: m.shape }),
      start: m.kind === "circle" ? undefined : target(m.from),
      end: m.kind === "circle" ? undefined : target(m.to),
      objects: m.through.map(target),
      at: m.at,
      until: m.end,
      points: m.points,
      speech: m.speech,
    })),
    speech: speech.map((s) => ({
      ...s,
      focus: (s.focus ?? []).map((f) => ({ ...f, ...target(f.id) })),
    })),
  };
}
function validControls(values) {
  return (
    Array.isArray(values) &&
    values.length >= controls.minItems &&
    values.length <= controls.maxItems &&
    values.every(
      (v) =>
        v &&
        Object.keys(v).length === 2 &&
        sliders.includes(v.key) &&
        (v.value === null ||
          (Number.isInteger(v.value) && Math.abs(v.value) <= 100)),
    ) &&
    new Set(values.map((v) => v.key)).size === values.length
  );
}

function validArgs(schema, args) {
  return (
    schema &&
    args &&
    !Array.isArray(args) &&
    typeof args === "object" &&
    Object.keys(args).length === schema.required.length &&
    schema.required.every((key) => {
      const field = schema.properties[key];
      const value = args[key];
      if (field === controls) return validControls(value);
      return (
        typeof value === "string" && (!field.enum || field.enum.includes(value))
      );
    })
  );
}

function briefReply(text) {
  const words = text.trim();
  if (words.length <= 145) return words;
  const sentences = words.match(/[^.!?。？！]+[.!?。？！]+/gu) ?? [];
  const question = sentences.findLast(
    (s) => /[?？]/u.test(s) && s.length <= 145,
  );
  return (
    question ||
    sentences.find((s) => s.length <= 145) ||
    "Could you name the card and the change you want?"
  ).trim();
}

// Apply a complete batch to a copy. An invalid tool argument never leaves a
// half-applied edit. The readback is derived from the actual mutation.
export function perform(input, calls) {
  const { board, canUndo } = input;
  const next = structuredClone(board),
    changes = new Set(),
    reports = [];
  const unchanged = [];
  const get = (id) => {
    const obj = [...next.shots, ...next.lines, ...(next.cuts ?? [])].find(
      (x) => x.id === id,
    );
    if (!obj) throw Error("Missing target");

    return obj;
  };
  const review = (report) => ({ board, review: true, report, changed: [] });
  if (!calls?.length) return review("Which shot or line should I change?");
  const {
    tools: available,
    spoken,
    batch,
    lines,
    pictures,
    shots,
  } = toolsFor(input);
  const ids = selectedIds(input.marks, { includeLinks: false });
  const pickedShots = ids?.filter((id) => pictures.includes(id)) ?? [];
  const pickedLines = ids?.filter((id) => lines.includes(id)) ?? [];
  // A link supplies its own pair. Speech can correct either end while
  // keeping the other, independently of any earlier selection.
  const linked = (a, b) =>
    input.marks.some(({ kind, from, to }) => {
      if (kind !== "link") return false;
      const first = from === a || to === a;
      const second = from === b || to === b;
      return spoken ? first || second : first && second;
    });
  // Validate against the original selection once. A swap carries that
  // picture to another slot even if the grade arrives later in the batch.
  const playing = activeFrame(input);
  let frame = playing?.picture;
  if (!batch && calls.length !== 1)
    return review("Which pair should I change?");
  for (const { name, args } of calls) {
    const schema = available.find((t) => t.function.name === name)?.function
      .parameters;
    if (!validArgs(schema, args)) {
      if (available.length === 1)
        return review("What would you like to do with the selection?");
      if (!batch)
        return review(
          "That edit missed the linked pair. Can you check the two ends?",
        );
      throw Error("Invalid tool");
    }
    if (name === "report") {
      const message = briefReply(args.message);
      if (!message) return review("What would you like to do?");
      return args.purpose === "answer"
        ? { board, changed: [], report: message, answer: true, review: false }
        : review(message);
    }
    if (name === "rewrite" || name === "replace_words" || name === "cast") {
      const scope = scriptScope({ ...input, board: next });
      if (!editable(scope, args.line))
        return review("Which selected voice line should I change?");
      const conflict = voiceScope(scope, args.line);
      if (conflict) return review(conflict);
    }
    if (name === "undo")
      return canUndo
        ? { undo: true, report: "Undid the last edit." }
        : review("There’s no earlier edit to undo.");
    if (name === "assign") {
      const s = get(args.shot);
      const relative = sides.includes(args.line);
      const id = relative
        ? neighbors(input.world ?? input.layout ?? {}, s.id)?.[args.line]
        : args.line;
      if (!lines.includes(id))
        return review(
          "I can't find a clear match near " +
            s.name +
            ". Which line do you mean?",
        );
      if (
        !linked(s.id, id) &&
        ((ids && !ids.includes(s.id) && !ids.includes(id)) ||
          (pickedShots.length && !pickedShots.includes(s.id)) ||
          (pickedLines.length && !pickedLines.includes(id)))
      )
        return review("Which selected picture and line should I pair?");
      const l = get(id);
      const placed = next.sections?.some(
        (section) => section.kind === "shots" && section.items.includes(s.id),
      );
      const voices = next.sections?.find((section) => section.kind === "voice");
      // A loose read can remember its old picture. Repeating an explicit
      // link puts that read back into playback, even if the ID is the same.
      const restored = placed && voices && !voices.items.includes(l.id);
      if (restored) voices.items.push(l.id);
      if (!restored && s.line === l.id) {
        unchanged.push(l.name + " over " + s.name);
        continue;
      }
      changes.add(s.id).add(l.id);
      assignLine(s, l.id);
      reports.push(l.name + " over " + s.name);
    }
    if (name === "swap") {
      if (
        args.first === args.second ||
        (!linked(args.first, args.second) &&
          ((ids && !ids.includes(args.first) && !ids.includes(args.second)) ||
            (pickedShots.length > 1 &&
              ![args.first, args.second].every((id) =>
                pickedShots.includes(id),
              ))))
      )
        return review("Which two pictures should trade places?");
      const a = get(args.first),
        b = get(args.second);
      Object.assign(next, swapPictures(next, a, b));
      const changed = [a, b].filter((s) => get(s.id) !== s);
      for (const s of changed) changes.add(s.id);
      if (changed.length === 1) {
        const slot = changed[0];
        reports.push("Replaced " + slot.name + " with " + get(slot.id).name);
        if (frame === slot.id) frame = undefined;
      } else {
        reports.push("Swapped " + a.name + " and " + b.name);
        if (frame === a.id) frame = b.id;
        else if (frame === b.id) frame = a.id;
      }
    }
    if (name === "grade") {
      let id = args.shot;
      if (id === "frame") {
        if (!frame || !next.shots.some((s) => s.id === frame))
          return review("Pause on the picture you mean, then try again.");
        id = frame;
      } else if (sides.includes(id)) {
        const anchor = ids?.length === 1 ? ids[0] : undefined;
        id =
          anchor && neighbors(input.world ?? input.layout ?? {}, anchor)?.[id];
        if (!shots.includes(id))
          return review("Which nearby picture do you mean?");
      } else if (!editable(input, id)) {
        return review("Which selected picture should I adjust?");
      }
      const s = get(id);
      const title = args.name.trim();
      if (!title || title.length > 36 || /[\r\n]/.test(title))
        return review("What short name should I use for this look?");
      const look = { name: title, controls: args.controls.map((c) => c.key) };
      for (const key of sliders) {
        const setting = args.controls.find((c) => c.key === key);
        look[key] = setting?.value ?? s.look?.[key] ?? 0;
      }
      if (JSON.stringify(s.look) === JSON.stringify(look)) {
        unchanged.push(title + " on " + s.name);
        continue;
      }
      if (s.dials) {
        const adjusted = look.controls.filter(
          (key) => look[key] !== (s.look?.[key] ?? 0),
        );
        s.dials = withoutOverlap(s.dials, adjusted);
      }
      s.look = look;
      // An imported cut owns its private source frames. The visible card
      // is the only target a user can select or undo from the board.
      changes.add(s.hidden ? (playing.cue ?? playing.card) : s.id);
      reports.push(title + " on " + s.name);
    }
    if (name === "rewrite" || name === "replace_words") {
      const l = get(args.line);
      const { words, summary, question } = reviseWords(l, args);
      if (question) return review(question);
      if (l.text === words) {
        unchanged.push(l.name);
        continue;
      }
      changes.add(l.id);
      l.text = words;
      reports.push(summary);
    }
    if (name === "cast") {
      const l = get(args.line);
      const voice = cast.indexOf(args.voice);
      if (voice < 0) return review("Which voice should I use?");
      if (l.voice === voice) {
        unchanged.push(args.voice + " on " + l.name);
        continue;
      }
      changes.add(l.id);
      l.voice = voice;
      reports.push(args.voice + " on " + l.name);
    }
  }
  const report = reports.join(". ") + ".";
  if (JSON.stringify(board) === JSON.stringify(next))
    return {
      ...review(
        "Already set. " + (unchanged.length ? unchanged[0] + "." : report),
      ),
      unchanged: true,
    };
  // When two gestures compete for one shot, keep the choice visible for review.
  const assignments = calls
    .filter((c) => c.name === "assign")
    .map((c) => c.args.shot);
  const tentative = input.marks.some(
    (m) => m.uncertain && !input.speech.some((s) => s.start > m.end),
  );
  const ambiguous =
    tentative || new Set(assignments).size !== assignments.length;
  if (tentative)
    return {
      board: next,
      changed: [...changes],
      report: report + " Is that the right match?",
      review: true,
    };
  return { board: next, changed: [...changes], report, review: ambiguous };
}

// A tool can use a local source alongside the selection, for example to
// join two clips. Keep this extra scope out of the gesture transcript.
function withSource(plan, local) {
  if (!local) return plan;
  const selected = selectedIds(plan.marks) ?? [];
  if (selected.includes(local)) return plan;
  // Pair tools need one unambiguous set of operands. Preserve every
  // directed link, including any uncertain endpoint that needs review.
  const rest = plan.marks.filter(
    (m) => !["group", "circle", "point"].includes(m.kind),
  );
  return {
    ...plan,
    marks: [...rest, { kind: "group", through: [...selected, local] }],
  };
}

// Resting a pointer on the board is still useful evidence for “this”.
// It mustn't hide a different source explicitly named in a direction.
// Keep the original pointing transcript in readString either way.
function scopeForTools(input) {
  if (
    input.library ||
    !input.marks.length ||
    input.marks.some((m) => m.kind !== "hover")
  )
    return input;
  const words = input.speech
    .map((s) => s.text)
    .join(" ")
    .toLowerCase();
  const hovered = new Set(input.marks.flatMap((m) => m.through));
  // A timeline instance often has the same name as its loose source.
  // Mentioning that shared name still means the one under the pointer.
  const cards = visibleCards(input.board);
  const visited = new Set(
    cards.filter((c) => hovered.has(c.id)).map((c) => c.name.toLowerCase()),
  );
  const named = cards.some(
    (c) =>
      c.name?.trim().length >= 3 &&
      !visited.has(c.name.toLowerCase()) &&
      words.includes(c.name.toLowerCase()),
  );
  return named || input.step?.finished.length ? { ...input, marks: [] } : input;
}

export async function direct(request, key) {
  const library = libraryItem(request);
  if (
    request.library !== undefined &&
    (!library || !request.speech.some((s) => s.text?.trim()))
  )
    return {
      board: request.board,
      changed: [],
      review: true,
      report: library
        ? "What should I do with " + library.name + "?"
        : "I can’t find that item in Assets. Point to it again.",
    };
  const gestures = referencedPlan(request);
  const input = withSource(scopeForTools(gestures), library?.local);
  if (input.history) {
    const missing = input.history.targets[input.history.pointed]?.missing;
    const silent = !input.speech.some((s) => s.text?.trim());
    if (silent || (missing && !input.marks.length && !library))
      return {
        board: input.board,
        changed: [],
        review: true,
        report: silent
          ? "What should I do with that moment?"
          : "That card is gone. Point to a new one to use instead.",
      };
  }
  const {
    tools: choices,
    spoken,
    shots,
    lines,
    batch,
    connection,
  } = toolsFor(input);
  // The endpoints of a single silent link fully specify the action. Keep
  // exactly the same validation and tentative preview as a spoken turn.
  if (!spoken && !batch && !input.inspector && !input.brief) {
    if (connection) return perform(input, [connection]);
    return {
      board: input.board,
      changed: [],
      review: true,
      report:
        input.marks[0]?.kind === "link"
          ? "What should I do with these two cards?"
          : "What would you like to do with the selection?",
    };
  }
  const creating =
    spoken &&
    !input.inspector &&
    (input.brief || input.board.sections || library);
  const catalog = creating ? readCatalog(input, library) : [];
  const scene = readBoard(
    input.board,
    input.layout,
    input.world,
    addressedIds(input.marks),
    input.expanded,
  );
  const context = {
    ...reference(gestures, scene),
    ...(creating &&
      !input.brief &&
      input.expanded && { expanded: input.expanded }),
    library,
    ...(creating && authoringContext(catalog)),
    step: input.step,
    string: readString(gestures),
  };
  if (creating) choices.push(...authoringTools(input, catalog, tool));
  const { tools, pair } = choicesFor(input, choices, {
    shots,
    lines,
    spoken,
  });
  const canPlan = spoken && !input.brief && !input.inspector && !input.step;
  if (canPlan) tools.push(planEdits);
  // A performance needs the user's next recording. It can't run inside
  // a proposed edit or reuse an instruction as the audio for the take.
  const reads =
    canPlan && (!library || library.local) ? performanceTargets(input) : [];
  const retake = reads.length
    ? tool(
        "perform_take",
        "Use alone when the user wants to perform a voice line themselves, e.g. ‘Let me do this one’. Target one pointed or named line in its existing cast. A separate recording follows. Use report for how-to questions or an unclear line. Rewriting, casting and mixing are separate edits.",
        { target: pick(...reads) },
      )
    : undefined;
  if (retake) tools.push(retake);
  let scopedTools = input.step
    ? tools.filter((t) => t.function.name !== "undo")
    : tools;
  const tier = process.env.AGENT_TIER || "ultrafast";
  const model =
    process.env.AGENT_MODEL ||
    (tier === "ultrafast" ? "gpt-6.1-sol" : "gpt-4.1-mini");
  const signal = AbortSignal.timeout(32000);
  const unverified = {
    board: input.board,
    changed: [],
    review: true,
    report: "I couldn’t verify the order of those edits. Nothing changed.",
  };
  let feedback;
  let planningAgain = false;
  let parallel = !input.brief && batch;
  for (let round = 0; round < 2; round++) {
    const retryOutline = () => {
      planningAgain = true;
      parallel = false;
      feedback = {
        reason:
          "This would run only part of the request. Use one arrange for alignment or layout. Otherwise return a single plan_edits covering the complete request in order.",
      };
      scopedTools = tools.filter((t) =>
        ["plan_edits", "report", "arrange"].includes(t.function.name),
      );
    };
    const response = await respond({
      key,
      model,
      tier,
      instructions: guide(gestures, scopedTools),
      tools: scopedTools,
      parallel,
      input: JSON.stringify({ ...context, feedback }),
      signal,
    }).catch((e) => {
      if (
        canPlan &&
        (e.code === "too_many_tokens" ||
          (planningAgain && e.code === "unexpected_tool"))
      )
        return null;
      throw e;
    });
    if (response?.calls.some((c) => c.name === "perform_take")) {
      const { calls, tier: serviceTier } = response;
      const { board } = input;
      const { args } = calls[0];
      if (calls.length !== 1 || !validArgs(retake?.function.parameters, args))
        return {
          board,
          changed: [],
          review: true,
          report: "Point to one voice line to record a retake on its own.",
          serviceTier,
        };
      const line = board.lines.find((l) => l.id === args.target);
      return {
        board,
        changed: [],
        answer: true,
        review: false,
        performance: { target: line.id },
        report: "Ready for your take of " + line.name + ".",
        serviceTier,
      };
    }
    // A retry can still be incomplete or repeat a tool from the discarded
    // batch. Never dispatch any of it to the editor.
    if (!response || (canPlan && needsOutline(response.calls))) {
      if (round) return unverified;
      retryOutline();
      continue;
    }
    const { calls, tier: serviceTier } = response;
    if (calls.some((c) => c.name === "plan_edits")) {
      if (canPlan && calls.length === 1 && validOutline(calls[0].args)) {
        const { interpretation, steps } = calls[0].args;
        return { plan: { interpretation, steps }, serviceTier };
      }
      if (!round) {
        retryOutline();
        continue;
      }
      return unverified;
    }
    // The inspector already supplies the joined clip. Ask only for timing.
    if (input.inspector)
      for (const { name, args } of calls) {
        if (
          name === "join" &&
          Object.keys(args).length === 1 &&
          Object.hasOwn(args, "offset")
        )
          Object.assign(args, {
            target: input.inspector,
            first: null,
            second: null,
          });
      }
    if (
      input.inspector &&
      calls.some(
        ({ name, args }) =>
          name !== "report" &&
          (args.target ?? args.shot ?? args.line) !== input.inspector,
      )
    )
      return {
        review: true,
        report: "Which adjustment should I put on this card?",
        board: input.board,
        changed: [],
      };
    if (creating) {
      const result = author(input, calls, catalog);
      if (result) return { ...result, serviceTier };
    }
    if (pair && calls.some((c) => c.name === "join")) {
      const nextId = nextCutId(input.board.cuts);
      const unrelated = calls.some(
        (c) =>
          c.name !== "join" &&
          !(
            (c.name === "control" || c.name === "edit_cut") &&
            c.args.target === nextId
          ),
      );
      if (unrelated || calls.filter((c) => c.name === "join").length > 1) {
        if (round === 1)
          return {
            board: input.board,
            changed: [],
            review: true,
            report: "Should I make one separate clip from these two shots?",
          };
        scopedTools = scopedTools.filter((t) =>
          ["join", "report", "control", "edit_cut", "plan_edits"].includes(
            t.function.name,
          ),
        );
        feedback = {
          reason:
            "A join creates a separate clip. Use one join plus only the requested controls on the new clip." +
            (canPlan
              ? " If the user also requested edits to the sources, use plan_edits for both operations."
              : " Keep source footage intact."),
        };
        continue;
      }
    }
    // Ask for the cut in one decision. Reuse the same trim checks and
    // rollback as a manual adjustment, before attaching any controls.
    const clips = [...(input.board.cuts ?? [])];
    const plan = calls.flatMap((call) => {
      if (call.name !== "join") return [call];
      const {
        before = null,
        after = null,
        fadeIn = null,
        fadeOut = null,
        ...args
      } = call.args;
      if (pair)
        Object.assign(args, { first: pair[0], second: pair[1], target: null });
      const join = { name: "join", args };
      const target = args.target ?? nextCutId(clips);
      if (args.target === null) clips.push({ id: target });
      const edges = { before, after, fadeIn, fadeOut };
      if (Object.values(edges).every((v) => v === null)) return [join];
      return [
        join,
        {
          name: "edit_cut",
          args: { target, ...edges },
        },
      ];
    });
    const result = await runPlan(input, plan, perform);
    // Report the tier that actually served the final decision, including retries.
    if (!result.repair || round === 1) return { ...result, serviceTier };
    feedback = {
      failed: calls,
      reason:
        "A control failed validation. Use mix_voice for script playback, edit_cut for clip edges and crossfade for internal audio transitions. Valid cut outputs are fade, volume, offset. Valid shot outputs are warmth, contrast, brightness, saturation. Valid script outputs are volume, rate, start. Rewrite the complete plan. Keep each numeric result inside its permitted range at all 101 steps, with the same keys on every step.",
    };
  }
}
