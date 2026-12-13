import { program, voiceWindows } from "./timing.mjs";

// One placement starts a recording once, even when several pictures
// appear beneath it. Keep other lines and deliberately repeated uses safe.
/** @param {string | null} through */
export function placeRead(board, target, first, through = null) {
  const ask = (report) => ({ review: true, report });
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
        ". Move it or set it aside first.",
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
      s.line = target;
      if (through) s.voiceEnd = through;
      else delete s.voiceEnd;
    } else if (s.line === target && cues.some((c) => c.id === s.id)) {
      changed.add(s.id);
      s.line = "";
      delete s.voiceEnd;
    }
  }
  const voices = next.sections.find((s) => s.kind === "voice");
  if (!voices.items.includes(target)) voices.items.push(target);
  const where =
    through && through !== first ? " through " + at.get(through).name : "";
  return {
    board: next,
    changed: [...changed],
    report: line.name + " plays once from " + at.get(first).name + where + ".",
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
