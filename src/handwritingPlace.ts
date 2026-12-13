import type { Rect } from "./align.ts";
import type { Point } from "./model.ts";
import { baseline } from "./penScript.ts";

const gap = 16;
const margin = 12;
const inset = 14;
const right = (r: Rect) => r.x + r.width;
const bottom = (r: Rect) => r.y + r.height;
const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));

// Snapshot the film bounds at the first letter. When the nearest edge
// is a short reach away, leave the picture and its controls in sight.
// Mid-picture the paper stays beside the pointer, even over content.
export function column(
  pane: Rect,
  point: Point,
  controls: readonly Rect[],
  film?: Rect,
) {
  const pad = Math.min(margin, pane.width / 8, pane.height / 8);
  const left = pane.x + pad,
    edge = right(pane) - pad;
  const start = pane.y + pad;
  let anchor = point.x;
  let forward: boolean | undefined;
  if (
    film &&
    point.y >= film.y &&
    point.y <= bottom(film) &&
    point.x >= film.x &&
    point.x <= right(film)
  ) {
    const reach = Math.min(96, film.width / 3);
    if (point.x - film.x <= reach && film.x - gap - left >= 216) {
      anchor = film.x;
      forward = false;
    } else if (
      right(film) - point.x <= reach &&
      edge - right(film) - gap >= 216
    ) {
      anchor = right(film);
      forward = true;
    }
  }
  const after = edge - anchor - gap,
    before = anchor - gap - left;
  forward ??= after >= 248 || after >= before;
  const width = Math.min(
    316,
    edge - left,
    Math.max(184, forward ? after : before),
  );
  const x = clamp(
    forward ? anchor + gap : anchor - gap - width,
    left,
    edge - width,
  );
  let end = bottom(pane) - pad;
  for (const r of controls) {
    if (!r.width || !r.height || r.x >= x + width + pad || right(r) <= x - pad)
      continue;
    if (r.y > start + 64) end = Math.min(end, r.y - pad);
  }
  const side = Math.min(inset, width / 8);
  return {
    x,
    y: start,
    width,
    height: end - start,
    side,
    inner: width - 2 * side,
  };
}

// Preserve reading order even in a short window. If both messages are
// long, each gets its own scrollable area within the same piece of paper.
export function place(
  area: ReturnType<typeof column>,
  point: Point,
  request: number,
  reply = 0,
) {
  const top = Math.min(11, area.height / 8);
  const separator = reply ? Math.min(17, area.height / 8) : 0;
  const room = area.height - 2 * top - separator;
  const userHeight = Math.min(request, Math.max(room - reply, room / 2));
  const answerHeight = Math.min(reply, room - userHeight);
  const height = 2 * top + userHeight + separator + answerHeight;
  const y = clamp(point.y - top - baseline, area.y, bottom(area) - height);
  const sheet = { x: area.x, y, width: area.width, height };
  const user = {
    x: area.x + area.side,
    y: y + top,
    width: area.inner,
    height: userHeight,
  };
  const agent = reply
    ? {
        ...user,
        y: bottom(user) + separator,
        height: answerHeight,
      }
    : undefined;
  return { sheet, user, agent };
}
