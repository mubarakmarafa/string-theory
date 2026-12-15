import type { Mark, Speech } from "./model.ts";
import type { SealedSpeech } from "./microphone.ts";
import type { HistoryPayload, HistoryPick } from "./historyLog.ts";

export type FirstLetter = {
  at: { x: number; y: number };
  time: number;
  pointed?: string;
  spot?: { x: number; y: number };
};
export type DirectionInput = {
  marks: Mark[];
  said: Speech[];
  selection?: number;
  playhead?: { id: string; seconds: number; speaking?: boolean };
  library?: string;
  history?: HistoryPayload;
  reference?: HistoryPick;
  text: string;
  first?: FirstLetter | null;
  end: number;
  // Recording has already moved on. Only this take can add words here.
  take?: Promise<SealedSpeech>;
};

export function withSpeech(marks: Mark[], s: Speech, selection?: number) {
  return marks.map((m) =>
    m.at === selection && ["group", "point", "circle"].includes(m.kind)
      ? { ...m, voice: s.start, end: Math.max(m.end, s.end) }
      : m.at <= s.end && m.end >= s.start
        ? { ...m, voice: s.start }
        : m,
  );
}

// Bind words to their original visits before consulting the current board.
// A silent take must never turn a passing hover into a direction.
export function resolveDirection(input: DirectionInput, take?: SealedSpeech) {
  const { text, first, end, selection } = input;
  const spoken = [...input.said, ...(take?.segments ?? [])];
  let marks = input.marks;
  if (take) {
    marks = marks.filter(
      (m) =>
        m.kind !== "hover" ||
        m.voice === undefined ||
        spoken.some((s) => s.start === m.voice),
    );
    for (const part of take.segments)
      marks = withSpeech(marks, part, selection);
  }
  const start = first?.time ?? end;
  const pointed = first?.pointed;
  const target =
    text &&
    pointed &&
    !input.history &&
    !input.library &&
    marks.every((m) => m.playback && !m.through.includes(pointed))
      ? pointed
      : undefined;
  if (target && first)
    marks = [
      ...marks,
      {
        kind: "hover",
        at: start,
        end,
        points: [first.at],
        from: target,
        to: target,
        through: [target],
      },
    ];
  const speech = text
    ? [
        ...spoken,
        {
          text,
          start,
          end,
          focus: target ? [{ at: start, id: target, words: text }] : [],
        },
      ]
    : spoken;
  const intentional = marks.some(
    (m) => m.kind !== "hover" && m.at !== selection,
  );
  return { marks, spoken, speech, empty: !intentional && !speech.length };
}
