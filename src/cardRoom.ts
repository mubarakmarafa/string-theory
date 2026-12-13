import type { Rect } from "./align";
import type { Point } from "./model";
import type { Layout } from "./useCanvas";

type Boxes = Record<string, Rect>;
const midX = (r: Rect) => r.x + r.width / 2;
const midY = (r: Rect) => r.y + r.height / 2;
const limit = (n: number, a: number, b: number) => Math.max(a, Math.min(n, b));
const gap = 18;

// Pick a readable size and the direction to open just once. From here on
// the card belongs to the board, including during a pinch or a drawer resize.
export function openInPlace(
  id: string,
  face: Rect,
  view: Rect,
  zoom: number,
  host?: Rect,
) {
  const note = id.startsWith("note");
  const width = note ? 410 : 720;
  const height = note ? 310 : 464;
  const scale = Math.min(
    Math.max(0.8, (1 + zoom) / 2) / zoom,
    1 / zoom,
    view.width / width,
    view.height / height,
  );
  const w = width * scale;
  const h = height * scale;
  // Keep the cut together. A clip opens on its own side of the preview
  // and the entire composition can slide the other way as one piece.
  const left =
    host &&
    (midX(face) < midX(host) ||
      (midX(face) === midX(host) && midX(host) > midX(view)));
  const x = host
    ? midX(host) + (left ? -w - gap / 2 : gap / 2)
    : midX(face) - w / 2;
  const y = (host ? (midY(host) + midY(face)) / 2 : midY(face)) - h / 2;
  return {
    id,
    width,
    height,
    scale,
    offset: {
      x: limit(x, view.x, view.x + view.width - w) - face.x,
      y: limit(y, view.y, view.y + view.height - h) - face.y,
    },
    side: host ? (left ? 1 : -1) : 0,
  };
}
export type Opening = ReturnType<typeof openInPlace>;

export function openedBox(open: Opening, at: Point): Rect {
  return {
    x: at.x + open.offset.x,
    y: at.y + open.offset.y,
    width: open.width * open.scale,
    height: open.height * open.scale,
  };
}

type Neighbour = {
  id: string;
  box: Rect;
  dx: number;
  dy: number;
};

function separate(cards: Neighbour[], axis: "x" | "y", direction: number) {
  const horizontal = axis === "x";
  const move = horizontal ? "dx" : "dy";
  const cross = horizontal ? "dy" : "dx";
  const length = horizontal ? "width" : "height";
  const other = horizontal ? "height" : "width";
  const across = horizontal ? midY : midX;
  const centre = horizontal ? midX : midY;
  cards.sort((a, b) => direction * (centre(a.box) - centre(b.box)));
  // Pass only the pressure left over after crossing the gap to the next
  // neighbour. Never send a card round another one to find an empty slot.
  for (const [i, near] of cards.entries()) {
    const travel = direction * near[move];
    if (travel <= 0) continue;
    for (let j = i + 1; j < cards.length; j++) {
      const far = cards[j];
      const room =
        direction * (centre(far.box) - centre(near.box)) -
        (near.box[length] + far.box[length]) / 2;
      if (room < -0.01 || room > travel + gap) continue;
      const acrossNow = across(far.box) - across(near.box);
      const acrossEnd = acrossNow + far[cross] - near[cross];
      const reach = (near.box[other] + far.box[other]) / 2;
      if (Math.abs(acrossNow) >= reach && Math.abs(acrossEnd) >= reach)
        continue;
      const extra = travel - Math.max(0, room - gap);
      if (extra > direction * far[move]) far[move] = direction * extra;
    }
  }
}

// Only the displayed positions change. Track members travel inside their
// parent. The saved layout is untouched until someone actually drags a card.
export function spreadCards(
  layout: Layout,
  boxes: Boxes,
  loose: readonly string[],
  open: Opening,
  host?: string,
  placed: readonly string[] = [],
): Layout {
  const face = boxes[open.id];
  const panel = openedBox(open, face);
  const cards: Neighbour[] = [];
  for (const id of loose) {
    const box = boxes[id];
    if (id === open.id || !box || placed.includes(id)) continue;
    const x = midX(box) - midX(panel);
    const y = midY(box) - midY(panel);
    const clearX = (box.width + panel.width) / 2 + gap;
    const clearY = (box.height + panel.height) / 2 + gap;
    const dx = clearX - Math.abs(x),
      dy = clearY - Math.abs(y);
    const near: Neighbour = { id, box, dx: 0, dy: 0 };
    if (id === host && open.side) {
      near.dx = open.side * Math.max(0, clearX - open.side * x);
    } else if (dx > 0 && dy > 0) {
      // Keep at least one separating edge for the entire move. Taking a
      // shorter vertical route from beside the face could sweep through it.
      const beside =
        Math.abs(midX(box) - midX(face)) >= (box.width + face.width) / 2;
      const aboveOrBelow =
        Math.abs(midY(box) - midY(face)) >= (box.height + face.height) / 2;
      if (beside === aboveOrBelow ? dx < dy : beside)
        near.dx = (midX(box) < midX(face) ? -clearX : clearX) - x;
      else near.dy = (midY(box) < midY(face) ? -clearY : clearY) - y;
    }
    cards.push(near);
  }
  for (const axis of ["x", "y"] as const) {
    separate(cards, axis, 1);
    separate(cards, axis, -1);
  }
  const result = { ...layout };
  for (const { id, dx, dy } of cards) {
    if (!dx && !dy) continue;
    const p = layout[id];
    result[id] = { x: p.x + dx, y: p.y + dy, z: p.z };
  }
  return result;
}
