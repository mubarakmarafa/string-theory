import type { Board, SectionKind } from "./model";
import type { Resolve } from "./composition";
import { track } from "./sectionLayout.mjs";
import { musicSpans, type ReadInterval } from "./music.ts";
import { cueStart, isEffect } from "./tracks.mjs";
import { spansFor } from "./graphics.mjs";
import { placeRead } from "./narration.mjs";
import {
  placementProblem,
  preparedSeconds,
  program,
  readProblem,
  soundtrack,
  voiceWindows,
} from "./timing.mjs";

type Span = { start: number; end: number };
export type Axis = { duration: number; slots: Span[] };
export type Strip = Span & {
  id: string;
  name: string;
  index: number;
  anchor?: string;
  issue?: string;
  silent?: boolean;
};
export type Row = {
  kind: SectionKind;
  role: SectionKind | "effects";
  strips: Strip[];
  height: number;
  waiting?: boolean;
};
export const rulerHeight = 24;
export const rowGap = 6;
export const rail = 36;
const unit = (x: number) => Math.max(0, Math.min(1, x));
export const hundredths = (t: number) => Math.round(Math.max(0, t) * 100) / 100;

// The storyboard gives every picture the same room. The time ruler,
// playhead, waveforms and pointer all use this one reversible mapping.
export function fractionAt({ slots, duration }: Axis, seconds: number) {
  if (!duration || seconds <= 0) return 0;
  if (!slots.length) return unit(seconds / duration);
  const i = slots.findIndex((s) => s.end > seconds);
  if (i < 0) return 1;
  const { start, end } = slots[i];
  return (i + (seconds - start) / (end - start)) / slots.length;
}

export function secondsAt({ slots, duration }: Axis, fraction: number) {
  if (!slots.length) return unit(fraction) * duration;
  const n = unit(fraction) * slots.length;
  const { start, end } = slots[Math.min(Math.floor(n), slots.length - 1)];
  return n === slots.length ? duration : start + (end - start) * (n % 1);
}

function lanes(strips: Strip[]) {
  const result: Strip[][] = [];
  for (const clip of strips.toSorted((a, b) => a.start - b.start)) {
    const row = result.find((r) => r.at(-1)!.end <= clip.start);
    if (row) row.push(clip);
    else result.push([clip]);
  }
  return result;
}

export function tracksFor(
  board: Board,
  timeline: boolean,
  resolve?: Resolve,
  reads: ReadInterval[] = [],
) {
  const { duration, cues } = program(board, resolve);
  const rows: Row[] = [];
  const pictures = [...board.shots, ...board.cuts, ...(board.assets ?? [])];
  const pictureCues = cues.filter((c) => pictures.some((p) => p.id === c.id));
  const axis: Axis = { duration, slots: timeline ? [] : pictureCues };
  const indices = (kind: SectionKind, id: string) =>
    track(board, kind)?.items.indexOf(id) ?? -1;

  function group(role: Row["role"], clips: Strip[]) {
    const kind = role === "effects" ? "music" : role;
    const height = role === "shots" ? (timeline ? 52 : 88) : 32;
    for (const strips of lanes(clips))
      rows.push({ kind, role, height, strips });
  }
  group(
    "shots",
    pictureCues.map(({ id, start, end }) => ({
      id,
      start,
      end,
      name: pictures.find((p) => p.id === id)!.name,
      index: indices("shots", id),
    })),
  );
  group(
    "voice",
    voiceWindows(board, cues).flatMap((v) => {
      const line = board.lines.find((l) => l.id === v.line);
      if (!line) return [];
      const measured = reads.find(
        (r) =>
          !r.scope && r.line === v.line && Math.abs(r.start - v.start) < 0.001,
      );
      const length = preparedSeconds(line);
      const end =
        measured?.end ?? (length === undefined ? v.end : v.start + length);
      return [
        {
          id: line.id,
          name: line.name,
          start: v.start,
          end: Math.min(v.end, end),
          anchor: v.id === line.id ? undefined : v.id,
          index: indices("voice", line.id),
          silent: line.sound?.volume === 0,
          issue: readProblem({ ...v, line }),
        },
      ];
    }),
  );
  const music = musicSpans(soundtrack(board), duration);
  for (const role of ["music", "effects"] as const) {
    group(
      role,
      music.flatMap(({ start, end, music: song }) =>
        isEffect(song.track) === (role === "effects")
          ? [
              {
                id: song.id,
                name: song.name,
                start,
                end,
                index: indices("music", song.id),
                silent: song.volume === 0,
              },
            ]
          : [],
      ),
    );
  }
  group(
    "graphics",
    (track(board, "graphics")?.items ?? []).flatMap((id, index) => {
      const g = board.graphics?.find((graphic) => graphic.id === id);
      return g
        ? spansFor(g, cues).map((span) => ({
            id,
            index,
            name: g.name,
            ...span,
          }))
        : [];
    }),
  );

  // A shorter edit can put a sound or title past the last picture. Keep
  // those members reachable without inventing a position on the clock.
  const shown = new Set(rows.flatMap((row) => row.strips.map((s) => s.id)));
  for (const { kind, items } of board.sections ?? []) {
    const strips = items.flatMap((id, index) => {
      if (shown.has(id)) return [];
      const item = [
        ...pictures,
        ...board.lines,
        ...(board.music ?? []),
        ...(board.graphics ?? []),
      ].find((i) => i.id === id);
      if (!item) return [];
      return [
        {
          id,
          index,
          name: item.name,
          start: 0,
          end: 0,
          issue: "Outside the edit. Inspect to adjust.",
        },
      ];
    });
    if (strips.length)
      rows.push({ kind, role: kind, height: 32, strips, waiting: true });
  }
  if (!rows.length)
    rows.push({ kind: "shots", role: "shots", height: 52, strips: [] });
  return { axis, rows };
}

