type Face = Pick<DOMRect, "left" | "right" | "top" | "bottom">;
type Point = { x: number; y: number };
export type Link = { from: string; to: string };

function closest(a: number, b: number, c: number, d: number) {
  if (b < c) return [b, c];
  if (d < a) return [a, d];
  const middle = (Math.max(a, c) + Math.min(b, d)) / 2;
  return [middle, middle];
}

// Shared edges face each other across the middle of their overlap.
// Diagonal neighbours meet corner to corner.
export function connection(a: Face, b: Face, radius = 0) {
  if (
    a.left >= a.right ||
    a.top >= a.bottom ||
    b.left >= b.right ||
    b.top >= b.bottom
  )
    return;
  const [x, u] = closest(a.left, a.right, b.left, b.right);
  const [y, v] = closest(a.top, a.bottom, b.top, b.bottom);
  const length = Math.hypot(u - x, v - y);
  if (!length) return;
  // At a rounded corner, extend the segment to where it meets the
  // circular arc. This keeps the path clear of the shot caption.
  const dx = (u - x) / length,
    dy = (v - y) / length;
  const extend = (box: Face) => {
    const r = Math.min(
      radius,
      (box.right - box.left) / 2,
      (box.bottom - box.top) / 2,
    );
    const inset = (v: number, lo: number, hi: number) =>
      Math.max(0, lo + r - v, v - hi + r);
    const px = inset(box === a ? x : u, box.left, box.right);
    const py = inset(box === a ? y : v, box.top, box.bottom);
    const along = Math.abs(dx) * px + Math.abs(dy) * py;
    const across = Math.abs(dx) * py - Math.abs(dy) * px;
    return Math.max(0, along - Math.sqrt(Math.max(0, r * r - across * across)));
  };
  const before = extend(a),
    after = extend(b);
  return {
    start: { x: x - before * dx, y: y - before * dy },
    end: { x: u + after * dx, y: v + after * dy },
    length: length + before + after,
  };
}

type Line = NonNullable<ReturnType<typeof connection>>;
type Cell = Point & { target: Point; along?: number; alpha: number };

// Each bead borrows one real cell. Its neighbours slip sideways and dim,
// leaving room for the new row without adding a stroke underneath it.
export function gather(
  { start, end, length }: Line,
  origin: Point,
  pitch: number,
  minor: number,
) {
  const cells = new Map<string, Cell>();
  const count = Math.max(
    Math.min(4, Math.floor(length / 5)),
    1,
    Math.round(length / (pitch * 0.48)),
  );
  const dx = end.x - start.x,
    dy = end.y - start.y;
  for (let i = 0; i < count; i++) {
    const along = (i + 0.5) / count;
    const target = { x: start.x + along * dx, y: start.y + along * dy };
    const col = Math.round((target.x - origin.x) / pitch);
    const row = Math.round((target.y - origin.y) / pitch);
    let best: Cell | undefined,
      distance = Infinity;
    for (let u = col - 1; u <= col + 1; u++) {
      for (let v = row - 1; v <= row + 1; v++) {
        const key = u + "," + v;
        const x = origin.x + u * pitch,
          y = origin.y + v * pitch;
        let cell = cells.get(key);
        if (!cell) {
          const cross = ((x - start.x) * dy - (y - start.y) * dx) / length;
          const slide =
            (Math.sign(cross) * Math.max(0, pitch - Math.abs(cross)) * 0.65) /
            length;
          cell = {
            x,
            y,
            target: { x: x + slide * dy, y: y - slide * dx },
            alpha: u % 2 || v % 2 ? minor : 1,
          };
          cells.set(key, cell);
        }
        const d = (x - target.x) ** 2 + (y - target.y) ** 2;
        if (cell.along === undefined && d < distance) {
          best = cell;
          distance = d;
        }
      }
    }
    if (best) {
      best.along = along;
      best.target = target;
    }
  }
  return Array.from(cells.values());
}

export function pulse(along: number, elapsed: number) {
  const peak = ((elapsed % 2400) / 2400) * 1.6 - 0.3;
  return Math.exp(-45 * (along - peak) ** 2);
}
