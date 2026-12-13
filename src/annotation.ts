import { classify, distance, hit, type Mark, type Point } from "./model.ts";

export type Tool = "pen" | "circle" | "rectangle" | "arrow";

// During a written instruction, a drawing can sit beside a selection.
// A passing hover or a later arrow shouldn't evict the cards being edited.
export function writtenSelection(marks: Mark[]) {
  return marks.findLast((m) => m.kind === "group" || m.kind === "point");
}

// An ellipse starts on its rim, so its first rendered point is different
// from the corner where the drag began. Keep that corner out of the payload.
const origins = new WeakMap<Mark, Point>();

// Keep the pointer path intact for freehand marks. A shape is rebuilt from the
// press and the latest sample, so slow moves and a single fast flick agree.
export function trace(mark: Mark, p: Point) {
  const path = mark.points;
  if (!mark.shape || mark.shape === "pen") {
    if (distance(path.at(-1)!, p) > 1.5) path.push(p);
    return;
  }
  const a = origins.get(mark) ?? path[0];
  origins.set(mark, a);
  const dx = p.x - a.x;
  const dy = p.y - a.y;
  const size = Math.hypot(dx, dy);
  if (size < 5) {
    mark.points = [a];
    return;
  }
  switch (mark.shape) {
    case "arrow": {
      const h = Math.min(17, size * 0.28) / size;
      const base = { x: p.x - h * dx, y: p.y - h * dy };
      const wing = (s: number) => ({
        x: base.x + s * h * dy * 0.56,
        y: base.y - s * h * dx * 0.56,
      });
      mark.points = [a, p, wing(1), p, wing(-1), p];
      break;
    }
    case "rectangle":
      mark.points = [a, { x: p.x, y: a.y }, p, { x: a.x, y: p.y }, a];
      break;
    case "circle":
      mark.points = Array.from({ length: 49 }, (_, i) => {
        const angle = (2 * Math.PI * i) / 48;
        return {
          x: a.x + (dx * (1 - Math.cos(angle))) / 2,
          y: a.y + (dy * (1 + Math.sin(angle))) / 2,
        };
      });
      break;
  }
}

export function annotation(mark: Mark, boxes: Map<string, DOMRect>) {
  const m = classify(mark, boxes);
  if (m.kind === "point") return m;
  if (m.shape === "arrow") {
    // An arrow over three objects means “from here to there”. Its wings
    // and the middle of its shaft must never add unrelated targets.
    m.through = [...new Set([m.from, m.to].filter((id): id is string => !!id))];
    if (m.kind !== "link") m.kind = "stroke";
  } else if (m.shape === "circle" || m.shape === "rectangle") {
    const opposite = m.points[(m.points.length - 1) / 2];
    const first = m.points[0];
    const center = hit(
      { x: (first.x + opposite.x) / 2, y: (first.y + opposite.y) / 2 },
      boxes,
    );
    if (m.kind !== "circle" || !m.through.length)
      m.through = center ? [center] : [];
    m.kind = "circle";
    m.from = m.to = undefined;
  }
  return m;
}
