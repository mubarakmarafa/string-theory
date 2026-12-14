import { cueStart, isEffect, trackLength } from "./tracks.mjs";
import { activePerformance, pictures, recordedTake } from "./sources.mjs";
import durations from "./take-seconds.json" with { type: "json" };

// Original unsectioned boards used a fixed four-slot clock. Copies carry a
// duration, so changing a picture or moving its card keeps its running time.
export const timings = [0, 8, 15, 22, 30];

export function shotDuration(board, id) {
  const index = board.shots.findIndex((shot) => shot.id === id);
  const shot = board.shots[index];
  if (!shot) return NaN;
  const source = board.sections || index >= 4 ? shot.image : index;
  return shot.duration ?? pictures[source]?.seconds ?? 4;
}

// All visible times, including a paused frame, start at zero on the card.
// Only the source decoder needs to know how much of the first shot to skip.
export function cutTiming(board, cut) {
  const firstDuration = shotDuration(board, cut.first);
  const secondDuration = shotDuration(board, cut.second);
  const split = cut.before ?? firstDuration;
  const end = split + (cut.after ?? secondDuration);
  return {
    firstDuration,
    secondDuration,
    start: firstDuration - split,
    split,
    end,
  };
}

function members(board, kind) {
  return board.sections?.find((s) => s.kind === kind)?.items ?? [];
}

/** @param {import("./model").Board} board
 * @returns {import("./model").MusicCard[]}
 */
export function soundtrack(board) {
  return members(board, "music").flatMap(
    (id) => board.music?.filter((m) => m.id === id) ?? [],
  );
}

/**
 * The sequence is defined by section order, independent of the physical
 * positions of cards or the order in which they arrived on the board.
 * A server read can use the duration carried on each link. In the browser,
 * a resolver lets the player follow the current versions of its children.
 *
 * @param {import("./model").Board} board
 * @param {(ref: string) => import("./model").Board | undefined} [resolve]
 * @returns {{duration:number, cues:{id:string,start:number,end:number,line?:string}[]}}
 */
export function program(board, resolve) {
  const lengths = new Map();
  function linked(asset) {
    if (!resolve) return asset.duration;
    if (!lengths.has(asset.ref)) {
      lengths.set(asset.ref, 0);
      const child = resolve(asset.ref);
      if (child) lengths.set(asset.ref, sequence(child).duration);
    }
    return lengths.get(asset.ref);
  }
  function sequence(scene) {
    const cues = [];
    let duration = 0;
    const voiceIds = scene.sections
      ? members(scene, "voice")
      : scene.lines.map((line) => line.id);
    const voices = new Set(
      voiceIds.filter((id) => scene.lines.some((l) => l.id === id)),
    );
    function add(id, length, line) {
      if (!Number.isFinite(length) || length <= 0) return;
      const start = duration;
      duration += length;
      cues.push({
        id,
        start,
        end: duration,
        ...(voices.has(line) ? { line } : {}),
      });
    }
    const pictures = scene.sections
      ? members(scene, "shots")
      : scene.shots.map((s) => s.id);
    for (const id of pictures) {
      const shot = scene.shots.find((s) => s.id === id && !s.hidden);
      const cut = scene.cuts?.find((c) => c.id === id);
      const asset = scene.assets?.find((c) => c.id === id);
      if (shot) add(id, shotDuration(scene, id), shot.line);
      else if (cut) add(id, cutTiming(scene, cut).end, cut.line);
      else if (asset) add(id, linked(asset));
    }
    // An audio-only composition can be played without a placeholder shot.
    if (!duration) {
      for (const id of voices) add(id, 8, id);
      let playlist = 0,
        lastCue = 0;
      for (const { track, at } of soundtrack(scene)) {
        const length = trackLength(track);
        if (isEffect(track)) lastCue = Math.max(lastCue, cueStart(at) + length);
        else playlist += length;
      }
      // A bed follows the reads. A one-shot can have its own later tail.
      duration = Math.max(duration || playlist, lastCue);
    }
    return { duration, cues };
  }
  return sequence(board);
}

// A picture sets the entry point of a read. Only another voice, an
// explicit end, or the boundary of a different composition stops its room
// to run. The recording itself decides how much of that room it uses.
export function voiceWindows(board, cues = program(board).cues) {
  const clips = new Map(
    [...board.shots, ...(board.cuts ?? [])].map((s) => [s.id, s]),
  );
  return cues.flatMap((cue, index) => {
    if (!cue.line) return [];
    const anchor = clips.get(cue.id);
    let last = index;
    if (anchor) {
      while (
        last + 1 < cues.length &&
        !cues[last + 1].line &&
        clips.has(cues[last + 1].id)
      )
        last++;
    }
    const limit = anchor?.voiceEnd;
    const explicit = limit && cues.findIndex((c) => c.id === limit);
    // A removed end or one moved before the start can't reserve more
    // pictures. Putting that end back restores the chosen range.
    const stop = limit ? Math.min(last, Math.max(index, explicit)) : last;
    // A pause belongs to this pairing. A later trim may use up the
    // available room, but it must never push this read over the next one.
    const delay = Math.min(anchor?.voiceDelay ?? 0, cues[stop].end - cue.start);
    return [
      {
        id: cue.id,
        line: cue.line,
        start: Math.min(cues[stop].end, cue.start + delay),
        ...(delay && { delay }),
        end: cues[stop].end,
        index,
        stop,
        last,
      },
    ];
  });
}

export function takeLength(duration, sound) {
  return (duration - (sound?.start ?? 0)) / (sound?.rate ?? 1);
}

// Only a recorded take has a known running time. Changing the words
// removes that estimate until a new take is decoded in the player.
export function recordingSeconds(line) {
  if (!line || typeof line.text !== "string") return;
  const take = activePerformance(line);
  if (take) return take.seconds;
  const key = recordedTake(line.text, line.voice);
  if (key) return durations[key];
}

export function preparedSeconds(line) {
  const duration = recordingSeconds(line);
  if (duration === undefined) return;
  return Math.max(0, takeLength(duration, line.sound));
}

export function readProblem(read, length = preparedSeconds(read.line)) {
  const { line, start, end } = read;
  if (length === undefined) return;
  if (!(length > 0) || !Number.isFinite(length))
    return line.name + " starts past the end. Reduce the trim.";
  if (length > end - start + 1e-6) {
    const needed = Math.ceil(length * 100) / 100;
    const available = +(end - start).toFixed(3);
    const latest =
      Math.floor((end - start + (read.delay ?? 0) - length + 1e-6) * 100) / 100;
    const fix =
      read.delay && latest >= 0
        ? latest
          ? "Set Delay to " + latest + "s or less."
          : "Set Delay to zero."
        : "Shorten the read, move the next line or extend the cut.";
    return (
      line.name +
      " needs " +
      needed +
      "s. Only " +
      available +
      "s available. " +
      fix
    );
  }
}

// Report only the reads being placed. A draft elsewhere may already be
// waiting for more room, and shouldn't interrupt an unrelated edit.
export function placementProblem(board, ids) {
  if (!ids.length) return;
  for (const window of voiceWindows(board)) {
    if (!ids.includes(window.line) && !ids.includes(window.id)) continue;
    const line = board.lines.find((l) => l.id === window.line);
    const issue = readProblem({ ...window, line });
    if (issue) return issue;
  }
}

export function measuredRead(read, duration) {
  const length = takeLength(duration, read.line.sound);
  const issue = readProblem(read, length);
  if (issue) throw Error(issue);
  return { ...read, end: Math.min(read.end, read.start + length) };
}
