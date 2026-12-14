import type { Board, PerformanceTake } from "./model.ts";
import { placementProblem, preparedSeconds, voiceWindows } from "./timing.mjs";

export type VoiceLine = Board["lines"][number];

// An audition has the same routing, delay, trim, rate and mix as the line in
// the edit. Only that occurrence gets a new source, even for identical words.
export function withPerformance(
  board: Board,
  line: VoiceLine,
  take: PerformanceTake,
) {
  if (line.voice !== take.voice || line.text !== take.text)
    throw Error("The voice or script changed. Record the new line.");
  const current = board.lines.find((item) => item.id === line.id);
  if (
    !current ||
    current.voice !== line.voice ||
    current.text !== line.text ||
    current.performance?.id !== line.performance?.id
  )
    throw Error("This line changed. Choose it again to record a take.");
  return {
    ...board,
    lines: board.lines.map((item) =>
      item === current ? { ...current, performance: take } : item,
    ),
  };
}

// The shortest placement decides whether Keep is available. Don't cut a
// last word off, speed up the actor or move another line to make room.
export function audition(board: Board, id: string) {
  const line = board.lines.find((item) => item.id === id)!;
  const uses = voiceWindows(board).filter((w) => w.line === id);
  const seconds = preparedSeconds(line);
  const window = uses[0];
  const problem =
    seconds === 0
      ? "The start trim skips the whole take. Reduce it or record again."
      : placementProblem(board, [id]);
  return {
    board,
    seconds,
    problem,
    room: uses.length
      ? Math.min(...uses.map((w) => w.end - w.start))
      : undefined,
    // A breath of context on either side is enough to hear the cut.
    cue:
      window && !problem && line.sound?.volume !== 0
        ? {
            from: Math.max(0, window.start - 0.4),
            until: Math.min(
              window.end,
              window.start + (seconds ?? Infinity) + 0.45,
            ),
          }
        : undefined,
  };
}
