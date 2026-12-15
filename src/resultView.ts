import type { Rect } from "./align.ts";
import type { Point } from "./model.ts";

type View = Point & { zoom: number };

// Only the camera moves. The subject is in board coordinates, the surface
// and the two pieces of paper are measured in viewport pixels.
export function resultView(
  view: View,
  center: Point,
  subject: Rect,
  surface: Rect,
  summary: Rect,
  pad?: Rect,
  positioned = false,
): View {
  const edge = 20;
  // When the user picked the landing spot, let them see the card arrive
  // under their hand. Reframe only if the result would be obscured.
  if (positioned) {
    const left = surface.x + center.x + view.x + subject.x * view.zoom;
    const top = surface.y + center.y + view.y + subject.y * view.zoom;
    const right = left + subject.width * view.zoom;
    const bottom = top + subject.height * view.zoom;
    const clear = (r: Rect) =>
      left >= r.x + r.width + edge ||
      top >= r.y + r.height + edge ||
      right <= r.x - edge ||
      bottom <= r.y - edge;
    if (
      left >= surface.x + edge &&
      right <= surface.x + surface.width - edge &&
      top >= surface.y + edge &&
      bottom <= surface.y + surface.height - edge &&
      clear(summary) &&
      (!pad || clear(pad))
    )
      return view;
  }
  const width = surface.width;
  const height = Math.min(surface.height, summary.y - surface.y);
  const x = subject.x + subject.width / 2;
  const y = subject.y + subject.height / 2;
  let best = view;
  let cost = Infinity;
  function trySpace(left: number, top: number, right: number, bottom: number) {
    if (right <= left || bottom <= top) return;
    const zoom = Math.max(
      0.15,
      Math.min(
        view.zoom,
        (right - left) / subject.width,
        (bottom - top) / subject.height,
      ),
    );
    const w = (subject.width * zoom) / 2;
    const h = (subject.height * zoom) / 2;
    if (right - left < 2 * w - 0.01 || bottom - top < 2 * h - 0.01) return;
    const cx = Math.min(right - w, Math.max(left + w, width / 2));
    const cy = Math.min(bottom - h, Math.max(top + h, height / 2));
    // Prefer a small shift beside the reply over shrinking the edit.
    const distance = Math.hypot(cx - width / 2, cy - height / 2);
    const score = distance + (1 - zoom / view.zoom) * Math.max(width, height);
    if (score >= cost) return;
    cost = score;
    best = { x: cx - center.x - x * zoom, y: cy - center.y - y * zoom, zoom };
  }
  if (pad) {
    const l = pad.x - surface.x,
      t = pad.y - surface.y;
    trySpace(edge, edge, Math.min(l, width) - edge, height - edge);
    trySpace(l + pad.width + edge, edge, width - edge, height - edge);
    trySpace(edge, edge, width - edge, Math.min(t, height) - edge);
    trySpace(edge, t + pad.height + edge, width - edge, height - edge);
  }
  if (!Number.isFinite(cost)) trySpace(edge, edge, width - edge, height - edge);
  // Avoid a tiny nudge on every follow-up to the same edit.
  if (
    best.zoom === view.zoom &&
    Math.hypot(best.x - view.x, best.y - view.y) < 8
  )
    return view;
  return best;
}
