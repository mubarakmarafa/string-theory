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

// Pick a side once, using only the typing point, sheet and controls.
// The objects underneath can change completely while the agent works.
export function column(pane: Rect, point: Point, controls: readonly Rect[]) {
  const pad = Math.min(margin, pane.width / 8, pane.height / 8);
  const left = pane.x + pad,
    edge = right(pane) - pad;
  const start = pane.y + pad;
  const after = edge - point.x - gap,
    before = point.x - gap - left;
  // Near the lower edge of the film, grow towards the outside from
  // the very first letter. A later response stays on that same side.
  const opensLeft =
    before >= 316 &&
    point.x < pane.x + pane.width * 0.45 &&
    point.y > pane.y + pane.height * 0.44;
  const forward = !opensLeft && (after >= 248 || after >= before);
  const width = Math.min(
    316,
    edge - left,
    Math.max(184, forward ? after : before),
  );
  const x = clamp(
    forward ? point.x + gap : point.x - gap - width,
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
