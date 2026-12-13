import { program, voiceWindows } from "./timing.mjs";

// Offsets and endpoints describe a particular use of the recording.
export function assignLine(clip, id) {
  if (clip.line !== id) {
    delete clip.voiceEnd;
    delete clip.voiceDelay;
  }
  clip.line = id;
}

export const maxVoiceDelay = 600;
export function validDelay(value) {
  return Number.isFinite(value) && value >= 0 && value <= maxVoiceDelay;
}

// One placement starts a recording once, even when several pictures
// appear beneath it. Keep other lines and deliberately repeated uses safe.
/**
 * @param {string | null} through
 * @param {number | null} delay
 */
export function placeRead(board, target, first, through = null, delay = null) {
  const ask = (report) => ({ review: true, report });
  if (delay !== null && !validDelay(delay))
    return ask("How many seconds after the cut should this voice start?");
  const line = board.lines.find((l) => l.id === target);
  const row = board.sections?.find((s) => s.kind === "voice");
  const { cues } = program(board);
  const from = cues.findIndex((c) => c.id === first);
  const end = through === null ? from : cues.findIndex((c) => c.id === through);
  if (!line || from === -1 || end < from || !row || board.workspace)
    return ask("Which pictures in Shots should this read play over?");
  const at = new Map(
    [...board.shots, ...(board.cuts ?? [])].map((s) => [s.id, s]),
  );
  const range = cues.slice(from, end + 1);
  if (range.some((c) => !at.has(c.id)))
    return ask("Choose pictures within one composition.");
  const nextRead = range.find((c) => c.line && c.line !== target);
  if (nextRead)
    return ask(
      "Another read starts on " +
        at.get(nextRead.id).name +
        ". Move that line to a different shot or remove it from Voiceover first.",
    );
  const uses = voiceWindows(board, cues).filter((v) => v.line === target);
  if (uses.length > 1 && !uses.every((v) => v.index >= from && v.index <= end))
    return ask(
      "This take plays more than once. Choose a range that includes every use, or relink one picture.",
    );
  const next = structuredClone(board);
  const changed = new Set([target, first]);
  for (const s of [...next.shots, ...(next.cuts ?? [])]) {
    if (s.id === first) {
      assignLine(s, target);
      if (delay === 0) delete s.voiceDelay;
      else if (delay !== null) s.voiceDelay = delay;
      if (through) s.voiceEnd = through;
      else delete s.voiceEnd;
    } else if (s.line === target && cues.some((c) => c.id === s.id)) {
      changed.add(s.id);
      assignLine(s, "");
    }
  }
  const voices = next.sections.find((s) => s.kind === "voice");
  if (!voices.items.includes(target)) voices.items.push(target);
  const window = voiceWindows(next).find((w) => w.id === first);
  if (!window || window.end <= window.start)
    return ask(
      "That pause uses up the read. Start earlier or choose a longer range.",
    );
  const offset = +(window.start - cues[from].start).toFixed(3);
  const where =
    through && through !== first ? " through " + at.get(through).name : "";
  return {
    board: next,
    changed: [...changed],
    report:
      line.name +
      (offset
        ? " starts " + offset + "s after the start of "
        : " plays once from ") +
      at.get(first).name +
      where +
      ".",
  };
}

// A source may supply an existing trimmed join. Keep that trim playable.
export function minimumDuration(board, id) {
  let minimum = 0.25;
  for (const cut of board.cuts ?? []) {
    if (cut.first === id) minimum = Math.max(minimum, cut.before ?? 0);
    if (cut.second === id) minimum = Math.max(minimum, cut.after ?? 0);
  }
  return minimum;
}
