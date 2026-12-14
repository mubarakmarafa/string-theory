import { gap, sectionBox } from "../src/sectionLayout.mjs";

const collections = {
  voice: ["lines"],
  clips: ["shots", "cuts"],
  notes: ["notes"],
  compositions: ["assets"],
  graphics: ["graphics"],
  audio: ["music"],
};
const names = {
  voice: "voice clip",
  clips: "clip",
  notes: "note",
  compositions: "composition",
  audio: "audio card",
  graphics: "graphic",
  other: "remaining card",
  cards: "card",
};
const group = {
  kind: { type: "string", enum: Object.keys(names) },
  layout: { type: "string", enum: ["row", "column", "grid"] },
  side: { type: "string", enum: ["main", "left", "right"] },
  ids: { type: "array", items: { type: "string" }, maxItems: 164 },
};
const fields = {
  scope: { type: "string", enum: ["board", "selection"] },
  groups: {
    type: "array",
    minItems: 1,
    maxItems: 16,
    items: {
      type: "object",
      additionalProperties: false,
      properties: group,
      required: Object.keys(group),
    },
  },
};

export const arrangeTool = {
  type: "function",
  function: {
    name: "arrange",
    description:
      "Organize loose cards and compositions in one call. Scope board for everything, selection for just the marked cards. List groups top to bottom in each area. Use ids=[] for a whole kind, or exact loose IDs in order for a subset. Voice means spoken clips, clips means pictures and cuts, audio means music and effects. Compositions include linked versions. Use cards to mix kinds and other last for the rest. Keeps timeline contents intact.",
    strict: true,
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: fields,
      required: Object.keys(fields),
    },
  },
};

const ask = (report) => ({ review: true, report });
const validGroup = (g) =>
  g &&
  Object.keys(g).length === 4 &&
  group.kind.enum.includes(g.kind) &&
  group.layout.enum.includes(g.layout) &&
  group.side.enum.includes(g.side) &&
  Array.isArray(g.ids) &&
  g.ids.length <= group.ids.maxItems &&
  new Set(g.ids).size === g.ids.length;

const rowGap = gap * 1.75;
const sideGap = gap * 3;
const right = (r) => r.x + r.width;
const bottom = (r) => r.y + r.height;
function bounds(cards) {
  const x = Math.min(...cards.map((c) => c.x));
  const y = Math.min(...cards.map((c) => c.y));
  return {
    x,
    y,
    width: Math.max(...cards.map(right)) - x,
    height: Math.max(...cards.map(bottom)) - y,
  };
}

// Keep existing neighbours in reading order even if their tops are uneven.
function readingOrder(cards, layout) {
  const rest = cards
    .slice()
    .sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
  if (layout === "column") return rest;
  const ordered = [];
  while (rest.length) {
    const edge = rest[0].y + rest[0].height / 2;
    let end = 1;
    while (end < rest.length && rest[end].y < edge) end++;
    ordered.push(...rest.splice(0, end).sort((a, b) => a.x - b.x));
  }
  return ordered;
}

// Rows share a top edge. In a grid each column reserves the
// widest card it contains, including open previews and portrait versions.
function pack(request, cards) {
  const cols =
    request.layout === "column"
      ? 1
      : request.layout === "row" || cards.length <= 3
        ? cards.length
        : Math.ceil(Math.sqrt(cards.length));
  const widths = Array(cols).fill(0);
  cards.forEach((c, i) => {
    widths[i % cols] = Math.max(widths[i % cols], c.width);
  });
  let x = 0,
    y = 0,
    next = 0;
  const cells = cards.map((c, i) => {
    if (i % cols === 0) {
      x = 0;
      y = next;
    }
    const cell = { ...c, x, y };
    x += widths[i % cols] + gap;
    next = Math.max(next, bottom(cell) + gap);
    return cell;
  });
  return { ...request, cells, ...bounds(cells) };
}