export function trackHeight(
  board: Board,
  timeline: boolean,
  resolve?: Resolve,
) {
  return (
    rulerHeight +
    tracksFor(board, timeline, resolve).rows.reduce(
      (h, row, i) => h + row.height + (i ? rowGap : 0),
      0,
    )
  );
}

export function stripRange(axis: Axis, row: Row, clip: Strip) {
  if (row.waiting) {
    const n = row.strips.length;
    return { left: row.strips.indexOf(clip) / n, width: 1 / n };
  }
  const left = fractionAt(axis, clip.start);
  return { left, width: fractionAt(axis, clip.end) - left };
}

/** Logical bounds for pointing and spatial queries, before the camera transform. */
export function trackRects(
  board: Board,
  timeline: boolean,
  width: number,
  resolve?: Resolve,
) {
  const { axis, rows } = tracksFor(board, timeline, resolve);
  const rects: Record<
    string,
    { x: number; y: number; width: number; height: number }
  > = {};
  let y = rulerHeight;
  const span = width - rail;
  for (const row of rows) {
    for (const clip of row.strips) {
      const box = stripRange(axis, row, clip);
      rects[clip.id] ??= {
        x: rail + span * box.left,
        y,
        width: span * box.width,
        height: row.height,
      };
    }
    y += row.height + rowGap;
  }
  return rects;
}

export function insertAt(axis: Axis, row: Row, fraction: number) {
  for (const clip of row.strips) {
    const { left, width } = stripRange(axis, row, clip);
    if (fraction < left + width / 2) return clip.index;
  }
  return (row.strips.at(-1)?.index ?? -1) + 1;
}

// Moving the entrance must not trim off the beginning of the recording.
// Preserve a deliberate endpoint while staying inside that span.
export function retime(
  board: Board,
  clip: Strip,
  seconds: number,
): { board: Board } | { report: string } {
  const { cues, duration } = program(board);
  const at = hundredths(seconds);
  const song = board.music?.find((m) => m.id === clip.id);
  if (song && isEffect(song.track)) {
    const t = cueStart(Math.min(at, Math.ceil(duration * 100 - 1) / 100));
    return {
      board: {
        ...board,
        music: board.music!.map((m) => (m === song ? { ...m, at: t } : m)),
      },
    };
  }
  const picture = cues.find((c) => c.start <= at && c.end > at);
  const source = [...board.shots, ...board.cuts].find(
    (p) => p.id === clip.anchor,
  );
  if (!picture || !source)
    return { report: "Move the voice onto a picture in this edit." };
  const stop = source.voiceEnd && cues.find((c) => c.id === source.voiceEnd);
  const through = stop && stop.end > at ? stop.id : null;
  const next = placeRead(
    board,
    clip.id,
    picture.id,
    through,
    +(at - picture.start).toFixed(3),
  );
  if (!("board" in next)) return next;
  const previous = voiceWindows(next.board).findLast(
    (v) => v.start < at && v.line !== clip.id,
  );
  const problem =
    placementProblem(next.board, [clip.id]) ||
    (previous &&
      !placementProblem(board, [previous.line]) &&
      placementProblem(next.board, [previous.line]));
  return problem ? { report: problem } : { board: next.board };
}
