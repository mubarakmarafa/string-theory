import type { Rect } from "./align.ts";
import type { Point } from "./model.ts";

type Camera = Point & { zoom: number };
type Position = Point & { scale: number };

export function pin(point: Point, pane: Rect, view: Camera): Camera {
  return {
    x: (point.x - pane.x - view.x) / view.zoom,
    y: (point.y - pane.y - view.y) / view.zoom,
    zoom: view.zoom,
  };
}

export function project(at: Camera, pane: Rect, view: Camera): Position {
  return {
    x: pane.x + view.x + at.x * view.zoom,
    y: pane.y + view.y + at.y * view.zoom,
    scale: view.zoom / at.zoom,
  };
}

const right = (r: Rect) => r.x + r.width;
const bottom = (r: Rect) => r.y + r.height;
export function overlap(a: Rect, b: Rect, pad = 0) {
  const w = Math.min(right(a), right(b) + pad) - Math.max(a.x, b.x - pad);
  const h = Math.min(bottom(a), bottom(b) + pad) - Math.max(a.y, b.y - pad);
  return Math.max(0, w) * Math.max(0, h);
}

// Keep the first word near the pointer. A narrower column near the right
// edge is less surprising than starting an entire line to its left.
export function column(pane: Rect, point: Point) {
  return Math.max(
    1,
    Math.min(368, pane.width - 28, Math.max(184, right(pane) - point.x - 30)),
  );
}

export function place(
  pane: Rect,
  desired: Rect,
  cards: readonly Rect[],
  keepClear: readonly Rect[],
  { reserve, after }: { reserve?: boolean; after?: Rect } = {},
): Rect {
  const margin = Math.min(14, pane.width / 8, pane.height / 8);
  const width = Math.min(desired.width, pane.width - 2 * margin);
  const height = Math.min(desired.height, pane.height - 2 * margin);
  let best = Infinity,
    result = { ...desired, width, height };
  function offer(x: number, y: number) {
    x = Math.max(pane.x + margin, Math.min(x, right(pane) - width - margin));
    y = Math.max(pane.y + margin, Math.min(y, bottom(pane) - height - margin));
    const trial = { x, y, width, height };
    let score = Math.hypot(x - desired.x, y - desired.y);
    if (after) {
      // If a reply cannot sit below, prefer continuing to the right.
      score = Math.min(
        score,
        85 + Math.hypot(x - right(after) - 18, y - after.y),
      );
    }
    if (score >= best) return;
    for (const other of keepClear)
      if (overlap(trial, other, 5)) score += 1000 + overlap(trial, other);
    for (const other of cards)
      if (overlap(trial, other, 6))
        score += 36 + (340 * overlap(trial, other, 6)) / (width * height);
    if (score < best) {
      best = score;
      result = trial;
    }
  }
  offer(desired.x, desired.y);
  for (const r of [...keepClear, ...cards]) {
    if (best === 0) break;
    if (!overlap(pane, r)) continue;
    for (const x of [desired.x, r.x, right(r) - width]) {
      offer(x, bottom(r) + 9);
      offer(x, r.y - height - 9);
    }
    offer(r.x - width - 10, desired.y);
    offer(right(r) + 10, desired.y);
    offer(right(r) + 18, r.y);
    offer(r.x - width - 18, r.y);
  }
  // When pointing at a busy object, favour a nearby pocket that can
  // also hold a short reply. Leave a clear cursor position alone.
  if (reserve && best > 1 && pane.height >= height * 2 + 37) {
    const pair = place(
      pane,
      { ...desired, height: height * 2 + 9 },
      cards,
      keepClear,
    );
    if (
      Math.hypot(pair.x - desired.x, pair.y - desired.y) <= best + height * 4 &&
      ![...cards, ...keepClear].some((r) => overlap(pair, r, 5))
    )
      return { ...pair, height };
  }
  return result;
}

// When a section grows, try to keep the exchange intact in the nearest
// free margin. On a narrow board there may only be room for separate lines.
export function moveExchange(
  pane: Rect,
  pair: readonly Rect[],
  blocked: readonly Rect[],
  sections: readonly Rect[] = [],
): Rect[] {
  const [question, answer] = pair;
  const width = Math.max(...pair.map((r) => r.width));
  const height = question.height + (answer ? answer.height + 9 : 0);
  const group = place(pane, { ...question, width, height }, sections, blocked);
  if (
    group.width === width &&
    group.height === height &&
    !blocked.some((r) => overlap(group, r, 4))
  ) {
    return pair.map((r, i) => ({
      ...r,
      x: group.x,
      y: group.y + (i ? question.height + 9 : 0),
    }));
  }
  const first = place(pane, question, sections, blocked);
  if (!answer) return [first];
  return [
    first,
    place(
      pane,
      { ...answer, x: first.x, y: bottom(first) + 9 },
      sections,
      [...blocked, first],
      { after: first },
    ),
  ];
}