function combine(groups) {
  let x = 0;
  for (const side of ["left", "main", "right"]) {
    let y = 0,
      edge = x;
    for (const g of groups.filter((g) => g.side === side)) {
      for (const c of g.cells) {
        c.x += x;
        c.y += y;
      }
      edge = Math.max(edge, x + g.width + sideGap);
      y += g.height + rowGap;
    }
    x = edge;
  }
  return groups.flatMap((g) => g.cells);
}

// Leave the layout near its previous centre. On a partial edit the closest
// free rectangle begins on the preferred axis or an obstacle's padded edge.
function place(cells, loose, fixed, groups) {
  const { width, height } = bounds(cells);
  const existing = cells.map((c) => loose.get(c.id));
  const before = bounds(existing);
  const x = before.x + (before.width - width) / 2;
  const y = before.y + (before.height - height) / 2;
  if (!fixed.length) return { x, y };
  const toRight = groups.every((g) => g.side === "right");
  const toLeft = groups.every((g) => g.side === "left");
  const min = Math.min(...fixed.map((r) => r.x)) - width;
  const max = Math.max(...fixed.map(right));
  // The canvas can pull a displaced neighbour back toward its saved
  // position. Repeating an alignment should leave a clear row alone.
  if (
    (!toRight || x >= max) &&
    (!toLeft || x <= min) &&
    existing.every(
      (c, i) =>
        Math.abs(c.x - cells[i].x - x) <= 0.01 &&
        Math.abs(c.y - cells[i].y - y) <= 0.01 &&
        fixed.every(
          (r) =>
            right(c) <= r.x ||
            right(r) <= c.x ||
            bottom(c) <= r.y ||
            bottom(r) <= c.y,
        ),
    )
  )
    return { x, y };
  if (toRight) return { x: max + sideGap, y };
  if (toLeft) return { x: min - sideGap, y };
  const xs = new Set([x]),
    ys = new Set([y]);
  for (const r of fixed) {
    xs.add(r.x - width - gap).add(right(r) + gap);
    ys.add(r.y - height - gap).add(bottom(r) + gap);
  }
  let distance = Infinity,
    best;
  for (const left of xs) {
    if ((left - x) ** 2 >= distance) continue;
    const column = fixed.filter(
      (r) => left < right(r) + gap && left + width + gap > r.x,
    );
    for (const top of ys) {
      const score = (left - x) ** 2 + (top - y) ** 2;
      if (
        score >= distance ||
        column.some((r) => top < bottom(r) + gap && top + height + gap > r.y)
      )
        continue;
      best = { x: left, y: top };
      distance = score;
    }
  }
  return best;
}

// Say which groups went where. A total alone makes a wrong grouping
// look just as plausible as the requested arrangement.
function describeArrangement(groups) {
  const list = new Intl.ListFormat("en-GB");
  const nouns = {
    voice: "voices",
    clips: "footage",
    audio: "audio",
    other: "extras",
  };
  const parts = new Map();
  for (const { kind, side, layout } of groups) {
    const key = side === "main" ? layout : side;
    const labels = parts.get(key) ?? new Set();
    labels.add(nouns[kind] ?? names[kind] + "s");
    parts.set(key, labels);
  }
  return [...parts]
    .map(([key, set]) => {
      const labels = list.format([...set]);
      if (key === "left" || key === "right")
        return "Group " + labels + " on the " + key;
      return "Arrange " + labels + " in " + key + "s";
    })
    .join(". ");
}

function describe({ kind, side, layout, cells }, offsets) {
  const count = cells.length;
  const subject = count + " " + names[kind] + (count === 1 ? "" : "s");
  const where = side === "main" ? "" : " on the " + side;
  const how = count === 1 ? "" : " in a " + layout;
  return {
    label: (side === "main" ? "Align " : "Group ") + names[kind] + "s" + where,
    summary: Object.keys(offsets).length
      ? "Placed " + subject + how + where + "."
      : "Kept " + subject + " in place.",
    targets: cells.map((c) => c.id),
    offsets,
  };
}

