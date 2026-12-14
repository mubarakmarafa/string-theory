import { cardGap, type Rect } from "./align.ts";
import { clearSpace } from "./sections.ts";

// Only loose cards have a footprint. A film, including its tracks, is one
// rectangle. Always start from the saved coordinates, never the last frame.
type Boxes = Record<string, Rect>;
type Options = {
  folded?: Boxes;
  opened?: readonly string[];
  held?: readonly string[];
  preview?: boolean;
  gap?: number;
};
type Axis = "x" | "y";
type Card = {
  id: string;
  box: Rect;
  home: Rect;
  anchor: Rect;
  weight: number;
  fixed: boolean;
};
const size = (r: Rect, axis: Axis) => (axis === "x" ? r.width : r.height);
const center = (r: Rect, axis: Axis) => r[axis] + size(r, axis) / 2;
const space = (a: Rect, b: Rect, axis: Axis) =>
  Math.abs(center(a, axis) - center(b, axis)) -
  (size(a, axis) + size(b, axis)) / 2;
const apart = (a: Rect, b: Rect, gap: number) =>
  space(a, b, "x") >= gap - 0.001 || space(a, b, "y") >= gap - 0.001;

// Keep one separating edge for the whole animation. If two cards start
// side by side and finish stacked, their corners can cross halfway there
// even though both arrangements look fine in a still.
const wider = (a: Rect, b: Rect): Axis =>
  space(a, b, "x") > space(a, b, "y") ? "x" : "y";
function edge(a: Card, b: Card, gap: number): Axis {
  // A third card passing through a row can briefly make the vertical
  // gap larger. Keep the row as long as its original gap still works.
  if (!a.fixed && !b.fixed) {
    const original = wider(a.anchor, b.anchor);
    if (space(a.home, b.home, original) >= gap - 0.001) return original;
  }
  return wider(a.home, b.home);
}
const side = (a: Rect, b: Rect, axis: Axis) =>
  Math.sign(center(b, axis) - center(a, axis)) || 1;

type Move = { axis: Axis; distance: Map<Card, number>; cost: number };

// When there is room on one side, grow into it. The folded rectangle must
// still fit inside the preview. If neither side can absorb the growth,
// leave the centre alone and let the neighbours share the displacement.
function growIntoSpace(card: Card, cards: Card[], gap: number) {
  for (const axis of ["x", "y"] as const) {
    const free = size(card.box, axis) - size(card.home, axis);
    if (free <= 0) continue;
    const cross = axis === "x" ? "y" : "x";
    let from = card.home[axis] - free;
    let to = card.home[axis];
    for (const other of cards) {
      const { home } = other;
      if (
        other === card ||
        space(card.box, home, cross) >= gap ||
        edge(card, other, gap) !== axis
      )
        continue;
      if (home[axis] + size(home, axis) <= card.home[axis])
        from = Math.max(from, home[axis] + size(home, axis) + gap);
      if (card.home[axis] + size(card.home, axis) <= home[axis])
        to = Math.min(to, home[axis] - size(card.box, axis) - gap);
    }
    if (from <= to)
      card.box = {
        ...card.box,
        [axis]: Math.min(to, Math.max(from, card.box[axis])),
      };
  }
}

// Try one direction without disturbing the board. Only carry the part of
// a move that doesn't fit in the gap to the next neighbour. A row can
// slide together without leapfrogging or changing the order of its cards.
function push(
  cards: Card[],
  wall: Card,
  first: Card,
  axis: Axis,
  sign: number,
  gap: number,
  ceiling: number,
  resizing: boolean,
): Move | undefined {
  const cross = axis === "x" ? "y" : "x";
  const step = (a: Rect, b: Rect) =>
    (size(a, axis) + size(b, axis)) / 2 +
    gap -
    sign * (center(b, axis) - center(a, axis));
  const travel = step(wall.box, first.box);
  if (travel * first.weight >= ceiling) return;
  let cost = 0;
  const distance = new Map<Card, number>([[first, sign * travel]]);
  const line = [first];
  for (const card of line) {
    const amount = sign * distance.get(card)!;
    const box = card.box;
    for (const other of cards) {
      if (other === card) continue;
      if (resizing) {
        if (
          edge(card, other, gap) !== axis ||
          side(card.home, other.home, axis) !== sign
        )
          continue;
      } else if (space(box, other.box, cross) >= gap - 0.001) continue;
      // Only propagate into a previously clear gap in front of us. Other
      // initial collisions get their own choice of direction below.
      const separation = step(box, other.box);
      if (separation > 0.001) continue;
      const extra = amount + separation;
      if (extra <= sign * (distance.get(other) ?? 0) + 0.001) continue;
      if (other.fixed || other === wall || extra * other.weight >= ceiling)
        return;
      distance.set(other, sign * extra);
      line.push(other);
    }
  }
  for (const [card, delta] of distance)
    cost += Math.abs(delta) * card.weight + gap;
  return { axis, distance, cost };
}

