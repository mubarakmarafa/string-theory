import { visibleCards } from "../src/grounding.mjs";
import { spotIndex } from "./pointing.mjs";

const sides = ["left", "right", "above", "below"];
const nudge = { type: "integer", minimum: -2000, maximum: 2000 };
const gap = { type: "integer", minimum: 0, maximum: 500 };
const maxCards = 32;
const fields = {
  ids: {
    type: "array",
    items: { type: "string" },
    minItems: 1,
    maxItems: maxCards,
  },
  relation: { type: "string", enum: [...sides, "nudge"] },
  anchor: { type: ["string", "null"] },
  gap,
  dx: nudge,
  dy: nudge,
};

export const moveTool = {
  type: "function",
  function: {
    name: "move",
    description:
      "Move exact card IDs together. Cards can snap into or out of tracks. On one track, left or right inserts before or after the anchor. Place beside a stationary anchor with a gap in board pixels (default 20) and dx=dy=0. To nudge loose cards set anchor=null, gap=0 and give dx (right positive) and dy (down positive).",
    strict: true,
    parameters: {
      type: "object",
      properties: fields,
      required: Object.keys(fields),
      additionalProperties: false,
    },
  },
};

const ask = (report) => ({ review: true, report });
const inRange = (value, spec) =>
  Number.isInteger(value) && value >= spec.minimum && value <= spec.maximum;
const validId = (id) =>
  typeof id === "string" &&
  /^[a-zA-Z0-9_-]{1,64}$/.test(id) &&
  !Object.hasOwn(Object.prototype, id);

function measured(box) {
  return (
    Array.isArray(box) &&
    box.length === 4 &&
    box.every(Number.isFinite) &&
    box[2] > 0 &&
    box[3] > 0
  );
}

// Layout already includes each offset and the shot captions. Translate the
// outer edges once, then apply the same delta to every member of the group.
function beside(boxes, [x, y, w, h], relation, gap) {
  const left = Math.min(...boxes.map(([x]) => x));
  const top = Math.min(...boxes.map(([, y]) => y));
  const right = Math.max(...boxes.map(([x, , w]) => x + w));
  const bottom = Math.max(...boxes.map(([, y, , h]) => y + h));
  let dx = x + (w - left - right) / 2;
  let dy = y + (h - top - bottom) / 2;
  if (relation === "left") dx = x - gap - right;
  if (relation === "right") dx = x + w + gap - left;
  if (relation === "above") dy = y - gap - bottom;
  if (relation === "below") dy = y + h + gap - top;
  return { dx, dy };
}

