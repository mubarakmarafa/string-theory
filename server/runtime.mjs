import { placementProblem } from "../src/timing.mjs";
import { reframeTool, reframe } from "./framing.mjs";
import { graphicTool, editGraphic } from "./graphics.mjs";
import { handoffTool, editHandoff } from "./handoff.mjs";
import { wordingTool, editWording } from "./wording.mjs";
import { controlRange } from "./ranges.mjs";
import { editable, voiceScope } from "./scope.mjs";
import { moveTool, moveCards } from "./move.mjs";
import { arrangeTool, arrangeCards } from "./arrange.mjs";
import { joinTool, joinClips } from "./join.mjs";
import { tidyTool, tidyCards } from "./tidy.mjs";
import {
  voiceTool,
  narrationTool,
  trimShotTool,
  shotSoundTool,
  shotSound,
  timeVoice,
  trimShot,
  musicTool,
  clipTool,
  mixVoice,
  mixMusic,
  editCut,
} from "./media.mjs";

const controlTool = {
  type: "function",
  function: {
    name: "control",
    strict: true,
    description:
      "Write a custom 0–100 inspector slider on one existing asset. Use to add a slider or blend effects, or crossfade two sounds at the join. Use mix_voice for direct playback changes. Use edit_cut for clip edges. Use grade for standard image sliders. Use join for a J or L cut.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        target: { type: "string", description: "Exact shot, line or cut ID." },
        name: {
          type: "string",
          description: "Short clear slider label, up to 26 characters.",
        },
        amount: {
          type: ["integer", "null"],
          minimum: 0,
          maximum: 100,
          description:
            "Use null when adding a slider so the current settings stay exactly as they are. Give an initial 0-100 position only when asked to change the effect too.",
        },
        preset: {
          type: "string",
          enum: ["crossfade", "volume", "speed", "trim", "custom"],
          description:
            "Use crossfade for the internal sound transition, volume for sound level on a cut or script line, speed or trim for a script line. Use custom when no preset fits, such as combined image effects.",
        },
        code: {
          type: "string",
          description:
            "Empty string for presets. For custom, JavaScript function BODY. Input amount = 0..100. Return an object, same keys at every integer step. Example: return {warmth:amount*.6,contrast:-amount*.2}; No imports or external APIs. Only finite numbers. Shot fields brightness, saturation, contrast, warmth (-100..100, neutral 0). Line audio rate (0.65..1.5), volume (0..1), start (trim 0..2 seconds). Cut audio fade (0..1 seconds), volume (0..1), offset (-1.5..1.5 seconds).",
        },
      },
      required: ["target", "name", "amount", "preset", "code"],
    },
  },
};
const actions = [
  [arrangeTool, arrangeCards],
  [moveTool, moveCards],
  [tidyTool, tidyCards],
  [joinTool, joinClips],
  [voiceTool, mixVoice],
  [narrationTool, timeVoice],
  [trimShotTool, trimShot],
  [shotSoundTool, shotSound],
  [musicTool, mixMusic],
  [graphicTool, editGraphic],
  [reframeTool, reframe],
  [wordingTool, editWording],
  [handoffTool, editHandoff],
  [clipTool, editCut],
  [controlTool, addControl],
];
export const boardTools = actions.map(([schema]) => schema);
const apply = new Map(
  actions.map(([schema, handler]) => [schema.function.name, handler]),
);

export function withoutOverlap(dials, keys) {
  return dials?.filter((d) =>
    keys.every((key) => !Object.hasOwn(d.samples[0], key)),
  );
}
const presets = {
  crossfade: { cut: (n) => ({ fade: n / 100 }) },
  volume: {
    cut: (n) => ({ volume: n / 100 }),
    sound: (n) => ({ volume: n / 100 }),
  },
  speed: {
    sound: (n) => ({ rate: n <= 50 ? 0.65 + n * 0.007 : 1 + (n - 50) * 0.01 }),
  },
  trim: { sound: (n) => ({ start: n / 50 }) },
};
// Adding a dial should not be an edit. Pick the closest sample and anchor
// the curve there. Translate the other samples by the same amount so the
// first nudge is continuous, including for a multi-channel custom look.
function anchorControl(samples, values) {
  const fields = Object.keys(samples[0]);
  const initial = (key) =>
    values[key] ?? (key === "rate" || key === "volume" ? 1 : 0);
  const error = samples.map((row) =>
    fields.reduce((sum, key) => sum + (initial(key) - row[key]) ** 2, 0),
  );
  const at = error.indexOf(Math.min(...error));
  for (const key of fields) {
    const now = initial(key);
    const shift = now - samples[at][key];
    if (!shift) continue;
    const [low, high] = controlRange[key];
    for (const row of samples)
      row[key] = Math.max(
        low,
        Math.min(high, Math.round((row[key] + shift) * 10000) / 10000),
      );
    samples[at][key] = now;
  }
  return at;
}

