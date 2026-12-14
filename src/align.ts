export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export const cardGap = 16;

export interface Guide {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const end = (r: Rect) => r.x + r.width;
const bottom = (r: Rect) => r.y + r.height;
const stops = (r: Rect) => [r.x, r.x + r.width / 2, end(r)];
const transpose = ({ x, y, width, height }: Rect) => ({
  x: y,
  y: x,
  width: height,
  height: width,
});

// Solve one direction at a time. A row can be extended at either end,
// or the moving item can divide the open space between its neighbours.
function along(moving: Rect, peers: Rect[], reach: number) {
  let distance = Infinity;
  let result: { delta: number; guides: Guide[] } = { delta: 0, guides: [] };
  function offer(delta: number, guides: Guide[]) {
    if (Math.abs(delta) <= reach && Math.abs(delta) < distance) {
      result = { delta, guides };
      distance = Math.abs(delta);
    }
  }

  const mine = stops(moving);
  for (const peer of peers) {
    for (const x of stops(peer)) {
      for (const at of mine) {
        if (Math.abs(x - at) > reach) continue;
        offer(x - at, [
          {
            x1: x,
            x2: x,
            y1: Math.min(moving.y, peer.y) - reach,
            y2: Math.max(bottom(moving), bottom(peer)) + reach,
          },
        ]);
      }
    }
  }

  const row = peers.filter(
    (peer) =>
      Math.min(bottom(moving), bottom(peer)) - Math.max(moving.y, peer.y) >=
      Math.min(moving.height, peer.height) / 2,
  );
  row.push(moving);
  row.sort((a, b) => a.x - b.x);
  const index = row.indexOf(moving);
  for (
    let i = Math.max(0, index - 2);
    i <= Math.min(index, row.length - 3);
    i++
  ) {
    const [a, b, c] = row.slice(i, i + 3);
    const left = b.x - end(a);
    const right = c.x - end(b);
    const gap = a === moving ? right : c === moving ? left : (left + right) / 2;
    if (gap <= 0) continue;
    const top = Math.max(a.y, b.y, c.y);
    const base = Math.min(bottom(a), bottom(b), bottom(c));
    if (base <= top) continue;
    const y = (base + top) / 2;
    const delta =
      a === moving ? left - gap : c === moving ? gap - right : gap - left;
    offer(
      delta,
      [a, b].map((card) => {
        const x = end(card) + (card === moving ? delta : 0);
        return { x1: x, x2: x + gap, y1: y, y2: y };
      }),
    );
  }
  // A pair has no repeated spacing to infer yet. Let it snap to the
  // same clearance an expanding neighbour would leave. Prefer an
  // existing rhythm when extending a row of three or more.
  if (row.length === 2) {
    const [a, b] = row;
    const delta = (a === moving ? 1 : -1) * (b.x - end(a) - cardGap);
    const x = end(a) + (a === moving ? delta : 0);
    const y = (Math.max(a.y, b.y) + Math.min(bottom(a), bottom(b))) / 2;
    offer(delta, [{ x1: x, x2: x + cardGap, y1: y, y2: y }]);
  }
  return result;
}

export function align(
  moving: Rect,
  others: Rect[],
  zoom: number,
  lock?: "x" | "y",
) {
  const reach = 6 / zoom;
  // Guides are local. Distant cards on a large canvas shouldn't tug on a drag.
  const near = others.filter(
    (r) =>
      r.x < end(moving) + 2 * moving.width &&
      end(r) > moving.x - 2 * moving.width &&
      r.y < bottom(moving) + 2 * moving.height &&
      bottom(r) > moving.y - 2 * moving.height,
  );
  const fixed = { delta: 0, guides: [] };
  const x = lock === "x" ? fixed : along(moving, near, reach);
  const y =
    lock === "y" ? fixed : along(transpose(moving), near.map(transpose), reach);
  return {
    dx: x.delta,
    dy: y.delta,
    guides: [
      ...x.guides,
      ...y.guides.map(({ x1, y1, x2, y2 }) => ({
        x1: y1,
        y1: x1,
        x2: y2,
        y2: x2,
      })),
    ],
  };
}
