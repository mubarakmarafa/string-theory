import type { Point } from "./model.ts";
import { inkPath, type Cell, type Script } from "./penScript.ts";

export type Stroke = { cell: Cell; points: Point[]; ink: string };

// On a paste or answer, finish each joined word before lifting the pen
// to dot its i's and cross its t's.
export function strokes(line: Script) {
  const result: Stroke[] = [],
    marks: Stroke[] = [];
  let y = 0;
  for (const cell of line.cells) {
    if (!cell.joined || y !== cell.y) result.push(...marks.splice(0));
    y = cell.y;
    cell.paths.forEach((points, i) => {
      const target = i && cell.joined ? marks : result;
      target.push({ cell, points, ink: inkPath(points) });
    });
    if (cell.fallback)
      result.push({
        cell,
        points: [cell, { x: cell.x + cell.width, y: cell.y }],
        ink: "",
      });
  }
  return result.concat(marks);
}

// A replacement can move entire lines. Only the inserted part needs ink.
export function insertion(before: string, after: string, cursor?: number) {
  // The same letter can appear on both sides of the caret. Use the
  // browser's actual insertion point when it explains the entire change.
  if (cursor !== undefined && after.length > before.length) {
    const at = cursor - (after.length - before.length);
    if (at >= 0 && after.slice(0, at) + after.slice(cursor) === before)
      return { from: at, to: cursor };
  }
  let from = 0,
    to = after.length,
    end = before.length;
  while (from < to && before[from] === after[from]) from++;
  while (to > from && end > from && before[end - 1] === after[to - 1]) {
    end--;
    to--;
  }
  return { from, to };
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

type Move = {
  index: number;
  path: Point[];
  times: number[];
  start: number;
  end: number;
};

function lift(a: Point, b: Point) {
  const rise = Math.min(27, distance(a, b) * 0.42);
  return Array.from({ length: 17 }, (_, i) => {
    const t = i / 16;
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t - 4 * t * (1 - t) * rise,
    };
  });
}

export function motions(
  paths: Stroke[],
  before: string,
  after: string,
  reply: boolean,
  origin?: Point,
  cursor?: number,
) {
  const { from, to } = insertion(before, after, cursor);
  const moves: Move[] = [];
  let t = 0;
  function add(index: number, path: Point[]) {
    const start = t,
      times = [0];
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i],
        c = path[i + 1];
      const d = distance(a, b);
      // Slow at a turn, sail over a gap. No segment crosses a pen lift.
      const bend = c ? d + distance(b, c) - distance(a, c) : 0;
      t += d + 1.8 * bend;
      times.push(t - start);
    }
    const duration =
      index < 0 ? Math.min(44, 4 + (t - start) * 0.42) : Math.max(5, t - start);
    if (t > start)
      for (let i = 1; i < times.length; i++) times[i] *= duration / (t - start);
    t = start + duration;
    moves.push({ index, path, times, start, end: t });
  }
  if (to > from)
    paths.forEach(({ cell, points }, index) => {
      if (cell.from >= to || (cell.to <= from && !(reply && cell.from < 0)))
        return;
      if (origin && distance(origin, points[0]) > 1)
        add(-1, lift(origin, points[0]));
      add(index, points);
      origin = points.at(-1);
    });
  const duration = reply
    ? Math.min(3200, Math.max(220, t * 1.45))
    : Math.min(680, Math.max(63, Math.min(110 * (to - from), t * 2.25)));
  return { moves, duration, length: t };
}

// Interpolate within the last segment. The stroke and the tip always end
// at the very same point, including on slow or high refresh rate displays.
export function trace(move: Move, time: number) {
  const { times, path, start } = move;
  if (time >= move.end) return path;
  if (time <= start) return [path[0]];
  const t = time - start;
  const end = times.findIndex((at) => at > t);
  if (end < 1) return path;
  const a = path[end - 1],
    b = path[end];
  const blend = (t - times[end - 1]) / (times[end] - times[end - 1]);
  const part = path.slice(0, end);
  if (!blend) return part;
  part.push({
    x: a.x + blend * (b.x - a.x),
    y: a.y + blend * (b.y - a.y),
  });
  return part;
}