// A legal CSS value can still turn every pixel the same color. Keep detail
// at the far end of a generated look by scaling the whole excursion, so
// the final third of the dial remains useful. Leave a hand-set grade alone.
function protectDetail(samples, anchor) {
  for (const key of ["contrast", "brightness"]) {
    if (!(key in samples[0])) continue;
    const minimum = Math.min(...samples.map((row) => row[key]));
    const origin = anchor == null ? 0 : samples[anchor][key];
    const floor = Math.min(-60, origin);
    if (minimum >= floor) continue;
    const scale = (origin - floor) / (origin - minimum);
    for (const row of samples) {
      if (row[key] < origin)
        row[key] =
          Math.round((origin + (row[key] - origin) * scale) * 10000) / 10000;
    }
  }
}

async function addControl(input, args, created) {
  const { target, name, code } = args;
  let { amount } = args;
  const board = structuredClone(input.board);
  const shot = board.shots.find((s) => s.id === target),
    line = board.lines.find((l) => l.id === target);
  const asset = shot ?? line ?? board.cuts?.find((c) => c.id === target);
  if (!asset || !editable(input, target, created))
    return { review: true, report: "Which card should get the new control?" };
  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 26 ||
    /[\r\n]/.test(name) ||
    (amount !== null &&
      (!Number.isInteger(amount) || amount < 0 || amount > 100))
  )
    return {
      review: true,
      report: "That slider needs a short name and a starting value.",
    };
  const kind = shot ? "image" : line ? "sound" : "cut";
  let samples;
  try {
    if (args.preset === "custom") {
      const { compileControl } = await import("./control.mjs");
      samples = await compileControl(code, kind);
    } else {
      const sample =
        Object.hasOwn(presets, args.preset) && presets[args.preset][kind];
      if (!sample) throw Error("Unsupported preset");
      samples = Array.from({ length: 101 }, (_, amount) => sample(amount));
    }
    if (amount === null) {
      const current = shot ? shot.look : line ? line.sound : asset;
      amount = anchorControl(samples, current ?? {});
    }
    if (shot) protectDetail(samples, args.amount === null ? amount : null);
    if (
      samples.every((row) =>
        Object.keys(row).every((key) => row[key] === samples[0][key]),
      )
    )
      throw Error("No effect");
  } catch {
    return {
      review: true,
      repair: true,
      report: "I couldn’t make a working slider within this card’s limits.",
    };
  }
  const fields = Object.keys(samples[0]);
  const label = name.trim();
  const kept = withoutOverlap(asset.dials, fields) ?? [];
  if (kept.some((d) => d.name.toLowerCase() === label.toLowerCase()))
    return {
      review: true,
      report:
        "That name already belongs to another slider. What should I call this one?",
    };
  asset.dials = [...kept, { name: label, amount, samples }];
  const values = samples[amount];
  if (shot) {
    shot.look = {
      name: "Image",
      controls: ["brightness", "contrast", "saturation", "warmth"],
      brightness: 0,
      contrast: 0,
      warmth: 0,
      saturation: 0,
      ...shot.look,
      ...values,
    };
  } else if (line) line.sound = { ...line.sound, ...values };
  else Object.assign(asset, values);
  return {
    board,
    changed: [asset.id],
    fields,
    report: label + " control on " + asset.name + ".",
  };
}