export function moveCards(
  { board, marks = [], layout = {}, world = layout, offsets = {}, spots },
  args,
) {
  const cards = visibleCards(board);
  const names = new Map(cards.map(({ id, name }) => [id, name]));
  const known = (id) => validId(id) && names.has(id);
  const { ids, relation, anchor, dx, dy, gap: space } = args ?? {};
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > maxCards ||
    !ids.every(known) ||
    new Set(ids).size !== ids.length ||
    names.size !== cards.length
  )
    return ask("Which cards should I move?");

  const groups = marks.filter((m) =>
    ["group", "point", "circle"].includes(m.kind),
  );
  const selected = new Set(groups.flatMap((m) => m.through));
  if (groups.length && !ids.every((id) => selected.has(id)))
    return ask("Which of the selected cards should I move?");

  if (
    Object.keys(args).some((key) => !Object.hasOwn(fields, key)) ||
    !inRange(dx, nudge) ||
    !inRange(dy, nudge) ||
    !inRange(space, gap)
  )
    return ask("How far should I move them?");

  const subject =
    ids.length > 2
      ? ids.length + " cards"
      : ids.map((id) => names.get(id)).join(" and ");
  let delta = { dx, dy };
  let destination;
  if (relation === "point") {
    const spot = spots?.[spotIndex(spots, anchor)];
    const boxes = ids.map((id) => world[id]);
    if (!spot || dx || dy || space || !boxes.every(measured))
      return ask("Point to a spot on the canvas for those cards.");
    if (ids.some((id) => board.sections?.some((row) => row.items.includes(id))))
      return ask("Choose the original on the canvas to move it.");
    delta = beside(boxes, [spot.x, spot.y, 0, 0], relation, 0);
    destination = "where you pointed";
  } else if (relation === "nudge") {
    if (anchor !== null || space !== 0 || (!dx && !dy))
      return ask("Which direction should I move them?");
    if (
      ids.some((id) => {
        const b = layout[id];
        return (
          board.sections?.some((s) => s.items.includes(id)) &&
          measured(b) &&
          Math.abs(dx) < b[2] / 2 &&
          Math.abs(dy) < b[3] / 2
        );
      })
    )
      return ask(
        "That move stays in the same slot. Which card should this follow?",
      );
    destination = [
      dx && Math.abs(dx) + (dx > 0 ? " right" : " left"),
      dy && Math.abs(dy) + (dy > 0 ? " down" : " up"),
    ]
      .filter(Boolean)
      .join(" and ");
  } else {
    if (
      !sides.includes(relation) ||
      dx ||
      dy ||
      !known(anchor) ||
      ids.includes(anchor)
    )
      return ask(
        "Which card should stay in place, and on which side should the others go?",
      );
    // A neighbor in the same section is a slot, not an empty rectangle.
    // A pixel offset to the left of the first card would drop the moved
    // shot outside the section and silently shorten the composition.
    const row = board.sections?.find(
      (s) =>
        s.items.includes(anchor) && ids.every((id) => s.items.includes(id)),
    );
    if (row && (relation === "left" || relation === "right")) {
      const items = row.items.filter((id) => !ids.includes(id));
      const group = row.items.filter((id) => ids.includes(id));
      const index = items.indexOf(anchor) + Number(relation === "right");
      items.splice(index, 0, ...group);
      if (items.every((id, i) => id === row.items[i]))
        return { changed: [], report: "Those cards are already there." };
      const side = relation === "left" ? " before " : " after ";
      return {
        board: {
          ...board,
          sections: board.sections.map((s) =>
            s === row ? { ...s, items } : s,
          ),
        },
        changed: group,
        report: "Moved " + subject + side + names.get(anchor) + ".",
      };
    }
    const boxes = ids.map((id) => layout[id]);
    if (!boxes.every(measured) || !measured(layout[anchor]))
      return ask("I couldn't locate those cards. Can you select them again?");
    delta = beside(boxes, layout[anchor], relation, space);
    const of = relation === "left" || relation === "right" ? " of " : " ";
    destination = relation + of + names.get(anchor);
  }

  if (
    !Number.isFinite(delta.dx) ||
    !Number.isFinite(delta.dy) ||
    (relation !== "point" &&
      Math.max(Math.abs(delta.dx), Math.abs(delta.dy)) > 4096)
  )
    return ask("Can you pick a closer spot?");
  if (!delta.dx && !delta.dy)
    return ask("Those cards are already there. Where should they go?");

  const next = { ...offsets };
  let z = 0;
  for (const position of Object.values(next)) {
    if (!Number.isSafeInteger(position?.z))
      return ask(
        "I couldn't read the card positions. Can you select them again?",
      );
    z = Math.max(z, position.z);
  }
  const order = (id) => offsets[id]?.z ?? 0;
  const moving = cards
    .filter((c) => ids.includes(c.id))
    .sort((a, b) => order(a.id) - order(b.id));
  for (const { id } of moving) {
    const prior = offsets[id] ?? { x: 0, y: 0 };
    const x = prior.x + delta.dx;
    const y = prior.y + delta.dy;
    z++;
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      Math.max(Math.abs(x), Math.abs(y)) > 16384 ||
      !Number.isSafeInteger(z)
    )
      return ask("Can you pick a closer spot?");
    next[id] = { x, y, z };
  }
  return {
    offsets: next,
    changed: ids,
    ...(relation === "point" && { landing: spotIndex(spots, anchor) }),
    report: "Moved " + subject + " " + destination + ".",
  };
}
