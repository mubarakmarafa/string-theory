import { distance, type Point } from "./model.ts";

type Face = Pick<DOMRect, "x" | "y" | "width" | "height">;
type Box = { l: number; t: number; r: number; b: number };
const pad = (p: Face, gap: number): Box => ({
  l: p.x - gap,
  t: p.y - gap,
  r: p.x + p.width + gap,
  b: p.y + p.height + gap,
});
const transpose = (p: Box) => ({ l: p.t, t: p.l, r: p.b, b: p.r });
const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) *
  Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));

// Facing edges share the whole gap. For a diagonal or an intervening card,
// compare narrow routes between the two nearest ends in both orientations.
function join(a: Box, b: Box, avoid: Box[]) {
  if (overlap(a, b)) return { cost: 0, pieces: [] as Box[] };
  let best = { cost: Infinity, pieces: [] as Box[] };
  function lanes(first: Box, second: Box, others: Box[], vertical: boolean) {
    const [u, v] = first.l < second.l ? [first, second] : [second, first];
    const gap = Math.max(0, v.l - u.r);
    const top = Math.max(u.t, v.t),
      bottom = Math.min(u.b, v.b);
    function offer(cost: number, parts: Box[]) {
      // At small zoom levels the margins can already touch. Prefer a
      // glancing contact there over a shortcut across another face.
      for (const other of others)
        for (const piece of parts) cost += 4 * overlap(piece, other);
      if (cost < best.cost)
        best = { cost, pieces: vertical ? parts.map(transpose) : parts };
    }
    if (v.l >= u.r && bottom > top) {
      offer(gap, gap ? [{ l: u.r, r: v.l, t: top, b: bottom }] : []);
    }
    const w = Math.min(
      38,
      (u.r - u.l) / 2,
      (v.r - v.l) / 2,
      (u.b - u.t) / 2,
      (v.b - v.t) / 2,
    );
    const arm = (p: Box, left: number, y: number) => ({
      l: left,
      r: left + w,
      t: Math.min(y, p.b - w),
      b: Math.max(y + w, p.t + w),
    });
    const x1 = u.r - w,
      x2 = v.l;
    const heights = [
      (top + bottom - w) / 2,
      ...others.flatMap((p) => [p.t - w, p.b]),
    ];
    for (const y of heights) {
      const start = arm(u, x1, y),
        end = arm(v, x2, y);
      const span = {
        l: Math.min(start.l, end.l),
        r: Math.max(start.r, end.r),
        t: y,
        b: y + w,
      };
      const rise = start.b - start.t + end.b - end.t - 2 * w;
      offer(span.r - span.l + rise, [start, span, end]);
    }
  }
  lanes(a, b, avoid, false);
  lanes(transpose(a), transpose(b), avoid.map(transpose), true);
  return best;
}

// The board has eight cards at most. Work in intervals between actual edges
// so zooming in never turns this into a screen-sized pixel scan.
function outline(parts: Box[]) {
  const sorted = (values: number[]) =>
    [...new Set(values)].sort((a, b) => a - b);
  const xs = sorted(parts.flatMap((p) => [p.l, p.r]));
  const ys = sorted(parts.flatMap((p) => [p.t, p.b]));
  const width = xs.length;
  const cells = new Uint8Array(width * ys.length);
  for (const p of parts) {
    const left = xs.indexOf(p.l),
      right = xs.indexOf(p.r);
    const bottom = ys.indexOf(p.b);
    for (let row = ys.indexOf(p.t); row < bottom; row++)
      cells.fill(1, row * width + left, row * width + right);
  }
  // Start at the top left and keep filled cells on the right. Only trace
  // the exterior, since the strand must never jump to a hole in a group.
  const start = cells.indexOf(1);
  const steps = [1, width, -1, -width];
  const right = [0, -1, -width - 1, -width];
  const corners: Point[] = [];
  let i = start,
    heading = 0;
  do {
    const turn = (heading + 3) % 4;
    const next = cells[i + right[turn]]
      ? turn
      : cells[i + right[heading]]
        ? heading
        : (heading + 1) % 4;
    if (i === start || next !== heading)
      corners.push({ x: xs[i % width], y: ys[Math.floor(i / width)] });
    heading = next;
    i += steps[heading];
  } while (i !== start);
  return corners;
}

function round(corners: Point[], radius: number) {
  const path: Point[] = [];
  const n = corners.length;
  for (let i = 0; i < n; i++) {
    const p = corners[i],
      a = corners[(i + n - 1) % n],
      b = corners[(i + 1) % n];
    const before = distance(p, a),
      after = distance(p, b);
    const r = Math.min(radius, before / 2, after / 2);
    const count = Math.max(1, Math.ceil(Math.sqrt(r) * 2));
    for (let j = 0; j <= count; j++) {
      const angle = ((j / count) * Math.PI) / 2;
      const u = ((1 - Math.sin(angle)) * r) / before;
      const v = ((1 - Math.cos(angle)) * r) / after;
      const pt = {
        x: p.x + (a.x - p.x) * u + (b.x - p.x) * v,
        y: p.y + (a.y - p.y) * u + (b.y - p.y) * v,
      };
      if (!path.length || distance(pt, path.at(-1)!) > 1e-6) path.push(pt);
    }
  }
  if (path.length && distance(path[0], path.at(-1)!) > 1e-6) path.push(path[0]);
  else if (path.length) path[path.length - 1] = path[0];
  return path;
}

export function contour(
  boxes: readonly Face[],
  gap = 5,
  avoid: readonly Face[] = [],
  radius = 19,
): Point[] {
  const cards = boxes
    .filter((p) => p.width > 0 && p.height > 0)
    .map((p) => pad(p, Math.max(0, gap)))
    .filter(
      (p) => Number.isFinite(p.l + p.r + p.t + p.b) && p.l < p.r && p.t < p.b,
    )
    .sort((a, b) => a.l - b.l || a.t - b.t);
  if (!cards.length) return [];
  const obstacles = avoid.map((p) => pad(p, 4));
  const parts = [...cards];
  // Only add enough bridges to visit each card. Joining every pair
  // would erase the inside of an L and could imply a larger selection.
  const groups = cards.map((_, i) => i);
  const links = cards.flatMap((a, i) =>
    cards.slice(0, i).map((b, j) => ({ i, j, ...join(a, b, obstacles) })),
  );
  for (const { i, j, pieces } of links.sort((a, b) => a.cost - b.cost)) {
    if (groups[i] === groups[j]) continue;
    const old = groups[j];
    for (let k = 0; k < groups.length; k++)
      if (groups[k] === old) groups[k] = groups[i];
    parts.push(...pieces);
  }
  return round(outline(parts), Math.max(0, radius));
}
