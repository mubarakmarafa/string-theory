import { levels, inRange, validTargets, initialDuck } from "../src/mixSpec.mjs";
import { addTrack, track } from "../src/sectionLayout.mjs";
import { isStill, pictureLimit } from "../src/sources.mjs";
import { cueStart, isEffect } from "../src/tracks.mjs";
import {
  assignLine,
  placeRead,
  minimumDuration,
  maxVoiceDelay,
} from "../src/narration.mjs";
import { editable, selectedIds } from "./scope.mjs";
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
export const clipFields = {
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
  "Adjust pace, volume or trim words from the start of a recording. Use place_read for a later entrance. For a shot use its assigned line ID.",
  voice,
  "line",
);
export const musicTool = mediaTool(
  "mix_music",
  "For a sound cue, set at and volume to play it once, including loose cues. Use repeat=true with a new at to hear another occurrence without moving the first. For music beds, set level, ducking or fades. Set depth to duck. Use line IDs to follow specific reads or a speaker.",
  {
    ...Object.fromEntries(
      Object.entries(levels).map(([k, values]) => [k, field(...values)]),
    ),
    repeat: {
      type: ["boolean", "null"],
      description:
        "True only to add another occurrence of this cue at the given time.",
    },
    lines: {
      type: ["array", "null"],
      items: { type: "string" },
      maxItems: 32,
      description:
        "Voice IDs to follow. [] for every voice. Null keeps the existing scope.",
    },
  },
  "music",
);
export const clipTool = mediaTool(
  "edit_cut",
  "Trim a joined video around the picture edit or fade the sound at either outer edge. The existing picture join stays fixed in source footage. The saved settings are adjustable. Never use for crossfade between sources.",
  clipFields,
  "cut",
);

const ask = (report) => ({ review: true, report });
const same = (a, b) => Math.abs(a - b) < 1e-9;
function requested(fields, args, current) {
  if (!args || Object.keys(args).length !== Object.keys(fields).length + 1)
    return;
  const changes = {};
  for (const [key, { minimum, maximum }] of Object.entries(fields)) {
    const value = args[key];
    if (value === null) continue;
    if (!Number.isFinite(value) || value < minimum || value > maximum) return;
    // Inspector curves can have finer steps than a spoken adjustment.
    changes[key] = same(value, current[key])
      ? current[key]
      : Math.round(value * 100) / 100;
  }
  if (Object.keys(changes).length) return changes;
}

function differences(fields, current) {
  return Object.fromEntries(
    Object.entries(fields).filter(([key, value]) => !same(current[key], value)),
  );
}

export function mixMusic(input, args) {
  const { board } = input;
  const target = board.music?.find((m) => m.id === args?.target);
  if (!target || !editable(input, target.id))
    return ask("Which music card should I adjust?");
  const { lines, repeat, ...fields } = args;
  delete fields.target;
  const cue = isEffect(target.track);
  const askMix = () =>
    ask(
      cue
        ? "What start time or volume should I use for this cue?"
        : "What music level or reduction should I use?",
    );
  if (repeat != null && typeof repeat !== "boolean") return askMix();
  if (
    repeat &&
    (!cue ||
      input.inspector ||
      board.workspace ||
      !board.sections ||
      !Number.isFinite(fields.at))
  )
    return ask("Where should another copy of the sound play in the edit?");
  if (Number.isFinite(fields.at)) fields.at = cueStart(fields.at);
  if (
    Object.entries(fields).some(
      ([k, v]) => !Object.hasOwn(levels, k) || (v != null && !inRange(k, v)),
    ) ||
    (lines != null &&
      !validTargets(lines, new Set(board.lines.map((l) => l.id))))
  )
    return askMix();
  const changes = Object.entries(fields).filter(([, v]) => v != null);
  if (!changes.length && lines == null) return askMix();
  if (
    cue
      ? lines != null || changes.some(([k]) => k !== "volume" && k !== "at")
      : fields.at != null
  )
    return askMix();
  const next = { ...target };
  const reduce = { ...initialDuck, ...target.duck };
  let changedDuck = lines != null;
  if (lines != null) {
    if (lines.length) reduce.lines = lines;
    else delete reduce.lines;
  }
  for (const [k, value] of changes) {
    if (Object.hasOwn(initialDuck, k)) {
      reduce[k] = value;
      changedDuck = true;
    } else next[k] = value;
  }
  if (changedDuck) {
    if (fields.depth === 0) delete next.duck;
    else next.duck = reduce;
  }
  const summary = changes.map(
    ([k, v]) =>
      ({
        depth: v ? v + " dB under voice" : "ducking off",
        at: "at " + v + "s",
        volume: Math.round(v * 100) + "% volume",
        floor: Math.round(v * 100) + "% minimum",
        attack: v + "s attack",
        release: v + "s release",
        fadeIn: v + "s fade in",
        fadeOut: v + "s fade out",
      })[k],
  );
  if (lines != null && next.duck)
    summary.push(
      lines.length
        ? "following " +
            board.lines
              .filter((l) => lines.includes(l.id))
              .map((l) => l.name)
              .join(", ")
        : "following all voices",
    );
  const report = target.name + " · " + summary.join(", ") + ".";
  if (repeat) {
    const id = Array.from({ length: 16 }, (_, i) => "music" + (i + 1)).find(
      (id) => !board.music.some((m) => m.id === id),
    );
    if (!id) return ask("There’s no room for another sound. Remove one first.");
    if (
      board.music.some(
        (m) =>
          m.track === target.track &&
          cueStart(m.at) === fields.at &&
          track(board, "music")?.items.includes(m.id),
      )
    )
      return ask(
        "That sound is already playing at that time. When should it play again?",
      );
    const updated = {
      ...board,
      music: [...board.music, { ...next, id }],
      sections: board.sections.map((s) => ({ ...s, items: [...s.items] })),
    };
    addTrack(updated, "music").items.push(id);
    return { board: updated, changed: [id], report: "Repeated " + report };
  }
  const place =
    fields.at != null &&
    board.sections &&
    !board.workspace &&
    !track(board, "music")?.items.includes(target.id);
  if (!place && JSON.stringify(next) === JSON.stringify(target))
    return { board, report, changed: [] };
  const updated = {
    ...board,
    music: board.music.map((m) => (m === target ? next : m)),
  };
  if (place) {
    updated.sections = board.sections.map((s) => ({
      ...s,
      items: [...s.items],
    }));
    addTrack(updated, "music").items.push(target.id);
  }
  return { board: updated, changed: [target.id], report };
}