export function arrangeCards(
  { board, world, layout = {}, offsets = {}, marks = [] },
  args,
) {
  if (
    !args ||
    Object.keys(args).length !== 2 ||
    !fields.scope.enum.includes(args.scope) ||
    !Array.isArray(args.groups) ||
    !args.groups.length ||
    args.groups.length > fields.groups.maxItems ||
    !args.groups.every(validGroup)
  )
    return ask("Which groups should I line up?");

  // Each composition is one footprint, even when its timeline is selected.
  const slots = new Set(board.sections?.flatMap((s) => s.items));
  const loose = new Map();
  for (const [kind, keys] of Object.entries(collections)) {
    for (const key of keys)
      for (const { id, hidden } of board[key] ?? []) {
        if (hidden || slots.has(id)) continue;
        const box = (world ?? layout)[id];
        if (
          loose.has(id) ||
          !Array.isArray(box) ||
          box.length !== 4 ||
          !box.every(Number.isFinite) ||
          box[2] <= 0 ||
          box[3] <= 0
        )
          return ask(
            "I couldn’t measure all the cards. Can you try that again?",
          );
        const [x, y, width, height] = box;
        loose.set(id, { id, kind, x, y, width, height });
      }
  }
  const selection = new Set(
    marks
      .filter((m) => ["group", "point", "circle"].includes(m.kind))
      .flatMap((m) => m.through),
  );
  const pool = [...loose.values()].filter(
    (c) => args.scope === "board" || selection.has(c.id),
  );
  const claimed = new Set(),
    groups = [];
  for (const request of args.groups) {
    const { kind, ids } = request;
    const matches = pool.filter(
      (c) =>
        !claimed.has(c.id) &&
        (kind === "cards" || kind === "other" || c.kind === kind),
    );
    let cards;
    if (ids.length) {
      const available = new Map(matches.map((c) => [c.id, c]));
      cards = ids.map((id) => available.get(id));
      if (cards.some((c) => !c))
        return ask(
          "Choose each loose card once and leave the timeline clips in place.",
        );
    } else cards = readingOrder(matches, request.layout);
    if (!cards.length) continue;
    for (const card of cards) claimed.add(card.id);
    groups.push(pack(request, cards));
  }
  if (!groups.length)
    return ask("Which loose cards or compositions should I arrange?");

  const cells = combine(groups);
  const fixed = [...loose.values()].filter((c) => !claimed.has(c.id));
  // A standalone sheet may still have drop zones. On the flat canvas
  // these are projected inside the open film and move with it.
  if (!board.assets?.some((a) => loose.has(a.id))) {
    fixed.push(...(board.sections ?? []).map(sectionBox));
  }
  const origin = place(cells, loose, fixed, groups);
  const next = { ...offsets },
    steps = [],
    changed = [];
  if (!origin) return ask("Can you choose a little more room for these cards?");
  for (const g of groups) {
    const patch = {};
    for (const c of g.cells) {
      const old = loose.get(c.id);
      const dx = origin.x + c.x - old.x,
        dy = origin.y + c.y - old.y;
      if (Math.abs(dx) <= 0.01 && Math.abs(dy) <= 0.01) continue;
      const prior = offsets[c.id] ?? { x: 0, y: 0, z: 0 };
      const x = prior.x + dx,
        y = prior.y + dy,
        z = prior.z;
      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        !Number.isSafeInteger(z) ||
        Math.max(Math.abs(x), Math.abs(y)) > 16384
      )
        return ask("Can you choose a closer spot for these cards?");
      patch[c.id] = next[c.id] = { x, y, z };
      changed.push(c.id);
    }
    steps.push(describe(g, patch));
  }
  const report = !changed.length
    ? "Those cards are already in place."
    : steps.length === 1
      ? steps[0].summary
      : "Organized " + cells.length + " cards in " + steps.length + " groups.";
  return {
    offsets: next,
    changed,
    report,
    steps,
    interpretation: describeArrangement(groups),
  };
}
