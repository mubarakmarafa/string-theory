import { cutTiming } from "../src/timing.mjs";

const field = (minimum, maximum, description) => ({
  type: ["number", "null"],
  minimum,
  maximum,
  description,
});
const voice = {
  rate: field(
    0.65,
    1.5,
    "Playback multiplier, 1 is normal. For a little slower use about 0.9.",
  ),
  volume: field(0, 1, "Absolute gain. 0 is silent and 1 is full level."),
  start: field(0, 2, "Seconds to skip at the start of this take."),
};
const clip = {
  before: field(
    0.25,
    8,
    "Seconds of the FIRST picture to KEEP immediately before the join. Maximum firstDuration.",
  ),
  after: field(
    0.25,
    8,
    "Seconds of the SECOND picture to KEEP after the join. Maximum secondDuration.",
  ),
  fadeIn: field(
    0,
    5,
    "Seconds from silence at the beginning of the entire clip.",
  ),
  fadeOut: field(
    0,
    5,
    "Seconds to silence at the very end of the entire clip.",
  ),
};

function mediaTool(name, description, fields, type) {
  const properties = {
    target: { type: "string", description: "Exact " + type + " ID." },
    ...fields,
  };
  return {
    type: "function",
    function: {
      name,
      strict: true,
      description:
        description +
        " Give absolute values. Use null for every field the user wants to leave alone.",
      parameters: {
        type: "object",
        properties,
        required: Object.keys(properties),
        additionalProperties: false,
      },
    },
  };
}
export const voiceTool = mediaTool(
  "mix_voice",
  "Adjust the pace, volume or start of a voice line, keeping words and speaker. For a shot use its assigned line ID. A pace or volume change needs no code.",
  voice,
  "line",
);
export const clipTool = mediaTool(
  "edit_cut",
  "Trim a joined video around the picture edit or fade the sound at either outer edge. The existing picture join stays fixed in source footage. The saved settings are adjustable. Never use for crossfade between sources.",
  clip,
  "cut",
);

const ask = (report) => ({ review: true, report });
function requested(fields, args) {
  if (!args || Object.keys(args).length !== Object.keys(fields).length + 1)
    return;
  const changes = {};
  for (const [key, { minimum, maximum }] of Object.entries(fields)) {
    const value = args[key];
    if (value === null) continue;
    if (!Number.isFinite(value) || value < minimum || value > maximum) return;
    changes[key] = Math.round(value * 100) / 100;
  }
  if (Object.keys(changes).length) return changes;
}

// Resolve scope before applying a numeric change, including a control on
// a cut created earlier in this same turn.
export function editable(input, id, created) {
  if (input.inspector) return id === input.inspector;
  if (created && id === created) return true;
  const groups = input.marks.filter((m) =>
    ["group", "circle", "point"].includes(m.kind),
  );
  if (!groups.length) return true;
  const ids = new Set(groups.flatMap((m) => m.through));
  return (
    ids.has(id) || input.board.shots.some((s) => ids.has(s.id) && s.line === id)
  );
}

export function mixVoice(input, args) {
  const id = args?.target;
  const asset = input.board.lines.find((l) => l.id === id);
  if (!asset || !editable(input, id))
    return ask("Which voice line should I adjust?");
  const fields = requested(voice, args);
  if (!fields)
    return ask("What pace or volume would you like for " + asset.name + "?");
  const updated = { ...asset, sound: { ...asset.sound, ...fields } };
  // Each parameter has a single owner. Keep unrelated controls intact.
  if (asset.dials)
    updated.dials = asset.dials.filter((d) =>
      Object.keys(fields).every((key) => !(key in d.samples[0])),
    );
  const summary = [
    fields.rate != null && fields.rate + "× speed",
    fields.volume != null && Math.round(fields.volume * 100) + "% volume",
    fields.start != null && fields.start + "s skipped",
  ].filter(Boolean);
  return {
    board: {
      ...input.board,
      lines: input.board.lines.map((l) => (l === asset ? updated : l)),
    },
    changed: [id],
    report: asset.name + " at " + summary.join(", ") + ".",
  };
}

export function editCut(input, args, created) {
  const id = args?.target;
  const asset = input.board.cuts?.find((c) => c.id === id);
  if (!asset || !editable(input, id, created))
    return ask("Which joined clip should I adjust?");
  const fields = requested(clip, args);
  if (!fields) return ask("How many seconds should I keep or fade?");
  const updated = { ...asset, ...fields };
  const { firstDuration, secondDuration, split, end } = cutTiming(
    input.board,
    updated,
  );
  if (!(split <= firstDuration && end - split <= secondDuration + 1e-6))
    return ask(
      "I have " +
        firstDuration +
        "s before the cut and " +
        secondDuration +
        "s after. How much should I keep?",
    );
  if ((updated.fadeIn ?? 0) + (updated.fadeOut ?? 0) > end + 1e-6)
    return ask(
      "Those fades would overlap. How should I divide the " + end + " seconds?",
    );
  const summary = [
    (fields.before != null || fields.after != null) &&
      Number(end.toFixed(2)) + "s, cut at " + split + "s",
    fields.fadeIn != null && fields.fadeIn + "s fade in",
    fields.fadeOut != null && fields.fadeOut + "s fade out",
  ].filter(Boolean);
  return {
    board: {
      ...input.board,
      cuts: input.board.cuts.map((c) => (c === asset ? updated : c)),
    },
    changed: [id],
    report: asset.name + " · " + summary.join(", ") + ".",
  };
}