export function settleCards(
  boxes: Boxes,
  {
    folded,
    opened = [],
    held = [],
    preview = false,
    gap = cardGap,
  }: Options = {},
): Boxes {
  // A saved sheet may already have overlaps. Find a clean folded layout
  // first so all open/closed combinations agree on their neighbours.
  const rest =
    folded && opened.length && !preview
      ? settleCards(folded, { held, gap })
      : undefined;
  const cards: Card[] = Object.entries(boxes).map(([id, box]) => {
    const fixed = held.includes(id);
    const home = rest?.[id] ?? box;
    if (rest && folded && !fixed)
      box = {
        ...box,
        x: box.x + home.x - folded[id].x,
        y: box.y + home.y - folded[id].y,
      };
    return {
      id,
      box,
      home,
      anchor: folded?.[id] ?? home,
      weight: opened.includes(id) ? 3 : 1,
      fixed,
    };
  });
  // Fix the grip first, then keep open films nearer their intended centres.
  // Address order breaks symmetric ties independently of the paint order.
  cards.sort(
    (a, b) =>
      Number(b.fixed) - Number(a.fixed) ||
      b.weight - a.weight ||
      a.home.x - b.home.x ||
      a.home.y - b.home.y ||
      a.id.localeCompare(b.id),
  );
  if (rest)
    for (const card of cards)
      if (!card.fixed && opened.includes(card.id))
        growIntoSpace(card, cards, gap);
  for (let i = 0; i < cards.length; i++) {
    const a = cards[i];
    for (let j = i + 1; j < cards.length; j++) {
      const b = cards[j];
      if (preview && a.fixed && b.fixed) continue;
      const axisToKeep = rest && edge(a, b, gap);
      if (axisToKeep) {
        if (
          space(a.box, b.box, axisToKeep) >= gap - 0.001 &&
          side(a.box, b.box, axisToKeep) === side(a.home, b.home, axisToKeep)
        )
          continue;
      } else if (apart(a.box, b.box, gap)) continue;
      let best: Move | undefined;
      for (const axis of ["x", "y"] as const) {
        if (axisToKeep && axisToKeep !== axis) continue;
        const dir = rest
          ? side(a.home, b.home, axis)
          : side(a.box, b.box, axis);
        for (const victim of [b, a]) {
          if (victim.fixed) continue;
          const candidate = push(
            cards,
            victim === b ? a : b,
            victim,
            axis,
            victim === b ? dir : -dir,
            gap,
            best?.cost ?? Infinity,
            !!rest,
          );
          if (candidate && (!best || candidate.cost < best.cost))
            best = candidate;
        }
      }
      if (best) {
        for (const [card, delta] of best.distance)
          card.box = { ...card.box, [best.axis]: card.box[best.axis] + delta };
      } else if (rest) {
        // Multiple grips can trap a neighbour between two immovable cards.
        // Honour the drop and let that neighbour find a different edge.
        return settleCards(boxes, { held, opened, gap });
      } else {
        // A tight grip on both sides can leave no straight exit. Choose
        // the nearest empty corner for the trapped item, never the group.
        b.box = {
          ...b.box,
          ...clearSpace(
            b.box,
            cards.filter((c) => c !== b).map((c) => c.box),
            gap,
          ),
        };
      }
    }
  }
  return Object.fromEntries(cards.map((c) => [c.id, c.box]));
}