// Stage a complete turn in memory. No network or model call can mutate the
// user's board. A failed step discards all preceding changes in this turn.
export async function runPlan(input, calls, perform) {
  const review = (report) => ({
    board: input.board,
    changed: [],
    review: true,
    report,
  });
  if (!calls.length) return review("What should I change?");
  if (calls.length > 40)
    return review("I couldn’t verify every step. Nothing changed.");
  if (
    calls.length > 1 &&
    calls.some((c) => ["undo", "report"].includes(c.name))
  )
    return review(
      calls
        .find((c) => c.name === "report" && c.args.purpose === "clarify")
        ?.args.message?.slice(0, 145) ||
        (calls.some((c) => c.name === "undo")
          ? "Should I undo the last edit first?"
          : "Which change should I make first?"),
    );
  if (calls.length > 1 && calls.some((c) => c.name === "handoff"))
    return review("Can we change just the shared phrase first?");
  if (calls.length > 1 && calls.some((c) => c.name === "alternate_take"))
    return review("Can we set up the two readings on their own?");
  const special = (call) => apply.has(call.name);
  // Parallel tool calls may arrive in any order. Create clips before
  // trimming them, and make controls after their values are set.
  const rank = (call) =>
    call.name === "control" ? 2 : call.name === "edit_cut" ? 1 : 0;
  const extras = calls.filter(special).sort((a, b) => rank(a) - rank(b));
  if (!extras.length) return perform(input, calls);
  if (!input.speech.some((s) => s.text?.trim()))
    return review("What would you like me to make?");
  const edits = calls.filter((c) => !special(c));
  const base = edits.length
    ? perform(input, edits)
    : { board: input.board, changed: [] };
  // A tentative link has a real, reversible preview. A clarification has
  // no edits. Only the latter should prevent the rest of a plan staging.
  const tentative = base.review && !base.unchanged;
  if (tentative && !base.changed.length) return review(base.report);
  const current = {
    ...input,
    board: base.board,
    layout: { ...(input.world ?? input.layout) },
  };
  current.world = current.layout;
  const steps = [],
    arrangements = [];
  const changed = new Set(base.changed),
    reports = base.report && !base.unchanged && !tentative ? [base.report] : [];
  const settings = new Map(),
    sliders = new Set();
  let created, landing;
  for (const { name, args } of extras) {
    if (name === "mix_voice" || name === "control") {
      const conflict = voiceScope(current, args.target);
      if (conflict) return review(conflict);
    }
    if (
      name === "mix_voice" ||
      name === "mix_music" ||
      name === "edit_cut" ||
      name === "shot_sound"
    ) {
      for (const [key, value] of Object.entries(args)) {
        if (key === "target" || value === null) continue;
        const field = args.target + "." + key;
        if (
          settings.has(field) &&
          JSON.stringify(settings.get(field)) !== JSON.stringify(value)
        )
          return review(
            "I heard two settings for the same adjustment. Which one should I use?",
          );
        settings.set(field, value);
      }
    }
    const result = await apply.get(name)(current, args, created);
    if (result.review)
      return { ...review(result.report), repair: result.repair };
    if (result.steps) {
      steps.push(...result.steps);
      arrangements.push(result.interpretation);
    }
    for (const key of result.fields ?? []) {
      const field = args.target + "." + key;
      if (sliders.has(field))
        return review(
          "Two controls would change the same setting. Which one should I keep?",
        );
      if (settings.has(field) && args.amount !== null) {
        const line = result.board.lines.find((l) => l.id === args.target);
        if (line?.sound?.[key] !== settings.get(field))
          return review(
            "The slider would change the requested mix. Which setting should I keep?",
          );
      }
      sliders.add(field);
    }
    if (result.offsets) {
      for (const id of result.changed) {
        const box = current.layout[id],
          before = current.offsets?.[id],
          next = result.offsets[id];
        if (box && next)
          current.layout[id] = [
            box[0] + next.x - (before?.x ?? 0),
            box[1] + next.y - (before?.y ?? 0),
            box[2],
            box[3],
          ];
      }
      current.offsets = result.offsets;
    }
    if (result.created) created = result.created;
    if (result.landing !== undefined) landing = result.landing;
    if (result.board) current.board = result.board;
    result.changed.forEach((id) => changed.add(id));
    reports.push(result.report);
  }
  if (tentative) reports.push(base.report);
  const issue = placementProblem(
    current.board,
    extras.filter((c) => c.name === "place_read").map((c) => c.args.target),
  );
  return {
    board: current.board,
    offsets: current.offsets,
    changed: [...changed],
    ...(landing !== undefined && { landing }),
    ...(steps.length && {
      steps,
      interpretation:
        steps.length === 1 ? steps[0].label : arrangements.join(". "),
    }),
    created,
    report: issue || reports.join(" "),
    review: Boolean(tentative || issue),
  };
}