function syncDial(dial, changes, sound) {
  const { samples } = dial;
  const keys = Object.keys(samples[0]);
  if (!keys.some((key) => key in changes)) return dial;
  // A coupled slider must represent the entire mix. Moving it to a merely
  // similar sample could change a channel the user asked us to leave alone.
  const exact = samples.findIndex((row) =>
    keys.every((key) => row[key] === sound[key]),
  );
  if (exact >= 0) return { ...dial, amount: exact };
  if (keys.length !== 1) return;
  const [key] = keys;
  const value = sound[key];
  const values = samples.map((row) => row[key]);
  if (value < Math.min(...values) || value > Math.max(...values)) return;
  const distance = values.map((v) => Math.abs(v - value));
  const amount = distance.indexOf(Math.min(...distance));
  const curve = samples.slice();
  curve[amount] = { [key]: value };
  return { ...dial, amount, samples: curve };
}

export function mixVoice(input, args) {
  const id = args?.target;
  const asset = input.board.lines.find((l) => l.id === id);
  if (!asset || !editable(input, id))
    return ask("Which voice line should I adjust?");
  const current = {
    rate: asset.sound?.rate ?? 1,
    volume: asset.sound?.volume ?? 1,
    start: asset.sound?.start ?? 0,
  };
  const fields = requested(voice, args, current);
  if (!fields)
    return ask("What pace or volume would you like for " + asset.name + "?");
  const changes = differences(fields, current);
  const summary = [
    fields.rate != null && fields.rate + "× speed",
    fields.volume != null && Math.round(fields.volume * 100) + "% volume",
    fields.start != null && fields.start + "s skipped",
  ]
    .filter(Boolean)
    .join(", ");
  if (!Object.keys(changes).length)
    return {
      board: input.board,
      changed: [],
      report: asset.name + " is already at " + summary + ".",
    };
  const updated = { ...asset, sound: { ...asset.sound, ...changes } };
  const sound = { ...current, ...changes };
  const removed = [];
  if (asset.dials)
    updated.dials = asset.dials.flatMap((dial) => {
      const synced = syncDial(dial, changes, sound);
      if (synced) return [synced];
      removed.push(dial.name);
      return [];
    });
  const note = removed.length
    ? ` Removed ${removed.join(", ")} to keep the exact mix.`
    : "";
  return {
    board: {
      ...input.board,
      lines: input.board.lines.map((l) => (l === asset ? updated : l)),
    },
    changed: [id],
    report: `${asset.name} at ${summary}.${note}`,
  };
}

export function editCut(input, args, created) {
  const id = args?.target;
  const asset = input.board.cuts?.find((c) => c.id === id);
  if (!asset || !editable(input, id, created))
    return ask("Which joined clip should I adjust?");
  const { firstDuration, secondDuration } = cutTiming(input.board, asset);
  const current = {
    before: asset.before ?? firstDuration,
    after: asset.after ?? secondDuration,
    fadeIn: asset.fadeIn ?? 0,
    fadeOut: asset.fadeOut ?? 0,
  };
  const fields = requested(clipFields, args, current);
  if (!fields) return ask("How many seconds should I keep or fade?");
  const changes = differences(fields, current);
  const updated = { ...asset, ...changes };
  const { split, end } = cutTiming(input.board, updated);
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
  ]
    .filter(Boolean)
    .join(", ");
  if (!Object.keys(changes).length)
    return {
      board: input.board,
      changed: [],
      report: asset.name + " is already set to " + summary + ".",
    };
  return {
    board: {
      ...input.board,
      cuts: input.board.cuts.map((c) => (c === asset ? updated : c)),
    },
    changed: [id],
    report: asset.name + " · " + summary + ".",
  };
}

export const narrationTool = mediaTool(
  "place_read",
  "Time a line on the board, including a pause after the cut or a read across pictures. Keep the first picture for a timing adjustment.",
  {
    delay: field(
      0,
      maxVoiceDelay,
      "Seconds after the start of the first picture. Delays the entire read without trimming it. Use 0 for an immediate start.",
    ),
    first: {
      type: "string",
      description: "First shot or cut ID to speak over.",
    },
    through: {
      type: ["string", "null"],
      description:
        "Last picture ID the voice can run through. Null for any available time until the next read.",
    },
  },
  "line",
);
export function timeVoice(input, args) {
  const { target, first, through } = args;
  const ids = selectedIds(input.marks);
  const pictures = ids?.filter((id) => /^(shot|cut)/.test(id));
  if (
    input.inspector
      ? input.inspector !== target
      : ids &&
        ((!ids.includes(target) && !editable(input, target)) ||
          (pictures.length &&
            (!pictures.includes(first) ||
              (through && !pictures.includes(through)))))
  )
    return ask("Select the read and the pictures it should cover.");
  return placeRead(input.board, target, first, through, args.delay);
}
export const trimShotTool = mediaTool(
  "trim_shot",
  "Set the duration of one existing picture. The change shortens or extends the end, keeping the original start.",
  { duration: { type: "number", minimum: 0.25, maximum: 8 } },
  "shot",
);
export function trimShot(input, { target, duration }) {
  const { board } = input;
  const shot = board.shots.find((s) => s.id === target && !s.hidden);
  if (
    !shot ||
    !editable(input, target) ||
    !Number.isFinite(duration) ||
    duration < 0.25 ||
    duration > 8
  )
    return ask("Choose a shot and a length between 0.25 and 8 seconds.");
  if (duration > pictureLimit(shot.image))
    return ask(
      shot.name +
        " has " +
        pictureLimit(shot.image) +
        "s of footage. Which picture should follow it?",
    );
  if (duration < minimumDuration(board, target))
    return ask(
      "A joined clip uses more of this shot. Shorten that clip first.",
    );
  return {
    board: {
      ...board,
      shots: board.shots.map((s) => (s === shot ? { ...s, duration } : s)),
    },
    changed: [target],
    report: shot.name + " now lasts " + duration + "s.",
  };
}

export const shotSoundTool = mediaTool(
  "shot_sound",
  "Mute or restore camera sound on a shot, or remove its own narration without deleting the line. To silence both, clear the line and mute the camera.",
  {
    sourceMuted: {
      type: ["boolean", "null"],
      description: "True mutes camera audio, false restores.",
    },
    line: {
      type: ["string", "null"],
      enum: ["none", null],
      description: "none removes the voice assignment. Null keeps it.",
    },
  },
  "shot",
);

export function shotSound(input, { target, line, sourceMuted }) {
  const { board, inspector } = input;
  const shot = board.shots.find((s) => s.id === target && !s.hidden);
  if (!shot || !editable(input, target))
    return ask("Which picture's sound should I adjust?");
  if (
    (line == null && sourceMuted == null) ||
    (sourceMuted != null && typeof sourceMuted !== "boolean")
  )
    return ask("Should I change the camera sound or the voiceover?");
  if (isStill(shot.image) && sourceMuted === false)
    return ask(
      "That image has no camera sound. Should I add a voice or music?",
    );
  const next = { ...shot };
  const parts = [];
  if (line != null) {
    const read = board.lines.find((l) => l.id === line);
    if (line !== "none" && (!read || inspector !== target))
      return ask("Which voice line should play here?");
    const value = read?.id ?? "";
    if ((shot.line || "") !== value) {
      assignLine(next, value);
      parts.push(read ? read.name : "Voiceover removed");
    }
  }
  if (sourceMuted != null && !!shot.sourceMuted !== sourceMuted) {
    next.sourceMuted = sourceMuted;
    parts.push(sourceMuted ? "Camera muted" : "Camera restored");
  }
  const placed = board.sections?.find((s) => s.kind === "voice");
  const aside = next.line && placed && !placed.items.includes(next.line);
  if (!parts.length)
    return {
      board,
      changed: [],
      report: "That sound is already set on " + shot.name + ".",
    };
  return {
    board: { ...board, shots: board.shots.map((s) => (s === shot ? next : s)) },
    changed: [target],
    report:
      parts.join(". ") +
      " on " +
      shot.name +
      "." +
      (aside
        ? " The voiceover is on the canvas and won’t play in the composition."
        : ""),
  };
}
